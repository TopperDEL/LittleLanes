import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addFerry, ferryBlocks, ferryConflict, ferryRoutes, hitFerry, pierAt, planFerry, riverPath, routeWet, validFerries,
} from '../src/ferry.js';
import { addPath, addStructure, blank, distance, point as p } from '../src/map.js';
import { addWater, lakeFrom, waterConflict } from '../src/water.js';
import { resized } from '../src/scale.js';

const left = p(-7, 0), right = p(7, 0);
function lake(settings) {
  const town = { ...blank(), size: 35 };
  addWater(town, 'lake', lakeFrom(p(0, 0), p(5, 0)));
  addPath(town, [p(-15, 0), left], settings);
  addPath(town, [right, p(15, 0)]);
  return town;
}

test('linking two shores snaps to dry road ends, preserves the graph and resolves live node references', () => {
  const town = lake();
  assert.ok(validFerries(town));
  assert.deepEqual(ferryRoutes(town), []);
  const roads = structuredClone(town.edges), id = town.serial;
  assert.equal(addFerry(town, p(-7.3, 0.6), p(7.5, 0.4)), '');
  assert.equal(town.serial, id + 1);
  assert.deepEqual(town.edges, roads);
  assert.equal(town.ferries.length, 1);
  const [route] = ferryRoutes(town);
  assert.equal(route.id, id);
  assert.equal(route.from, town.nodes.find(n => n.id === route.a));
  assert.equal(route.to, town.nodes.find(n => n.id === route.b));
  assert.equal(distance(route.from, left), 0);
  assert.equal(distance(route.to, right), 0);
  assert.equal(route.points.length, 2);
  assert.ok(route.points[0].x < -3.8 && route.points[1].x > 3.8);
  assert.ok(routeWet(town.water[0], route.points));
  for (const snapshot of [town, JSON.parse(JSON.stringify(town)), resized(town, 1)]) {
    assert.ok(validFerries(snapshot));
    assert.ok(!ferryConflict(snapshot));
    assert.ok(!waterConflict(snapshot));
  }
  for (const q of [p(0, 0), p(-6, 0), p(5, 0.1)]) assert.equal(hitFerry(town, q), 0);
  assert.equal(hitFerry(town, p(0, 4)), -1);
  assert.ok(ferryBlocks(town, { type: 'tree', x: -5.8, z: 0.6 }));
  assert.ok(!ferryBlocks(town, { type: 'tree', x: -6, z: 4 }));
});

test('river routes preserve bends, run in either direction and use round caps at the first and last vertex', () => {
  const town = blank(), points = [p(0, -8), p(0, 0), p(2, 3), p(2, 8)];
  addWater(town, 'river', points);
  const river = town.water[0];
  const full = riverPath(river, p(0, -10), p(2, 10));
  assert.deepEqual(full, points);
  assert.ok(routeWet(river, full));
  assert.ok(!routeWet(river, [points[0], points.at(-1)]));
  assert.equal(riverPath(river, p(0, -10), p(0, -9)), null);
  const a = p(-3, -6), b = p(5, 6);
  addPath(town, [p(-13, -6), a]);
  addPath(town, [b, p(15, 6)]);
  assert.equal(addFerry(town, b, a), '');
  const [route] = town.ferries;
  assert.deepEqual(route.points, [p(2, 6), p(2, 3), p(0, 0), p(0, -6)]);
  assert.ok(!ferryConflict(town));
  route.points[1].x = 9;
  assert.ok(ferryConflict(town));
  assert.equal(river.points[2].x, 2);
});

test('a short straight crossing fits the full hull inside a two-unit river', () => {
  const town = blank();
  addWater(town, 'river', [p(0, -8), p(0, 8)]);
  const a = p(-3, 0), b = p(3, 0);
  addPath(town, [p(-12, 0), a]);
  addPath(town, [p(12, 0), b]);
  assert.equal(addFerry(town, a, b), '');
  const [{ points }] = town.ferries;
  assert.ok(distance(...points) > 0.2 && distance(...points) < 0.4);
  assert.ok(routeWet(town.water[0], points));
  assert.ok(!routeWet(town.water[0], [p(-0.3, 0), p(0.3, 0)]));
  assert.ok(!ferryConflict(town));
});

