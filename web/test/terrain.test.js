import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { blank, point } from '../src/map.js';
import { parts } from '../src/models.js';
import { batch } from '../src/land.js';
import { CityStore } from '../src/city-store.js';
import { metres, resized, sampleOffset } from '../src/scale.js';
import { addTerrain, addSummit, hitTerrain, heightAt, terrainBlocks, terrainConflict, validTerrain,
  terrainBadge, terrainGuide, terrainView, MAX_HEIGHT, BRUSH_RADIUS } from '../src/terrain.js';

const center = point(0, 0), west = point(-8, 0), east = point(8, 0);
const alpine = (variant, x = 0, z = 0) => ({ type: 'alpine', variant, x, z, yaw: 0 });
const hill = { ...center, r: BRUSH_RADIUS, h: 3 };

test('taps raise and lower a smooth hillside without leaving invisible plots or exceeding the ceiling', () => {
  const town = blank();
  assert.equal(heightAt(town, center), 0);
  for (let i = 1; i <= 4; i++) {
    assert.equal(addTerrain(town, 0, Array(100).fill(center)), '');
    assert.equal(town.terrain.length, 1);
    assert.equal(heightAt(town, center), i * 1.5);
    assert.equal(heightAt(town, point(BRUSH_RADIUS, 0)), 0);
    const y = heightAt(town, point(2.4, 0));
    assert.ok(y > 0 && y < heightAt(town, point(1.75, 0)));
  }
  assert.equal(heightAt(town, center), MAX_HEIGHT);
  assert.ok(addTerrain(town, 0, [center]));
  assert.equal(hitTerrain(town, center), 0);
  assert.equal(hitTerrain(town, west), -1);
  for (let i = 0; i < 4; i++) assert.equal(addTerrain(town, 1, [center]), '');
  assert.equal(town.terrain.length, 0);
  assert.ok(addTerrain(town, 1, [center]));
  assert.equal(terrainBlocks(town, { type: 'tree', ...center }), false);
});

test('one continuous ridge has the same height regardless of sampling rate and supports local edits', () => {
  const a = blank(), b = blank();
  const dense = Array.from({ length: 401 }, (_, i) => point(-8 + 16 * i / 400, 0));
  assert.equal(addTerrain(a, 0, [west, east]), '');
  assert.equal(addTerrain(b, 0, dense), '');
  for (const p of dense) {
    assert.equal(heightAt(a, p), 1.5);
    assert.equal(heightAt(b, p), 1.5);
  }
  assert.equal(addTerrain(a, 0, [west, center]), '');
  assert.equal(heightAt(a, west), 3);
  assert.equal(heightAt(a, east), 1.5);
  assert.equal(addTerrain(a, 1, [east]), '');
  assert.equal(heightAt(a, east), 0);
  assert.equal(heightAt(a, west), 3);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), a);
  assert.equal(validTerrain(a), true);
});

test('missing terrain is compatible; malformed or oversized data and strokes fail atomically', () => {
  assert.ok(validTerrain(blank()));
  assert.ok(validTerrain({ terrain: [] }));
  for (const terrain of [null, {}, [null], Array(129).fill(hill), [{ ...hill, r: 0.01 }],
    [{ ...hill, r: Infinity }], [{ ...hill, x: NaN }], [{ ...hill, z: 1e6 }],
    [{ ...hill, h: null }], [{ ...hill, h: 6.01 }], [{ ...hill, h: 0 }]]) {
    assert.equal(validTerrain({ terrain }), false);
  }
  const town = { ...blank(), terrain: [{ ...hill }] };
  const initial = structuredClone(town);
  for (const path of [[], [null], [point(1e8, 0)], [center, point(5000, 0)]]) {
    assert.ok(addTerrain(town, 0, path));
    assert.deepEqual(town, initial);
  }
  assert.ok(addTerrain(town, 2, [center]));
  town.terrain = Array.from({ length: 128 }, (_, i) => ({ ...hill, x: i * 12 }));
  const full = structuredClone(town);
  assert.ok(addTerrain(town, 0, [center, point(-6, 0)]));
  assert.deepEqual(town, full);
});

test('terrain may overlap other elements, with collision data retained for automatic scenery', () => {
  const nodes = [{ ...west, id: 1 }, { ...east, id: 2 }];
  const obstacles = [
    { nodes, edges: [{ a: 1, b: 2 }] },
    { nodes, edges: [{ a: 1, b: 2, structure: 'bridge' }] },
    { fences: [{ ...west, end: east }] },
    { rails: [{ points: [west, point(-8, 9)], branch: [west, east] }] },
    { items: [{ type: 'airfield', variant: 0, length: 8, x: 0, z: 11 }] },
    { items: [{ type: 'house', ...center }] },
    { items: [west, east].map(p => ({ type: 'lightPost', pair: 1, ...p })) },
    { water: [{ kind: 'river', points: [west, east] }] },
    { water: [{ kind: 'lake', points: [point(-9, -9), point(9, -9), point(9, 9), point(-9, 9)] }] },
    { nodes, ferries: [{ id: 3, a: 1, b: 2, points: [point(-3, 0), point(3, 0)] }] },
  ];
  for (const obstacle of obstacles) {
    const town = { ...blank(), ...obstacle }, before = structuredClone(town);
    assert.equal(addTerrain(town, 0, [center]), '');
    assert.ok(heightAt(town, center) > 0);
    delete town.terrain;
    assert.deepEqual(town, before);
    assert.ok(terrainConflict({ ...town, terrain: [hill] }));
    assert.equal(addTerrain(town, 0, [point(0, 30)]), '');
    assert.equal(terrainConflict(town), false);
  }
});

