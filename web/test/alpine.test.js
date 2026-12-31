import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';
import { alpineLife } from '../src/alpine.js';

const pad = { type: 'alpine', variant: 0, id: 1, x: -3, z: 2, yaw: -1.3 };
const peak = { type: 'alpine', variant: 1, id: 2, x: 5, z: -4, yaw: 2.2 };
const at = (mesh, point, height) =>
  mesh.position.distanceTo(new Vector3(point.x, height, point.z)) < 1e-6;

function setup(...items) {
  const world = new Group();
  let batches = 0;
  const { sync, step } = alpineLife(world, model => {
    batches++;
    return batch(model);
  }, parts);
  const scene = world.getObjectByName('alpineLife');
  sync({ items });
  return { scene, step, sync, get: name => scene.getObjectByName(name), batches: () => batches };
}

test('the winch reaches the raised hand and carries the hiker back to a rotated pad before landing', () => {
  const { get, step, sync, batches } = setup(peak);
  const walker = get('hiker');
  step(10);
  assert.ok(at(walker, peak, 2.55));
  assert.equal(get('helicopter'), undefined);
  sync({ items: [pad, peak] });
  const craft = get('helicopter'), rope = get('rescueRope');
  const main = get('mainRotor'), tail = get('tailRotor');
  assert.ok(at(craft, pad, 0.1));
  assert.equal(craft.rotation.y, pad.yaw);
  assert.equal(main.material, walker.material);
  assert.equal(tail.material, craft.material);
  assert.equal(rope.visible, false);

  const phases = new Set(), count = batches();
  for (let frame = 0; frame < 32 * 60; frame++) {
    const before = craft.position.clone(), rotation = craft.quaternion.clone();
    step(1 / 60);
    assert.ok(craft.position.distanceTo(before) < 0.08);
    assert.ok(craft.quaternion.angleTo(rotation) < 0.06);
    if (frame === 45) assert.ok(main.rotation.y > 0 && at(craft, pad, 0.1));
    if (craft.position.y > 1) phases.add('takeoff');
    if (rope.visible) {
      phases.add('lower');
      const anchor = new Vector3(0.38, 0.25, 0).applyQuaternion(craft.quaternion).add(craft.position);
      const hand = new Vector3(0.26, 0.697, 0.04).applyQuaternion(walker.quaternion).add(walker.position);
      assert.ok(anchor.distanceTo(rope.position) < 1e-6);
      assert.ok(Math.hypot(anchor.x - hand.x, anchor.z - hand.z) < 1e-6);
      assert.ok(anchor.y - rope.scale.y >= hand.y - 1e-6);
      if (walker.position.y > 2.56) {
        phases.add('lift');
        assert.ok(Math.abs(anchor.y - rope.scale.y - hand.y) < 1e-6);
        if (walker.position.x < 1) phases.add('return');
      }
      if (walker.position.y < 0.11) phases.add('set down');
    }
    if (phases.has('set down') && at(craft, pad, 0.1)) {
      phases.add('land');
      assert.equal(rope.visible, false);
      if (walker.visible && at(walker, peak, 2.55)) phases.add('new call');
    }
    if (frame === 600) {
      const current = [craft, walker, main, tail, rope];
      const transforms = () => current.map(m => [m.position.toArray(), m.rotation.toArray(), m.scale.toArray()]);
      const paused = transforms();
      sync(structuredClone({ items: [peak, { type: 'tree', x: 0, z: 0 }, pad] }));
      for (const dt of [0, -1, NaN, Infinity]) step(dt);
      assert.equal(get('helicopter'), craft);
      assert.equal(get('hiker'), walker);
      assert.equal(batches(), count);
      assert.deepEqual(transforms(), paused);
      assert.ok(main.rotation.y > 0 && tail.rotation.x > 0);
    }
  }
  assert.deepEqual([...phases], ['takeoff', 'lower', 'lift', 'return', 'set down', 'land', 'new call']);
});

test('one rescue per peak, shared helicopter geometry and clean cancellation when an endpoint changes', () => {
  const second = { ...pad, x: 10, id: 5 };
  const { get, step, sync, scene, batches } = setup(pad, second, peak);
  const [a, b] = scene.getObjectsByProperty('name', 'helicopter');
  assert.equal(a.geometry, b.geometry);
  assert.notEqual(a.children[0], b.children[0]);
  const count = batches();
  for (let i = 0; i < 10 * 30; i++) step(1 / 30);
  assert.ok(a.position.y > 4 && at(b, second, 0.1));
  assert.ok(get('rescueRope').visible);
  sync({ items: [second, peak] });
  assert.equal(a.parent, null);
  assert.ok(at(get('hiker'), peak, 2.55));
  for (let i = 0; i < 5 * 30; i++) step(1 / 30);
  assert.ok(b.position.y > 4);
  const moved = { ...peak, x: 15 };
  sync({ items: [second, moved] });
  assert.ok(at(get('hiker'), moved, 2.55));
  assert.ok(at(b, second, 0.1));
  sync({ items: [second] });
  step(10);
  assert.equal(get('hiker'), undefined);
  assert.ok(at(b, second, 0.1));
  sync({ items: [] });
  assert.equal(scene.children.length, 0);
  sync({ items: [pad, peak] });
  assert.equal(batches(), count);
});

test('successive rescues switch summits when more than one hiker is waiting', () => {
  const other = { ...peak, x: -8, id: 9 };
  const { step, scene } = setup(pad, peak, other);
  const lifted = new Set();
  for (let frame = 0; frame < 42 * 30; frame++) {
    step(1 / 30);
    for (const child of scene.children) {
      if (child.name === 'hiker' && child.position.y > 3) lifted.add(child.userData.id);
    }
  }
  assert.deepEqual(lifted, new Set([peak.id, other.id]));
});

test('a cable shuttle stays on the straight wire, pauses, returns and survives unrelated edits', () => {
  const a = { type: 'alpine', variant: 3, pair: 7, id: 8, x: -2, z: 1 };
  const b = { ...a, id: 9, x: 4, z: -7 };
  const { get, step, sync, batches, scene } = setup(a);
  assert.equal(batches(), 0);
  sync({ items: [a, b] });
  const car = get('gondola');
  const start = car.position.clone();
  let far = false, returned = false, pause = 0;
  for (let i = 0; i < 15 * 60; i++) {
    const previous = car.position.clone();
    step(1 / 60);
    const p = car.position;
    assert.equal(p.y, 2.3);
    assert.ok(Math.abs((p.x - a.x) * 8 + (p.z - a.z) * 6) < 1e-6);
    assert.ok(p.x > a.x && p.x < b.x);
    assert.ok(p.distanceTo(previous) < 0.05);
    if (p.distanceTo(start) > 8.9) {
      far = true;
      if (p.equals(previous)) pause++;
    }
    if (far && p.distanceTo(start) < 0.02) returned = true;
    if (i === 150) {
      const current = p.clone();
      sync(structuredClone({ items: [b, a] }));
      step(0);
      assert.equal(get('gondola'), car);
      assert.ok(current.equals(car.position));
    }
  }
  assert.ok(returned && pause > 30);
  sync({ items: [a] });
  assert.equal(scene.children.length, 0);
  assert.equal(batches(), 1);
});
