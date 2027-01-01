import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshLambertMaterial, ShaderLib, Vector4 } from 'three';
import { createOcclusion, requestAR, resetDepthUnpack } from '../src/occlusion.js';

test('depth is optional and a legacy session keeps hands, room anchors and floor tracking', async () => {
  const calls = [];
  const result = await requestAR({
    async requestSession(type, options) {
      assert.equal(type, 'immersive-ar');
      calls.push(options);
      if (options.depthSensing) throw new DOMException('Unsupported option', 'NotSupportedError');
      return 'started';
    },
  });
  assert.deepEqual(result, { session: 'started', depthError: 'NotSupportedError' });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].requiredFeatures, ['local-floor']);
  assert.ok(calls[0].optionalFeatures.includes('depth-sensing'));
  assert.ok(calls[0].optionalFeatures.includes('light-estimation'));
  assert.deepEqual(calls[0].depthSensing.usagePreference, ['gpu-optimized']);
  assert.deepEqual(calls[0].depthSensing.dataFormatPreference, ['unsigned-short', 'float32']);
  assert.equal(calls[0].depthSensing.matchDepthView, true);
  assert.deepEqual(calls[1].optionalFeatures, ['hand-tracking', 'anchors', 'light-estimation']);
  assert.equal(calls[1].depthSensing, undefined);
  const session = Object.assign(new EventTarget(), { enabledFeatures: ['anchors'] });
  const depth = createOcclusion({ xr: {} }, [])(session, result.depthError);
  assert.equal(depth.diagnostics[1], 'Tiefenanfrage · NotSupportedError');
});

test('older WebXR implementations rejecting the new enum can still grant float32', async () => {
  const attempts = [];
  const result = await requestAR({
    async requestSession(type, options) {
      const formats = options.depthSensing.dataFormatPreference;
      attempts.push(formats);
      if (formats.includes('unsigned-short')) throw new TypeError('Unknown format');
      return 'legacy';
    },
  });
  assert.deepEqual(result, { session: 'legacy' });
  assert.deepEqual(attempts, [['unsigned-short', 'float32'], ['float32']]);
});

test('refusing the XR session never triggers a second permission request', async () => {
  let calls = 0;
  await assert.rejects(
    requestAR({
      async requestSession() {
        calls++;
        throw new DOMException('Denied', 'NotAllowedError');
      },
    }),
    { name: 'NotAllowedError' },
  );
  assert.equal(calls, 1);
});

test('without a grant the app does not touch protected depth APIs or modify materials', () => {
  const session = Object.assign(new EventTarget(), { enabledFeatures: ['anchors'] });
  Object.defineProperty(session, 'depthUsage', { get: () => assert.fail('No permission') });
  const material = new MeshLambertMaterial();
  const depth = createOcclusion({ xr: { hasDepthSensing: () => false } }, [material])(session);
  depth.update({ views: [{}, {}] }, 0);
  assert.equal(depth.available, false);
  assert.equal(depth.label, 'Ohne Tiefe');
  assert.deepEqual(depth.diagnostics, ['Browser ohne Tiefenzugriff', 'WebXR ohne depth-sensing']);
  assert.equal(material.version, 0);
});

function fixture(format = 'float32', materials = []) {
  const session = Object.assign(new EventTarget(), {
    enabledFeatures: ['depth-sensing'],
    depthUsage: 'gpu-optimized',
    depthDataFormat: format,
    visibilityState: 'visible',
    depthActive: true,
  });
  const viewer = { views: [{ eye: 'left' }, { eye: 'right' }] };
  const cameras = [0, 1].map((i) => ({ viewport: new Vector4(i * 500, 10, 500, 480) }));
  const counts = { reads: 0, clears: 0, rebinds: 0 };
  let frame, info, alpha;
  const mesh = { visible: true, geometry: { dispose() {} }, material: { dispose() {} } };
  function original(view) {
    counts.reads++;
    if (info instanceof Error) throw info;
    return typeof info === 'function' ? info(view) : info;
  }
  const binding = { getDepthInformation: original };
  const renderer = {
    xr: {
      getCamera: () => ({ cameras }),
      getFrame: () => frame,
      getBinding: () => binding,
      hasDepthSensing: () => true,
      getDepthSensingMesh: () => mesh,
    },
    setClearColor(c, a) {
      alpha = a;
    },
    clear() {
      assert.equal(alpha, 0, 'must clear the room to transparent after each shadow pass');
      assert.equal(mesh.visible, false, 'no second hard depth pass');
      counts.clears++;
    },
    getContext: () => ({ TEXTURE_2D_ARRAY: 35866, TEXTURE0: 33984 }),
    state: {
      bindTexture() {
        counts.rebinds++;
      },
    },
  };
  const paint = new MeshLambertMaterial();
  const depth = createOcclusion(renderer, [paint, ...materials])(session);
  function step(next, height = 0, currentFrame = {}) {
    info = next;
    frame = currentFrame;
    alpha = 1;
    // Like WebXRManager, read the first eye before invoking the app.
    binding.getDepthInformation(viewer.views[0]);
    depth.update(viewer, height);
  }
  return { session, binding, original, step, paint, depth, counts, cameras };
}

