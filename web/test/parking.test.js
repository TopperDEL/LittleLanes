import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point as p, addPath, distance, roadWidth } from '../src/map.js';
import { access, Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';
import { addFerry } from '../src/ferry.js';
import { addWater, lakeFrom } from '../src/water.js';
import { addParking, parkingAt, planParking, validParking, ParkingTraffic } from '../src/parking.js';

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

test('parking requires a two-way dead end with no ferry', () => {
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
    assert.ok(addParking(town, p(0, 0))); // only one lift per road end
  }
  assert.ok(addParking(blank(), p(0, 0)));
  assert.ok(addParking(street(), p(100, 100)));
});

test('decorative parking pieces have no road connection or operating lift', () => {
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

test('two visible cars occupy the floors, a third waits and each original car leaves on the outbound lane', () => {
  const { town, site, view, run, cars } = garage([[.42, 0], [.42, 2], [.42, 4]]);
  const [a, b, c] = cars, snapshot = structuredClone(town);
  let previous = { ...a }, rising = false, opening = false;
  run(17, () => {
    assert.ok(view.gate >= 0 && view.gate <= 1);
    if (view.gate > 0 && view.gate < 1) opening = true;
    assert.ok(distance(a, previous) < .08);
    if (view.turn < 0 && view.turn > -Math.PI && view.slots[0] == null) {
      rising = true;
      assert.ok(Math.abs(a.height + .014 - view.lift) < 1e-8);
    }
    previous = { ...a };
  });
  assert.ok(opening && rising);
  assert.deepEqual(view.slots, [a.id, b.id]);
  assert.equal(c.parking, undefined);
  assert.ok(distance(c, p(.42, 0)) < 1e-8);
  for (const [i, car] of [a, b].entries()) {
    assert.equal(car.parking, site.id);
    assert.ok(Math.abs(car.height + .014 - (i + 1) * 1.32) < 1e-8);
    assert.ok(distance(car, p(0, site.z - 1.06)) < 1e-8);
    assert.equal(car.yaw, site.yaw);
  }
  const left = new Set();
  run(48, () => {
    for (const car of cars) if (car.parking == null && car.z > 1 && car.x === -.42) left.add(car);
  });
  assert.deepEqual([...left], [a, b, c]);
  assert.deepEqual(town, snapshot);
});

test('service holds and pauses freeze the lift, and a blocked exit keeps the car on the platform', () => {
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
  assert.ok(distance(car, p(0, site.z + .4)) < 1e-8);
  run(8);
  assert.equal(car.parking, undefined);
  assert.ok(car.z > 1 && other.z - car.z > 1.13);
});

test('removing a car on the lift, in its stall or while leaving releases all reservations', () => {
  for (const at of [.3, 1, 3, 5, 12, 20, 22, 24]) {
    const { traffic, cars: [car], run, view } = garage([[.42, 0]]);
    run(at);
    assert.ok(car.parking != null);
    assert.ok(traffic.remove(car.id));
    assert.equal(car.parking, undefined);
    assert.deepEqual(view.slots, [null, null]);
    assert.ok(traffic.add({ id: 100, variant: 0, x: .42, z: 0 }));
    run(10);
    assert.deepEqual(view.slots, [100, null]);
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
  assert.equal(view.slots[0], a.id);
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
    if (crossed && traffic.parking[0].slots[0] === car.id) parked = true;
    if (parked && car.x < -8) returned = true;
  }
  assert.ok(returned);
});

test('a fire is dealt with immediately and the return to the station survives parking', () => {
  const town = street();
  assert.equal(addParking(town, p(0, 0)), '');
  const fire = { id: 'fire', type: 'house', x: 2.6, z: 3 };
  town.items.push({ type: 'depot', id: town.serial++, variant: 0, x: 2.6, z: 8 });
  const traffic = new Traffic(town, [{ id: town.serial++, variant: 11, x: .42, z: 6 }]);
  const car = traffic.cars[0], jobs = new Services(() => {}, undefined, { spontaneous: false });
  jobs.sync(town, traffic.cars);
  const near = access(town, fire);
  const job = jobs.request({ ...fire, at: near.at, near }, 0);
  let parked = false, returned = false;
  for (let i = 0; i < 36 * 60; i++) {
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
  const town = street(), jobs = new Services(() => {}, undefined, { roadCrew: false, spontaneous: false });
  assert.equal(addParking(town, p(0, 0)), '');
  const traffic = new Traffic(town);
  jobs.sync(town, traffic.cars);
  assert.equal(jobs.stops.size, 0);
  jobs.step(3.5, traffic);
  for (const dt of [0, -1, NaN, Infinity]) jobs.step(dt, traffic);
  assert.equal(jobs.elapsed, 3.5);
});
