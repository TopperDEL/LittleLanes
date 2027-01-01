import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, addPath, addStructure, nearest, onRoad, blocked } from '../src/map.js';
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
    assert.equal(car.x === at, variant === 8);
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
    if (variant === 8) assert.equal(job(variant).amount, 0);
    else assert.ok(job(variant).amount > 0);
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

test('switching off street maintenance clears crews and jobs without resetting the winter clock', () => {
  const { job, run, routes, sync, addDepot, traffic } = street();
  run(52);
  assert.ok(job(7).amount && job(8).amount);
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

test('switching to permanent summer cancels seasonal dispatch and tracks but keeps breakdowns on time', () => {
  const { routes, traffic, job, sync, run, addDepot } = street(14, { spontaneous: false });
  addDepot();
  const { id } = traffic.cars.find(c => c.variant === 17);
  run(4);
  assert.ok(routes.tracks.samples.length && routes.returns.has(id));
  routes.setPackFilter(pack => pack !== 'winter');
  sync();
  assert.equal(routes.tracks.samples.length, 0);
  assert.equal(routes.returns.size, 0);
  assert.deepEqual(routes.streetEvents.map(j => j.variant), [8]);
  assert.deepEqual(traffic.cars.map(c => c.variant), [19]);
  run(21);
  assert.equal(job(8).amount, 1);
  run(75);
  assert.equal(job(8).amount, 0);
  assert.equal(routes.tracks.samples.length, 0);
  assert.equal(routes.completed, 1);
  routes.setPackFilter();
  sync();
  run(1);
  assert.ok(job(6).amount > 0 && !job(7).amount);
  assert.ok(routes.tracks.samples.length);
});