const sample = {
  textureType: 'texture-array',
  texture: {},
  depthNear: 0.1,
  depthFar: 10,
  rawValueToMeters: 1,
};

function compile(paint, source = ShaderLib.lambert) {
  const shader = { ...source, uniforms: {} };
  paint.onBeforeCompile(shader);
  return shader;
}

test('linear unsigned-short uses integer sampling and a compatible empty texture during gaps', () => {
  const { step, paint, depth, session } = fixture('unsigned-short');
  const linear = {
    textureType: 'texture-array',
    texture: {},
    rawValueToMeters: 0.001,
    width: 256,
    height: 192,
  };
  step(linear);
  const { uniforms: u, fragmentShader } = compile(paint);
  assert.match(fragmentShader, /uniform highp usampler2DArray roomDepth/);
  assert.deepEqual(u.depthParams.value.toArray(), [0, 1, 0.001]);
  assert.equal(u.roomDepth.value.sourceTexture, linear.texture);
  assert.deepEqual(depth.diagnostics, ['Tiefenbilder aktiv · linear', 'GPU · unsigned-short · 256 × 192']);
  step(null);
  const empty = u.roomDepth.value;
  assert.ok(empty.image.data instanceof Uint16Array);
  assert.equal(u.floorTolerance.value, 0);
  step(linear);
  assert.equal(u.roomDepth.value.sourceTexture, linear.texture);
  depth.cycle();
  depth.cycle();
  step(linear);
  assert.equal(u.roomDepth.value, empty);
  assert.equal(depth.diagnostics[0], 'Verdeckung ausgeschaltet');
  depth.cycle();
  step(linear);
  session.dispatchEvent(new Event('end'));
  assert.equal(u.roomDepth.value, empty);
  assert.equal(u.floorTolerance.value, 0);
});

test('projected unsigned-short depth uses the normalized sampler and near/far conversion', () => {
  const { step, paint, depth } = fixture('unsigned-short');
  step({ texture: {}, rawValueToMeters: 0.001 });
  const linearKey = paint.customProgramCacheKey();
  step(sample);
  const { uniforms: u, fragmentShader } = compile(paint);
  assert.notEqual(paint.customProgramCacheKey(), linearKey);
  assert.match(fragmentShader, /uniform highp sampler2DArray roomDepth/);
  assert.deepEqual(u.depthParams.value.toArray(), [0.1, 0.99, 1]);
  assert.deepEqual(depth.diagnostics, ['Tiefenbilder aktiv · projiziert', 'GPU · unsigned-short']);
});

test('depth keeps anonymous deck weather and scenery shaders distinct across sampler changes', () => {
  const materials = [0, 1, 2].map(() => new MeshLambertMaterial({ vertexColors: true }));
  const [deck, scenery, variant] = materials;
  // The production bundle strips both function names.
  deck.onBeforeCompile = shader => { shader.uniforms.streetCover = { value: -1 }; };
  scenery.onBeforeCompile = shader => { shader.uniforms.snowCover = { value: 0 }; };
  variant.onBeforeCompile = deck.onBeforeCompile;
  variant.customProgramCacheKey = () => 'alternate-deck';
  const { step } = fixture('unsigned-short', materials);
  const keys = () => materials.map(m => m.customProgramCacheKey());
  step(sample);
  const projected = keys();
  assert.equal(new Set(projected).size, materials.length);
  step({ texture: {}, rawValueToMeters: 0.001 });
  assert.equal(new Set(keys()).size, materials.length);
  step(sample);
  assert.deepEqual(keys(), projected);
});

