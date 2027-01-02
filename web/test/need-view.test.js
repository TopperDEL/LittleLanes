import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';
import { needView } from '../src/need-view.js';

function setup() {
  const world = new Group();
  const view = needView(world, batch, parts);
  return { world, ...view, mesh: name => world.getObjectByName(name) };
}

const job = { id: 1, need: true, variant: 9, x: 2, z: -4, y: 0, curb: true, yaw: Math.PI / 3 };

test('only active requests get thought bubbles, with roadworks in the lane and other props on the sidewalk', () => {
  const { world, step, mesh, materials } = setup();
  const names = ['fire', 'police', 'aid', 'bins', 'mail', 'bus', 'ice', 'bricks'];
  const jobs = new Map([0, 1, 2, 3, 4, 5, 9, 12].map(id => [id, { ...job, id, variant: id, x: id * 3 }]));
  jobs.get(1).zone = { x: 1.1, z: 1, yaw: Math.PI / 2 };
  jobs.set(6, { ...job, id: 6, variant: 6 });
  jobs.set(7, { id: 7, variant: 2 });
  step(0, jobs);
  assert.equal(world.children.length, names.length * 2);
  for (const name of names) {
    const sign = mesh('need-' + name), prop = mesh(name === 'police' ? 'roadworks' : 'curb-' + name);
    for (const m of [sign, prop]) {
      assert.ok(materials.includes(m.material));
      assert.ok(m.geometry.attributes.position.count > 0);
      assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
    }
    assert.equal(prop.rotation.y, name === 'police' ? Math.PI / 2 : job.yaw);
    if (name === 'police') assert.equal(prop.position.x, 1.1);
    assert.equal(prop.position.x, sign.position.x);
    assert.equal(prop.position.z, sign.position.z);
    const pos = prop.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      assert.ok(pos.getY(i) >= -1e-6);
      if (name === 'police') assert.ok(Math.abs(pos.getX(i)) < 0.35 && Math.abs(pos.getZ(i)) < 0.8);
      else assert.ok(Math.hypot(pos.getX(i), pos.getZ(i)) <= 0.65);
    }
    prop.geometry.computeBoundingBox();
    sign.geometry.computeBoundingBox();
    assert.ok(prop.geometry.boundingBox.max.y < sign.position.y + sign.geometry.boundingBox.min.y);
  }
  step(0, new Map());
  assert.equal(world.children.length, 0);
});

test('each eye sees an upright badge in a scaled, rotated room while the figure faces the road', () => {
  const { world, mesh, step } = setup();
  step(1, new Map([[job.id, job]]));
  world.scale.setScalar(0.04);
  world.position.set(1, 0.5, 3);
  world.rotation.y = Math.PI / 2;
  world.updateMatrixWorld(true);
  const sign = mesh('need-ice'), figure = mesh('curb-ice');
  const center = sign.getWorldPosition(new Vector3());
  const camera = new PerspectiveCamera();
  for (const x of [1.32, 1.38]) {
    camera.position.set(x, 1.6, 2.8);
    camera.lookAt(center);
    camera.updateMatrixWorld(true);
    sign.onBeforeRender(null, null, camera);
    for (const axis of [new Vector3(0, 0, 1), new Vector3(0, 1, 0)]) {
      const expected = axis.clone().transformDirection(camera.matrixWorld);
      assert.ok(axis.transformDirection(sign.matrixWorld).distanceTo(expected) < 1e-6);
    }
    assert.ok(new Vector3().setFromMatrixScale(sign.matrixWorld).distanceTo(world.scale) < 1e-6);
    assert.ok(new Vector3().setFromMatrixPosition(sign.matrixWorld).distanceTo(center) < 1e-6);
    assert.equal(figure.rotation.y, job.yaw);
  }
});

test('a fulfilled wish floats away, pauses with the simulation and resets across towns', () => {
  const { world, step, mesh } = setup();
  const jobs = new Map([[job.id, Object.freeze({ ...job })]]);
  step(0, jobs);
  const badge = mesh('need-ice'), geometry = badge.geometry;
  const start = badge.position.y;
  step(0.2, jobs);
  assert.notEqual(badge.position.y, start);
  assert.equal(mesh('need-ice'), badge);
  jobs.set(job.id, { ...job, served: true });
  step(0.2, jobs);
  assert.equal(mesh('need-done'), badge);
  assert.notEqual(badge.geometry, geometry);
  assert.equal(mesh('curb-ice').visible, false);
  const height = badge.position.y, size = badge.scale.x;
  step(0, jobs);
  assert.equal(badge.position.y, height);
  assert.equal(badge.scale.x, size);
  step(1, jobs);
  assert.ok(badge.position.y > height);
  assert.ok(badge.scale.x > 0 && badge.scale.x < size);
  step(0.1, jobs);
  assert.equal(badge.visible, false);
  step(0, undefined);
  assert.equal(world.children.length, 0);
  jobs.set(job.id, job);
  step(0, jobs);
  assert.equal(mesh('need-ice').position.y, start);
  assert.equal(mesh('need-ice').geometry, geometry);
  assert.equal(mesh('curb-ice').visible, true);
});

test('a roof gets a marker above its highest point without adding another model', () => {
  const { world, step, mesh } = setup();
  const jobs = new Map([[1, job]]);
  step(0, jobs);
  jobs.set(1, { ...job, variant: 4, curb: false, y: 3.2 });
  step(0.2, jobs);
  const mail = mesh('need-mail');
  assert.equal(world.children.length, 1);
  mail.geometry.computeBoundingBox();
  assert.ok(mail.position.y + mail.scale.y * mail.geometry.boundingBox.min.y > 3.2);
  jobs.set(1, { ...job, need: false });
  step(0, jobs);
  assert.equal(world.children.length, 0);
});

test('unanswered wishes fade independently without a success badge, even after rebuilding', () => {
  const { step, mesh, materials } = setup();
  const jobs = new Map([
    [1, { ...job, remaining: 0.5, age: 33.5 }],
    [2, { ...job, id: 2, variant: 4, remaining: 0.8 }],
    [3, { ...job, id: 3, variant: 1, remaining: 4 }],
  ]);
  step(0, jobs);
  const y = mesh('need-ice').position.y;
  for (const prefix of ['need-', 'curb-']) {
    const ice = mesh(prefix + 'ice'), mail = mesh(prefix + 'mail');
    assert.ok(materials.includes(ice.material) && ice.material.transparent);
    assert.equal(ice.material.opacity, 0.5);
    assert.ok(mail.material.opacity > 0.5 && mail.material.opacity < 1);
    assert.equal(mesh(prefix === 'need-' ? 'need-police' : 'roadworks').material.opacity, 1);
  }
  step(0, undefined);
  step(0, jobs);
  assert.equal(mesh('need-ice').position.y, y);
  jobs.get(1).remaining = 0;
  jobs.get(2).remaining = 56;
  step(0.5, jobs);
  assert.equal(mesh('need-ice').visible, false);
  assert.equal(mesh('curb-ice').visible, false);
  assert.equal(mesh('need-mail').material.opacity, 1);
  assert.equal(mesh('need-done'), undefined);
});
