import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Group, Matrix4, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts, makeModel } from '../src/models.js';
import { blank, point, addPath } from '../src/map.js';
import { addRail, addTrain, railCrossings } from '../src/rail.js';
import { RailTraffic } from '../src/rail-traffic.js';
import { railView } from '../src/rail-view.js';

function setup(town) {
  const world = new Group(), view = railView(world, batch, parts);
  const traffic = new RailTraffic(town);
  view.sync(town);
  view.step(traffic);
  return { view, traffic, mesh: name => world.getObjectByName(name) };
}

function location(mesh, index, x = 0, z = 0) {
  const matrix = new Matrix4();
  mesh.getMatrixAt(index, matrix);
  return new Vector3(x, 0, z).applyMatrix4(matrix);
}

test('the five railway badges batch correctly and the clock tower station stays inside its plot', () => {
  for (let i = 0; i < 5; i++) {
    const mesh = batch(makeModel('rail', i));
    const pos = mesh.geometry.attributes.position;
    assert.ok(pos.count > 0);
    for (let j = 0; j < pos.count; j++) {
      const r = Math.hypot(pos.getX(j), pos.getZ(j));
      assert.ok(Number.isFinite(r));
      if (i === 2) assert.ok(r < 1.28);
    }
  }
});

test('a bare circular rail has no end buffers and both sets of rolling stock share its track', () => {
  const town = blank(), loop = [point(-8, -8), point(8, -8), point(8, 8), point(-8, 8), point(-8, -8)];
  assert.equal(addRail(town, 4, loop), '');
  const { view, traffic, mesh } = setup(town);
  const track = mesh('tracks').geometry;
  track.computeBoundingBox();
  assert.ok(track.boundingBox.max.y < .1);
  assert.equal(mesh('steam'), undefined);
  for (const type of [0, 1]) assert.equal(addTrain(town, point(0, -8), type), '');
  traffic.sync(town);
  view.sync(town);
  view.step(traffic);
  assert.equal(mesh('steam').count, 1);
  assert.equal(mesh('diesel').count, 1);
  assert.equal(mesh('coach').count, 2);
  assert.equal(mesh('crates').count, 1);
});

test('both train types fit the clearance envelope and follow the simulated cars without flipping', () => {
  const town = blank();
  assert.equal(addRail(town, 0, [point(-8, 0), point(8, 0)]), '');
  assert.equal(addRail(town, 1, [point(-8, 4), point(8, 4)]), '');
  const { view, traffic, mesh } = setup(town);
  for (const name of ['steam', 'coach', 'diesel', 'timber', 'crates']) {
    const m = mesh(name);
    assert.equal(m.count, name === 'coach' ? 2 : 1);
    m.geometry.computeBoundingBox();
    const { min, max } = m.geometry.boundingBox;
    assert.ok(min.z >= -0.61 && max.z <= 0.61);
    assert.ok(min.x >= -0.415 && max.x <= 0.415);
    assert.ok(Math.abs(min.y) < 1e-6);
  }
  for (let frame = 0; frame < 700; frame++) traffic.step(1 / 60, [], frame / 60);
  view.step(traffic);
  for (const [i, name] of ['steam', 'diesel'].entries()) {
    const train = traffic.trains[i], loco = mesh(name);
    assert.equal(train.direction, -1);
    assert.ok(Math.abs(location(loco, 0).x - train.cars[0].x) < 1e-5);
    assert.ok(location(loco, 0, 0, 0.5).x > location(loco, 0).x);
  }
});

test('a switch adds two continuous tracks to one shared static mesh and clears on erase', () => {
  const town = blank();
  assert.equal(addRail(town, 0, [point(-8, 0), point(8, 0)]), '');
  const { view, mesh } = setup(town);
  const plain = mesh('tracks').geometry;
  assert.equal(addRail(town, 3, [point(0, 0), point(6, 5)]), '');
  view.sync(town);
  const geometry = mesh('tracks').geometry;
  assert.ok(geometry.attributes.position.count > plain.attributes.position.count);
  geometry.computeBoundingBox();
  assert.ok(geometry.boundingBox.max.z >= 5);
  view.sync(structuredClone(town));
  assert.equal(mesh('tracks').geometry, geometry);
  view.sync(blank());
  assert.equal(mesh('railway').children.length, 0);
});

test('barriers lift, flash while reserved, then block both approaches across a wide road', () => {
  const town = blank();
  addPath(town, [point(0, -7), point(0, 7)], { lanes: 3 });
  assert.equal(addRail(town, 0, [point(-10, 0), point(10, 0)]), '');
  const { view, mesh } = setup(town);
  const [crossing] = railCrossings(town), gates = mesh('barriers'), lamps = mesh('crossing-lights');
  assert.equal(gates.count, 2);
  assert.ok(view.materials.includes(lamps.material));
  const color = () => {
    const c = new Color();
    lamps.getColorAt(0, c);
    return c.getHex();
  };
  const raised = location(gates, 0, 1).y, dark = color();
  const waiting = { trains: [], closed: new Set([crossing.id]), gate: () => 0, time: 0 };
  view.step(waiting);
  assert.equal(location(gates, 0, 1).y, raised);
  assert.notEqual(color(), dark);
  view.step({ ...waiting, gate: () => 0.5 });
  const partial = location(gates, 0, 1).y;
  assert.ok(partial > 1 && partial < raised);
  view.step({ ...waiting, gate: () => 1 });
  for (const i of [0, 1]) {
    const base = location(gates, i), tip = location(gates, i, 1);
    assert.ok(Math.abs(base.y - tip.y) < 1e-6);
    assert.ok(Math.abs(base.z) === 1.5 && Math.abs(base.z - tip.z) < 1e-6);
    assert.ok(Math.abs(tip.x - base.x) > crossing.half * 2);
  }
  view.sync(blank());
  assert.equal(mesh('barriers'), undefined);
});
