import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { blank, point, addPath, distance } from '../src/map.js';
import { startAccident } from '../src/accidents.js';
import { Services } from '../src/services.js';
import { Traffic, signalState, touching } from '../src/traffic.js';
import { accidentView } from '../src/accident-view.js';
import { indicators } from '../src/indicators.js';
import { batch } from '../src/land.js';
import { makeModel, parts } from '../src/models.js';

function setup(kind, enabled = true) {
  const town = blank();
  addPath(town, [point(-24, 0), point(24, 0)]);
  if (kind !== 'braking') addPath(town, [point(0, -24), point(0, 24)]);
  if (kind === 'red') {
    town.nodes.find(n => n.x === 0 && n.z === 0).signal = true;
    town.cars.push({ id: 2, variant: 0, x: -5, z: 0.42 }, { id: 20, variant: 4, x: -0.42, z: -3.8 });
  } else {
    town.cars.push({ id: 8, variant: 0, x: -2.45, z: 0.42 }, { id: 88, variant: 4, x: -5, z: 0.42 },
      { id: 92, variant: 0, x: -8.5, z: 0.42 });
  }
  const saved = structuredClone(town);
  const traffic = new Traffic(town, town.cars);
  const routes = new Services({ random: () => 0 });
  routes.setPackFilter(p => enabled && p === 'road-crew');
  routes.sync(town, traffic);
  routes.nextAccident = kind === 'red' ? 1.18 : 0;
  function run(seconds, until) {
    for (let i = 0; i < seconds * 60 && !until?.(); i++) {
      const prev = traffic.cars.map(c => point(c.x, c.z));
      traffic.update(1 / 60);
      routes.step(1 / 60, traffic);
      traffic.cars.forEach((car, j) => assert.ok(distance(car, prev[j]) < 0.045, 'continuous movement'));
    }
  }
  return { town, saved, traffic, routes, run };
}

for (const kind of ['braking', 'turn', 'red']) test(kind + ' collision needs actual contact, queues traffic, then clears', () => {
  const { town, saved, traffic, run } = setup(kind);
  const [a, b, follower] = traffic.drivers;
  const [first, second] = traffic.cars;
  const paths = traffic.drivers.map(d => d.path);
  run(2, () => traffic.accident);
  const scene = traffic.accident;
  assert.equal(scene.kind, kind);
  assert.ok(!scene.stopped && !touching(a, b));
  assert.ok(!traffic.startBreakdown());
  assert.ok(!startAccident(traffic));
  run(4, () => scene.stopped);
  assert.ok(scene.stopped && touching(a, b));
  assert.equal(a.speed + b.speed, 0);
  assert.ok(!a.runRed && !b.runRed);
  if (kind === 'turn') assert.ok(first.yaw > Math.PI / 2);
  if (kind === 'red') {
    assert.equal(signalState(scene.node, 0, 1, traffic.time), 'red');
    assert.ok(second.z > -1 && Math.abs(first.x - second.x) < 0.05);
  }
  const at = structuredClone([first, second]);
  run(6.6);
  assert.deepEqual([first, second], at);
  if (follower) {
    assert.ok(follower.speed < 0.03);
    assert.ok(second.x - follower.pose.x > b.rear + follower.front + 0.18);
  }
  run(0.9);
  assert.ok(a.speed > 0 && b.speed === 0);
  run(5);
  assert.ok(!traffic.accident);
  assert.ok(distance(first, at[0]) > 2 && distance(second, at[1]) > 2);
  traffic.drivers.forEach((d, i) => {
    assert.equal(d.path, paths[i]);
    assert.ok(!d.accident && !d.bumpTarget && d.brakingLimit == null && !d.clearPast);
  });
  assert.deepEqual(town, saved);
});

test('turning off road crew even at red-light contact frees both routes without a reset', () => {
  const { town, traffic, run, routes } = setup('red');
  run(5, () => traffic.accident?.stopped);
  assert.ok(traffic.accident?.stopped);
  routes.sync(town, traffic);
  routes.setPackFilter(() => false);
  routes.sync(town, traffic);
  assert.ok(!traffic.accident);
  run(7);
  assert.ok(traffic.cars[0].x > 3 && traffic.cars[1].z > 3);
  assert.ok(!traffic.drivers[0].clearPast);
});

test('accidents respect the pack, other incidents, service vehicles and editing either vehicle', () => {
  const disabled = setup('braking', false);
  disabled.run(6);
  assert.ok(!disabled.traffic.accident);
  const { traffic } = setup('braking');
  assert.ok(traffic.startBreakdown(() => 0));
  assert.ok(!startAccident(traffic));
  traffic.endBreakdown(traffic.broken.pose);
  traffic.remove(92);
  for (const variant of [2, 3, 11, 19, 30]) {
    traffic.cars[0].variant = variant;
    assert.ok(!startAccident(traffic));
  }
  for (const edit of ['remove', 'move', 'reset']) {
    const { traffic, routes, run } = setup('braking');
    run(0.1);
    const [a, b] = traffic.drivers;
    assert.equal(b.bumpTarget, a);
    if (edit === 'remove') traffic.remove(a.pose.id);
    if (edit === 'move') assert.ok(traffic.relocate({ id: b.pose.id, x: 8, z: 0.42 }));
    if (edit === 'reset') routes.clear();
    assert.ok(!traffic.accident && !b.bumpTarget && !a.accident && !b.accident && a.brakingLimit == null);
  }
});

test('only the two cars get dents and synchronized hazard lights, with shared models restored after the stop', () => {
  const { traffic, run } = setup('braking');
  const world = new Group(), view = accidentView(world, batch, parts), lamps = indicators(world);
  const [a, b, c] = traffic.cars;
  const clean = batch(makeModel('car', 0));
  const models = new Map([[a, clean.clone()], [b, batch(makeModel('car', 4))], [c, clean.clone()]]);
  run(4, () => traffic.accident?.stopped);
  const scene = traffic.accident;
  view(scene, models);
  lamps.show(traffic);
  assert.equal(world.getObjectByName('indicators').count, 8);
  assert.ok(world.getObjectByName('fender-bender').visible);
  assert.notEqual(models.get(a).geometry, clean.geometry);
  assert.equal(models.get(c).geometry, clean.geometry);
  assert.ok(models.get(a).geometry.attributes.position.array.some((v, i) => v !== clean.geometry.attributes.position.array[i]));
  run(0.5);
  lamps.show(traffic);
  assert.equal(world.getObjectByName('indicators').count, 0);
  run(7);
  view(scene, models);
  assert.equal(models.get(a).geometry, clean.geometry);
  assert.ok(!world.getObjectByName('fender-bender').visible);
});
