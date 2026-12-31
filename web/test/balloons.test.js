import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { makeModel, parts } from '../src/models.js';
import { balloonView } from '../src/balloons.js';

function item(id, variant, x, z = 0, yaw = 0) {
  return { type: 'balloon', id, variant, x, z, yaw };
}

function post(...items) {
  const world = new Group(), view = balloonView(world, batch, parts);
  const mesh = name => world.getObjectByName('balloon-' + name);
  function matrix(name, index = 0) {
    const m = new Matrix4();
    assert.ok(mesh(name)?.count > index, 'Missing ' + name);
    mesh(name).getMatrixAt(index, m);
    return m;
  }
  const pos = (name, i) => new Vector3().setFromMatrixPosition(matrix(name, i));
  const sync = items => view.sync({ items });
  sync(items);
  return { world, mesh, matrix, pos, sync, step: view.step };
}

test('all five balloon toys fit the plot, rest on the ground and batch with intact normals', () => {
  for (let i = 0; i < 5; i++) {
    const { position, normal } = batch(makeModel('balloon', i)).geometry.attributes;
    assert.ok(position.count && position.array.every(Number.isFinite));
    assert.ok(normal.array.every(Number.isFinite));
    let floor = Infinity, radius = 0;
    for (let j = 0; j < position.count; j++) {
      floor = Math.min(floor, position.getY(j));
      radius = Math.max(radius, Math.hypot(position.getX(j), position.getZ(j)));
    }
    assert.ok(Math.abs(floor) < 1e-5 && radius <= 1.28);
  }
});

test('one continuous journey heats up, gains height, drifts, drops mail, confirms and reloads', () => {
  const items = [item(1, 0, 0, 2, 1.17), item(2, 3, 8, 2, -0.5)];
  const original = structuredClone(items);
  const { pos, matrix, mesh, step } = post(...items);
  const home = pos('post'), burner = matrix('flame').elements[5];
  step(0.65);
  assert.ok(matrix('flame').elements[5] > burner * 2);
  let previous = home, mail = pos('parcel'), high = false, drift = false, open = false, delivered = false;
  for (let frame = 0; frame < 60 * 20; frame++) {
    step(1 / 60);
    const p = pos('post');
    assert.ok(p.distanceTo(previous) < 0.075);
    previous = p;
    if (p.y > 4.5) high = true;
    if (p.x > 3 && p.x < 5 && Math.abs(p.z - 2) > 0.25) drift = true;
    if (!delivered) {
      const current = pos('parcel');
      assert.ok(current.distanceTo(mail) < 0.075);
      mail = current;
    }
    if (mesh('chute').visible) {
      if (!open) assert.ok(high && drift && p.y < 3.4);
      assert.ok(mail.y < p.y);
      assert.ok(pos('chute').distanceTo(mail) < 1e-5);
      open = true;
    }
    if (!delivered && mesh('received').visible) {
      assert.ok(open && !mesh('chute').visible);
      assert.ok(mail.distanceTo(new Vector3(8, 0.12, 2)) < 0.01);
      delivered = true;
    }
  }
  assert.ok(delivered && !mesh('received').visible);
  assert.ok(pos('post').distanceTo(home) < 0.001 && pos('parcel').y < 0.12);
  assert.deepEqual(items, original);
});

test('pilots share one mat exclusively and one pilot alternates mats', () => {
  const pilots = [item(1, 0, -6), item(2, 0, 6), item(3, 0, 0, 6)];
  const shared = post(...pilots, item(4, 3, 0));
  const single = post(item(1, 1, 0), item(2, 3, -6), item(3, 3, 6));
  const seen = new Set(), destinations = [];
  let previous;
  for (let i = 0; i < 650; i++) {
    shared.step(0.1);
    single.step(0.1);
    const flying = pilots.map((_, j) => shared.pos('post', j).y > 0.1);
    assert.ok(flying.filter(Boolean).length <= 1);
    if (flying.includes(true)) seen.add(flying.indexOf(true));
    if (single.mesh('received').visible && !previous) destinations.push(Math.sign(single.pos('parcel').x));
    previous = single.mesh('received').visible;
  }
  assert.deepEqual([...seen], [0, 1, 2]);
  assert.deepEqual(destinations, [-1, 1, -1]);
});

test('nearest weather vane affects the route at departure and edits leave it continuous', () => {
  const home = item(1, 2, 0), target = item(2, 3, 8);
  const far = item(3, 4, 16), near = item(4, 4, -4, 0, Math.PI);
  const a = post(home, target, far), b = post(home, target, far, near);
  const before = a.matrix('vane');
  a.step(5.55);
  b.step(5.55);
  assert.ok(a.pos('bee').z > 1 && b.pos('bee').z < -1);
  assert.ok(!a.matrix('vane').equals(before));
  const flight = b.matrix('bee');
  b.sync([home, target, far]);
  assert.ok(flight.equals(b.matrix('bee')));
  b.step(0.01);
  assert.ok(b.pos('bee').z < -1);
});

test('preview, pause, unrelated edits and deleting either end leave no stray deliveries', () => {
  const home = item(1, 1, 0), target = item(2, 3, 8);
  const { world, mesh, matrix, pos, step, sync } = post(home);
  const idle = matrix('check');
  step(20);
  assert.ok(!idle.equals(matrix('check')) && pos('check').y < 0.1);
  assert.equal(mesh('chute').count, 0);
  sync([home, target]);
  step(10);
  const inFlight = matrix('chute'), craft = mesh('check');
  for (const dt of [0, NaN, -1, Infinity]) step(dt);
  sync(structuredClone([home, target, { type: 'tree' }]));
  assert.ok(inFlight.equals(matrix('chute')) && mesh('check') === craft);
  sync([home]);
  assert.ok(pos('check').y < 0.1 && !mesh('chute').visible);
  sync([home, target]);
  step(10);
  assert.equal(mesh('chute').count, 1);
  sync([target]);
  assert.ok(!mesh('received').visible && !mesh('parcel') && !mesh('chute'));
  sync([]);
  assert.equal(world.children.length, 0);
  sync([{ type: 'balloon', variant: 1, x: 0, z: 0 }, { type: 'balloon', variant: 1, x: 6, z: 0 }]);
  step(0.1);
  assert.ok(mesh('check').geometry === craft.geometry && mesh('check').count === 2);
  assert.ok(matrix('check', 1).elements.every(Number.isFinite));
});
