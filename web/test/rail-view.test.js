import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Group, Matrix4, Raycaster, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts, makeModel } from '../src/models.js';
import { blank, point, addPath } from '../src/map.js';
import { addRail, addTrain, railCrossings, validRails } from '../src/rail.js';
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

test('both train types fit the clearance envelope and face forwards on both legs', () => {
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
  for (const [frames, direction] of [[180, 1], [520, -1]]) {
    for (let frame = 0; frame < frames; frame++) traffic.step(1 / 60);
    view.step(traffic);
    for (const [i, name] of ['steam', 'diesel'].entries()) {
      const train = traffic.trains[i], loco = mesh(name), x = location(loco, 0).x;
      assert.equal(train.direction, direction);
      assert.ok(train.speed > 0);
      assert.ok(Math.abs(x - train.cars[0].x) < 1e-5);
      assert.ok((location(loco, 0, 0, 0.5).x - x) * direction > 0);
      assert.ok((x - location(mesh(i ? 'timber' : 'coach'), 0).x) * direction > 1.3);
    }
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

// Sample the actual upward-facing steel, as seen by a player. A ray that
// falls through to a sleeper, crossing deck or ballast is a visible gap.
function steelAt(mesh, x, z) {
  const ray = new Raycaster(new Vector3(x, 1, z), new Vector3(0, -1, 0));
  const hits = ray.intersectObject(mesh);
  assert.ok(hits.some(hit => Math.abs(hit.point.y - 0.091) < 1e-6), `missing rail at ${x}, ${z}`);
}

test('rails meet across an angled connector regardless of stroke orientation', () => {
  for (const reverse of [false, true]) {
    const town = blank(), join = point(0, 0);
    // Duplicate train types keep the connector as a separate saved stroke.
    for (const x of [-10, 0]) {
      const z = x ? 0 : 6;
      assert.equal(addRail(town, 0, [point(x, z), point(x + 10, z)]), '');
    }
    const ends = [join, point(0, 6)];
    assert.equal(addRail(town, 4, reverse ? ends.reverse() : ends), '');
    assert.equal(town.rails.length, 3);
    const track = setup(town).mesh('tracks');
    for (const d of [0.02, 0.14, 0.26]) {
      steelAt(track, d, -0.28);
      steelAt(track, 0.28, -d);
      steelAt(track, -d, 6.28);
      steelAt(track, -0.28, 6 + d);
    }
  }
});

test('the outside rail of a turnout reaches the through line on either side', () => {
  for (const side of [-1, 1]) {
    const town = blank();
    assert.equal(addRail(town, 4, [point(-8, 0), point(8, 0)]), '');
    // This separate stroke can also occur after editing a branch.
    town.rails.push({ id: town.serial++, variant: 4, trains: [], points: [point(0, 0), point(6, side * 6)] });
    assert.ok(validRails(town));
    const track = setup(town).mesh('tracks');
    for (const x of [0.12, 0.15, 0.18, 0.22, 0.3]) steelAt(track, x, side * (x - 0.28 * Math.SQRT2));
  }
});

test('tight inside bends keep the railheads and ballast facing up', () => {
  const town = blank();
  // Two very close waypoints can make an inside offset shorter than its mitres.
  const points = [point(-6, 0), point(0, 0), point(0.02, 0.008), point(0.1, 0.07), point(5, 5)];
  town.rails = [{ id: town.serial++, variant: 4, trains: [], points }];
  assert.ok(validRails(town));
  const { position, normal } = setup(town).mesh('tracks').geometry.attributes;
  for (let i = 0; i < position.count; i += 3) {
    const y = position.getY(i);
    if (Math.abs(y - 0.091) > 1e-6 && Math.abs(y - 0.016) > 1e-6) continue;
    if (position.getY(i + 1) === y && position.getY(i + 2) === y) assert.ok(normal.getY(i) > 0);
  }
});

test('both rails remain above the crossing deck across the full width of a road', () => {
  const town = blank();
  addPath(town, [point(0, -7), point(0, 7)], { lanes: 3 });
  assert.equal(addRail(town, 4, [point(-10, 0), point(10, 0)]), '');
  const [{ half }] = railCrossings(town), track = setup(town).mesh('tracks');
  for (const z of [-0.28, 0.28]) {
    for (let x = -half - 0.5; x <= half + 0.5; x += 0.1) steelAt(track, x, z);
  }
});

test('a turnout made of three separate strokes keeps sleepers under the through line', () => {
  const town = blank(), join = point(0, 0);
  town.rails = [point(-6, 0), point(6, 0), point(4, 4)]
    .map(end => ({ id: town.serial++, variant: 4, trains: [], points: [join, end] }));
  assert.ok(validRails(town));
  const track = setup(town).mesh('tracks');
  for (const x of [-0.53, -0.18, 0.18, 0.53]) {
    const ray = new Raycaster(new Vector3(x, 1, 0), new Vector3(0, -1, 0));
    assert.ok(ray.intersectObject(track).some(hit => Math.abs(hit.point.y - 0.055) < 1e-6));
  }
});
