import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, MeshLambertMaterial, Raycaster, Vector3 } from 'three';
import { addPath, blank, point as p } from '../src/map.js';
import { moveMode } from '../src/move-mode.js';
import { knobAt } from '../src/edit-guide.js';
import { moveToy, transformToy } from '../src/edit-toys.js';
import { Traffic } from '../src/traffic.js';
import { addCable } from '../src/cable.js';
import { addGarland } from '../src/garlands.js';
import { addParking, validParking } from '../src/parking.js';
import { planNote, validNotes } from '../src/music.js';
import { visibleTown } from '../src/pack-filter.js';
import { CityStore } from '../src/city-store.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ≠ ' + b);
const house = (x, z) => ({ type: 'house', variant: 0, x, z, yaw: 0 });
const grip = (town, index, list = 'items') => ({ list, index, toy: town[list][index], origin: town[list][index] });

function session(town, disabled = []) {
  const world = new Group();
  world.scale.setScalar(0.043);
  world.position.set(1, 0.6, -0.5);
  world.rotation.y = Math.PI / 3;
  const mode = moveMode(world, new MeshLambertMaterial());
  const land = {
    animals: new Map(),
    rebuild(layout) { this.drawn = layout; },
    showAnimals(id) { this.lifted = id; },
  };
  const traffic = new Traffic(town, town.cars);
  const history = [];
  function sync() {
    land.rebuild(visibleTown(town, disabled));
    mode.sync(town, land.drawn, land, traffic);
  }
  sync();
  function commit({ next }) {
    history.push(town);
    town = next;
    sync();
    return true;
  }
  function aim({ x, z, y = 0 }, tilt = 0) {
    const origin = world.localToWorld(new Vector3(x, y + 12, z + tilt));
    const at = world.localToWorld(new Vector3(x, y, z));
    const hit = mode.hit(new Raycaster(origin, at.sub(origin).normalize()));
    if (!hit) return p(x, z);
    const local = world.worldToLocal(hit.point);
    return { x: local.x, y: local.y, z: local.z, pick: hit.pick };
  }
  return { mode, world, history, land, aim, commit, traffic, get town() { return town; } };
}

test('a roof grip stays on its plane in a scaled, turned city and commits once, retaining hidden packs', () => {
  const town = blank();
  town.items.push({ type: 'animal', variant: 0, x: -7, z: 0, id: town.serial++ }, house(0, 0));
  const s = session(town, ['farm-animals']);
  const { mode, aim, land, history } = s;
  const start = aim({ x: 0.31, y: 1.3, z: 0 }, 5);
  assert.equal(start.pick.index, 1);
  assert.ok(start.y > 1);
  assert.ok(mode.down(start));
  const end = aim({ x: start.x + 3, z: start.z - 2, y: start.y }, 5);
  near(end.y, start.y);
  mode.move(end);
  assert.equal(land.drawn.items.length, 0);
  assert.deepEqual(town.items[1], house(0, 0));
  assert.equal(history.length, 0);
  mode.release(end, s.commit);
  assert.deepEqual(history, [town]);
  assert.deepEqual(s.town.items[0], town.items[0]);
  near(s.town.items[1].x, 3);
  near(s.town.items[1].z, -2);
  assert.ok(!('y' in s.town.items[1]));
  const store = new CityStore({
    length: 0, setItem(_, value) { this.data = value; }, getItem() { return this.data; },
  });
  assert.deepEqual(store.read(store.save('Nach dem Umzug', s.town).id), s.town);
});

test('tap pins the rotation knob across an adjacent house, with fine adjustments around a fixed centre', () => {
  const town = blank();
  town.items.push(house(0, 0), house(0, 1.45));
  const { mode, aim, commit, history, land } = session(town);
  const start = aim(p(0, 0));
  mode.down(start);
  mode.release(start, commit);
  assert.equal(history.length, 0);
  mode.hover(aim(p(0, 1.45)));
  const at = knobAt(town.items[0]), knob = aim(at);
  assert.ok(knob.pick.turn);
  assert.equal(knob.pick.index, 0);
  mode.down(knob);
  const angle = 0.073;
  const end = aim({ x: Math.sin(angle) * at.z, z: Math.cos(angle) * at.z, y: at.y });
  mode.move(end);
  assert.match(mode.tip, /4°/);
  mode.release(end, commit);
  assert.equal(history.length, 1);
  near(land.drawn.items[0].yaw, angle);
  assert.equal(land.drawn.items[0].x, 0);
  assert.equal(land.drawn.items[0].z, 0);
  assert.deepEqual(land.drawn.items[1], house(0, 1.45));
});

test('turning through the angle boundary preserves grab offset and dead-zone turns leave no history', () => {
  const town = blank();
  town.items.push(house(0, 0));
  const g = { ...grip(town, 0), turn: true, origin: p(0.01, -2) };
  near(transformToy(g, p(-0.01, -2)).yaw, 2 * Math.atan(0.005));
  assert.equal(moveToy(town, g, p(0.01, 0.02)).next, undefined);
  assert.equal(moveToy(town, g, p(0.02, -4)).next, undefined);
  assert.deepEqual(town.items[0], house(0, 0));
});

