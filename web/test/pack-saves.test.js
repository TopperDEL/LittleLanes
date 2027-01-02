import test from 'node:test';
import assert from 'node:assert/strict';
import { CityStore } from '../src/city-store.js';
import { blank, point, addPath } from '../src/map.js';
import { planNote, hitNote } from '../src/music.js';
import { addParking, parkingAt } from '../src/parking.js';
import { resized, metres } from '../src/scale.js';
import { Traffic } from '../src/traffic.js';
import { winterTown } from '../src/winter-town.js';

class Storage extends Map {
  get length() { return this.size; }
  key(i) { return [...this.keys()][i]; }
  getItem(key) { return this.get(key) ?? null; }
  setItem(key, value) { this.set(key, value); }
}

// Reproduce the editor's separate storage of road keys, decorative pieces
// (no IDs), interactive lots (shared serial) and ground-based car spawns.
function district() {
  const town = { ...blank(), size: 35, height: 0.62, handleId: 'desk', evening: true };
  addPath(town, [point(2, 20), point(2, 4)]);
  assert.equal(addParking(town, point(2, 4)), '');
  for (const variant of [1, 2]) town.items.push({ type: 'parking', variant, x: -3, z: 5 * variant, yaw: 0 });
  for (const variant of [0, 1, 2, 3])
    town.items.push({ type: 'winter', variant, id: town.serial++, x: 9, z: variant * 5, yaw: 0.35 });
  town.items.push({ type: 'music', variant: 5, id: town.serial++, x: 5, z: 11, yaw: 0 });
  town.notes = [];
  for (const [i, variant] of [0, 1, 2, 3, 4, 6].entries()) {
    const note = planNote(town, point(2.42, 8 + i * 1.65), variant);
    assert.equal(typeof note, 'object');
    town.notes.push(note);
    town.serial++;
  }
  for (const [i, variant] of [26, 29].entries())
    town.cars.push({ id: town.serial++, variant, x: 2.42, z: 4 + 2 * i, deck: 'ground' });
  return town;
}

test('music pads, bell, winter lots and parking decorations survive reopening and changing scale', () => {
  const storage = new Storage(), town = { ...winterTown(), handleId: 'desk', height: 0.62 };
  const entry = new CityStore(storage).save('Winterkonzert', town);
  const reopened = new CityStore(storage), original = reopened.read(entry.id);
  assert.deepEqual(original, town);
  const bigger = resized(original, 1);
  const revision = reopened.save(entry.name, bigger, entry);
  const city = reopened.read(revision.id);
  assert.deepEqual(city, bigger);
  assert.equal(city.handleId, 'desk');
  assert.equal(city.size, 40);
  assert.equal(city.serial, town.serial);
  assert.deepEqual(new Set(city.items.filter(o => o.type === 'winter').map(o => o.variant)), new Set([0, 1, 2, 3]));
  assert.equal(city.notes.length, 14);
  for (const [i, note] of city.notes.entries()) {
    assert.equal(note.id, town.notes[i].id);
    assert.ok(Math.abs(note.x * metres(city) - town.notes[i].x * metres(town)) < 1e-8);
    assert.ok(Math.abs(note.z * metres(city) - town.notes[i].z * metres(town)) < 1e-8);
    assert.equal(hitNote(city, point(note.x, note.z + 0.42)), i);
  }
  assert.deepEqual(original, town);
});

test('resizing a filled garage preserves the road spawns and both cars can park again after loading', () => {
  const store = new CityStore(new Storage()), town = district();
  const entry = store.save('Parkplatz', town);
  const fill = city => {
    const traffic = new Traffic(city, city.cars);
    const [garage] = city.items;
    assert.equal(traffic.parking.length, 1);
    assert.equal(traffic.parking[0].id, garage.id);
    for (let frame = 0; frame < 60 * 17; frame++) traffic.update(1 / 60);
    assert.deepEqual(traffic.parking[0].slots, [null, city.cars[1].id, city.cars[0].id, null]);
    assert.ok(traffic.cars.every(car => car.parking === garage.id));
    assert.ok(traffic.cars[0].height > 1 && traffic.cars[1].height < 0.1);
    return traffic.cars;
  };
  const resizedTown = resized(town, -1, fill(town));
  assert.deepEqual(store.read(entry.id), town);
  const city = store.read(store.save('Parkplatz klein', resizedTown).id);
  const [garage] = city.items;
  assert.deepEqual(garage, { ...parkingAt(city, town.items[0].node), id: town.items[0].id });
  for (const [i, spawn] of town.cars.entries()) {
    assert.deepEqual(city.cars[i], { ...spawn, x: spawn.x * (35 / 30), z: spawn.z * (35 / 30) });
  }
  fill(city);
});

test('invalid or reused IDs and detached road objects cannot overwrite a healthy snapshot', () => {
  const store = new CityStore(new Storage()), town = district();
  const entry = store.save('Schnee', town);
  for (const corrupt of [
    t => { delete t.items.find(o => o.type === 'winter').id; },
    t => { t.items.find(o => o.type === 'winter').id = t.serial; },
    t => { t.items.filter(o => o.type === 'winter')[1].id = t.items[0].id; },
    t => { t.items.at(-1).id = t.nodes[1].id; },
    t => { t.notes[0].id = t.items.find(o => o.type === 'winter').id; },
    t => { t.notes[1].id = t.cars[0].id; },
    t => { t.notes[2].id = t.notes[1].id; },
    t => { t.notes[0].variant = 5; },
    t => { t.notes[1].x += 0.25; },
    t => { t.items.push(t.notes.pop()); },
    t => { t.items[0].id = t.cars[1].id; },
    t => { t.items[0].node = t.nodes[0].id; },
    t => { t.items[0].z -= 0.5; },
  ]) {
    const bad = structuredClone(town);
    corrupt(bad);
    assert.throws(() => store.save(entry.name, bad, entry), /Ungültiger Spielstand/);
    assert.deepEqual(store.read(entry.id), town);
  }
});

test('a winter ID collision on disk hides only the damaged record', () => {
  const storage = new Storage(), store = new CityStore(storage);
  const entry = store.save('Beschädigt', district());
  const intact = store.save('Nachbarstadt', district());
  const key = storage.key(0), record = JSON.parse(storage.getItem(key));
  const snow = record.layout.items.filter(o => o.type === 'winter');
  snow[3].id = snow[2].id;
  storage.setItem(key, JSON.stringify(record));
  assert.throws(() => store.read(entry.id), /beschädigt/);
  assert.deepEqual(store.list(), [intact]);
  assert.deepEqual(store.read(intact.id), district());
});

test('feeding and fairground decorations reopen as normal items without saved reactions', () => {
  const town = blank(), store = new CityStore(new Storage());
  town.items.push({ type: 'animal', variant: 0, id: town.serial++, x: 0, z: 0 },
    { type: 'feeder', variant: 0, x: 3, z: 0, yaw: 0.3 },
    { type: 'ride', variant: 2, x: 12, z: 0 }, { type: 'stall', variant: 1, x: 8, z: 0 },
    { type: 'fairLight', variant: 0, x: 15, z: 0 });
  const entry = store.save('Sommerfest', town);
  assert.deepEqual(store.read(entry.id), town);
});
