import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3 } from 'three';
import { blank, point, addPath } from '../src/map.js';
import { Traffic } from '../src/traffic.js';
import { indicators, indicatorSide } from '../src/indicators.js';

function intersection(id, variant = 0) {
  const town = blank();
  addPath(town, [point(-14, 0), point(14, 0)]);
  addPath(town, [point(0, -14), point(0, 14)]);
  return new Traffic(town, [{ id, variant, x: -6, z: 0.42 }]);
}

test('cars signal the planned side before and during a turn, then switch off on the exit', () => {
  for (const [id, side] of [[2, 0], [8, 1], [22, -1]]) {
    const traffic = intersection(id);
    const [driver] = traffic.drivers;
    assert.equal(indicatorSide(driver), 0);
    let approach = false, inTurn = false;
    for (let i = 0; i < 300; i++) {
      traffic.update(1 / 60);
      const p = driver.occupied[1];
      if (p.x > -2.95 && p.x < -1.3) {
        approach = true;
        assert.equal(indicatorSide(driver), side);
      }
      if (Math.abs(p.dz) > 0.05 && Math.abs(p.dz) < 0.95) {
        inTurn = true;
        assert.equal(indicatorSide(driver), side);
      }
    }
    assert.ok(approach);
    assert.equal(inTurn, !!side);
    assert.equal(indicatorSide(driver), 0);
  }
});

test('rerouting a stopped truck at a red light changes both lights on the correct side', () => {
  const traffic = intersection(8, 19);
  const [driver] = traffic.drivers;
  const { pose: car } = driver;
  const node = driver.occupied[1].road.to;
  node.signal = true;
  traffic.ticks = 360;
  for (let i = 0; i < 214; i++) traffic.update(1 / 60);
  assert.equal(driver.speed, 0);
  assert.equal(indicatorSide(driver), 1);
  assert.ok(traffic.target(car.id, point(0, 10)));
  assert.equal(indicatorSide(driver), -1);
  const world = new Group(), view = indicators(world), lights = world.getObjectByName('indicators');
  let on = false, off = false;
  for (let i = 0; i < 55; i++) {
    traffic.update(1 / 60);
    view.show(traffic);
    if (!lights.visible) {
      off = true;
      continue;
    }
    on = true;
    assert.equal(lights.count, 2);
    for (const j of [0, 1]) {
      const m = new Matrix4();
      lights.getMatrixAt(j, m);
      const at = new Vector3().setFromMatrixPosition(m);
      assert.ok(at.z > car.z && (at.x - car.x) * (2 * j - 1) > 0.5);
    }
    view.show(traffic, car.id);
    assert.ok(!lights.visible);
    car.breakdown = { age: 0 };
    view.show(traffic);
    assert.ok(!lights.visible);
    delete car.breakdown;
  }
  assert.ok(on && off);
  assert.ok(traffic.target(car.id, point(10, 0)));
  assert.equal(indicatorSide(driver), 0);
});

test('a U-turn signals left but a gentle bend does not signal', () => {
  const town = blank();
  addPath(town, [point(-9, 0), point(0, 0), point(9, 2)]);
  const traffic = new Traffic(town, [{ id: 1, variant: 0, x: -2.7, z: 0.42 }]);
  assert.equal(indicatorSide(traffic.drivers[0]), 0);
  let uTurn = false;
  for (let i = 0; i < 480; i++) {
    traffic.update(1 / 60);
    if (traffic.drivers[0].occupied[1].uTurn) {
      assert.equal(indicatorSide(traffic.drivers[0]), 1);
      uTurn = true;
    }
  }
  assert.ok(uTurn);
});
