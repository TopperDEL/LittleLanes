import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Raycaster, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';
import { distance, point } from '../src/map.js';
import { lakeFrom, WATER_BANK, waterGap } from '../src/water.js';
import { waterView } from '../src/water-view.js';

const river = (...points) => ({ kind: 'river', points });
const lake = (x, z, r) => ({ kind: 'lake', points: lakeFrom(point(x, z), point(x + r, z)) });
function setup(...water) {
  const world = new Group();
  const view = waterView(world, batch, parts);
  const town = { water };
  view.sync(town);
  world.updateMatrixWorld(true);
  const root = world.getObjectByName('water');
  const sheet = world.getObjectByName('water-surface');
  const waves = world.getObjectByName('ripples');
  const height = (x, z) => new Raycaster(new Vector3(x, 2, z), new Vector3(0, -1, 0))
    .intersectObject(sheet)[0]?.point.y;
  function location(i) {
    const m = new Matrix4();
    waves.getMatrixAt(i, m);
    return new Vector3().setFromMatrixPosition(m);
  }
  return { view, town, root, sheet, waves, height, location };
}

test('round river caps and bends stay inside the permitted bank width', () => {
  const shape = river(point(0, 0), point(5, 0), point(5, -4));
  const { sheet, height } = setup(shape);
  assert.ok(height(-0.88, 0) > 0);
  assert.ok(height(5.62, 0.62) > 0);
  assert.ok(height(5, -4.92) > 0);
  assert.equal(height(5, -5.2), undefined);
  const pos = sheet.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const p = point(pos.getX(i), pos.getZ(i));
    assert.ok(waterGap(shape, p) <= WATER_BANK + 1e-6);
  }
});

test('overlapping surfaces cover the banks at confluences without adding draw calls', () => {
  const { root, sheet, height, view, waves } = setup(
    river(point(-8, 0), point(0, 0)), river(point(-5, 0), point(-5, 5)), lake(0, 0, 3), lake(2, 0, 2),
  );
  assert.equal(root.children.length, 3);
  assert.ok(view.materials.includes(sheet.material));
  assert.ok(view.materials.includes(waves.material));
  const deep = height(-6.3, 0);
  for (let i = 0; i <= 90; i++) assert.ok(Math.abs(height(-6.3 + i * 0.1, 0) - deep) < 1e-6);
  assert.ok(Math.abs(height(-5, 1.07) - deep) < 1e-6);
  assert.ok(height(4.09, 0) < deep);
});

test('a concave lake keeps its dry inlet and still water has gentle motion', () => {
  const shore = [[0, 0], [0, 7], [2, 7], [2, 2], [6, 2], [6, 7], [9, 7], [9, 0]];
  const shape = { kind: 'lake', points: shore.map(([x, z]) => point(x, z)) };
  const { height, waves, location, view } = setup(shape);
  assert.equal(height(4, 4), undefined);
  assert.ok(height(1, 5) > 0 && height(7, 5) > 0);
  const start = location(0);
  view.step(1);
  assert.ok(distance(start, location(0)) > 0);
  for (let i = 0; i < waves.count; i++) assert.equal(waterGap(shape, location(i)), 0);
});

test('the current follows the drawing direction and passes smoothly around corners', () => {
  for (const dir of [-1, 1]) {
    const shape = river(point(0, 0), point(3 * dir, 0), point(3 * dir, 5));
    const { waves, location, view } = setup(shape);
    const start = location(0);
    view.step(0);
    assert.deepEqual(location(0), start);
    view.step(1);
    assert.ok((location(0).x - start.x) * dir > 0.6);
    let last = location(0);
    for (let frame = 0; frame < 240; frame++) {
      view.step(1 / 60);
      assert.ok(distance(last, location(0)) < 0.05);
      last = location(0);
      for (let i = 0; i < waves.count; i++) assert.equal(waterGap(shape, location(i)), 0);
    }
    assert.ok(last.z > 1);
  }
});

test('a redraw reuses unchanged meshes, disposes old buffers and supports towns without water', () => {
  const { root, town, sheet, view, waves } = setup(lake(2, 1, 2));
  const saved = structuredClone(town);
  let disposed = 0;
  sheet.geometry.addEventListener('dispose', () => disposed++);
  waves.addEventListener('dispose', () => disposed++);
  view.sync(structuredClone(town));
  assert.equal(disposed, 0);
  assert.equal(root.getObjectByName('water-surface'), sheet);
  view.sync({});
  view.step(1);
  assert.equal(disposed, 2);
  assert.equal(root.children.length, 0);
  assert.deepEqual(town, saved);
});