test('diagnostics distinguish an unsupported format from a missing depth grant', () => {
  const { depth, paint } = fixture('luminance-alpha');
  assert.equal(depth.available, false);
  assert.equal(depth.label, 'Ohne Tiefe');
  assert.deepEqual(depth.diagnostics, ['Unbekanntes Tiefenformat', 'GPU · luminance-alpha']);
  assert.equal(paint.version, 0);
});

test('diagnostics report missing frames, errors and pauses, then show active depth on recovery', () => {
  const { step, depth, session } = fixture();
  step(null);
  assert.equal(depth.label, 'Warte …');
  assert.deepEqual(depth.diagnostics, ['Warte auf Tiefenbilder', 'GPU · float32']);
  step({ ...sample, textureType: 'texture' });
  assert.equal(depth.diagnostics[0], 'Kein Stereo-Array · texture');
  step(new DOMException('Unavailable', 'InvalidStateError'));
  assert.equal(depth.diagnostics[0], 'Sensorfehler · InvalidStateError');
  session.depthActive = false;
  step(sample);
  assert.equal(depth.diagnostics[0], 'Tiefenerfassung pausiert');
  session.depthActive = true;
  step(sample);
  assert.deepEqual(depth.diagnostics, ['Tiefenbilder aktiv · projiziert', 'GPU · float32']);
});

test('live stereo data uses each eye viewport, physical table height and refreshed array texture', () => {
  const { step, counts, paint, cameras, depth } = fixture();
  step(sample, 0.75);
  const { uniforms: u } = compile(paint);
  assert.equal(u.roomDepth.value.sourceTexture, sample.texture);
  assert.deepEqual(u.depthParams.value.toArray(), [0.1, 0.99, 1]);
  assert.equal(u.surfaceHeight.value, 0.75);
  for (const [i, camera] of cameras.entries()) {
    paint.onBeforeRender(null, null, camera);
    assert.deepEqual(u.eyeViewport.value.toArray(), camera.viewport.toArray());
    assert.equal(u.eyeLayer.value, i);
  }
  const texture = {};
  step({ ...sample, depthFar: Infinity, texture });
  assert.deepEqual(u.depthParams.value.toArray(), [0.1, 1, 1]);
  assert.equal(u.roomDepth.value.sourceTexture, texture);
  assert.equal(u.surfaceHeight.value, 0);
  assert.deepEqual(counts, { reads: 4, clears: 2, rebinds: 6 });
  assert.equal(depth.label, 'Normal');
  assert.equal(paint.version, 1);
});

