import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { addPath, addStructure, blank, distance, nearest, point, streetOverlaps } from '../src/map.js';
import { makeModel } from '../src/models.js';
import { needPlaces } from '../src/need-places.js';
import { Traffic } from '../src/traffic.js';

function street(length, options) {
  const town = blank();
  addPath(town, [point(0, 0), point(length, 0)], options);
  return town;
}

test('one short street can host public requests without a single toy or an occupied lane', () => {
  const town = street(4);
  const [site] = needPlaces(town);
  assert.ok(site.curb && site.y === 0);
  assert.deepEqual(site.kinds, [0, 1, 2, 5, 9]);
  assert.ok(!streetOverlaps(town, { type: 'stop', ...site }));
  assert.deepEqual(site.at, point(2, 0));
  assert.ok(Math.cos(site.yaw) * site.z < 0);
  const traffic = new Traffic(town, [{ id: town.serial++, variant: 20, x: 0.1, z: 0.42 }]);
  let arrived = false;
  for (let frame = 0; frame < 180; frame++) {
    traffic.update(1 / 60);
    if (site.near(traffic.cars[0])) arrived = true;
  }
  assert.ok(arrived);
});

test('residents and visitors ask at their own roof, independent of toy order or unrelated edits', () => {
  const town = street(32);
  const destinations = ['house', 'shop', 'neighbourhood', 'barn', 'park', 'stall', 'rail'];
  destinations.forEach((type, i) => town.items.push({
    type, variant: [0, 0, 3, 0, 4, 1, 2][i], x: 4 * (i + 1), z: i % 2 ? -3 : 3,
  }));
  town.items.push({ type: 'tree', x: 2, z: -3 }, { type: 'house', x: 9, z: 12 });
  const before = structuredClone(town);
  const places = needPlaces(town);
  assert.deepEqual(town, before);
  const roofs = places.filter(p => !p.curb);
  assert.equal(roofs.length, destinations.length);
  for (const [i, p] of roofs.entries()) {
    const item = town.items[i];
    assert.deepEqual(point(p.x, p.z), point(item.x, item.z));
    assert.deepEqual(p.at, point(item.x, 0));
    assert.ok(p.y >= new Box3().setFromObject(makeModel(item.type, item.variant)).max.y);
  }
  assert.ok(roofs[0].kinds.includes(4));
  assert.ok(roofs[4].kinds.includes(9));
  assert.ok(!roofs[4].kinds.includes(4));
  town.items.reverse();
  town.items.push({ type: 'tree', x: -40, z: -31 });
  const ids = list => list.map(p => p.id).sort();
  assert.equal(new Set(ids(places)).size, places.length);
  assert.deepEqual(ids(needPlaces(town)), ids(places));
});

test('either outer lane can serve a destination, passing on another level or off-road cannot', () => {
  const town = street(14, { lanes: 3 });
  town.items.push({ type: 'house', x: 7, z: 4.2 });
  const [place] = needPlaces(town);
  assert.ok(!place.curb);
  for (const z of [-2.1, 2.1]) assert.ok(place.near({ x: 7, z }));
  for (const other of [{ x: 9 }, { z: 3 }, { height: 1.6 }, { height: -1.6 }, { ferry: 0 }, { parking: 0 }, { hidden: true }])
    assert.ok(!place.near({ ...place.at, ...other }));
});

test('temporary props respect scenery, water, fences, tracks, terrain and runway approaches', () => {
  const span = z => [point(-2, z), point(8, z)];
  for (const obstacle of [
    { items: [{ type: 'tree', x: 3, z: -1.8 }] },
    { water: [{ kind: 'river', points: span(-2.4) }] },
    { fences: [{ x: -2, z: -1.5, end: point(8, -1.5) }] },
    { rails: [{ points: span(-2.1) }] },
    { terrain: [{ x: 3, z: -2.35, r: 1, height: 1.5 }] },
    { items: [{ type: 'airfield', yaw: 0, length: 8, x: 3, z: -9.5 }] },
    { items: span(-2).map(p => ({ type: 'lightPost', pair: 7, ...p })) },
    { items: span(-2).map(p => ({ type: 'alpine', variant: 3, pair: 8, ...p })) },
  ]) {
    const town = Object.assign(street(6), obstacle);
    const places = needPlaces(town);
    assert.ok(places.length > 0 && places.every(p => p.curb && p.z > 0));
    town.fences = [...town.fences ?? [], { x: -2, z: 1.5, end: point(8, 1.5) }];
    assert.deepEqual(needPlaces(town), []);
  }
});

