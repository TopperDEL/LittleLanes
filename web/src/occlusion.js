import {
  Matrix4,
  DataArrayTexture,
  ExternalTexture,
  RedIntegerFormat,
  UnsignedShortType,
  Vector3,
  Vector4,
} from 'three';

const formats = ['unsigned-short', 'float32'];

export async function requestAR(xr) {
  const options = {
    requiredFeatures: ['local-floor'],
    optionalFeatures: ['hand-tracking', 'anchors', 'light-estimation'],
  };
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
uniform bool showRange;
uniform bool reproject;
uniform mat4 depthUV;
uniform float sensorHeight;
varying vec4 sensorClip;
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
  float originY = reproject ? sensorHeight : cameraPosition.y;
  if (originY > surfaceHeight) {
    float realY = mix(originY, fragmentHeight, realZ / virtualZ);
    cover *= smoothstep(0.7 * floorTolerance, 1.3 * floorTolerance, realY - surfaceHeight);
  }
  return cover;
}

float roomVisibility(out float measured) {
  vec2 uv = (gl_FragCoord.xy - eyeViewport.xy) / eyeViewport.zw;
  measured = 0.0;
  if (reproject) {
    if (sensorClip.w <= 0.0) return 1.0;
    uv = sensorClip.xy / sensorClip.w * 0.5 + 0.5;
  } else {
    vec4 mapped = depthUV * vec4(uv, 0.0, 1.0);
    uv = mapped.xy / mapped.w;
  }
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 1.0;
  ivec2 size = textureSize(roomDepth, 0).xy;
  vec2 p = clamp(uv * vec2(size) - 0.5, vec2(0.0), vec2(size - 1));
  ivec2 a = ivec2(p), b = min(a + 1, size - 1);
  vec2 w = fract(p);
  measured = depthDebug ? metresAt(ivec2(p + 0.5)) : 0.0;
  float z = reproject ? sensorClip.w : 1.0 / gl_FragCoord.w;
  float bottom = mix(coverAt(a, z), coverAt(ivec2(b.x, a.y), z), w.x);
  float top = mix(coverAt(ivec2(a.x, b.y), z), coverAt(b, z), w.x);
  return 1.0 - mix(bottom, top, w.y);
}
`;

function applyDepth(material, uniforms, xr, integer, eyes) {
  const sampler = integer ? 'usampler2DArray' : 'sampler2DArray';
  const filter = (material.userData.beforeDepth ??= material.onBeforeCompile);
  // Minification strips the names of the deck and scenery shaders. Keep
  // Three's original key even when switching depth samplers mid-session.
  const key = (material.userData.beforeDepthKey ??= material.customProgramCacheKey());
  material.customProgramCacheKey = () => 'room-depth-' + sampler + '-' + key;
  // The town uses shared materials. Patch each once, including future clones
  // of the toy meshes. The toolbar, pointer and placement ring stay untouched.
  material.onBeforeRender = (_, scene, camera) => {
    if (!uniforms.floorTolerance.value) return;
    uniforms.eyeViewport.value.copy(camera.viewport);
    const eye = eyes[camera === xr.getCamera().cameras[1] ? 1 : 0];
    uniforms.eyeLayer.value = eye.layer;
    uniforms.reproject.value = eye.project;
    uniforms.sensorHeight.value = eye.y;
    uniforms.depthUV.value.copy(eye.uv);
    uniforms.depthFromWorld.value.copy(eye.clip);
    uniforms.depthParams.value.copy(eye.params);
    uniforms.roomDepth.value = eye.texture;
  };
  material.onBeforeCompile = (shader) => {
    filter.call(material, shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      'uniform mat4 depthFromWorld; varying vec4 sensorClip; varying float fragmentHeight;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 depthPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          depthPosition = instanceMatrix * depthPosition;
        #endif
        depthPosition = modelMatrix * depthPosition;
        fragmentHeight = depthPosition.y;
        sensorClip = depthFromWorld * depthPosition;`,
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
          if (showRange && measured > 0.0) {
            tint = measured < 1.0 ? vec3(1., .85, 0.) :
              (measured < 2.0 ? vec3(0., .55, 1.) : vec3(.45, .15, .8));
          }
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

