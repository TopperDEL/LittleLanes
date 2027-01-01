import test from 'node:test';
import assert from 'node:assert/strict';
import { addPath, blank, distance, point } from '../src/map.js';
import { addRail } from '../src/rail.js';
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

test('the locomotive leads out and backs up without flipping at stations or buffers', () => {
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
  let paused = 0;
  run(traffic, 29, () => {
    assert.ok(engine.z <= 23.25 + 1e-8 && last.z >= 0.75 - 1e-8);
    assert.ok(Math.abs(engine.z - middle.z - 1.35) < 1e-8);
    assert.ok(Math.abs(middle.z - last.z - 1.35) < 1e-8);
    train.cars.forEach((car, i) => {
      assert.equal(car.yaw, 0);
      assert.ok(distance(car, previous[i]) < 0.042);
    });
    if (engine.z === previous[0].z) {
      if (++paused === 60) stops.push(Math.round(middle.z));
    } else paused = 0;
    train.cars.forEach((car, i) => Object.assign(previous[i], car));
  });
  assert.deepEqual(stops.slice(0, 4), [12, 22, 12, 2]);
  assert.equal(traffic.rail.time, traffic.time);
});

test('a switch alternates the two termini only after the rear coach clears it', () => {
  const town = blank();
  assert.equal(addRail(town, 1, [point(0, 0), point(0, 24)]), '');
  assert.equal(addRail(town, 3, [point(0, 10), point(8, 24)]), '');
  const traffic = new Traffic(town);
  const [train] = traffic.rail.trains;
  assert.equal(train.variant, 1);
  const previous = structuredClone(train.cars), reached = [];
  run(traffic, 57, () => {
    for (const [i, car] of train.cars.entries()) {
      const step = distance(car, previous[i]);
      assert.ok(step < 0.053);
      assert.ok(Math.abs(car.yaw - previous[i].yaw) < 0.05);
      assert.ok(Math.cos(car.yaw) > 0);
      const dx = car.x - previous[i].x, dz = car.z - previous[i].z;
      if (step > 0) assert.ok(Math.abs(dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw)) / step > 0.98);
      if (i) assert.ok(distance(train.cars[i - 1], car) > 1.33);
      Object.assign(previous[i], car);
    }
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
  const traffic = new Traffic(town, [{ id: town.serial++, variant: 2, x: 0, z: 0.42 }]);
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
  const traffic = new Traffic(town, [
    { id: town.serial++, variant: 11, x: -3.48, z: 0.42 },
    { id: town.serial++, variant: 0, x: -8.5, z: 0.42 },
  ]);
  const jobs = new Services(() => {}, undefined, { spontaneous: false });
  jobs.sync(town, traffic.cars);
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
