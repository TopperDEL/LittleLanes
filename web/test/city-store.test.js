import test from 'node:test';
import { addParking, isParkingLot } from '../src/parking.js';
import assert from 'node:assert/strict';
import { CityStore, playableTown, sameName } from '../src/city-store.js';
import { CityLibrary } from '../src/city-library.js';
import { addPath, addStructure, blank, changeSection, demo, occupied, point, prune } from '../src/map.js';
import { addFence } from '../src/fences.js';
import { addRail } from '../src/rail.js';
import { addFerry } from '../src/ferry.js';
import { addFreighter } from '../src/freight.js';
import { addWater, lakeFrom } from '../src/water.js';
import { addMeadow } from '../src/meadow.js';
import { layoutError } from '../src/connections.js';
import { packIds, visibleTown } from '../src/pack-filter.js';
import { addCable } from '../src/cable.js';
import { isAnimal } from '../src/wildlife.js';
import { toggleSignal } from '../src/signals.js';
import { usage } from '../src/usage.js';
import { variants } from '../src/packs.js';
import { buildJob, Services } from '../src/services.js';
import { MAX_SIZE, MIN_SIZE, metres, resized, sampleOffset } from '../src/scale.js';
import { Traffic } from '../src/traffic.js';
import { showcase } from '../src/showcase.js';
import { harborTown } from '../src/harbor-town.js';
import { brushDig } from '../src/dig.js';

class Storage {
  values = new Map();
  get length() { return this.values.size; }
  key(i) { return [...this.values.keys()][i]; }
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
}

test('named cities preserve the complete layout without changing the rolling autosave', () => {
  const storage = new Storage();
  storage.setItem('littlelanes-xr-v1', 'keep');
  const store = new CityStore(storage);
  const city = { ...showcase(), height: 0.72, handleId: 'desk', offset: { x: 2, z: 1 } };
  const entry = store.save('  Mein   Dorf  ', city);
  const other = store.save('Altstadt', demo());
  assert.equal(entry.name, 'Mein Dorf');
  assert.equal(entry.handleId, 'desk');
  assert.equal(other.handleId, null);
  const reopened = new CityStore(storage);
  assert.deepEqual(reopened.read(entry.id), city);
  assert.deepEqual(reopened.read(other.id), demo());
  assert.equal(reopened.list().length, 2);
  assert.equal(Object.hasOwn(reopened.list()[0], 'layout'), false);
  city.items.length = 0;
  reopened.read(entry.id).items.length = 0;
  assert.ok(store.read(entry.id).items.length);
  assert.equal(storage.getItem('littlelanes-xr-v1'), 'keep');
});

test('overwrite requires the matching revision even with a repeated clock value', t => {
  t.mock.method(Date, 'now', () => 123);
  const storage = new Storage();
  const store = new CityStore(storage);
  const original = store.save('Süd', demo());
  const north = store.save('Nord', demo());
  assert.ok(sameName(' Süd ', 'SU\u0308D'));
  assert.throws(() => store.save('süd', demo()), /vergeben/);
  assert.throws(() => store.save('Süd', demo(), north), /geändert/);
  const updated = store.save('SÜD', showcase(), original);
  assert.equal(updated.id, original.id);
  assert.ok(updated.updated > original.updated);
  assert.deepEqual(store.list(), [updated, north]);
  assert.throws(() => store.save('Süd', demo(), original), /geändert/);
  assert.deepEqual(store.read(original.id), showcase());
});

test('empty, invalid or excessively long names are rejected and never silently truncated', () => {
  const store = new CityStore(new Storage());
  assert.throws(() => store.save('   ', blank()), /Stadtnamen/);
  assert.throws(() => store.save('A'.repeat(25), blank()), /24/);
  assert.throws(() => store.save('A\u0000B', blank()), /Stadtnamen/);
  assert.equal(store.save('🌳'.repeat(24), blank()).name, '🌳'.repeat(24));
});

