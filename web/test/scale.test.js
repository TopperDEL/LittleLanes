import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { sampleOffset, applyScale, resized, scaleControls, DEFAULT_SIZE, metres } from '../src/scale.js';
import { addPath, blank, point, demo } from '../src/map.js';
import { RIVER_WIDTH } from '../src/water.js';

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
test('every road node and spawn stays fixed through resize, save and reload', () => {
  const root = new Group(),
    content = new Group();
  root.position.set(1, 0.73, -3);
  root.rotation.y = 0.8;
  root.add(content);
  const old = { ...blank(), offset: { x: 2, z: -7 } };
  addPath(old, [point(34, 90), point(54, 34), point(57, 35)]);
  old.cars.push(point(44, 62));
  old.items.push({ type: 'tree', x: -30, z: -4 });
  const positions = (city) => {
    applyScale(content, city);
    return [...city.nodes, ...city.cars, ...city.items].map((p) =>
      content.localToWorld(new Vector3(p.x, 0, p.z)),
    );
  };
  const before = positions(old);
  let city = old;
  for (const step of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      city = JSON.parse(JSON.stringify(resized(city, step)));
      positions(city).forEach((p, j) => assert.ok(p.distanceTo(before[j]) < 1e-10));
    }
    assert.equal(resized(city, step), city);
  }
  assert.equal(old.size, undefined);
  assert.equal(city.size, 100);
  assert.deepEqual(city.offset, old.offset);
});
test('a roadside house keeps its chosen room position even as the verge moves over it', () => {
  const city = { ...blank(), size: 35 };
  addPath(city, [point(0, 0), point(20, 0)]);
  city.items.push({ type: 'house', x: 7, z: -2.25 });
  const next = resized(city, 1);
  const house = next.items[0];
  assert.ok(Math.abs(house.x * metres(next) - 7 * metres(city)) < 1e-9);
  assert.ok(Math.abs(house.z * metres(next) + 2.25 * metres(city)) < 1e-9);
  assert.equal(resized(next, -1).items[0].z, -2.25);
});

test('resizing uses the moving vehicle position without mutating its saved spawn', () => {
  const town = { ...blank(), size: 35, cars: [{ id: 8, x: 1, z: 2, variant: 1 }] };
  const next = resized(town, 1, [{ id: 8, x: 9, z: 2 }]);
  assert.ok(Math.abs(next.cars[0].x * metres(next) - 9 * metres(town)) < 1e-10);
  assert.equal(next.cars[0].variant, 1);
  assert.equal(town.cars[0].x, 1);
});

test('sample bounds stay centred on the hand target while sizing and after reload', () => {
  const town = demo();
  const target = { x: -1.7, z: 2.4 };
  for (const size of [20, 35, 100]) {
    town.size = size;
    town.offset = sampleOffset(town, target);
    const group = new Group();
    applyScale(group, JSON.parse(JSON.stringify(town)));
    for (const axis of ['x', 'z']) {
      const values = [...town.nodes, ...town.items].map(
        (p) => group.position[axis] + p[axis] * group.scale[axis],
      );
      assert.ok(Math.abs((Math.min(...values) + Math.max(...values)) / 2 - target[axis]) < 1e-8);
    }
  }
});

test('river banks and the entire shoreline contribute to placement and the drawn points stay anchored', () => {
  const town = { ...blank(), size: 35, water: [
    { kind: 'river', points: [point(-12, 3), point(-10, -5), point(-6, -8)] },
    { kind: 'lake', points: [point(3, 6), point(8, 4), point(7, 11)] },
  ] };
  const target = point(2.5, 1);
  const original = structuredClone(town);
  for (const next of [town, resized(town, 1), resized(town, -1)]) {
    const unit = metres(next);
    const [river, lake] = next.water;
    const low = point(river.points[0].x - RIVER_WIDTH / 2, river.points[2].z - RIVER_WIDTH / 2);
    const high = point(lake.points[1].x, lake.points[2].z);
    const offset = sampleOffset(next, target);
    for (const axis of ['x', 'z']) {
      assert.ok(Math.abs((low[axis] + high[axis]) * unit / 2 + offset[axis] - target[axis]) < 1e-10);
      next.water.forEach((shape, i) => shape.points.forEach((p, j) => {
        assert.ok(Math.abs(p[axis] * unit - town.water[i].points[j][axis] * metres(town)) < 1e-10);
      }));
    }
  }
  assert.deepEqual(town, original);
  assert.equal(resized(blank(), -1).water, undefined);
});
