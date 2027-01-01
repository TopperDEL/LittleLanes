import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Matrix4 } from 'three';
import { OBB } from 'three/addons/math/OBB.js';
import { makeModel } from '../src/models.js';
import { blocked, distance, nearest, onRoad, radius, streetOverlaps } from '../src/map.js';
import { showcase } from '../src/showcase.js';
import { Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

test('the showcase is a fresh town with a single loop, clear plots and distinct save IDs', () => {
  const town = showcase();
  const other = showcase();
  assert.deepEqual(town, other);
  assert.notEqual(town.items[0], other.items[0]);
  assert.equal(town.size, 35);
  const { nodes, edges, items, cars } = town;
  assert.ok(items.some(o => o.type === 'park' && o.variant === 4));
  assert.ok(items.some(o => o.type === 'construction' && o.variant === 0 && o.yaw === 0));
  assert.equal(edges.length, nodes.length);
  assert.equal(new Set(edges.map(e => e.a)).size, nodes.length);
  edges.forEach(({ b }, i) => assert.equal(b, edges[(i + 1) % edges.length].a));
  const ids = [...nodes, ...cars, ...items.filter(o => o.type === 'airfield' || o.type === 'stop')]
    .map(o => o.id);
  assert.ok(ids.every(id => Number.isInteger(id) && id < town.serial));
  assert.equal(new Set(ids).size, ids.length);
  for (const [i, item] of items.entries()) {
    const name = item.type + '/' + item.variant;
    assert.ok(!blocked(item, items.slice(0, i)), name);
    assert.ok(!streetOverlaps(town, item), name);
  }
  for (const car of cars) assert.ok(onRoad(nearest(town, car)));
});

test('the market and woodland displays fit on the board, with one string of lights over the road', () => {
  const town = showcase();
  const display = type => town.items.filter(o => o.type === type);
  const variants = type => display(type).map(o => o.variant).sort();
  assert.deepEqual(variants('nightMarket'), [0, 1, 2, 3, 4]);
  assert.deepEqual(variants('woodland'), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(variants('lightPost'), [0, 0]);
  const posts = display('lightPost');
  for (const item of [...display('nightMarket'), ...display('woodland'), ...posts]) {
    assert.ok(Math.abs(item.x) + radius(item.type) <= 17.5);
    assert.ok(Math.abs(item.z) + radius(item.type) <= 14);
  }
  const [a, b] = posts;
  assert.ok(posts.every(post => !('id' in post)));
  assert.equal(a.pair, b.pair);
  assert.ok(Number.isInteger(a.pair) && a.pair > 0 && a.pair < town.serial);
  assert.ok(![...town.nodes, ...town.cars, ...town.items].some(o => o.id === a.pair));
  assert.ok(distance(a, b) >= 2 && distance(a, b) <= 12);
  assert.ok(onRoad(nearest(town, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })));
});

test('all eight showcase services respond to spontaneous events and return without collisions', () => {
  const town = showcase();
  const traffic = new Traffic(town, town.cars);
  assert.equal(traffic.cars.length, town.cars.length);
  const jobs = new Services(() => {}, undefined, { random: () => 0 });
  assert.ok(!town.items.some(o => o.type === 'stop'));
  jobs.sync(town, traffic.cars);
  const pickedUp = new Set(), returned = new Set();
  const cars = traffic.cars;
  const previous = structuredClone(cars);
  const bounds = cars.map(car => new Box3().setFromObject(makeModel('car', car.variant), true));
  const bodies = cars.map(() => new OBB());
  const rotation = new Matrix4();
  for (let frame = 0; frame < 135 * 60; frame++) {
    traffic.update(1 / 60);
    for (const job of jobs.stops.values()) {
      if (job.car != null || job.served) pickedUp.add(job.variant);
    }
    for (const [id, trip] of jobs.returns) {
      const car = cars.find(c => c.id === id);
      if (trip.departed && trip.depot.near(car)) returned.add(trip.depot.variant);
    }
    jobs.step(1 / 60, traffic);
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      assert.ok(distance(car, previous[i]) <= traffic.drivers[i].cruise * 1.045 / 60 + 1e-8);
      Object.assign(previous[i], car);
      // Measure the actual model, including off-centre utility vehicles.
      // Touching bumpers are allowed, overlapping corners are not.
      const body = bodies[i].fromBox3(bounds[i]);
      body.halfSize.addScalar(-1e-7);
      body.rotation.setFromMatrix4(rotation.makeRotationY(car.yaw));
      body.center.applyMatrix3(body.rotation);
      body.center.x += car.x;
      body.center.z += car.z;
      for (let j = 0; j < i; j++) {
        assert.ok(!body.intersectsOBB(bodies[j]), `cars ${i} and ${j}, frame ${frame}`);
      }
    }
  }
  const expected = new Set([0, 1, 2, 3, 4, 5, 6, 9]);
  assert.deepEqual(new Set(jobs.depots.map(d => d.variant)), expected);
  assert.deepEqual(pickedUp, expected);
  assert.deepEqual(returned, expected);
  assert.ok(jobs.completed >= expected.size);
});

test('the mountain rescue demonstration includes a full cable line, peak and landing pad', () => {
  const town = showcase();
  const alpine = town.items.filter(o => o.type === 'alpine');
  assert.deepEqual(alpine.map(o => o.variant), [0, 1, 2, 3, 3]);
  const ids = [...town.nodes, ...town.cars, ...town.items].map(o => o.id).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(alpine[3].pair, alpine[4].pair);
  for (const item of alpine) {
    assert.ok(Math.abs(item.x) + radius(item) < 17.5 && Math.abs(item.z) + radius(item) < 14);
  }
});

test('the showcase runs a passenger train beside the airfield', () => {
  const town = showcase();
  assert.equal(town.rails.length, 1);
  const traffic = new Traffic(town);
  const [train] = traffic.rail.trains;
  assert.equal(train.variant, 0);
  assert.equal(train.cars.length, 3);
  const before = train.cars[0].z;
  for (let frame = 0; frame < 120; frame++) traffic.update(1 / 60);
  assert.ok(train.cars[0].z > before);
});
