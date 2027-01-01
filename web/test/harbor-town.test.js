import test from 'node:test';
import assert from 'node:assert/strict';
import { harborTown } from '../src/harbor-town.js';
import { blocked, distance, radius, streetOverlaps } from '../src/map.js';
import { Traffic } from '../src/traffic.js';
import { Wildlife, isAnimal } from '../src/wildlife.js';
import { fenceBlocks } from '../src/fences.js';
import { ferryConflict } from '../src/ferry.js';
import { waterConflict } from '../src/water.js';
import { railConflict } from '../src/rail.js';
import { validFreight } from '../src/freight.js';

test('the harbor tour keeps every exhibit inside its own plot on a fresh board', () => {
  const town = harborTown();
  assert.deepEqual(town, harborTown());
  assert.equal(town.water.length, 2);
  assert.equal(town.ferries.length, 1);
  assert.equal(town.freighters.length, 1);
  assert.equal(town.fences.length, 4);
  assert.ok(!ferryConflict(town) && !waterConflict(town) && !railConflict(town) && validFreight(town));
  assert.equal(town.items.filter(o => o.type === 'balloon').length, 5);
  for (const [i, item] of town.items.entries()) {
    assert.ok(!blocked(item, town.items.slice(0, i)) && !streetOverlaps(town, item) && !fenceBlocks(town, item));
    assert.ok(Math.abs(item.x) + radius(item) < 17.5 && Math.abs(item.z) + radius(item) < 14);
  }
});

test('both cars board the ferry, trains take each branch and three dinosaurs roam in their pen', () => {
  const town = harborTown(), traffic = new Traffic(town, town.cars);
  const animals = new Wildlife(), paths = new Set(), passengers = new Set(), walked = new Set();
  animals.sync(town);
  const dinos = town.items.filter(isAnimal);
  assert.equal(dinos.length, 3);
  for (let frame = 0; frame < 900; frame++) {
    traffic.update(0.1);
    animals.step(0.1);
    if (traffic.rail.closed.size) paths.add(traffic.rail.trains[0].path);
    const { carId } = traffic.ferries[0];
    if (carId) passengers.add(carId);
    for (const dino of dinos) {
      const pose = animals.poses.get(dino.id);
      if (distance(pose, dino) > 0.4) walked.add(dino.id);
      assert.ok(pose.x > -5.1 && pose.x < 6.28 && pose.z > 6.32 && pose.z < 12.8);
    }
  }
  assert.equal(walked.size, 3);
  assert.deepEqual(passengers, new Set(town.cars.map(c => c.id)));
  assert.deepEqual(paths, new Set([0, 1]));
  assert.ok(traffic.rail.trains[0].deliveries > 0);
});
