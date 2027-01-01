import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Group, Raycaster, Vector3 } from 'three';
import { tutorialHand } from '../src/tutorial-hand.js';

test('the gloved fingers close over the target in either hand and release it again', () => {
  const { group, pose, dispose } = tutorialHand();
  const ray = new Raycaster(new Vector3(0, 0, .1), new Vector3(0, 0, -1));
  for (const side of ['right', 'left']) {
    for (const pinch of [0, .5, 1, .5, 0]) {
      pose(pinch, side);
      group.updateMatrixWorld(true);
      const surfaces = ray.intersectObject(group);
      if (pinch === 1) {
        assert.ok(surfaces.length >= 2);
        assert.ok(surfaces.every(hit => hit.point.length() < .01));
      } else assert.equal(surfaces.length, 0);
    }
  }
  dispose();
});

test('mirroring keeps the pinch anchor, orientation and scale set by the tutorial', () => {
  const { group, pose, dispose } = tutorialHand();
  const right = new Box3().setFromObject(group, true);
  assert.ok(right.max.x > .1 && right.max.x < .15);
  assert.ok(right.min.y < -.09 && right.min.y > -.14);
  pose(0, 'left');
  const left = new Box3().setFromObject(group, true);
  assert.equal(left.min.x, -right.max.x);
  assert.equal(left.max.x, -right.min.x);
  assert.equal(left.min.y, right.min.y);
  group.position.set(.5, 1.2, -.8);
  group.rotation.set(-.3, .2, 0);
  group.scale.setScalar(1.5);
  group.updateMatrix();
  const before = group.matrix.clone();
  pose(1, 'right');
  group.updateMatrix();
  assert.ok(before.equals(group.matrix));
  dispose();
});

test('the whole glove uses a single reusable mesh and releases it on exit', () => {
  const { group, pose, dispose } = tutorialHand();
  new Group().add(group);
  const meshes = [];
  group.traverse(o => { if (o.isMesh) meshes.push(o); });
  assert.equal(meshes.length, 1);
  const { geometry, material } = meshes[0];
  const released = [];
  for (const resource of [geometry, material])
    resource.addEventListener('dispose', () => released.push(resource));
  for (let i = 0; i <= 30; i++) pose(i / 30);
  assert.equal(meshes[0].geometry, geometry);
  assert.equal(meshes[0].material, material);
  assert.equal(released.length, 0);
  dispose();
  assert.equal(group.parent, null);
  assert.deepEqual(released, [geometry, material]);
});
