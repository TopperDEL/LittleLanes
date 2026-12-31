import {
  DataArrayTexture,
  ExternalTexture,
  RedIntegerFormat,
  UnsignedShortType,
  Vector3,
  Vector4,
} from 'three';

const formats = ['unsigned-short', 'float32'];

export async function requestAR(xr) {
  const options = { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'anchors'] };
  let depthError;
  for (const dataFormatPreference of [formats, ['float32']]) {
    try {
      const session = await xr.requestSession('immersive-ar', {
        ...options,
        optionalFeatures: [...options.optionalFeatures, 'depth-sensing'],
        depthSensing: { usagePreference: ['gpu-optimized'], dataFormatPreference, matchDepthView: true },
      });
      return { session };
    } catch (error) {
      // Older WebIDL implementations reject unknown enum values before
      // negotiating any features. Only retry that case with the old enum.
      depthError = error.name;
      if (error.name === 'NotSupportedError') break;
      if (error.name !== 'TypeError') throw error;
    }
  }
  return { session: await xr.requestSession('immersive-ar', options), depthError };
}

// Physical metres above the play surface, independent of the town's scale.
const modes = [
  ['Normal', 0.02, 'Verdeckung an. Kleine Unebenheiten werden ausgeblendet.'],
  ['Teppich', 0.04, 'Mehr Abstand zum Teppich bei flackernden Straßen.'],
  ['Aus', 0, 'Verdeckung aus. Die ganze Stadt bleibt sichtbar.'],
  ['Fein', 0.007, 'Auch flache Gegenstände können Autos verdecken.'],
];
export const depthModes = modes.map(([label]) => label);

// Convert each sample to metres before the comparison. Interpolate visibility,
// not distances, so a toy behind an edge cannot bleed through the foreground.
const depthShader = /* glsl */ `
uniform vec4 eyeViewport;
uniform int eyeLayer;
uniform vec3 depthParams;
uniform float surfaceHeight;
uniform float floorTolerance;
uniform bool depthDebug;
varying float fragmentHeight;

float metresAt(ivec2 pixel) {
  float raw = float(texelFetch(roomDepth, ivec3(pixel, eyeLayer), 0).r);
  if (!(raw > 0.0)) return 0.0;

  if (depthParams.x > 0.0) {
    if (raw >= 1.0) return 0.0;
    // Normalized projection depth already has metric near/far planes.
    // rawValueToMeters only converts linear sensor samples.
    return depthParams.x / (1.0 - raw * depthParams.y);
  }
  return raw * depthParams.z;
}

float coverAt(ivec2 pixel, float virtualZ) {
  float realZ = metresAt(pixel);
  if (!(realZ > 0.0)) return 0.0;
  float cover = smoothstep(0.002, 0.01, virtualZ - realZ);
  // Project the measured point back onto this eye ray in room coordinates.
  // Ignore noise close to the carpet or the chosen tabletop, even at a slant.
  if (cameraPosition.y > surfaceHeight) {
    float realY = mix(cameraPosition.y, fragmentHeight, realZ / virtualZ);
    cover *= smoothstep(0.7 * floorTolerance, 1.3 * floorTolerance, realY - surfaceHeight);
  }
  return cover;
}

float roomVisibility(out float measured) {
  vec2 uv = (gl_FragCoord.xy - eyeViewport.xy) / eyeViewport.zw;
  ivec2 size = textureSize(roomDepth, 0).xy;
  vec2 p = clamp(uv * vec2(size) - 0.5, vec2(0.0), vec2(size - 1));
  ivec2 a = ivec2(p), b = min(a + 1, size - 1);
  vec2 w = fract(p);
  measured = depthDebug ? metresAt(ivec2(p + 0.5)) : 0.0;
  float z = 1.0 / gl_FragCoord.w;
  float bottom = mix(coverAt(a, z), coverAt(ivec2(b.x, a.y), z), w.x);
  float top = mix(coverAt(ivec2(a.x, b.y), z), coverAt(b, z), w.x);
  return 1.0 - mix(bottom, top, w.y);
}
`;

