import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { batch } from '../src/land.js';
import { brushDig, digView } from '../src/dig.js';
import { makeModel, parts } from '../src/models.js';
import { blank, point, radius } from '../src/map.js';
import { Wildlife } from '../src/wildlife.js';

function add(town, variant, x, z = 0) {
  const item = { type: 'dig', variant, id: town.serial++, x, z, yaw: Math.PI / 2 };
  town.items.push(item);
  return item;
}

test('three strokes reveal a T-Rex in the nearest free museum, with no duplicate finds', () => {
  const town = blank(), field = add(town, 0, 0), far = add(town, 2, 8), near = add(town, 2, -4);
  const original = structuredClone(town);
  assert.match(brushDig(town, near).error, /Sandfeld/);
  assert.ok(brushDig(town, point(1.29, 0)).error);
  assert.deepEqual(town, original);
  for (const stage of [1, 2, 3]) {
    const { message } = brushDig(town, point(1.21, 0));
    assert.ok(message);
    assert.equal(field.progress, stage);
    assert.equal(field.transferred, stage);
    assert.equal(near.progress, stage);
    assert.equal(far.progress, undefined);
  }
  const done = structuredClone(town);
  assert.ok(brushDig(town, field).error);
  assert.deepEqual(town, done);
  const second = add(town, 0, -8);
  assert.ok(brushDig(town, second).message);
  assert.equal(near.progress, 3);
  assert.equal(far.progress, 1);
});

test('queued fossils survive a reload and fill a newly placed gallery one by one', () => {
  const town = blank(), field = add(town, 0, 0);
  for (let i = 1; i <= 3; i++) {
    assert.match(brushDig(town, field).message, /Museum/);
    assert.equal(field.progress, i);
    assert.equal(field.transferred ?? 0, 0);
  }
  assert.match(brushDig(town, field).error, /Museum/);
  const next = JSON.parse(JSON.stringify(town));
  const museum = add(next, 2, 4);
  museum.progress = 2;
  assert.ok(brushDig(next, field).message);
  assert.equal(museum.progress, 3);
  assert.equal(next.items[0].transferred, 1);
  assert.match(brushDig(next, field).error, /Museum/);
  const other = add(next, 2, -5);
  for (let i = 2; i <= 3; i++) {
    assert.ok(brushDig(next, field).message);
    assert.equal(next.items[0].transferred, i);
    assert.equal(other.progress, i - 1);
  }
  assert.equal(field.transferred, undefined);
});

test('all six models batch above ground and the three dinosaurs roam within their plot clearance', () => {
  const town = blank();
  for (let variant = 0; variant < 6; variant++) {
    const pos = batch(makeModel('dig', variant)).geometry.attributes.position;
    assert.ok(pos.count > 0);
    for (let i = 0; i < pos.count; i++) {
      assert.ok(Math.hypot(pos.getX(i), pos.getZ(i)) <= radius('dig', variant));
      assert.ok(pos.getY(i) >= -1e-6 && Number.isFinite(pos.getY(i)));
    }
    if (variant !== 1) add(town, variant, variant * 5);
  }
  const wildlife = new Wildlife();
  wildlife.sync(town);
  assert.equal(wildlife.poses.size, 3);
  for (let i = 0; i < 400; i++) wildlife.step(1 / 60);
  for (const dino of town.items.slice(-3)) {
    const pose = wildlife.poses.get(dino.id);
    assert.ok(Math.hypot(pose.x - dino.x, pose.z - dino.z) > 0.1);
  }
});

test('strokes animate from the rotated field to the gallery, while loading and undo stay quiet', () => {
  const world = new Group(), view = digView(world, batch, parts), town = blank();
  const field = add(town, 0, 0), gallery = add(town, 2, 6);
  const mesh = name => world.getObjectByName(name);
  view.sync(town);
  const before = mesh('dig-sites');
  assert.equal(mesh('brush'), undefined);
  view.sync(structuredClone(town));
  assert.equal(mesh('dig-sites'), before);
  const original = structuredClone(town);
  for (let i = 1; i <= 3; i++) {
    assert.ok(brushDig(town, field).message);
    view.sync(town);
    assert.ok(mesh('brush').visible);
    assert.ok(Math.abs(mesh('brush').position.x - field.x) < 1e-6);
    view.step(0.7);
    assert.ok(!mesh('brush').visible);
    const find = mesh('find');
    assert.ok(find.visible && find.position.y > 2);
    assert.ok(find.position.x > field.x && find.position.x < gallery.x);
    view.step(1);
    assert.equal(mesh('find'), undefined);
  }
  assert.ok(mesh('dig-sites').geometry.attributes.position.count > before.geometry.attributes.position.count);
  view.sync(original);
  assert.equal(mesh('find'), undefined);
  assert.ok(!mesh('brush').visible);
  view.sync(blank());
  assert.equal(mesh('dig-sites'), undefined);
});
