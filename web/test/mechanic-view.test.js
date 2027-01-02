import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Color, Group, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { mechanic, mechanicView } from '../src/mechanic-view.js';
import { parts } from '../src/models.js';

function fixture(assistance = {}) {
  const world = new Group(), view = mechanicView(world, batch, parts);
  const truck = { variant: 19, id: -2, x: 8, z: 2, yaw: Math.PI / 2,
    assistance: { duration: 5, age: 0, x: 10.65, z: 2, yaw: Math.PI / 2, ...assistance } };
  function show(age) {
    truck.assistance.age = age;
    view.show([truck]);
    world.updateMatrixWorld();
  }
  return { view, show, truck, driver: world.getObjectByName('mechanic') };
}

test('only an attending tow truck has an orange mechanic, who disappears inside the cab before departure', () => {
  const { view, show, truck, driver } = fixture();
  show(0);
  assert.ok(!driver.visible);
  show(0.5);
  assert.ok(driver.visible && driver.position.x > 0.4);
  const body = driver.getObjectByName('coveralls');
  const orange = new Color().fromBufferAttribute(body.geometry.attributes.color, 0);
  assert.equal(orange.getHex(), 0xff6116);
  view.show([truck], truck.id);
  assert.ok(!driver.visible);
  for (const change of [{ variant: 0 }, { hidden: true }, { scale: 0 }, { assistance: null }]) {
    view.show([{ ...truck, ...change }]);
    assert.ok(!driver.visible);
  }
  show(4.95);
  assert.ok(driver.visible && Math.abs(driver.position.x) < 0.2 && driver.position.y > 0.12);
  assert.equal(driver.getObjectByName('coveralls'), body);
  show(5);
  assert.ok(!driver.visible);
});

test('the mechanic faces the walk both ways and turns to work by a bumper or a wheel', () => {
  for (const target of [
    { x: 10.65, z: 2, yaw: Math.PI / 2 },
    { x: 8, z: 1.16, yaw: -Math.PI / 2 },
    { x: 6, z: 2, yaw: Math.PI / 2 },
    { x: 8, z: 4, yaw: 0 },
  ]) {
    const { show, driver } = fixture(target);
    const here = new Vector3(), last = new Vector3(), facing = new Vector3(), delta = new Vector3();
    let heading, out = 0, back = 0;
    for (let frame = 1; frame < 300; frame++) {
      show(frame / 60);
      driver.getWorldPosition(here);
      driver.getWorldDirection(facing);
      if (frame > 1) {
        assert.ok(Math.abs(driver.rotation.y - heading) < 0.35);
        delta.subVectors(here, last).setY(0);
        if (delta.length() > 0.001) assert.ok(facing.dot(delta) > 0, 'forward steps at frame ' + frame);
        if (frame < 150) out += delta.length();
        else back += delta.length();
      }
      if (frame === 150) {
        const toCar = new Vector3(target.x - here.x, 0, target.z - here.z);
        assert.ok(toCar.length() > 0.4 && toCar.length() < 0.85);
        assert.ok(facing.dot(toCar.normalize()) > 0.8);
        assert.ok(driver.getObjectByName('coveralls').rotation.x > 0.4);
      }
      heading = driver.rotation.y;
      last.copy(here);
    }
    assert.ok(out > 0.6 && Math.abs(back - out) < 0.001);
    show(2.4);
    const arm = driver.getObjectByName('wrench'), raised = arm.rotation.x;
    show(2.6);
    assert.ok(Math.abs(arm.rotation.x - raised) > 0.3);
    assert.ok(new Box3().setFromObject(driver, true).min.y >= 0);
  }
});

test('the workshop mechanic reaches overhead with an extended wrench', () => {
  const root = new Group(), pose = mechanic(root, batch, parts, undefined, 0.2);
  pose({ overhead: true, lift: 1 });
  root.updateMatrixWorld();
  const wrench = new Box3().setFromObject(root.getObjectByName('wrench'), true);
  assert.ok(wrench.max.y > 0.75 && wrench.max.y < 0.83);
});
