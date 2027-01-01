import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts, makeModel } from '../src/models.js';
import { blank, point } from '../src/map.js';
import { addRail, addTrain } from '../src/rail.js';
import { RailTraffic } from '../src/rail-traffic.js';
import { railView } from '../src/rail-view.js';
import { heightAt } from '../src/terrain.js';

function setup(town) {
  const world = new Group(), view = railView(world, batch, parts);
  const mesh = name => world.getObjectByName(name);
  view.sync(town);
  function position(name, i = 0) {
    const m = mesh(name), matrix = new Matrix4();
    assert.ok(m.count > i, name);
    m.getMatrixAt(i, matrix);
    return new Vector3().setFromMatrixPosition(matrix);
  }
  return { view, mesh, position };
}

function shuttle(type) {
  const town = blank();
  town.items = [-6, 6].map(x => ({ type: 'rail', variant: type ? 5 : 2, x, z: -1.85, yaw: 0 }));
  assert.equal(addRail(town, 4, [point(-12, 0), point(12, 0)]), '');
  assert.equal(addTrain(town, point(-6, 0), type), '');
  const rail = new RailTraffic(town), [train] = rail.trains;
  const { view, mesh, position } = setup(town);
  view.step(rail);
  function until(done) {
    for (let i = 0; i < 1200 && !done(); i++) {
      rail.step(1 / 60);
      view.step(rail);
    }
    assert.ok(done(), String(done));
  }
  return { train, mesh, position, until };
}

test('the platform queue boards, travels in both coaches, and walks out past the next queue', () => {
  const { train, mesh, position, until } = shuttle(0);
  assert.equal(mesh('leg').count, 12);
  const waiting = position('traveller-0');
  until(() => train.visit?.progress > 0.4);
  const walking = position('traveller-0');
  assert.ok(walking.z > waiting.z && walking.z < train.cars[1].z);
  until(() => !train.visit);
  assert.equal(mesh('leg').count, 6);
  assert.equal(mesh('seated').count, 3);
  assert.ok(Math.abs(position('seated', 0).x - train.cars[1].x) < 0.5);
  assert.ok(Math.abs(position('seated', 1).x - train.cars[2].x) < 0.5);

  until(() => train.visit?.progress > 0.2);
  assert.equal(mesh('seated').count, 0);
  assert.equal(mesh('leg').count, 18);
  until(() => train.visit?.progress > 0.49);
  assert.equal(mesh('leg').count, 12);
  until(() => !train.visit);
  assert.equal(mesh('seated').count, 3);
});

test('one crane lifts each load onto its wagon and another takes both off', () => {
  const { train, mesh, position, until } = shuttle(1);
  const count = name => mesh(name)?.count ?? 0;
  assert.equal(count('timberLoad'), 0);
  assert.equal(count('crateLoad'), 0);
  until(() => train.visit?.progress >= 0.25);
  const cargo = position('timberLoad'), grab = position('grab');
  assert.ok(cargo.y > 0.8 && cargo.y < grab.y);
  assert.ok(Math.hypot(grab.x - cargo.x, grab.z - cargo.z) < 1e-5);
  until(() => train.visit?.progress >= 0.75);
  assert.ok(position('timberLoad').y < 0.4 && position('crateLoad').y > 0.8);

  until(() => !train.visit && train.cars[1].x > 0);
  for (const [i, name] of ['timberLoad', 'crateLoad'].entries()) {
    const cargo = position(name), car = train.cars[i + 1];
    assert.ok(Math.hypot(car.x - cargo.x, car.z - cargo.z) < 1e-5);
  }
  until(() => train.visit?.progress >= 0.25);
  assert.equal(train.visit.loading, false);
  assert.ok(position('timberLoad').y > 0.8 && position('crateLoad').y < 0.4);
  until(() => train.visit?.progress >= 0.75);
  assert.equal(count('timberLoad'), 0);
  assert.ok(position('crateLoad').y > 0.8);
  until(() => !train.visit);
  assert.equal(count('crateLoad'), 0);
  assert.equal(train.deliveries, 1);
});

test('station props respect terrain, rotation and edits even before the first track', () => {
  const badge = batch(makeModel('rail', 5)).geometry;
  badge.computeBoundingBox();
  assert.ok(badge.boundingBox.max.y > 2);
  const town = blank(), { view, mesh, position } = setup(town);
  town.terrain = [{ x: 0, z: 0, r: 6, h: 2 }];
  town.items = Array.from({ length: 10 }, (_, i) =>
    ({ type: 'rail', variant: 2, x: i * 4, z: 0, yaw: Math.PI / 2 }));
  view.sync(town);
  assert.equal(mesh('leg').count, 60);
  const middle = position('traveller-1');
  assert.ok(Math.abs(middle.y - heightAt(town, town.items[0]) - 0.108) < 1e-5);
  assert.ok(middle.x > 0.6 && Math.abs(middle.z) < 1e-5);
  view.sync(blank());
  assert.equal(mesh('station-life').children.length, 0);
});

test('the automatic fork has a trackside lever and only the three outer ends carry buffers', () => {
  const town = blank();
  const a = point(-8, 0), b = point(8, 0), c = point(5, 6), joint = point(0, 0);
  assert.equal(addRail(town, 4, [a, b]), '');
  assert.equal(addRail(town, 4, [c, joint]), '');
  const { mesh } = setup(town);
  const attr = mesh('tracks').geometry.attributes.position;
  function tallestNear(p, radius) {
    let high = 0;
    for (let i = 0; i < attr.count; i++) {
      if (Math.hypot(attr.getX(i) - p.x, attr.getZ(i) - p.z) < radius)
        high = Math.max(high, attr.getY(i));
    }
    return high;
  }
  for (const end of [a, b, c]) assert.ok(tallestNear(end, 0.46) > 0.3);
  assert.ok(tallestNear(joint, 0.46) < 0.1);
  assert.ok(tallestNear(joint, 0.85) > 0.45);
});
