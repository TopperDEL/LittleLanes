import test from 'node:test';
import assert from 'node:assert/strict';
import { addPath, addStructure, blank, distance, point as p, roadWidth } from '../src/map.js';
import { addFence } from '../src/fences.js';
import { runwayFrom } from '../src/runway.js';
import { addWater } from '../src/water.js';
import { resized } from '../src/scale.js';
import {
  addRail, hitRail, railBlocks, railConflict, railCrossings, railSegments, removeRail, validRails,
  MIN_BRANCH, MIN_RAIL, RAIL_WIDTH,
} from '../src/rail.js';

const straight = [p(-10, 0), p(10, 0)];
const vertical = (x = 0) => [p(x, -10), p(x, 10)];

test('open railway tools simplify jitter, ease corners and preserve the original endpoints', () => {
  assert.deepEqual([MIN_RAIL, MIN_BRANCH, RAIL_WIDTH], [10, 5, 1.12]);
  for (const variant of [0, 1]) {
    const town = blank(), raw = [p(-7, 0), p(-5, 0.02), p(0, 0), p(7, 6)];
    assert.equal(addRail(town, variant, raw), '');
    const [rail] = town.rails;
    assert.equal(rail.variant, variant);
    assert.deepEqual([rail.id, town.serial], [1, 2]);
    assert.deepEqual(rail.points[0], raw[0]);
    assert.deepEqual(rail.points.at(-1), raw.at(-1));
    raw[0].x = 700;
    assert.equal(rail.points[0].x, -7);
    assert.ok(rail.points.length > 4);
    assert.ok(!rail.points.some(q => q.x === 0 && q.z === 0));
    assert.ok(validRails(town));
    assert.ok(!railConflict(town));
  }
});

test('rejects short tracks, sharp corners, loops and invalid selections atomically', () => {
  const town = blank();
  const loop = Array.from({ length: 49 }, (_, i) => p(6 * Math.cos(i * Math.PI / 24), 6 * Math.sin(i * Math.PI / 24)));
  for (const raw of [[], [p(0, 0)], [p(0, 0), p(9.9, 0)], [p(0, 0), p(NaN, 0)],
    [p(-10, 0), p(0, 0), p(0, 10)], [p(10, 0), p(0, 0), p(5, 0)], loop]) {
    assert.ok(addRail(town, 0, raw));
    assert.deepEqual(town, blank());
  }
  assert.ok(addRail(town, 2, straight));
  assert.ok(addRail(town, 3, straight));
  assert.deepEqual(town, blank());
  assert.equal(addRail(town, 0, [p(0, 0), p(10, 0)]), '');
});

test('a switch snaps to an interior vertex, splits only its own track and is removable as a spur', () => {
  const town = blank();
  assert.equal(addRail(town, 0, straight), '');
  const invalid = [[p(-9, 0), p(-4, 5)], [p(0, 0), p(0, 6)], [p(0, 2), p(4, 5)], [p(0, 0), p(8, 0)]];
  for (const branch of invalid) {
    const before = structuredClone(town);
    assert.ok(addRail(town, 3, branch));
    assert.deepEqual(town, before);
  }
  const end = p(6, -6);
  assert.equal(addRail(town, 3, [p(-1, 0.4), end]), '');
  const line = town.rails[0];
  assert.deepEqual(line.points, [straight[0], p(-1, 0), straight[1]]);
  assert.deepEqual(line.branch[0], line.points[1]);
  assert.deepEqual(line.branch.at(-1), end);
  assert.equal(town.serial, 2);
  assert.equal(railSegments(town).length, line.points.length + line.branch.length - 2);
  assert.ok(validRails(JSON.parse(JSON.stringify(town))));
  assert.ok(!railConflict(town));
  assert.ok(addRail(town, 3, [p(1, 0), p(5, 6)]));
  assert.equal(hitRail(town, end), 0);
  assert.equal(hitRail(town, p(9, -5)), -1);
  assert.ok(!removeRail(town, p(8, 7)));
  assert.ok(removeRail(town, end));
  assert.equal(town.rails[0].branch, undefined);
  assert.equal(hitRail(town, end), -1);
  assert.ok(removeRail(town, p(8, 0.3)));
  assert.deepEqual(town.rails, []);
});

test('a road split at a collinear vertex gets one stable perpendicular crossing in either order', () => {
  for (const tracksFirst of [true, false]) {
    const town = { ...blank(), size: 35 };
    if (tracksFirst) assert.equal(addRail(town, 1, straight), '');
    addPath(town, [p(0, -8), p(0, 0), p(0, 8)], { lanes: 3 });
    if (!tracksFirst) assert.equal(addRail(town, 1, straight), '');
    const gates = railCrossings(town);
    assert.equal(gates.length, 1);
    const [gate] = gates;
    assert.equal(gate.railId, town.rails[0].id);
    assert.deepEqual([gate.x, gate.z, gate.dx, gate.dz, gate.rx, gate.rz], [0, 0, 0, 1, 1, 0]);
    assert.equal(gate.distance, 10);
    assert.equal(gate.half, roadWidth(town.edges[0]) / 2);
    assert.equal(gate.branch, false);
    assert.equal(railCrossings(resized(town, 1))[0].id, gate.id);
    assert.equal(railCrossings(JSON.parse(JSON.stringify(town)))[0].id, gate.id);
    assert.ok(!railConflict(town));
  }
});

