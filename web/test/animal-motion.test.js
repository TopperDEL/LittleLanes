import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, DirectionalLight, Group, Matrix4, ShaderLib, Vector3 } from 'three';
import { blank, radius } from '../src/map.js';
import { batch, landscape } from '../src/land.js';
import { makeModel } from '../src/models.js';
import { Wildlife } from '../src/wildlife.js';
import { animalRig } from '../src/animal-view.js';

function setup(type, variant) {
  const town = blank(), wildlife = new Wildlife();
  town.items.push({ type, variant, id: 1, x: 0, z: 0, yaw: 0 });
  wildlife.sync(town);
  const rig = animalRig(makeModel(type, variant), batch);
  const data = new Float32Array(rig.count * 16);
  function pose() {
    rig.pose(wildlife.actors.get(1), data, 0);
    return rig.joints;
  }
  return { town, wildlife, rig, pose, data };
}

test('the smaller herd fits its plots and retains the scale hierarchy next to a car', () => {
  const size = (type, variant) => new Box3().setFromObject(makeModel(type, variant)).getSize(new Vector3());
  const car = size('car', 0), cow = size('animal', 0), dog = size('animal', 4), rabbit = size('animal', 5);
  assert.ok(cow.z < car.z && cow.y > car.y);
  assert.ok(rabbit.z < dog.z && dog.y < car.y);
  assert.ok(size('feeder', 0).y < car.y);
  assert.ok(size('woodland', 2).y < size('woodland', 1).y);
  for (const [type, variant] of [['woodland', 6], ['woodland', 7], ['dig', 2]]) {
    assert.equal(makeModel(type, variant).scale.x, 1);
    assert.ok(radius(type, variant) > radius('animal'));
  }
});

test('every species binds real vertices to its moving parts, including nested ears', () => {
  for (const type of ['animal', 'woodland', 'dig']) {
    for (let i = type === 'dig' ? 3 : 0; i < 6; i++) {
      const { rig, pose, data, wildlife } = setup(type, i);
      const parts = new Set(rig.geometry.attributes.animalPart.array);
      assert.equal(parts.size, rig.count);
      const joints = pose();
      const snapshots = data.slice();
      for (let frame = 0; frame < 60; frame++) {
        wildlife.step(0.1);
        pose();
        assert.ok(data.every(Number.isFinite));
        if (joints.earL) {
          const pivot = new Vector3().setFromMatrixPosition(joints.earL.rest);
          const hinged = pivot.clone().applyMatrix4(joints.earL.matrix);
          assert.ok(hinged.distanceTo(pivot.applyMatrix4(joints.head.matrix)) < 1e-6);
        }
      }
      assert.notDeepEqual(data, snapshots);
      if (type !== 'woodland' || i < 4) assert.ok(joints.hindL && joints.hindR && joints.head);
    }
  }
});

test('the dog trots in diagonal pairs and resets its legs when no longer walking', () => {
  const { wildlife, pose } = setup('animal', 4);
  const p = wildlife.poses.get(1);
  for (let i = 0; i < 300 && !(p.weight === 1 && Math.abs(Math.sin(p.cycle * Math.PI * 2)) > 0.6); i++)
    wildlife.step(1 / 60);
  const { foreL, foreR, hindR, tail } = pose();
  assert.ok(foreL.rotation.x * foreR.rotation.x < -0.07);
  assert.ok(Math.abs(foreL.rotation.x - hindR.rotation.x) < 1e-6);
  for (let i = 0; i < 400 && p.weight; i++) wildlife.step(1 / 60);
  pose();
  assert.equal(Math.abs(foreL.rotation.x), 0);
  const wag = tail.rotation.z;
  wildlife.step(0.05);
  pose();
  assert.notEqual(tail.rotation.z, wag);
});

test('a short hoof and a long dinosaur foot roll over their soles without sinking or floating', () => {
  for (const [type, variant] of [['animal', 0], ['dig', 5]]) {
    const { wildlife, rig, pose } = setup(type, variant);
    const { position, animalPart } = rig.geometry.attributes;
    const { hindL, hindR } = rig.joints;
    const soles = [];
    for (let i = 0; i < position.count; i++) {
      const leg = [hindL, hindR].find(j => j.index === animalPart.getX(i));
      if (leg && position.getY(i) < 1e-5) soles.push({ leg, point: new Vector3().fromBufferAttribute(position, i) });
    }
    assert.ok(soles.length);
    const v = new Vector3(), p = wildlife.poses.get(1);
    let steps = 0;
    for (let i = 0; i < 250; i++) {
      wildlife.step(1 / 60);
      if (p.weight !== 1) continue;
      pose();
      const roll = new Matrix4().makeRotationZ(p.roll);
      let bottom = Infinity;
      for (const { leg, point } of soles) {
        v.copy(point).applyMatrix4(leg.matrix).applyMatrix4(roll);
        bottom = Math.min(bottom, v.y + p.y);
      }
      assert.ok(Math.abs(bottom) < 0.005);
      steps++;
    }
    assert.ok(steps > 5);
  }
});

