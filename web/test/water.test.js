import test from 'node:test';
import assert from 'node:assert/strict';
import { addCable } from '../src/cable.js';
import { addFence } from '../src/fences.js';
import { addPath, addStructure, blank, distance, point as p } from '../src/map.js';
import { runwayFrom } from '../src/runway.js';
import {
  RIVER_WIDTH, WATER_BANK, addWater, hitWater, lakeFrom, validWater, waterBlocks,
  waterConflict, waterCrosses, waterGap,
} from '../src/water.js';

const river = [p(0, -9), p(0, 9)], across = [p(-7, 0), p(7, 0)];
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, `${x} ≠ ${y}`);

test('circle taps preserve their radius and point, and rivers can enter lakes and overlap', () => {
  const town = blank(), center = p(0, 0), edge = p(3, -4);
  const shore = lakeFrom(center, edge);
  assert.deepEqual(shore[0], edge);
  assert.notDeepEqual(shore.at(-1), edge);
  for (const q of shore) close(distance(center, q), 5);
  assert.equal(addWater(town, 'lake', [center, edge]), '');
  assert.deepEqual(town.water[0].points, shore);
  assert.equal(addWater(town, 'river', river), '');
  assert.equal(addWater(town, 'river', across), '');
  assert.equal(validWater(town), true);
  assert.equal(waterConflict(town), false);
  assert.equal(hitWater(town, center), 2);
  assert.equal(hitWater(town, p(2, 2)), 0);
  assert.equal(hitWater(town, p(0, 7)), 1);
  assert.equal(hitWater(town, p(10, 10)), -1);
  town.water.splice(hitWater(town, center), 1);
  assert.equal(hitWater(town, center), 1);
});

test('river distances include rounded end caps and clearance along the full stroke', () => {
  const town = blank();
  const raw = [p(0, 0), p(2, 0.02), p(5, 0), p(5, 5)];
  assert.equal(addWater(town, 'river', raw), '');
  const shape = town.water[0], width = RIVER_WIDTH / 2;
  assert.deepEqual(shape.points, [p(0, 0), p(5, 0), p(5, 5)]);
  raw[0].x = 100;
  assert.equal(shape.points[0].x, 0);
  close(waterGap(shape, p(2, -width)), 0);
  close(waterGap(shape, p(-3, -4)), 5 - width);
  close(waterGap(shape, p(5, 7)), 2 - width);
  assert.ok(waterCrosses(town, p(-5, 3), p(10, 3)));
  assert.ok(!waterCrosses(town, p(6.3, 0), p(6.3, 6), 0.29));
  assert.ok(waterCrosses(town, p(6.3, 0), p(6.3, 6), 0.31));
  assert.ok(waterCrosses(town, p(1, width), p(1, width)));
  assert.ok(!waterCrosses(town, p(-1.1, 0), p(-1.1, 0)));
});

test('concave lakes work in either winding and close without repeating the first point', () => {
  const shore = [p(0, 0), p(6, 0), p(6, 2), p(2, 2), p(2, 6), p(0, 6)];
  for (const samples of [shore, [...shore, shore[0]].reverse()]) {
    const town = blank();
    assert.equal(addWater(town, 'lake', samples), '');
    const shape = town.water[0];
    assert.equal(shape.points.length, 6);
    close(waterGap(shape, p(1, 5)), 0);
    close(waterGap(shape, p(0, 4)), 0);
    close(waterGap(shape, p(5, 5)), 3);
    assert.ok(waterCrosses(town, p(0.5, 4), p(1.5, 5)));
    assert.ok(waterCrosses(town, p(-2, 4), p(4, 4)));
    assert.ok(!waterCrosses(town, p(3, 4), p(5, 5)));
    assert.ok(waterCrosses(town, p(3, 4), p(5, 5), 1));
  }
});

