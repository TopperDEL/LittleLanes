import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point as p, addPath, distance } from '../src/map.js';
import { addRail, addTrain } from '../src/rail.js';
import { addFreighter } from '../src/freight.js';
import { addWater } from '../src/water.js';
import { resized } from '../src/scale.js';
import { supplyLocation } from '../src/logistics.js';
import { Services, buildJob } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

function project(x = 6) {
  const town = blank();
  const site = { type: 'depot', id: town.serial++, variant: buildJob, x, z: 5, supply: p(-6, 5) };
  town.items.push(site);
  const levels = [];
  const routes = new Services({ roadCrew: false, spontaneous: false, saveConstruction: () => levels.push(site.level) });
  let traffic;
  function sync() {
    traffic = new Traffic(town);
    routes.sync(town, traffic);
    return traffic;
  }
  function run(seconds, check = () => {}) {
    for (let frame = 0; frame < 20 * seconds; frame++) {
      traffic.update(0.05);
      routes.step(0.05, traffic);
      check(traffic);
    }
  }
  return { town, site, routes, levels, sync, run };
}

test('material placement samples clear ground once and remains fixed when scaling the town', () => {
  const { town, site } = project();
  town.size = 35;
  town.items.length = 0;
  const first = supplyLocation(town, site, () => 0);
  assert.ok(distance(first, site) >= 12);
  assert.notDeepEqual(first, supplyLocation(town, site, () => 0.3));
  town.items.push({ type: 'house', variant: 0, ...first });
  site.supply = supplyLocation(town, site, () => 0);
  assert.ok(distance(site.supply, first) > 2.5);
  town.items.push(site);
  const changed = resized(town, 1).items.at(-1);
  assert.equal(changed.supply.x, site.supply.x * (35 / 40));
  assert.equal(changed.supply.z, site.supply.z * (35 / 40));
});

test('the tower waits for a connected route, then real trucks travel from the pile to the site', () => {
  const { town, routes, site, levels, sync, run } = project();
  for (const x of [-6, 6]) addPath(town, [p(x - 3, 2), p(x + 3, 2)]);
  assert.deepEqual(sync().cars, []);
  run(90);
  assert.deepEqual(levels, []);
  assert.ok(routes.stops.has('build:' + site.id));
  addPath(town, [p(-3, 2), p(3, 2)]);
  const traffic = sync();
  assert.ok(traffic.cars[0].x < -5);
  const seen = new Set();
  run(140, t => {
    for (const truck of t.cars) if (Math.abs(truck.x) < 1) seen.add(truck.id);
  });
  assert.equal(seen.size, 3);
  assert.deepEqual(levels, [1, 2, 3]);
  assert.deepEqual(traffic.cars, []);
  assert.equal(routes.stops.size, 0);
});

test('a pair of freight stations and a train can finish a tower without a street', () => {
  const { town, levels, sync, run } = project();
  assert.equal(addRail(town, 4, [p(-12, 0), p(12, 0)]), '');
  for (const x of [-6, 6]) town.items.push({ type: 'rail', variant: 5, x, z: 2 });
  sync();
  run(30);
  assert.deepEqual(levels, []);
  assert.equal(addTrain(town, p(6, 0), 1), '');
  const traffic = sync();
  run(150);
  assert.ok(traffic.rail.trains[0].deliveries >= 3);
  assert.deepEqual(traffic.cars, []);
  assert.deepEqual(levels, [1, 2, 3]);
});

for (const transfer of [false, true]) {
  test(transfer ? 'each ship unloads one truck for the final road leg' : 'real cargo ships deliver from the pile to the tower', () => {
    const { town, levels, run, sync, routes } = project(transfer ? 20 : 6);
    assert.equal(addWater(town, 'river', [p(-10, 0), p(10, 0)]), '');
    assert.equal(addFreighter(town, p(-6, 0), p(6, 0)), '');
    if (transfer) addPath(town, [p(4, 6), p(24, 6)]);
    sync();
    run(60);
    assert.deepEqual(levels, []);
    for (const x of [-6, 6]) town.items.push({ type: 'harbor', variant: 2, x, z: 3 });
    sync();
    const trucks = new Set();
    run(160, traffic => {
      for (const car of traffic.cars) {
        if (car.x <= 12 || trucks.has(car.id)) continue;
        trucks.add(car.id);
        town.items.push({ type: 'tree', variant: 0, x: 30 + 2 * trucks.size, z: 8 });
        routes.sync(town, traffic);
        assert.equal(traffic.cars[0], car);
      }
    });
    assert.equal(trucks.size, transfer ? 3 : 0);
    assert.deepEqual(levels, [1, 2, 3]);
  });
}
