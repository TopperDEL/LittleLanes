import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { Group } from 'three';
import { Room } from '../src/room.js';

// XR doubles use distinct spaces so a lookup in the wrong reference frame fails.
const previousTransform = globalThis.XRRigidTransform;
test.before(() => {
  globalThis.XRRigidTransform = class {
    constructor(position, orientation) {
      Object.assign(this, { position, orientation });
    }
  };
});
test.after(() => {
  if (previousTransform) globalThis.XRRigidTransform = previousTransform;
  else delete globalThis.XRRigidTransform;
});

const head = { x: 4, y: 1.65, z: -2 };
const pose = (x, y, z, yaw) => ({
  transform: {
    position: { x, y, z },
    orientation: { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
  },
});
const save = () => ({ edges: [{ a: 1, b: 2 }], items: [], height: 0.62, handleId: 'original' });

function setup(saved = null, restoreAnchor) {
  const session = new EventTarget(),
    space = {},
    world = new Group();
  const log = { restores: 0, cancels: 0, handles: [], lookups: [], pins: [], messages: [] };
  const anchor = { anchorSpace: {}, requestPersistentHandle: async () => 'new' };
  const frame = {
    pose: null,
    async createAnchor(transform, reference) {
      log.pins.push({ transform, reference });
      return anchor;
    },
    getPose(target, reference) {
      assert.equal(target, anchor.anchorSpace);
      assert.equal(reference, space);
      return this.pose;
    },
  };
  if (restoreAnchor !== false)
    session.restorePersistentAnchor = async (id) => {
      log.lookups.push(id);
      return restoreAnchor ? restoreAnchor() : anchor;
    };
  const api = {
    occupied: false,
    begin: () => saved,
    state() {
      return { occupied: this.occupied };
    },
    restore() {
      log.restores++;
      this.occupied = true;
    },
    setHandle(id) {
      log.handles.push(id);
      return true;
    },
    setHeight(y) {
      log.height = y;
    },
    notify(msg) {
      log.messages.push(msg);
    },
    cancel() {
      log.cancels++;
    },
  };
  const room = new Room(session, space, world, api);
  return { room, world, frame, anchor, session, space, api, log };
}

test('first edit pins the floor once, separately from the play height', async () => {
  const { room, world, frame, anchor, space, api, log } = setup();
  world.position.set(1, 0, 3);
  world.rotation.y = 0.8;
  room.setHeight(0.75);
  room.update(frame, head, 0);
  assert.equal(log.pins.length, 0);
  api.occupied = true;
  room.update(frame, head, 0);
  room.update(frame, head, 0);
  await flush();
  assert.equal(log.pins.length, 1);
  assert.equal(log.pins[0].reference, space);
  assert.deepEqual(log.pins[0].transform.position, { x: 1, y: 0, z: 3 });
  assert.equal(log.pins[0].transform.orientation.y, Math.sin(0.4));
  assert.equal(log.height, 0.75);
  assert.deepEqual(log.handles, ['new']);
  assert.equal(room.anchor, anchor);
  assert.equal(room.phase, 'ready');
  assert.equal(world.visible, true);
});

test('a relaunched layout follows its original room anchor, not the new head pose', async () => {
  const { room, world, frame, log } = setup(save());
  world.position.set(head.x, 0, head.z);
  assert.equal(room.locked, true);
  assert.equal(world.visible, false);
  await flush();
  assert.deepEqual(log.lookups, ['original']);
  room.update(frame, head, 1);
  assert.equal(log.restores, 0);
  assert.equal(world.visible, false);
  frame.pose = pose(-1, 0.03, 2, -0.7);
  room.update(frame, head, 1);
  room.update(frame, { x: 1, y: 1.75, z: 4 }, -0.25);
  assert.deepEqual(world.position.toArray(), [-1, 0.65, 2]);
  assert.ok(Math.abs(world.rotation.y + 0.7) < 1e-8);
  assert.equal(log.restores, 1);
  assert.equal(room.locked, false);
  assert.equal(world.visible, true);
  assert.equal(log.pins.length, 0);
});

test('a saved enclosure alone restores its original room anchor', async () => {
  const fences = [{ x: 1, z: 2, end: { x: 3, z: 4 } }];
  const { room, frame, log } = setup({ ...save(), edges: [], fences });
  assert.equal(room.locked, true);
  await flush();
  assert.deepEqual(log.lookups, ['original']);
  frame.pose = pose(1, 0, 3, 0);
  room.update(frame, head, 0);
  assert.equal(log.restores, 1);
  assert.equal(room.phase, 'ready');
});

test('missing or emulated tracking hides the world until recovery, without reloading edits', async () => {
  const { room, world, frame, log } = setup(save());
  await flush();
  frame.pose = pose(1, 0, 2, 0.2);
  room.update(frame, head, 0);
  frame.pose = { ...frame.pose, emulatedPosition: true };
  room.update(frame, head, 0);
  frame.pose = null;
  room.update(frame, head, 0);
  assert.equal(world.visible, false);
  assert.equal(room.phase, 'lost');
  assert.equal(room.locked, true);
  assert.equal(room.canMove, true);
  assert.equal(log.cancels, 1);
  frame.pose = pose(2, 0, -1, 0.3);
  room.update(frame, head, 0);
  assert.equal(room.phase, 'ready');
  assert.equal(world.visible, true);
  assert.deepEqual(world.position.toArray(), [2, 0.62, -1]);
  assert.equal(log.restores, 1);
  assert.deepEqual(log.handles, []);
});

test('restore failure never silently moves an existing layout to the viewer', async () => {
  const { room, world, frame, log } = setup(save(), async () => {
    throw Error('different room');
  });
  await flush();
  room.update(frame, head, 0);
  assert.equal(room.phase, 'missing');
  assert.equal(room.canMove, true);
  assert.equal(world.visible, false);
  assert.equal(log.restores, 0);
  assert.equal(log.pins.length, 0);
  assert.deepEqual(log.handles, []);
});

test('missing anchor APIs allow local play but require a deliberate location for a save', async () => {
  const local = setup();
  delete local.frame.createAnchor;
  local.api.occupied = true;
  local.room.update(local.frame, head, 0);
  await flush();
  assert.equal(local.room.phase, 'local');
  assert.equal(local.world.visible, true);
  assert.equal(local.room.locked, false);
  assert.ok(local.log.messages.length);
  for (const handleId of ['original', null]) {
    const load = setup({ ...save(), handleId }, false);
    await flush();
    assert.equal(load.room.phase, 'missing');
    assert.equal(load.world.visible, false);
    assert.equal(load.log.restores, 0);
  }
});

test('explicit reposition keeps the saved height and establishes a new floor anchor', async () => {
  const { room, world, frame, log } = setup(save(), false);
  await flush();
  room.relocate();
  assert.equal(world.visible, false);
  room.update(frame, head, 0.5);
  await flush();
  assert.equal(log.restores, 1);
  assert.deepEqual(world.position.toArray(), [head.x, 0.62, head.z]);
  assert.equal(world.rotation.y, 0.5);
  assert.deepEqual(log.pins[0].transform.position, { x: head.x, y: 0, z: head.z });
  assert.equal(log.handles.at(-1), 'new');
  assert.equal(world.visible, true);
});

test('relocation supersedes a pending lookup even if it completes later', async () => {
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const { room, frame, anchor, log } = setup(save(), () => pending);
  room.relocate();
  room.update(frame, head, 0);
  await flush();
  finish({ anchorSpace: {} });
  await flush();
  assert.equal(room.anchor, anchor);
  assert.equal(room.phase, 'ready');
  assert.equal(log.restores, 1);
});

test('ending an XR session discards pending pin results', async () => {
  const { room, session, frame, api, log } = setup();
  api.occupied = true;
  room.update(frame, head, 0);
  session.dispatchEvent(new Event('end'));
  await flush();
  assert.deepEqual(log.handles, []);
  assert.equal(log.messages.length, 0);
});

test('a resolved room anchor with no tracked pose eventually offers relocation', async () => {
  const { room, world, frame, log } = setup(save());
  await flush();
  assert.ok(room.anchor);
  room.started -= 16000;
  room.update(frame, head, 0);
  assert.equal(room.phase, 'missing');
  assert.equal(room.canMove, true);
  assert.equal(world.visible, false);
  assert.equal(log.restores, 0);
});

test('failed repinning after tracking loss retains edits and clears the obsolete handle', async () => {
  const { room, world, frame, log } = setup(save());
  await flush();
  frame.pose = pose(-1, 0, 1, 0.1);
  room.update(frame, head, 0);
  room.setHeight(0.81);
  frame.pose = null;
  room.update(frame, head, 0);
  delete frame.createAnchor;
  room.relocate();
  room.update(frame, head, 0.25);
  await flush();
  assert.equal(room.phase, 'local');
  assert.equal(log.restores, 1);
  assert.deepEqual(log.handles, [null]);
  assert.deepEqual(world.position.toArray(), [head.x, 0.81, head.z]);
});

test('a late persistent handle cannot overwrite local state after timeout', async () => {
  const { room, frame, anchor, api, log } = setup();
  let resolve;
  anchor.requestPersistentHandle = () =>
    new Promise((done) => {
      resolve = done;
    });
  api.occupied = true;
  room.update(frame, head, 0);
  await flush();
  room.started -= 16000;
  room.update(frame, head, 0);
  resolve('too-late');
  await flush();
  assert.equal(room.phase, 'local');
  assert.deepEqual(log.handles, []);
});

test('brief anchor gaps retain the last tracked floor pose and lock editing while walking', async () => {
  const { room, world, frame, log, session } = setup(save());
  await flush();
  session.visibilityState = 'visible';
  frame.getViewerPose = () => pose(2, 1.7, -3, 0.6);
  frame.pose = pose(-2, 0, -1, 0.3);
  room.update(frame, head, 0);
  frame.pose = null;
  room.update(frame, { ...head, x: 8 }, 1);
  assert.equal(room.phase, 'holding');
  assert.equal(world.visible, true);
  assert.equal(room.locked, true);
  assert.deepEqual(world.position.toArray(), [-2, 0.62, -1]);
  room.lastTracked -= 1300;
  room.update(frame, head, 1);
  assert.equal(world.visible, false);
  assert.equal(room.phase, 'lost');
  frame.pose = pose(-2, 0, -1, 0.3);
  room.update(frame, head, 0);
  assert.equal(room.locked, false);
  assert.equal(world.visible, true);
  assert.equal(log.restores, 1);
});

test('headset boundary interruptions invalidate any cached floor pose', async () => {
  const { room, world, frame, session } = setup(save());
  await flush();
  session.visibilityState = 'visible';
  frame.getViewerPose = () => pose(1, 1.7, 3, 0);
  frame.pose = pose(1, 0, 1, 0);
  room.update(frame, head, 0);
  session.visibilityState = 'hidden';
  session.dispatchEvent(new Event('visibilitychange'));
  session.visibilityState = 'visible';
  frame.pose = null;
  room.update(frame, head, 0);
  assert.equal(room.phase, 'lost');
  assert.equal(world.visible, false);
});

test('opening a recognized city supersedes a pending session restore and follows the selected anchor', async () => {
  let finishOld;
  const pending = new Promise(resolve => { finishOld = resolve; });
  const { room, frame, session, world, anchor, api, log } = setup(save(), () => pending);
  const city = { ...save(), handleId: 'other', height: 0.4 };
  const loads = [];
  api.loadCity = data => loads.push(data);
  session.visibilityState = 'visible';
  session.restorePersistentAnchor = async id => id === city.handleId ? anchor : null;
  frame.getViewerPose = () => pose(head.x, head.y, head.z, 0);
  frame.pose = pose(3, 0.1, -3, 0.65);
  room.cities.setEntries([city]);
  room.update(frame, head, 0.3);
  await flush();
  room.update(frame, head, 0.3);
  assert.equal(room.phase, 'search');
  assert.equal(room.cities.here(city.handleId), true);
  room.openCity(city, room.cities.located(city.handleId));
  room.cities.clear();
  assert.equal(room.handle, city.handleId);
  assert.equal(room.anchor, anchor);
  assert.deepEqual(world.position.toArray(), [3, 0.5, -3]);
  assert.ok(Math.abs(world.rotation.y - 0.65) < 1e-8);
  assert.equal(world.visible, true);
  finishOld({ anchorSpace: {} });
  await flush();
  frame.pose = pose(2, 0, 3, 0.2);
  room.update(frame, head, 0);
  assert.deepEqual(world.position.toArray(), [2, 0.4, 3]);
  assert.equal(room.anchor, anchor);
  assert.deepEqual(loads, [city]);
  assert.equal(log.restores, 0);
  assert.equal(log.pins.length, 0);
});

test('manual preview unlocks an unlocated city temporarily and cancellation restores its hidden pose', async () => {
  const { room, frame, world, log } = setup(save(), false);
  await flush();
  world.position.set(1, 0.3, -4);
  world.rotation.y = -0.5;
  const previous = world.quaternion.clone();
  room.update(frame, head, 0.7);
  assert.equal(room.locked, true);
  room.beginPlacement(0);
  assert.equal(room.locked, false);
  assert.equal(world.visible, true);
  assert.deepEqual(world.position.toArray(), [head.x, 0, head.z]);
  assert.ok(Math.abs(world.rotation.y - 0.7) < 1e-8);
  room.update(frame, { ...head, x: -7 }, 1.2);
  assert.equal(world.position.x, head.x);
  room.cancelPlacement();
  assert.equal(room.phase, 'missing');
  assert.equal(room.locked, true);
  assert.equal(world.visible, false);
  assert.deepEqual(world.position.toArray(), [1, 0.3, -4]);
  assert.ok(world.quaternion.equals(previous));
  assert.equal(room.handle, 'original');
  assert.equal(log.restores, 0);
  assert.deepEqual(log.handles, []);
  assert.equal(log.pins.length, 0);
});

test('a failed autosave during placement lets the player cancel back to the original tracked city', async () => {
  const { room, frame, world, anchor, api, log } = setup(save());
  await flush();
  frame.pose = pose(0, 0, -3, -0.55);
  room.update(frame, head, 0.7);
  room.beginPlacement(0);
  api.loadCity = () => { throw Error('Storage full'); };
  assert.throws(() => room.openCity({ ...save(), height: 0, handleId: null }, null), /Storage full/);
  assert.ok(room.placement);
  assert.equal(room.anchor, anchor);
  assert.equal(room.handle, 'original');
  room.cancelPlacement();
  assert.equal(room.phase, 'ready');
  assert.deepEqual(world.position.toArray(), [0, 0.62, -3]);
  frame.pose = pose(1, 0, -3, 0.2);
  room.update(frame, head, 0.7);
  assert.deepEqual(world.position.toArray(), [1, 0.62, -3]);
  assert.equal(log.restores, 1);
  assert.deepEqual(log.handles, []);
  assert.equal(log.pins.length, 0);
});

test('manual city placement pins the confirmed floor once and keeps the selected play height', async () => {
  const { room, frame, world, anchor, api, log } = setup(save(), false);
  const city = { ...save(), handleId: null, height: 0.85, offset: { x: 1, z: 2 } };
  const loads = [];
  api.loadCity = data => {
    loads.push(data);
    api.occupied = true;
  };
  room.update(frame, head, 0.6);
  room.beginPlacement(0);
  world.position.y = city.height;
  room.update(frame, { ...head, x: 7 }, -0.3);
  assert.equal(log.pins.length, 0);
  room.openCity(city, null);
  assert.equal(room.placement, null);
  assert.equal(room.handle, null);
  assert.deepEqual(loads, [city]);
  room.update(frame, head, -0.3);
  room.update(frame, head, -0.3);
  await flush();
  assert.equal(log.pins.length, 1);
  const { position, orientation } = log.pins[0].transform;
  assert.deepEqual(position, { x: head.x, y: 0, z: head.z });
  assert.ok(Math.abs(orientation.y - Math.sin(0.3)) < 1e-8);
  assert.equal(room.anchor, anchor);
  assert.equal(room.handle, 'new');
  assert.deepEqual(log.handles, ['new']);
  assert.equal(log.restores, 0);
  frame.pose = pose(2, 0, -1, 0.9);
  room.update(frame, head, 0.3);
  assert.deepEqual(world.position.toArray(), [2, city.height, -1]);
});
