import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, addPath } from '../src/map.js';
import { buildJob, stationFor, firstServiceCar, services, Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';
import { batch } from '../src/land.js';
import { makeModel } from '../src/models.js';

function setup(variant, car = variant) {
  const town = blank(), messages = [];
  addPath(town, [point(0, 0), point(18, 0)]);
  const target = { type: 'stop', variant, id: town.serial++, x: 5, z: 2 };
  const base = { type: 'depot', id: town.serial++, variant: stationFor(variant), x: 11, z: 2.6 };
  town.items.push(target, base);
  town.cars.push({ id: town.serial++, variant: firstServiceCar + car, x: 1, z: 0.42 });
  const traffic = new Traffic(town, town.cars);
  const routes = new Services(msg => messages.push(msg));
  const sync = () => routes.sync(town, traffic.cars);
  sync();
  function run(seconds) {
    for (let i = 0; i < seconds * 60; i++) {
      traffic.update(1 / 60);
      routes.step(1 / 60, traffic);
    }
  }
  return { town, target, base, traffic, routes, messages, run, sync };
}

for (const [i, [vehicle, station]] of services.entries()) {
  if (i >= 6 && i <= 8) continue; // Automatic tasks are covered in street-events.test.js.
  test(vehicle + ' picks up, stops, reaches ' + station + ' and renews the job', () => {
    const { target, traffic, routes, messages, run, sync } = setup(i);
    const model = makeModel('stop', i);
    const load = model.getObjectByName('load');
    assert.ok(batch(load).geometry.attributes.position.count > 0);
    run(2.4);
    assert.equal(routes.stops.get(target.id).car, traffic.cars[0].id);
    const at = traffic.cars[0].x;
    run(0.3);
    assert.equal(traffic.cars[0].x, at);
    sync();
    run(6);
    assert.equal(routes.completed, 1);
    assert.equal(messages.length, 2);
    assert.ok(messages[1].includes(i === buildJob ? 'Erdgeschoss' : station));
    run(5);
    assert.ok(routes.stops.get(target.id).cooldown <= 0);
    run(20);
    assert.ok(routes.completed > 1);
  });
}

test('wrong vehicle, inaccessible stop or wrong depot cannot finish a trip', () => {
  const wrong = setup(1, 0);
  wrong.run(12);
  assert.deepEqual(wrong.messages, []);
  const { target, base, sync, run, messages, routes, traffic } = setup(3);
  target.z = 9;
  sync();
  run(8);
  assert.deepEqual(messages, []);
  target.z = 2;
  base.variant = 1;
  sync();
  run(30);
  assert.ok(messages.some(msg => msg.includes('Baue noch')));
  assert.equal(routes.completed, 0);
  traffic.remove(traffic.cars[0].id);
  sync();
  assert.equal(routes.stops.get(target.id).car, null);
  routes.clear();
  assert.equal(routes.stops.size, 0);
});

test('an opposite depot requires leaving and returning to the pickup point', () => {
  const { base, sync, run, routes } = setup(0);
  base.x = 5;
  base.z = -2.6;
  sync();
  run(5);
  assert.equal(routes.completed, 0);
  run(20);
  assert.equal(routes.completed, 1);
});

test('one truck can pick up two bags and finish one round at the depot', () => {
  const { town, target, sync, run, routes } = setup(3);
  town.items.push({ ...target, id: town.serial++, x: 8 });
  sync();
  run(10);
  assert.equal(routes.completed, 1);
  for (const job of routes.stops.values()) assert.equal(job.car, null);
});

test('a different ice cream flavour cannot serve the waiting customers', () => {
  const wrong = setup(9, 10);
  wrong.run(12);
  assert.deepEqual(wrong.messages, []);
  assert.equal(stationFor(10), 9);
  assert.equal(stationFor(11), 9);
  assert.equal(stationFor(8), 6);
});

test('all three construction vehicles finish exactly three levels, including after reload', () => {
  for (const vehicle of [12, 13, 14]) {
    const { town, base, run, routes, messages } = setup(buildJob, vehicle);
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
