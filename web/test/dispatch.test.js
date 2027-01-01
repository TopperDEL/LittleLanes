import test from 'node:test';
import assert from 'node:assert/strict';
import { addPath, blank, distance, point as p } from '../src/map.js';
import { addFerry } from '../src/ferry.js';
import { addWater, lakeFrom } from '../src/water.js';
import { Traffic } from '../src/traffic.js';

function junction(signal = false) {
  const town = blank();
  town.nodes = [p(-16, 0), p(0, 0), p(0, 11), p(0, -11), p(13, 0)]
    .map((point, id) => ({ ...point, id }));
  town.nodes[1].signal = signal;
  town.edges = [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 1, b: 3 }, { a: 1, b: 4 }];
  return town;
}

function drive(traffic, seconds) {
  const car = traffic.cars[0];
  for (let i = 0; i < seconds * 60; i++) {
    const before = { ...car };
    traffic.update(1 / 60);
    assert.ok(distance(before, car) < 0.07);
  }
}

const engine = { id: 11, variant: 11, x: -10, z: 0.42 };

test('a call reroutes a moving vehicle at the very next fork and keeps red lights intact', () => {
  const town = junction(true);
  const traffic = new Traffic(town, [{ ...engine, x: -13 }]);
  drive(traffic, 3);
  const car = traffic.cars[0], before = { ...car };
  assert.equal(traffic.target(11, p(0, -7)), true);
  assert.equal(traffic.target(11, p(0, 7)), true);
  assert.deepEqual(car, before);
  drive(traffic, 4);
  assert.ok(Math.abs(car.x + 1.82) < 1e-6);
  assert.equal(car.z, 0.42);
  drive(traffic, 4);
  assert.ok(Math.abs(car.x + 1.82) < 1e-6);
  drive(traffic, 5.5);
  assert.ok(car.z > 4 && car.x === -0.42);
});

test('cancelling before the junction restores the original random route', () => {
  const town = junction();
  const traffic = new Traffic(town, [engine]), reference = new Traffic(town, [engine]);
  drive(traffic, 3.5);
  assert.equal(traffic.target(11, p(0, 7)), true);
  drive(traffic, 0.25);
  assert.equal(traffic.target(11, null), true);
  drive(traffic, 4.25);
  drive(reference, 8);
  assert.deepEqual(traffic.cars, reference.cars);
  assert.ok(traffic.cars[0].z < -4);
});

test('a committed turn cannot be undone to visit an unreachable one-way street', () => {
  const town = junction();
  for (const edge of town.edges) edge.direction = 'forward';
  const traffic = new Traffic(town, [engine]);
  const stop = p(0, 6);
  assert.equal(traffic.travelDistance(11, p(-13, 0)), Infinity);
  assert.equal(traffic.travelDistance(11, p(-6, 0)), 4);
  assert.equal(traffic.travelDistance(11, stop), 16);
  assert.equal(traffic.target(11, stop), true);
  drive(traffic, 5);
  assert.equal(traffic.travelDistance(11, p(0, -5)), Infinity);
  assert.ok(traffic.travelDistance(11, stop) < 7);
  drive(traffic, 3);
  assert.ok(traffic.cars[0].z > 5);
});

test('dispatch avoids longer detours and illegal shortcuts beyond the first junction', () => {
  const town = junction();
  town.nodes.push({ id: 5, x: 13, z: 11 }, { id: 6, x: 13, z: 20 });
  // The straight branch is incoming-only. The positive Z branch reaches
  // the second junction directly, the negative Z branch requires a U-turn.
  town.edges[3].direction = 'reverse';
  town.edges.push({ a: 2, b: 5 }, { a: 4, b: 5 }, { a: 5, b: 6 });
  const traffic = new Traffic(town, [engine]);
  const stop = p(13, 16);
  assert.equal(traffic.travelDistance(11, stop), 39);
  assert.equal(traffic.target(11, stop), true);
  drive(traffic, 8);
  assert.ok(traffic.cars[0].z > 5);
  drive(traffic, 12);
  assert.ok(traffic.cars[0].z > 15 && traffic.cars[0].x === 12.58);
});

test('a stop behind the car needs a legal U-turn, a separate network is unreachable', () => {
  const town = blank();
  addPath(town, [p(-12, 0), p(5, 0)]);
  addPath(town, [p(-12, 5), p(5, 5)]);
  const traffic = new Traffic(town, [{ ...engine, x: 0 }]);
  assert.equal(traffic.travelDistance(11, p(1, 5)), Infinity);
  assert.equal(traffic.target(11, p(1, 5)), false);
  assert.equal(traffic.target(11, p(70, 70)), false);
  assert.equal(traffic.target(11, p(NaN, 0)), false);
  assert.equal(traffic.target(99, null), false);
  assert.ok(traffic.travelDistance(11, p(-3, 0)) >= 13);
  assert.equal(traffic.target(11, p(-3, 0)), true);
  drive(traffic, 8);
  assert.ok(traffic.cars[0].x < -3 && traffic.cars[0].z === -0.42);
});

test('a ferry connects only its boarding lane and the destination survives unloading', () => {
  const town = blank();
  assert.equal(addWater(town, 'lake', lakeFrom(p(0, 0), p(5, 0))), '');
  addPath(town, [p(-16, 0), p(-8, 0)], { lanes: 2 });
  addPath(town, [p(7, 0), p(16, 0)]);
  addPath(town, [p(16, 0), p(16, 10)]);
  addPath(town, [p(16, 0), p(16, -10)]);
  assert.equal(addFerry(town, p(-8, 0), p(7, 0)), '');
  const traffic = new Traffic(town, [engine, { ...engine, id: 12, z: 1.26 }]);
  const stop = p(16, 6);
  assert.equal(traffic.travelDistance(12, stop), Infinity);
  assert.equal(traffic.target(11, stop), true);
  drive(traffic, 5);
  assert.ok(traffic.cars[0].ferry != null);
  assert.equal(traffic.travelDistance(11, stop), Infinity);
  drive(traffic, 15);
  assert.ok(traffic.cars[0].z > 5);
});
