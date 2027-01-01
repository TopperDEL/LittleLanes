import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { blank, point, distance, addPath, radius, streetOverlaps, blocked } from '../src/map.js';
import { addFence, fenceBlocks, fenceError, fenceModel, hitFence, postRadius, roadsHitFences, snapFence } from '../src/fences.js';
import { Wildlife, isAnimal } from '../src/wildlife.js';
import { RIVER_WIDTH } from '../src/water.js';
import { addTerrain, BRUSH_RADIUS, terrainBlocks } from '../src/terrain.js';

function animal(town, x, z, variant = 0, type = 'animal') {
  const item = { type, variant, id: town.serial++, x, z, yaw: 0.14 };
  town.items.push(item);
  return item;
}

test('fences snap into a closed pen, are erasable and use no toy slots or serials', () => {
  const town = blank(), a = point(0, 0), b = point(3, 0), c = point(3, 3), d = point(0, 3);
  assert.equal(hitFence(town, a), -1);
  assert.equal(addFence(town, a, b), '');
  assert.deepEqual(snapFence(town, point(2.84, 0.19)), b);
  assert.equal(addFence(town, point(2.84, 0.19), c), '');
  assert.equal(addFence(town, c, d), '');
  assert.equal(addFence(town, d, point(0.13, 0.14)), '');
  assert.equal(town.serial, 1);
  assert.deepEqual(town.items, []);
  assert.deepEqual(town.fences.at(-1).end, a);
  assert.equal(hitFence(town, point(2.95, 1.5)), 1);
  assert.equal(hitFence(town, point(1.5, 1.5)), -1);
  assert.ok(addFence(town, c, b));
  assert.ok(addFence(town, a, point(0.1, 0)));
  assert.equal(addFence(town, point(1, -3), point(1, 6)), '');
  assert.equal(town.fences.length, 5);
  const model = fenceModel(town.fences[2]);
  model.updateMatrixWorld(true);
  assert.ok(model.children.length > 4);
  assert.ok(new Vector3(0, 0, 3).applyMatrix4(model.matrixWorld).distanceTo(new Vector3(d.x, 0, d.z)) < 1e-8);
});

test('fences can cross roads, props and runway approaches in either placement order', () => {
  const town = blank(), a = point(-5, 0), b = point(5, 0);
  addPath(town, [point(0, -4), point(0, 5)]);
  assert.equal(fenceError(town, a, b), '');
  assert.equal(addFence(town, a, b), '');
  assert.equal(town.fences.length, 1);
  const fenced = blank();
  assert.equal(addFence(fenced, a, b), '');
  assert.equal(roadsHitFences(town, fenced.fences), true);
  addPath(fenced, [point(-5, -2), point(5, -2)]);
  assert.equal(roadsHitFences(fenced), false);
  fenced.edges[0].lanes = 3;
  assert.equal(roadsHitFences(fenced), true);
  for (const obstacle of [
    { type: 'tree', x: 1.5, z: 0.15 }, { type: 'airfield', length: 10, yaw: 0, x: -0.5, z: 8 },
  ]) {
    assert.equal(fenceBlocks(fenced, obstacle), true);
    assert.equal(addFence({ ...blank(), items: [obstacle] }, a, b), '');
  }
});

test('walkers wander near their plots, birds stay planted, mushrooms and stumps stay static', () => {
  const town = blank(), wildlife = new Wildlife();
  for (let i = 0; i < 6; i++) animal(town, 0, i * 9, i);
  for (let i = 0; i < 8; i++) animal(town, 10, i * 9, i, 'woodland');
  const original = structuredClone(town);
  wildlife.sync(town);
  assert.equal(wildlife.poses.size, 12);
  const moved = new Set(), turned = new Set();
  for (let frame = 0; frame < 600; frame++) {
    wildlife.step(1 / 30);
    for (const item of town.items) {
      const pose = wildlife.poses.get(item.id);
      if (!isAnimal(item)) {
        assert.equal(pose, undefined);
        continue;
      }
      assert.ok(distance(pose, item) <= 3.2);
      if (distance(pose, item) > 0.2) moved.add(item.id);
      if (pose.yaw !== item.yaw) turned.add(item.id);
      if (item.type === 'woodland' && item.variant >= 4) {
        assert.equal(distance(pose, item), 0);
        assert.equal(pose.y, 0);
      }
    }
  }
  assert.equal(moved.size, 10);
  assert.deepEqual(turned, moved);
  assert.deepEqual(town, original);
  const before = structuredClone(wildlife.poses);
  wildlife.sync(structuredClone(town));
  assert.deepEqual(wildlife.poses, before);
  wildlife.sync(blank());
  assert.equal(wildlife.poses.size, 0);
});

