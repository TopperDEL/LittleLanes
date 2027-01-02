import test from 'node:test';
import assert from 'node:assert/strict';
import { addPath, blank, distance, point as p } from '../src/map.js';
import { addWater, waterConflict, waterGap } from '../src/water.js';
import { planFerry, routeWet } from '../src/ferry.js';
import { ferrySite } from '../src/ferry-site.js';

function pair(kind, points, from, to) {
  const town = blank();
  assert.equal(addWater(town, kind, points), '');
  const before = structuredClone(town);
  const a = ferrySite(town, from);
  assert.equal(typeof a, 'object', String(a));
  const b = ferrySite(town, to, a);
  assert.equal(typeof b, 'object', String(b));
  assert.deepEqual(town, before);
  assert.deepEqual(ferrySite(town, from), a);
  assert.deepEqual(ferrySite(town, to, a), b);
  for (const site of [a, b]) {
    assert.equal(site.shape, town.water[0]);
    assert.ok(waterGap(site.shape, site.shore) > 1.25);
    assert.ok(Math.abs(distance(site.shore, site.connector) - 3.8) < 1e-6);
    assert.equal(waterGap(site.shape, site.berth), 0);
    addPath(town, [site.connector, site.shore]);
  }
  assert.ok(!waterConflict(town));
  const route = planFerry(town, a.shore, b.shore);
  assert.equal(typeof route, 'object', String(route));
  assert.ok(routeWet(a.shape, route.points));
  assert.deepEqual(b.berth, route.points.at(-1));
  return { a, b, route };
}

test('a short crossing snaps straight across without any existing roads', () => {
  for (const sign of [-1, 1]) {
    const { a, b, route } = pair('river', [p(0, -10), p(0, 10)], p(sign * 0.3, 1), p(-sign * 4.5, 2.2));
    assert.deepEqual(a.shore, p(sign * 2.6, 1));
    assert.deepEqual(b.shore, p(-sign * 2.6, 1));
    assert.deepEqual(route.points, [a.berth, b.berth]);
  }
});

test('a winding river supports landings inside and outside a kink and at its round caps', () => {
  const bends = [p(-10, 0), p(0, 0), p(0, 12)];
  for (const q of [p(-2, 1), p(-0.8, 0.8), p(0.5, -0.5), p(0, 0)]) {
    pair('river', bends, q, p(1, 8));
  }
  const { route } = pair('river', bends, p(-11, 0), p(0, 13));
  assert.deepEqual(route.points, bends);
  pair('river', bends, p(-1, 12), p(1, 12));
});

test('freehand lakes accept both windings, the closing edge, corners and taps in the water', () => {
  const bank = [p(-6, -5), p(1, -6), p(6, -5), p(6, 5), p(-6, 5)];
  for (const points of [bank, bank.slice().reverse()]) {
    const { a, b } = pair('lake', points, p(-4.2, 1), p(7.5, -1));
    assert.equal(a.shore.x, -7.6);
    assert.equal(b.shore.x, 7.6);
    pair('lake', points, p(-6, -5), p(6, 5));
  }
});

test('a second tap cannot reuse a landing, jump to another river or cross a peninsula', () => {
  const town = blank();
  assert.equal(addWater(town, 'river', [p(0, -10), p(0, 10)]), '');
  assert.equal(addWater(town, 'river', [p(20, -10), p(20, 10)]), '');
  const first = ferrySite(town, p(-1, 0));
  assert.equal(first.shape, town.water[0]);
  assert.equal(typeof ferrySite(town, p(-1, 0.5), first), 'string');
  assert.equal(typeof ferrySite(town, p(19, 0), first), 'string');
  const lake = blank();
  assert.equal(addWater(lake, 'lake', [p(-6, -5), p(6, -5), p(6, 5), p(1, 5),
    p(1, -2), p(-1, -2), p(-1, 5), p(-6, 5)]), '');
  const left = ferrySite(lake, p(-6, 1));
  assert.equal(left.shape, lake.water[0]);
  assert.equal(typeof ferrySite(lake, p(6, 1), left), 'string');
});

test('a diagonal lake crossing snaps to the adjoining bank when the nearest pier is too oblique', () => {
  const { b } = pair('lake', [p(-6, -5), p(6, -5), p(6, 5), p(-6, 5)], p(4, -1), p(-4.5, -5));
  assert.equal(b.shore.x, -7.6);
});

test('unreachable water and invalid taps give feedback without changing the map', () => {
  const town = blank();
  assert.equal(typeof ferrySite(town, p(1, 0)), 'string');
  assert.equal(addWater(town, 'river', [p(0, -10), p(0, 10)]), '');
  const before = structuredClone(town);
  for (const q of [p(20, 0), p(NaN, 0), p(0, Infinity), null]) {
    assert.equal(typeof ferrySite(town, q), 'string');
  }
  assert.deepEqual(town, before);
});
