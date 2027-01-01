import test from 'node:test';
import assert from 'node:assert/strict';
import { addCable } from '../src/cable.js';
import { addFence } from '../src/fences.js';
import { addPath, addStructure, blank, distance, point as p } from '../src/map.js';
import { addFreighter, validFreight } from '../src/freight.js';
import { runwayFrom } from '../src/runway.js';
import {
  RIVER_WIDTH, WATER_BANK, addWater, hitWater, lakeFrom, validWater, waterBlocks,
  riverEnds, riverPath, riverSnap, waterConflict, waterCrosses, waterGap,
} from '../src/water.js';

const river = [p(0, -9), p(0, 9)], across = [p(-7, 0), p(7, 0)];
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, `${x} ≠ ${y}`);

test('legacy circular shores remain valid, and rivers can enter lakes and overlap', () => {
  const town = blank(), center = p(0, 0), edge = p(3, -4);
  const shore = lakeFrom(center, edge);
  assert.deepEqual(shore[0], edge);
  assert.notDeepEqual(shore.at(-1), edge);
  for (const q of shore) close(distance(center, q), 5);
  assert.ok(addWater(town, 'lake', [center, edge]));
  assert.deepEqual(town, blank());
  assert.equal(addWater(town, 'lake', shore), '');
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
  for (let i = 1; i < 64; i++) assert.equal(addWater(town, 'river', [p(0, 5 * i), p(10, 5 * i)]), '');
  const before = structuredClone(town);
  assert.ok(addWater(town, 'river', [p(-20, -50), p(-20, -20)]));
  assert.deepEqual(town, before);
  assert.equal(addWater(town, 'river', [p(11, 5), p(20, 5)]), '');
  assert.deepEqual(town.water.at(-1).points, [p(0, 5), p(10, 5), p(20, 5)]);
  assert.ok(validWater(town));
  assert.equal(town.water.length, 64);
  assert.ok(!validWater({ water: [...town.water, town.water[0]] }));
});

test('roads, houses, fences and airstrips can overlap water in either placement order', () => {
  for (const draw of [
    town => addPath(town, across),
    town => addPath(town, [p(3, -5), p(3, 5)], { lanes: 3 }),
    town => addFence(town, ...across),
    town => town.items.push(runwayFrom(...across)),
    town => town.items.push({ type: 'house', x: 0, z: 0 }),
    town => town.items.push({ type: 'tree', x: RIVER_WIDTH / 2 + 0.5 + WATER_BANK, z: 2 }),
  ]) {
    const town = blank();
    draw(town);
    const before = structuredClone(town);
    assert.equal(addWater(town, 'river', river), '');
    assert.ok(waterConflict(town));
    assert.deepEqual(town, { ...before, water: [{ kind: 'river', points: river }] });
    const reverse = blank();
    assert.equal(addWater(reverse, 'river', river), '');
    draw(reverse);
    assert.deepEqual(reverse, town);
  }
});

test('rivers and lakes may cross the centre or ramp of six-lane bridges and tunnels', () => {
  for (const structure of ['bridge', 'tunnel']) {
    const town = blank();
    assert.equal(addStructure(town, ...across, { lanes: 3, structure }), '');
    assert.equal(addWater(town, 'river', river), '');
    assert.ok(!waterConflict(town));
    for (const x of [-4, 4]) {
      assert.equal(addWater(town, 'river', [p(x, -6), p(x, 6)]), '');
      assert.equal(addWater(town, 'lake', lakeFrom(p(x, 0), p(x + 0.6, 0))), '');
    }
    assert.equal(town.water.length, 5);
    const reverse = blank();
    assert.equal(addWater(reverse, 'river', river), '');
    assert.equal(addStructure(reverse, ...across, { structure }), '');
    assert.ok(!waterConflict(reverse));
  }
});

test('the optional overlap query distinguishes a runway from its airborne approach', () => {
  const town = blank();
  assert.equal(addWater(town, 'river', river), '');
  assert.ok(waterBlocks(town, runwayFrom(p(-7, -7), p(5, 5))));
  assert.ok(!waterBlocks(town, runwayFrom(p(3, 0), p(12, 0))));
  const lake = blank();
  assert.equal(addWater(lake, 'lake', lakeFrom(p(0, 0), p(0.5, 0))), '');
  assert.ok(waterBlocks(lake, runwayFrom(...across)));
  assert.ok(waterBlocks(lake, { type: 'alpine', variant: 0, x: 2, z: 0 }));
  assert.ok(!waterBlocks(lake, { type: 'alpine', variant: 3, x: 2, z: 0 }));
});

