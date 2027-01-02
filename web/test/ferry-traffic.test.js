import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point as p, addPath, distance } from '../src/map.js';
import { addWater, lakeFrom } from '../src/water.js';
import { addFerry } from '../src/ferry.js';
import { Traffic } from '../src/traffic.js';
import { access, Services } from '../src/services.js';

function crossing(cars, bank = 7, lanes = 1) {
  const town = blank();
  assert.equal(addWater(town, 'lake', lakeFrom(p(0, 0), p(5, 0))), '');
  addPath(town, [p(-16, 0), p(-bank, 0)], { lanes });
  addPath(town, [p(bank, 0), p(16, 0)], { lanes });
  assert.equal(addFerry(town, p(-bank, 0), p(bank, 0)), '');
  for (const [x, z, variant = 0] of cars) town.cars.push({ id: town.serial++, variant, x, z });
  const traffic = new Traffic(town, town.cars);
  return { town, traffic, boat: traffic.ferries[0], car: traffic.cars[0] };
}

function run(traffic, seconds, check) {
  for (let i = 0; i < seconds * 60; i++) {
    traffic.update(1 / 60);
    check?.();
  }
}

test('the same car rolls on, sails, drives on the other road and returns', () => {
  const { town, traffic, car, boat } = crossing([[-11, .42]]);
  const saved = structuredClone(town);
  const route = town.ferries[0];
  assert.equal(boat.id, route.id);
  assert.equal(distance(boat, route.points[0]), 0);
  let prev = { ...car }, east = false, west = false, crossings = 0;
  run(traffic, 37, () => {
    assert.equal(car, traffic.cars[0]);
    assert.ok(distance(prev, car) < .07 && Math.cos(prev.yaw - car.yaw) > .96);
    assert.equal(boat.carId, car.ferry == null ? null : car.id);
    if (car.ferry != null) {
      assert.equal(car.ferry, boat.id);
      if (prev.ferry == null) crossings++;
      if (Math.abs(boat.x) < 3) {
        assert.ok(distance(boat, car) < 1e-8);
        assert.ok(Math.abs(car.height + .014 - .18) < 1e-8);
      }
    } else {
      if (car.x > 8 && car.z === .42) east = true;
      if (east && car.x < -8 && car.z === -.42) west = true;
    }
    prev = { ...car };
  });
  assert.ok(east && west && crossings === 2);
  assert.deepEqual(town, saved);
});

test('one place on deck serves both banks and keeps the shore queues clear', () => {
  const { traffic, boat } = crossing([[-7, .42], [-9.45, .42], [7, -.42]]);
  const [first, next, other] = traffic.cars;
  const order = [];
  run(traffic, 31, () => {
    if (boat.carId != null && boat.carId !== order.at(-1)) order.push(boat.carId);
    assert.ok(traffic.cars.filter(c => c.ferry != null).length <= 1);
    for (const a of traffic.cars) for (const b of traffic.cars) {
      if (a !== b) assert.ok(distance(a, b) > .75);
    }
    if (order.length < 2) assert.ok(next.x <= -7 && other.x >= 7);
  });
  assert.deepEqual(order, [first.id, other.id, next.id]);
});

test('a turn across a multi-lane terminal and loading cannot happen together', () => {
  for (const offset of [0, .8]) {
    const { traffic, car } = crossing([[-8, .42], [-8 - offset, 1.26]], 8, 2);
    const outer = traffic.cars[1];
    let turned = false;
    run(traffic, 17, () => {
      assert.ok(distance(car, outer) > .75);
      assert.equal(outer.ferry, undefined);
      if (outer.z === -1.26) turned = true;
    });
    assert.ok(turned && car.x > 8);
  }
});

test('a blocked exit holds the passenger on deck and a pause freezes both poses', () => {
  const { town, traffic, car, boat } = crossing([[-7, .42], [7, .42]]);
  traffic.hold(traffic.cars[1].id, 16);
  run(traffic, 14);
  assert.ok(distance(town.ferries[0].points.at(-1), car) < 1e-8);
  assert.equal(boat.carId, car.id);
  assert.equal(traffic.hold(car.id, 4), false);
  const snapshot = structuredClone([boat, car]);
  for (const dt of [0, -1, NaN, Infinity]) traffic.update(dt);
  assert.deepEqual([boat, car], snapshot);
  run(traffic, 7);
  assert.equal(boat.carId, null);
  assert.ok(car.x > 7 && traffic.cars[1].x - car.x > 1.13);
});

test('removing the passenger while boarding, sailing or unloading frees the ferry', () => {
  for (const seconds of [1, 6, 9.5]) {
    const { traffic, boat, car } = crossing([[-7, .42]]);
    run(traffic, seconds);
    assert.equal(boat.carId, car.id);
    assert.equal(traffic.remove(car.id), true);
    assert.equal(boat.carId, null);
    assert.equal(traffic.add({ ...car, id: 100, x: -7, z: .42 }), true);
    let landed = false;
    run(traffic, 26, () => {
      if (traffic.cars[0].x > 7) landed = true;
    });
    assert.ok(landed);
    assert.deepEqual(traffic.cars.map(c => c.id), [100]);
  }
});

test('a fire engine rides the ferry to a request and back to its station', () => {
  const { town, traffic } = crossing([]);
  const fire = { id: 'fire', type: 'house', x: 12, z: 2.6 };
  town.items.push({ type: 'depot', id: town.serial++, variant: 0, x: -12, z: 2.6 });
  const jobs = new Services({ roadCrew: false, spontaneous: false });
  jobs.sync(town, traffic);
  const [car] = traffic.cars;
  const near = access(town, fire);
  const job = jobs.request({ ...fire, at: near.at, near }, 0);
  let outbound = false, inbound = false, returned = false;
  run(traffic, 40, () => {
    jobs.step(1 / 60, traffic);
    if (car.ferry != null && !job.served) {
      outbound = true;
      assert.equal(job.driver, car.id);
      assert.equal(jobs.completed, 0);
    }
    if (car.ferry != null && job.served && !returned) {
      inbound = true;
      assert.ok(jobs.returns.has(car.id));
      assert.equal(jobs.completed, 1);
    }
    if (inbound && car.x < -11 && !jobs.returns.has(car.id)) returned = true;
  });
  assert.ok(outbound && inbound && returned);
  assert.equal(jobs.completed, 1);
});

test('an empty ferry responds to a call upstream, then unloads across the hull', () => {
  const town = blank();
  addWater(town, 'river', [p(0, -7), p(0, 7)]);
  addPath(town, [p(-10, -5), p(-3, -5)]);
  addPath(town, [p(3, 5), p(10, 5)]);
  assert.equal(addFerry(town, p(-3, -5), p(3, 5)), '');
  const traffic = new Traffic(town, [{ id: town.serial++, variant: 0, x: 3, z: 4.58 }]);
  const car = traffic.cars[0], boat = traffic.ferries[0];
  let empty = false, riding = false, landed = false;
  run(traffic, 23, () => {
    if (Math.abs(boat.z) < 4) {
      assert.equal(boat.yaw, 0);
      if (boat.carId == null) empty = true;
      else {
        assert.ok(empty && Math.cos(car.yaw) < -.99);
        riding = true;
      }
    }
    if (car.x < -3 && car.z === -5.42) landed = true;
  });
  assert.ok(riding && landed);
});
