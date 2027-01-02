import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, addPath, distance, nearest } from '../src/map.js';
import { ServiceFleet } from '../src/service-fleet.js';
import { Traffic } from '../src/traffic.js';
import { Workshops, workshopLayout } from '../src/workshop.js';

function setup() {
  const town = blank();
  addPath(town, [point(-20, 0), point(20, 0)]);
  addPath(town, [point(-20, 10), point(20, 10)]);
  const item = { type: 'depot', variant: 6, id: town.serial++, x: 0, z: 2.4, yaw: Math.PI };
  town.items.push(item);
  const traffic = new Traffic(town), fleet = new ServiceFleet(), bays = new Workshops();
  function sync(items = [item], season = 'summer') {
    fleet.sync(items.map(item => {
      const near = nearest(town, item);
      return { item, near, at: near.at, y: 0 };
    }), season, traffic, traffic.time, new Map());
    bays.sync(traffic, fleet);
  }
  sync();
  const tow = traffic.cars[0];
  const run = (seconds, check) => {
    for (let frame = 0; frame < 60 * seconds; frame++) {
      traffic.update(1 / 60);
      bays.step(1 / 60, traffic, fleet);
      check?.();
    }
  };
  return { town, item, tow, traffic, fleet, bays, sync, run };
}

test('the idle truck stays in the workshop and pulls out only for a reachable job with a gap', () => {
  const { town, tow, traffic, bays, sync, run } = setup();
  const saved = structuredClone(town);
  const spot = point(.63, 2.2);
  assert.ok(bays.available(tow));
  run(60);
  assert.ok(distance(tow, spot) < 1e-8);
  assert.equal(tow.height, workshopLayout.ground - .014);
  assert.ok(!bays.launch(tow, point(8, 10), traffic));
  assert.ok(distance(tow, spot) < 1e-8);
  const target = point(9, 0);
  assert.ok(traffic.add({ id: 21, variant: 0, x: 1.73, z: .42 }));
  assert.ok(!bays.launch(tow, target, traffic));
  assert.ok(bays.available(tow));
  traffic.remove(21);
  assert.ok(bays.launch(tow, target, traffic));
  const [driver] = traffic.drivers;
  assert.ok(distance(driver.path.route.at, target) < 1e-8);
  assert.ok(!bays.available(tow));
  assert.ok(!bays.launch(tow, target, traffic));
  assert.ok(distance(tow, spot) < 1e-8);
  let previous = { ...tow };
  run(2.5, () => {
    assert.ok(distance(previous, tow) < .1);
    previous = { ...tow };
  });
  assert.ok(tow.onDuty && tow.parking == null);
  sync();
  assert.ok(tow.x > 1.73 && tow.z === .42);
  assert.ok(bays.park(tow, traffic));
  assert.ok(!tow.onDuty);
  run(2.5, () => {
    assert.ok(distance(previous, tow) < .1);
    previous = { ...tow };
  });
  assert.ok(bays.available(tow));
  assert.ok(distance(tow, spot) < 1e-8);
  sync(undefined, 'winter');
  assert.ok(bays.available(tow));
  assert.deepEqual(town, saved);
});

test('a passing customer drives in, rises with the lift, waits for service, then resumes the same route', () => {
  const { item, traffic, bays, run, sync } = setup();
  run(35);
  assert.ok(traffic.add({ id: 10, variant: 6, x: -5, z: .42 }));
  const [, car] = traffic.cars, route = traffic.drivers[1].path;
  let rising = false, working = false, falling = false;
  run(19, () => {
    if (!car.lift) return;
    const { id, height, progress } = car.lift;
    assert.equal(id, item.id);
    assert.ok(distance(car, point(-.6, 2.25)) < 1e-8);
    assert.ok(Math.abs(car.height - workshopLayout.ground + .014 - height) < 1e-8);
    if (height > 0 && height < .75) {
      if (!working) rising = true;
      else falling = true;
    }
    if (progress > .25 && progress < .75 && !working) {
      assert.equal(height, .75);
      working = true;
      const snapshot = { ...car };
      sync([structuredClone(item)]);
      assert.deepEqual(car, snapshot);

    }
  });
  assert.ok(rising && working && falling);
  assert.ok(car.lift == null && car.parking == null && car.x > 1);
  assert.equal(traffic.drivers[1].path, route);
});

test('a delivered accident car leaves its old road and waits on the lift for a safe re-entry', () => {
  const { item, traffic, tow, bays, run } = setup();
  assert.ok(traffic.add({ id: 22, variant: 0, x: -5, z: 10.42 }));
  const [, car] = traffic.cars;
  Object.assign(car, { parking: 'tow:' + tow.id, x: -1.5, z: .42, scale: .8 });
  assert.ok(bays.deliver(tow, car, traffic));
  assert.ok(!bays.deliver(tow, car, traffic));
  run(5);
  assert.equal(car.scale, undefined);
  assert.equal(car.lift.id, item.id);
  assert.equal(car.lift.height, .75);
  assert.ok(traffic.add({ id: 23, variant: 4, x: -1.75, z: .42 }));
  assert.ok(traffic.hold(23, 18));
  run(8);
  assert.equal(car.lift.height, 0);
  assert.ok(car.parking);
  traffic.remove(23);
  run(7);
  assert.equal(car.parking, undefined);
  assert.equal(car.lift, undefined);
  assert.ok(car.x > 0);
  assert.equal(car.z, .42);
});

test('removing a workshop or a customer mid-service releases the occupied bay', () => {
  for (const action of ['remove', 'clear', 'delete']) {
    const { tow, traffic, bays, sync, run } = setup();
    assert.ok(traffic.add({ id: 8, variant: 0, x: -2, z: .42 }));
    const [, car] = traffic.cars;
    assert.ok(bays.deliver(tow, car, traffic));
    run(4);
    assert.ok(car.lift);
    if (action === 'remove') sync([]);
    if (action === 'clear') bays.clear();
    if (action === 'delete') traffic.remove(car.id);
    run(1);
    assert.equal(car.lift, undefined);
    assert.equal(car.parking, undefined);
    assert.equal(bays.available(tow), action === 'delete');
  }
});

test('a call close to the entrance leaves room for the triangle and can be cancelled during the turn', () => {
  const { tow, traffic, bays, run } = setup();
  assert.ok(traffic.add({ id: 8, variant: 0, x: 3.8, z: .42 }));
  run(.5);
  const car = traffic.startBreakdown(() => 0);
  assert.ok(car);
  assert.ok(bays.launch(tow, car, traffic));
  run(.8);
  const here = { ...tow };
  assert.ok(bays.park(tow, traffic));
  assert.ok(distance(here, tow) < 1e-8);
  run(1.5);
  assert.ok(bays.available(tow));
  assert.ok(bays.launch(tow, car, traffic));
  run(2);
  assert.ok(car.x - tow.x >= 2.65 && car.x - tow.x < 3.2);
});
