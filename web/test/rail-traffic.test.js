import test from 'node:test';
import assert from 'node:assert/strict';
import { addPath, blank, distance, point } from '../src/map.js';
import { addRail, addTrain } from '../src/rail.js';
import { Traffic } from '../src/traffic.js';
import { access, Services } from '../src/services.js';

const tick = 1 / 60;
function run(traffic, seconds, check = () => {}) {
  for (let frame = 0; frame < seconds * 60; frame++) {
    traffic.update(tick);
    check();
  }
}

function crossing() {
  const town = blank();
  addPath(town, [point(-20, 0), point(20, 0)]);
  town.rails = [{ id: town.serial++, variant: 0, points: [point(0, -12), point(0, 12)] }];
  return town;
}

test('the locomotive leads both ways and changes ends only while stopped at the buffers', () => {
  const town = blank();
  town.rails = [{ id: town.serial++, variant: 0, points: [point(0, 0), point(0, 24)] }];
  const traffic = new Traffic(town);
  const [train] = traffic.rail.trains;
  assert.equal(train.cars.length, 3);
  assert.equal(train.variant, 0);
  run(traffic, 3);
  const previous = structuredClone(train.cars);
  town.items.push({ type: 'rail', variant: 2, x: 2, z: 12 });
  traffic.syncRails(structuredClone(town));
  assert.equal(traffic.rail.trains[0], train);
  assert.deepEqual(train.cars, previous);
  assert.equal(traffic.rail.time, 3);
  const [engine, middle, last] = train.cars;
  const stops = [];
  let paused = 0, direction = train.direction;
  const turns = [];
  run(traffic, 29, () => {
    if (train.direction !== direction) {
      assert.equal(train.speed, 0);
      assert.ok(train.wait > 0);
      turns.push(Math.round(middle.z));
      direction = train.direction;
      previous.reverse();
    }
    assert.ok(Math.abs((engine.z - middle.z) * direction - 1.35) < 1e-8);
    assert.ok(Math.abs((middle.z - last.z) * direction - 1.35) < 1e-8);
    train.cars.forEach((car, i) => {
      assert.ok(car.z <= 23.25 + 1e-8 && car.z >= 0.75 - 1e-8);
      assert.equal(Math.cos(car.yaw), direction);
      assert.ok(distance(car, previous[i]) < 0.042);
      if (train.speed > 0) assert.ok((car.z - previous[i].z) * direction > 0);
    });
    if (middle.z === previous[1].z) {
      if (++paused === 60) stops.push(Math.round(middle.z));
    } else paused = 0;
    train.cars.forEach((car, i) => Object.assign(previous[i], car));
  });
  assert.deepEqual(stops.slice(0, 4), [12, 22, 12, 2]);
  assert.deepEqual(turns, [22, 2]);
  assert.equal(traffic.rail.time, traffic.time);
});

test('a train placed at either buffer already faces its first trip, even after a live edit', () => {
  for (const end of [-1, 1]) {
    const town = blank(), drop = point(12 * end, 0);
    assert.equal(addRail(town, 4, [point(-12, 0), point(12, 0)]), '');
    assert.equal(addTrain(town, drop, 1), '');
    const traffic = new Traffic(town), [train] = traffic.rail.trains;
    const [engine, middle] = train.cars;
    const start = engine.x;
    assert.ok((engine.x - middle.x) * end < 0);
    assert.ok(Math.sin(engine.yaw) * end < -0.99);
    traffic.syncRails(structuredClone(town));
    assert.equal(traffic.rail.trains[0], train);
    run(traffic, 2);
    assert.ok((engine.x - start) * end < -1);
    assert.ok(Math.sin(engine.yaw) * end < -0.99);
  }
});

test('a switch alternates the two termini only after the rear coach clears it', () => {
  const town = blank();
  assert.equal(addRail(town, 1, [point(0, 0), point(0, 24)]), '');
  assert.equal(addRail(town, 3, [point(0, 10), point(8, 24)]), '');
  const traffic = new Traffic(town);
  const [train] = traffic.rail.trains;
  assert.equal(train.variant, 1);
  const previous = structuredClone(train.cars), reached = [];
  let direction = train.direction;
  run(traffic, 57, () => {
    const turning = direction !== train.direction;
    if (turning) previous.reverse();
    for (const [i, car] of train.cars.entries()) {
      const step = distance(car, previous[i]);
      assert.ok(step < 0.053);
      const alignment = Math.cos(car.yaw - previous[i].yaw);
      assert.ok(alignment * (turning ? -1 : 1) > Math.cos(0.05));
      assert.ok(Math.cos(car.yaw) * train.direction > 0);
      const dx = car.x - previous[i].x, dz = car.z - previous[i].z;
      if (step > 0 && !turning) assert.ok((dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw)) / step > 0.98);
      if (i) assert.ok(distance(train.cars[i - 1], car) > 1.33);
      Object.assign(previous[i], car);
    }
    direction = train.direction;
    const engine = train.cars[0];
    const end = engine.z > 23 ? (engine.x > 4 ? 'branch' : 'main') : engine.z < 3.46 ? 'start' : null;
    if (end && reached.at(-1) !== end) reached.push(end);
  });
  assert.deepEqual(reached.slice(0, 6), ['start', 'main', 'start', 'branch', 'start', 'main']);
});