test('malformed entries do not hide healthy cities and damaged layouts cannot replace them', () => {
  const storage = new Storage();
  const store = new CityStore(storage);
  const healthy = store.save('Wald', demo());
  const bad = store.save('See', demo());
  const key = storage.key(1);
  storage.setItem(key, '{');
  assert.deepEqual(store.list(), [healthy]);
  assert.throws(() => store.read(bad.id), /beschädigt/);
  assert.throws(() => store.save('See', demo(), bad), /geändert/);
  storage.setItem(key, JSON.stringify({ ...bad, updated: Number.MAX_SAFE_INTEGER, layout: demo() }));
  assert.deepEqual(store.list(), [healthy]);
  for (const breakLayout of [
    town => { town.items[0].type = 'unknown'; },
    town => { town.items.push(null); },
    town => { town.cars[0].variant = 99999; },
    town => { town.edges[0].a = -1; },
    town => { town.nodes[0].x = 1e100; },
    town => { town.size = 0; },
    town => { town.serial = 1; },
  ]) {
    const layout = demo();
    breakLayout(layout);
    storage.setItem(key, JSON.stringify({ ...bad, layout }));
    assert.throws(() => store.read(bad.id), /beschädigt/);
    assert.deepEqual(store.list(), [healthy]);
    assert.throws(() => store.save('Wald', layout, healthy), /Ungültig/);
    assert.deepEqual(store.read(healthy.id), demo());
  }
});

test('blocked storage and quota failures do not remove previously saved cities', () => {
  const storage = new Storage();
  const store = new CityStore(storage);
  const entry = store.save('Hügel', demo());
  storage.setItem = () => { throw new DOMException('Full', 'QuotaExceededError'); };
  assert.throws(() => store.save('Hügel', showcase(), entry), /voll/);
  assert.deepEqual(store.read(entry.id), demo());
  storage.getItem = () => { throw new DOMException('Blocked', 'SecurityError'); };
  assert.throws(() => store.list(), /Zugriff/);
  assert.throws(() => store.read(entry.id), /Zugriff/);
  assert.throws(() => store.save('Neue Stadt', demo()), /Zugriff/);
});

test('empty, legacy and re-anchored towns survive road edits, pruning and changes of scale', () => {
  const town = blank(), store = new CityStore(new Storage());
  let index = 0;
  function verify(layout) {
    const { id } = store.save('Ort ' + index++, layout);
    assert.deepEqual(store.read(id), JSON.parse(JSON.stringify(layout)));
  }
  verify(town);
  addPath(town, [point(-12, 0), point(12, 0)]);
  addPath(town, [point(0, -8), point(0, 8)]);
  assert.ok(changeSection(town, town.edges[0], { direction: 'reverse', lanes: 3 }));
  verify(town);
  town.edges.pop();
  prune(town);
  verify(town);
  town.edges = town.edges.map(({ a, b }) => ({ a, b }));
  verify(town);

  for (const city of [demo(), showcase()]) {
    const traffic = new Traffic(city, city.cars);
    traffic.update(0.1);
    const layout = resized(city, -1, traffic.cars);
    layout.offset = sampleOffset(layout, point(1.6, -1.7));
    verify({ ...layout, height: 0.6, handleId: 'desk' });
    verify({ ...layout, height: 0, handleId: null });
  }
});

test('every selectable toy can share one save using the same ID rules as the XR editor', () => {
  const town = { ...blank(), size: 35, height: 0, handleId: null };
  addPath(town, [point(0, 0), point(150, 0)]);
  for (const [type, variant] of Object.values(variants).flat()) {
    if (isParkingLot({ type, variant })) {
      assert.equal(addParking(town, point(50 + variant * 10, 2), variant), '');
      continue;
    }
    if ((type === 'harbor' && variant < 2) || (type === 'dig' && variant === 1) ||
        (type === 'music' && variant !== 5)) continue;
    if (['terrain', 'meadow', 'fence', 'alpine', 'water'].includes(type) || (type === 'rail' && variant !== 2)) continue;
    if (type === 'car') {
      town.cars.push({ id: town.serial++, variant, x: 2 + 5 * town.cars.length, z: 0.42 });
    } else {
      const item = { type, variant, x: town.items.length * 12, z: 12, yaw: Math.PI / 2 };
      if (['dig', 'balloon', 'winter', 'music', 'airfield', 'stop', 'depot'].includes(type) || isAnimal(item))
        item.id = town.serial++;
      if (type === 'depot' && variant === buildJob) item.supply = point(8, 8);
      if (type === 'lightPost') {
        item.pair = town.serial++;
        town.items.push({ ...item, x: item.x + 8 });
      }
      town.items.push(item);
    }
  }
  assert.equal(addFence(town, point(0, 4), point(6, 4)), '');
  const store = new CityStore(new Storage());
  const { id } = store.save('Alle Packs', town);
  assert.deepEqual(store.read(id), town);
});

