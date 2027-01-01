import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Raycaster, Vector3 } from 'three';
import { parts, makeModel } from '../src/models.js';
import { batch } from '../src/land.js';
import { addPath, blank, distance, point, project, roadWidth } from '../src/map.js';
import { addWater, lakeFrom } from '../src/water.js';
import { addFerry, ferryHousePose, ferryHousePosition, hitFerry } from '../src/ferry.js';
import { addFreighter, fleet } from '../src/freight.js';
import { ferryHouse, harborView } from '../src/harbor-view.js';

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

test('the ferry house preview stands on the ground beside the entire approach, including wide roads', () => {
  for (const half of [undefined, roadWidth({ lanes: 2 }) / 2, roadWidth({ lanes: 3 }) / 2]) {
    const house = batch(ferryHouse(parts, half));
    const center = ferryHousePosition(point(0, 0), point(0, 1), half);
    const p = house.geometry.attributes.position;
    let bottom = Infinity;
    for (let i = 0; i < p.count; i++) {
      assert.ok(p.getX(i) > (half ?? roadWidth() / 2), 'awning must clear the road');
      assert.ok(Math.hypot(p.getX(i) - center.x, p.getZ(i) - center.z) < 0.69);
      bottom = Math.min(bottom, p.getY(i));
    }
    assert.ok(Math.abs(bottom) < 1e-6);
    assert.ok(surface(house, center.x, center.z) > 1.4);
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
    for (const [shore, stop, side] of [[a, first, -1], [b, last, 1]]) {
      const edge = stop.x + side * (lake ? 0.8 : 0.52);
      const h = surface(docks, edge, stop.z);
      assert.ok(h > 0.16 && h < 0.2);
      assert.equal(surface(docks, stop.x, stop.z), undefined);
      const house = ferryHousePosition(shore, stop);
      assert.ok(surface(docks, house.x, house.z) > 1.4);
    }
    view.step([{ ...first, yaw: lake ? Math.PI / 2 : 0, carId: 7 }], []);
    const boat = mesh('ferry');
    assert.equal(boat.count, 1);
    // Even when occupied, the vessel carries no dummy blocking the real car.
    assert.ok(Math.abs(surface(boat, first.x, first.z) - 0.18) < 1e-6);
    view.sync(structuredClone(town));
    assert.equal(mesh('docks'), docks);
    town.edges[0].lanes = 3;
    view.sync(town);
    const old = ferryHousePosition(a, first);
    const moved = ferryHousePosition(a, first, roadWidth(town.edges[0]) / 2);
    assert.equal(surface(mesh('docks'), old.x, old.z), undefined);
    assert.ok(surface(mesh('docks'), moved.x, moved.z) > 1.4);
    view.sync(blank());
    assert.equal(mesh('docks'), undefined);
    assert.equal(boat.count, 0);
  }
});

test('angled approaches keep both ticket booths clear of the street and ramp, including the preview and eraser', () => {
  const town = blank(), a = point(-7, 0), b = point(7, 0);
  addWater(town, 'lake', lakeFrom(point(0, 0), point(5, 0)));
  addPath(town, [point(-11, 0), a]);
  addPath(town, [point(11, 0), b]);
  assert.equal(addFerry(town, a, b), '');
  const { mesh, view } = setup(town);
  // Swing both streets, leaving the two ramp endpoints in place.
  for (const n of town.nodes) if (Math.abs(n.x) === 11) n.z = -6;
  view.sync(town);
  for (const [i, shore] of [a, b].entries()) {
    const berth = town.ferries[0].points[i];
    const connector = point(i ? 11 : -11, -6);
    const half = roadWidth() / 2;
    const house = ferryHousePosition(shore, berth, half, connector);
    assert.ok(surface(mesh('docks'), house.x, house.z) > 1.4);
    assert.equal(hitFerry(town, house), 0);
    assert.equal(hitFerry(town, ferryHousePosition(shore, berth)), -1);
    const preview = batch(ferryHouse(parts, half));
    const pose = ferryHousePose(shore, berth, half, connector);
    preview.position.set(shore.x + pose.x, 0, shore.z + pose.z);
    preview.rotation.y = pose.yaw;
    preview.updateMatrixWorld();
    assert.ok(surface(preview, house.x, house.z) > 1.4);
    const p = preview.geometry.attributes.position;
    const v = new Vector3();
    for (let j = 0; j < p.count; j++) {
      v.fromBufferAttribute(p, j).applyMatrix4(preview.matrixWorld);
      assert.ok(distance(v, project(v, connector, shore)) > half);
      assert.ok(distance(v, project(v, shore, berth)) > 0.68);
    }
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
