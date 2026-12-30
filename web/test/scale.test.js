import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { applyScale, resized, scaleControls, DEFAULT_SIZE, metres } from '../src/scale.js';
import { addPath, blank, point, demo } from '../src/map.js';

test('legacy saves retain the original scale, new cities start at carpet scale', () => {
  const existing = demo();
  assert.equal(metres(existing), 0.125);
  assert.equal(scaleControls(existing).size, 100);
  assert.equal(scaleControls(existing).bigger, false);
  const fresh = { ...blank(), size: DEFAULT_SIZE };
  assert.equal(scaleControls(fresh).widthCm, 9.5);
  assert.equal(scaleControls(fresh, { lanes: 1, direction: 'forward' }).widthCm, 5.9);
  assert.equal(scaleControls(fresh, { lanes: 3, direction: 'both' }).widthCm, 24.2);
});
test('scaling an offset town preserves its centre in a rotated room and leaves its street data alone', () => {
  const root = new Group(),
    content = new Group();
  root.position.set(1, 0.73, -3);
  root.rotation.y = 0.8;
  root.add(content);
  const old = blank();
  addPath(old, [point(34, 90), point(54, 34)]);
  const centre = () => content.localToWorld(new Vector3(44, 0, 62));
  applyScale(content, old);
  const before = centre();
  let city = old;
  for (let i = 0; i < 16; i++) {
    city = resized(city, -1);
    applyScale(content, city);
    assert.ok(centre().distanceTo(before) < 1e-10);
  }
  assert.equal(city.size, 20);
  assert.equal(resized(city, -1), city);
  assert.equal(scaleControls(city).smaller, false);
  assert.deepEqual(city.nodes, old.nodes);
  assert.equal(old.size, undefined);
  assert.equal(content.scale.x, 0.025);
  const save = JSON.parse(JSON.stringify(city));
  applyScale(content, save);
  assert.ok(centre().distanceTo(before) < 1e-10);
  const hit = content.worldToLocal(content.localToWorld(new Vector3(54, 0, 34)));
  assert.ok(hit.distanceTo(new Vector3(54, 0, 34)) < 1e-10);
  for (let i = 0; i < 16; i++) city = resized(city, 1);
  assert.ok(Math.hypot(city.offset.x, city.offset.z) < 1e-9);
  assert.equal(city.size, 100);
});
test('a lone tree remains in place and an empty city has no pivot drift', () => {
  let t = { ...blank(), size: 35 };
  t = resized(t, -1);
  assert.deepEqual(t.offset, { x: 0, z: 0 });
  t.items.push({ x: -30, z: -4, type: 'tree' });
  const next = resized(t, 1);
  assert.ok(Math.abs(-30 * metres(next) + next.offset.x + 30 * metres(t)) < 1e-9);
});