test('legacy animal IDs migrate once and only on the working copy', () => {
  const town = blank(), storage = new Storage(), store = new CityStore(storage);
  town.items.push(
    { type: 'animal', variant: 2, x: -3, z: 0 },
    { type: 'woodland', variant: 4, x: 0, z: 0, id: town.serial++ },
    { type: 'woodland', variant: 5, x: 3, z: 0 },
    { type: 'woodland', variant: 6, x: 6, z: 0 },
  );
  const entry = store.save('Waldweg', town);
  const snapshot = storage.getItem(storage.key(0)), active = store.read(entry.id);
  assert.deepEqual(active.items.map(o => o.id), [2, 1, 3, undefined]);
  assert.equal(active.serial, 4);
  assert.deepEqual(playableTown(town), active);
  assert.deepEqual(playableTown(active), active);
  assert.deepEqual(store.read(entry.id), active);
  assert.equal(storage.getItem(storage.key(0)), snapshot);
  assert.equal(town.serial, 2);
  assert.equal(town.items[0].id, undefined);
  for (const id of [1, 0, 4, null, '2']) {
    active.items[0].id = id;
    assert.throws(() => store.save('Waldweg', active, entry), /Ungültig/);
  }
});

test('a fence-only town keeps its placement and its previous-session copy', () => {
  const town = { ...blank(), size: 35 };
  assert.equal(occupied(null), false);
  assert.equal(occupied(town), false);
  assert.equal(addFence(town, point(2, 4), point(10, -2)), '');
  assert.equal(occupied(town), true);
  assert.deepEqual(usage(town), { road: 0, objects: 1, cars: 0 });
  const target = point(2, 3);
  assert.deepEqual(sampleOffset(town, target), point(2 - 6 * metres(town), 3 - metres(town)));
  const next = resized(town, 1);
  for (const axis of ['x', 'z']) {
    const f = town.fences[0], g = next.fences[0];
    assert.ok(Math.abs(f[axis] * metres(town) - g[axis] * metres(next)) < 1e-10);
    assert.ok(Math.abs(f.end[axis] * metres(town) - g.end[axis] * metres(next)) < 1e-10);
  }
  const library = new CityLibrary({ state: () => ({ occupied: false }), notify() {} },
    { saved: town, openCity() {} });
  library.selected = { name: 'Andere Stadt' };
  library.layout = demo();
  library.open(null);
  assert.deepEqual(library.previous.data, town);
  town.fences.length = 0;
  assert.equal(library.previous.data.fences.length, 1);
});

test('structures, signals and fences round-trip and malformed records cannot replace them', () => {
  const town = { ...blank(), size: 35 }, store = new CityStore(new Storage());
  addPath(town, [point(-20, 0), point(20, 0)]);
  addPath(town, [point(0, -6), point(0, 6)]);
  assert.equal(toggleSignal(town, point(0, 0)), '');
  for (const [structure, x] of [['bridge', -10], ['tunnel', 10]]) {
    assert.equal(addStructure(town, point(x, -9), point(x, 9), { structure }), '');
  }
  assert.equal(addFence(town, point(1, 5), point(4, 5)), '');
  assert.equal(addFence(town, point(3, 5), point(6, 5)), '');
  const first = store.save('Überführung', town);
  assert.deepEqual(store.read(first.id), town);
  const enlarged = resized(town, 1);
  assert.deepEqual(store.read(store.save('Groß', enlarged).id), enlarged);
  for (const corrupt of [
    city => { city.nodes.find(n => n.signal).signal = 1; },
    city => { city.edges.at(-1).structure = 'unknown'; },
    city => { city.edges[0].structure = 'bridge'; city.nodes[0].x = -2; },
    city => { city.fences = {}; },
    city => { city.fences = Array(201).fill(city.fences[0]); },
    city => { city.fences[0].end = null; },
    city => { city.fences[0].end.x = Infinity; },
    city => { city.fences[0].end = point(1, 5); },
    city => { city.items.push({ type: 'fence', variant: 0, x: 1, z: 2 }); },
  ]) {
    const copy = structuredClone(town);
    corrupt(copy);
    assert.throws(() => store.save(first.name, copy, first), /Ungültig/);
  }
  assert.deepEqual(store.read(first.id), town);
});