test('rescue summits receive mountains only on new placement and huts and towers have level foundations', () => {
  const peak = alpine(1), legacy = { ...blank(), items: [peak] };
  assert.equal(heightAt(legacy, peak), 0);
  assert.equal(terrainConflict(legacy), false);
  const town = structuredClone(legacy);
  assert.equal(addSummit(town, peak), '');
  assert.ok(heightAt(town, peak) >= 3);
  assert.equal(addSummit(town, peak), '');
  assert.equal(town.terrain.length, 1);
  assert.ok(terrainBlocks(town, alpine(0)));
  for (const variant of [1, 2, 3]) assert.equal(terrainBlocks(town, alpine(variant)), false);
  const hut = alpine(2, 2.85), mast = alpine(3, -2.5);
  const y = heightAt({ ...town, items: [] }, hut);
  town.items.push(hut, mast);
  assert.ok(y > 0);
  assert.equal(heightAt(town, point(2.3, 0)), y);
  assert.equal(heightAt(town, point(3.6, 0)), y);
  assert.equal(heightAt(town, point(-3, 0)), heightAt(town, mast));
  assert.equal(terrainConflict(town), false);
  const occupied = { ...blank(), items: [{ type: 'house', x: 2.9, z: 0 }] };
  assert.equal(addSummit(occupied, center), '');
  assert.equal(occupied.terrain.length, 1);
});

test('named towns retain the painted elevations and resize each brush along with its anchored hut', () => {
  const town = { ...blank(), size: 35 };
  assert.equal(addTerrain(town, 0, [east]), '');
  const hut = { ...alpine(2, 9.5), id: town.serial++ };
  town.items.push(hut);
  const offset = sampleOffset(town, center);
  assert.ok(Math.abs(offset.x + east.x * metres(town)) < 1e-8);
  const larger = resized(town, 1);
  assert.ok(Math.abs(larger.terrain[0].r * metres(larger) - BRUSH_RADIUS * metres(town)) < 1e-8);
  assert.ok(Math.abs(heightAt(larger, larger.items[0]) - heightAt(town, hut)) < 1e-8);
  const data = new Map(), store = new CityStore({
    get length() { return data.size; },
    getItem: key => data.get(key), setItem: (key, value) => data.set(key, value),
    key: i => [...data.keys()][i],
  });
  const entry = store.save('Gipfelblick', larger);
  assert.deepEqual(store.read(entry.id), larger);
  assert.throws(() => store.save('Talsperre', { ...town, terrain: [{ ...hill, r: 0 }] }));
  const shared = { ...town, items: [{ type: 'house', variant: 0, ...east }] };
  assert.deepEqual(store.read(store.save('Tal', shared).id), shared);
  assert.deepEqual(store.read(entry.id), larger);
});

test('ground, trees and rocks share a compact draw budget, rebuild on local grading and clear on erase', () => {
  const world = new Group(), view = terrainView(world, batch, parts), town = blank();
  view.sync(town);
  assert.equal(world.children.length, 0);
  town.terrain = [hill, { ...hill, x: 2, h: 5 }, { ...hill, x: 55000, z: -41000 }];
  view.sync(town);
  const ground = world.getObjectByName('terrain');
  assert.equal(world.children.length, 2);
  assert.ok(ground.geometry.attributes.position.count < 24000);
  for (const mesh of world.children) {
    const { position, normal, color } = mesh.geometry.attributes;
    assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
    assert.ok(color.array.every(Number.isFinite));
    for (let j = 0; j < position.count; j++) {
      assert.ok(position.getY(j) >= -1e-5);
      if (mesh === ground) {
        assert.ok(position.getY(j) <= MAX_HEIGHT);
        assert.ok(normal.getY(j) >= 0);
      }
    }
  }
  view.sync({ ...structuredClone(town), items: [{ type: 'tree', x: 19, z: 0 }] });
  assert.equal(world.getObjectByName('terrain'), ground);
  let disposed = false;
  ground.geometry.addEventListener('dispose', () => { disposed = true; });
  town.items.push(alpine(2, -2));
  view.sync(town);
  assert.ok(disposed);
  view.sync(blank());
  assert.equal(world.children.length, 0);
});

test('a reusable guide previews the new height and the current surface without mutating the layout', () => {
  const world = new Group(), guide = terrainGuide(world), town = { ...blank(), terrain: [hill] };
  const original = structuredClone(town), mesh = world.children[0];
  const positions = mesh.geometry.attributes.position;
  assert.equal(guide.show(town, 0, [center]), '');
  assert.ok(mesh.visible && positions.getY(4) > 0);
  const rising = guide.material.color.getHex();
  assert.equal(guide.show(town, 1, [center]), '');
  assert.notEqual(guide.material.color.getHex(), rising);
  assert.ok(guide.show(town, 1, [west]));
  assert.equal(guide.show(town, 0, [west, point(90, 0)]), '');
  assert.ok(mesh.geometry.drawRange.count <= positions.count && positions.array.every(Number.isFinite));
  assert.deepEqual(town, original);
  guide.hide();
  assert.equal(mesh.visible, false);
  for (const variant of [0, 1]) {
    const g = new Group();
    terrainBadge(g, variant, parts);
    assert.ok(batch(g).geometry.attributes.position.count > 0);
  }
});

test('a hillside supports the whole house at its centre height and recovers after erasing', () => {
  const town = { ...blank(), terrain: [hill] };
  const site = point(2.3, 0), door = point(3.1, 0);
  const height = heightAt(town, site), before = heightAt(town, door);
  assert.ok(height > before && before > 0);
  town.items.push({ ...site, type: 'house', variant: 0, yaw: Math.PI / 2 });
  assert.equal(heightAt(town, door), height);
  town.items.pop();
  assert.equal(heightAt(town, door), before);
});
