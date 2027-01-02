import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3 } from 'three';
import { makeModel, parts } from '../src/models.js';
import { batch } from '../src/land.js';
import { addPath, blank, point, radius } from '../src/map.js';
import { Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';
import { isWinter } from '../src/seasons.js';
import { seasonalNames, winterView } from '../src/winter.js';

function toy(id, variant, x = 0, z = 0, yaw = 0) {
  return { type: 'winter', id, variant, x, z, yaw };
}

function scene(...items) {
  const world = new Group(), view = winterView(world, batch, parts);
  const mesh = name => world.getObjectByName('winter-' + name);
  function matrix(name, i = 0) {
    const m = new Matrix4();
    assert.ok(mesh(name)?.count > i, 'Missing ' + name);
    mesh(name).getMatrixAt(i, m);
    return m;
  }
  const pos = (name, i) => new Vector3().setFromMatrixPosition(matrix(name, i));
  const sync = (items, ...args) => view.sync({ items }, ...args);
  sync(items);
  return { ...view, world, mesh, matrix, pos, sync };
}

test('all seasonal badges fit the existing plots and rest on the ground', () => {
  for (const season of Object.keys(seasonalNames)) for (let variant = 0; variant < 4; variant++) {
    const { position, normal } = batch(makeModel('winter', variant, season)).geometry.attributes;
    assert.ok(position.count && position.array.every(Number.isFinite));
    assert.ok(normal.array.every(Number.isFinite));
    let floor = Infinity, extent = 0;
    for (let i = 0; i < position.count; i++) {
      floor = Math.min(floor, position.getY(i));
      extent = Math.max(extent, Math.hypot(position.getX(i), position.getZ(i)));
    }
    assert.ok(Math.abs(floor) < 1e-6);
    assert.ok(extent <= radius('winter', variant));
  }
});

test('a saved plot changes with the clock during play and during a paused preview', () => {
  const items = [toy(1, 0), toy(2, 1, 4), toy(3, 2, 8, 3, 0.53), toy(4, 3, 12)];
  const saved = structuredClone(items);
  const { pos, mesh, matrix, step, sync } = scene(...items);
  const figures = ['pumpkins', 'snowman', 'flowers', 'grill'];
  const original = matrix('pumpkins'), hill = mesh('hill'), autumn = hill.geometry;
  const wheels = mesh('sled').geometry, looks = new Set(), cabins = new Set();
  for (const [i, figure] of figures.entries()) {
    const time = i * 45 + 10;
    sync(items, time);
    assert.deepEqual(matrix(figure), original);
    assert.equal(figures.filter(name => mesh(name)).length, 1);
    assert.equal(!!mesh('lights'), figure === 'snowman');
    assert.equal(mesh('sled').geometry === wheels, figure !== 'snowman');
    assert.equal(mesh('hill'), hill);
    looks.add(mesh('tree').geometry);
    cabins.add(mesh('cabin').geometry);
    const start = pos('sled');
    step(0.7, undefined, time + 0.7);
    assert.ok(!pos('sled').equals(start));
    const midway = pos('sled');
    step(0.001, undefined, time + 45);
    assert.ok(mesh(figures[(i + 1) % 4]));
    assert.ok(pos('sled').distanceTo(midway) < 0.01);
  }
  assert.equal(looks.size, 4);
  assert.equal(cabins.size, 4);
  assert.equal(hill.geometry, autumn);
  assert.deepEqual(items, saved);
});

test('winter begins even without streets and the sled follows both turns and the moving lift', () => {
  const routes = new Services();
  const items = [toy(1, 0), toy(2, 0, 7, 3, Math.PI / 2), toy(3, 2), toy(4, 3)];
  const { step, sync, pos, matrix, mesh } = scene(...items);
  routes.step(44.99, { cars: [] });
  sync(items, routes.elapsed);
  const start = pos('sled');
  const tick = dt => {
    routes.step(dt, { cars: [] });
    step(dt, routes.stops, routes.elapsed);
  };
  assert.ok(!isWinter(routes.elapsed) && !mesh('lights'));
  tick(0.02);
  assert.ok(isWinter(routes.elapsed));
  const small = matrix('snowman'), light = mesh('lights').material.color.r;
  let prev = start, bottom = false, uphill = false, returned = false, tilted = false;
  const strip = pos('slat');
  for (let i = 0; i < 570; i++) {
    tick(1 / 60);
    const p = pos('sled'), rotated = pos('sled', 1);
    assert.ok(p.distanceTo(prev) < 0.06);
    assert.ok(rotated.distanceTo(new Vector3(7 + p.z, p.y, 3 - p.x)) < 1e-5);
    assert.ok(Math.hypot(p.x, p.z) < 2 && p.y > 0);
    if (p.z > 1.6) bottom = true;
    if (p.x < -0.4 && p.y > 0.5 && p.y < 1.2 && pos('slat').distanceTo(strip) > 0.02) uphill = true;
    if (bottom && uphill && p.distanceTo(start) < 0.01) returned = true;
    if (Math.abs(matrix('sled').elements[9]) > 0.4) {
      tilted = true;
      assert.ok(Math.abs(matrix('rider').elements[9]) < 0.2);
    }
    prev = p;
  }
  assert.ok(bottom && uphill && returned && tilted);
  assert.notEqual(mesh('lights').material.color.r, light);
  assert.ok(matrix('snowman').elements[5] > small.elements[5]);
  assert.equal(mesh('credit').count, 0);
});

test('a real plough pickup earns exactly one faster lap after winter despite repeated sync', () => {
  const town = blank(), trafficRoad = [point(0, 0), point(14, 0)];
  addPath(town, trafficRoad);
  town.items.push(toy(town.serial++, 0, 4, 6), { type: 'depot', id: town.serial++, variant: 6, x: 1, z: 2.6 });
  const original = structuredClone(town);
  const traffic = new Traffic(town), routes = new Services();
  routes.nextBreakdown = Infinity; // Keep the timed plough run uninterrupted.
  const { step, pos, mesh, sync } = scene(...town.items);
  const start = pos('sled');
  routes.sync(town, traffic);
  assert.ok(traffic.cars.some(c => c.variant === 17));
  routes.step(52, traffic);
  const plough = traffic.cars.find(c => c.variant === 18).id;
  assert.ok(!traffic.cars.some(c => c.variant === 17));
  for (let i = 0; i < 300 && !mesh('credit').count; i++) {
    traffic.update(1 / 60);
    routes.step(1 / 60, traffic);
    step(1 / 60, routes.stops, routes.elapsed);
  }
  assert.equal(mesh('credit').count, 1);
  assert.ok(routes.streetEvents.some(j => j.variant === 7 && j.car === plough && !j.amount));
  for (let i = 0; i < 10; i++) {
    routes.sync(town, traffic);
    assert.deepEqual(traffic.cars.filter(c => c.variant === 18).map(c => c.id), [plough]);
    sync(structuredClone(town.items));
    step(0.01, routes.stops, routes.elapsed += 0.01);
  }
  assert.equal(mesh('credit').count, 1);
  const departures = [];
  let atGate = false;
  for (let i = 0; i < 700; i++) {
    step(0.05, routes.stops, 90 + 0.05 * i);
    const p = pos('sled');
    if (atGate && p.z > start.z + 0.001) {
      departures.push(0.05 * i);
      atGate = false;
    }
    if (p.distanceTo(start) < 0.001) atGate = true;
  }
  // One lap at 1.5x saves just over three seconds. Following laps
  // take the usual 9.54 s, even though the simulation is now in spring.
  assert.ok(departures.length >= 3);
  assert.ok(Math.abs((departures[1] - departures[0]) - 6.36) < 0.1);
  assert.ok(Math.abs((departures[2] - departures[1]) - 9.54) < 0.1);
  assert.equal(mesh('credit').count, 0);
  assert.deepEqual(town, original);
});

test('only snow counts, three lights fit per arch and pause, edits and a reset are safe', () => {
  const hill = toy(1, 0), another = toy(2, 0, 8);
  const { mesh, world, step, sync, pos } = scene(hill);
  const jobs = new Map([[1, { variant: 6, car: 11 }], [2, { variant: 7, car: null }]]);
  const start = pos('sled');
  step(1, jobs, 48);
  assert.equal(mesh('credit').count, 0);
  for (let i = 3; i < 8; i++) jobs.set(i, { variant: 7, car: 12 });
  for (const dt of [0, -1, NaN, Infinity]) step(dt, jobs, 50);
  assert.equal(mesh('credit').count, 0);
  step(0.1, jobs, 48.1);
  assert.equal(mesh('credit').count, 3);
  const current = pos('sled');
  sync([hill, another]);
  assert.ok(current.equals(pos('sled')) && !current.equals(start));
  assert.equal(mesh('credit').count, 6);
  sync([hill], 0);
  assert.equal(mesh('credit').count, 0);
  assert.ok(start.equals(pos('sled')));
  const baked = mesh('sled').geometry;
  sync([]);
  assert.equal(world.children.length, 0);
  sync([hill]);
  assert.equal(mesh('sled').geometry, baked);
});

test('a winter village trial keeps its own lap, clock and snow credits', () => {
  const town = {}, trial = {};
  const hill = toy(1, 0), { step, sync, pos, mesh } = scene(hill);
  const loaded = new Map([[1, { variant: 7, car: 11 }]]);
  const origin = pos('sled');
  step(1.3, loaded, 82, town);
  const midway = pos('sled');
  assert.ok(!midway.equals(origin) && mesh('credit').count === 1);
  sync([]);
  step(0.1, new Map(), 44, trial);
  sync([hill], 44, trial);
  assert.ok(origin.equals(pos('sled')) && mesh('credit').count === 0);
  step(0.1, new Map(), 44.1, trial);
  assert.ok(!origin.equals(pos('sled')));
  loaded.set(2, { variant: 7, car: 12 });
  step(0.2, loaded, 45.1, trial);
  assert.equal(mesh('credit').count, 2);
  sync([hill], 82, town);
  assert.ok(pos('sled').equals(midway));
  step(0.001, new Map(), 82.001, town);
  assert.equal(mesh('credit').count, 1);
  assert.ok(pos('sled').distanceTo(midway) < 0.01);
});
