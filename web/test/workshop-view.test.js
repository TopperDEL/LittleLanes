import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Group, Matrix4, Raycaster, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { makeModel, previewModel, parts } from '../src/models.js';
import { workshopLayout } from '../src/workshop.js';
import { workshopView } from '../src/workshop-view.js';

const { liftX, liftZ, towX, towZ, ground, maxLift } = workshopLayout;
const depot = { variant: 6, item: { id: 8, x: 0, z: 0 } };

test('the workshop fits its plot and leaves both bays clear for real cars', () => {
  const site = batch(makeModel('depot', 6)), menu = batch(previewModel('depot', 6));
  for (const model of [site, menu]) {
    const { min, max } = new Box3().setFromObject(model);
    assert.ok(min.x >= -1.271 && max.x <= 1.271);
    assert.ok(min.z >= -1.121 && max.z <= 1.121);
    assert.ok(min.y >= -1e-6);
  }
  for (const [x, z] of [[towX, towZ], [liftX, liftZ]]) {
    for (const dx of [-0.29, 0, 0.29]) for (const dz of [-0.567, 0, 0.567, 0.88]) {
      const down = new Raycaster(new Vector3(x + dx, 3, z + dz), new Vector3(0, -1, 0));
      assert.ok(Math.abs(down.intersectObject(site)[0].point.y - ground) < 0.01);
      if (!dz && !dx) assert.ok(down.intersectObject(menu)[0].point.y > ground + 0.3);
    }
  }
});

test('each lift follows the serviced car at the correct height, orientation and site', () => {
  const world = new Group(), view = workshopView(world, batch, parts);
  const lifts = world.getObjectByName('workshop-lifts');
  const depots = [{ variant: 3 }, { variant: 6, y: 1.25, item: { id: 16, x: 7, z: -5, yaw: Math.PI / 2 } }, depot];
  const matrix = new Matrix4();
  assert.ok(view.materials.includes(lifts.material));
  for (const height of [0, 0.337, maxLift, 0.218, 0]) {
    view.show([{ lift: { id: 16, height } }], depots);
    assert.equal(lifts.count, 2);
    lifts.getMatrixAt(0, matrix);
    const track = new Vector3(0.25, 0, 0.34).applyMatrix4(matrix);
    assert.ok(track.distanceTo(new Vector3(7 + liftZ + 0.34, 1.25 + ground + height, -5 - liftX - 0.25)) < 1e-6);
    lifts.getMatrixAt(1, matrix);
    assert.ok(new Vector3().setFromMatrixPosition(matrix).distanceTo(new Vector3(liftX, ground, liftZ)) < 1e-6);
  }
  view.show([], []);
  assert.equal(lifts.count, 0);
});

test('the mechanic walks forward both ways, reaches the underbody and clears the lift before lowering', () => {
  const world = new Group(), view = workshopView(world, batch, parts);
  function work(progress) {
    view.show([{ lift: { id: depot.item.id, height: maxLift, progress } }], [depot]);
    world.updateMatrixWorld(true);
    return world.getObjectByName('workshop-mechanic');
  }
  assert.ok(!work(0));
  const person = work(0.01).children[0];
  const previous = new Vector3();
  for (let i = 2; i < 100; i++) {
    previous.copy(person.position);
    work(i / 100);
    const forward = person.getWorldDirection(new Vector3());
    assert.ok(previous.sub(person.position).dot(forward) < 1e-6);
  }
  const wrench = work(0.5).getObjectByName('wrench');
  const tip = new Box3().setFromObject(wrench, true).max;
  assert.ok(tip.y > ground + maxLift && Math.abs(tip.x - liftX) < 0.1);
  assert.ok(Math.abs(tip.z - liftZ) < 0.57);
  const pitch = wrench.rotation.x;
  work(0.55);
  assert.notEqual(wrench.rotation.x, pitch);
  assert.equal(work(1).visible, false);
  view.show([], []);
  assert.ok(!world.getObjectByName('workshop-mechanic'));
});
