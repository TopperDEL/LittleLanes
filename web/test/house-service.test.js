import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3 } from 'three';
import { addPath, blank, distance, point } from '../src/map.js';
import { Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';
import { queueGap } from '../src/breakdown-traffic.js';
import { indicators } from '../src/indicators.js';
import { refuseLayout } from '../src/workshop.js';

function setup(variant, { lanes = 1, side = 1, end = 25 } = {}) {
  const town = blank();
  addPath(town, [point(-25, 0), point(end, 0)], { lanes });
  const z = side * (2.4 + (lanes - 1) * 0.84), yaw = side > 0 ? Math.PI : 0;
  const depot = { type: 'depot', id: town.serial++, variant, x: -12 * side, z, yaw };
  const house = { type: 'house', variant: 0, x: 0, z, yaw };
  town.items.push(depot, house);
  const traffic = new Traffic(town);
  const routes = new Services({ roadCrew: false, random: () => 0.5 });
  routes.setPackFilter(name => name === 'city-services');
  routes.sync(town, traffic);
  routes.neighbourhood.delay = routes.crime.delay = Infinity;
  const place = routes.neighbourhood.places.find(p => p.house === house);
  const job = routes.request(place, variant);
  const [car] = traffic.cars;
  const step = () => {
    traffic.update(1 / 60);
    routes.step(1 / 60, traffic);
  };
  function until(predicate, seconds = 15) {
    for (let frame = 0; frame < 60 * seconds && !predicate(); frame++) step();
    assert.ok(predicate(), 'Timed out waiting for ' + predicate);
  }
  return { town, depot, house, traffic, car, routes, job, step, until };
}

test('the mail van pulls toward either curb, flashes all four lights, then rejoins its original lane', () => {
  for (const side of [-1, 1]) {
    const { car, traffic, routes, job, step, until } = setup(4, { side, lanes: 2 });
    const world = new Group(), lights = indicators(world), lenses = world.getObjectByName('indicators');
    until(() => car.curbStop);
    const { x, z, yaw } = car;
    assert.equal(car.variant, 15);
    assert.ok(Math.abs(x - job.at.x) < 0.35);
    assert.equal(z, side * 1.26);
    assert.equal(job.visit, undefined);
    for (let i = 0; i < 20; i++) step();
    assert.ok(side * (car.z - z) > 0 && side * (car.z - z) < 0.26);
    assert.ok(car.yaw < yaw);
    until(() => job.visit);
    assert.equal(job.visit.car, car);
    assert.equal(routes.completed, 0);
    assert.equal(traffic.curbStops.size, 1);
    const corners = new Set(), matrix = new Matrix4();
    for (let i = 0; i < 60; i++) {
      lights.show(traffic);
      assert.equal(lenses.count, car.curbStop.age % 0.8 < 0.4 ? 4 : 0);
      assert.equal(car.x, x);
      assert.ok(Math.abs(car.z - z - side * 0.26) < 1e-8);
      for (let j = 0; j < lenses.count; j++) {
        lenses.getMatrixAt(j, matrix);
        const p = new Vector3().setFromMatrixPosition(matrix);
        corners.add([Math.sign(p.x - x), Math.sign(p.z - car.z)].join());
      }
      step();
    }
    assert.equal(corners.size, 4);
    until(() => car.curbStop.leaving);
    assert.equal(job.visit, undefined);
    assert.ok(car.yaw > yaw);
    until(() => job.served);
    assert.deepEqual([car.x, car.z, car.yaw], [x, z, yaw]);
    assert.ok(!car.curbStop && !traffic.curbStops.size);
    lights.show(traffic);
    assert.equal(lenses.count, 0);
    until(() => side * (car.x - x) > 1);
    assert.equal(routes.completed, 1);
  }
});

test('the same refuse truck drives out of its bay, collects at the house and backs into its yard', () => {
  const { town, depot, traffic, car, routes, job, step, until } = setup(3, { end: 7 });
  const saved = structuredClone(town);
  const parked = point(depot.x - refuseLayout.towX, depot.z - refuseLayout.towZ);
  assert.equal(car.variant, 14);
  assert.ok(distance(car, parked) < 1e-6);
  assert.equal(car.height + 0.014, refuseLayout.ground);
  step();
  assert.equal(job.driver, car.id);
  assert.ok(car.parking != null);
  let previous = { ...car };
  for (let i = 0; i < 180 && car.parking != null; i++) {
    step();
    assert.ok(distance(previous, car) < 0.1);
    previous = { ...car };
  }
  assert.ok(car.parking == null && car.z === 0.42);
  until(() => job.visit);
  assert.equal(job.visit.car, car);
  assert.ok(Math.abs(car.z - 0.68) < 1e-8);
  assert.equal(job.visit.duration, 8);
  until(() => job.served);
  assert.ok(routes.returns.has(car.id));
  until(() => car.parking != null && distance(car, parked) < 1e-6, 40);
  assert.equal(traffic.cars[0], car);
  assert.equal(routes.completed, 1);
  assert.ok(!car.curbStop && !job.visit && !traffic.curbStops.size);
  assert.deepEqual(town, saved);
});

test('a follower overtakes a mail van while the carrier is still at the house', () => {
  const { traffic, car, job, until } = setup(4);
  until(() => car.curbStop);
  assert.ok(traffic.add({ id: 40, variant: 0, x: car.x - 4, z: 0.42 }));
  const [, follower] = traffic.cars;
  until(() => follower.x >= car.x);
  assert.ok(job.visit && follower.z < -0.4);
  until(() => follower.x > car.x + 3);
  assert.ok(job.visit && follower.z === 0.42);
  until(() => job.served);
  assert.ok(car.x < follower.x && !car.curbStop);
});

test('a driver already following the van leaves enough room to swing out when delivery starts', () => {
  const { traffic, car, job, until } = setup(4);
  until(() => car.x > -7);
  assert.ok(traffic.add({ id: 40, variant: 1, x: car.x - 1.6, z: 0.42 }));
  const [, follower] = traffic.cars;
  until(() => car.curbStop);
  assert.ok(follower.x < car.x && follower.z === 0.42);
  until(() => follower.x >= car.x);
  assert.ok(job.visit && follower.z < -0.4);
  until(() => job.served);
  assert.ok(follower.x > car.x + 2.5 && follower.z === 0.42);
});

test('oncoming traffic keeps the queue stopped, then the collector waits until the overtaker has merged', () => {
  const { traffic, car, job, until, step } = setup(3);
  until(() => car.curbStop);
  assert.ok(traffic.add({ id: 40, variant: 0, x: car.x - 4, z: 0.42 }));
  assert.ok(traffic.add({ id: 41, variant: 0, x: car.x + 6, z: -0.42 }));
  const [, follower, oncoming] = traffic.cars;
  until(() => oncoming.x <= car.x);
  assert.ok(Math.abs(car.x - follower.x - queueGap) < 0.01);
  for (let frame = 0; frame < 180 && oncoming.x > follower.x; frame++) {
    assert.equal(follower.z, 0.42);
    step();
  }
  assert.ok(oncoming.x <= follower.x);
  until(() => follower.x > car.x);
  assert.ok(oncoming.x < follower.x && follower.z < -0.4);
  until(() => !job.visit);
  assert.ok(traffic.drivers[1].pass);
  until(() => !traffic.drivers[1].pass);
  assert.ok(!job.served && Math.abs(car.z - 0.68) < 0.01);
  assert.equal(follower.z, 0.42);
  until(() => job.served);
  assert.equal(car.z, 0.42);
});

test('unrelated edits preserve a visit, removing the home releases the route and the curb', () => {
  for (const variant of [3, 4]) {
    const { town, house, traffic, car, routes, job, until } = setup(variant);
    until(() => job.visit);
    const { visit, stop } = job, { x, z, yaw } = stop;
    town.items.push({ type: 'tree', variant: 0, x: 4, z: 6 });
    routes.sync(town, traffic);
    assert.equal(routes.stops.get(job.id).visit, visit);
    assert.equal(car.curbStop, stop.phase);
    town.items.splice(town.items.indexOf(house), 1);
    routes.sync(town, traffic);
    assert.ok(!routes.stops.has(job.id));
    assert.deepEqual([car.x, car.z, car.yaw], [x, z, yaw]);
    assert.ok(!job.stop && !job.visit && !car.curbStop && !traffic.curbStops.size);
    until(() => car.x > x + 1);
    assert.equal(routes.completed, 0);
  }
});