// Three r181 requests a first-eye texture for its built-in depth pass.
// We render our own pass, so suppress that request and call the native
// binding directly for both views on every update. Never cache XR samples.
function depthReader(xr, session) {
  const binding = xr.getBinding();
  const original = binding?.getDepthInformation;
  if (typeof original !== 'function') return null;
  const skipAutomaticDepth = () => null;
  if (Reflect.set(binding, 'getDepthInformation', skipAutomaticDepth)) {
    session.addEventListener(
      'end',
      () => {
        if (binding.getDepthInformation === skipAutomaticDepth) binding.getDepthInformation = original;
      },
      { once: true },
    );
  }
  function read(view) {
    if (!xr.getFrame()) return null;
    try {
      const info = original.call(binding, view);
      if (!info) read.problem = 'Warte auf Tiefenbilder';
      else if (info.isValid === false || !info.texture) read.problem = 'Ungültiges Tiefenbild';
      else if (info.textureType && info.textureType !== 'texture-array')
        read.problem = 'Kein Stereo-Array · ' + info.textureType;
      else return info;
    } catch (error) {
      read.problem = 'Sensorfehler · ' + error.name;
    }
    return null;
  }
  return read;
}

export function createOcclusion(renderer, materials) {
  const xr = renderer.xr;
  const eyes = [0, 1].map((layer) => ({
    layer,
    texture: new ExternalTexture(),
    uv: new Matrix4(),
    clip: new Matrix4(),
    params: new Vector3(),
    project: false,
    y: 0,
  }));
  const uniforms = {
    roomDepth: { value: null },
    eyeViewport: { value: new Vector4() },
    eyeLayer: { value: 0 },
    depthParams: { value: new Vector3() },
    floorTolerance: { value: 0 },
    depthDebug: { value: false },
    showRange: { value: false },
    reproject: { value: false },
    sensorHeight: { value: 0 },
    depthUV: { value: new Matrix4() },
    depthFromWorld: { value: new Matrix4() },
    surfaceHeight: { value: 0 },
  };
  let mode = 0,
    integerShader,
    emptyInteger;

  function resetFrame() {
    uniforms.floorTolerance.value = 0;
    for (const eye of eyes) eye.texture.sourceTexture = null;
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
          read = depthReader(xr, session);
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

    function update(viewer, height, debug = false, range = false) {
      uniforms.showRange.value = range;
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
      // Some runtimes share an array but expose distinct transforms and
      // image indices for the two views. Read both on the same XR frame.
      const other = read(viewer.views[1]);
      for (const [i, eye] of eyes.entries()) {
        const data = i === 0 ? info : (other ?? info);
        eye.texture.sourceTexture = data.texture;
        eye.layer = i === 1 && !other ? 1 : (data.imageIndex ?? i);
        const n = data.depthNear,
          f = data.depthFar;
        eye.params.set(n > 0 ? n : 0, f > n ? 1 - n / f : 1, data.rawValueToMeters || 1);
        const view = data.transform?.inverse?.matrix;
        eye.project = !!(data.projectionMatrix && view && (i === 0 || other));
        if (eye.project) {
          eye.uv.fromArray(view);
          eye.y = eye.clip.copy(eye.uv).invert().elements[13];
          eye.clip.fromArray(data.projectionMatrix).multiply(eye.uv);
        }
        const uv = data.normDepthBufferFromNormView?.matrix;
        if (uv) eye.uv.fromArray(uv);
        else eye.uv.identity();
      }
      parameters += eyes[0].project ? ' · 3D' : info.normDepthBufferFromNormView ? ' · UV' : ' · direkt';
      if (integerShader !== integer) {
        if (integer && !emptyInteger) {
          emptyInteger = new DataArrayTexture(new Uint16Array(2), 1, 1, 2);
          emptyInteger.format = RedIntegerFormat;
          emptyInteger.type = UnsignedShortType;
          emptyInteger.needsUpdate = true;
        }
        for (const material of materials) applyDepth(material, uniforms, xr, integer, eyes);
        integerShader = integer;
      }
      // Quest may use an infinite far plane. Without projection metadata,
      // aligned depth values are already linear in raw sensor units.
      uniforms.depthParams.value.copy(eyes[0].params);
      uniforms.surfaceHeight.value = height;
      uniforms.floorTolerance.value = tolerance;
      uniforms.roomDepth.value = eyes[0].texture;
      // The Quest swapchain can reuse a WebGLTexture with a different image.
      // Invalidate the cached bindings before drawing. Town shaders use at
      // most three samplers (room depth, shadows and the animal poses).
      const gl = renderer.getContext();
      for (let i = 0; i < 3; i++) renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, null, gl.TEXTURE0 + i);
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

// A canvas upload (roads or labels) can leave Y-flipping enabled. WebGL2
// rejects typed-array uploads to a stereo texture array in that state.
// Return the context to neutral unpack settings before the next XR frame.
export function resetDepthUnpack(gl) {
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
}