test('traffic in both directions waits behind the lowered gates until the final coach clears', () => {
  const town = crossing();
  const traffic = new Traffic(town, [
    { id: town.serial++, variant: 0, x: -10, z: 0.42 },
    { id: town.serial++, variant: 0, x: 10, z: -0.42 },
  ]);
  const { rail, cars } = traffic;
  assert.equal(rail.crossings.length, 1);
  const [{ id, half }] = rail.crossings;
  const [train] = rail.trains;
  let waiting = 0, passing = 0, closing = 0;
  run(traffic, 11, () => {
    const gate = rail.gate(id);
    assert.ok(gate >= 0 && gate <= 1);
    if (gate > 0 && gate < 1) closing++;
    if (rail.closed.has(id)) {
      assert.ok(cars[0].x <= -2.22 + 1e-6 && cars[1].x >= 2.22 - 1e-6);
      if (cars.every(c => Math.abs(Math.abs(c.x) - 2.22) < 1e-6)) waiting++;
    }
    if (train.cars.some(c => Math.abs(c.z) < half + 0.61)) {
      assert.equal(gate, 1);
      assert.ok(rail.closed.has(id));
      passing++;
    }
  });
  assert.ok(waiting > 60 && passing > 90 && closing > 60);
  assert.ok(cars[0].x > 0 && cars[1].x < 0);
  assert.equal(rail.gate(id), 0);
});

test('a vehicle inside the crossing can clear it before the train enters, including across live edits', () => {
  const town = crossing();
  const traffic = new Traffic(town, [{ id: town.serial++, variant: 0, x: 0, z: 0.42 }]);
  const { rail, cars: [car] } = traffic;
  const [{ id, half }] = rail.crossings;
  const [train] = rail.trains;
  const [engine] = train.cars;
  traffic.hold(car.id, 8);
  run(traffic, 6);
  assert.ok(rail.closed.has(id));
  assert.equal(rail.gate(id), 0);
  const stopped = { ...engine };
  run(traffic, 2);
  assert.deepEqual(engine, stopped);
  assert.ok(engine.z < -half - 0.61 && engine.z > -4);
  traffic.syncRails(structuredClone(town));
  assert.equal(traffic.rail.trains[0], train);
  assert.ok(rail.closed.has(id));
  run(traffic, 6, () => {
    if (car.x < 2.22) assert.equal(rail.gate(id), 0);
    if (engine.z > -half - 0.61) assert.ok(car.x >= 2.22);
  });
  assert.ok(engine.z > half);
  const x = car.x;
  traffic.syncRails({ ...town, rails: [] });
  assert.equal(rail.closed.size, 0);
  assert.equal(rail.trains.length, 0);
  assert.equal(rail.gate(id), 0);
  assert.equal(car.x, x);
});

test('only the selected branch closes its crossing, on both the outward and the return leg', () => {
  const town = blank();
  addPath(town, [point(2, 27), point(16, 27)]);
  assert.equal(addRail(town, 1, [point(0, 0), point(0, 34)]), '');
  assert.equal(addRail(town, 3, [point(0, 10), point(7, 20), point(7, 34)]), '');
  const traffic = new Traffic(town), { rail } = traffic;
  assert.equal(rail.crossings.length, 1);
  const [{ id, branch }] = rail.crossings;
  assert.ok(branch);
  let onBranch = false, previous = false, visits = 0;
  run(traffic, 55, () => {
    const [engine] = rail.trains[0].cars;
    if (engine.x > 6) onBranch = true;
    if (!onBranch) assert.equal(rail.closed.size, 0);
    const passing = engine.x > 6 && Math.abs(engine.z - 27) < 0.5;
    if (passing) assert.equal(rail.gate(id), 1);
    if (passing && !previous) visits++;
    previous = passing;
  });
  assert.equal(visits, 2);
});

test('a fire engine responding on the crossing and a queued car both get through', () => {
  const town = crossing();
  const fire = { type: 'house', id: 'fire', x: 1.34, z: 2.2 };
  town.items.push({ type: 'depot', id: town.serial++, variant: 0, x: 9, z: 2.6 });
  const traffic = new Traffic(town);
  const jobs = new Services({ spontaneous: false });
  jobs.sync(town, traffic);
  assert.ok(traffic.relocate({ id: traffic.cars[0].id, x: -3.48, z: 0.42 }));
  assert.ok(traffic.add({ id: town.serial++, variant: 0, x: -8.5, z: 0.42 }));
  const near = access(town, fire);
  const job = jobs.request({ ...fire, at: near.at, near }, 0);
  const { rail, cars: [truck, follower] } = traffic;
  const [{ id, half }] = rail.crossings;
  const [engine] = rail.trains[0].cars;
  let pickingUp = 0, trainPassed = false;
  run(traffic, 15, () => {
    jobs.step(tick, traffic);
    if (rail.closed.has(id) && truck.x < 2.22 && job.served) {
      assert.equal(rail.gate(id), 0);
      assert.ok(engine.z < -half - 0.61);
      pickingUp++;
    }
    if (Math.abs(engine.z) < 0.5) {
      assert.ok(follower.x <= -2.22 + 1e-6 && truck.x > 2.22);
      trainPassed = true;
    }
  });
  assert.ok(pickingUp > 30 && trainPassed);
  assert.equal(jobs.completed, 1);
  assert.equal(jobs.returns.has(truck.id), false);
  assert.ok(follower.x > 1);
});