test('even interrupted frames cannot take a rabbit through an enclosed fence', () => {
  const town = blank(), wildlife = new Wildlife();
  const bunny = animal(town, 0, 0, 5);
  const corners = [point(-2, -2), point(2, -2), point(2, 2), point(-2, 2)];
  corners.forEach((p, i) => assert.equal(addFence(town, p, corners[(i + 1) % 4]), ''));
  wildlife.sync(town);
  let farthest = 0;
  for (let i = 0; i < 1200; i++) {
    wildlife.step(i % 7 ? 0.1 : 5);
    const pose = wildlife.poses.get(bunny.id);
    farthest = Math.max(farthest, Math.abs(pose.x), Math.abs(pose.z));
    assert.ok(!fenceBlocks(town, { ...bunny, ...pose }));
  }
  assert.ok(farthest > 0.55 && farthest <= 2 - radius(bunny) - postRadius);
});

test('two walkers keep clear of each other, props and a multi-lane road', () => {
  const town = blank(), wildlife = new Wildlife();
  const a = animal(town, -1.02, 0), b = animal(town, 1.02, 0, 4);
  const tree = { type: 'tree', x: 0, z: 1.8 };
  town.items.push(tree);
  addPath(town, [point(-6, -4.5), point(6, -4.5)], { lanes: 3 });
  wildlife.sync(town);
  for (let i = 0; i < 800; i++) {
    wildlife.step(0.15);
    const first = wildlife.poses.get(a.id), second = wildlife.poses.get(b.id);
    assert.ok(distance(first, second) >= radius('animal') * 2);
    for (const pose of [first, second]) {
      const here = { ...a, ...pose };
      assert.equal(blocked(here, [tree]), false);
      assert.equal(streetOverlaps(town, here), false);
    }
  }
});

test('a new plot at an occupied live position does not strand two animals together', () => {
  const town = blank(), wildlife = new Wildlife(), a = animal(town, 0, 0);
  wildlife.sync(town);
  const old = wildlife.poses.get(a.id);
  for (let i = 0; i < 400 && distance(a, old) < 1.8; i++) wildlife.step(0.1);
  assert.ok(distance(a, old) >= 1.8);
  const b = animal(town, old.x, old.z);
  wildlife.sync(town);
  assert.ok(distance(wildlife.poses.get(a.id), wildlife.poses.get(b.id)) >= radius('animal') * 2);
});

test('animals can walk between a river and a lake without crossing either bank', () => {
  const town = blank(), wildlife = new Wildlife(), rabbit = animal(town, 0, 0, 5);
  const river = RIVER_WIDTH / 2 + 1.2;
  town.water = [
    { kind: 'river', points: [point(river, -6), point(river, 6)] },
    { kind: 'lake', points: [point(-1.3, -6), point(-7, -6), point(-7, 6), point(-1.3, 6)] },
  ];
  wildlife.sync(town);
  let farthest = 0;
  for (let frame = 0; frame < 900; frame++) {
    wildlife.step(frame % 5 ? 0.1 : 1);
    const p = wildlife.poses.get(rabbit.id);
    assert.ok(p.x >= -1.3 + radius(rabbit) && p.x <= 1.2 - radius(rabbit));
    farthest = Math.max(farthest, Math.abs(p.z));
  }
  assert.ok(farthest > 1);
});

test('drawing a river through a live walk sends the animal back to its safe plot', () => {
  const town = blank(), wildlife = new Wildlife(), dog = animal(town, 0, 0, 4);
  wildlife.sync(town);
  const pose = wildlife.poses.get(dog.id);
  for (let i = 0; i < 600 && distance(dog, pose) < 2.3; i++) wildlife.step(0.1);
  assert.ok(distance(dog, pose) >= 2.3);
  const a = point(pose.x + pose.z, pose.z - pose.x), b = point(pose.x - pose.z, pose.z + pose.x);
  town.water = [{ kind: 'river', points: [a, b] }];
  wildlife.sync(town);
  assert.equal(distance(dog, wildlife.poses.get(dog.id)), 0);
});

