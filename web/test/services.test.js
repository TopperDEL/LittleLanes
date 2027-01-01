import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, addPath } from '../src/map.js';
import { buildJob, stationFor, firstServiceCar, services, Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

const kinds = [0, 1, 2, 3, 4, 5, 9];
function setup(variant, { vehicle, station = false, island = false } = {}) {
  const town = blank(), messages = [];
  addPath(town, [point(0, 0), point(18, 0)]);
  if (island) addPath(town, [point(0, 12), point(18, 12)]);
  const home = { type: 'house', variant: 0, x: 8, z: 2.8 };
  const base = { type: 'depot', id: town.serial++, variant: stationFor(variant), x: 13, z: 2.6 };
  town.items.push(home);
  if (station || variant === buildJob) town.items.push(base);
  const traffic = new Traffic(town);
  let firstDraw = true;
  const routes = new Services(msg => messages.push(msg), undefined, {
    roadCrew: false, spontaneous: variant !== buildJob,
    random() {
      if (!firstDraw) return 0.2;
      firstDraw = false;
      return (kinds.indexOf(variant) + 0.1) / kinds.length;
    },
  });
  const sync = () => routes.sync(town, traffic.cars);
  function drive(car, x = 1, z = 0.42) {
    const id = town.serial++;
    town.cars.push({ id, variant: car, x, z });
    assert.ok(traffic.add(town.cars.at(-1)));
    sync();
    return id;
  }
  sync();
  if (vehicle != null) drive(vehicle);
  function run(seconds) {
    for (let i = 0; i < seconds * 60; i++) {
      traffic.update(1 / 60);
      routes.step(1 / 60, traffic);
    }
  }
  const first = () => routes.stops.values().next().value;
  return { town, home, base, traffic, routes, messages, run, sync, drive, first };
}

for (const variant of kinds) {
  const [name, station, , response] = services[variant];
  test(name + ' answers a new request without a station, then continues driving', () => {
    const { traffic, routes, messages, run, drive, first } = setup(variant);
    run(3.1);
    const job = first();
    assert.equal(job.variant, variant);
    assert.ok(!job.served);
    const id = drive(firstServiceCar + variant, 5);
    assert.equal(first(), job);
    run(0.1);
    assert.equal(job.driver, id);
    for (let i = 0; i < 300 && !job.served; i++) run(1 / 60);
    assert.ok(job.served);
    assert.equal(routes.completed, 1);
    assert.equal(routes.returns.size, 0);
    assert.deepEqual(messages, [response]);
    const at = traffic.cars[0].x;
    run(0.5);
    assert.equal(traffic.cars[0].x, at);
    run(2);
    assert.ok(traffic.cars[0].x > at);
    assert.ok(!routes.stops.has(job.id));
  });

  test(name + ' returns to ' + station + ' after the wish has already been fulfilled', () => {
    const { run, drive, routes, traffic, messages } = setup(variant, { station: true });
    run(3.1);
    const id = drive(firstServiceCar + variant, 5);
    run(2.4);
    assert.equal(routes.completed, 1);
    assert.equal(routes.returns.get(id).depot.variant, variant);
    run(6);
    assert.equal(routes.returns.size, 0);
    assert.equal(traffic.drivers[0].path.route, null);
    assert.deepEqual(messages, [response]);
  });
}

test('even a bare road gets varied wishes that expire silently without changing the layout', () => {
  const { town, routes, run, sync, messages } = setup(0);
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
  assert.deepEqual(seen, new Set(kinds));
  assert.ok(places.size > 1);
  assert.deepEqual(messages, []);
  assert.equal(routes.completed, 0);
  assert.deepEqual(town, saved);
});

test('wrong car and unreachable matching vehicle stay idle, only the closest reachable driver responds', () => {
  const { drive, first, traffic, run, sync, routes } = setup(4, { island: true });
  run(3.1);
  const job = first();
  assert.ok(!job.curb);
  drive(11, 6);
  drive(15, 5, 12.42);
  run(0.1);
  assert.equal(job.driver, null);
  const farther = drive(15, 1), closest = drive(15, 4);
  run(0.1);
  assert.equal(job.driver, closest);
  assert.equal(traffic.drivers.filter(d => d.path.route).length, 1);
  traffic.remove(closest);
  sync();
  run(0.1);
  assert.equal(job.driver, farther);
  run(5);
  assert.ok(job.served);
  assert.equal(routes.completed, 1);
});

test('deleting a destination releases its driver, a paused clock never creates or ages a request', () => {
  const { town, routes, first, traffic, run, sync, drive } = setup(0);
  for (const dt of [0, -1, NaN, Infinity]) routes.step(dt, traffic);
  assert.equal(routes.stops.size, 0);
  run(3.1);
  const job = first(), age = job.age;
  routes.step(0, traffic);
  assert.equal(job.age, age);
  drive(11);
  run(0.1);
  assert.ok(traffic.drivers[0].path.route);
  town.items.length = 0;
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

test('bus and police from the garage and all saved ice cream vans answer the same calls', () => {
  for (const [variant, car] of [[5, 2], [1, 3], [9, 20], [9, 21], [9, 22]]) {
    const { drive, run, routes } = setup(variant);
    run(3.1);
    drive(car, 4);
    run(4);
    assert.equal(routes.completed, 1);
  }
  assert.equal(stationFor(10), 9);
  assert.equal(stationFor(11), 9);
  assert.equal(stationFor(8), 6);
});

test('all three construction vehicles finish exactly three levels, including after reload', () => {
  for (const vehicle of [12, 13, 14]) {
    const { town, base, run, routes, messages } = setup(buildJob, { vehicle: firstServiceCar + vehicle });
    const levels = [];
    routes.saveConstruction = () => levels.push(base.level);
    run(110);
    assert.deepEqual(levels, [1, 2, 3]);
    assert.equal(routes.completed, 3);
    assert.equal(messages.at(-1), 'Das Haus ist fertig!');
    const copy = JSON.parse(JSON.stringify(town));
    const next = new Traffic(copy, copy.cars);
    const loaded = new Services(() => assert.fail('Unexpected pickup for a finished building'));
    loaded.sync(copy, next.cars);
    assert.equal(loaded.sites.get(base.id).level, 3);
    for (let frame = 0; frame < 600; frame++) {
      next.update(1 / 60);
      loaded.step(1 / 60, next);
    }
  }
});

test('the first wish can use the existing fleet and later wishes still appear independently', () => {
  const { first, run, routes } = setup(0, { vehicle: 20 });
  run(3.1);
  assert.equal(first().variant, 9);
  run(10);
  assert.ok([...routes.stops.values()].some(j => j.variant !== 9));
});

test('a fresh call can divert a returning driver, removing the depot cannot cancel a completed call', () => {
  const { town, routes, drive, run, sync } = setup(0, { station: true });
  run(3.1);
  const id = drive(11, 5);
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
  run(25);
  assert.ok(next.served);
  assert.equal(routes.completed, 2);
  assert.equal(routes.returns.size, 0);
});

test('solo play draws only the selected kinds, with no incidental work from a loaded town', () => {
  const town = blank();
  addPath(town, [point(0, 0), point(18, 0)]);
  town.items.push({ type: 'depot', id: town.serial++, variant: buildJob, x: 8, z: 2.8, level: 1 });
  const saved = structuredClone(town);
  const routes = new Services(assert.fail, assert.fail, { random: () => 0 });
  for (const [pack, expected] of [
    ['city-services', [0, 1, 2, 3, 4, 5]],
    ['ice-cream', [9]],
    ['road-crew', [6, 7, 8]],
    ['construction', [buildJob]],
    ['winter', []],
    ['base', []],
  ]) {
    routes.setPackFilter(id => id === pack);
    routes.clear();
    routes.sync(town, []);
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
  routes.sync(town, []);
  routes.step(4, { cars: [] });
  assert.ok(routes.streetEvents.length && routes.sites.size && routes.neighbourhood.places.length);
});

test('switching from an active fire call to ice cream frees the driver and the first van serves the new wish', () => {
  const { town, drive, routes, run, sync, first, traffic, messages } = setup(0);
  run(3.1);
  const fireEngine = drive(11);
  run(0.1);
  assert.equal(first().driver, fireEngine);
  assert.ok(traffic.drivers[0].path.route);
  routes.setPackFilter(id => id === 'ice-cream');
  sync();
  assert.equal(traffic.drivers[0].path.route, null);
  assert.equal(routes.stops.size, 0);
  run(3.1);
  assert.equal(first().variant, 9);
  drive(20, 5);
  run(4);
  assert.deepEqual(messages, ['Eis verteilt!']);
  routes.setPackFilter(() => false);
  sync();
  assert.equal(routes.stops.size, 0);
  assert.equal(routes.returns.size, 0);
  assert.equal(routes.neighbourhood.places.length, 0);
  assert.equal(town.items.length, 1);
});

test('changing unrelated packs keeps a pending request, switching off its pack cancels the return trip', () => {
  const { drive, routes, traffic, run, sync, first } = setup(9, { station: true });
  routes.setPackFilter(id => id === 'ice-cream');
  sync();
  run(3.1);
  const waiting = first();
  routes.setPackFilter(id => id === 'ice-cream' || id === 'aviation');
  sync();
  assert.equal(first(), waiting);
  const van = drive(20, 5);
  run(2.4);
  assert.ok(routes.returns.has(van));
  assert.ok(traffic.drivers[0].path.route);
  routes.setPackFilter(id => id === 'city-services');
  sync();
  assert.equal(routes.returns.size, 0);
  assert.equal(traffic.drivers[0].path.route, null);
  assert.equal(routes.depots.length, 0);
  assert.ok(!routes.stops.has(waiting.id));
});
