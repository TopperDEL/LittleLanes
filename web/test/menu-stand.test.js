import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Matrix4, Ray } from 'three';
import { StandPose } from '../src/menu-stand.js';

const eye = new Vector3(2, 1.65, 3), forward = new Vector3(0, 0, -1);
const beam = (p, from = eye) => new Ray(from, p.clone().sub(from).normalize());

test('only the sign turns towards the viewer as they walk around the stand', () => {
  const s = new StandPose();
  s.update(eye, forward, 0);
  const base = s.position.clone(), yaw = s.yaw;
  assert.equal(base.y, 0);
  s.update(eye, new Vector3(1, 0, 0), 1);
  assert.equal(s.yaw, yaw);
  for (let i = 0; i < 100; i++) s.update(new Vector3(1, 1.2, -1), forward, 0.02);
  assert.ok(Math.cos(s.yaw) < -0.96);
  assert.deepEqual(s.position, base);
  assert.ok(s.tilt > 0);
});

test('direct pinching and a remote grab move the foot horizontally, even while walking', () => {
  for (const direct of [true, false]) {
    const s = new StandPose();
    s.update(eye, forward, 0);
    const base = s.position.clone(), grip = base.clone().setY(1.1);
    const shift = new Vector3(1.36, 0.24, -2.63), dest = grip.clone().add(shift), next = eye.clone().add(shift);
    s.begin({}, beam(grip), eye.distanceTo(grip), direct && grip || null);
    s.drag(beam(dest, next), next, dest);
    s.release();
    assert.ok(!s.placing && !s.grab);
    assert.ok(s.position.distanceTo(dest.setY(0)) < 1e-6);
  }
});

test('tap then choose floor accepts distant sites and rejects misses, feet and extreme rays', () => {
  const s = new StandPose();
  s.update(eye, forward, 0);
  s.begin({}, beam(s.position), 1);
  s.release();
  assert.ok(s.placing);
  const p = new Vector3(-3, 0, 4);
  assert.ok(s.target(beam(p), eye).distanceTo(p) < 1e-6);
  for (const target of [new Vector3(4, 3, 4), eye.clone().setY(0), new Vector3(1, 0, 40)])
    assert.equal(s.target(beam(target), eye), undefined);
  s.begin({}, beam(p), 1);
  assert.ok(!s.placing && !s.grab);
});

test('tracking loss reverts unfinished moves and a reference-space reset retains the room site', () => {
  const s = new StandPose();
  s.update(eye, forward, 0);
  const start = s.position.clone();
  s.begin({}, beam(start), 1);
  s.drag(beam(new Vector3(-4, 0, 0)), eye);
  assert.notDeepEqual(s.position, start);
  s.cancel();
  assert.deepEqual(s.position, start);
  s.reset({ matrix: new Matrix4().makeTranslation(3, 0.01, -2).toArray() });
  assert.deepEqual(s.position, start.add(new Vector3(-3, 0, 2)));
  s.reset();
  assert.equal(s.ready, false);
});
