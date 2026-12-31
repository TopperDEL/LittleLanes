import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, DirectionalLight, HemisphereLight } from 'three';
import { blank, radius } from '../src/map.js';
import { garlands, fitsGarland, addGarland, removeToy } from '../src/garlands.js';
import { resized, metres } from '../src/scale.js';
import { batch, landscape } from '../src/land.js';
import { makeModel } from '../src/models.js';
import { variants } from '../src/packs.js';

test('a garland is one edit with two plots and no partial or cross-pair deletion', () => {
  const town = { ...blank(), size: 35, evening: true };
  const a = { x: 0, z: 0 };
  assert.equal(fitsGarland(a, { x: 0, z: 2 }), true);
  assert.equal(fitsGarland(a, { x: 0, z: 12 }), true);
  assert.equal(addGarland(town, a, { x: 0, z: 1.99 }), false);
  assert.equal(addGarland(town, a, { x: 0, z: 12.01 }), false);
  assert.equal(town.items.length, 0);
  assert.equal(town.serial, 1);
  assert.ok(addGarland(town, a, { x: 4, z: 3 }));
  assert.ok(addGarland(town, { x: 8, z: 3 }, { x: 12, z: 3 }));
  const scaled = resized(town, 1);
  assert.equal(scaled.evening, true);
  assert.equal(garlands(scaled.items).size, 2);
  assert.ok(Math.abs(scaled.items[1].x * metres(scaled) - 4 * metres(town)) < 1e-8);
  removeToy(scaled, 1);
  assert.deepEqual(scaled.items.map(i => i.pair), [2, 2]);
  assert.equal(town.items.length, 4);
  town.items.length = 199;
  assert.equal(addGarland(town, a, { x: 5, z: 0 }), false);
  assert.equal(town.items.length, 199);
});

test('lighting toggles without rebuilding models, changing light direction or leaking into the next city', t => {
  globalThis.document = { createElement: () => ({}) };
  t.after(() => delete globalThis.document);
  const world = new Group();
  const sun = new DirectionalLight(0xffefd7, 2.24), sky = new HemisphereLight(0xfffaff, 0xd1d3da, 1.94);
  world.add(sun, sky);
  const land = landscape(world, sun);
  const town = blank();
  town.items.push({ type: 'house', variant: 0, x: -3, z: 0, yaw: 0.6 });
  addGarland(town, { x: 0, z: 0 }, { x: 4, z: 3 });
  land.rebuild(town);
  const windows = world.getObjectByName('windows');
  const bulbs = world.getObjectByName('lanterns');
  const pools = world.getObjectByName('pools');
  const direction = sun.position.clone().sub(sun.target.position).normalize();
  const colors = [sun.color.clone(), sky.color.clone(), sky.groundColor.clone()];
  for (const mesh of [windows, bulbs, pools]) assert.ok(land.materials.includes(mesh.material));
  assert.equal(pools.material.visible, false);
  assert.equal(windows.material.emissive.getHex(), 0);
  const pos = bulbs.geometry.attributes.position;
  // Diagonal span, centered around x=2,z=1.5, with a sag below both posts.
  assert.ok(Array.from({ length: pos.count }, (_, i) => i).some(i =>
    pos.getY(i) < 2.1 && Math.hypot(pos.getX(i) - 2, pos.getZ(i) - 1.5) < 0.4));
  land.rebuild({ ...town, evening: true });
  assert.equal(pools.material.visible, true);
  assert.ok(windows.material.emissive.r > 0.8);
  assert.equal(bulbs, world.getObjectByName('lanterns'));
  assert.ok(sun.position.clone().sub(sun.target.position).normalize().distanceTo(direction) < 1e-6);
  assert.ok(sun.intensity < 2.24 && sky.intensity < 1.94);
  land.rebuild(blank());
  assert.deepEqual([sun.color, sky.color, sky.groundColor], colors);
  assert.equal(sun.intensity, 2.24);
  assert.equal(sky.intensity, 1.94);
  for (const name of ['lanterns', 'pools', 'windows']) assert.equal(world.getObjectByName(name), undefined);
});

test('night market and forest models fit their plots and stand on the floor', () => {
  const toys = [...variants.house, ...variants.tree].filter(([type]) =>
    ['lightPost', 'nightMarket', 'woodland'].includes(type));
  assert.equal(toys.length, 14);
  for (const [type, variant, label] of toys) {
    const mesh = batch(makeModel(type, variant));
    const pos = mesh.geometry.attributes.position;
    let min = Infinity;
    for (let i = 0; i < pos.count; i++) {
      assert.ok(Math.hypot(pos.getX(i), pos.getZ(i)) <= radius(type), label);
      min = Math.min(min, pos.getY(i));
    }
    assert.ok(Math.abs(min) < 0.002, label);
    mesh.geometry.dispose();
  }
});
