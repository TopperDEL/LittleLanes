import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, distance, addPath, addStructure } from '../src/map.js';
import { addWater, lakeFrom } from '../src/water.js';
import { addFreighter, fleet, hitFreighter, validFreight, waterside } from '../src/freight.js';
import { addFerry } from '../src/ferry.js';
import { showcase } from '../src/showcase.js';

function lake() {
  const town = blank();
  assert.equal(addWater(town, 'lake', lakeFrom(point(0, 0), point(5, 0))), '');
  return town;
}

test('a ship stays in the lake and cannot clip a bank, dry inlet or nearby ship', () => {
  const town = lake();
  assert.ok(addFreighter(town, point(0, -4.4), point(0, 3)));
  assert.ok(addFreighter(town, point(0, -1), point(0, 1)));
  assert.equal(addFreighter(town, point(0, -3), point(0, 3)), '');
  assert.ok(addFreighter(town, point(-3, 0), point(3, 0)));
  assert.ok(addFreighter(town, point(1.7, -3), point(1.7, 3)));
  assert.equal(hitFreighter(town, point(0, 1)), 0);
  assert.equal(hitFreighter(town, point(2, 0)), -1);
  assert.equal(town.freighters.length, 1);
  assert.ok(validFreight(town));
  assert.deepEqual(waterside(town, point(9, 0)).at, point(5, 0));
  town.water = [];
  assert.ok(!validFreight(town));
});

test('routes follow river bends in either direction and never cut across dry ground', () => {
  const town = blank();
  const bends = [point(-6, -6), point(-2, 1), point(2, -1), point(6, 6)];
  assert.equal(addWater(town, 'river', bends), '');
  for (const points of [bends, [...bends].reverse()]) {
    const shipTown = structuredClone(town);
    assert.equal(addFreighter(shipTown, points[0], points.at(-1)), '');
    const voyage = shipTown.freighters[0];
    assert.deepEqual(voyage.points, points);
    voyage.points.splice(1, 2);
    assert.ok(!validFreight(shipTown));
  }
});

test('a cargo route cannot share the same water as a passenger crossing', () => {
  const town = lake();
  for (const i of [-1, 1]) addPath(town, [point(i * 16, 0), point(i * 7, 0)]);
  assert.equal(addFerry(town, point(-7, 0), point(7, 0)), '');
  assert.ok(addFreighter(town, point(0, -3), point(0, 3)));
  assert.equal(addFreighter(town, point(-2, 3), point(2, 3)), '');
  assert.ok(validFreight(town));
});

test('the crane changes the cargo at a stop and the return voyage departs empty', () => {
  const town = lake();
  assert.equal(addFreighter(town, point(-3, 0), point(3, 0)), '');
  assert.ok(!fleet(town)(4)[0].loaded);
  const crane = { type: 'harbor', variant: 2, x: -7, z: 0 };
  town.items.push(crane);
  const at = fleet(town);
  assert.equal(at(0)[0].crane, crane);
  assert.ok(!at(0.8)[0].loaded);
  assert.ok(at(1.6)[0].loaded);
  assert.equal(at(4)[0].crane, undefined);
  const half = at(0)[0].duration + 2.8;
  assert.ok(at(half)[0].loaded);
  assert.ok(!at(half + 2)[0].loaded);
  assert.equal(at(half)[0].x, 3);
  assert.equal(at(half * 2)[0].x, -3);
  const before = structuredClone(at(0)[0]);
  assert.deepEqual(before, at(0)[0]);
  crane.x = 7;
  assert.ok(fleet(town)(half + 3)[0].loaded);
  assert.ok(!fleet(town)(4)[0].loaded);
});

test('the demo ship picks up containers, rounds bends and comes back to the crane', () => {
  const town = showcase();
  assert.ok(validFreight(town));
  assert.equal(town.freighters.length, 1);
  const at = fleet(town);
  const start = { ...at(0)[0] };
  assert.equal(start.crane?.type, 'harbor');
  assert.equal(start.crane?.variant, 2);
  assert.ok(at(3)[0].loaded);
  let prev = start;
  for (let i = 1; i <= 1600; i++) {
    const ship = at(i / 60)[0];
    assert.ok(distance(prev, ship) <= 0.03);
    assert.ok(Number.isFinite(ship.yaw));
    prev = { x: ship.x, z: ship.z };
  }
  assert.equal(distance(start, at((start.duration + 2.8) * 2)[0]), 0);
});

test('two nearby freighters cannot pick up the same cargo from one crane', () => {
  const town = lake();
  for (const z of [-1, 1]) assert.equal(addFreighter(town, point(-3, z), point(3, z)), '');
  town.items.push({ type: 'harbor', variant: 2, x: -7, z: 0.3 });
  assert.deepEqual(fleet(town)(4).map(s => s.loaded), [false, true]);
});

test('bridge and cargo route can cross in either build order', () => {
  for (const bridgeFirst of [true, false]) {
    const town = lake();
    const bridge = () => addStructure(town, point(-12, 0), point(12, 0), { structure: 'bridge' });
    if (bridgeFirst) assert.equal(bridge(), '');
    assert.equal(addFreighter(town, point(0, -3), point(0, 3)), '');
    if (!bridgeFirst) assert.equal(bridge(), '');
    assert.ok(validFreight(town));
  }
});
