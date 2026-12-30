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