test('raising a hillside returns a roaming fox to safety and keeps its next walks outside the ridge', () => {
  const town = blank(), wildlife = new Wildlife(), fox = animal(town, 0, 0, 0, 'woodland');
  wildlife.sync(town);
  const old = wildlife.poses.get(fox.id);
  for (let i = 0; i < 500 && distance(fox, old) < 1.5; i++) wildlife.step(0.1);
  assert.ok(distance(fox, old) >= 1.5);
  const reach = (BRUSH_RADIUS + radius(fox) + 0.21) / distance(fox, old);
  const center = point(old.x * reach, old.z * reach);
  const wing = point(center.x + old.z, center.z - old.x);
  assert.equal(addTerrain(town, 0, [center, wing]), '');
  assert.ok(terrainBlocks(town, { ...fox, ...old }));
  wildlife.sync(town);
  assert.equal(distance(fox, wildlife.poses.get(fox.id)), 0);
  let farthest = 0;
  for (let i = 0; i < 650; i++) {
    wildlife.step(i % 5 ? 0.1 : 1);
    const pose = wildlife.poses.get(fox.id);
    assert.ok(!terrainBlocks(town, { ...fox, ...pose }));
    farthest = Math.max(farthest, distance(fox, pose));
  }
  assert.ok(farthest > 1);
});

test('all six farm species visit nearby troughs, pause and then return to exploring', () => {
  const town = blank(), wildlife = new Wildlife();
  for (let i = 0; i < 8; i++) {
    animal(town, 0, i * 12, i < 6 ? i : i === 6 ? 0 : 3, i < 6 ? 'animal' : i === 6 ? 'woodland' : 'dig');
    town.items.push({ type: 'feeder', variant: 0, x: -3.8, z: i * 12 });
  }
  const original = structuredClone(town);
  wildlife.sync(town);
  const happy = new Set(), movedOn = new Set();
  for (let frame = 0; frame < 300; frame++) {
    wildlife.step(0.1);
    for (const [id, actor] of wildlife.actors) {
      assert.ok(distance(actor.pose, actor.home) <= 3.2);
      if (actor.heart) {
        happy.add(id);
        const feeder = town.items.find(o => o.type === 'feeder' && o.z === actor.home.z);
        const d = distance(actor.pose, feeder);
        assert.ok(d >= radius(actor.home) + radius(feeder) && d < 1.6);
        const { x, z, yaw } = actor.pose;
        assert.ok(((feeder.x - x) * Math.sin(yaw) + (feeder.z - z) * Math.cos(yaw)) / d > 0.99);
      } else if (happy.has(id) && actor.walk && !actor.walk.food) movedOn.add(id);
    }
  }
  assert.deepEqual([...happy].sort(), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(movedOn, happy);
  assert.deepEqual(town, original);
});

test('a feeder behind a fence, a removed one and a distant one never award hearts', () => {
  const town = blank(), wildlife = new Wildlife(), rabbit = animal(town, 0, 0, 5);
  town.items.push({ type: 'feeder', variant: 0, x: 4.5, z: 0 }, { type: 'feeder', variant: 0, x: -12, z: 0 });
  assert.equal(addFence(town, point(4.2, -8), point(4.2, 8)), '');
  wildlife.sync(town);
  const actor = () => wildlife.actors.get(rabbit.id);
  for (let frame = 0; frame < 300; frame++) {
    wildlife.step(0.1);
    assert.ok(!actor().heart && !actor().walk?.food);
  }
  town.items.push({ type: 'feeder', variant: 0, x: -4, z: 0 });
  wildlife.sync(town);
  for (let frame = 0; frame < 150 && !actor().walk?.food; frame++) wildlife.step(0.1);
  assert.equal(actor().walk.food.x, -4);
  wildlife.sync(structuredClone(town));
  assert.equal(actor().walk.food.x, -4);
  town.items.pop();
  wildlife.sync(town);
  assert.ok(!actor().walk?.food);
  for (let frame = 0; frame < 100; frame++) {
    wildlife.step(0.1);
    assert.ok(!actor().heart);
  }
});
