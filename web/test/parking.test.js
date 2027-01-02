import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point as p, addPath, distance, roadWidth } from '../src/map.js';
import { access, Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';
import { addFerry } from '../src/ferry.js';
import { addWater, lakeFrom } from '../src/water.js';
import { addParking, parkingAt, parkingLayout, planParking, validParking, ParkingTraffic, rampHeight } from '../src/parking.js';

function street(settings) {
  const town = blank();
  addPath(town, [p(0, 12), p(0, 0)], settings);
  return town;
}

test('the preview and placement face the attached road and preserve the graph', () => {
  for (const lanes of [1, 2, 3]) {
    const town = street({ lanes });
    const [far, end] = town.nodes;
    const before = structuredClone(town);
    const preview = planParking(town, end);
    assert.deepEqual(town, before);
    assert.equal(preview.node, end.id);
    assert.equal(preview.yaw, 0);
    assert.equal(preview.z, -(2.45 + roadWidth({ lanes }) / 2));
    assert.deepEqual(planParking(town, preview), preview);
    assert.equal(addParking(town, end), '');
    assert.deepEqual(town.items, [preview]);
    assert.ok(validParking(town));
    assert.equal(town.serial, before.serial + 1);
    assert.ok(addParking(town, end));
    assert.equal(addParking(town, far), '');
    assert.equal(town.items[1].yaw, Math.PI);
    assert.ok(validParking(town));
    assert.deepEqual(town.nodes, before.nodes);
    assert.deepEqual(town.edges, before.edges);
  }
});

test('only two-way dead ends without ferries accept an end-on driveway', () => {
  for (const modify of [
    town => { town.edges[0].direction = 'forward'; },
    town => { town.edges[0].structure = 'bridge'; },
    town => { town.ferries = [{ a: town.nodes[1].id, b: town.nodes[0].id }]; },
    town => addPath(town, [p(0, 0), p(10, 0)]),
  ]) {
    const town = street();
    modify(town);
    const saved = structuredClone(town);
    assert.ok(addParking(town, p(0, 0)));
    assert.deepEqual(town, saved);
  }
  for (const modify of [
    town => addPath(town, [p(-8, -4), p(8, -4)]),
    town => addWater(town, 'river', [p(-8, -6.5), p(8, -6.5)]),
    town => { town.rails = [{ points: [p(-8, -3), p(8, -3)] }]; },
    town => { town.fences = [{ x: -5, z: -3, end: p(5, -3) }]; },
    town => { town.items.push({ type: 'house', variant: 0, x: 0, z: -3 }); },
  ]) {
    const town = street();
    modify(town);
    assert.equal(addParking(town, p(0, 0)), '');
    assert.ok(validParking(town));
    assert.ok(addParking(town, p(0, 0))); // only one lot per road end
  }
  assert.ok(addParking(blank(), p(0, 0)));
  assert.ok(addParking(street(), p(100, 100)));
});

test('decorative parking pieces have no road connection or operating driveway', () => {
  const town = blank();
  for (const variant of [1, 2]) town.items.push({ type: 'parking', variant, x: variant * 5, z: 0 });
  assert.ok(validParking(town));
  assert.deepEqual(new ParkingTraffic(town, []).poses, []);
});

test('invalid saved connections are rejected and scaling recomputes the original attachment', () => {
  const town = blank();
  addPath(town, [p(-8, 1), p(5, -6)]);
  const end = town.nodes[1];
  assert.equal(addParking(town, end), '');
  const [site] = town.items;
  assert.ok(distance(p(site.x + 3.54 * Math.sin(site.yaw), site.z + 3.54 * Math.cos(site.yaw)), end) < 1e-8);
  assert.ok(validParking(town));
  for (const change of [{ id: 0 }, { variant: 1 }, { node: 900 }, { node: undefined }, { yaw: NaN },
    { yaw: site.yaw + 1 }, { x: site.x + 1 }]) {
    assert.equal(validParking({ ...town, items: [{ ...site, ...change }] }), false);
  }
  assert.equal(validParking({ ...town, items: [site, { ...site }] }), false);
  for (const node of town.nodes) { node.x *= 2; node.z *= 2; }
  assert.equal(validParking(town), false);
  Object.assign(site, parkingAt(town, site.node));
  assert.ok(validParking(town));
  addPath(town, [end, p(25, -12)]);
  assert.equal(validParking(town), false);
});

function garage(points, lanes = 1) {
  const town = street({ lanes });
  assert.equal(addParking(town, p(0, 0)), '');
  for (const [x, z] of points) town.cars.push({ id: town.serial++, variant: 0, x, z });
  const traffic = new Traffic(town, town.cars);
  function run(seconds, check) {
    for (let i = 0; i < seconds * 60; i++) {
      traffic.update(1 / 60);
      check?.();
    }
  }
  return { town, traffic, site: town.items[0], view: traffic.parking[0], cars: traffic.cars, run };
}

test('four cars park, a fifth waits and all five leave the original road-end entrance', () => {
  const { town, site, view, run, cars } = garage([[.42, 0], [.42, 2], [.42, 4], [.42, 6], [.42, 8]]);
  const [a, b, c, d, e] = cars, snapshot = structuredClone(town);
  const { ground, levels, stallX, stallZ } = parkingLayout;
  let previous = { ...a }, rising = false;
  run(17, () => {
    assert.ok(distance(a, previous) < .08);
    if (a.pitch < -.01) {
      rising = true;
      const front = rampHeight(a.z - site.z - .34), rear = rampHeight(a.z - site.z + .34);
      assert.ok(Math.abs(a.height + .014 - (front + rear) / 2) < 1e-8);
      assert.ok(Math.abs(a.pitch + Math.atan2(front - rear, .68)) < 1e-8);
    }
    previous = { ...a };
  });
  assert.ok(rising);
  assert.deepEqual(view.slots, [d.id, b.id, a.id, c.id]);
  assert.equal(e.parking, undefined);
  assert.ok(distance(e, p(.42, 0)) < 1e-8);
  for (const [i, car] of [d, b, a, c].entries()) {
    assert.equal(car.parking, site.id);
    assert.ok(Math.abs(car.height + .014 - (i < 2 ? ground : levels[1])) < 1e-8);
    assert.ok(distance(car, p(stallX[i], site.z + stallZ)) < 1e-8);
    assert.equal(car.pitch, 0);
    assert.ok(Math.abs(Math.cos(car.yaw - site.yaw) + 1) < 1e-8);
  }
  const left = new Set();
  run(60, () => {
    for (const car of cars) if (car.parking == null && car.z > 1 && car.x === -.42) left.add(car);
  });
  assert.deepEqual([...left], [a, b, c, d, e]);
  assert.deepEqual(town, snapshot);
});

test('service holds and pauses freeze parking, and a blocked exit keeps the car off the road', () => {
  const { traffic, site, view, run, cars: [car, other] } = garage([[.42, 0], [-.42, 0]]);
  assert.ok(traffic.hold(other.id, 34));
  assert.ok(traffic.hold(car.id, 2));
  run(2);
  assert.equal(car.parking, undefined);
  run(3);
  assert.equal(traffic.hold(car.id, 2), false);
  const saved = structuredClone([car, view]);
  for (const dt of [0, -1, NaN, Infinity]) traffic.update(dt);
  assert.deepEqual([car, view], saved);
  run(26);
  assert.equal(car.parking, site.id);
  assert.ok(distance(car, p(.42, site.z + 1.65)) < 1e-8);
  run(8);
  assert.equal(car.parking, undefined);
  assert.ok(car.z > 1 && other.z - car.z > 1.13);
});

test('removing a car on the ramp, in its stall or while leaving releases all reservations', () => {
  for (const at of [.3, 1, 3, 5, 12, 20, 22, 23]) {
    const { traffic, cars: [car], run, view } = garage([[.42, 0]]);
    run(at);
    assert.ok(car.parking != null);
    assert.ok(traffic.remove(car.id));
    assert.equal(car.parking, undefined);
    assert.deepEqual(view.slots, [null, null, null, null]);
    assert.equal(view.reserved, null);
    assert.ok(traffic.add({ id: 100, variant: 0, x: .42, z: 0 }));
    run(10);
    assert.deepEqual(view.slots, [null, null, 100, null]);
  }
});

test('the outside lane turns back clear of the parking entrance', () => {
  const { view, cars: [a, b], run } = garage([[.42, 0], [1.26, 0]], 2);
  let turned = false;
  run(15, () => {
    if (b.x === -1.26) turned = true;
    assert.equal(b.parking, undefined);
    assert.ok(distance(a, b) > .75);
  });
  assert.ok(turned);
  assert.equal(view.slots[2], a.id);
});

test('a vehicle arriving by ferry parks at the far end of the road then crosses back', () => {
  const town = blank();
  addWater(town, 'lake', lakeFrom(p(0, 0), p(5, 0)));
  addPath(town, [p(-16, 0), p(-7, 0)]);
  addPath(town, [p(7, 0), p(16, 0)]);
  assert.equal(addFerry(town, p(-7, 0), p(7, 0)), '');
  assert.equal(addParking(town, p(16, 0)), '');
  const traffic = new Traffic(town, [{ id: town.serial++, variant: 20, x: -9, z: .42 }]);
  const car = traffic.cars[0];
  let crossed = false, parked = false, returned = false;
  for (let i = 0; i < 60 * 62; i++) {
    traffic.update(1 / 60);
    assert.ok(car.ferry == null || car.parking == null);
    if (car.ferry) crossed = true;
    if (crossed && traffic.parking[0].slots.includes(car.id)) parked = true;
    if (parked && car.x < -8) returned = true;
  }
  assert.ok(returned);
});

test('a fire is dealt with immediately and the return to the station survives parking', () => {
  const town = street();
  assert.equal(addParking(town, p(0, 0)), '');
  const fire = { id: 'fire', type: 'house', x: 2.6, z: 3 };
  town.items.push({ type: 'depot', id: town.serial++, variant: 0, x: 2.6, z: 8 });
  const traffic = new Traffic(town), jobs = new Services({ roadCrew: false, spontaneous: false });
  jobs.sync(town, traffic);
  const [car] = traffic.cars;
  const near = access(town, fire);
  const job = jobs.request({ ...fire, at: near.at, near }, 0);
  let parked = false, returned = false;
  // Allow for braking into the call and depot, and leaving the lift from rest.
  for (let i = 0; i < 38 * 60; i++) {
    traffic.update(1 / 60);
    jobs.step(1 / 60, traffic);
    if (car.parking != null) {
      parked = true;
      assert.ok(job.served);
      assert.equal(jobs.completed, 1);
      assert.ok(jobs.returns.has(car.id));
    }
    if (parked && car.z > 7 && !jobs.returns.has(car.id)) returned = true;
  }
  assert.ok(parked && returned);
  assert.equal(jobs.completed, 1);
});

test('the service clock advances with play time in a town without stops', () => {
  const town = street(), jobs = new Services({ roadCrew: false, spontaneous: false });
  assert.equal(addParking(town, p(0, 0)), '');
  const traffic = new Traffic(town);
  jobs.sync(town, traffic);
  assert.equal(jobs.stops.size, 0);
  jobs.step(3.5, traffic);
  for (const dt of [0, -1, NaN, Infinity]) jobs.step(dt, traffic);
  assert.equal(jobs.elapsed, 3.5);
});

test('both lots snap flush on either side of a diagonal street, following width edits and edge splits', () => {
  for (const variant of [0, 3]) for (const direction of ['both', 'forward', 'reverse']) {
    const town = blank(), a = p(-12, -9), b = p(12, 9);
    addPath(town, [a, b], { direction, lanes: 2 });
    const roads = structuredClone(town);
    for (const s of [-1, 1]) {
      const cursor = p(s * -1.2, s * 1.6);
      const plan = planParking(town, cursor, variant);
      assert.equal(plan.variant, variant);
      assert.equal(plan.node, undefined);
      assert.ok(distance(plan.curb, p(0, 0)) < 1e-8);
      assert.ok(Math.abs(Math.sin(plan.yaw) - s * 0.6) < 1e-8);
      assert.ok(Math.abs(Math.cos(plan.yaw) + s * 0.8) < 1e-8);
      assert.ok(Math.abs(distance(plan, plan.curb) - roadWidth(town.edges[0]) / 2 - 2.45) < 1e-8);
      assert.equal(addParking(town, cursor, variant), '');
      assert.deepEqual(town.items.at(-1), plan);
      assert.ok(addParking(town, cursor, variant));
    }
    assert.deepEqual(town.nodes, roads.nodes);
    assert.deepEqual(town.edges, roads.edges);
    assert.ok(validParking(town));
    for (const change of [{ curb: null }, { curb: p(4, 8) }, { node: town.nodes[0].id },
      { yaw: 0 }, { variant: 2 }, { curb: { x: Infinity, z: 0 } }])
      assert.ok(!validParking({ ...town, items: [{ ...town.items[0], ...change }] }));
    town.edges[0].lanes = 3;
    assert.ok(!validParking(town));
    for (const lot of town.items) Object.assign(lot, parkingAt(town, lot));
    assert.ok(validParking(town));
    addPath(town, [p(8, 6), p(12, 1)]);
    assert.ok(validParking(town));
  }
});

test('parking at the curb uses only the adjacent lane and keeps the original direction after reversing out', () => {
  for (const variant of [0, 3]) for (const direction of ['both', 'forward', 'reverse']) {
    for (const side of [-1, 1]) {
      const town = blank();
      addPath(town, [p(-20, 0), p(20, 0)], { direction, lanes: 2 });
      assert.equal(addParking(town, p(0, side * 4), variant), '');
      const sign = direction === 'both' ? side : direction === 'forward' ? 1 : -1;
      const z = side * (direction === 'both' ? 1.26 : .42);
      const traffic = new Traffic(town, [
        { id: 20, variant: 0, x: -sign * 6, z },
        { id: 21, variant: 1, x: -sign * 6, z: z - side * .84 },
      ]);
      const [car, other] = traffic.cars, [driver] = traffic.drivers;
      const lot = traffic.parking[0], initialRoad = driver.occupied[1].road;
      const signals = new Set();
      let parked = false, tilted = false, returned = false;
      for (let frame = 0; frame < 60 * 34; frame++) {
        const previous = { ...car };
        traffic.update(1 / 60);
        if (driver.parkingSignal) signals.add(driver.parkingSignal);
        if (Math.abs(car.pitch ?? 0) > 0.2) tilted = true;
        assert.ok(distance(previous, car) < .08);
        if (frame < 60 * 5) assert.equal(other.parking, undefined);
        if (lot.slots.includes(car.id)) {
          parked = true;
          assert.equal(driver.parkingSignal, undefined);
          assert.equal(car.parking, town.items[0].id);
          const upper = variant === 0 && lot.slots.indexOf(car.id) >= 2;
          assert.ok(Math.abs(car.height + .014 - parkingLayout.levels[Number(upper)]) < 1e-6);
          assert.equal(tilted, upper);
        }
        if (parked && car.parking == null && car.x * sign > 4) {
          assert.equal(driver.parkingSignal, undefined);
          assert.equal(driver.occupied[1].road, initialRoad);
          assert.ok(Math.abs(car.z - z) < 1e-6);
          assert.ok(Math.abs(Math.sin(car.yaw) - sign) < 1e-6);
          returned = true;
          break;
        }
      }
      assert.equal(returned, true);
      assert.deepEqual([...signals], [-sign * side, sign * side]);
    }
  }
});

test('a roadside car backs out only after through traffic clears its lane', () => {
  const town = blank();
  addPath(town, [p(-30, 0), p(30, 0)]);
  assert.equal(addParking(town, p(0, 3), 3), '');
  const traffic = new Traffic(town, [{ id: 10, variant: 0, x: -5, z: .42 }]);
  const [car] = traffic.cars, [driver] = traffic.drivers;
  const run = n => { for (let i = 0; i < 60 * n; i++) traffic.update(1 / 60); };
  run(8);
  assert.ok(traffic.parking[0].slots.includes(car.id));
  const lane = driver.occupied[1];
  assert.ok(traffic.add({ id: 11, variant: 2, x: lane.x, z: lane.z }));
  assert.ok(traffic.hold(11, 24));
  run(21);
  assert.equal(driver.parkingSignal, 1);
  assert.equal(car.parking, town.items[0].id);
  assert.ok(car.z > 1.7);
  const position = { ...car };
  run(2);
  assert.deepEqual(car, position);
  traffic.remove(11);
  run(5);
  assert.equal(car.parking, undefined);
  assert.equal(driver.parkingSignal, undefined);
  assert.equal(car.z, .42);
});

test('a short freehand segment can start its turn on the preceding piece and resume the same route', () => {
  const town = blank();
  addPath(town, [-15, -3, -2, -1, 0, 1, 2, 15].map(x => p(x, 0)));
  assert.equal(addParking(town, p(0, 3)), '');
  assert.ok(Math.abs(town.items[0].x) < .001);
  const traffic = new Traffic(town, [{ id: 21, variant: 0, x: -7, z: .42 }]);
  const [driver] = traffic.drivers, original = driver.path;
  let parked = false;
  for (let frame = 0; frame < 60 * 34; frame++) {
    traffic.update(1 / 60);
    if (traffic.parking[0].slots[3] === 21) parked = true;
  }
  assert.ok(parked && driver.pose.parking == null);
  assert.equal(driver.path, original);
});