test('a pony looks into its turn, then lowers its head at the trough and stops eating if it moves', () => {
  const { town, wildlife, pose } = setup('animal', 1);
  const feeder = { type: 'feeder', variant: 0, x: 3, z: 0 };
  town.items.push(feeder);
  wildlife.sync(town);
  const actor = wildlife.actors.get(1);
  for (let i = 0; i < 180 && actor.pose.turn < 0.8; i++) wildlife.step(1 / 60);
  assert.ok(actor.pose.turn >= 0.8 && pose().head.rotation.y > 0.15);
  assert.equal(actor.pose.x, 0);
  for (let i = 0; i < 160 && !actor.heart; i++) wildlife.step(0.05);
  assert.ok(actor.heart);
  wildlife.step(0.25);
  wildlife.step(0.25);
  assert.ok(pose().head.rotation.x > 0.7);
  wildlife.sync({ ...town, items: [town.items[0], { ...feeder, x: -3 }] });
  assert.ok(!wildlife.actors.get(1).heart);
  assert.ok(pose().head.rotation.x < 0.2);
});

test('bounds lift the paws and settle before the next leap, also across edits and pauses', () => {
  for (const [type, variant] of [['animal', 5], ['woodland', 3]]) {
    const { town, wildlife, pose, data } = setup(type, variant);
    const p = wildlife.poses.get(1);
    for (let i = 0; i < 300 && p.y < 0.09; i++) wildlife.step(1 / 60);
    assert.ok(p.y >= 0.09 && p.y < 0.14);
    const { hindL, hindR, earL } = pose();
    assert.equal(hindL.rotation.x, hindR.rotation.x);
    assert.ok(earL.rotation.x < -0.3);
    const before = data.slice();
    town.items.push({ type: 'tree', variant: 0, x: 10, z: 0 });
    wildlife.sync(town);
    wildlife.step(0);
    pose();
    assert.deepEqual(data, before);
    for (let i = 0; i < 90 && p.y; i++) wildlife.step(1 / 60);
    assert.equal(p.y, 0);
    assert.equal(p.pitch, 0);
  }
});

test('perched birds look around and peck without rotating their feet or tree', () => {
  for (const variant of [4, 5]) {
    const { wildlife, pose } = setup('woodland', variant);
    let low = 0, high = 0;
    for (let frame = 0; frame < 300; frame++) {
      wildlife.step(1 / 60);
      const { head, peck } = pose();
      const angle = head ? head.rotation.y : peck.rotation.x;
      low = Math.min(low, angle);
      high = Math.max(high, angle);
      assert.equal(wildlife.poses.get(1).yaw, 0);
    }
    assert.ok(low < -0.3 && high > 0.08);
  }
});

test('one draw per species shares live joint poses with its shadows and hides only the lifted animal', t => {
  globalThis.document = { createElement: () => ({}) };
  t.after(() => delete globalThis.document);
  const world = new Group(), land = landscape(world, new DirectionalLight()), town = blank();
  for (const [id, variant] of [[1, 0], [2, 0], [3, 5]])
    town.items.push({ type: 'animal', variant, id, x: id * 3, z: 0 });
  land.rebuild(town);
  const cows = world.getObjectByName('animal/0');
  assert.equal(cows.parent.children.length, 2);
  assert.equal(cows.count, 2);
  const color = { ...ShaderLib.lambert, uniforms: {} }, depth = { ...ShaderLib.depth, uniforms: {} };
  cows.material.onBeforeCompile(color);
  cows.customDepthMaterial.onBeforeCompile(depth);
  const poses = color.uniforms.animalPoses;
  assert.equal(poses, depth.uniforms.animalPoses);
  const { width, height, data } = poses.value.image;
  assert.equal(height, 3);
  assert.notDeepEqual(data.slice(0, width * 4), data.slice(width * 4, width * 8));
  land.showAnimals(1);
  const matrix = new Matrix4();
  cows.getMatrixAt(0, matrix);
  assert.equal(matrix.getMaxScaleOnAxis(), 0);
  cows.getMatrixAt(1, matrix);
  assert.equal(matrix.getMaxScaleOnAxis(), 1);
  land.rebuild(blank());
  assert.equal(poses.value, null);
  assert.equal(world.getObjectByName('animal/0'), undefined);
});