test('invalid water, self-crossing shorelines and degenerate points never modify the town', () => {
  const town = blank();
  assert.ok(validWater(town));
  assert.ok(validWater({ water: [] }));
  assert.equal(hitWater(town, p(0, 0)), -1);
  assert.equal(waterConflict(town), false);
  for (const [kind, points] of [
    ['pond', river], ['river', []], ['river', [p(1, 1)]], ['river', [p(1, 1), p(1, 1)]],
    ['river', [p(0, 1), p(1e6, 2)]], ['lake', [p(NaN, 1), p(1, 2)]],
    ['lake', [p(1, 1), p(2, 2), p(3, 3)]],
    ['lake', [p(0, 0), p(8, 8), p(0, 7), p(5, 0)]],
    ['lake', [p(0, 0), p(4, 0), p(4, 4), p(2, 0), p(0, 4)]],
  ]) {
    assert.ok(addWater(town, kind, points));
    assert.equal(validWater({ water: [{ kind, points }] }), false);
  }
  for (const water of [null, {}, [null], [{ kind: 'lake', points: river }], [{ kind: 'river', points: [null, null] }]])
    assert.equal(validWater({ water }), false);
  assert.deepEqual(town, blank());
});

test('dense freehand paths keep their ends; stored shapes and points are bounded', () => {
  const town = blank();
  const points = Array.from({ length: 2400 }, (_, i) => p(i / 20, Math.sin(i / 4)));
  assert.ok(!validWater({ water: [{ kind: 'river', points }] }));
  assert.equal(addWater(town, 'river', points), '');
  const stored = town.water[0].points;
  assert.ok(stored.length <= 128);
  assert.deepEqual(stored[0], points[0]);
  assert.deepEqual(stored.at(-1), points.at(-1));
  for (let i = 1; i < 64; i++) assert.equal(addWater(town, 'river', river), '');
  assert.ok(addWater(town, 'river', river));
  assert.ok(validWater(town));
  assert.equal(town.water.length, 64);
  assert.ok(!validWater({ water: [...town.water, town.water[0]] }));
});

test('both road placement orders use lane width, fences, and full bank clearance', () => {
  for (const draw of [
    town => addPath(town, across),
    town => addPath(town, [p(3, -5), p(3, 5)], { lanes: 3 }),
    town => addFence(town, ...across),
    town => town.items.push({ type: 'tree', x: RIVER_WIDTH / 2 + 0.5 + WATER_BANK, z: 2 }),
  ]) {
    const town = blank();
    draw(town);
    const before = structuredClone(town);
    assert.ok(addWater(town, 'river', river));
    assert.deepEqual(town, before);
    const reverse = blank();
    assert.equal(addWater(reverse, 'river', river), '');
    draw(reverse);
    assert.ok(waterConflict(reverse));
  }
});

test('only unsupported centre spans may cross rivers, even on six-lane bridges or tunnels', () => {
  for (const structure of ['bridge', 'tunnel']) {
    const town = blank();
    assert.equal(addStructure(town, ...across, { lanes: 3, structure }), '');
    assert.equal(addWater(town, 'river', river), '');
    assert.ok(!waterConflict(town));
    for (const x of [-4, 4]) {
      assert.ok(addWater(town, 'river', [p(x, -6), p(x, 6)]));
      assert.ok(addWater(town, 'lake', [p(x, 0), p(x + 0.6, 0)]));
    }
    assert.equal(town.water.length, 1);
    const reverse = blank();
    assert.equal(addWater(reverse, 'river', river), '');
    assert.equal(addStructure(reverse, ...across, { structure }), '');
    assert.ok(!waterConflict(reverse));
  }
});

test('only the physical runway, not the airborne approach, needs dry ground', () => {
  const town = blank();
  assert.equal(addWater(town, 'river', river), '');
  assert.ok(waterBlocks(town, runwayFrom(p(-7, -7), p(5, 5))));
  assert.ok(!waterBlocks(town, runwayFrom(p(3, 0), p(12, 0))));
  const lake = blank();
  assert.equal(addWater(lake, 'lake', [p(0, 0), p(0.5, 0)]), '');
  assert.ok(waterBlocks(lake, runwayFrom(...across)));
  assert.ok(waterBlocks(lake, { type: 'alpine', variant: 0, x: 2, z: 0 }));
  assert.ok(!waterBlocks(lake, { type: 'alpine', variant: 3, x: 2, z: 0 }));
});

test('the cable itself can cross water when both pylons stand on dry land', () => {
  const town = blank();
  assert.equal(addCable(town, ...across), '');
  assert.equal(addWater(town, 'river', river), '');
  assert.ok(!waterConflict(town));
  assert.ok(addWater(town, 'lake', [across[0], p(-7, 2)]));
});