test('live construction callbacks save all three stages as independent snapshots', () => {
  const town = blank(), store = new CityStore(new Storage());
  addPath(town, [point(0, 0), point(18, 0)]);
  const site = { type: 'depot', variant: buildJob, id: town.serial++, x: 11, z: 2.6, supply: point(1, 2.6) };
  town.items.push(site);
  const traffic = new Traffic(town, town.cars);
  const saves = [];
  const routes = new Services({ saveConstruction: () => saves.push(store.save('Bau ' + site.level, town)) });
  routes.sync(town, traffic);
  for (let frame = 0; frame < 110 * 60 && saves.length < 3; frame++) {
    traffic.update(1 / 60);
    routes.step(1 / 60, traffic);
  }
  assert.deepEqual(saves.map(entry => store.read(entry.id).items[0].level), [1, 2, 3]);
  for (const entry of saves) assert.deepEqual(store.read(entry.id).cars, []);
});

test('named evening towns preserve spans and reject incomplete pairs or overlapping IDs', () => {
  const town = { ...blank(), evening: true };
  const store = new CityStore(new Storage());
  const post = { type: 'lightPost', variant: 0, pair: town.serial++, x: 0, z: 0 };
  town.items.push(post);
  assert.throws(() => store.save('Abend', town), /Ungültig/);
  town.items.push({ ...post, z: 5 });
  const entry = store.save('Abend', town);
  assert.deepEqual(store.read(entry.id), town);
  town.items.push({ type: 'stop', variant: 0, id: post.pair, x: 10, z: 1 });
  assert.throws(() => store.save('Abend', town, entry), /Ungültig/);
  assert.equal(store.read(entry.id).items.length, 2);
});

test('named alpine towns preserve rescue sites and cable IDs, rejecting incomplete or invalid pairs', () => {
  const town = blank(), store = new CityStore(new Storage());
  for (const variant of [0, 1, 2]) {
    town.items.push({ type: 'alpine', variant, x: variant * 5, z: 5, id: town.serial++ });
  }
  assert.equal(addCable(town, point(0, 0), point(10, 0)), '');
  const first = store.save('Bergdorf', town);
  assert.deepEqual(store.read(first.id), town);
  for (const damage of [
    city => { delete city.items[0].id; },
    city => { city.items[1].id = city.items[0].id; },
    city => { city.items[2].pair = city.items[3].pair; },
    city => { city.items.pop(); },
    city => { delete city.items[3].id; },
    city => { city.items[4].pair = city.serial++; },
    city => { city.items[3].pair = city.items[4].pair = city.items[1].id; },
    city => { city.items[4].id = city.items[3].pair; },
    city => { city.items[4].x = 30; },
    city => { city.items[4].x = 1; },
  ]) {
    const next = structuredClone(town);
    damage(next);
    assert.throws(() => store.save(first.name, next, first), /Ungültig/);
  }
  assert.deepEqual(store.read(first.id), town);
});

test('a meadow alone keeps the city, brush footprint and placement with all packs off', () => {
  const town = { ...blank(), size: MIN_SIZE }, store = new CityStore(new Storage());
  assert.equal(addMeadow(town, [point(2, 4), point(10, -2)]), '');
  assert.ok(occupied(town));
  assert.deepEqual(usage(town), { road: 0, objects: 1, cars: 0 });
  assert.deepEqual(visibleTown(town, packIds), town);
  const entry = store.save('Wiesenweg', town), saved = store.read(entry.id);
  assert.deepEqual(saved, town);
  const target = point(1, 2), offset = sampleOffset(saved, target);
  assert.deepEqual(offset, point(1 - 6 * metres(saved), 2 - metres(saved)));
  const larger = resized(saved, (MAX_SIZE - MIN_SIZE) / 5);
  assert.equal(larger.size, MAX_SIZE);
  assert.equal(layoutError(larger), '');
  assert.deepEqual(store.read(store.save('Wiesental', larger).id), larger);
  const [before] = saved.meadows, [after] = larger.meadows;
  assert.ok(Math.abs(before.r * metres(saved) - after.r * metres(larger)) < 1e-10);
  for (const axis of ['x', 'z']) {
    assert.ok(Math.abs(sampleOffset(larger, target)[axis] - offset[axis]) < 1e-10);
    for (const [i, p] of before.points.entries())
      assert.ok(Math.abs(p[axis] * metres(saved) - after.points[i][axis] * metres(larger)) < 1e-10);
  }
  larger.meadows[0].points[0].x = 0;
  assert.deepEqual(saved, town);
});

