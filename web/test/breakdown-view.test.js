import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Group, Matrix4, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';
import { breakdownView } from '../src/breakdown-view.js';

const car = { id: 8, variant: 0, x: 0, z: 0, yaw: 0 };

test('all four amber hazards flash in sync on the actual vehicle and clear with it', () => {
  const world = new Group(), view = breakdownView(world, batch, parts);
  const scene = world.getObjectByName('breakdown');
  const van = { ...car, id: -9, variant: 15, x: -3, z: 5, yaw: Math.PI / 2, breakdown: { age: 0 } };
  view.show([car, van]);
  assert.ok(scene.visible);
  assert.deepEqual(scene.position.toArray(), [-3, 0.014, 5]);
  assert.equal(scene.rotation.y, van.yaw);
  const lamps = scene.getObjectByName('hazards');
  assert.ok(lamps.visible && view.materials.includes(lamps.material));
  const corners = new Set(), matrix = new Matrix4();
  for (let i = 0; i < lamps.count; i++) {
    lamps.getMatrixAt(i, matrix);
    const { x, z } = new Vector3().setFromMatrixPosition(matrix);
    assert.ok(Math.abs(x) > 0.15 && Math.abs(z) > 0.5);
    corners.add(Math.sign(x) + '/' + Math.sign(z));
  }
  assert.equal(corners.size, 4);
  for (const age of [0.5, 0.5, 0.93]) {
    van.breakdown.age = age;
    view.show([van]);
    assert.equal(lamps.visible, age > 0.8);
  }
  view.show([van], van.id);
  assert.ok(!scene.visible);
  view.show([{ ...van, hidden: true }]);
  assert.ok(!scene.visible);
  view.show([car]);
  assert.ok(!scene.visible);
  view.show([{ ...car, variant: 5, breakdown: { age: 0 } }]);
  assert.equal(scene.getObjectByName('hazards'), lamps);
  lamps.getMatrixAt(0, matrix);
  assert.ok(Math.abs(matrix.elements[14]) < 0.51);
});

test('the driver exits, carries and plants a triangle, steps aside and retrieves it before departure', () => {
  const world = new Group(), view = breakdownView(world, batch, parts);
  const show = (age, remaining) => view.show([{ ...car, breakdown: { age, remaining } }]);
  show(0);
  const driver = world.getObjectByName('driver'), sign = world.getObjectByName('warning-triangle');
  assert.ok(!driver.visible && !sign.visible);
  show(1);
  assert.ok(driver.visible && sign.visible && driver.position.x < -0.3);
  assert.ok(driver.position.z > -0.1 && sign.position.y > 0.1);
  show(2);
  assert.ok(driver.position.z < -0.5 && sign.position.z < driver.position.z);
  show(3.7);
  assert.equal(sign.position.y, 0);
  assert.ok(sign.position.z < -1 && sign.position.x < 0);
  const placed = sign.position.clone();
  show(7);
  assert.deepEqual(sign.position, placed);
  assert.ok(driver.position.x < sign.position.x - 0.25);
  show(8, 1);
  assert.ok(sign.position.y > 0.1 && sign.position.z > placed.z);
  show(9, 0.1);
  assert.ok(!driver.visible && !sign.visible);
});

test('driver and triangle stay clear of both neighbouring lanes throughout an inner-lane stop', () => {
  const world = new Group(), view = breakdownView(world, batch, parts);
  const bounds = new Box3();
  for (let tick = 3; tick <= 50; tick++) {
    view.show([{ ...car, breakdown: { age: tick / 10, inner: true } }]);
    world.updateMatrixWorld();
    for (const name of ['driver', 'warning-triangle']) {
      const { min, max } = bounds.setFromObject(world.getObjectByName(name), true);
      assert.ok(min.x > -0.539 && max.x < 0.539);
      assert.ok(min.z > -1.4 && min.y >= 0);
    }
  }
});

test('the driver walks forward to the planted triangle, picks it up and turns to carry it back to the door', () => {
  for (const inner of [false, true]) {
    const world = new Group(), view = breakdownView(world, batch, parts);
    const show = t => view.show([{ ...car, breakdown: { age: 5 + t, remaining: 3 - t, inner } }]);
    show(0);
    const driver = world.getObjectByName('driver'), sign = world.getObjectByName('warning-triangle');
    const before = driver.position.clone(), planted = sign.position.clone();
    let towardSign = 0, towardCar = 0;
    for (let frame = 1; frame <= 180; frame++) {
      const t = frame / 60;
      show(t);
      const { x, z } = driver.position, yaw = driver.rotation.y;
      const dx = x - before.x, dz = z - before.z;
      if (Math.hypot(dx, dz) > 0.001) {
        assert.ok(dx * Math.sin(yaw) + dz * Math.cos(yaw) > 0, 'forward motion at ' + t);
        if (t <= 0.75) towardSign -= dz;
        if (t >= 1.8) towardCar += dz;
      }
      before.copy(driver.position);
      if (t < 0.75) assert.deepEqual(sign.position, planted);
      if (t > 1.16 && t < 2.55) {
        assert.ok(sign.position.y > 0.08);
        assert.ok((sign.position.x - x) * Math.sin(yaw) + (sign.position.z - z) * Math.cos(yaw) > 0.1);
      }
    }
    assert.ok(towardSign > 0.18 && towardCar > 0.95);
    assert.ok(!driver.visible && !sign.visible);
  }
});
