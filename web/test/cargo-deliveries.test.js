import test from 'node:test';
import assert from 'node:assert/strict';
import { CargoDeliveries } from '../src/cargo-deliveries.js';
import { addFreighter, fleet } from '../src/freight.js';
import { blank, point as p } from '../src/map.js';
import { addRail, addTrain } from '../src/rail.js';
import { Traffic } from '../src/traffic.js';
import { addWater } from '../src/water.js';

function railway(reverse = false) {
  const town = blank(), points = [p(-12, 0), p(12, 0)];
  assert.equal(addRail(town, 4, reverse ? points.reverse() : points), '');
  assert.equal(addTrain(town, p(6, 0), 1), '');
  for (const x of [-6, 6]) town.items.push({ type: 'rail', variant: 5, x, z: 2 });
  return town;
}

function construction(town) {
  const site = { type: 'depot', variant: 12, id: town.serial++, x: 7, z: 4, supply: p(-6, 7) };
  town.items.push(site);
  return site;
}

function harbor(...cranes) {
  const town = blank();
  assert.equal(addWater(town, 'river', [p(-10, 0), p(10, 0)]), '');
  assert.equal(addFreighter(town, p(-6, 0), p(6, 0)), '');
  for (const x of cranes) town.items.push({ type: 'harbor', variant: 2, x, z: 3 });
  return town;
}

function observe(town) {
  const traffic = new Traffic(town);
  let cargo;
  function sync(layout) {
    traffic.syncRails(layout);
    cargo = new CargoDeliveries(layout);
    assert.deepEqual(cargo.step(traffic), []);
  }
  sync(town);
  function run(seconds, check = () => {}) {
    const all = [];
    for (let i = 0; i < seconds * 20; i++) {
      traffic.update(0.05);
      const events = cargo.step(traffic);
      assert.deepEqual(cargo.step(traffic), []);
      all.push(...events);
      check(events);
    }
    return all;
  }
  return { traffic, sync, run };
}

const rail = { from: p(-6, 2), to: p(6, 2), mode: 'rail' };

test('a train placed at the building site loads at the supply depot in either track direction', () => {
  for (const reverse of [false, true]) {
    const town = railway(reverse);
    construction(town);
    const { traffic, run } = observe(town), [train] = traffic.rail.trains;
    assert.equal(train.visit, undefined);
    const deliveries = run(65, events => {
      if (train.visit) assert.equal(train.visit.station.x, train.visit.loading ? -6 : 6);
      if (events.length) assert.ok(!train.loaded && !train.visit);
    });
    assert.ok(deliveries.length >= 2);
    assert.equal(deliveries.length, train.deliveries);
    for (const event of deliveries) assert.deepEqual(event, rail);
  }
});

test('editing before and after unloading neither invents nor replays a rail delivery', () => {
  const town = railway(), { traffic, sync, run } = observe(town);
  const [train] = traffic.rail.trains;
  assert.ok(train.visit.loading);
  construction(town);
  sync(town);
  assert.equal(train.visit, null);
  let during = false, after = false;
  const deliveries = run(36, events => {
    if (!during && train.loaded && train.visit?.progress > 0.6) {
      sync(structuredClone(town));
      during = true;
    }
    if (events.length) {
      assert.ok(during);
      sync(structuredClone(town));
      after = true;
    }
  });
  assert.ok(after);
  assert.deepEqual(deliveries, [rail]);
  assert.deepEqual(observe(structuredClone(town)).run(4), []);
});

test('only an open project within loading range directs the train, even if a truck must finish the trip', () => {
  for (const state of ['active', 'finished', 'distant']) {
    const town = railway(), site = construction(town);
    site.x = 18;
    if (state === 'finished') site.level = 3;
    if (state === 'distant') site.supply.z += 0.1;
    const [delivery] = observe(town).run(35);
    assert.deepEqual(delivery, state === 'active' ? rail : { from: rail.to, to: rail.from, mode: 'rail' });
  }
});

test('erasing a station while unloading cancels the receipt and a single station cannot deliver', () => {
  const town = railway(), { traffic, sync, run } = observe(town);
  const [train] = traffic.rail.trains;
  const deliveries = run(40, () => {
    if (train.loaded && train.visit?.progress > 0.5) {
      town.items.splice(town.items.indexOf(train.visit.station), 1);
      sync(town);
    }
  });
  assert.equal(town.items.length, 1);
  assert.equal(train.loaded, true);
  assert.equal(train.deliveries, 0);
  assert.deepEqual(deliveries, []);
});

test('only the laden voyage delivers, including a crane at only the far end of the route', () => {
  for (const cranes of [[], [-6], [6], [6, -6]]) {
    const town = harbor(...cranes), ships = fleet(town);
    const { traffic, run } = observe(town);
    assert.ok(!ships(0)[0].loaded);
    const from = cranes.includes(-6) ? -6 : 6;
    const deliveries = run(32, events => {
      if (!events.length) return;
      const [ship] = ships(traffic.time);
      assert.equal(ship.x, -from);
      assert.equal(ship.loaded, false);
      assert.ok(ship.loading >= 0.5 && ship.loading < 1);
    });
    assert.deepEqual(deliveries, cranes.length ? [{
      mode: 'ship', from: p(from, 3), to: p(-from, cranes.length === 2 ? 3 : 0),
    }] : []);
  }
});

test('an edit within a crane cycle counts the actual unloading once', () => {
  const town = harbor(-6, 6), ships = fleet(town);
  const { traffic, run, sync } = observe(town);
  let during = false;
  const deliveries = run(20, events => {
    const [ship] = ships(traffic.time);
    if (!during && ship.crane === town.items[1] && ship.loading > 0.25) {
      assert.ok(ship.loaded);
      sync(structuredClone(town));
      during = true;
    }
    if (events.length) sync(structuredClone(town));
  });
  assert.ok(during);
  assert.deepEqual(deliveries, [{ mode: 'ship', from: p(-6, 3), to: p(6, 3) }]);
});
