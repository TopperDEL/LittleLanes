import test from 'node:test';
import assert from 'node:assert/strict';
import { Ray, Quaternion, Vector3 } from 'three';
import { HandInput } from '../src/input.js';

const left = { handedness: 'left', hand: {} };
const right = { handedness: 'right', hand: {} };
const both = [left, right];

function setup(t) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  return new HandInput();
}

test('prefer right, retain binding through occlusion and loss of the source', (t) => {
  const input = setup(t);
  assert.equal(input.pick([], []), null);
  assert.equal(input.pick(both, both), right);
  assert.equal(input.pick(both, [left]), null);
  assert.equal(input.pick([left], [left]), null);
  assert.equal(input.pick([], []), null);
  assert.equal(input.pick([left], [left]), null);
  assert.equal(input.side, 'right');
  assert.equal(input.pick(both, both), right);
});

test('start left when only left is connected and keep left when right appears', (t) => {
  const input = setup(t);
  assert.equal(input.pick([left], [left]), left);
  assert.equal(input.pick(both, both), left);
  assert.equal(input.pick([right], [right]), null);
  assert.equal(input.side, 'left');
  assert.equal(input.swap(20), 'right');
  assert.equal(input.pick([right], [right]), right);
});

test('explicit switch survives re-entry, simultaneous pinches and tracking loss', (t) => {
  const input = setup(t);
  input.pick(both, both);
  assert.equal(input.swap(20), 'left');
  assert.equal(input.swap(30), undefined);
  assert.equal(input.pick(both, both), left);
  assert.equal(input.pick([right], [right]), null);
  const reopened = new HandInput();
  assert.equal(reopened.pick(both, both), left);
  assert.equal(reopened.swap(70), 'right');
  assert.equal(new HandInput().pick(both, both), right);
});

test('drag cannot jump to a different source on disconnect', (t) => {
  const input = setup(t);
  assert.equal(input.pick([left], [left]), left);
  assert.equal(input.pick(both, both, left), left);
  const replacement = { ...left };
  const others = [replacement, right];
  assert.equal(input.pick(others, others, left), null);
  assert.equal(input.pick(others, others), replacement);
});

test('filter small hand tremors without delaying jumps or filtering Touch controllers', (t) => {
  const input = setup(t),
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
