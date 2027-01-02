import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Group } from 'three';
import { appearance } from '../src/appearance.js';
import { alpineLife } from '../src/alpine.js';
import { batch } from '../src/land.js';
import { blank } from '../src/map.js';
import { celebrations } from '../src/celebrations.js';
import { needView } from '../src/need-view.js';
import { parts } from '../src/models.js';
import { stationView } from '../src/station-view.js';
import { winterView } from '../src/winter.js';

function colour(mesh, index) {
  const value = new Color();
  assert.ok(mesh.count > index);
  mesh.getColorAt(index, value);
  return value.getHex();
}

function colours(mesh) {
  const attr = mesh.geometry.attributes.color, value = new Color(), out = new Set();
  for (let i = 0; i < attr.count; i += 3) out.add(value.fromBufferAttribute(attr, i).getHex());
  return out;
}

const tones = new Set(Array.from({ length: 256 }, (_, i) => appearance(i).skin));
const faces = mesh => [...colours(mesh)].filter(c => tones.has(c));
const station = x => ({ type: 'rail', variant: 2, x, z: -1.85, yaw: 0 });

test('the same passengers get on, appear in the coach windows and walk off at the next station', () => {
  const world = new Group(), view = stationView(world, batch, parts, 0.1);
  const items = [station(0), station(12)], mesh = name => world.getObjectByName(name);
  const train = { variant: 0, passengers: 0, cars: [{}, { x: 0, z: 0, yaw: 0 }, { x: 1.35, z: 0, yaw: 0 }],
    visit: { station: items[0], progress: 0 } };
  const rail = { trains: [train], time: 0 };
  view.sync({ items });
  view.step(rail);
  const passengers = [0, 1, 2].map(i => [colour(mesh('traveller-' + i), 0), colour(mesh('jacket'), i)]);
  assert.equal(new Set(passengers.map(p => p[0])).size, 3);
  assert.equal(new Set(passengers.map(p => p[1])).size, 3);
  train.visit.progress = 0.4;
  view.step(rail);
  assert.equal(colour(mesh('traveller-0'), 0), passengers[0][0]);
  train.visit = null;
  train.passengers = 3;
  rail.time = 6;
  view.step(rail);
  assert.notEqual(colour(mesh('traveller-0'), 0), passengers[0][0], 'another group waits');
  const seated = () => passengers.map((_, i) => [colour(mesh('seated'), i), colour(mesh('seatedJacket'), i)]);
  assert.deepEqual(seated(), passengers);
  view.sync({ items: structuredClone(items) });
  view.step(rail);
  assert.deepEqual(seated(), passengers);
  train.visit = { station: items[1], progress: 0.2 };
  view.step(rail);
  // One queue at each station plus the group leaving the train.
  const leaving = passengers.map((_, i) => [colour(mesh('traveller-' + i), 2), colour(mesh('jacket'), 4 + 2 * i)]);
  assert.deepEqual(leaving, passengers);
});

test('busy platforms vary all eight skin tones and hairstyles while sharing instance buffers', () => {
  const world = new Group(), view = stationView(world, batch, parts, 0.1);
  view.sync({ items: Array.from({ length: 24 }, (_, i) => station(4 * i)) });
  const layers = world.getObjectByName('station-life').children;
  const palette = pattern => new Set(layers.filter(m => pattern.test(m.name)).flatMap(m =>
    Array.from({ length: m.count }, (_, i) => colour(m, i))));
  assert.deepEqual(palette(/^traveller-/), tones);
  assert.equal(palette(/^jacket$/).size, 16);
  assert.equal(layers.filter(m => m.name.startsWith('hair-')).length, 8);
  assert.ok(layers.length <= 16);
  view.sync(blank());
  assert.equal(layers.length, 0);
});

test('mountain hikers, sled riders and fairground crowds have distinct looks, stable across edits', () => {
  for (const [view, type, variant, name] of [
    [alpineLife, 'alpine', 1, 'hiker'], [winterView, 'winter', 0, 'winter-rider'],
    [celebrations, 'ride', 0, 'fair-visitors'],
  ]) {
    const world = new Group(), scene = view(world, batch, parts), town = blank();
    for (let id = 1; id <= 16; id++) {
      const x = id * 16;
      town.items.push({ type, id, variant, x, z: 0 });
      if (type === 'ride') town.items.push({ type: 'stall', x: x - 4, z: 0 }, { type: 'fairLight', x: x + 4, z: 0 });
    }
    const saved = structuredClone(town);
    scene.sync(town, 0);
    const actors = world.getObjectsByProperty('name', name);
    assert.deepEqual(new Set(actors.flatMap(faces)), tones, name);
    const geometry = actors.map(m => m.geometry);
    scene.sync(structuredClone(town), 0);
    assert.ok(world.getObjectsByProperty('name', name).every((m, i) => m.geometry === geometry[i]));
    assert.deepEqual(town, saved);
    scene.sync(blank(), 0);
    assert.equal(world.getObjectByName(name), undefined);
  }
});

test('the bus and ice cream queues see new faces for new requests, never during the same wait', () => {
  for (const [variant, name] of [[5, 'curb-bus'], [9, 'curb-ice']]) {
    const world = new Group(), view = needView(world, batch, parts), seen = new Set();
    for (let i = 0; i < 16; i++) {
      const job = Object.freeze({ id: 1, variant, curb: true, need: true, x: 0, z: 0, y: 0, yaw: 0 });
      const jobs = new Map([[job.id, job]]);
      view.step(0.1, jobs);
      const original = world.getObjectByName(name);
      const [tone] = faces(original);
      assert.ok(tone);
      seen.add(tone);
      view.step(1, jobs);
      assert.equal(world.getObjectByName(name), original);
      view.step(0);
      view.step(0, jobs);
      assert.deepEqual(colours(world.getObjectByName(name)), colours(original));
      view.step(0);
    }
    assert.deepEqual(seen, tones);
  }
});
