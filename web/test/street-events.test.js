import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, addPath, addStructure, nearest, onRoad, blocked } from '../src/map.js';
import { firstServiceCar, services, Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

function street(length = 14, options) {
  const town = blank(), messages = [];
  addPath(town, [point(0, 0), point(length, 0)]);
  const traffic = new Traffic(town);
  const routes = new Services(msg => messages.push(msg), undefined, options);
  const sync = () => routes.sync(town, traffic.cars);
  const job = variant => routes.streetEvents.find(j => j.variant === variant);
  function run(seconds) {
    for (let frame = 0; frame < seconds * 60; frame++) {
      traffic.update(1 / 60);
      routes.step(1 / 60, traffic);
    }
  }
  sync();
  return { town, messages, traffic, routes, job, sync, run };
}

test('autumn leaves and winter snow clear for spring and summer without modifying the saved layout', () => {
  const { town, routes, job, sync, run } = street();
  const saved = structuredClone(town);
  run(2);
  const first = job(6).amount;
  assert.ok(first > 0 && first < 1);
  assert.equal(nearest(town, job(6)).d, 0);
  assert.equal(job(7).amount, 0);
  assert.equal(job(8).amount, 0);
  sync();
  assert.equal(job(6).amount, first);
  run(10);
  assert.equal(job(6).amount, 1);
  run(40);
  assert.equal(job(6).amount, 0);
  assert.ok(job(7).amount > 0);
  assert.equal(nearest(town, job(7)).d, 0);
  assert.equal(job(8).amount, 1);
  assert.ok(!onRoad(nearest(town, job(8))));
  run(41); // spring
  assert.equal(job(6).amount, 0);
  assert.equal(job(7).amount, 0);
  assert.equal(job(8).amount, 0);
  run(45); // summer
  assert.equal(job(6).amount, 0);
  assert.equal(job(7).amount, 0);
  assert.equal(job(8).amount, 1); // breakdowns are independent of the season
  run(45); // next autumn
  assert.ok(job(6).amount > 0);
  assert.equal(job(7).amount, 0);
  assert.deepEqual(town, saved);
  assert.equal(routes.completed, 0);
});

for (const [variant, wait] of [[6, 8], [7, 52], [8, 28]]) {
  test(services[variant][0] + ' clears its automatic job then returns to the depot', () => {
    const { town, routes, traffic, job, messages, sync, run } = street();
    run(wait);
    assert.ok(job(variant).amount > 0);
    town.items.push({ type: 'depot', variant: 6, x: 11, z: 2.6 });
    const id = town.serial++;
    assert.ok(traffic.add({ id, variant: firstServiceCar + variant, x: 1, z: 0.42 }));
    sync();
    for (let i = 0; i < 300 && job(variant).car == null; i++) run(1 / 60);
    assert.equal(job(variant).car, id);
    assert.equal(job(variant).amount, 0);
    assert.equal(routes.completed, 0);
    assert.ok(messages[0].includes(services[variant][3]));
    const at = traffic.cars[0].x;
    run(0.25);
    assert.equal(traffic.cars[0].x === at, variant === 8);
    sync();
    assert.equal(job(variant).car, id);
    assert.equal(job(variant).amount, 0);
    run(5);
    assert.equal(routes.completed, 1);
    assert.equal(job(variant).amount, 0);
    assert.equal(job(variant).car, null);
    assert.match(messages.at(-1), /Betriebshof erreicht/);
    traffic.remove(id);
    sync();
    run(5);
    if (variant === 8) assert.equal(job(variant).amount, 0);
    else assert.ok(job(variant).amount > 0);
  });
}

test('a snowplough cannot sweep leaves and several swept piles count as a single trip', () => {
  const { town, routes, traffic, messages, sync, run } = street(22);
  town.items.push({ type: 'depot', variant: 6, x: 20, z: 2.6 });
  const id = town.serial++;
  assert.ok(traffic.add({ id, variant: firstServiceCar + 7, x: 1, z: 0.42 }));
  sync();
  run(11);
  const leaves = () => routes.streetEvents.filter(j => j.variant === 6);
  assert.equal(leaves().length, 2);
  assert.ok(leaves().every(j => j.amount > 0));
  assert.deepEqual(messages, []);
  traffic.remove(id);
  assert.ok(traffic.add({ id: town.serial++, variant: firstServiceCar + 6, x: 1, z: 0.42 }));
  sync();
  run(13);
  assert.equal(routes.completed, 1);
  assert.equal(messages.length, 2);
  assert.ok(leaves().every(j => j.amount === 0 && j.car == null));
});

test('street edits remove stale events, occupied shoulders stay clear and the pack can be disabled', () => {
  const { town, routes, job, sync } = street();
  town.items.push({ type: 'tree', x: job(8).x, z: job(8).z });
  sync();
  assert.ok(!blocked({ ...job(8), type: 'stop' }, town.items));
  town.items.push({ type: 'tree', x: job(8).x, z: job(8).z });
  sync();
  assert.equal(job(8), undefined);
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

test('switching off street maintenance clears snow and breakdowns without resetting the winter clock', () => {
  const { job, run, routes, sync } = street();
  run(52);
  assert.ok(job(7).amount && job(8).amount);
  const elapsed = routes.elapsed;
  routes.setPackFilter(id => id === 'winter');
  sync();
  assert.equal(routes.stops.size, 0);
  assert.equal(routes.streetEvents.length, 0);
  assert.equal(routes.elapsed, elapsed);
  run(1);
  routes.setPackFilter(id => id === 'road-crew' || id === 'winter');
  sync();
  run(1);
  assert.ok(job(7).amount);
  assert.equal(job(6).amount, 0);
  assert.ok([...routes.stops.values()].every(j => !j.need));
});

test('switching to permanent summer cancels seasonal dispatch and tracks but keeps breakdowns on time', () => {
  const { town, routes, traffic, job, sync, run, messages } = street(14, { spontaneous: false });
  town.items.push({ type: 'depot', variant: 6, x: 11, z: 2.6 });
  const id = town.serial++;
  assert.ok(traffic.add({ id, variant: 17, x: 1, z: 0.42 }));
  sync();
  run(4);
  assert.ok(routes.tracks.samples.length && routes.returns.has(id));
  routes.setPackFilter(pack => pack !== 'winter');
  sync();
  assert.equal(routes.tracks.samples.length, 0);
  assert.equal(routes.returns.size, 0);
  assert.deepEqual(routes.streetEvents.map(j => j.variant), [8]);
  const count = messages.length;
  run(21);
  assert.equal(job(8).amount, 1);
  run(75);
  assert.equal(job(8).amount, 0);
  assert.equal(routes.tracks.samples.length, 0);
  assert.equal(messages.length, count);
  routes.setPackFilter();
  sync();
  run(1);
  assert.ok(job(6).amount > 0 && !job(7).amount);
  assert.ok(routes.tracks.samples.length);
});
