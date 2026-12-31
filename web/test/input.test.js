import test from 'node:test';
import assert from 'node:assert/strict';
import { Ray, Quaternion, Vector3 } from 'three';
import { HandInput, palmPose } from '../src/input.js';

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
    const pose = (x, z, held) => palmPose(frame, null, source, new Vector3(x, 0, z), held);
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
