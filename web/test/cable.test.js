import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCable, addCablePath, cableBlocks, cableConflict, cablePairs, cablePath, snapCable, removeCablePost,
  MIN_CABLE, MAX_CABLE, CABLE_HEIGHT,
} from '../src/cable.js';
import { addTerrain, heightAt } from '../src/terrain.js';
import { addWater } from '../src/water.js';
import { addFence } from '../src/fences.js';
import { addGarland, garlands, removeToy } from '../src/garlands.js';
import { addPath, addStructure, blank, blocked, distance, hitToy, point as p, radius, streetOverlaps } from '../src/map.js';
import { metres, resized } from '../src/scale.js';
import { runwayFrom } from '../src/runway.js';

const alpine = (variant, x, z) => ({ type: 'alpine', variant, x, z });
const a = p(-7, 0), b = p(7, 0), c = p(0, -7), d = p(0, 7);

test('alpine plots use their own radii for placement, road clearance and erasing', () => {
  const town = blank();
  addPath(town, [c, d]);
  for (const [variant, r] of [1.65, 1.48, 1.26, 0.6].entries()) {
    const item = alpine(variant, 0, 0);
    assert.equal(radius('alpine', variant), r);
    assert.equal(radius(item), r);
    assert.equal(hitToy(item, p(0, r + 0.18)), true);
    assert.equal(hitToy(item, p(0, r + 0.2)), false);
    assert.ok(blocked(item, [alpine(3, r + 0.59, 0)]));
    assert.ok(!blocked(item, [alpine(3, r + 0.61, 0)]));
    assert.ok(streetOverlaps(town, alpine(variant, r + 0.95, 0)));
    assert.ok(!streetOverlaps(town, alpine(variant, r + 0.97, 0)));
  }
});

test('each line gets two facing towers and a distinct pair ID, erasable from either end', () => {
  for (const index of [0, 1]) {
    const town = blank();
    assert.equal(addCable(town, a, b), '');
    const [left, right] = town.items;
    assert.deepEqual([left.id, right.id, left.pair, right.pair, town.serial], [2, 3, 1, 1, 4]);
    assert.deepEqual([left.yaw, right.yaw], [Math.PI / 2, -Math.PI / 2]);
    assert.equal(addCable(town, p(5, 6), p(-5, 6)), '');
    assert.equal(addGarland(town, p(5, 9), p(-5, 9)), true);
    town.items.reverse();
    const pairs = cablePairs(town.items);
    assert.equal(pairs.size, 2);
    assert.deepEqual(pairs.get(1), [right, left]);
    removeToy(town, town.items.indexOf([left, right][index]));
    assert.deepEqual([...cablePairs(town.items).keys()], [4]);
    assert.equal(garlands(town.items).size, 1);
    removeToy(town, 0);
    assert.equal(garlands(town.items).size, 0);
    assert.ok(!cableConflict(town));
  }
});

test('the 4–22 unit span and two free slots are checked before changing the town', () => {
  assert.deepEqual([MIN_CABLE, MAX_CABLE], [4, 22]);
  for (const length of [0, 3.99, 22.01, Infinity, NaN]) {
    const town = blank();
    assert.ok(addCable(town, p(0, 0), p(0, length)));
    assert.deepEqual(town, blank());
  }
  for (const length of [4, 22]) assert.equal(addCable(blank(), p(0, 0), p(length, 0)), '');
  const town = blank();
  town.items = Array.from({ length: 199 }, (_, i) => ({ type: 'tree', x: i * 2, z: 8 }));
  assert.ok(addCable(town, a, b));
  assert.equal(town.items.length, 199);
  assert.equal(town.serial, 1);
  town.items.pop();
  assert.equal(addCable(town, a, b), '');
  assert.equal(town.items.length, 200);
});

