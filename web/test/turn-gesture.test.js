import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Quaternion, Scene, Vector3 } from 'three';
import { defaultChoices } from '../src/packs.js';
import { turnGesture } from '../src/turn-gesture.js';
import { setupXR } from '../src/xr.js';

const front = new Vector3(0, 0, -1), space = new EventTarget();
const source = { gripSpace: {}, targetRaySpace: {}, handedness: 'right' };
const pose = (position, orientation = new Quaternion()) => ({ transform: { position, orientation } });
const frameAt = (depth, y = 1) => ({ getPose: () => pose(new Vector3(0, y, -depth)) });
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + ' should equal ' + y);

test('physical depth turns from the original yaw in both directions and saturates at a half turn', () => {
  const turn = turnGesture(frameAt(0), source, space, front, 0);
  assert.equal(turn(frameAt(0.01, 2), 5), undefined);
  close(turn(frameAt(0.075), 15), Math.PI / 2);
  assert.equal(turn(frameAt(0.075), 25), undefined);
  close(turn(frameAt(-0.2), 35), -Math.PI);
  close(turn(frameAt(0.3), 45), Math.PI);
  close(turn(frameAt(0), 55), 0);
});

test('quick release samples the controller while a tap or a small tremor retains auto orientation', () => {
  const quick = turnGesture(frameAt(0.5), source, space, front, 0);
  assert.equal(quick(frameAt(0.512), 2, true), undefined);
  close(quick(frameAt(0.575), 3, true), Math.PI / 2);
  assert.equal(quick(frameAt(0.576), 9), undefined);
  assert.equal(quick(frameAt(0.575), 16), undefined);
});

test('wrist motion follows the initial horizontal heading even if the player looks or aims elsewhere', () => {
  const wrist = {}, tip = {}, hand = new Map([['wrist', wrist], ['index-finger-tip', tip]]);
  const forward = new Vector3(0.3, -0.95, 0);
  const sample = x => ({
    getJointPose: key => key === wrist && x != null ? pose(new Vector3(x, 0.9, x * 4)) : null,
    getPose: () => assert.fail('must not switch from the wrist to a different tracker'),
  });
  const turn = turnGesture(sample(0.3), { ...source, hand }, space, forward, 0);
  forward.set(0, 0, -1);
  assert.equal(turn(sample(null), 10), undefined);
  close(turn(sample(0.375), 20), Math.PI / 2);
});

test('a missing or emulated physical pose cannot turn a toy by pointing', () => {
  for (const pose of [null, { emulatedPosition: true }]) {
    const turn = turnGesture({ getPose: () => pose }, source, space, front, 0);
    assert.equal(turn(frameAt(0.4), 10, true), undefined);
  }
  const gaze = turnGesture(frameAt(0), { targetRayMode: 'gaze' }, space, front, 0);
  assert.equal(gaze(frameAt(0.5), 10, true), undefined);
});

test('select pins placement through a ray miss, while actual tracking loss cancels without placing', async t => {
  const noop = () => {}, calls = [];
  const ctx = new Proxy({}, { get: (_, key) => key === 'canvas' ? {} : noop });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  globalThis.Path2D = class {};
  const session = Object.assign(new EventTarget(), {
    inputSources: [source], environmentBlendMode: 'alpha-blend', visibilityState: 'visible',
  });
  Object.defineProperty(navigator, 'xr', { configurable: true, value: { requestSession: async () => session } });
  t.after(() => {
    session.dispatchEvent(new Event('end'));
    delete navigator.xr;
    delete globalThis.document;
    delete globalThis.Path2D;
  });
  let depth = 0, pitch = -0.7;
  const frame = {
    getViewerPose: () => pose(new Vector3(0, 1.6, 0)),
    getPose: key => key === source.gripSpace ? pose(new Vector3(0.7, 1, -depth)) :
      pose(new Vector3(0.7, 1, 0), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch)),
  };
  const button = { addEventListener: (_, click) => { button.click = click; } };
  const xr = { getFrame: () => frame, getReferenceSpace: () => space,
    hasDepthSensing: () => false, setFoveation: noop, setReferenceSpaceType: noop, setSession: noop };
  const renderer = { xr, getClearColor: noop, getClearAlpha: noop, setClearColor: noop };
  const state = { tool: 'house', choices: defaultChoices() };
  const api = {
    state: () => state, begin: noop, hover: noop, terrainHit: noop, moveHit: noop,
    down(p) { calls.push(['down', p]); return true; },
    turn: delta => calls.push(['turn', delta]), up: p => calls.push(['up', p]), cancel: () => calls.push(['cancel']),
    notify: assert.fail,
  };
  const scene = new Scene(), world = new Group(), content = new Group();
  scene.add(world);
  world.add(content);
  content.scale.setScalar(0.04);
  const update = setupXR({ button, api, scene, world, content, camera: new PerspectiveCamera(),
    renderer, materials: [], setDirection: noop });
  const select = name => session.dispatchEvent(Object.assign(new Event(name), { frame, inputSource: source }));
  await button.click();
  update();
  calls.length = 0;
  select('selectstart');
  depth = 0.075;
  pitch = 0.5; // No more floor intersection.
  update();
  select('selectend');
  assert.deepEqual(calls.map(c => c[0]), ['down', 'turn', 'up']);
  assert.equal(calls[0][1], calls[2][1]);
  close(calls[1][1], Math.PI / 2);
  pitch = -0.7;
  select('selectstart');
  session.inputSources = [];
  update();
  select('selectend');
  assert.deepEqual(calls.slice(3).map(c => c[0]), ['down', 'cancel']);

  // The selectend event can still have a cached pose when the source
  // has disappeared between animation frames.
  session.inputSources = [source];
  select('selectstart');
  session.inputSources = [];
  select('selectend');
  assert.deepEqual(calls.slice(5).map(c => c[0]), ['down', 'cancel']);

  // A 4 mm adjustment should turn the edit knob. The ordinary placement
  // gesture would treat this as a tap or turn by physical depth instead.
  const left = { ...source, handedness: 'left', targetRaySpace: {} };
  session.inputSources = [left, source];
  state.tool = 'move';
  let x = 1;
  api.moveHit = () => ({ point: content.localToWorld(new Vector3(x, 0.28, 1)), pick: { turn: true } });
  api.down = p => { calls.push(['down', p]); };
  api.move = p => calls.push(['move', p]);
  calls.length = 0;
  update();
  const other = name => session.dispatchEvent(Object.assign(new Event(name), { frame, inputSource: left }));
  other('selectstart');
  assert.deepEqual(calls, []);
  select('selectstart');
  x += 0.1;
  update();
  other('selectend');
  select('selectend');
  assert.deepEqual(calls.map(c => c[0]), ['down', 'move', 'up']);
  close(calls[0][1].y, 0.28);
  close(calls[2][1].x, 1.1);
});