function applyDepth(material, uniforms, xr, integer) {
  const sampler = integer ? 'usampler2DArray' : 'sampler2DArray';
  const filter = (material.userData.beforeDepth ??= material.onBeforeCompile);
  material.customProgramCacheKey = () => 'room-depth-' + sampler + filter.name;
  // The town uses shared materials. Patch each once, including future clones
  // of the toy meshes. The toolbar, pointer and placement ring stay untouched.
  material.onBeforeRender = (_, scene, camera) => {
    if (!uniforms.floorTolerance.value) return;
    uniforms.eyeViewport.value.copy(camera.viewport);
    uniforms.eyeLayer.value = camera === xr.getCamera().cameras[1] ? 1 : 0;
  };
  material.onBeforeCompile = (shader) => {
    filter.call(material, shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      'varying float fragmentHeight;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nfragmentHeight = (modelMatrix * vec4(transformed, 1.0)).y;',
      );
    // Opaque toys write premultiplied RGBA directly to the transparent XR
    // target. Roads, shadows and previews already use normal alpha blending.
    shader.fragmentShader =
      `uniform highp ${sampler} roomDepth;\n` +
      depthShader +
      shader.fragmentShader.replace(
        '#include <colorspace_fragment>',
        `#include <colorspace_fragment>
      if (floorTolerance > 0.0) {
        float measured;
        float visibility = roomVisibility(measured);
        if (depthDebug) {
          // Keep the town visible during diagnosis. Never retain camera data.
          vec3 tint = measured <= 0.0 ? vec3(1., 0., 1.) :
            mix(vec3(1., 0.1, 0.), vec3(0., 0.8, 0.45), visibility);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, tint, 0.75);
          return;
        }
        if (visibility <= 0.0) discard;
        #ifdef OPAQUE
          gl_FragColor.rgb *= visibility;
        #endif
        gl_FragColor.a *= visibility;
      }`,
      );
  };
  material.needsUpdate = true;
}

// Three r181 reads depth before invoking our animation callback. Guard that
// first read as well, otherwise a sensor exception stops the entire XR loop.
// Share its result for this frame only, on this session's own binding.
function depthReader(xr, session, enabled) {
  const binding = xr.getBinding();
  const original = binding?.getDepthInformation;
  if (typeof original !== 'function') return null;
  let frame, eye, sample;
  function read(view) {
    if (!enabled() || session.visibilityState !== 'visible' || session.depthActive === false) return null;
    const current = xr.getFrame();
    if (!current) return null;
    if (frame === current && eye === view.eye) return sample;
    frame = current;
    eye = view.eye;
    sample = null;
    try {
      const info = original.call(binding, view);
      if (!info) read.problem = 'Warte auf Tiefenbilder';
      else if (info.isValid === false || !info.texture) read.problem = 'Ungültiges Tiefenbild';
      else if (info.textureType && info.textureType !== 'texture-array')
        read.problem = 'Kein Stereo-Array · ' + info.textureType;
      else sample = info;
    } catch (error) {
      read.problem = 'Sensorfehler · ' + error.name;
    }
    return sample;
  }
  if (Reflect.set(binding, 'getDepthInformation', read)) {
    session.addEventListener(
      'end',
      () => {
        if (binding.getDepthInformation === read) binding.getDepthInformation = original;
        frame = sample = null;
      },
      { once: true },
    );
  }
  return read;
}

