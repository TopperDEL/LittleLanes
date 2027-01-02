import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, addPath, distance } from '../src/map.js';
import { addRail } from '../src/rail.js';
import { addParking } from '../src/parking.js';
import { resized } from '../src/scale.js';
import { Traffic } from '../src/traffic.js';
import { GETAWAY } from '../src/getaway.js';
import { queueGap } from '../src/breakdown-traffic.js';

function street(cars, settings, end = 40) {
  const town = blank();
  addPath(town, [point(-40, 0), point(end, 0)], settings);
  for (const [x, z = 0.42, variant = 0] of cars) town.cars.push({ id: town.serial++, variant, x, z });
  const traffic = new Traffic(town, town.cars);
  const stopped = traffic.startBreakdown(() => 0);
  assert.equal(stopped, traffic.cars[0]);
  const run = (seconds, check) => {
    for (let i = 0; i < seconds * 60; i++) {
      const previous = traffic.cars.map(c => point(c.x, c.z));
      traffic.update(1 / 60);
      traffic.cars.forEach((car, j) => assert.ok(distance(car, previous[j]) < 0.105, 'no jumps'));
      check?.();
    }
  };
  return { town, traffic, stopped, run };
}

test('the tow truck stays available even as the last or only eligible vehicle', () => {
  const town = blank();
  addPath(town, [point(-20, 0), point(20, 0)]);
  const traffic = new Traffic(town, [{ id: 1, variant: 19, x: -9, z: 0.42 }]);
  assert.equal(traffic.startBreakdown(() => 0), null);
  traffic.add({ id: 2, variant: 4, x: 0, z: 0.42 });
  assert.equal(traffic.startBreakdown(() => 0), traffic.cars[1]);
  assert.ok(!traffic.cars[0].breakdown);
});

test('every other road vehicle can stop on its own route, retain its identity and resume from rest', () => {
  for (let variant = 0; variant <= GETAWAY; variant++) {
    if (variant === 19) continue;
    const { traffic, town, stopped, run } = street([[0, -0.42, variant]]);
    const { path } = traffic.drivers[0], saved = structuredClone(town);
    const at = point(stopped.x, stopped.z);
    assert.equal(traffic.startBreakdown(), null);
    run(1);
    assert.equal(distance(stopped, at), 0);
    assert.equal(traffic.drivers[0].speed, 0);
    assert.ok(!('breakdown' in resized(town, -1, traffic.cars).cars[0]));
    assert.deepEqual(town, saved);
    traffic.endBreakdown(stopped);
    run(0.5);
    assert.equal(traffic.drivers[0].path, path);
    assert.equal(traffic.cars[0], stopped);
    assert.ok(stopped.x < -0.1 && !stopped.breakdown);
  }
});

test('two followers wait for approaching traffic, pass in order and return to the original lane', () => {
  const { traffic, stopped, run } = street([[0], [-4], [-7, 0.42, 1], [6, -0.42]]);
  const [, first, second, west] = traffic.cars, passed = new Set();
  run(4);
  assert.ok(west.x < 0 && west.x > first.x);
  assert.ok(Math.abs(first.x + queueGap) < 0.01 && second.x < first.x - 1.1);
  assert.equal(first.z, stopped.z);
  assert.equal(second.z, stopped.z);
  run(11, () => {
    assert.equal(stopped.x, 0);
    assert.ok(first.x > second.x);
    assert.ok(traffic.drivers.filter(d => d.pass).length <= 1);
    for (const car of [first, second]) {
      if (car.z < 0.4) assert.ok(west.x < -4);
      if (Math.abs(car.x) < 0.55) {
        assert.ok(car.z < -0.4);
        passed.add(car);
      }
    }
  });
  assert.deepEqual([...passed], [first, second]);
  assert.ok(second.x > 3 && first.z === stopped.z && second.z === stopped.z);
});

test('a fast oncoming car outside the local collision radius still prevents a slow pass', () => {
  const { traffic, run } = street([[0], [-3, 0.42, 9], [13, -0.42, 1]]);
  run(5, () => assert.equal(traffic.cars[1].z, 0.42));
  run(8);
  assert.ok(traffic.cars[1].x > 3);
});