test('malformed brush strokes and loose meadow tools cannot overwrite a named city', () => {
  const town = blank(), store = new CityStore(new Storage());
  town.items.push({ type: 'tree', variant: 2, x: 0, z: 0 });
  const entry = store.save('Dorf', town);
  for (const meadows of [null, [null], [{ points: [], r: 3 }], [{ points: [point(0, 0)], r: -1 }]]) {
    const broken = { ...town, meadows };
    assert.match(layoutError(broken), /Wiesen/);
    assert.throws(() => store.save(entry.name, broken, entry), /Ungültig/);
    assert.deepEqual(playableTown(broken), town);
    assert.equal(broken.meadows, meadows);
  }
  const items = [...town.items, { type: 'meadow', variant: 0, x: 0, z: 0 }];
  assert.throws(() => store.save(entry.name, { ...town, items }, entry), /Ungültig/);
  assert.deepEqual(store.read(entry.id), town);
});

test('a water-only city counts each shape once and survives a named save and session switch', () => {
  const town = { ...blank(), water: [] };
  const store = new CityStore(new Storage());
  assert.equal(occupied(town), false);
  town.water.push({ kind: 'river', points: [point(-6, -6), point(-4, 0), point(-5, 6)] });
  assert.equal(occupied(town), true);
  assert.deepEqual(usage(town), { road: 0, objects: 1, cars: 0 });
  town.water.push({ kind: 'lake', points: [point(2, 0), point(8, 0), point(6, 4), point(3, 5)] });
  assert.equal(usage(town).objects, 2);
  const city = store.save('Seenland', town);
  assert.deepEqual(store.read(city.id), town);
  const library = new CityLibrary({ state: () => ({ occupied: false }), notify() {} },
    { saved: town, openCity() {} });
  library.selected = { name: 'Wald' };
  library.layout = demo();
  library.open(null);
  town.water[0].points[0].x = 0;
  assert.deepEqual(library.previous.data, store.read(city.id));
});

test('a bridge over a river survives a save, while malformed water cannot replace it', () => {
  const town = blank(), storage = new Storage(), store = new CityStore(storage);
  assert.equal(addStructure(town, point(-12, 0), point(12, 0), { structure: 'bridge' }), '');
  town.water = [{ kind: 'river', points: [point(0, -6), point(0, 6)] }];
  const first = store.save('Am Fluss', town);
  for (const corrupt of [
    city => { city.water = {}; },
    city => { city.water = [null]; },
    city => { city.water[0].kind = 'sea'; },
    city => { city.water[0].kind = 'lake'; },
    city => { city.water[0].points = []; },
    city => { city.water[0].points[0].x = 1e9; },
    city => { city.items.push({ type: 'water', variant: 0, x: 7, z: 5 }); },
    city => { city.items.push({ type: 'water', variant: 1, x: 7, z: 5 }); },
  ]) {
    const next = structuredClone(town);
    corrupt(next);
    assert.throws(() => store.save(first.name, next, first), /Ungültig/);
    assert.deepEqual(store.read(first.id), town);
  }
  storage.setItem(storage.key(0), JSON.stringify({ ...first, layout: { ...town, water: [null] } }));
  assert.deepEqual(store.list(), []);
  assert.throws(() => store.read(first.id), /beschädigt/);
});

test('a railway alone can be placed, resized and restored with its branch and station', () => {
  const town = { ...blank(), size: 35 };
  assert.equal(addRail(town, 0, [point(-14, 0), point(14, 0)]), '');
  assert.equal(addRail(town, 3, [point(0, 0), point(10, 6)]), '');
  assert.ok(occupied(town));
  assert.deepEqual(usage(town), { road: 0, objects: 1, cars: 0 });
  assert.deepEqual(sampleOffset(town, point(1, 2)), point(1, 2 - 3 * metres(town)));
  const store = new CityStore(new Storage());
  const entry = store.save('Talbahn', town);
  assert.deepEqual(store.read(entry.id), town);
  town.items.push({ type: 'rail', variant: 2, x: -7, z: 2.4, yaw: Math.PI });
  const next = resized(town, -1);
  assert.deepEqual(sampleOffset(next, point(1, 2)), sampleOffset(town, point(1, 2)));
  assert.equal(next.rails[0].branch.at(-1).z, 7);
  const city = store.read(store.save('Talbahn', next, entry).id);
  const traffic = new Traffic(city);
  assert.equal(traffic.rail.trains[0].paths.length, 2);
  assert.ok(traffic.rail.trains[0].paths.every(path => path.stops.length === 1));
  assert.deepEqual(city, next);
});

