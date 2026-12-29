import { ExternalTexture, Vector3, Vector4 } from 'three';

export async function requestAR(xr) {
  const options = { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'anchors'] };
  try {
    return await xr.requestSession('immersive-ar', {
      ...options,
      optionalFeatures: [...options.optionalFeatures, 'depth-sensing'],
      depthSensing: {
        usagePreference: ['gpu-optimized'],
        dataFormatPreference: ['float32'],
        matchDepthView: true,
      },
    });
  } catch (error) {
    // Older runtimes can reject the configuration even for an optional feature.
    if (!['NotSupportedError', 'TypeError'].includes(error.name)) throw error;
    return xr.requestSession('immersive-ar', options);
  }
}

// Physical metres above the play surface, independent of the town's scale.
const modes = [
  ['Normal', 0.02, 'Verdeckung an. Kleine Unebenheiten werden ausgeblendet.'],
  ['Teppich', 0.04, 'Mehr Abstand zum Teppich bei flackernden Straßen.'],
  ['Aus', 0, 'Verdeckung aus. Die ganze Stadt bleibt sichtbar.'],
  ['Fein', 0.007, 'Auch flache Gegenstände können Autos verdecken.'],
];

// Quest supplies a screen-aligned, projected depth array. Convert each sample
// to metres BEFORE comparing it with the fragment. Interpolate visibility,
// not distances, so a toy behind an edge cannot bleed through the foreground.
const depthShader = /* glsl */ `
uniform highp sampler2DArray roomDepth;
uniform vec4 eyeViewport;
uniform int eyeLayer;
uniform vec3 depthParams;
uniform float surfaceHeight;
uniform float floorTolerance;
varying float fragmentHeight;

float coverAt(ivec2 pixel, float virtualZ) {
  float raw = texelFetch(roomDepth, ivec3(pixel, eyeLayer), 0).r;
  if (!(raw > 0.0)) return 0.0;
  float realZ = raw * depthParams.z;
  if (depthParams.x > 0.0) {
    if (raw >= 1.0) return 0.0;
    realZ = depthParams.z * depthParams.x / (1.0 - raw * depthParams.y);
  }
  float cover = smoothstep(0.002, 0.01, virtualZ - realZ);
  // Project the measured point back onto this eye ray in room coordinates.
  // Ignore noise close to the carpet or the chosen tabletop, even at a slant.
  if (cameraPosition.y > surfaceHeight) {
    float realY = mix(cameraPosition.y, fragmentHeight, realZ / virtualZ);
    cover *= smoothstep(0.7 * floorTolerance, 1.3 * floorTolerance, realY - surfaceHeight);
  }
  return cover;
}

float roomVisibility() {
  vec2 uv = (gl_FragCoord.xy - eyeViewport.xy) / eyeViewport.zw;
  ivec2 size = textureSize(roomDepth, 0).xy;
  vec2 p = clamp(uv * vec2(size) - 0.5, vec2(0.0), vec2(size - 1));
  ivec2 a = ivec2(p), b = min(a + 1, size - 1);
  vec2 w = fract(p);
  float z = 1.0 / gl_FragCoord.w;
  float bottom = mix(coverAt(a, z), coverAt(ivec2(b.x, a.y), z), w.x);
  float top = mix(coverAt(ivec2(a.x, b.y), z), coverAt(b, z), w.x);
  return 1.0 - mix(bottom, top, w.y);
}
`;

function applyDepth(material, uniforms, xr) {
  // The town uses shared materials. Patch each once, including future clones
  // of the toy meshes. The toolbar, pointer and placement ring stay untouched.
  material.onBeforeRender = (_, scene, camera) => {
    if (!uniforms.floorTolerance.value) return;
    uniforms.eyeViewport.value.copy(camera.viewport);
    uniforms.eyeLayer.value = camera === xr.getCamera().cameras[1] ? 1 : 0;
  };
  material.onBeforeCompile = (shader) => {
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
      depthShader +
      shader.fragmentShader.replace(
        '#include <colorspace_fragment>',
        `#include <colorspace_fragment>
      if (floorTolerance > 0.0) {
        float visibility = roomVisibility();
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
  if (!binding || !original) return null;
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
      if (
        info &&
        info.isValid !== false &&
        info.texture &&
        (!info.textureType || info.textureType === 'texture-array')
      )
        sample = info;
    } catch {
      // Temporarily unavailable. Keep rendering and try the next frame.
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
    surfaceHeight: { value: 0 },
  };
  let mode = 0,
    installed = false;

  function resetFrame() {
    uniforms.floorTolerance.value = 0;
    uniforms.roomDepth.value = texture.sourceTexture = null;
  }

  return function start(session) {
    let automaticMesh;
    let lastDepth = -Infinity;
    const read =
      session.enabledFeatures?.includes('depth-sensing') &&
      session.depthUsage === 'gpu-optimized' &&
      session.depthDataFormat === 'float32' &&
      depthReader(xr, session, () => modes[mode][1] > 0);
    session.addEventListener(
      'end',
      () => {
        resetFrame();
        automaticMesh?.geometry.dispose();
        automaticMesh?.material.dispose();
      },
      { once: true },
    );

    function update(viewer, height) {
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
      if (!read || !tolerance || viewer?.views.length !== 2) return;
      const info = read(viewer.views[0]);
      if (!info) return;
      lastDepth = performance.now();
      texture.sourceTexture = info.texture;
      if (!installed) {
        for (const material of materials) applyDepth(material, uniforms, xr);
        installed = true;
      }
      const { depthNear: near, depthFar: far, rawValueToMeters: scale } = info;
      // Quest may use an infinite far plane. Without projection metadata,
      // aligned float depth values are already linear in raw sensor units.
      uniforms.depthParams.value.set(near || 0, far > near ? 1 - near / far : 1, scale || 1);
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
      get label() {
        if (!read) return 'Ohne Tiefe';
        // Brief gaps immediately drop the mask but needn't repaint the toolbar.
        return modes[mode][1] && performance.now() - lastDepth > 600 ? 'Warte …' : modes[mode][0];
      },
      cycle() {
        mode = (mode + 1) % modes.length;
        return modes[mode][2];
      },
    };
  };
}
