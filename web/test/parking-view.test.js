import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Group, Matrix4, Raycaster, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';
import { addPath, blank, point } from '../src/map.js';
import { Traffic } from '../src/traffic.js';
import { addParking, parkingLayout } from '../src/parking.js';
import { parkingView, parkingBadge } from '../src/parking-view.js';

const { ground, levels, liftZ, stallZ } = parkingLayout;

function setup(town) {
  const world = new Group(), view = parkingView(world, batch, parts);
  view.sync(town);
  return { view, mesh: name => world.getObjectByName(name) };
}

function location(mesh, index, x = 0, y = 0, z = 0) {
  const transform = new Matrix4();
  mesh.getMatrixAt(index, transform);
  return new Vector3(x, y, z).applyMatrix4(transform);
}

function light(mesh, i) {
  const color = new Color();
  mesh.getColorAt(i, color);
  return color.getHex();
}

test('garage, charger and meter badges stay above ground and all decor fits its plot', () => {
  for (let variant = 0; variant < 3; variant++) {
    const model = new Group();
    parkingBadge(model, variant, parts);
    const pos = batch(model).geometry.attributes.position;
    assert.ok(pos.count > 0);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      assert.ok(y >= -1e-6 && Number.isFinite(y));
      if (variant) assert.ok(Math.hypot(x, z) <= 1.28);
      else assert.ok(Math.hypot(x, z) <= 2.45 || Math.abs(x) < 0.93 && z < 2.981);
    }
  }
});

test('both stalls and the driveway are level with traffic, with room to turn and roll', () => {
  const town = blank();
  town.items.push({ type: 'parking', variant: 0, id: 1, x: 0, z: 0, yaw: 0 });
  const { mesh } = setup(town), decks = mesh('decks');
  const down = new Vector3(0, -1, 0);
  function surface(x, y, z) {
    return new Raycaster(new Vector3(x, y, z), down).intersectObject(decks)[0].point.y;
  }
  for (const x of [-0.42, 0.42]) {
    assert.ok(Math.abs(surface(x, 1, 2.71) - 0.014) < 1e-6);
  }
  for (const y of levels) {
    for (const x of [-0.328, 0.328]) {
      for (const z of [stallZ - 0.6, stallZ, stallZ + 0.6]) {
        assert.ok(Math.abs(surface(x, y + 1.05, z) - y) < 1e-6);
      }
    }
  }
  for (let i = 0; i < 36; i++) {
    const a = i * Math.PI / 18;
    const floor = surface(0.68 * Math.sin(a), 4, liftZ + 0.68 * Math.cos(a));
    assert.ok(floor < ground);
  }
});

test('the gate clears only the entry lane and the turntable follows a live car at every height', () => {
  const town = blank();
  addPath(town, [point(0, 12), point(0, 0)]);
  assert.equal(addParking(town, point(0, 0)), '');
  const site = town.items[0];
  const traffic = new Traffic(town, [0, 2].map(z => ({ id: town.serial++, variant: 0, x: 0.42, z })));
  const { mesh, view } = setup(town), arm = mesh('parking-arms'), tables = mesh('turntables');
  const lamps = mesh('vacancy');
  assert.ok(view.materials.includes(lamps.material));
  const free = light(lamps, 0);
  assert.equal(light(lamps, 1), free);
  const closed = location(arm, 0, -0.91);
  assert.ok(closed.x > 0 && closed.x < 0.09);
  assert.ok(Math.abs(closed.z - site.z - 1.77) < 1e-6);
  const [state] = traffic.parking;
  const lifted = new Set();
  let open = false, full = false, departed = false;
  for (let frame = 0; frame < 60 * 25; frame++) {
    traffic.update(1 / 60);
    view.step(traffic.parking, traffic.time);
    if (state.gate === 1) {
      open = true;
      const tip = location(arm, 0, -0.91);
      assert.ok(tip.y > 1.05 && tip.x > 0.9);
    }
    const deck = location(tables, 0);
    assert.ok(Math.abs(deck.y - state.lift) < 1e-6);
    for (const car of traffic.cars) {
      if (car.parking !== site.id || Math.abs(car.z - site.z - liftZ) > 1e-6 || Math.abs(car.x) > 1e-6)
        continue;
      assert.ok(Math.abs(car.height + 0.014 - deck.y) < 1e-6);
      if (state.turn < -0.1 && state.turn > -3) {
        lifted.add(car.id);
        const tip = location(tables, 0, 0, 0, -0.5);
        assert.ok(Math.abs(tip.x - car.x - 0.5 * Math.sin(car.yaw)) < 1e-6);
      }
    }
    if (state.slots.every(id => id != null)) {
      full = true;
      assert.notEqual(light(lamps, 0), free);
      assert.equal(light(lamps, 1), light(lamps, 0));
    } else if (full && !state.gate) {
      departed = true;
      assert.equal(light(lamps, 0), free);
    }
  }
  assert.equal(lifted.size, 2);
  assert.ok(open && full && departed);
});

test('opposite garages follow their own IDs through edits and leave no lights on removal', () => {
  const town = blank();
  addPath(town, [point(-6, 0), point(6, 0)]);
  for (const n of town.nodes) assert.equal(addParking(town, n), '');
  const [a, b] = town.items;
  town.items.push({ type: 'parking', variant: 1, x: -4, z: 4 });
  const { mesh, view } = setup(town), decks = mesh('decks'), tables = mesh('turntables');
  assert.equal(tables.count, 2);
  view.step([{ id: b.id, gate: 0, turn: 0, lift: levels[1], slots: [7, null] }]);
  assert.ok(location(tables, 0).distanceTo(new Vector3(a.x + liftZ, ground, a.z)) < 1e-6);
  assert.ok(location(tables, 1).distanceTo(new Vector3(b.x - liftZ, levels[1], b.z)) < 1e-6);
  view.sync(structuredClone(town));
  assert.equal(mesh('decks'), decks);
  view.sync(blank());
  assert.equal(mesh('parking').children.length, 0);
});
