import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { blank, point as p, roadEnds, addPath, distance, roadWidth } from '../src/map.js';
import { addWater } from '../src/water.js';
import { connections, layoutError, roadEdit } from '../src/connections.js';
import { ferryHousePosition, ferryRoutes, hitFerry, validFerries } from '../src/ferry.js';
import { FerryTool, removeFerry } from '../src/ferry-tool.js';
import { ferryGuide } from '../src/ferry-guide.js';
import { joinGuide } from '../src/join-guide.js';
import { Traffic } from '../src/traffic.js';
import { CityStore } from '../src/city-store.js';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';

function setup(lake = false) {
  const town = blank(), tool = new FerryTool();
  if (lake) addWater(town, 'lake', [p(-5,-5), p(5,-5), p(5,5), p(-5,5)]);
  else addWater(town, 'river', [p(0,-12), p(0,12)]);
  return { town, tool, a: p(lake ? -5 : -1, 0), b: p(lake ? 5 : 1, 0) };
}

test('the first tap pins the preview only, a failed second tap can be retried and undo leaves no roads', () => {
  const { town, tool, a, b } = setup();
  const original = structuredClone(town);
  assert.match(tool.finish(blank(), a, a).error, /Fluss/);
  const hover = tool.preview(town, a);
  assert.ok(hover.first);
  assert.equal(tool.pending, false);
  assert.ok(!tool.finish(town, a, a).error);
  assert.ok(tool.pending);
  assert.deepEqual(tool.preview(town, null).first, hover.first);
  for (const invalid of [a, p(25, 30)]) {
    assert.ok(tool.finish(town, invalid, invalid).error);
    assert.ok(tool.pending);
    assert.deepEqual(town, original);
  }
  const plan = tool.preview(town, b);
  assert.deepEqual(plan.first, hover.first);
  assert.ok(plan.next);
  tool.clear();
  assert.ok(!tool.pending && !tool.preview(town, null).first);
  assert.deepEqual(town, original);
});

test('both house meshes, road stubs and pluses are visible before committing the pair', () => {
  const { town, tool, a, b } = setup(true);
  const world = new Group(), joins = joinGuide(world), view = ferryGuide(world, batch, parts, joins);
  const houses = () => world.children.filter(g => g.name === 'ferry-guide' && g.visible);
  const markers = world.getObjectByName('join-guide');
  view.show(tool.preview(town, a));
  assert.equal(houses().length, 1);
  assert.equal(markers.geometry.instanceCount, 1);
  tool.finish(town, a, a);
  view.show(tool.preview(town, b));
  assert.equal(houses().length, 2);
  assert.equal(markers.geometry.instanceCount, 2);
  assert.equal(town.edges.length, 0);
  const { next } = tool.finish(town, b, b);
  for (const [i, end] of roadEnds(next).entries()) {
    const { children: [road, house], position } = houses()[i];
    assert.ok(house.geometry.attributes.position.count > 150);
    assert.ok(road.visible);
    assert.equal(road.scale.z, distance(end, position));
    assert.ok(Math.abs(Math.sin(house.rotation.y) - (i ? -1 : 1)) < 1e-6);
  }
  view.hide();
  assert.equal(houses().length, 0);
});

for (const lake of [false, true]) {
  test((lake ? 'lake' : 'river') + ' starts without roads, accepts both extensions, saves and carries a car across', () => {
    const { town, tool, a, b } = setup(lake);
    const { next } = tool.finish(town, a, b);
    assert.equal(next.edges.length, 2);
    assert.equal(next.ferries.length, 1);
    assert.ok(!tool.pending);
    assert.equal(town.edges.length, 0);
    const ends = roadEnds(next);
    assert.equal(ends.length, 2);
    for (const end of ends) {
      const cursor = p(end.x + 0.3, end.z - 0.4);
      const snap = connections(next, 'road').target(cursor);
      assert.equal(distance(snap, end), 0);
      const far = p(Math.sign(end.x) * 20, 0);
      assert.equal(roadEdit(next, end.x < 0 ? [far, snap] : [snap, far], 'plain'), '');
    }
    assert.ok(validFerries(next));
    assert.equal(layoutError(next), '');
    next.cars.push({ id: next.serial++, variant: 0, x: -18, z: 0.42 });
    const data = new Map();
    const store = new CityStore({ length: 0, setItem: (k,v) => data.set(k,v), getItem: k => data.get(k) });
    const loaded = store.read(store.save('Ufer', next).id);
    assert.deepEqual(loaded, next);
    const traffic = new Traffic(loaded, loaded.cars);
    const [car] = traffic.cars;
    let onboard = false;
    for (let frame = 0; frame < 60 * 40 && car.x < 17; frame++) {
      traffic.update(1 / 60);
      if (car.ferry != null) onboard = true;
    }
    assert.ok(onboard && car.x >= 17);
    removeFerry(loaded, 0);
    assert.equal(loaded.edges.length, 4);
    assert.equal(loaded.ferries.length, 0);
  });
}

test('reuse a wide approach, erase via its house and only remove the unused automatic stub', () => {
  const { town, tool, a, b } = setup(true);
  addPath(town, [p(-18,0), p(-7,0)], { lanes: 2 });
  const original = structuredClone(town);
  const { next } = tool.finish(town, a, b);
  assert.equal(next.edges.length, 2);
  const [route] = ferryRoutes(next);
  const house = ferryHousePosition(route.from, route.points[0], roadWidth(next.edges[0]) / 2);
  assert.equal(hitFerry(next, house), 0);
  removeFerry(next, 0);
  assert.deepEqual(next.nodes, original.nodes);
  assert.deepEqual(next.edges, original.edges);
  assert.deepEqual(town, original);
});