test('roads and fences can overlap a cable tower as well as a suspended cable', () => {
  for (const fence of [false, true]) {
    const put = (town, x) => (fence ? addFence(town, p(x, -6), p(x, 6))
      : addPath(town, [p(x, -6), p(x, 6)], { lanes: 3 }));
    const town = blank();
    put(town, 0);
    assert.equal(addCable(town, a, b), '');
    assert.equal(cableConflict(town), false);
    const occupied = blank();
    put(occupied, 7);
    assert.equal(addCable(occupied, a, b), '');
    assert.equal(occupied.items.length, 2);
  }
});

test('cables can cross other toys and routes in both placement orders', () => {
  const obstacles = [
    town => addStructure(town, c, d, { structure: 'bridge' }),
    town => addGarland(town, p(0, -5), p(0, 5)),
    town => town.items.push(alpine(1, 0, 0)),
    town => town.items.push({ type: 'tree', x: 2, z: 0.9 }),
    town => town.items.push(runwayFrom(p(0, 3.9), p(0, 17))),
  ];
  for (const place of obstacles) {
    const town = blank();
    place(town);
    const before = structuredClone(town.items);
    assert.equal(addCable(town, a, b), '');
    assert.deepEqual(town.items.slice(0, -2), before);
    const reverse = blank();
    assert.equal(addCable(reverse, a, b), '');
    place(reverse);
    assert.equal(cableConflict(reverse), false);
  }
  const town = blank();
  assert.equal(addCable(town, a, b), '');
  assert.equal(addCable(town, c, d), '');
  assert.ok(cableBlocks(town, alpine(1, 3, 2)));
  assert.ok(!cableBlocks(town, alpine(3, 3, 2)));
  assert.ok(!cableBlocks(town, town.items[0]));
  assert.ok(cableBlocks(town, runwayFrom(p(0, 4), p(0, 15))));
  assert.equal(cablePairs(town.items).size, 2);
});

test('both posts stay anchored during resize and only out-of-range spans are flagged', () => {
  for (const [length, step] of [[4, 1], [22, -1]]) {
    const town = { ...blank(), size: 35 };
    assert.equal(addCable(town, p(2, 3), p(2, 3 + length)), '');
    const next = resized(town, step);
    assert.equal(cableConflict(town), false);
    assert.equal(cableConflict(next), true);
    next.items.forEach((post, i) => {
      assert.equal(post.id, town.items[i].id);
      assert.equal(post.pair, town.items[i].pair);
      assert.ok(Math.abs(post.z * metres(next) - town.items[i].z * metres(town)) < 1e-10);
    });
  }
  const town = { ...blank(), size: 35 };
  addPath(town, [p(5.3, -6), p(5.3, 6)]);
  assert.equal(addCable(town, a, b), '');
  assert.ok(!cableConflict(resized(town, 1)));
  assert.ok(!cableConflict(resized(town, -1)));
});

test('both ends of a saved line snap, extend and join another line without duplicating posts', () => {
  const town = blank();
  assert.equal(addCable(town, p(1, 0), p(7, 0)), '');
  const [left, right] = town.items;
  assert.equal(snapCable(town, p(0.7, 0.3)), left);
  assert.equal(snapCable(town, p(7.7, -0.5)), right);
  const old = structuredClone(town);
  // Like the controller preview, the draft may share all the old objects.
  const draft = { ...town, items: town.items.slice() };
  assert.equal(addCablePath(draft, [p(0.8, 0), p(-6, 0)]), '');
  assert.deepEqual(town, old);
  assert.equal(draft.serial, old.serial + 1);
  assert.equal(draft.items.length, 3);
  assert.equal(addCablePath(draft, [p(7, 7), p(7.4, 0)]), '');
  assert.equal(addCablePath(draft, [p(20, 7), p(13, 7)]), '');
  const before = draft.serial;
  assert.equal(addCablePath(draft, [p(7, 7.3), p(12.8, 7)]), '');
  assert.equal(draft.serial, before);
  const lines = cablePairs(draft.items);
  assert.equal(lines.size, 1);
  const route = lines.get(left.pair);
  assert.deepEqual(route.map(({ x, z }) => [x, z]), [[-6, 0], [1, 0], [7, 0], [7, 7], [13, 7], [20, 7]]);
  assert.equal(route[1].id, left.id);
  assert.equal(route[2].id, right.id);
  assert.ok(!cableConflict(draft));
  assert.ok(cableBlocks(draft, alpine(2, 15, 7)));
  const copy = structuredClone(draft);
  for (const bad of [[p(-6, 0), p(20, 7)], [p(20, 7), p(15, 7)]]) {
    assert.ok(addCablePath(draft, bad));
    assert.deepEqual(draft, copy);
  }
});

