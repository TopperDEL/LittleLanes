import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, demo, distance, nearest, onRoad, point, radius } from '../src/map.js';
import { showcase } from '../src/showcase.js';
import { footways, thiefPath, thiefPathValid } from '../src/thief-path.js';

function townWith(...items) {
  return { ...blank(), items };
}

const house = { type: 'house', variant: 0, x: 0, z: 0 };

test('only houses and businesses are targets, and even one cottage offers a winding route', () => {
  const services = townWith({ type: 'bank', x: 10, z: -6 }, { type: 'depot', variant: 1, x: 10, z: 10 });
  assert.equal(thiefPath(services), null);
  const town = townWith(house);
  const a = thiefPath(town, () => 0), b = thiefPath(town, () => 0.51);
  assert.equal(a.target, house);
  assert.notDeepEqual(a.points[0], b.points[0]);
  assert.ok(a.points.filter(p => p.hide).length >= 1);
  assert.equal(a.points[0].hide, false);
  assert.equal(a.points.at(-1).hide, false);
  assert.equal(distance(house, a.points.at(-1)), 0);
  assert.ok(thiefPathValid(town, a) && thiefPathValid(town, b));
  town.items.push({ type: 'shop', x: -8, z: -2 });
  assert.equal(thiefPath(town, () => 0.9).target.type, 'shop');
});

test('the approach passes real cover and lines up with the rotated, off-centre bookshop door', () => {
  for (const type of ['tree', 'bank']) {
    const cover = { type, x: 0, z: 5 };
    const path = thiefPath(townWith(house, cover), () => 0);
    assert.ok(path.points.some(p => p.hide && distance(cover, p) < radius(cover) + 0.35));
  }
  const shop = { type: 'neighbourhood', variant: 2, x: 2, z: 3, yaw: Math.PI / 2 };
  const { points } = thiefPath(townWith(shop), () => 0);
  assert.ok(Math.abs(points.at(-1).z - (shop.z - 0.684)) < 1e-6);
  assert.ok(Math.abs(points.at(-2).x - shop.x - 1.6) < 1e-6);
  assert.equal(points.at(-1).z, points.at(-2).z);
});

test('both playable towns have varied reversible runs with no stops in a traffic lane', () => {
  let seed = 134;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (const town of [demo(), showcase()]) {
    const original = structuredClone(town), targets = new Set(), { clear } = footways(town);
    for (let i = 0; i < 12; i++) {
      const route = thiefPath(town, random);
      assert.ok(thiefPathValid(town, route));
      const { points, target } = route;
      targets.add(target);
      assert.ok(points.length >= 4 && points.length <= 6);
      for (let j = 1; j < points.length - 1; j++) {
        assert.ok(distance(points[j], target) < distance(points[j - 1], target));
        assert.ok(!onRoad(nearest(town, points[j - 1])));
        assert.ok(clear(points[j], points[j - 1]));
      }
    }
    assert.ok(targets.size > 1);
    assert.deepEqual(town, original);
  }
});

test('a tour near the edge stays on the board, while XR can still use the same open space', () => {
  const town = townWith({ ...house, z: 8.5 });
  const inBounds = p => Math.abs(p.x) < 17.2 && Math.abs(p.z) < 13.7;
  const xr = thiefPath(town, () => 0);
  assert.ok(!inBounds(xr.points[0]));
  const tour = thiefPath(town, () => 0, inBounds);
  assert.ok(tour.points.every(inBounds));
  assert.ok(thiefPathValid(town, tour));
  for (const blocked of xr.points.slice(-2))
    assert.equal(thiefPath(town, () => 0, p => distance(p, blocked) > 0.01), null);
});

test('walking checks the entire segment against obstacles but allows crossing a normal street', () => {
  const a = point(-6, 0), b = point(6, 0);
  const town = { ...blank(), nodes: [{ id: 1, x: 0, z: -8 }, { id: 2, x: 0, z: 8 }], edges: [{ a: 1, b: 2 }] };
  const { clear } = footways(town);
  assert.ok(clear(a, b) && clear(b, a));
  const points = [point(0, -6), point(0, 6)];
  for (const obstacles of [
    { items: [house] }, { items: [{ type: 'airfield', yaw: 0, x: 0, z: 0 }] },
    { terrain: [{ x: 0, z: 0, r: 1 }] },
    { fences: [{ ...points[0], end: points[1] }] },
    { edges: [{ a: 1, b: 2, structure: 'bridge' }] },
    { rails: [{ points }] }, { water: [{ kind: 'river', points }] },
    { water: [{ kind: 'lake', points: [...points, point(1, 0)] }] },
  ]) assert.equal(footways({ ...town, ...obstacles }).clear(a, b), false);
});

test('a cloned town keeps the trip, but a moved door or new obstacle on the return route cancels it', () => {
  const town = townWith({ ...house }), route = thiefPath(town, () => 0);
  const copy = structuredClone(town);
  copy.items.unshift({ type: 'tree', x: 50, z: 50 });
  assert.ok(thiefPathValid(copy, route));
  copy.items[1].yaw = Math.PI;
  assert.equal(thiefPathValid(copy, route), false);
  copy.items.pop();
  assert.equal(thiefPathValid(copy, route), false);
  const [a, b] = route.points, z = (a.z + b.z) / 2;
  town.fences = [{ x: -10, z, end: point(10, z) }];
  assert.equal(thiefPathValid(town, route), false);
  town.fences = [{ x: -10, z: 0.7, end: point(10, 0.7) }];
  assert.equal(thiefPath(town, () => 0), null);
});
