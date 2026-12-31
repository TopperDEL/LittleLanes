import test from 'node:test';
import assert from 'node:assert/strict';
import { Ray, Quaternion, Vector3 } from 'three';
import { HandInput } from '../src/input.js';

const left = { handedness: 'left', hand: {} };
const right = { handedness: 'right', hand: {} };
const both = [left, right];

test('either hand can select the stand or take over when the other disappears', () => {
  const input = new HandInput();
  assert.equal(input.pick(both), right);
  input.select(left);
  assert.equal(input.pick(both), left);
  assert.equal(input.pick([right]), right);
  assert.equal(input.pick([]), null);
  assert.equal(input.pick([left]), left);
});

test('drag cannot jump to a different source on disconnect', (t) => {
  const input = new HandInput();
  assert.equal(input.pick([left]), left);
  assert.equal(input.pick(both, left), left);
  const replacement = { ...left };
  const others = [replacement, right];
  assert.equal(input.pick(others, left), null);
  assert.equal(input.pick(others), replacement);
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
  input.pick(both);
  input.aim(ray, right, pose(0, 0), 0);
  input.aim(ray, right, pose(0.01, 0.05), 12);
  assert(ray.direction.x > 0 && ray.direction.x < 0.04);
  assert(ray.origin.x > 0 && ray.origin.x < 0.01);
  input.aim(ray, right, pose(0.02, 1.1), 24);
  assert(Math.abs(ray.direction.x - Math.sin(1.1)) < 1e-8);
  const controller = { handedness: 'right' };
  input.pick([controller]);
  input.aim(ray, controller, pose(0.02, 0.05), 30);
  input.aim(ray, controller, pose(0.03, 0.06), 40);
  assert.equal(ray.origin.x, 0.03);
  assert(Math.abs(ray.direction.x - Math.sin(0.06)) < 1e-8);
});