export function createOcclusion(renderer, materials) {
  const xr = renderer.xr;
  const texture = new ExternalTexture();
  const uniforms = {
    roomDepth: { value: null },
    eyeViewport: { value: new Vector4() },
    eyeLayer: { value: 0 },
    depthParams: { value: new Vector3() },
    floorTolerance: { value: 0 },
    depthDebug: { value: false },
    surfaceHeight: { value: 0 },
  };
  let mode = 0,
    integerShader,
    emptyInteger;

  function resetFrame() {
    uniforms.floorTolerance.value = 0;
    texture.sourceTexture = null;
    // WebGL validates sampler types even if the shader skips the depth test.
    // Three's default empty texture is incompatible with a usampler2DArray.
    uniforms.roomDepth.value = integerShader ? emptyInteger : null;
  }

  return function start(session, depthError) {
    let automaticMesh,
      read,
      format,
      size = '',
      projection = '';
    let problem = 'Browser ohne Tiefenzugriff';
    let details = depthError ? 'Tiefenanfrage · ' + depthError : 'WebXR ohne depth-sensing';
    let lastDepth = -Infinity;
    let parameters = '';
    if (!session.enabledFeatures && !depthError) details = 'WebXR ohne enabledFeatures';
    if (session.enabledFeatures?.includes('depth-sensing')) {
      try {
        const usage = session.depthUsage;
        format = session.depthDataFormat;
        details = (usage === 'gpu-optimized' ? 'GPU' : usage) + ' · ' + format;
        if (usage !== 'gpu-optimized') problem = 'Keine GPU-Tiefenbilder';
        else if (!formats.includes(format)) problem = 'Unbekanntes Tiefenformat';
        else {
          read = depthReader(xr, session, () => modes[mode][1] > 0);
          problem = read ? 'Warte auf Tiefenbilder' : 'WebGL-Tiefenzugriff fehlt';
        }
      } catch (error) {
        problem = 'Tiefenzugriff fehlgeschlagen';
        details = error.name;
      }
    }
    session.addEventListener(
      'end',
      () => {
        resetFrame();
        automaticMesh?.geometry.dispose();
        automaticMesh?.material.dispose();
      },
      { once: true },
    );

    function update(viewer, height, debug = false) {
      uniforms.depthDebug.value = debug;
      resetFrame();
      // Three r181 inserts a hard, full-screen depth pass and skips its usual
      // clear after the first depth frame. Suppress that pass even on gaps.
      if (xr.hasDepthSensing()) {
        automaticMesh ??= xr.getDepthSensingMesh();
        automaticMesh.visible = false;
        // The previous shadow pass leaves WebGL's clear colour opaque white.
        // Restore zero alpha every frame so the real room stays visible.
        renderer.setClearColor(0, 0);
        renderer.clear();
      }
      const tolerance = modes[mode][1];
      if (!read || !tolerance) return;
      if (session.depthActive === false) {
        problem = 'Tiefenerfassung pausiert';
        return;
      }
      if (viewer?.views.length !== 2 || session.visibilityState !== 'visible') {
        problem = 'Warte auf Stereoansicht';
        return;
      }
      const info = read(viewer.views[0]);
      if (!info) {
        problem = read.problem;
        return;
      }
      lastDepth = performance.now();
      const { depthNear: near, depthFar: far, rawValueToMeters: scale, width, height: rows } = info;
      size = width && rows ? ` · ${width} × ${rows}` : '';
      // The Quest projection-layer sample requests unsigned-short yet
      // samples a normalized Z buffer with clip planes. Standard linear
      // unsigned-short data is R16UI and needs an unsigned integer sampler.
      const projected = near > 0;
      const integer = format === 'unsigned-short' && !projected;
      projection = projected ? 'projiziert' : 'linear';
      parameters = projected ? 'Nah ' + near.toPrecision(3) + ' · Fern ' + (far ?? '∞') : '';
      parameters += ' · Faktor ' + (scale ?? 1);
      texture.sourceTexture = info.texture;
      if (integerShader !== integer) {
        if (integer && !emptyInteger) {
          emptyInteger = new DataArrayTexture(new Uint16Array(2), 1, 1, 2);
          emptyInteger.format = RedIntegerFormat;
          emptyInteger.type = UnsignedShortType;
          emptyInteger.needsUpdate = true;
        }
        for (const material of materials) applyDepth(material, uniforms, xr, integer);
        integerShader = integer;
      }
      // Quest may use an infinite far plane. Without projection metadata,
      // aligned depth values are already linear in raw sensor units.
      uniforms.depthParams.value.set(projected ? near : 0, far > near ? 1 - near / far : 1, scale || 1);
      uniforms.surfaceHeight.value = height;
      uniforms.floorTolerance.value = tolerance;
      uniforms.roomDepth.value = texture;
      // The Quest swapchain can reuse a WebGLTexture with a different image.
      // Invalidate the cached bindings before drawing. Town shaders use at
      // most two samplers (depth plus a road map or a shadow map).
      const gl = renderer.getContext();
      for (let i = 0; i < 2; i++) renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, null, gl.TEXTURE0 + i);
    }

    return {
      update,
      available: !!read,
      get mode() {
        return mode;
      },
      get label() {
        if (!read) return 'Ohne Tiefe';
        // Brief gaps immediately drop the mask but needn't repaint the toolbar.
        return modes[mode][1] && performance.now() - lastDepth > 600 ? 'Warte …' : modes[mode][0];
      },
      get debugInfo() {
        return uniforms.floorTolerance.value ? parameters : '';
      },
      get diagnostics() {
        if (!read) return [problem, details];
        if (!modes[mode][1]) return ['Verdeckung ausgeschaltet', details];
        if (performance.now() - lastDepth > 600) return [problem, details];
        return ['Tiefenbilder aktiv · ' + projection, details + size];
      },
      select(index) {
        if (!read || !modes[index]) return;
        mode = index;
        return modes[mode][2];
      },
      cycle() {
        return this.select((mode + 1) % modes.length);
      },
    };
  };
}