test('one continuous drag creates supports at turns, on long stretches and on high ground', () => {
  const town = blank();
  const raw = [p(0, 0), p(7, 0.05), p(12, -0.15), p(34, 0), p(34, 8), p(46, 8)];
  const posts = cablePath(town, raw);
  assert.deepEqual(posts.map(q => [q.x, q.z]), [[0, 0], [17, 0], [34, 0], [34, 8], [46, 8]]);
  assert.equal(addCablePath(town, raw), '');
  assert.equal(town.items.length, posts.length);
  assert.ok(!cableConflict(town));
  assert.ok(!cableConflict({ ...town, items: [...town.items, alpine(2, 34, 5)] }));

  const hills = blank();
  for (let i = 0; i < 2; i++) assert.equal(addTerrain(hills, 0, [p(0, 0)]), '');
  assert.equal(addCable(structuredClone(hills), a, b), '');
  const planned = cablePath(hills, [a, b]);
  assert.equal(planned.length, 3);
  assert.equal(planned[1].y, CABLE_HEIGHT + 3);
  assert.equal(addCablePath(hills, [a, b]), '');
  for (const [i, mast] of hills.items.entries()) {
    assert.equal(heightAt(hills, mast) + CABLE_HEIGHT, planned[i].y);
    assert.ok(distance(mast, planned[i]) < 1e-6);
  }
  assert.ok(!cableConflict(hills));
});

test('terrain, water and track overlap does not invalidate later cable spans', () => {
  const path = [p(-8, -8), p(0, -8), p(0, 0), p(8, 0)];
  for (const obstacle of [
    town => addWater(town, 'river', [p(8, -5), p(8, 5)]),
    town => { town.rails = [{ points: [p(8, -5), p(8, 5)] }]; },
    town => town.items.push(alpine(2, 5, 0)),
    town => addCable(town, p(4, -4), p(4, 4)),
  ]) {
    const town = blank();
    obstacle(town);
    const count = town.items.length;
    assert.equal(addCablePath(town, path), '');
    assert.equal(town.items.length, count + path.length);
  }
  const town = blank();
  assert.equal(addCablePath(town, path), '');
  assert.equal(addTerrain(town, 0, [p(4, 0)]), '');
  assert.ok(!cableConflict(town));
});

test('erasing shortens the route or separates the two surviving runs, without orphan towers', () => {
  const town = blank();
  for (let i = 0; i < 5; i++) assert.equal(addCablePath(town, [p(i * 5, 0), p(i * 5 + 5, 0)]), '');
  const original = town.items.slice();
  assert.ok(removeCablePost(town, original[5]));
  assert.equal(town.items.length, 5);
  assert.ok(removeCablePost(town, original[2]));
  const lines = [...cablePairs(town.items).values()];
  assert.deepEqual(lines.map(arr => arr.map(post => post.x)), [[0, 5], [15, 20]]);
  assert.notEqual(lines[0][0].pair, lines[1][0].pair);
  assert.ok(removeCablePost(town, lines[1][1]));
  assert.equal(town.items.length, 2);
  assert.ok(!cableConflict(town));
});
