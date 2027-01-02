import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { winterTown } from '../src/winter-town.js';
import { blocked, radius, streetOverlaps } from '../src/map.js';
import { parts } from '../src/models.js';
import { batch } from '../src/land.js';
import { musicView, validNotes } from '../src/music.js';
import { validParking } from '../src/parking.js';
import { Traffic } from '../src/traffic.js';
import { Services } from '../src/services.js';
import { WINTER_TOUR_START } from '../src/seasons.js';

test('the winter tour has a free entrance, fourteen keys and distinct plots', () => {
  const town = winterTown();
  assert.deepEqual(town, winterTown());
  assert.equal(town.notes.length, 14);
  assert.ok(validNotes(town) && validParking(town));
  for (const [i, item] of town.items.entries()) {
    assert.ok(!blocked(item, town.items.slice(0, i)) && !streetOverlaps(town, item));
    assert.ok(Math.abs(item.x) + radius(item) < 17.5 && Math.abs(item.z) + radius(item) < 14);
  }
});

test('both parking decks fill, the plough unloads and all four instruments play', () => {
  const town = winterTown(), traffic = new Traffic(town, town.cars);
  const routes = new Services(), music = musicView(new Group(), batch, parts);
  const players = new Set(), keys = new Set();
  routes.nextBreakdown = Infinity; // Keep the timed plough run uninterrupted.
  routes.elapsed = WINTER_TOUR_START;
  assert.ok(!town.cars.some(c => c.variant === 18));
  routes.sync(town, traffic);
  const ploughs = traffic.cars.filter(c => c.variant === 18);
  assert.equal(ploughs.length, 1);
  const [plough] = ploughs;
  music.sync(town);
  let full = false, emptied = false, unloaded = false;
  for (let frame = 0; frame < 600; frame++) {
    traffic.update(0.1);
    const trip = routes.returns.get(plough.id);
    if (trip?.departed && trip.depot.near(plough)) unloaded = true;
    routes.step(0.1, traffic);
    const slots = traffic.parking[0].slots;
    if (slots.slice(0, 2).some(Boolean) && slots.slice(2).some(Boolean)) full = true;
    if (full && slots.every(id => id == null)) emptied = true;
    music.step(traffic.cars, traffic.time, (key, car) => {
      players.add(car);
      keys.add(key);
    });
  }
  assert.ok(full && emptied);
  assert.ok(unloaded && routes.completed > 0);
  assert.ok([26, 27, 28, 29].every(v => players.has(v)));
  assert.deepEqual(keys, new Set([0, 1, 2, 3, 4, 6]));
});