test('a blocked return gap causes a lasting jam, which clears when the gap opens', () => {
  const { traffic, run } = street([[0], [-4], [-6], [3.8]]);
  const [, first, second, obstruction] = traffic.cars;
  traffic.hold(obstruction.id, 30);
  run(12, () => {
    assert.ok(first.x <= -queueGap && first.z === 0.42);
    assert.ok(second.x < first.x - 1.1);
  });
  traffic.remove(obstruction.id);
  run(12);
  assert.ok(first.x > second.x && second.x > 3);
});

test('one-way road users queue on a single lane and use a free parallel lane when available', () => {
  for (const lanes of [1, 2]) {
    const { traffic, stopped, run } = street([[0], [-5]], { lanes, direction: 'forward' });
    const follower = traffic.cars[1];
    let changed = false;
    run(10, () => { if (follower.z < stopped.z - 0.8) changed = true; });
    assert.equal(changed, lanes === 2);
    assert.equal(follower.x > 3, lanes === 2);
    assert.equal(follower.z, stopped.z);
    traffic.endBreakdown(stopped);
    run(4);
    assert.ok(follower.x > 0);
  }
});

test('traffic in the next lane has priority, including cars approaching from behind', () => {
  const { traffic, run } = street([[0, 1.26], [-3.1, 1.26], [-7, 0.42, 1]], { lanes: 2 });
  const [, follower, fast] = traffic.cars;
  run(3, () => assert.equal(follower.z, 1.26));
  run(7);
  assert.ok(fast.x > follower.x && follower.x > 2);
  assert.equal(follower.z, 1.26);
});

test('repair midway through a pass lets the overtaker merge before the original car sets off', () => {
  const { traffic, stopped, run } = street([[0], [-3.5]]);
  const [, follower] = traffic.cars;
  run(2);
  assert.ok(traffic.drivers[1].pass);
  assert.equal(traffic.hold(follower.id, 3), false, 'no service stop while passing');
  traffic.endBreakdown(stopped);
  run(5, () => {
    if (traffic.drivers[1].pass) assert.equal(stopped.x, 0);
    if (stopped.x > 0) assert.ok(follower.x > stopped.x + 1.1);
  });
  assert.ok(stopped.x > 2);
});

test('a new car avoids the triangle and deleting the overtaker releases the next driver', () => {
  const { traffic, stopped, run } = street([[0], [-3.5], [-8]]);
  run(2);
  assert.ok(traffic.drivers[1].pass);
  traffic.remove(traffic.cars[1].id);
  run(8);
  assert.ok(traffic.cars[1].x > 2);
  traffic.add({ id: 100, x: -1.12, z: 0.42, variant: 6 });
  const extra = traffic.cars.find(c => c.id === 100);
  if (extra?.z === stopped.z) assert.ok(extra.x <= -queueGap || extra.x > 1);
});

test('a stop next to a crossing does not allow an overtake across the tracks', () => {
  const town = blank();
  addPath(town, [point(-24, 0), point(24, 0)]);
  assert.equal(addRail(town, 1, [point(0, -14), point(0, 14)]), '');
  const traffic = new Traffic(town, [{ id: 11, x: -3.4, z: 0.42, variant: 0 },
    { id: 12, x: -7, z: 0.42, variant: 1 }]);
  assert.equal(traffic.startBreakdown(() => 0), traffic.cars[0]);
  for (let i = 0; i < 600; i++) {
    traffic.update(1 / 60);
    assert.ok(traffic.cars[1].x < -6 && !traffic.drivers[1].pass);
  }
  traffic.endBreakdown(traffic.cars[0]);
  traffic.remove(12);
  assert.ok(traffic.relocate({ id: 11, x: -1.6, z: 0.42 }));
  assert.equal(traffic.startBreakdown(), null, 'the crossing itself stays clear');
});

test('far from the parking ramp a driver can pass, then follow the same route into the garage', () => {
  const town = blank();
  addPath(town, [point(-20, 0), point(20, 0)]);
  assert.equal(addParking(town, point(20, 0)), '');
  const traffic = new Traffic(town, [{ id: 11, x: 0, z: 0.42, variant: 0 },
    { id: 12, x: -5, z: 0.42, variant: 1 }]);
  const [car, follower] = traffic.cars;
  assert.equal(traffic.startBreakdown(() => 0), car);
  for (let i = 0; i < 15 * 60 && follower.parking == null; i++) traffic.update(1 / 60);
  assert.equal(follower.parking, town.items[0].id);
  assert.equal(car.x, 0);
});
