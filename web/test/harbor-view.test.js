import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Raycaster, Vector3 } from 'three';
import { parts, makeModel } from '../src/models.js';
import { batch } from '../src/land.js';
import { addPath, blank, point } from '../src/map.js';
import { addWater, lakeFrom } from '../src/water.js';
import { addFerry } from '../src/ferry.js';
import { addFreighter, fleet } from '../src/freight.js';
import { harborView } from '../src/harbor-view.js';

function setup(town) {
  const world = new Group(), view = harborView(world, batch, parts);
  view.sync(town);
  return { view, mesh: name => world.getObjectByName(name) };
}

function location(mesh, x = 0, y = 0, z = 0) {
  const matrix = new Matrix4();
  mesh.getMatrixAt(0, matrix);
  return new Vector3(x, y, z).applyMatrix4(matrix);
}

function surface(mesh, x, z) {
  const ray = new Raycaster(new Vector3(x, 5, z), new Vector3(0, -1, 0));
  return ray.intersectObject(mesh)[0]?.point.y;
}

test('the harbor models stay within their respective hull and plot clearances', () => {
  for (let variant = 0; variant < 4; variant++) {
    const pos = batch(makeModel('harbor', variant)).geometry.attributes.position;
    assert.ok(pos.count > 0);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      assert.ok(y >= -1e-6 && Number.isFinite(y));
      if (variant < 2) assert.ok(Math.abs(x) <= 0.52 && Math.abs(z) <= 0.8);
      else assert.ok(Math.hypot(x, z) <= 1.28);
    }
  }
});

test('both piers reach the ferry at deck height, including broadside river boarding', () => {
  for (const lake of [true, false]) {
    const town = blank(), a = lake ? point(-7, 0) : point(-3, -5), b = point(-a.x, -a.z);
    const shape = lake ? lakeFrom(point(0, 0), point(5, 0)) : [point(0, -7), point(0, 7)];
    assert.equal(addWater(town, lake ? 'lake' : 'river', shape), '');
    addPath(town, [point(-16, a.z), a]);
    addPath(town, [point(16, b.z), b]);
    assert.equal(addFerry(town, a, b), '');
    const { mesh, view } = setup(town);
    const docks = mesh('docks'), [first, last] = town.ferries[0].points;
    for (const [stop, side] of [[first, -1], [last, 1]]) {
      const edge = stop.x + side * (lake ? 0.8 : 0.52);
      const h = surface(docks, edge, stop.z);
      assert.ok(h > 0.16 && h < 0.2);
      assert.equal(surface(docks, stop.x, stop.z), undefined);
    }
    view.step([{ ...first, yaw: lake ? Math.PI / 2 : 0, carId: 7 }], []);
    const boat = mesh('ferry');
    assert.equal(boat.count, 1);
    // Even when occupied, the vessel carries no dummy blocking the real car.
    assert.ok(Math.abs(surface(boat, first.x, first.z) - 0.18) < 1e-6);
    view.sync(structuredClone(town));
    assert.equal(mesh('docks'), docks);
    view.sync(blank());
    assert.equal(mesh('docks'), undefined);
    assert.equal(boat.count, 0);
  }
});

test('the crane places cargo on deck, picks it back up and keeps the cable over the hook', () => {
  const town = blank();
  addWater(town, 'lake', lakeFrom(point(0, 0), point(5, 0)));
  assert.equal(addFreighter(town, point(-3, 0), point(3, 0)), '');
  for (const x of [-7, 7]) town.items.push({ type: 'harbor', variant: 2, x, z: 0, yaw: 0 });
  const { mesh, view } = setup(town), at = fleet(town);
  const forward = at(0)[0].duration + 2.8;
  const show = t => {
    const ships = at(t);
    view.step([], ships, t);
    return ships[0];
  };
  show(0);
  const cargo = mesh('containers');
  assert.equal(cargo.count, 0);
  show(2.8 * 0.59);
  assert.equal(cargo.count, 1);
  const block = location(cargo, 0, 0.654, 0.199), hook = location(mesh('hook'));
  assert.ok(block.y > 1.1);
  assert.ok(block.distanceTo(location(mesh('hook'), 0, -0.21, 0)) < 1e-5);
  assert.ok(hook.distanceTo(location(mesh('chain'), 0, -1, 0)) < 1e-5);
  assert.ok(Math.abs(location(mesh('jib'), 0, 0, 1.072).x - hook.x) < 1e-5);
  const boat = show(4);
  assert.equal(cargo.count, 1);
  assert.ok(location(cargo).distanceTo(new Vector3(boat.x, 0, boat.z)) < 1e-5);
  show(forward + 2.8 * 0.41);
  assert.ok(location(cargo).y > 0.6);
  show(forward + 2.4);
  assert.equal(cargo.count, 0);
  view.sync(blank());
  for (const name of ['freighter', 'containers', 'craneHead', 'jib', 'hook', 'chain'])
    assert.equal(mesh(name).count, 0);
});

test('beacons pulse independently of the shared toy paint and clear when removed', () => {
  const town = blank();
  town.items.push({ type: 'harbor', variant: 3, x: -3, z: 7, yaw: 1.2 });
  const { mesh, view } = setup(town);
  const beacon = mesh('beacon'), color = beacon.material.color.clone();
  assert.ok(view.materials.includes(beacon.material));
  assert.ok(location(beacon).distanceTo(new Vector3(-3, 2.351, 7)) < 1e-5);
  view.step([], [], 1.2);
  assert.ok(!beacon.material.color.equals(color));
  view.sync(blank());
  assert.equal(beacon.count, 0);
});
