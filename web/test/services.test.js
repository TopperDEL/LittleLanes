import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, addPath } from '../src/map.js';
import { buildJob, stationFor, firstServiceCar, services, Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

const kinds = [0, 1, 2, 3, 4, 5, 9];
function setup(variant, { station = false, island = false } = {}) {
  const town = blank();
  addPath(town, [point(0, 0), point(18, 0)]);
  if (island) addPath(town, [point(0, 12), point(18, 12)]);
  const home = { type: 'house', variant: 0, x: 8, z: 2.8 };
  const base = { type: 'depot', id: town.serial++, variant: stationFor(variant), x: 1, z: 2.6 };
  if (variant === buildJob) base.supply = point(14, -2.6);
  town.items.push(home);
  if (station || variant === buildJob) town.items.push(base);
  const traffic = new Traffic(town);
  let firstDraw = true;
  const routes = new Services({
    roadCrew: false, spontaneous: variant !== buildJob,
    random() {
      if (!firstDraw) return 0.2;
      firstDraw = false;
      return (kinds.indexOf(variant) + 0.1) / kinds.length;
    },
  });
  const sync = () => routes.sync(town, traffic);
  function build(kind = variant, x = 1, z = 2.6) {
    const item = { type: 'depot', variant: stationFor(kind), id: town.serial++, x, z };
    town.items.push(item);
    sync();
    return traffic.cars.find(car => routes.fleet.home(car.id)?.item === item)?.id;
  }
  sync();
  function run(seconds) {
    for (let i = 0; i < seconds * 60; i++) {
      traffic.update(1 / 60);
      routes.step(1 / 60, traffic);
    }
  }
  const first = () => routes.stops.values().next().value;
  function until(predicate, seconds = 30) {
    for (let i = 0; i < seconds * 60 && !predicate(); i++) run(1 / 60);
    assert.ok(predicate());
  }
  return { town, home, base, traffic, routes, run, until, sync, build, first };
}

for (const variant of kinds) {
  const [name, station] = services[variant];
  test(name + ' only starts when ' + station + ' connects and answers a pending request', () => {
    const { town, traffic, routes, run, until, build, first } = setup(variant);
    run(3.1);
    const job = first();
    assert.equal(job.variant, variant);
    assert.ok(!job.served);
    assert.equal(job.driver, null);
    assert.equal(traffic.cars.length, 0);
    const id = build(variant, 5);
    assert.deepEqual(town.cars, []);
    assert.equal(traffic.cars.length, 1);
    assert.equal(traffic.cars[0].variant, firstServiceCar + variant);
    assert.ok(id < 0);
    assert.equal(first(), job);
    run(0.1);
    assert.equal(job.driver, id);
    const delivery = variant === 3 || variant === 4;
    if (delivery) {
      until(() => job.visit, 6);
      assert.equal(job.visit.car, traffic.cars[0]);
      assert.ok(traffic.cars[0].curbStop && !job.served);
    }
    until(() => job.served, delivery ? 12 : 5);
    assert.equal(routes.completed, 1);
    assert.ok(routes.returns.has(id));
    const at = traffic.cars[0].x;
    run(0.5);
    if (!delivery) assert.equal(traffic.cars[0].x, at);
    else assert.ok(!traffic.cars[0].curbStop);
    run(2);
    assert.ok(traffic.cars[0].x > at);
    assert.notEqual(routes.stops.get(job.id), job);
  });

  test(name + ' returns to its own ' + station + ' after the wish has been fulfilled', () => {
    const { base, run, until, routes, traffic } = setup(variant, { station: true });
    const [car] = traffic.cars;
    run(3.1);
    routes.neighbourhood.delay = Infinity;
    until(() => routes.completed === 1);
    assert.equal(routes.returns.get(car.id).depot.item, base);
    until(() => !routes.returns.size);
    if (variant === 3) assert.ok(car.parking);
    else assert.ok(routes.fleet.home(car.id).near(car));
    assert.equal(traffic.drivers[0].path.route, null);
  });
}

test('even a bare road gets varied wishes that expire silently without changing the layout', () => {
  const { town, routes, run, sync } = setup(0);
  town.items.length = 0;
  sync();
  const saved = structuredClone(town);
  const seen = new Set(), places = new Set();
  for (let i = 0; i < 180; i++) {
    run(1);
    assert.ok(routes.stops.size <= 2);
    for (const job of routes.stops.values()) {
      assert.ok(job.curb && !job.served && job.age < 34);
      seen.add(job.variant);
      places.add(job.id);
    }
  }
  assert.deepEqual(seen, new Set([0, 1, 2, 5, 9]));
  assert.ok(places.size > 1);
  assert.equal(routes.completed, 0);
  assert.deepEqual(town, saved);
});

test('wrong car and unreachable matching vehicle stay idle, only the closest reachable driver responds', () => {
  const { town, build, first, traffic, run, sync, routes } = setup(4, { island: true });
  run(3.1);
  const job = first();
  assert.ok(!job.curb);
  build(0, 6);
  build(4, 5, 14.6);
  run(0.1);
  assert.equal(job.driver, null);
  const farther = build(4, 1), closest = build(4, 4);
  run(0.1);
  assert.equal(job.driver, closest);
  assert.equal(traffic.drivers.filter(d => d.path.route).length, 1);
  town.items.pop();
  sync();
  assert.ok(!traffic.cars.some(c => c.id === closest));
  run(0.1);
  assert.equal(job.driver, farther);
  run(12);
  assert.ok(job.served);
  assert.equal(routes.completed, 1);
});

test('deleting a destination releases its driver, a paused clock never creates or ages a request', () => {
  const { town, routes, first, traffic, run, sync, build } = setup(0);
  for (const dt of [0, -1, NaN, Infinity]) routes.step(dt, traffic);
  assert.equal(routes.stops.size, 0);
  run(3.1);
  const job = first(), age = job.age;
  routes.step(0, traffic);
  assert.equal(job.age, age);
  build();
  run(0.1);
  assert.ok(traffic.drivers[0].path.route);
  town.items.shift();
  sync();
  assert.equal(routes.stops.size, 0);
  assert.equal(traffic.drivers[0].path.route, null);
  town.edges.length = 0;
  sync();
  run(50);
  assert.equal(routes.stops.size, 0);
  routes.clear();
  assert.equal(routes.elapsed, 0);
});

test('a station waits for its road and restarts at a moved entrance, without duplicates on edits', () => {
  const { town, build, traffic, routes } = setup(0);
  assert.equal(build(0, 4, 12), undefined);
  assert.deepEqual(traffic.cars, []);
  addPath(town, [point(0, 10), point(18, 10)]);
  const changed = new Traffic(town);
  routes.sync(town, changed);
  assert.equal(changed.cars.length, 1);
  const [engine] = changed.cars;
  assert.ok(engine.z > 9);
  const copy = structuredClone(town);
  routes.sync(copy, changed);
  assert.equal(changed.cars[0], engine);
  copy.items.at(-1).z = 2.6;
  routes.sync(copy, changed);
  assert.equal(changed.cars.length, 1);
  assert.ok(changed.cars[0].z < 1);
  assert.ok(!routes.fleet.home(engine.id));
  copy.items.pop();
  routes.sync(copy, changed);
  assert.equal(changed.cars.length, 0);
});

test('a busy fleet retries as soon as a car slot becomes available', () => {
  const { town, routes } = setup(0);
  // Fill an independent road, keeping the fire station exit free.
  addPath(town, [point(0, 10), point(150, 10)]);
  for (let i = 0; i < 32; i++) {
    town.cars.push({ id: town.serial++, variant: 0, x: 2 + i * 4, z: 10.42 });
  }
  const full = new Traffic(town, town.cars);
  town.items.push({ type: 'depot', variant: 0, id: town.serial++, x: 4, z: 2.6 });
  routes.sync(town, full);
  assert.equal(full.cars.length, 32);
  assert.ok(!full.cars.some(c => c.variant === 11));
  full.remove(town.cars[0].id);
  routes.step(1, full);
  assert.equal(full.cars.length, 32);
  assert.equal(full.cars.at(-1).variant, 11);
});

test('a construction site orders its own vehicles per stage and retires them once completed', () => {
  const { town, base, run, routes, traffic } = setup(buildJob);
  const levels = [], vehicles = [];
  routes.saveConstruction = () => {
    levels.push(base.level);
    vehicles.push(traffic.cars[0].variant);
  };
  run(110);
  assert.deepEqual(levels, [1, 2, 3]);
  assert.deepEqual(vehicles, [23, 23, 23]);
  assert.equal(routes.completed, 3);
  assert.deepEqual(traffic.cars, []);
  const copy = structuredClone(town), next = new Traffic(copy, copy.cars);
  const loaded = new Services({ saveConstruction: assert.fail });
  loaded.sync(copy, next);
  assert.equal(loaded.sites.get(base.id).level, 3);
  for (let frame = 0; frame < 600; frame++) {
    next.update(1 / 60);
    loaded.step(1 / 60, next);
  }
  assert.deepEqual(next.cars, []);
});

test('the first wish can use the existing fleet and later wishes still appear independently', () => {
  const { first, run, routes, build } = setup(0);
  build(9);
  run(3.1);
  assert.equal(first().variant, 9);
  run(10);
  assert.ok([...routes.stops.values()].some(j => j.variant !== 9));
});

test('a fresh call can divert a returning driver, removing the depot cannot cancel a completed call', () => {
  const { town, routes, build, run, sync, traffic } = setup(0);
  run(3.1);
  const id = build(0, 5);
  run(2.4);
  assert.equal(routes.completed, 1);
  assert.ok(routes.returns.has(id));
  const place = routes.neighbourhood.places.find(p => p.curb && p.x < 5);
  const next = routes.request(place, 0);
  run(0.1);
  assert.ok(!routes.returns.has(id));
  assert.equal(next.driver, id);
  town.items.pop();
  sync();
  assert.equal(next.driver, null);
  assert.equal(traffic.cars.length, 0);
  assert.equal(routes.completed, 1);
  assert.equal(routes.returns.size, 0);
  build();
  run(25);
  assert.ok(next.served);
  assert.equal(routes.completed, 2);
  assert.equal(routes.returns.size, 0);
});

test('solo play draws only the selected kinds, with no incidental work from a loaded town', () => {
  const town = blank();
  addPath(town, [point(0, 0), point(18, 0)]);
  town.items.push({ type: 'depot', id: town.serial++, variant: buildJob, x: 8, z: 2.8, level: 1, supply: point(16, 2.8) });
  const saved = structuredClone(town);
  const routes = new Services({ saveConstruction: assert.fail, random: () => 0 });
  for (const [pack, expected] of [
    ['city-services', [0, 1, 2, 5]],
    ['ice-cream', [9]],
    ['road-crew', []],
    ['construction', [buildJob]],
    ['winter', []],
    ['base', []],
  ]) {
    routes.setPackFilter(id => id === pack);
    routes.clear();
    routes.sync(town);
    const seen = new Set();
    for (let i = 0; i < 180; i++) {
      routes.step(1, { cars: [] });
      for (const job of routes.stops.values()) {
        assert.ok(expected.includes(job.variant), pack + ' started ' + job.variant);
        if (job.need || job.amount > 0) seen.add(job.variant);
      }
    }
    assert.deepEqual(seen, new Set(expected), pack);
    assert.equal(routes.sites.size, pack === 'construction' ? 1 : 0);
    assert.deepEqual(town, saved);
  }
  routes.setPackFilter();
  routes.sync(town);
  routes.step(4, { cars: [] });
  assert.ok(routes.streetEvents.length && routes.sites.size && routes.neighbourhood.places.length);
});

test('switching from an active fire call to ice cream frees the driver and the first van serves the new wish', () => {
  const { town, build, routes, run, sync, first, traffic } = setup(0);
  run(3.1);
  const fireEngine = build();
  run(0.1);
  assert.equal(first().driver, fireEngine);
  assert.ok(traffic.drivers[0].path.route);
  routes.setPackFilter(id => id === 'ice-cream');
  sync();
  assert.deepEqual(traffic.cars, []);
  assert.equal(routes.stops.size, 0);
  run(3.1);
  assert.equal(first().variant, 9);
  build(9, 5);
  run(4);
  assert.equal(routes.completed, 1);
  routes.setPackFilter(() => false);
  sync();
  assert.equal(routes.stops.size, 0);
  assert.equal(routes.returns.size, 0);
  assert.equal(routes.neighbourhood.places.length, 0);
  assert.equal(town.items.length, 3);
  assert.equal(traffic.cars.length, 0);
});

test('changing unrelated packs keeps a pending request, switching off its pack cancels the return trip', () => {
  const { build, routes, traffic, run, sync, first } = setup(9);
  routes.setPackFilter(id => id === 'ice-cream');
  sync();
  run(3.1);
  const waiting = first();
  routes.setPackFilter(id => id === 'ice-cream' || id === 'aviation');
  sync();
  assert.equal(first(), waiting);
  const van = build(9, 5);
  run(2.4);
  assert.ok(routes.returns.has(van));
  assert.ok(traffic.drivers[0].path.route);
  routes.setPackFilter(id => id === 'city-services');
  sync();
  assert.equal(routes.returns.size, 0);
  assert.equal(traffic.cars.length, 0);
  assert.equal(routes.depots.length, 0);
  assert.ok(!routes.stops.has(waiting.id));
});
