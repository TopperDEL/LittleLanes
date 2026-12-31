import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCable, cableBlocks, cableConflict, cablePairs, MIN_CABLE, MAX_CABLE,
} from '../src/cable.js';
import { addFence } from '../src/fences.js';
import { addGarland, garlands, removeToy } from '../src/garlands.js';
import { addPath, addStructure, blank, blocked, hitToy, point as p, radius, streetOverlaps } from '../src/map.js';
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

test('roads and fences can cross below the line but must stay clear of both towers', () => {
  for (const fence of [false, true]) {
    const put = (town, x) => (fence ? addFence(town, p(x, -6), p(x, 6))
      : addPath(town, [p(x, -6), p(x, 6)], { lanes: 3 }));
    const town = blank();
    put(town, 0);
    assert.equal(addCable(town, a, b), '');
    assert.equal(cableConflict(town), false);
    const occupied = blank();
    put(occupied, 7);
    assert.ok(addCable(occupied, a, b));
    assert.deepEqual(occupied.items, []);
  }
});

test('the entire route checks clearance in either placement order, including airborne approaches', () => {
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
    const before = structuredClone(town);
    assert.ok(addCable(town, a, b));
    assert.deepEqual(town, before);
    const reverse = blank();
    assert.equal(addCable(reverse, a, b), '');
    place(reverse);
    assert.equal(cableConflict(reverse), true);
  }
  const town = blank();
  assert.equal(addCable(town, a, b), '');
  assert.ok(addCable(town, c, d));
  assert.ok(cableBlocks(town, alpine(1, 3, 2)));
  assert.ok(!cableBlocks(town, alpine(3, 3, 2)));
  assert.ok(!cableBlocks(town, town.items[0]));
  assert.ok(cableBlocks(town, runwayFrom(p(0, 4), p(0, 15))));
  assert.equal(cablePairs(town.items).size, 1);
});

test('both posts stay anchored during resize and out-of-range or blocked spans are flagged', () => {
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
  assert.ok(cableConflict(resized(town, 1)));
  assert.ok(!cableConflict(resized(town, -1)));
});
