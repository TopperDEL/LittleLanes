import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3 } from 'three';
import { blank, point } from '../src/map.js';
import { addMeadow, hitMeadow, meadowGuide, meadowView, validMeadows } from '../src/meadow.js';
import { SEASON_SECONDS } from '../src/seasons.js';

const tap = point(0, 0), west = point(-8, 0), east = point(8, 0);

test('a tap and a curved drag are independent strokes underneath existing infrastructure', () => {
  const town = {
    ...blank(), items: [{ type: 'house', ...tap }],
    nodes: [{ ...west, id: 1 }, { ...east, id: 2 }], edges: [{ a: 1, b: 2 }],
    rails: [{ points: [tap, east] }], water: [{ kind: 'river', points: [west, tap] }],
  };
  const old = structuredClone(town);
  const samples = Array.from({ length: 401 }, (_, i) => point(-8 + 16 * i / 400, 0));
  assert.equal(addMeadow(town, [...samples, point(8, 12)]), '');
  assert.deepEqual(town.meadows[0].points, [west, east, point(8, 12)]);
  assert.equal(hitMeadow(town, point(2, 1)), 0);
  assert.equal(hitMeadow(town, point(8, 9)), 0);
  assert.equal(hitMeadow(town, point(2, 9)), -1);
  assert.equal(addMeadow(town, [{ ...tap, y: 7 }, point(0.1, 0.02)]), '');
  assert.deepEqual(town.meadows[1].points, [tap]);
  assert.equal(hitMeadow(town, tap), 1);
  town.meadows.splice(1, 1);
  assert.equal(hitMeadow(town, tap), 0);
  delete town.meadows;
  assert.equal(hitMeadow(town, tap), -1);
  assert.deepEqual(town, old);
});

test('missing meadow data is compatible, malformed and oversized strokes are rejected atomically', () => {
  assert.ok(validMeadows(blank()));
  assert.ok(validMeadows({ meadows: [] }));
  const stroke = { r: 3.2, points: [tap] };
  for (const meadows of [null, {}, [null], [[]], Array(129).fill(stroke),
    [{ r: 3.2, points: [] }], [{ r: 3.2, points: [null] }], [{ r: 3.2, points: [point(Infinity, 0)] }],
    [{ r: 3.2, points: [point(0, 1e6)] }], [{ ...stroke, r: 0 }], [{ ...stroke, r: 100 }],
    [{ ...stroke, r: NaN }], [{ ...stroke, points: Array(257).fill(tap) }]]) {
    assert.equal(validMeadows({ meadows }), false);
  }
  const town = blank();
  for (const path of [null, [], [null], [point(0, NaN)], [west, point(5000, 0)]]) {
    assert.ok(addMeadow(town, path));
    assert.deepEqual(town, blank());
  }
  town.meadows = Array(128).fill(stroke);
  assert.ok(addMeadow(town, [tap]));
  assert.equal(town.meadows.length, 128);
});

test('live brush reuses one buffer for single stamps, bends and backtracking below the road plane', () => {
  const world = new Group(), guide = meadowGuide(world);
  const mesh = world.getObjectByName('meadow-guide'), { position } = mesh.geometry.attributes;
  assert.equal(mesh.visible, false);
  for (const samples of [[tap], [tap, tap], [west, east, point(9, -4)], [west, east, west]]) {
    guide.show(samples);
    assert.ok(mesh.visible);
    assert.equal(mesh.geometry.attributes.position, position);
    assert.equal(guide.material.depthWrite, false);
    const count = mesh.geometry.drawRange.count;
    assert.ok(count && count <= position.count);
    for (let i = 0; i < count; i++) assert.ok(position.getY(i) < 0);
  }
  guide.hide();
  assert.equal(mesh.visible, false);
});

test('one turf mesh and a bounded flower batch stay underneath opaque toys and transparent streets', () => {
  const town = blank(), world = new Group(), view = meadowView(world);
  for (let i = 0; i < 128; i++) assert.equal(addMeadow(town, [point(i * 500, -5), point(i * 500, 5)]), '');
  const save = structuredClone(town);
  view.sync(town);
  const patch = world.getObjectByName('meadow'), flowers = world.getObjectByName('meadow-flowers');
  assert.equal(world.children.length, 2);
  assert.ok(view.materials.includes(patch.material) && view.materials.includes(flowers.material));
  assert.ok(patch.renderOrder < flowers.renderOrder && flowers.renderOrder < -3);
  assert.equal(patch.material.depthWrite, false);
  assert.equal(flowers.material.depthWrite, false);
  const { position, normal } = patch.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    assert.ok(position.getY(i) < 0);
    assert.ok(normal.getY(i) > 0);
  }
  const frame = season => view.step(SEASON_SECONDS * season);
  frame(0.75);
  const autumn = patch.material.color.clone();
  assert.equal(flowers.visible, false);
  frame(1.5);
  assert.ok(patch.material.color.b > autumn.b);
  assert.equal(flowers.visible, false);
  frame(2.1);
  const early = flowers.instanceMatrix.array.slice();
  frame(2.7);
  assert.ok(flowers.visible && flowers.count > 0 && flowers.count <= 512);
  assert.notDeepEqual(early, flowers.instanceMatrix.array);
  const matrix = new Matrix4(), p = new Vector3();
  for (let i = 0; i < flowers.count; i++) {
    flowers.getMatrixAt(i, matrix);
    p.setFromMatrixPosition(matrix);
    assert.ok(p.y < 0 && p.y > position.getY(0));
    assert.ok(hitMeadow(town, p) >= 0);
  }
  frame(3.9);
  assert.equal(flowers.visible, false);
  assert.ok(patch.material.color.g > patch.material.color.r);
  frame(4.75);
  assert.ok(patch.material.color.equals(autumn));
  assert.deepEqual(town, save);
  view.sync({ ...save, items: [{ ...tap, type: 'tree' }] });
  assert.equal(world.getObjectByName('meadow'), patch);
  let disposed = 0;
  for (const obj of [patch.geometry, flowers.geometry, flowers]) obj.addEventListener('dispose', () => disposed++);
  view.sync(blank());
  assert.equal(world.children.length, 0);
  assert.equal(disposed, 3);
});