test('two water bodies and concave lakes cannot create an overland shortcut', () => {
  for (const lakes of [
    [lakeFrom(p(-3, 0), p(-1, 0)), lakeFrom(p(3, 0), p(1, 0))],
    [[p(-5, -4), p(5, -4), p(5, 4), p(1, 4), p(1, -2), p(-1, -2), p(-1, 4), p(-5, 4)]],
  ]) {
    const town = lake();
    delete town.water;
    for (const shore of lakes) assert.equal(addWater(town, 'lake', shore), '');
    const before = structuredClone(town);
    assert.ok(addFerry(town, left, right));
    assert.deepEqual(town, before);
    for (const shape of town.water) assert.ok(!routeWet(shape, [p(-3, 0), p(3, 0)]));
  }
});

test('rejects invalid endpoints and one-way, elevated, occupied or through roads without spending IDs', () => {
  const oneWay = lake({ direction: 'reverse' });
  assert.ok(addFerry(oneWay, left, right));
  const town = lake();
  const before = structuredClone(town);
  for (const q of [left, p(0, 0), p(NaN, 0), p(10, -5), p(15, 0)]) assert.ok(addFerry(town, left, q));
  assert.deepEqual(town, before);
  assert.equal(addFerry(town, left, right), '');
  const saved = structuredClone(town);
  assert.ok(addFerry(town, right, left));
  assert.deepEqual(town, saved);
  for (const change of [
    t => { t.edges[0].direction = 'forward'; },
    t => { t.edges[1].structure = 'bridge'; },
    t => { t.edges.shift(); },
    t => { t.ferries[0].a = t.ferries[0].b; },
    t => { t.ferries[0].id = t.serial; },
    t => { t.ferries[0].points = []; },
    t => { t.ferries[0].points[0].x = Infinity; },
    t => { t.ferries[0].points[1] = t.ferries[0].points[0]; },
    t => { t.ferries = Array(17).fill(t.ferries[0]); },
    t => addPath(t, [left, p(-7, 4)]),
  ]) {
    const copy = structuredClone(town);
    change(copy);
    assert.ok(!validFerries(copy));
    assert.ok(ferryConflict(copy));
  }
});

test('piers and sailing routes still require water but can overlap scenery and other networks', () => {
  const dry = lake();
  assert.equal(addFerry(dry, left, right), '');
  delete dry.water;
  assert.ok(ferryConflict(dry));
  for (const change of [
    t => { t.fences = [{ x: -6, z: -2, end: p(-6, 2) }]; },
    t => { t.items.push({ type: 'tree', x: 6, z: 0 }); },
    t => { t.rails = [{ points: [p(-6, -8), p(-6, 8)] }]; },
    t => addStructure(t, p(0, -11), p(0, 11), { structure: 'bridge' }),
    t => addPath(t, [p(6, -4), p(6, 4)]),
    t => { t.nodes.find(n => n.x === -7).x = -5.5; },
  ]) {
    const town = lake();
    assert.equal(addFerry(town, left, right), '');
    change(town);
    assert.ok(!ferryConflict(town));
  }
  const tunnel = lake();
  assert.equal(addStructure(tunnel, p(0, -11), p(0, 11), { structure: 'tunnel' }), '');
  assert.equal(addFerry(tunnel, left, right), '');
  assert.ok(!ferryConflict(tunnel));
  assert.ok(ferryConflict(resized(tunnel, 4)));
});

test('two services cannot cross on open water or reuse a landing', () => {
  const town = lake();
  addPath(town, [p(0, -15), p(0, -7)]);
  addPath(town, [p(0, 7), p(0, 15)]);
  assert.equal(addFerry(town, left, right), '');
  const before = structuredClone(town);
  assert.ok(addFerry(town, left, p(0, 7)));
  assert.ok(addFerry(town, p(0, -7), p(0, 7)));
  assert.deepEqual(town, before);
});

test('the preview snaps to the shore roads and exactly matches the committed route', () => {
  const town = lake();
  const old = structuredClone(town);
  const a = pierAt(town, p(-7.3, 0.6)), b = pierAt(town, p(7.7, -0.5));
  assert.equal(pierAt(town, p(0, 0)), undefined);
  const route = planFerry(town, a, b);
  assert.deepEqual(town, old);
  assert.equal(addFerry(town, left, right), '');
  assert.deepEqual(route, town.ferries[0]);
});
