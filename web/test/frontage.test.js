import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, addPath, nearest, distance, roadWidth } from '../src/map.js';
import { followFrontage, snapBuilding } from '../src/frontage.js';
import { moveToy, canTurn } from '../src/edit-toys.js';
import { moveWaypoint, waypoints } from '../src/waypoints.js';
import { addParking, validParking } from '../src/parking.js';
import { resized } from '../src/scale.js';
import { visibleTown } from '../src/pack-filter.js';
import { CityStore } from '../src/city-store.js';

const house = (x, z) => ({ type: 'house', variant: 0, x, z, yaw: 0 });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' expected ' + b);
const line = (options = {}, end = point(30, 0)) => {
  const town = { ...blank(), size: 35, height: 0, handleId: null };
  addPath(town, [point(0, 0), end], options);
  return town;
};

function aligned(town, item) {
  const { at, d, edge } = nearest(town, item);
  close(distance(at, item.frontage ?? item.curb), 0);
  close(d, roadWidth(edge) / 2 + (item.curb ? 2.45 : 1.22));
  close(item.x + d * Math.sin(item.yaw), at.x);
  close(item.z + d * Math.cos(item.yaw), at.z);
}

test('homes, shops and stations line up with either curb of a diagonal, including one-way roads', () => {
  for (const direction of ['both', 'forward', 'reverse']) for (const lanes of [1, 2, 3]) {
    const town = line({ lanes, direction }, point(24, 18));
    for (const type of ['house', 'neighbourhood', 'barn', 'shop', 'bank', 'windmill', 'depot']) {
      for (const side of [-1, 1]) {
        const item = snapBuilding(town, { type, variant: 0, x: 12 - side * 0.6, z: 9 + side * 0.8 });
        aligned(town, item);
        assert.equal(Math.sign(item.z - 9), side);
      }
    }
  }
  const town = line();
  assert.deepEqual(snapBuilding(town, house(4, 8)), house(4, 8));
  assert.deepEqual(snapBuilding(town, { type: 'tree', x: 4, z: 1 }), { type: 'tree', x: 4, z: 1 });
  town.edges[0].structure = 'bridge';
  assert.ok(!snapBuilding(town, house(8, 2)).frontage);
});

test('preview, drop, street widening, rescaling and a deliberate free rotation use the same building centre', () => {
  const town = line();
  town.items.push(house(3, 10));
  const grip = { list: 'items', index: 0, toy: town.items[0], origin: point(3, 10) };
  const p = point(7, -2.8);
  const preview = moveToy(town, grip, p, true).toy;
  const { next } = moveToy(town, grip, p);
  const [item] = next.items;
  close(distance(item, preview), 0);
  aligned(next, item);
  next.edges[0].lanes = 3;
  followFrontage(next, item);
  aligned(next, item);
  const smaller = resized(next, -1);
  aligned(smaller, smaller.items[0]);
  const turn = { ...grip, toy: item, turn: true, origin: point(item.x, item.z + 2) };
  const free = moveToy(next, turn, point(item.x + 2, item.z)).next.items[0];
  assert.ok(!free.frontage);
  close(distance(free, item), 0);
  close(free.yaw, Math.PI / 2);
});

test('roadside garage, flat lot and house follow a bent street through a save, resize and pack change', () => {
  const town = line();
  assert.equal(addParking(town, point(5, 2), 3), '');
  assert.equal(addParking(town, point(24, -2), 0), '');
  town.items.push(snapBuilding(town, house(9, -1.7)));
  const handle = waypoints(town).find(h => h.kind === 'road' && h.edge === 0);
  const { next, error } = moveWaypoint(town, handle, point(15, 5));
  assert.ok(next, error);
  const changed = resized(next, 1);
  const store = new CityStore({ length: 0, setItem(key, value) { this.data = value; }, getItem() { return this.data; } });
  const city = store.read(store.save('Am Straßenrand', changed).id);
  assert.deepEqual(city, changed);
  assert.ok(validParking(city));
  for (const item of city.items) aligned(city, item);
  assert.deepEqual(visibleTown(city, ['parking']).items, [city.items[2]]);
  assert.ok(city.items.slice(0, 2).every(t => !canTurn(t)));
  assert.equal(city.items[0].variant, 3);
  assert.equal(city.items[1].variant, 0);
});

test('moving an end garage to a curb and back replaces its anchor, retaining its ID', () => {
  const town = line();
  assert.equal(addParking(town, point(0, 0)), '');
  const move = (layout, p) => {
    const toy = layout.items[0];
    const { next, error } = moveToy(layout, { list: 'items', toy, origin: toy, index: 0 }, p);
    assert.ok(next, error);
    assert.ok(validParking(next));
    assert.equal(next.items[0].id, town.items[0].id);
    return next;
  };
  const side = move(town, point(10, -2));
  assert.ok(side.items[0].curb && !side.items[0].node);
  const end = move(side, point(30, 0)).items[0];
  assert.ok(!end.curb && end.node === town.nodes[1].id);
});
