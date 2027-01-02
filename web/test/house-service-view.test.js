import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';
import { houseServiceView } from '../src/house-service-view.js';
import { needView } from '../src/need-view.js';

function fixture(variant, parcel = false) {
  const world = new Group(), view = houseServiceView(world, batch, parts);
  const house = { type: 'house', variant: 0, x: 0, z: -2.31, yaw: 0 };
  const car = { id: -2, variant: variant + 11, x: 0.3, z: -0.68, yaw: -Math.PI / 2 };
  const job = { need: true, variant, house, parcel, ground: 0 };
  const duration = variant === 3 ? 8 : 5.5;
  function show(t) {
    job.visit = t == null ? null : { car, age: t * duration, duration };
    view.show([car], [job]);
    world.updateMatrixWorld();
  }
  return { world, view, show, job, car, mesh: name => world.getObjectByName(name) };
}

test('a bin and a raised mailbox flag replace the thought bubbles before vehicles arrive', () => {
  const { world, view, job, mesh } = fixture(3);
  const jobs = new Map([[1, job], [2, { ...job, variant: 4, house: { ...job.house, x: 4 } }]]);
  needView(world, batch, parts).step(0, jobs);
  assert.equal(world.children.length, 0);
  view.show([], jobs.values());
  assert.equal(mesh('wheelie-bin').position.x, 0);
  assert.ok(mesh('letterbox').position.x > 4);
  assert.ok(mesh('mail-flag').rotation.z === 0);
  for (const name of ['postal-worker', 'collector', 'parcel', 'letter', 'refuse-bag', 'bin-lift'])
    assert.ok(!mesh(name).visible, name);
  jobs.delete(1);
  view.show([], jobs.values());
  assert.equal(mesh('wheelie-bin'), undefined);
  assert.ok(mesh('letterbox'));
  view.show([], undefined);
  assert.equal(world.children.length, 0);
});

test('the postal worker carries a letter from the van and inserts it into the slot', () => {
  const { view, show, mesh, car, job } = fixture(4);
  show(0.1);
  const worker = mesh('postal-worker'), letter = mesh('letter');
  assert.ok(worker.visible && letter.visible && !mesh('parcel').visible);
  assert.ok(letter.position.distanceTo(worker.position) < 0.4);
  view.show([car], [job], car.id);
  assert.ok(!worker.visible && !letter.visible);
  show(0.53);
  assert.ok(letter.position.distanceTo(mesh('letterbox').position) < 0.32);
  assert.equal(letter.rotation.x, Math.PI / 2);
  show(0.65);
  assert.ok(!letter.visible && worker.visible && mesh('mail-flag').rotation.z < -1.5);
  show(1);
  assert.ok(!worker.visible);
});

test('a parcel stays on the actual doorstep through the return walk and departure', () => {
  for (const [type, variant, x, z] of [
    ['house', 0, 0, 0.547], ['neighbourhood', 3, 0, 0.665], ['neighbourhood', 4, -0.701, 0.586],
  ]) {
    const { show, mesh, job } = fixture(4, true);
    Object.assign(job.house, { type, variant, yaw: Math.PI / 2 });
    job.ground = 0.4;
    show(0.14);
    const box = mesh('parcel');
    assert.ok(box.visible && !mesh('letter').visible);
    assert.ok(box.position.distanceTo(mesh('postal-worker').position) < 0.4);
    show(0.79);
    const drop = box.position.clone();
    assert.ok(Math.abs(drop.x - z) < 1e-6 && Math.abs(drop.z - (job.house.z - x)) < 1e-6);
    assert.ok(drop.y > job.ground + 0.2);
    job.stop = { phase: { leaving: true } };
    show();
    assert.ok(box.visible && !mesh('postal-worker').visible && box.position.equals(drop));
    delete job.stop;
    job.served = true;
    show();
    assert.ok(box.visible && box.position.equals(drop));
  }
});

test('the same bin rolls to the truck, tips into its rear opening and returns empty without jumps', () => {
  for (const side of [-1, 1]) {
    const { show, mesh, car } = fixture(3);
    car.z = side * 0.68;
    show();
    const bin = mesh('wheelie-bin'), lid = mesh('bin-lid'), worker = mesh('collector');
    const home = bin.position.clone(), last = home.clone();
    let heading;
    for (let frame = 1; frame <= 480; frame++) {
      show(frame / 480);
      const direction = worker.getWorldDirection(new Vector3());
      if (heading) assert.ok(direction.angleTo(heading) < 0.4, 'turn at frame ' + frame);
      assert.ok(bin.position.distanceTo(last) < 0.13, 'bin at frame ' + frame);
      heading = direction;
      last.copy(bin.position);
      if (frame === 240) {
        const rim = bin.localToWorld(new Vector3(0, 0.335, 0));
        assert.ok(rim.distanceTo(new Vector3(car.x + 0.532, 0.494, car.z)) < 1e-6);
        assert.ok(bin.rotation.x > 2 && lid.rotation.x < -2);
        assert.ok(mesh('refuse-bag').visible && mesh('bin-lift').visible);
      }
      if (frame === 300) assert.ok(!mesh('refuse-bag').visible && lid.rotation.x === 0);
    }
    assert.equal(mesh('wheelie-bin'), bin);
    assert.ok(bin.position.equals(home) && !worker.visible);
  }
});
