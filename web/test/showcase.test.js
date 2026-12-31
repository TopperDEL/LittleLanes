import assert from 'node:assert/strict';
import test from 'node:test';
import { blocked, distance, nearest, onRoad, streetOverlaps } from '../src/map.js';
import { showcase } from '../src/showcase.js';
import { services, Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

test('the showcase is a fresh town with a single loop, clear plots and distinct save IDs', () => {
  const town = showcase();
  const other = showcase();
  assert.deepEqual(town, other);
  assert.notEqual(town.items[0], other.items[0]);
  assert.equal(town.size, 35);
  const { nodes, edges, items, cars } = town;
  assert.equal(edges.length, nodes.length);
  assert.equal(new Set(edges.map(e => e.a)).size, nodes.length);
  edges.forEach(({ b }, i) => assert.equal(b, edges[(i + 1) % edges.length].a));
  const ids = [...nodes, ...cars, ...items.filter(o => o.type === 'airfield' || o.type === 'stop')]
    .map(o => o.id);
  assert.ok(ids.every(id => Number.isInteger(id) && id < town.serial));
  assert.equal(new Set(ids).size, ids.length);
  for (const [i, item] of items.entries()) {
    const name = item.type + '/' + item.variant;
    assert.ok(!blocked(item, items.slice(0, i)), name);
    assert.ok(!streetOverlaps(town, item), name);
  }
  for (const car of cars) assert.ok(onRoad(nearest(town, car)));
});

test('every showcase service makes its pickup and returns to base in the first 25 seconds', () => {
  const town = showcase();
  const traffic = new Traffic(town, town.cars);
  assert.equal(traffic.cars.length, town.cars.length);
  const jobs = new Services(() => {});
  jobs.sync(town, traffic.cars);
  const pickedUp = new Set(), returned = new Set();
  const cars = traffic.cars;
  const previous = structuredClone(cars);
  for (let frame = 0; frame < 25 * 60; frame++) {
    traffic.update(1 / 60);
    jobs.step(1 / 60, traffic);
    for (const job of jobs.stops.values()) {
      if (job.car != null) pickedUp.add(job.variant);
      if (job.cooldown > 0) returned.add(job.variant);
    }
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      assert.ok(distance(car, previous[i]) < 0.034);
      Object.assign(previous[i], car);
      for (let j = 0; j < i; j++) {
        const other = cars[j];
        if (distance(car, other) > 1.46) continue;
        // Check the nose and tail as well as the centre on bends.
        for (const a of [-0.36, 0, 0.36]) {
          for (const b of [-0.36, 0, 0.36]) {
            const dx = car.x + a * Math.sin(car.yaw) - other.x - b * Math.sin(other.yaw);
            const dz = car.z + a * Math.cos(car.yaw) - other.z - b * Math.cos(other.yaw);
            assert.ok(Math.hypot(dx, dz) >= 0.74);
          }
        }
      }
    }
  }
  const expected = new Set(services.keys());
  assert.deepEqual(pickedUp, expected);
  assert.deepEqual(returned, expected);
  assert.equal(jobs.completed, services.length);
});
