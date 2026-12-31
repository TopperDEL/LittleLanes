import test from 'node:test';
import assert from 'node:assert/strict';
import { AirTraffic } from '../src/air-traffic.js';
import { playableTown } from '../src/city-store.js';
import { runwayFrom } from '../src/runway.js';
import { blank } from '../src/map.js';

const strip = (id, x, length) => ({ id, ...runwayFrom({ x, z: 0 }, { x, z: length }) });

test('long and short strips exchange a biplane but jets only visit the long strip', () => {
  const flights = new AirTraffic(() => 0.9);
  flights.sync([strip(1, 0, 10), strip(2, 22, 6)], 0.04375);
  const [f] = flights.planes;
  assert.equal(f.from.id, 2);
  assert.equal(f.to.id, 1);
  assert.equal(f.variant, 0);
  flights.advance(f.duration);
  assert.equal(f.from.id, 1);
  assert.equal(f.external, true);
  assert.equal(f.incoming, 1);
  flights.advance(f.duration);
  assert.equal(f.variant, 1);
  assert.equal(f.to, null);
  flights.advance(f.duration);
  assert.equal(f.variant, 0);
  assert.equal(f.to.id, 2);
});

test('each runway is reserved only once, choices vary and unrelated edits preserve flight progress', () => {
  const items = [strip(1, 0, 12), strip(2, 20, 10), strip(3, 40, 15), strip(4, 60, 16)];
  const flights = new AirTraffic(() => 0.95);
  flights.sync(items, 0.05);
  assert.equal(flights.planes[0].to.id, 4);
  const other = new AirTraffic(() => 0.01);
  other.sync(items, 0.05);
  assert.equal(other.planes[0].to.id, 2);
  for (let i = 0; i < 180; i++) {
    flights.advance(0.7);
    const used = flights.planes.flatMap(p => [p.from.id, p.to?.id]).filter(Boolean);
    assert.equal(new Set(used).size, used.length);
    for (const f of flights.planes) assert.ok(Number.isFinite(flights.pose(f).y));
  }
  const pos = flights.pose(flights.planes[0]);
  flights.sync([...structuredClone(items), { type: 'house' }], 0.05);
  assert.deepEqual(flights.pose(flights.planes[0]), pos);
  flights.sync([], 0.05);
  assert.equal(flights.planes.length, 0);
});

test('legacy cities retain their original runway and only retire artificial weather targets in the working copy', () => {
  const town = blank();
  town.items.push({ type: 'airfield', variant: 1, id: 1, x: 0, z: 0, yaw: 2 });
  for (const variant of [0, 6, 7, 8, 9]) town.items.push({ type: 'stop', variant });
  const active = playableTown(town);
  assert.equal(town.items.length, 6);
  assert.deepEqual(active.items.map(o => o.variant), [1, 0, 9]);
  const flights = new AirTraffic();
  flights.sync(active.items, 0.04375);
  assert.equal(flights.planes[0].variant, 0);
  assert.equal(flights.planes[0].external, true);
});
