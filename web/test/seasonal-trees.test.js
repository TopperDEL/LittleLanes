import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Group, Matrix4, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';
import { SEASON_SECONDS } from '../src/seasons.js';
import { seasonalTrees } from '../src/seasonal-trees.js';

const tree = (variant, x = 0, z = 0) => ({ type: 'tree', variant, x, z });
function forest(items) {
  const world = new Group(), view = seasonalTrees(world, batch, parts);
  const mesh = name => world.getObjectByName('tree-' + name);
  const count = name => mesh(name)?.count ?? 0;
  const matrix = (name, i = 0) => {
    const m = new Matrix4();
    assert.ok(count(name) > i, name);
    mesh(name).getMatrixAt(i, m);
    return m;
  };
  const pos = (name, i) => new Vector3().setFromMatrixPosition(matrix(name, i));
  const step = phase => view.step(phase * SEASON_SECONDS);
  view.sync({ items });
  return { world, step, sync: view.sync, mesh, count, matrix, pos };
}

test('deciduous crowns change colour and shed leaves from the tree down to the ground', () => {
  const { step, mesh, count, pos, matrix } = forest([tree(0), tree(1, 7), tree(4, -5)]);
  const colour = () => {
    const c = new Color();
    mesh('crowns').getColorAt(0, c);
    return c;
  };
  const start = colour(), size = matrix('crowns').elements[5];
  assert.equal(count('crowns'), 1);
  step(0.01);
  const air = pos('leaves');
  assert.ok(air.y > 1 && Math.hypot(air.x, air.z) < 0.6);
  step(0.04);
  const lower = pos('leaves');
  assert.ok(air.y > lower.y && lower.y > 0 && lower.x !== air.x);
  step(0.55);
  assert.ok(colour().r > start.r && colour().g < start.g);
  assert.ok(matrix('crowns').elements[5] < size);
  assert.ok(pos('leaves').y < 0.05 && count('leaves') > 1);
  step(0.96);
  assert.equal(count('crowns'), 0);
  assert.ok(count('leaves') > 0);
  step(1.08);
  const dusting = matrix('snow').elements[5];
  step(1.3);
  assert.ok(matrix('snow').elements[5] > dusting);
  assert.equal(count('leaves'), 0);
  assert.equal(count('snow'), 6);
  assert.equal(pos('snow').x, 7);
  assert.equal(pos('snow', 3).x, -5);
});

test('winter branches blossom, then grow a full green crown again. No annual state enters the saved city', () => {
  const items = [0, 1, 2, 3, 4].map(v => tree(v, v * 3, v));
  const before = structuredClone(items);
  const { world, step, mesh, count, matrix, sync } = forest(items);
  const wood = mesh('wood'), summer = matrix('crowns');
  step(1);
  assert.equal(count('snow'), 0);
  step(1.5);
  assert.ok(count('snow') > 0);
  assert.equal(count('crowns'), 0);
  assert.equal(count('blossoms'), 0);
  assert.equal(mesh('wood'), wood);
  step(2.33);
  assert.equal(count('snow'), 0);
  assert.equal(count('crowns'), 3);
  assert.ok(count('blossoms') >= 3);
  assert.ok(matrix('crowns').elements[5] < summer.elements[5]);
  assert.ok(world.children.every(o => o.geometry.attributes.position.array.every(Number.isFinite)));
  sync({ items: structuredClone(items) });
  assert.equal(mesh('wood'), wood);
  step(3.3);
  assert.deepEqual(matrix('crowns'), summer);
  assert.equal(count('blossoms'), 0);
  const rev = mesh('crowns').instanceMatrix.version;
  step(3.7);
  assert.equal(mesh('crowns').instanceMatrix.version, rev);
  step(4.5);
  assert.ok(count('leaves') > 0);
  assert.deepEqual(items, before);
});

test('seasonal layers follow tree edits, yaw, altitude and erase, with a bounded leaf budget', () => {
  const { step, mesh, pos, matrix, count, sync, world } = forest(Array.from({ length: 200 }, (_, i) => tree(0, i)));
  step(0.92);
  assert.ok(count('leaves') > 0 && count('leaves') <= 600);
  assert.ok(world.children.length <= 5);
  sync({ items: [{ ...tree(2, 4, 2), yaw: Math.PI / 2 }], terrain: [{ x: 4, z: 2, r: 5, h: 2 }] });
  step(3.2);
  assert.ok(Math.abs(pos('crowns').y - 3.33) < 1e-5);
  assert.equal(pos('crowns').x, 4);
  assert.equal(pos('crowns').z, 2);
  assert.ok(Math.abs(matrix('crowns').elements[0]) < 1e-5);
  step(0.5);
  sync({ items: [] });
  assert.equal(mesh('wood'), undefined);
  assert.ok(world.children.every(o => !o.visible && !o.count));
});
