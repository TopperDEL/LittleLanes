import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { categories, defaultChoices, packs, variants, wayToys } from '../src/packs.js';
import { makeModel } from '../src/models.js';
import { batch } from '../src/land.js';
import { blank, demo, addPath, point, blocked, radius } from '../src/map.js';
import { Traffic } from '../src/traffic.js';
import { resized, DEFAULT_SIZE } from '../src/scale.js';
import { usage, usageLabel } from '../src/usage.js';

test('all five categories start with their own model and tabs index the same models as the picker', () => {
  const choices = defaultChoices();
  assert.deepEqual(Object.keys(packs), ['car', 'service', 'house', 'tree', 'play']);
  assert.deepEqual(Object.keys(categories), Object.keys(packs));
  assert.deepEqual(choices, { car: 0, service: 0, house: 0, tree: 0, play: 0 });
  choices.service = 1;
  assert.equal(defaultChoices().service, 0);
  for (const [tool, tabs] of Object.entries(packs)) {
    assert.ok(tabs.length > 0 && tabs.length <= 6);
    for (const { start, toys } of tabs) {
      assert.deepEqual(variants[tool].slice(start, start + toys.length), toys);
    }
  }
});

test('only Wege draws tracks and water, leaving the old switch id unused', () => {
  assert.deepEqual(wayToys, {
    rail: ['rail', 4, 'Gleis'], river: ['water', 0, 'Fluss'], lake: ['water', 1, 'See'],
  });
  assert.deepEqual(Object.values(variants).flat().filter(([type]) => ['rail', 'water'].includes(type)), [
    ['rail', 0, 'Personenzug'], ['rail', 1, 'Güterzug'], ['rail', 2, 'Bahnhof'], ['rail', 5, 'Güterbahnhof'],
  ]);
});

test('service tabs pair responders with their stations and leave requests to the simulation', () => {
  assert.deepEqual(packs.service.map(tab => tab.title), ['Notruf', 'Alltag', 'Eisrunde', 'Straßenpflege', 'Baustelle']);
  const toys = Object.values(variants).flat();
  assert.ok(!toys.some(([type]) => type === 'stop'));
  const cars = list => list.filter(([type]) => type === 'car').map(([, variant]) => variant);
  assert.deepEqual(cars(variants.service), [11, 12, 13, 14, 15, 16, 20, 17, 18, 19, 23, 24, 25]);
  assert.deepEqual(cars(variants.play), [26, 27, 28, 29]);
  assert.deepEqual(cars(toys).filter(v => v >= 20 && v <= 22), [20]);
  for (const [i, tab] of packs.service.slice(0, 2).entries()) {
    for (let j = 0; j < 3; j++) {
      const index = i * 3 + j;
      assert.deepEqual(tab.toys[j * 2].slice(0, 2), ['car', index + 11]);
      assert.deepEqual(tab.toys[j * 2 + 1].slice(0, 2), ['depot', index]);
    }
  }
});

test('each toy has a unique save key and fits its menu and traffic footprint', () => {
  const keys = new Set();
  for (const tabs of [...Object.values(packs), [{ toys: Object.values(wayToys) }]]) {
    for (const tab of tabs) {
      assert.ok(tab.toys.length > 0 && tab.toys.length <= 8);
      for (const [type, variant, label] of tab.toys) {
        const key = type + '/' + variant;
        assert.ok(!keys.has(key), key);
        keys.add(key);
        const mesh = batch(makeModel(type, variant));
        const bounds = new Box3().setFromObject(mesh);
        assert.ok(!bounds.isEmpty() && bounds.max.y > 0, label);
        for (const a of Object.values(mesh.geometry.attributes)) assert.ok(a.array.every(Number.isFinite), label);
        if (type === 'car') {
          assert.ok(Math.max(bounds.max.x, -bounds.min.x) <= 0.31, label);
          assert.ok(Math.max(bounds.max.z, -bounds.min.z) <= 0.58, label);
        }
        mesh.geometry.dispose();
      }
    }
  }
});

test('pack cars survive save, traffic, and a change of scale', () => {
  const town = blank();
  town.size = DEFAULT_SIZE;
  addPath(town, [point(0, 0), point(130, 0)]);
  for (const [type, variant] of Object.values(variants).flat()) {
    if (type !== 'car') continue;
    town.cars.push({ id: town.serial++, variant, x: 2 + variant * 4, z: 0 });
  }
  const saved = JSON.parse(JSON.stringify(town));
  const traffic = new Traffic(saved, saved.cars);
  traffic.update(0.1);
  const next = resized(saved, 1, traffic.cars);
  assert.deepEqual(new Traffic(next, next.cars).cars.map(c => c.variant), town.cars.map(c => c.variant));
});

test('animals can be placed close together without overlapping', () => {
  const pair = [{ type: 'animal', x: 0, z: 0 }];
  assert.ok(blocked({ type: 'animal', x: 1, z: 0 }, pair));
  assert.ok(!blocked({ type: 'animal', x: 2 * radius('animal') + 0.01, z: 0 }, pair));
});

test('usage counts actual road metres once, plus static objects and cars separately', () => {
  const town = { ...demo(), size: DEFAULT_SIZE };
  assert.equal(usageLabel(town), '3,07 m Straße   ·   46 Objekte   ·   8 Autos');
  const next = resized(town, 1);
  next.edges.forEach(edge => { edge.lanes = 3; });
  assert.ok(Math.abs(usage(next).road - usage(town).road) < 1e-8);
  assert.deepEqual(usage(blank()), { road: 0, objects: 0, cars: 0 });
});

test('both ends of a runway stay clear of buildings in any placement order', () => {
  for (const yaw of [0, Math.PI / 2, -0.56]) {
    const strip = { type: 'airfield', yaw, x: 10, z: 15 };
    for (const d of [-5.5, 5.5]) {
      const tower = { type: 'airport', x: 10 + Math.sin(yaw) * d, z: 15 + Math.cos(yaw) * d };
      assert.ok(blocked(tower, [strip]));
      assert.ok(blocked(strip, [tower]));
      assert.ok(!blocked({ ...tower, x: 10 + 6 * Math.cos(yaw), z: 15 - 6 * Math.sin(yaw) }, [strip]));
    }
  }
});

test('the town panel flags parked cars after removing a road', () => {
  assert.match(usageLabel(demo(), 3), /3 von 8 unterwegs/);
});