test('damaged tracks, duplicate identities and loose train tools cannot replace a city', () => {
  const town = { ...blank(), size: 35 };
  assert.equal(addRail(town, 1, [point(-14, 0), point(14, 0)]), '');
  const store = new CityStore(new Storage());
  const entry = store.save('Güterzug', town);
  for (const change of [
    t => t.nodes.push({ id: 1, x: 1, z: 2 }),
    t => t.cars.push({ id: 1, x: 1, z: 2, variant: 0 }),
    t => { t.rails[0].branch = [point(2, 4), point(8, 8)]; },
    t => { t.rails[0].points[0].z = NaN; },
    t => t.items.push({ type: 'rail', variant: 0, x: 0, z: 4 }),
  ]) {
    const bad = structuredClone(town);
    change(bad);
    assert.throws(() => store.save('Güterzug', bad, entry), /Ungültiger Spielstand/);
    assert.deepEqual(store.read(entry.id), town);
  }
});

test('saved ferries reconnect the same roads, and resizing never spawns a car in the water', () => {
  const town = { ...blank(), size: 35 };
  assert.equal(addWater(town, 'lake', lakeFrom(point(0, 0), point(5, 0))), '');
  for (const i of [-1, 1]) addPath(town, [point(i * 16, 0), point(i * 7, 0)]);
  assert.equal(addFerry(town, point(-7, 0), point(7, 0)), '');
  assert.equal(addFreighter(town, point(-2, 3), point(2, 3)), '');
  town.cars.push({ id: town.serial++, variant: 1, x: -9, z: 0.42, deck: 'ground' });
  assert.equal(usage(town).objects, 3);
  const store = new CityStore(new Storage());
  const entry = store.save('Hafen', town);
  const traffic = new Traffic(town, town.cars);
  for (let t = 0; t < 900 && !traffic.cars[0].ferry; t++) traffic.update(1 / 60);
  assert.equal(traffic.cars[0].ferry, town.ferries[0].id);
  for (let t = 0; t < 220; t++) traffic.update(1 / 60);
  assert.ok(Math.abs(traffic.cars[0].x) < 5);
  const city = resized(town, -1, traffic.cars);
  assert.equal(city.cars[0].ferry, undefined);
  assert.equal(city.cars[0].x, -10.5);
  assert.equal(city.freighters[0].points[0].z, 3.5);
  const restored = store.read(store.save('Neuer Hafen', city).id);
  assert.deepEqual(restored, city);
  assert.equal(new Traffic(restored, restored.cars).ferries.length, 1);
  for (const change of [
    t => { t.water = []; },
    t => { t.ferries[0].a = -1; },
    t => { t.freighters[0].id = t.ferries[0].id; },
    t => { t.ferries[0].id = t.nodes[0].id; },
    t => { t.edges.pop(); },
    t => { t.freighters[0].points = null; },
    t => { t.freighters[0].points[0].z = 14; },
    t => t.items.push({ type: 'harbor', variant: 0, x: 5, z: 12 }),
    t => t.items.push({ type: 'harbor', variant: 1, x: 5, z: 12 }),
  ]) {
    const bad = structuredClone(town);
    change(bad);
    assert.throws(() => store.save('Hafen', bad, entry), /Ungültiger Spielstand/);
    assert.deepEqual(store.read(entry.id), town);
  }
});

