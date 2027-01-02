import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, addPath } from '../src/map.js';
import { Traffic } from '../src/traffic.js';
import { Services } from '../src/services.js';
import { queueGap } from '../src/breakdown-traffic.js';
import { workZoneFor } from '../src/work-zone.js';

function setup(cars, style, police = false) {
  const town = blank();
  addPath(town, [point(-32, 0), point(32, 0)], style);
  for (const [x, z] of cars) town.cars.push({ id: town.serial++, variant: 0, x, z });
  if (police) town.items.push({ type: 'depot', id: town.serial++, variant: 1, x: -9, z: 2.7 });
  const traffic = new Traffic(town, town.cars);
  const routes = new Services({ random: () => 0 });
  routes.setPackFilter(p => p === 'city-services');
  routes.sync(town, traffic);
  routes.neighbourhood.delay = Infinity;
  const place = { x: 0, z: 1.77, at: point(0, 0), id: 'street', curb: true, near: () => false };
  function run(seconds, check) {
    for (let i = 0; i < seconds * 60; i++) {
      traffic.update(1 / 60);
      routes.step(1 / 60, traffic);
      check?.();
    }
  }
  return { town, traffic, routes, place, run };
}

test('the old police barricade now blocks a lane, with the same queue and safe passing as a breakdown', () => {
  const { town, traffic, routes, place, run } = setup([[-6, 0.42], [-9, 0.42], [6, -0.42]]);
  const save = structuredClone(town);
  const job = routes.request(place, 1);
  assert.equal(traffic.cars.length, 3);
  assert.equal(traffic.workZone, job.zone);
  assert.equal(job.zone.z, 0.42);
  assert.equal(traffic.startBreakdown(), null);
  const [a, b, opposing] = traffic.cars;
  run(4);
  assert.ok(Math.abs(a.x + queueGap) < 0.01 && a.z === job.zone.z && b.x < a.x - 1.3);
  const passed = new Set();
  run(11, () => {
    assert.ok(traffic.drivers.filter(d => d.pass).length <= 1);
    for (const car of [a, b]) if (Math.abs(car.x) < 0.8) {
      assert.ok(car.z < -0.4 && opposing.x < -4);
      passed.add(car.id);
    }
  });
  assert.deepEqual([...passed], [a.id, b.id]);
  assert.ok(b.x > 3 && a.z === 0.42 && b.z === 0.42);
  routes.clear();
  assert.ok(!traffic.workZone);
  assert.deepEqual(town, save);
});

test('one-way queues wait for roadworks to finish and new drops cannot cover the obstacle', () => {
  const { traffic, routes, place, run } = setup([[-5, 0]], { direction: 'forward' });
  assert.ok(routes.request(place, 1).zone);
  // The drop helper may find a legal alternative farther down the road.
  if (traffic.add({ id: 20, variant: 0, x: 0, z: 0 })) {
    const { x } = traffic.cars[1];
    assert.ok(x > 1.6 || x <= -queueGap);
    traffic.remove(20);
  }
  run(33);
  const [car] = traffic.cars;
  assert.ok(Math.abs(car.x + queueGap) < 0.01);
  run(5);
  assert.ok(!traffic.workZone && car.x > 0);
});

test('a spontaneous curb call on an empty lane leaves the work site in place across unrelated edits', () => {
  const { traffic, routes, town, run } = setup([]);
  routes.neighbourhood.delay = 0;
  routes.neighbourhood.bag = [1];
  run(0.1);
  const zone = traffic.workZone;
  assert.ok(zone && Math.abs(zone.z) === 0.42);
  routes.sync(town, traffic);
  assert.equal(traffic.workZone, zone);
  routes.setPackFilter(() => false);
  routes.sync(town, traffic);
  assert.ok(!traffic.workZone);
});

test('the responding police bus can secure a work site from behind on a one-way street', () => {
  const { traffic, routes, place, run } = setup([], { direction: 'forward' }, true);
  const job = routes.request(place, 1);
  assert.ok(job.zone);
  run(7);
  assert.ok(job.served);
  assert.ok(!traffic.workZone);
});

test('work cannot begin inside a moving car, on a short approach or across the next lane', () => {
  const { traffic, place } = setup([[0, 0]], { direction: 'forward' });
  assert.ok(!workZoneFor(traffic, place));
  const short = blank();
  addPath(short, [point(-4, 0), point(4, 0)]);
  assert.ok(!workZoneFor(new Traffic(short), place));
  const wide = setup([[-6, 0.42]], { direction: 'forward', lanes: 2 });
  const job = wide.routes.request(wide.place, 1);
  assert.equal(job.zone.z, 0.42);
  let passed = false;
  wide.run(7, () => {
    const [car] = wide.traffic.cars;
    if (Math.abs(car.x) <= 0.5) {
      passed = true;
      assert.ok(car.z < -0.4);
    }
  });
  assert.ok(passed);
});