test('avoid dead ends, intersections, rail crossings and suspended sites', () => {
  for (const structure of ['bridge', 'tunnel']) {
    const town = blank();
    assert.deepEqual(needPlaces(town), []);
    assert.equal(addStructure(town, point(0, 0), point(16, 0), { structure }), '');
    assert.deepEqual(needPlaces(town), []);
  }
  const town = street(24);
  addPath(town, [point(12, -9), point(12, 9)]);
  town.rails = [{ points: [point(6, -7), point(6, 7)] }];
  const sites = needPlaces(town);
  assert.ok(sites.length > 0);
  for (const { at } of sites) {
    assert.ok(nearest(town, at).d < 1e-6);
    assert.ok(town.nodes.every(n => distance(at, n) >= 1.2));
    assert.ok(distance(at, point(12, 0)) > 2.4);
    assert.ok(distance(at, point(6, 0)) > 1.6);
  }
});

test('requests move with the roof when a mountain is painted under an existing house', () => {
  const town = street(16);
  town.items.push({ type: 'house', variant: 1, x: 8, z: 2, yaw: 2.9 });
  const [before] = needPlaces(town);
  town.terrain = [{ x: 8, z: 2, r: 4, h: 3 }];
  const [after] = needPlaces(town);
  assert.equal(after.id, before.id);
  assert.deepEqual(after.at, before.at);
  assert.equal(after.y, before.y + 3);
});

test('mail and refuse belong to cottages, apartments and villas, never an empty curb or a shop', () => {
  const town = street(64);
  for (const [type, variants] of [['house', 4], ['neighbourhood', 5], ['shop', 1], ['barn', 1], ['park', 1]]) {
    for (let variant = 0; variant < variants; variant++)
      town.items.push({ type, variant, x: (town.items.length + 1) * 4, z: 2.6 });
  }
  town.terrain = [{ x: 4, z: 2.6, r: 4, h: 2 }];
  const homes = town.items.filter(i => i.type === 'house' || (i.type === 'neighbourhood' && i.variant >= 3));
  const places = needPlaces(town);
  assert.deepEqual(places.filter(p => p.house).map(p => p.house), homes);
  assert.equal(places[0].ground, 2);
  for (const site of places) {
    for (const variant of [3, 4]) assert.equal(site.kinds.includes(variant), homes.includes(site.house));
    if (site.house) assert.equal(site.house, town.items.find(item => item.x === site.x));
  }
});

test('crews walk the last metres to a house near a road end, intersection or crossing', () => {
  for (const x of [0, 6, 12]) {
    const town = street(24);
    addPath(town, [point(12, -9), point(12, 9)]);
    town.rails = [{ points: [point(6, -7), point(6, 7)] }];
    // The corner house sits diagonally off both intersecting roads.
    const house = { type: 'house', variant: 1, x: x === 12 ? 13.8 : x, z: 2.2 };
    town.items.push(house);
    const site = needPlaces(town).find(p => p.house === house);
    assert.ok(site);
    assert.deepEqual(site.kinds, [3, 4]);
    assert.deepEqual(point(site.x, site.z), point(house.x, house.z));
    assert.ok(town.nodes.every(n => distance(site.at, n) >= 1.2));
    assert.ok(distance(site.at, point(12, 0)) > 2.4);
    assert.ok(distance(site.at, point(6, 0)) > 1.6);
  }
  const short = street(1);
  short.items.push({ type: 'house', x: .5, z: 2 });
  assert.equal(needPlaces(short).length, 0);
});
