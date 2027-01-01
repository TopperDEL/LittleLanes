import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { alpineTown } from '../src/alpine-town.js';
import { alpineLife } from '../src/alpine.js';
import { heightAt, terrainConflict } from '../src/terrain.js';
import { blocked, distance, radius } from '../src/map.js';
import { cablePairs, cableConflict, CABLE_HEIGHT } from '../src/cable.js';
import { railConflict } from '../src/rail.js';
import { waterConflict } from '../src/water.js';
import { fenceBlocks } from '../src/fences.js';
import { Traffic } from '../src/traffic.js';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';
import { CityStore } from '../src/city-store.js';

test('the mountain village fits on a 35 by 28 board with the lake, pasture and forest clear of traffic', () => {
  const town = alpineTown();
  assert.deepEqual(town, alpineTown());
  assert.equal(town.water[0].kind, 'lake');
  assert.equal(town.fences.length, 4);
  assert.ok(town.items.filter(o => o.type === 'tree' && [1, 4].includes(o.variant)).length > 40);
  assert.ok(!terrainConflict(town) && !waterConflict(town) && !cableConflict(town) && !railConflict(town));
  function inside(p, margin) {
    assert.ok(Math.abs(p.x) + margin < 17.5 && Math.abs(p.z) + margin < 14);
  }
  for (const [i, item] of town.items.entries()) {
    assert.ok(!blocked(item, town.items.slice(0, i)) && !fenceBlocks(town, item));
    inside(item, radius(item));
  }
  for (const h of town.terrain) inside(h, h.r);
  for (const p of town.water[0].points) inside(p, 0.17);
  for (const p of town.rails[0].points) inside(p, 0.56);
});

test('one continuous lift climbs past the hut while the rescue returns to the valley', () => {
  const town = alpineTown(), world = new Group();
  const life = alpineLife(world, batch, parts);
  const alpine = v => town.items.find(o => o.type === 'alpine' && o.variant === v);
  const [line] = cablePairs(town.items).values();
  assert.ok(line.length >= 4 && distance(line[0], line.at(-1)) > 16);
  assert.equal(heightAt(town, line[0]), 0);
  assert.ok(heightAt(town, line.at(-1)) > 3 && heightAt(town, alpine(2)) > 2);
  life.sync(town);
  const lift = world.getObjectByName('gondola'), hiker = world.getObjectByName('hiker');
  assert.ok(hiker.position.y > 6);
  assert.equal(world.getObjectByName('cables').count, line.length - 1);
  let climbed = false, returned = false, rescued = false;
  for (let frame = 0; frame < 60 * 40; frame++) {
    life.step(1 / 60);
    const p = lift.position;
    assert.ok(p.y - heightAt(town, p) > 1);
    if (p.y > CABLE_HEIGHT + 3) climbed = true;
    if (climbed && p.y === CABLE_HEIGHT && distance(p, line[0]) < 1) returned = true;
    if (hiker.visible && hiker.position.y < 0.15 && distance(hiker.position, alpine(0)) < 1) rescued = true;
  }
  assert.ok(climbed && returned && rescued);
});

test('after a named save both trains serve their two stations and freight reaches its destination', () => {
  const town = alpineTown(), storage = {
    length: 0,
    setItem(key, value) { this.data = value; },
    getItem() { return this.data; },
  };
  const entry = new CityStore(storage).save('Bergdorf', town);
  const restored = new CityStore(storage).read(entry.id);
  assert.deepEqual(restored, town);
  const stations = restored.items.filter(o => o.type === 'rail');
  assert.deepEqual(stations.map(o => o.variant).sort(), [2, 2, 5, 5]);
  const traffic = new Traffic(restored), [passenger, freight] = traffic.rail.trains;
  assert.deepEqual([passenger.variant, freight.variant], [0, 1]);
  const served = new Set(), laps = new Set();
  let origin, unloaded = false, passengersArrived = false;
  for (let i = 0; i < 900; i++) {
    const before = [passenger.at, freight.at];
    traffic.update(0.1);
    for (const train of [passenger, freight]) {
      if (before[train.variant] > train.at) laps.add(train.variant);
      const station = train.visit?.station;
      if (!station) continue;
      assert.equal(station.variant, train.variant === 0 ? 2 : 5);
      assert.ok(distance(train.cars[1], station) < 3.5);
      served.add(station);
      if (train === passenger) {
        if (train.passengers > 0) passengersArrived = true;
      } else if (train.visit.loading) {
        origin = station;
      } else {
        assert.ok(train.loaded && origin && station !== origin);
        unloaded = true;
      }
    }
    for (const a of passenger.cars) for (const b of freight.cars) assert.ok(distance(a, b) > 1.25);
  }
  assert.equal(laps.size, 2);
  assert.deepEqual(served, new Set(stations));
  assert.ok(passengersArrived && unloaded && freight.deliveries >= 1);
  assert.deepEqual(restored, town);
});