test('cables and pylons may stand over water', () => {
  const town = blank();
  assert.equal(addCable(town, ...across), '');
  assert.equal(addWater(town, 'river', river), '');
  assert.ok(!waterConflict(town));
  assert.equal(addWater(town, 'lake', lakeFrom(across[0], p(-7, 2))), '');
});

test('only open river ends show up as targets, the nearest magnet wins and short extensions can leave it', () => {
  const town = blank(), a = p(0, 0), b = p(8, 0);
  assert.deepEqual(riverEnds(town), []);
  assert.equal(addWater(town, 'lake', lakeFrom(a, b)), '');
  assert.equal(addWater(town, 'river', [a, b]), '');
  assert.equal(addWater(town, 'river', [p(8, 2), p(8, 10)]), '');
  assert.deepEqual(riverEnds(town), [a, b, p(8, 2), p(8, 10)]);
  assert.equal(riverSnap(town, p(1.34, 0)), town.water[1].points[0]);
  assert.deepEqual(riverSnap(town, p(8, 1.1)), p(8, 2));
  for (const q of [p(4, 0), p(-1.36, 0)]) assert.equal(riverSnap(town, q), q);
  assert.deepEqual(riverSnap(town, p(-0.9, 0), a), p(-0.9, 0));
  assert.equal(addWater(town, 'river', [a, p(-0.9, 0)]), '');
  assert.deepEqual(town.water.at(-1).points, [p(-0.9, 0), a, b]);
});

test('drawing towards or away from either endpoint keeps the flow, old bends and existing ship route', () => {
  const a = p(0, 0), b = p(5, 0), c = p(5, 8);
  for (const first of [true, false]) for (const reverse of [true, false]) {
    const town = blank();
    assert.equal(addWater(town, 'river', [a, b, c]), '');
    assert.equal(addFreighter(town, a, c), '');
    const extra = first ? p(-5, 2) : p(9, 10);
    const raw = [first ? p(-0.7, 0.8) : p(5.2, 8.5), extra];
    if (reverse) raw.reverse();
    const before = structuredClone(town);
    const preview = [first ? a : c, extra];
    assert.deepEqual(riverPath(town, raw), reverse ? preview.reverse() : preview);
    assert.deepEqual(town, before);
    assert.equal(addWater(town, 'river', raw), '');
    assert.equal(town.water.length, 1);
    assert.deepEqual(town.water[0].points, first ? [extra, a, b, c] : [a, b, c, extra]);
    assert.deepEqual(town.freighters, before.freighters);
    assert.ok(validFreight(town));
  }
});

test('freehand preview and merge agree through pinch jitter and all four endpoint orientations', () => {
  const a = p(0, 0), b = p(5, 0), c = p(10, 2), d = p(15, 2), mid = p(8, -3);
  for (const first of [true, false]) for (const last of [true, false]) {
    const town = blank();
    assert.equal(addWater(town, 'river', first ? [b, a] : [a, b]), '');
    assert.equal(addWater(town, 'river', last ? [d, c] : [c, d]), '');
    const raw = [p(5.5, 0.4), p(5, 0.6), mid, p(10.3, 1.3), p(10, 1.6)];
    const original = structuredClone(raw);
    assert.deepEqual(riverPath(town, raw), [b, mid, c]);
    assert.equal(addWater(town, 'river', raw), '');
    assert.deepEqual(raw, original);
    assert.equal(town.water.length, 1);
    const expected = [a, b, mid, c, d];
    assert.deepEqual(town.water[0].points, first ? expected.reverse() : expected);
    assert.equal(addFreighter(town, a, d), '');
    assert.ok(validFreight(town));
  }
});

test('closing a river in either direction removes both handles without duplicating the original line', () => {
  const a = p(0, 0), b = p(6, 0), c = p(6, 6), d = p(0, 6);
  for (const path of [[c, d, a], [a, d, c]]) {
    const town = blank();
    assert.equal(addWater(town, 'river', [a, b, c]), '');
    assert.equal(addWater(town, 'river', path), '');
    assert.deepEqual(town.water, [{ kind: 'river', points: [a, b, c, d, a] }]);
    assert.deepEqual(riverEnds(town), []);
    assert.ok(validWater(town));
  }
});

test('extension beyond the point budget and degenerate taps leave the original river unchanged', () => {
  const points = Array.from({ length: 128 }, (_, i) => p(i, i % 2));
  const town = { ...blank(), water: [{ kind: 'river', points }] };
  const before = structuredClone(town);
  assert.ok(addWater(town, 'river', [p(0, 0), p(0, 0)]));
  assert.ok(addWater(town, 'river', [p(-5, -5), p(0, 0)]));
  assert.ok(addWater(town, 'river', [p(127, 1), p(132, 0)]));
  assert.deepEqual(town, before);
  assert.ok(validWater(town));
});
