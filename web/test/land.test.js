import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, addPath, point } from '../src/map.js';
import { roadTiles } from '../src/land.js';

test('distant roads keep their detail without allocating the empty ground between them', () => {
  const town = blank();
  addPath(town, [point(2, 4), point(6, 4)]);
  addPath(town, [point(8002, 4), point(8006, 4)]);
  const { tiles, size, pitch, gutter } = roadTiles(town);
  assert.equal(tiles.length, 2);
  assert.ok((pitch - 2 * gutter) / size > 112);
});

test('wide diagonal streets cover both verges across tile seams in a bounded atlas', () => {
  const town = blank();
  addPath(town, [point(-650, -650), point(650, 650)], { lanes: 3 });
  const { tiles, size, columns, rows, pitch } = roadTiles(town);
  assert.ok(columns * pitch <= 4096 && rows * pitch <= 4096);
  for (let x = -650; x <= 650; x++) {
    for (const d of [-1.95, 0, 1.95]) {
      assert.ok(tiles.some((t) => t.x <= x + d && x + d < t.x + size && t.z <= x - d && x - d < t.z + size));
    }
  }
});

import { DirectionalLight, Group } from 'three';
import { landscape } from '../src/land.js';

test('aircraft follow runway orientation, survive edits, and disappear with their runway', (t) => {
  globalThis.document = { createElement: () => ({}) };
  t.after(() => delete globalThis.document);
  const world = new Group();
  const land = landscape(world, new DirectionalLight());
  const town = blank();
  town.items.push({ type: 'airfield', id: 1, x: 4, z: 2, variant: 0, yaw: Math.PI / 2 });
  land.rebuild(town);
  const plane = world.getObjectByName('aircraft');
  assert.equal(plane.parent.rotation.y, Math.PI / 2);
  assert.equal(plane.position.y, 0.06);
  land.step(7);
  assert.ok(plane.position.y > 3);
  const previous = plane.position.clone();
  town.items.push({ type: 'airport', variant: 1, x: 16, z: 2 });
  land.rebuild(town);
  assert.deepEqual(world.getObjectByName('aircraft').position, previous);
  town.items.shift();
  land.rebuild(town);
  assert.equal(world.getObjectByName('aircraft'), undefined);
});

test('all fairground rides turn, and cabins stay level on a rotated wheel', (t) => {
  globalThis.document = { createElement: () => ({}) };
  t.after(() => delete globalThis.document);
  const world = new Group();
  const land = landscape(world, new DirectionalLight());
  const town = blank();
  for (const variant of [0, 1, 2]) town.items.push({ type: 'ride', variant, x: variant * 5, z: 0, yaw: 0.7 });
  land.rebuild(town);
  const motors = world.getObjectsByProperty('name', 'motor');
  assert.equal(motors.length, 3);
  assert.equal(motors[0].children.length, 8);
  land.step(3);
  world.updateMatrixWorld(true);
  assert.ok(motors[0].rotation.z > 0);
  assert.ok(motors[1].rotation.y > 0 && motors[2].rotation.y < 0);
  for (const cabin of motors[0].children) assert.ok(Math.abs(cabin.matrixWorld.elements[5] - 1) < 1e-6);
  land.rebuild(blank());
  assert.equal(world.getObjectByName('motor'), undefined);
});

test('the playground swings around the overhead pivot and stops on pause', (t) => {
  globalThis.document = { createElement: () => ({}) };
  t.after(() => delete globalThis.document);
  const world = new Group();
  const land = landscape(world, new DirectionalLight());
  const town = blank();
  town.items.push({ type: 'park', variant: 4, x: 0, z: 0, yaw: 0.7 });
  land.rebuild(town);
  const seats = world.getObjectByName('seats');
  assert.ok(seats.position.y > 2);
  land.step(0.5);
  const angle = seats.rotation.x;
  assert.ok(angle > 0.3);
  land.step(0);
  assert.equal(seats.rotation.x, angle);
  land.step(1.5);
  assert.ok(seats.rotation.x < 0);
});

test('each delivery raises one level from the floor and the crane turns', (t) => {
  globalThis.document = { createElement: () => ({}) };
  t.after(() => delete globalThis.document);
  const world = new Group();
  const land = landscape(world, new DirectionalLight());
  const town = blank();
  const plot = { type: 'depot', id: 8, variant: 12, x: 2, z: 3, yaw: 0.1, supply: { x: 16, z: 4 } };
  town.items.push(plot, { type: 'construction', variant: 0, x: 6, z: 3 });
  land.rebuild(town);
  const stock = world.getObjectByName('construction-supply');
  assert.ok(stock.visible && stock.position.x === 16 && stock.position.z === 4);
  const sites = new Map([[8, plot]]);
  const floors = [1, 2, 3].map(i => world.getObjectByName('level' + i));
  assert.ok(floors.every(floor => !floor.visible));
  for (let level = 1; level <= 3; level++) {
    plot.level = level;
    land.step(0.2, null, sites);
    assert.equal(floors.filter(f => f.visible).length, level);
    assert.equal(stock.visible, level < 3);
    assert.ok(floors[level - 1].scale.y < 1);
    land.step(0.6, null, sites);
    assert.equal(floors[level - 1].scale.y, 1);
  }
  assert.ok(world.getObjectByName('crane').rotation.y > 0);
});