test('awkward crossings can overlap freely but never spawn a misplaced gate', () => {
  for (const roads of [
    [vertical(5)], [[p(0, -1), p(0, 8)]],
    [vertical(0), [p(-5, 1.8), p(5, 1.8)]],
    [[p(-6, -8), p(6, 8)]], [[p(-6, 0.8), p(6, 0.8)]], [[p(0, 0.4), p(0, 8)]],
  ]) {
    for (const trackFirst of [true, false]) {
      const town = blank();
      if (trackFirst) assert.equal(addRail(town, 0, straight), '');
      for (const road of roads) addPath(town, road);
      if (!trackFirst) assert.equal(addRail(town, 0, straight), '');
      assert.equal(railConflict(town), false);
      assert.deepEqual(railCrossings(town), []);
    }
  }
  const town = blank();
  addPath(town, vertical());
  assert.equal(addRail(town, 0, straight), '');
  assert.equal(railCrossings(town).length, 1);
  assert.equal(addRail(town, 3, [p(1, 0), p(9, 8)]), '');
  assert.deepEqual(railCrossings(town), []);
  assert.ok(removeRail(town, p(9, 8)));
  assert.equal(railCrossings(town).length, 1);
});

test('overlap elsewhere on a line leaves its working barrier in place', () => {
  const town = blank();
  addPath(town, vertical());
  assert.equal(addRail(town, 0, straight), '');
  const original = railCrossings(town);
  assert.equal(original.length, 1);
  for (const road of [vertical(4), vertical(-8), [p(5, 0.7), p(9, 0.7)]]) {
    addPath(town, road);
    assert.deepEqual(railCrossings(town), original);
  }
});

test('two gates have unique IDs and a spur gate reports distance relative to the switch', () => {
  const town = blank();
  for (const x of [-4, 4]) addPath(town, vertical(x));
  assert.equal(addRail(town, 0, straight), '');
  const gates = railCrossings(town);
  assert.equal(gates.length, 2);
  assert.notEqual(gates[0].id, gates[1].id);
  const split = blank();
  assert.equal(addRail(split, 1, straight), '');
  assert.equal(addRail(split, 3, [p(0, 0), p(14, 14)]), '');
  addPath(split, [p(4, 12), p(12, 4)]);
  const [gate] = railCrossings(split);
  assert.ok(gate.branch);
  assert.ok(Math.abs(gate.x - 8) < 1e-6 && Math.abs(gate.z - 8) < 1e-6);
  assert.ok(gate.distance >= Math.hypot(8, 8) && gate.distance < 12);
});

test('bridges and tunnels can overlap the tracks without adding a level crossing', () => {
  for (const structure of ['bridge', 'tunnel']) {
    const town = blank();
    assert.equal(addStructure(town, p(0, -7), p(0, 7), { structure, lanes: 3 }), '');
    assert.equal(addRail(town, 1, straight), '');
    assert.deepEqual(railCrossings(town), []);
    assert.equal(railConflict(town), false);
    assert.equal(addRail(town, 0, [p(-10, 4), p(10, 4)]), '');
    assert.equal(town.rails.length, 2);
    assert.deepEqual(railCrossings(town), []);
  }
});

test('overlap queries for auto-placed scenery do not limit hand-drawn railways', () => {
  const station = z => ({ type: 'rail', variant: 2, x: 2, z });
  for (const obstacle of [
    town => town.items.push(station(0)),
    town => town.items.push({ type: 'house', variant: 1, x: -3, z: 0 }),
    town => town.items.push({ type: 'lightPost', pair: 1, x: -2, z: 0 }),
    town => { town.terrain = [{ x: 0, z: 0, r: 4, h: 2 }]; },
    town => town.items.push(runwayFrom(p(2, 4), p(2, 12))),
    town => addWater(town, 'river', vertical(3)),
    town => addFence(town, ...vertical(0)),
    town => addRail(town, 0, vertical(0)),
    town => addRail(town, 0, [p(-10, 1), p(10, 1)]),
  ]) {
    const town = blank();
    obstacle(town);
    const before = structuredClone(town);
    assert.equal(addRail(town, 1, straight), '');
    assert.equal(railConflict(town), false);
    assert.deepEqual(town.rails.at(-1).points, straight);
    assert.deepEqual(town.items, before.items);
    assert.deepEqual(town.water, before.water);
    assert.deepEqual(town.fences, before.fences);
    if (before.rails) assert.deepEqual(town.rails[0], before.rails[0]);
  }
  const town = blank();
  addRail(town, 0, straight);
  assert.ok(railBlocks(town, station(1.8)));
  assert.ok(!railBlocks(town, station(1.9)));
  assert.ok(!railBlocks(town, { type: 'alpine', variant: 3, x: 3, z: 1.3 }));
  assert.ok(railBlocks(town, runwayFrom(p(2, 3), p(2, 12))));
  assert.ok(!railBlocks(town, runwayFrom(p(2, 5), p(2, 12))));
});

test('malformed saves and resizes that shorten a route past its limits are rejected', () => {
  const town = { ...blank(), size: 35 };
  assert.ok(validRails(town));
  assert.equal(addRail(town, 1, [p(0, 0), p(10, 0)]), '');
  assert.ok(!validRails(resized(town, 1)));
  assert.ok(railConflict(resized(town, 1)));
  const [line] = town.rails;
  for (const rails of [null, {}, [null], [line, line], [{ ...line, id: 2 }], [{ ...line, variant: 2 }],
    [{ ...line, branch: [p(5, 0), p(10, 2)] }], [{ ...line, points: [p(0, 0), p(Infinity, 3)] }],
    [{ ...line, points: [p(0, 0), p(0, 0), p(11, 0)] }]]) assert.ok(!validRails({ ...town, rails }));
  assert.equal(distance(line.points[0], line.points[1]), 10);
});
