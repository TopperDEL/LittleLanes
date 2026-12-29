import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshLambertMaterial, ShaderLib, Vector4 } from 'three';
import { createOcclusion, requestAR } from '../src/occlusion.js';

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
  assert.equal(result, 'started');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].requiredFeatures, ['local-floor']);
  assert.ok(calls[0].optionalFeatures.includes('depth-sensing'));
  assert.deepEqual(calls[0].depthSensing.usagePreference, ['gpu-optimized']);
  assert.deepEqual(calls[0].depthSensing.dataFormatPreference, ['float32']);
  assert.equal(calls[0].depthSensing.matchDepthView, true);
  assert.deepEqual(calls[1].optionalFeatures, ['hand-tracking', 'anchors']);
  assert.equal(calls[1].depthSensing, undefined);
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
  assert.equal(material.version, 0);
});

function fixture() {
  const session = Object.assign(new EventTarget(), {
    enabledFeatures: ['depth-sensing'],
    depthUsage: 'gpu-optimized',
    depthDataFormat: 'float32',
    visibilityState: 'visible',
    depthActive: true,
  });
  const viewer = { views: [{ eye: 'left' }, { eye: 'right' }] };
  const cameras = [0, 1].map((i) => ({ viewport: new Vector4(i * 500, 10, 500, 480) }));
  const counts = { reads: 0, clears: 0, rebinds: 0 };
  let frame, info, alpha;
  const mesh = { visible: true, geometry: { dispose() {} }, material: { dispose() {} } };
  function original() {
    counts.reads++;
    if (info instanceof Error) throw info;
    return info;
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
  const depth = createOcclusion(renderer, [paint])(session);
  function step(next, height = 0) {
    info = next;
    frame = {};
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
  assert.deepEqual(counts, { reads: 2, clears: 2, rebinds: 4 });
  assert.equal(depth.label, 'Normal');
  assert.equal(paint.version, 1);
});

test('toy, road and shadow shader hooks all run after colour output', () => {
  const { step, paint } = fixture();
  step(sample);
  for (const source of [ShaderLib.lambert, ShaderLib.basic, ShaderLib.shadow]) {
    const shader = compile(paint, source);
    assert.match(shader.vertexShader, /fragmentHeight = /);
    assert.match(shader.fragmentShader, /#include <colorspace_fragment>[\s\S]*roomVisibility\(\)/);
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
  assert.equal(counts.reads, 4);
  assert.equal(counts.clears, 5);
});
