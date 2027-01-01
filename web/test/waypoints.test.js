import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point as p, distance, addPath, addStructure, nearest, structureConflict } from '../src/map.js';
import { waypoints, moveWaypoint } from '../src/waypoints.js';
import { addParking, validParking } from '../src/parking.js';
import { planNote, validNotes } from '../src/music.js';
import { addRail, addTrain, getTurnouts, validRails } from '../src/rail.js';
import { addWater, validWater } from '../src/water.js';
import { addFreighter, validFreight } from '../src/freight.js';
import { ferryConflict } from '../src/ferry.js';
import { addFence } from '../src/fences.js';
import { runwayEnds, runwayFrom } from '../src/runway.js';
import { Traffic } from '../src/traffic.js';
import { CityStore } from '../src/city-store.js';
import { visibleTown } from '../src/pack-filter.js';
import { harborTown } from '../src/harbor-town.js';

function pick(town, kind, at) {
  const handles = waypoints(town).filter(h => h.kind === kind && distance(h, at) < 1e-6);
  assert.equal(handles.length, 1, JSON.stringify({ kind, at }));
  return handles[0];
}

function move(town, kind, from, to) {
  const original = structuredClone(town);
  const handle = pick(town, kind, from);
  const preview = moveWaypoint(town, handle, to, true);
  assert.ok(preview.lines.length);
  assert.equal(preview.next, undefined);
  const { next, error, lines } = moveWaypoint(town, handle, to);
  assert.ok(next, error);
  assert.deepEqual(lines, preview.lines);
  assert.deepEqual(town, original);
  const store = new CityStore({
    length: 0,
    setItem(key, value) { this.data = value; },
    getItem() { return this.data; },
  });
  const entry = store.save('Test', next);
  assert.deepEqual(store.read(entry.id), next);
  return next;
}

test('a signal and its four streets move as one, with lane count, stroke and one-way direction intact', () => {
  const town = blank();
  addPath(town, [p(-10, 0), p(10, 0)], { lanes: 2, direction: 'reverse' });
  addPath(town, [p(0, -10), p(0, 10)]);
  const junction = town.nodes.find(n => n.x === 0 && n.z === 0);
  junction.signal = true;
  const next = move(town, 'road', junction, p(2, 1));
  assert.deepEqual(next.nodes.find(n => n.id === junction.id), { ...junction, x: 2, z: 1 });
  assert.equal(next.edges.filter(e => e.a === junction.id || e.b === junction.id).length, 4);
  assert.deepEqual(next.edges, town.edges);
});

test('a virtual road handle creates a new bend and carries its car, note and hidden garage along', () => {
  const town = blank();
  addPath(town, [p(0, 0), p(20, 0)]);
  assert.equal(addParking(town, p(0, 0)), '');
  town.notes = [planNote(town, p(15, 0), 2)];
  town.serial++;
  town.cars.push({ id: town.serial++, variant: 1, x: 5, z: .42, deck: 'ground' });
  const next = move(town, 'road', p(10, 0), p(10, 5));
  assert.equal(next.nodes.length, 3);
  assert.equal(next.edges.length, 2);
  assert.ok(next.edges.every(e => e.stroke === town.edges[0].stroke));
  assert.ok(validParking(next) && validNotes(next));
  assert.notEqual(next.items[0].yaw, town.items[0].yaw);
  assert.equal(next.notes[0].z, 2.5);
  assert.ok(Math.abs(nearest(next, next.cars[0]).d - .42) < 1e-6);
  assert.equal(new Traffic(next, next.cars).cars.length, 1);
});

test('a moved street gets a real junction when it crosses another street', () => {
  const town = blank();
  addPath(town, [p(-15, 0), p(-5, 0)]);
  addPath(town, [p(0, -10), p(0, 10)]);
  const next = move(town, 'road', p(-5, 0), p(5, 0));
  const junction = next.nodes.find(n => n.x === 0 && n.z === 0);
  assert.equal(next.edges.filter(e => e.a === junction.id || e.b === junction.id).length, 4);
});

test('bridges and tunnels retain one span and cannot be shortened past the ramp limit', () => {
  for (const structure of ['bridge', 'tunnel']) {
    const town = blank();
    assert.equal(addStructure(town, p(0, 0), p(18, 0), { structure }), '');
    const next = move(town, 'road', p(18, 0), p(18, 2));
    assert.equal(next.edges[0].structure, structure);
    assert.ok(!structureConflict(next));
    assert.equal(waypoints(town).length, 2);
    const bad = moveWaypoint(town, waypoints(town)[0], p(16, 0));
    assert.ok(bad.error && !bad.next);
    assert.equal(town.nodes[0].x, 0);
  }
});

