import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, addPath, addStructure, nearest } from '../src/map.js';
import { firstServiceCar, services, Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

function street(length = 14, options) {
  const town = blank();
  addPath(town, [point(0, 0), point(length, 0)]);
  const traffic = new Traffic(town);
  const routes = new Services(options);
  const sync = () => routes.sync(town, traffic);
  function addDepot() {
    town.items.push({ type: 'depot', id: town.serial++, variant: 6, x: 1, z: 2.6 });
    sync();
  }
  const job = variant => routes.streetEvents.find(j => j.variant === variant);
  function run(seconds, until) {
    for (let frame = 0; frame < seconds * 60 && !until?.(); frame++) {
      traffic.update(1 / 60);
      routes.step(1 / 60, traffic);
    }
  }
  sync();
  return { town, traffic, routes, job, sync, run, addDepot };
}

test('autumn leaves and winter snow clear for spring and summer without modifying the saved layout', () => {
  const { town, routes, job, sync, run } = street();
  const saved = structuredClone(town);
  run(2);
  const first = job(6).amount;
  assert.ok(first > 0 && first < 1);
  assert.equal(nearest(town, job(6)).d, 0);
  assert.equal(job(7).amount, 0);
  sync();
  assert.equal(job(6).amount, first);
  run(10);
  assert.equal(job(6).amount, 1);
  run(40);
  assert.equal(job(6).amount, 0);
  assert.ok(job(7).amount > 0);
  assert.equal(nearest(town, job(7)).d, 0);
  assert.equal(routes.stops.has('breakdown'), false);
  run(41); // spring
  assert.equal(job(6).amount, 0);
  assert.equal(job(7).amount, 0);
  run(45); // summer
  assert.equal(job(6).amount, 0);
  assert.equal(job(7).amount, 0);
  assert.equal(routes.stops.has('breakdown'), false);
  run(45); // next autumn
  assert.ok(job(6).amount > 0);
  assert.equal(job(7).amount, 0);
  assert.deepEqual(town, saved);
  assert.equal(routes.completed, 0);
});

for (const [variant, wait] of [[6, 8], [7, 52]]) {
  test(services[variant][0] + ' clears its automatic job then returns to the depot', () => {
    const { town, routes, traffic, job, sync, run, addDepot } = street();
    run(wait);
    assert.ok(job(variant).amount > 0);
    addDepot();
    const car = traffic.cars.find(c => c.variant === firstServiceCar + variant);
    const { id } = car;
    run(10, () => job(variant).car != null);
    assert.equal(job(variant).car, id);
    assert.equal(job(variant).amount, 0);
    assert.equal(routes.completed, 0);
    assert.equal(routes.returns.get(id).variant, variant);
    const at = car.x;
    run(0.25);
    assert.notEqual(car.x, at);
    sync();
    assert.equal(job(variant).car, id);
    assert.equal(job(variant).amount, 0);
    const trip = routes.returns.get(id);
    run(20, () => !routes.returns.has(id));
    assert.ok(trip.departed && trip.depot.near(car));
    assert.ok(routes.completed > 0);
    assert.equal(job(variant).amount, 0);
    assert.equal(job(variant).car, null);
    town.items.pop();
    sync();
    assert.equal(traffic.cars.length, 0);
    run(6);
    assert.ok(job(variant).amount > 0);
  });
}

test('only the sweeper collects leaves in autumn and several swept sections count as a single trip', () => {
  // Two work sections with time to unload before the first breakdown.
  const { routes, traffic, addDepot, run } = street(16);
  run(2);
  const leaves = () => routes.streetEvents.filter(j => j.variant === 6);
  assert.equal(leaves().length, 2);
  assert.ok(leaves().every(j => j.amount > 0));
  addDepot();
  assert.ok(!traffic.cars.some(c => c.variant === 18));
  const sweeper = traffic.cars.find(c => c.variant === 17);
  run(12);
  assert.ok(leaves().every(j => j.amount === 0 && j.car === sweeper.id));
  run(20, () => !routes.returns.has(sweeper.id));
  assert.equal(routes.completed, 1);
  assert.ok(leaves().every(j => j.amount === 0 && j.car == null));
});

test('street edits remove stale events and the pack can be disabled', () => {
  const { town, routes, sync } = street();
  town.edges = [];
  sync();
  assert.equal(routes.streetEvents.length, 0);
  assert.equal(routes.stops.size, 0);
  const disabled = street(14, { roadCrew: false, spontaneous: false });
  disabled.run(50);
  assert.deepEqual(disabled.routes.streetEvents, []);
  assert.equal(disabled.routes.stops.size, 0);
});

test('crews above or below a road cannot collect its leaves and spans have no floating work sites', () => {
  const { town, job, sync, routes } = street(14);
  assert.equal(addStructure(town, point(7, -10), point(7, 10), { structure: 'bridge' }), '');
  sync();
  assert.equal(routes.streetEvents.filter(j => j.variant === 6).length, 1);
  const target = job(6);
  assert.equal(target.near(target), true);
  assert.equal(target.near({ ...target, height: 1.7 }), false);
  assert.equal(target.near({ ...target, height: -1.7 }), false);
});

test('switching off street maintenance clears crews and jobs without resetting the winter clock', () => {
  const { job, run, routes, sync, addDepot, traffic } = street();
  run(52);
  assert.ok(job(7).amount);
  addDepot();
  assert.deepEqual(traffic.cars.map(c => c.variant).sort(), [18, 19]);
  const elapsed = routes.elapsed;
  routes.setPackFilter(id => id === 'winter');
  sync();
  assert.equal(routes.stops.size, 0);
  assert.equal(routes.streetEvents.length, 0);
  assert.equal(traffic.cars.length, 0);
  assert.equal(routes.elapsed, elapsed);
  run(1);
  routes.setPackFilter(id => id === 'road-crew' || id === 'winter');
  sync();
  run(1);
  assert.deepEqual(traffic.cars.map(c => c.variant).sort(), [18, 19]);
  assert.ok(job(7).amount);
  assert.equal(job(6).amount, 0);
  assert.ok([...routes.stops.values()].every(j => !j.need));
});

test('switching to permanent summer cancels seasonal dispatch and tracks but keeps tow service available', () => {
  const { routes, traffic, job, sync, run, addDepot } = street(14, { spontaneous: false });
  addDepot();
  const { id } = traffic.cars.find(c => c.variant === 17);
  run(4);
  assert.ok(routes.tracks.samples.length && routes.returns.has(id));
  routes.setPackFilter(pack => pack !== 'winter');
  sync();
  assert.equal(routes.tracks.samples.length, 0);
  assert.equal(routes.returns.size, 0);
  assert.deepEqual(routes.streetEvents, []);
  assert.deepEqual(traffic.cars.map(c => c.variant), [19]);
  const [tow] = traffic.cars;
  run(31);
  assert.ok(!tow.breakdown && !routes.stops.has('breakdown'));
  traffic.add({ id: 81, variant: 0, x: 6, z: -0.42 });
  sync();
  const car = traffic.cars.find(c => c.id === 81);
  run(8, () => car.breakdown);
  assert.equal(routes.stops.get('breakdown').vehicle, car);
  assert.ok(!tow.breakdown);
  run(48);
  assert.ok(!tow.breakdown && !car.breakdown);
  assert.equal(routes.stops.has('breakdown'), false);
  assert.equal(routes.tracks.samples.length, 0);
  assert.equal(routes.completed, 1, 'the tow truck remains available to assist another car');
  routes.setPackFilter();
  sync();
  run(1);
  assert.ok(job(6).amount > 0 && !job(7).amount);
  assert.ok(routes.tracks.samples.length);
});

test('a moving vehicle breaks down in place and resumes the same trip without a depot', () => {
  const { town, routes, traffic, sync, run } = street(80, { spontaneous: false });
  run(120);
  assert.ok(!routes.stops.has('breakdown') && !traffic.cars.length);
  const toy = { id: town.serial++, variant: 8, x: 5, z: 0.42 };
  town.cars.push(toy);
  traffic.add(toy);
  sync();
  const saved = structuredClone(town);
  const [car] = traffic.cars, path = traffic.drivers[0].path;
  run(23.9);
  assert.ok(!car.breakdown && car.x > toy.x);
  run(0.2);
  assert.equal(traffic.cars.length, 1);
  const { x, z, yaw, breakdown } = car, call = routes.stops.get('breakdown');
  assert.equal(call.vehicle, car);
  assert.deepEqual(call.at, point(x, 0));
  const age = breakdown.age;
  routes.step(0, traffic);
  assert.equal(breakdown.age, age);
  sync();
  assert.equal(car.breakdown, breakdown);
  assert.equal(routes.stops.get('breakdown'), call);
  run(43);
  assert.deepEqual([car.x, car.z, car.yaw], [x, z, yaw]);
  assert.ok(breakdown.remaining < 2 && breakdown.remaining > 1);
  run(3);
  assert.ok(car.x > x && !car.breakdown);
  assert.equal(traffic.drivers[0].path, path);
  assert.ok(!routes.stops.has('breakdown'));
  assert.equal(routes.completed, 0);
  assert.deepEqual(town, saved);
  run(43);
  assert.ok(!car.breakdown);
  run(6, () => car.breakdown);
  assert.ok(car.breakdown && car.breakdown !== breakdown);
});

for (const direction of ['behind', 'the opposite direction']) {
  test('a tow truck arriving from ' + direction + ' waits for the driver and returns to its depot', () => {
    const { town, routes, traffic, run, sync } = street(30, { spontaneous: false });
    routes.setPackFilter(id => id === 'road-crew');
    const before = direction === 'behind';
    traffic.add({ id: town.serial++, variant: 1, x: 14, z: 0.42 });
    const [car] = traffic.cars;
    routes.nextBreakdown = 0;
    sync();
    run(0.1);
    const call = routes.stops.get('breakdown');
    assert.equal(call.vehicle, car);
    const { x } = car;
    town.items.push({ type: 'depot', id: town.serial++, variant: 6, x: before ? 6 : 20, z: before ? 2.6 : -2.6 });
    sync();
    const tow = traffic.cars.find(c => c.variant === 19);
    run(0.1);
    assert.equal(call.driver, tow.id);
    assert.ok(traffic.drivers[1].path.route);
    run(10, () => call.car != null);
    assert.equal(call.car, tow.id);
    assert.ok(call.near(tow));
    if (before) assert.ok(x - tow.x >= 2.65);
    const position = tow.x;
    sync();
    run(0.5);
    assert.equal(tow.x, position);
    assert.ok(tow.assistance.age >= 0.49 && tow.assistance.x === x);
    assert.equal(car.x, x);
    assert.equal(routes.completed, 0);
    run(8, () => !car.breakdown);
    assert.ok(routes.elapsed >= 7 && !routes.stops.has('breakdown'));
    run(1);
    assert.ok(car.x > x);
    const trip = routes.returns.get(tow.id);
    assert.equal(trip.variant, 8);
    run(40, () => !routes.returns.has(tow.id));
    assert.ok(trip.departed && tow.parking);
    run(5);
    assert.ok(routes.workshops.available(tow));
    assert.equal(routes.completed, 1);
  });
}

test('a tow order is cancelled when a broken car is removed, moved or reloaded, or its pack is disabled', () => {
  for (const edit of ['remove', 'move', 'reload', 'pack', 'clear']) {
    const { routes, town, traffic, run, sync } = street(36, { spontaneous: false, random: () => 0 });
    routes.setPackFilter(id => id === 'road-crew');
    traffic.add({ id: town.serial++, variant: 0, x: 22, z: 0.42 });
    town.items.push({ type: 'depot', id: town.serial++, variant: 6, x: 7, z: 2.6 });
    sync();
    routes.nextBreakdown = 0;
    run(0.1);
    const [car] = traffic.cars, truck = traffic.drivers[1];
    assert.ok(car.breakdown && truck.path.route);
    if (edit === 'clear') routes.clear();
    else if (edit === 'reload') routes.sync(town, new Traffic(town, [car]));
    else {
      if (edit === 'remove') traffic.remove(car.id);
      if (edit === 'move') assert.ok(traffic.relocate({ id: car.id, x: 27, z: 0.42 }));
      if (edit === 'pack') routes.setPackFilter(() => false);
      sync();
    }
    assert.ok(!routes.stops.has('breakdown') && !car.breakdown && !truck.path.route, edit);
    assert.equal(routes.completed, 0);
  }
});

test('a broken sweeper finishes its repair across the winter boundary unless its depot or pack is removed', () => {
  for (const edit of ['repair', 'remove', 'pack']) {
    const { routes, town, traffic, run, sync, addDepot } = street(32, { spontaneous: false, random: () => 0 });
    addDepot();
    const [sweeper, truck] = traffic.cars;
    assert.equal(sweeper.variant, 17);
    assert.ok(traffic.relocate({ id: sweeper.id, x: 15, z: 0.42 }));
    assert.ok(routes.workshops.available(truck));
    routes.elapsed = 44;
    routes.nextBreakdown = 0;
    run(1.5);
    assert.ok(sweeper.breakdown && traffic.cars.includes(sweeper));
    assert.ok(traffic.cars.some(c => c.variant === 18));
    if (edit === 'remove') town.items.pop();
    if (edit === 'pack') routes.setPackFilter(id => id !== 'winter');
    sync();
    if (edit === 'repair') {
      assert.ok(sweeper.breakdown);
      run(15);
    }
    assert.ok(!sweeper.breakdown && !traffic.cars.includes(sweeper), edit);
    assert.ok(!routes.stops.has('breakdown'));
  }
});

test('if an engine breaks down en route another station can take over its call', () => {
  const { town, routes, traffic, run, sync } = street(40, { spontaneous: false, random: () => 0 });
  for (const x of [12, 4]) town.items.push({ type: 'depot', id: town.serial++, variant: 0, x, z: 2.6 });
  sync();
  const [first, second] = traffic.cars;
  const fire = routes.request({ id: 'fire', at: point(28, 0), near: c => Math.abs(c.x - 28) < 1 }, 0);
  run(0.5);
  assert.equal(fire.driver, first.id);
  routes.nextBreakdown = 0;
  run(0.5);
  assert.ok(first.breakdown && !traffic.drivers[0].path.route);
  assert.equal(fire.driver, second.id);
  assert.ok(traffic.drivers[1].path.route);
  run(20, () => fire.served);
  assert.ok(fire.served && first.breakdown);
});

test('a stalled patrol drops out of a chase and a broken getaway cannot escape on a timer', () => {
  for (const police of [true, false]) {
    const { town, routes, traffic, run, sync } = street(36, { random: () => 1 / 37 });
    const z = 2.44;
    if (police) town.items.push({ type: 'depot', variant: 1, id: town.serial++, x: 9, z, yaw: Math.PI });
    town.items.push({ type: 'bank', variant: 0, x: 13, z, yaw: Math.PI },
      { type: 'house', variant: 0, x: 26, z: -z, yaw: 0 });
    sync();
    const crime = routes.crime;
    crime.next = 'car';
    crime.initial = false;
    crime.delay = 0;
    if (police) {
      run(4, () => crime.patrol);
      assert.ok(crime.patrol?.chasing);
    }
    routes.nextBreakdown = 0;
    run(10, () => routes.stops.has('breakdown'));
    const { vehicle } = routes.stops.get('breakdown');
    const { x } = vehicle, time = crime.scene.time;
    run(3);
    assert.ok(vehicle.breakdown && !vehicle.chasing && !crime.patrol);
    assert.equal(vehicle.x, x);
    if (police) assert.ok(crime.scene.time > time);
    else assert.equal(crime.scene.time, time);
  }
});
