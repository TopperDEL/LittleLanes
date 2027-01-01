import test from 'node:test';
import assert from 'node:assert/strict';
import { DirectionalLight, Group, Matrix4 } from 'three';
import { blank } from '../src/map.js';
import { landscape } from '../src/land.js';
import { visibleTown } from '../src/pack-filter.js';

function setup(t) {
  globalThis.document = { createElement: () => ({}) };
  t.after(() => delete globalThis.document);
  const world = new Group();
  const land = landscape(world, new DirectionalLight());
  return { land, mesh: name => world.getObjectByName(name) };
}

function matrix(mesh) {
  const value = new Matrix4();
  mesh.getMatrixAt(0, value);
  return value;
}

test('a farm heart floats above the animal, pauses and hides with its animal or pack', t => {
  const { land, mesh } = setup(t), town = blank();
  const cow = { type: 'animal', variant: 0, x: 0, z: 0, id: town.serial++ };
  town.items.push(cow, { type: 'feeder', variant: 0, x: 0, z: 3 });
  land.rebuild(town);
  const hearts = mesh('happy-hearts'), apples = mesh('feeding-apples');
  assert.equal(hearts.count, 0);
  assert.equal(apples.count, 0);
  for (let i = 0; i < 120 && !hearts.count; i++) land.step(0.1);
  assert.equal(hearts.count, 1);
  const first = matrix(hearts), toss = matrix(apples);
  assert.equal(apples.count, 1);
  land.step(0);
  assert.deepEqual(matrix(hearts), first);
  assert.deepEqual(matrix(apples), toss);
  land.step(0.15);
  assert.ok(matrix(hearts).elements[13] > first.elements[13]);
  assert.ok(matrix(apples).elements[14] < toss.elements[14]);
  land.showAnimals(cow.id);
  assert.equal(apples.count, 0);
  assert.equal(hearts.count, 0);
  land.showAnimals();
  assert.equal(hearts.count, 1);
  land.rebuild(visibleTown(town, ['farm-animals']));
  assert.equal(mesh('happy-hearts'), undefined);
  assert.equal(mesh('feeding-apples'), undefined);
  assert.equal(land.animals.size, 0);
});

test('only a ride with both a nearby stall and a festival light attracts a cheering crowd', t => {
  const { land, mesh } = setup(t), town = blank();
  const ride = { type: 'ride', variant: 1, x: 0, z: 0, yaw: 0.3 };
  const stall = { type: 'stall', variant: 0, x: -4, z: 0 };
  const light = { type: 'fairLight', variant: 0, x: 4, z: 0 };
  for (const set of [[ride, stall], [ride, light], [stall, light], [ride, stall, { ...light, x: 8 }]]) {
    land.rebuild({ ...town, items: set });
    assert.equal(mesh('fair-visitors'), undefined);
  }
  town.items = [ride, stall, light];
  const saved = structuredClone(town);
  land.rebuild(town);
  const visitors = mesh('fair-visitors'), first = matrix(visitors);
  assert.equal(visitors.count, 1);
  assert.ok(mesh('lanterns'));
  assert.equal(mesh('happy-hearts').count, 1);
  land.step(0);
  assert.deepEqual(matrix(visitors), first);
  land.step(0.18);
  assert.ok(matrix(visitors).elements[13] > first.elements[13]);
  land.rebuild(visibleTown(town, ['fairground']));
  for (const name of ['lanterns', 'fair-visitors', 'happy-hearts']) assert.equal(mesh(name), undefined);
  land.rebuild(town);
  assert.equal(mesh('fair-visitors').count, 1);
  assert.deepEqual(town, saved);
  town.items.pop();
  land.rebuild(town);
  assert.equal(mesh('fair-visitors'), undefined);
  assert.equal(mesh('happy-hearts'), undefined);
});