test('a queued find survives loading and can be brushed into a new museum exactly once', () => {
  const town = blank(), store = new CityStore(new Storage());
  const field = { id: town.serial++, type: 'dig', variant: 0, x: 2, z: 2 };
  town.items.push(field);
  assert.ok(brushDig(town, field).message);
  const city = store.read(store.save('Fund', town).id);
  city.items.push({ id: city.serial++, type: 'dig', variant: 2, x: 6, z: 0 });
  assert.ok(brushDig(city, field).message);
  assert.equal(city.items[0].progress, 1);
  assert.equal(city.items[0].transferred, 1);
  assert.equal(city.items[1].progress, 1);
  const entry = store.save('Museum', city);
  for (const bad of [{ progress: -1 }, { progress: 0.5 }, { transferred: 2 }, { variant: 1 },
    { variant: 2, transferred: 1 }, { variant: 4, progress: 1 }, { progress: 4 }]) {
    const invalid = structuredClone(city);
    Object.assign(invalid.items[0], bad);
    assert.throws(() => store.save('Museum', invalid, entry), /Ungültiger Spielstand/);
    assert.deepEqual(store.read(entry.id), city);
  }
  const harbor = harborTown();
  assert.deepEqual(store.read(store.save('Hafeninsel', harbor).id), harbor);
});

test('a city stores only the buildings and its private cars, never a second copy of the fleet', () => {
  const town = blank(), store = new CityStore(new Storage());
  addPath(town, [point(0, 0), point(40, 0)]);
  for (const [variant, x] of [[0, 5], [0, 16], [9, 32]]) {
    town.items.push({ type: 'depot', variant, id: town.serial++, x, z: 2.6 });
  }
  town.cars.push({ id: town.serial++, variant: 0, x: 24, z: 0.42 });
  const loaded = store.read(store.save('Neustadt', town).id);
  const traffic = new Traffic(loaded, loaded.cars), routes = new Services();
  routes.sync(loaded, traffic);
  routes.sync(loaded, traffic);
  assert.deepEqual(traffic.cars.map(c => c.variant), [0, 11, 11, 20]);
  assert.deepEqual(loaded, town);
  assert.deepEqual(store.read(store.save('Kopie', loaded).id), town);
  for (const id of [0, loaded.serial, loaded.nodes[0].id, loaded.items[1].id, undefined]) {
    const invalid = structuredClone(loaded);
    invalid.items[0].id = id;
    assert.throws(() => store.save('Ungültig', invalid), /Ungültig/);
  }
  town.cars[0].variant = 11;
  assert.throws(() => store.save('Dienstwagen', town), /Ungültig/);
  assert.deepEqual(playableTown(town).cars, []);
});

test('named saves keep exact yaw and intentional overlaps on the same road, track, runway, lake and meadow', () => {
  const town = { ...blank(), size: 35 };
  const p = point(2, 1);
  addPath(town, [point(-10, 1), point(10, 1)]);
  assert.equal(addRail(town, 4, [point(-10, 1), point(10, 1)]), '');
  assert.equal(addWater(town, 'lake', lakeFrom(p, point(8, 1))), '');
  assert.equal(addMeadow(town, [p]), '');
  assert.equal(addFence(town, point(2, -4), point(2, 8)), '');
  town.items.push({ type: 'airfield', variant: 0, length: 8, ...p, yaw: 0, id: town.serial++ },
    { type: 'house', variant: 0, ...p, yaw: 1.25 }, { type: 'house', variant: 2, ...p, yaw: -1.32 });
  const storage = new Storage();
  const entry = new CityStore(storage).save('Am Wasser', town);
  const loaded = new CityStore(storage).read(entry.id);
  assert.deepEqual(loaded, town);
  const scaled = resized(loaded, 1);
  assert.deepEqual(scaled.items.map(i => [i.x, i.z, i.yaw]), [[1.75, 0.875, 0], [1.75, 0.875, 1.25], [1.75, 0.875, -1.32]]);
  assert.ok(playableTown(scaled));
});

test('a saved street, skew tunnel and bridge junction reopen without rewriting the graph', () => {
  const town = blank(), storage = new Storage();
  addPath(town, [point(-16, 0), point(0, 0)]);
  assert.equal(addStructure(town, point(0, 0), point(18, 6), { structure: 'tunnel' }), '');
  assert.equal(addStructure(town, point(18, 6), point(34, 3), { structure: 'bridge' }), '');
  assert.equal(addPath(town, [point(33, -10), point(34, 3), point(42, 8)]), '');
  const entry = new CityStore(storage).save('Am Tunnel', town);
  const reopened = new CityStore(storage).read(entry.id);
  const traffic = new Traffic(reopened);
  assert.ok(traffic.roads.some(r => r.edge.structure === 'bridge' &&
    r.next.some(n => n.edge.structure === 'tunnel')));
  assert.deepEqual(reopened, town);
});