test('toy, road and shadow shader hooks all run after colour output', () => {
  const { step, paint } = fixture();
  step(sample);
  for (const source of [ShaderLib.lambert, ShaderLib.basic, ShaderLib.shadow]) {
    const shader = compile(paint, source);
    assert.match(shader.vertexShader, /fragmentHeight = /);
    assert.match(shader.vertexShader, /#ifdef USE_INSTANCING\s+depthPosition = instanceMatrix/);
    assert.match(shader.fragmentShader, /#include <colorspace_fragment>[\s\S]*roomVisibility\(measured\)/);
    assert.match(shader.fragmentShader, /gl_FragColor.a \*= visibility/);
  }
});

test('no stale mask on gaps, invalid frames, session interruption, access errors or exit', () => {
  const { step, paint, session, depth, binding, original } = fixture();
  step(sample);
  const { uniforms: u } = compile(paint);
  for (const gap of [
    null,
    { ...sample, isValid: false },
    { ...sample, textureType: 'texture' },
    new DOMException('Temporarily unavailable', 'InvalidStateError'),
  ]) {
    step(gap);
    assert.equal(u.roomDepth.value, null);
    assert.equal(u.floorTolerance.value, 0);
    step(sample);
    assert.equal(u.roomDepth.value.sourceTexture, sample.texture);
  }
  session.visibilityState = 'hidden';
  step(sample);
  assert.equal(u.roomDepth.value, null);
  session.visibilityState = 'visible';
  step(sample);
  assert.equal(depth.label, 'Normal');
  session.dispatchEvent(new Event('end'));
  assert.equal(binding.getDepthInformation, original);
  assert.equal(u.roomDepth.value, null);
  assert.equal(u.floorTolerance.value, 0);
});

test('switching modes changes floor tolerance and skips sensor reads when off', () => {
  const { step, paint, depth, counts } = fixture();
  step(sample);
  const { uniforms: u } = compile(paint);
  assert.equal(u.floorTolerance.value, 0.02);
  for (const [label, metres] of [
    ['Teppich', 0.04],
    ['Aus', 0],
    ['Fein', 0.007],
    ['Normal', 0.02],
  ]) {
    depth.cycle();
    step(sample);
    assert.equal(depth.label, label);
    assert.equal(u.floorTolerance.value, metres);
    if (!metres) assert.equal(u.roomDepth.value, null);
  }
  assert.equal(counts.reads, 8);
  assert.equal(counts.clears, 5);
});

test('the settings menu can select any depth mode directly even while waiting for frames', () => {
  const { step, depth, counts } = fixture();
  step(null);
  assert.equal(depth.label, 'Warte …');
  depth.select(3);
  assert.equal(depth.mode, 3);
  step(sample);
  assert.equal(depth.label, 'Fein');
  depth.select(2);
  step(sample);
  assert.equal(counts.reads, 3);
  assert.equal(depth.label, 'Aus');
  depth.select(0);
  step(sample);
  assert.equal(depth.label, 'Normal');
});

test('projected depth uses metric clipping planes independently of linear scale', () => {
  const { step, paint, depth } = fixture('unsigned-short');
  step({ ...sample, rawValueToMeters: 65535 });
  const shader = compile(paint, ShaderLib.basic);
  assert.match(shader.fragmentShader, /return depthParams.x \/ \(1.0 - raw \* depthParams.y\)/);
  assert.match(depth.debugInfo, /65535/);
  assert.equal(shader.uniforms.depthDebug.value, false);
});

test('both eyes use their own sensor transforms, texture layers and UV mapping', () => {
  const { step, paint, cameras } = fixture();
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const shifted = [...identity];
  shifted[12] = 0.25;
  step((view) =>
    view.eye === 'left'
      ? { ...sample, imageIndex: 1, projectionMatrix: identity, transform: { inverse: { matrix: shifted } } }
      : { ...sample, imageIndex: 0, normDepthBufferFromNormView: { matrix: shifted } },
  );
  const { uniforms: u } = compile(paint);
  paint.onBeforeRender(null, null, cameras[0]);
  assert.equal(u.reproject.value, true);
  assert.equal(u.eyeLayer.value, 1);
  assert.equal(u.depthFromWorld.value.elements[12], 0.25);
  paint.onBeforeRender(null, null, cameras[1]);
  assert.equal(u.reproject.value, false);
  assert.equal(u.eyeLayer.value, 0);
  assert.equal(u.depthUV.value.elements[12], 0.25);
});

test('read both views every update even when the runtime reuses a frame and texture', () => {
  const { step, paint, cameras, counts } = fixture();
  const frame = {};
  const initial = { ...sample };
  step(initial, 0, frame);
  const { uniforms: u } = compile(paint);
  assert.equal(u.roomDepth.value.sourceTexture, initial.texture);
  step(null, 0, frame);
  assert.equal(u.roomDepth.value, null);
  step({ ...initial, depthNear: 0.25 }, 0, frame);
  for (const camera of cameras) {
    paint.onBeforeRender(null, null, camera);
    assert.equal(u.depthParams.value.x, 0.25);
  }
  assert.equal(counts.reads, 5);
});

test('return neutral unpack state to XR after rendering canvas textures', () => {
  const values = new Map([[1, true], [2, true]]);
  resetDepthUnpack({
    UNPACK_FLIP_Y_WEBGL: 1,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 2,
    pixelStorei: (key, value) => values.set(key, value),
  });
  assert.deepEqual([...values.values()], [false, false]);
});