test('lost tracking, rejected placements and closing the mode restore the original toy and hide temporary geometry', () => {
  const town = blank();
  town.items.push(house(0, 0));
  const { mode, world, land, aim } = session(town);
  assert.equal(mode.down(p(12, 12)), false);
  for (const action of ['cancel', 'reject', 'close']) {
    mode.down(aim(p(0, 0)));
    mode.move(p(4, 1));
    assert.deepEqual(land.drawn.items, []);
    assert.equal(mode.hit(new Raycaster(new Vector3(1, 10, 0), new Vector3(0, 1, 0))).miss, true);
    if (action === 'reject') mode.release(p(4, 1), () => false);
    else mode[action]();
    assert.equal(land.drawn, town);
    assert.equal(world.children.length, 1);
  }
  assert.equal(world.getObjectByName('edit-guide').visible, false);
});

test('a waypoint disc takes precedence at its centre but leaves the overlapping roof grabbable at its rim', () => {
  const town = blank();
  addPath(town, [p(-6, 0), p(6, 0)]);
  town.items.push(house(0, 0));
  const s = session(town);
  const centre = s.aim(p(0, 0));
  assert.equal(centre.pick.handle.kind, 'road');
  assert.equal(s.aim(p(0.57, 0)).pick.toy.type, 'house');
  s.mode.down(centre);
  s.mode.move(p(0, 2));
  s.mode.release(p(0, 2), s.commit);
  assert.equal(s.town.nodes.length, 3);
  assert.deepEqual(s.town.items, town.items);
});

test('an animal is picked at its walking position and cancelling a lift preserves its live pose', () => {
  const town = blank();
  town.items.push({ type: 'animal', variant: 0, x: 0, z: 0, id: town.serial++ });
  const s = session(town), pose = { x: 2, z: 0, yaw: 1 };
  s.land.animals.set(1, pose);
  s.mode.down(p(2, 0));
  s.mode.move(p(5, 0));
  assert.equal(s.land.lifted, 1);
  s.mode.cancel();
  assert.equal(s.land.lifted, undefined);
  assert.equal(s.land.animals.get(1), pose);
  s.mode.down(pose);
  s.mode.release(p(-2, 3), s.commit);
  assert.deepEqual(s.town.items[0], { ...town.items[0], x: -2, z: 3, yaw: 1 });
});

test('a moving car drops only on a road and keeps other drivers in place', () => {
  const town = blank();
  addPath(town, [p(-14, 0), p(14, 0)]);
  for (const x of [-7, 7]) town.cars.push({ id: town.serial++, variant: 0, x, z: 0.5 });
  const { traffic, mode, aim } = session(town);
  traffic.update(0.2);
  const [car, other] = traffic.cars, before = structuredClone(other);
  const start = aim(car);
  assert.equal(start.pick.list, 'cars');
  mode.down(start);
  mode.move(p(3, 10));
  assert.equal(mode.liftedCar, car.id);
  assert.match(mode.release(p(3, 10), assert.fail), /Straße/);
  assert.equal(mode.liftedCar, null);
  mode.down(aim(car));
  mode.release(p(3, 0.5), result => {
    assert.equal(result.car.id, car.id);
    assert.equal(result.resetCars, false);
    return traffic.relocate(result.car);
  });
  near(car.x, 3);
  assert.deepEqual(other, before);
  const snapshot = structuredClone(car);
  traffic.rail.blocked = () => true;
  assert.equal(traffic.relocate({ id: car.id, x: -6, z: 0 }), false);
  assert.deepEqual(car, snapshot);
});

test('garages and music pads snap to valid new sites without changing their IDs', () => {
  const town = blank();
  addPath(town, [p(-12, 0), p(12, 0)]);
  addParking(town, p(-12, 0));
  const garage = moveToy(town, grip(town, 0), p(12, 0));
  assert.ok(garage.resetCars && validParking(garage.next));
  assert.equal(garage.next.items[0].id, town.items[0].id);
  assert.notEqual(garage.next.items[0].node, town.items[0].node);
  town.notes = [planNote(town, p(-5, 0), 2)];
  town.serial++;
  const note = grip(town, 0, 'notes');
  assert.ok(moveToy(town, note, p(6, 8)).error);
  const { next } = moveToy(town, note, p(6, 0.3));
  assert.ok(validNotes(next));
  assert.deepEqual(next.notes[0], { ...town.notes[0], x: 6 });
});

test('moving a cable tower realigns its neighbours and preserves span limits for cables and garlands', () => {
  const town = blank();
  addCable(town, p(0, 0), p(0, 8));
  const { next } = moveToy(town, grip(town, 1), p(8, 0));
  near(next.items[0].yaw, Math.PI / 2);
  near(next.items[1].yaw, -Math.PI / 2);
  assert.equal(next.items[0].pair, next.items[1].pair);
  assert.ok(moveToy(town, grip(town, 1), p(0, 1)).error);
  addGarland(town, p(3, 0), p(3, 6));
  assert.ok(moveToy(town, grip(town, 2), p(30, 0)).error);
  assert.equal(moveToy(town, grip(town, 2), p(6, 0)).next.items[2].x, 6);
});
