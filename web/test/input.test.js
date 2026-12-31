import test from 'node:test';
import assert from 'node:assert/strict';
import { Ray, Quaternion, Vector3 } from 'three';
import { HandInput, palmMenuPose, PalmMenuTracker } from '../src/input.js';

const left = { handedness: 'left', hand: {} };
const right = { handedness: 'right', hand: {} };
const both = [left, right];

test('mirrored palms open only towards the head, with hysteresis', () => {
  for (const sign of [-1, 1]) {
    const source = { handedness: sign === 1 ? 'right' : 'left', hand: { get: (k) => k } };
    const joints = {
      wrist: new Vector3(0, 0, -0.5),
      'index-finger-phalanx-proximal': new Vector3(sign * 0.03, 0.08, -0.5),
      'pinky-finger-phalanx-proximal': new Vector3(-sign * 0.03, 0.08, -0.5),
    };
    const frame = { getJointPose: (k) => ({ transform: { position: joints[k] } }) };
    const pose = (x, z, held) => palmMenuPose(frame, null, source, new Vector3(x, 0, z), held);
    assert.ok(pose(0, 0));
    assert.ok(!pose(0, -1));
    assert.ok(!pose(0.6, 0));
    assert.ok(pose(0.6, 0, true));
    delete joints.wrist;
    assert.ok(!pose(0, 0, true));
  }
});

test('the opposite hand keeps placing after lowering the menu, even across tracking loss', () => {
  const input = new HandInput();
  assert.equal(input.pick(both, both, null, right), left);
  assert.equal(input.pick(both, [right]), null);
  assert.equal(input.pick(both, both), left);
  assert.equal(input.pick(both, both, left, left), left);
  assert.equal(input.pick(both, both, null, left), right);
  assert.equal(input.pick(both, both), right);
});

test('drag cannot jump to a different source on disconnect', (t) => {
  const input = new HandInput();
  assert.equal(input.pick([left], [left]), left);
  assert.equal(input.pick(both, both, left), left);
  const replacement = { ...left };
  const others = [replacement, right];
  assert.equal(input.pick(others, others, left), null);
  assert.equal(input.pick(others, others), replacement);
});

test('filter small hand tremors without delaying jumps or filtering Touch controllers', (t) => {
  const input = new HandInput(),
    ray = new Ray();
  const pose = (x, angle) => ({
    transform: {
      position: new Vector3(x, 0, 0),
      orientation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -angle),
    },
  });
  input.pick(both, both);
  input.aim(ray, right, pose(0, 0), 0);
  input.aim(ray, right, pose(0.01, 0.05), 12);
  assert(ray.direction.x > 0 && ray.direction.x < 0.04);
  assert(ray.origin.x > 0 && ray.origin.x < 0.01);
  input.aim(ray, right, pose(0.02, 1.1), 24);
  assert(Math.abs(ray.direction.x - Math.sin(1.1)) < 1e-8);
  const controller = { handedness: 'right' };
  input.pick([controller], [controller]);
  input.aim(ray, controller, pose(0.02, 0.05), 30);
  input.aim(ray, controller, pose(0.03, 0.06), 40);
  assert.equal(ray.origin.x, 0.03);
  assert(Math.abs(ray.direction.x - Math.sin(0.06)) < 1e-8);
});

for (const handedness of ['left', 'right']) {
  test(handedness + ' thumb up keeps the panel upright above the thumb and follows hand rotation', () => {
    const sign = handedness === 'left' ? 1 : -1;
    const source = { handedness, hand: { get: (name) => name } };
    const palm = new Vector3(0, 1, -0.4);
    const joints = {
      wrist: new Vector3(-sign * 0.06, 0, 0),
      'index-finger-phalanx-proximal': new Vector3(sign * 0.02, 0.03, 0),
      'pinky-finger-phalanx-proximal': new Vector3(sign * 0.02, -0.03, 0),
    };
    const turn = new Quaternion();
    const frame = {
      getJointPose: (name) => ({
        transform: { position: joints[name].clone().applyQuaternion(turn).add(palm) },
      }),
    };
    const head = new Vector3(0, 1.24, 0);
    const initial = new PalmMenuTracker();
    initial.update(frame, null, [source], head, 0);
    assert.ok(initial.rotation.angleTo(new Quaternion()) < 1e-6);
    assert.ok(initial.position.distanceTo(new Vector3(sign * 0.05, 1.22, -0.56)) < 1e-8);
    const side = initial.position.clone();
    initial.update(frame, null, [source], new Vector3(0.5, 1, -0.4), 16);
    assert.deepEqual(side, initial.position);
    for (const axis of [new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, 1)]) {
      turn.setFromAxisAngle(axis, -Math.PI / 2);
      const pose = new PalmMenuTracker();
      pose.update(frame, null, [source], palm.clone().add(new Vector3(0, 0, 0.4).applyQuaternion(turn)), 0);
      assert.ok(pose.rotation.angleTo(turn) < 1e-6);
      const expected = initial.position.clone().sub(palm).applyQuaternion(turn).add(palm);
      assert.ok(pose.position.distanceTo(expected) < 1e-8);
    }
    turn.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
    assert.equal(palmMenuPose(frame, null, source, head, true), undefined);
  });
}

test('selection hand cannot move or steal a quiet menu through jitter and short tracking gaps', () => {
  const tracker = new PalmMenuTracker();
  const head = new Vector3();
  const hands = ['left', 'right'].map((handedness) => ({
    handedness,
    hand: { get: (name) => ({ name, handedness }) },
  }));
  let noise = 0,
    missing = false;
  const frame = {
    getJointPose({ name, handedness }) {
      const left = handedness === 'left';
      if (missing && left) return null;
      const x = left ? -0.2 + noise : 0.2 - noise * 4;
      const sign = left ? 1 : -1;
      const y = name === 'wrist' ? 0 : name.startsWith('index') ? 0.03 : -0.03;
      return { transform: { position: new Vector3(x + sign * (y ? 0.02 : -0.06), y, -0.5 + noise * y * 5) } };
    },
  };
  const update = (now) => tracker.update(frame, null, hands, head, now);
  const owner = update(0);
  const start = tracker.position.clone();
  hands.reverse();
  for (let i = 1; i <= 30; i++) {
    noise = i % 2 ? 0.003 : -0.003;
    assert.equal(update(i * 12), owner);
    assert.deepEqual(tracker.position, start);
  }
  noise = 0.12;
  assert.equal(update(372), owner);
  assert.deepEqual(tracker.position, start);
  noise = 0;
  missing = true;
  assert.equal(update(480), owner);
  assert.deepEqual(tracker.position, start);
  missing = false;
  noise = 0.03;
  update(492);
  assert.ok(tracker.position.x > start.x + 0.01);
  missing = true;
  noise = 0;
  assert.equal(update(710), hands[0]);
});
