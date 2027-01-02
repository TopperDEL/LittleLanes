import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Group, Matrix4, Raycaster, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { makeModel, parts } from '../src/models.js';
import { addPath, blank, point } from '../src/map.js';
import { Traffic } from '../src/traffic.js';
import { addParking, parkingLayout, rampHeight } from '../src/parking.js';
import { parkingView, parkingModel } from '../src/parking-view.js';

const { ground, levels, rampStart, rampEnd, stallX, stallZ } = parkingLayout;

function setup(town) {
  const world = new Group(), view = parkingView(world, batch, parts);
  view.sync(town);
  return { view, mesh: name => world.getObjectByName(name) };
}

function light(mesh, i) {
  const color = new Color();
  mesh.getColorAt(i, color);
  return color.getHex();
}

function surface(decks, x, y, z) {
  const ray = new Raycaster(new Vector3(x, y, z), new Vector3(0, -1, 0));
  return ray.intersectObject(decks)[0]?.point.y;
}

test('badges stay above ground and only the approach projects beyond either parking plot', () => {
  for (const variant of [0, 1, 2, 3]) {
    const pos = batch(makeModel('parking', variant)).geometry.attributes.position;
    assert.ok(pos.count > 0);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      assert.ok(y >= -1e-6 && Number.isFinite(y));
      if (variant === 1 || variant === 2) assert.ok(Math.hypot(x, z) <= 1.28);
      else assert.ok(Math.hypot(x, z) <= 2.45 ||
        Math.abs(x) < 1.74 && y < 0.05 && z > 1.6 && z <= 2.75);
    }
  }
});

test('both previews match their live, empty parking spaces and their type of road connection', () => {
  for (const variant of [0, 3]) for (const curb of [true, false]) {
    const town = blank();
    town.items.push({ type: 'parking', variant, id: 1, x: 0, z: 0, yaw: 0, curb });
    const { mesh } = setup(town);
    for (const decks of [mesh('decks'), batch(parkingModel(parts, variant, curb))]) {
      assert.ok(Math.abs(surface(decks, 0, 1, 2.67) - 0.014) < 1e-6);
      // A curb has a wide, short entrance. The round cap takes a longer, narrow one.
      assert.equal(surface(decks, 1.6, 1, 2.66) != null, curb);
      assert.equal(surface(decks, 0.42, 1, 2.92) != null, !curb);
      for (const x of stallX) {
        const y = variant === 0 && x > 0 ? levels[1] : ground;
        for (const dx of [-0.25, 0, 0.25]) {
          for (const dz of [-0.54, 0, 0.54])
            assert.ok(Math.abs(surface(decks, x + dx, y + 1, stallZ + dz) - y) < 1e-6);
        }
      }
    }
  }
});

test('both lanes follow the traffic grade continuously from apron to deck', () => {
  for (const variant of [0, 3]) {
    const decks = batch(parkingModel(parts, variant, true));
    for (const x of stallX) {
      for (let i = 0; i <= 32; i++) {
        const z = rampStart + (rampEnd - rampStart) * i / 32;
        const y = variant === 0 && x > 0 ? rampHeight(z) : ground;
        // Just outside the arrows, within a tyre width. The curved shoulders
        // are tessellated, so allow a small difference from the exact profile.
        assert.ok(Math.abs(surface(decks, x + 0.27, y + 1, z) - y) < 0.004);
      }
    }
  }
});

test('four live arrivals, parking and departure update the corresponding lamps', () => {
  const town = blank();
  addPath(town, [point(0, 12), point(0, 0)]);
  assert.equal(addParking(town, point(0, 0)), '');
  const traffic = new Traffic(town, [0, 2, 4, 6].map(z => ({ id: town.serial++, variant: 0, x: 0.42, z })));
  const { mesh, view } = setup(town), lamps = mesh('vacancy');
  assert.ok(view.materials.includes(lamps.material));
  const free = light(lamps, 0), [state] = traffic.parking;
  const reserved = new Set();
  let full = false, departed = false;
  for (let frame = 0; frame < 60 * 22; frame++) {
    traffic.update(1 / 60);
    view.step(traffic.parking, traffic.time);
    for (const [i, id] of state.slots.entries()) {
      if (id != null) {
        assert.notEqual(light(lamps, i), free);
        const car = traffic.cars.find(c => c.id === id);
        assert.equal(car.x, stallX[i]);
        assert.equal(car.height + 0.014, car.x > 0 ? levels[1] : ground);
      } else if (state.reserved === i) {
        if (light(lamps, i) !== free) reserved.add(i);
      } else {
        assert.equal(light(lamps, i), free);
        if (full) departed = true;
      }
    }
    if (!state.slots.includes(null)) full = true;
  }
  assert.equal(reserved.size, 4);
  assert.ok(full && departed);
});

test('opposite lots share two draw calls, track their own IDs through edits and leave no lights behind', () => {
  const town = blank();
  addPath(town, [point(-6, 0), point(6, 0)]);
  for (const [i, n] of town.nodes.entries()) assert.equal(addParking(town, n, i ? 3 : 0), '');
  const [a, b] = town.items;
  town.items.push({ type: 'parking', variant: 1, x: -4, z: 4 });
  const { mesh, view } = setup(town), decks = mesh('decks'), lamps = mesh('vacancy');
  assert.equal(mesh('parking').children.length, 2);
  assert.equal(lamps.count, 8);
  view.step([{ id: b.id, slots: [7, null, null, null] }]);
  assert.notEqual(light(lamps, 0), light(lamps, 4));
  const matrix = new Matrix4();
  lamps.getMatrixAt(0, matrix);
  const local = new Vector3().setFromMatrixPosition(matrix).sub(new Vector3(a.x, 0, a.z));
  lamps.getMatrixAt(4, matrix);
  const opposite = new Vector3().setFromMatrixPosition(matrix).sub(new Vector3(b.x, 0, b.z));
  assert.ok(Math.hypot(local.x + opposite.x, local.z + opposite.z) < 1e-6);
  view.sync(structuredClone(town));
  assert.equal(mesh('decks'), decks);
  view.sync(blank());
  assert.equal(mesh('parking').children.length, 0);
});