test('moving an automatic switch bends both lines without disconnecting the train', () => {
  const town = blank();
  assert.equal(addRail(town, 4, [p(-14, 0), p(14, 0)]), '');
  assert.equal(addRail(town, 4, [p(0, 0), p(7, 10)]), '');
  assert.equal(addTrain(town, p(-9, 0), 1), '');
  const next = move(town, 'rail', p(0, 0), p(-1, 2));
  assert.equal(getTurnouts(next).length, 1);
  assert.ok(distance(getTurnouts(next)[0], p(-1, 2)) < 1e-6);
  assert.ok(validRails(next));
  assert.equal(new Traffic(next).rail.trains[0].paths.length, 2);
  assert.deepEqual(next.rails[0].points[0], town.rails[0].points[0]);
  assert.deepEqual(next.rails[1].points.at(-1), town.rails[1].points.at(-1));
});

test('rail midpoint bends smoothly and a loop closure remains welded', () => {
  const town = blank();
  assert.equal(addRail(town, 4, [p(-12, 0), p(12, 0)]), '');
  const next = move(town, 'rail', p(0, 0), p(0, 3));
  assert.ok(next.rails[0].points.length > 3 && validRails(next));
  const ring = blank();
  assert.equal(addRail(ring, 4, [p(0, 0), p(14, 0), p(14, 12), p(0, 12), p(0, 0)]), '');
  const seam = ring.rails[0].points[0];
  const loop = move(ring, 'rail', seam, p(seam.x + .7, seam.z - .3));
  const line = loop.rails[0].points;
  assert.deepEqual(line[0], line.at(-1));
});

test('a freighter follows a reshaped river and lake closure is editable without a duplicate vertex', () => {
  const town = blank();
  assert.equal(addWater(town, 'river', [p(-10, 0), p(10, 0)]), '');
  assert.equal(addFreighter(town, p(10, 0), p(-10, 0)), '');
  assert.equal(addWater(town, 'lake', [p(0, 5), p(10, 5), p(10, 15), p(0, 15)]), '');
  const next = move(town, 'river', p(0, 0), p(0, 2));
  assert.deepEqual(next.freighters[0].points, [p(10, 0), p(0, 2), p(-10, 0)]);
  assert.ok(validFreight(next));
  const lake = move(next, 'lake', p(0, 10), p(-2, 10));
  assert.ok(validWater(lake));
  assert.equal(lake.water[1].points.length, 5);
  assert.deepEqual(lake.water[1].points[0], p(-2, 10));
  const invalid = moveWaypoint(next, pick(next, 'lake', p(0, 10)), p(14, 10));
  assert.ok(invalid.error && !invalid.next);
});

test('unavailable packs expose no handles but their existing links stay valid', () => {
  const town = harborTown();
  const visible = visibleTown(town, ['farm-animals', 'railway', 'harbor']);
  const handles = waypoints(town, visible);
  assert.deepEqual(new Set(handles.map(h => h.kind)), new Set(['road', 'river', 'lake']));
  const next = move(town, 'road', p(-7, 0), p(-7.5, 1));
  assert.ok(!ferryConflict(next));
  const old = town.water[1].points[0];
  const river = move(town, 'river', old, p(old.x, old.z + 1));
  assert.ok(validFreight(river));
  assert.deepEqual(river.freighters[0].points[0], river.water[1].points[0]);
});

test('shared fence posts stay together and a lengthened runway enables jets', () => {
  const town = blank();
  addFence(town, p(0, 0), p(5, 0));
  addFence(town, p(5, 0), p(5, 5));
  const next = move(town, 'fence', p(5, 0), p(6, -1));
  assert.deepEqual(next.fences[0].end, p(6, -1));
  assert.deepEqual(next.fences[1], { x: 6, z: -1, end: p(5, 5) });
  town.items.push({ id: town.serial++, ...runwayFrom(p(0, -10), p(8, -10)) });
  assert.ok(!waypoints(town, visibleTown(town, ['aviation'])).some(h => h.kind === 'runway'));
  const airport = move(town, 'runway', p(8, -10), p(13, -10));
  assert.equal(airport.items[0].variant, 1);
  assert.equal(airport.items[0].id, town.items[0].id);
  assert.deepEqual(runwayEnds(airport.items[0]), [p(0, -10), p(13, -10)]);
});

test('dense street bends use spaced handles, adjacent samples move softly, endpoints stay put', () => {
  const town = blank();
  addPath(town, Array.from({ length: 17 }, (_, i) => p(i * .5, Math.sin(i / 5))));
  const handles = waypoints(town);
  assert.ok(handles.length > 3 && handles.length < town.nodes.length / 2);
  const mid = handles[2];
  const next = move(town, 'road', mid, p(mid.x, mid.z + .8));
  assert.deepEqual(next.nodes[0], town.nodes[0]);
  assert.deepEqual(next.nodes.at(-1), town.nodes.at(-1));
  assert.equal(next.nodes.length, town.nodes.length);
  const centre = next.nodes.findIndex(n => n.id === mid.node);
  for (const i of [centre - 1, centre + 1]) {
    const shift = next.nodes[i].z - town.nodes[i].z;
    assert.ok(shift > .5 && shift < .8);
  }
});
