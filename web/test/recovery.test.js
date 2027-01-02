import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point, addPath, distance } from '../src/map.js';
import { Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

function setup(kind, disconnected = false) {
  const town = blank(), red = kind === 'red';
  addPath(town, [point(-18, 0), point(18, 0)]);
  if (disconnected) addPath(town, [point(-18, -10), point(18, -10)]);
  if (kind !== 'braking') addPath(town, [point(0, -18), point(0, 18)]);
  if (red) town.nodes.find(n => n.x === 0 && n.z === 0).signal = true;
  town.cars = red
    ? [{ id: 2, variant: 0, x: -5, z: 0.42 }, { id: 20, variant: 4, x: -0.42, z: -3.8 }]
    : [{ id: 8, variant: 0, x: -2.45, z: 0.42 }, { id: 88, variant: 4, x: -5, z: 0.42 }];
  town.items.push({ type: 'depot', id: 101, variant: 6, x: -10, z: disconnected ? -7.5 : 2.5, yaw: Math.PI });
  const saved = structuredClone(town);
  const traffic = new Traffic(town, town.cars);
  const routes = new Services({ random: () => 0 });
  routes.setPackFilter(p => p === 'road-crew');
  const sync = () => routes.sync(town, traffic);
  sync();
  routes.nextAccident = red ? 1.18 : 0;
  routes.nextBreakdown = Infinity;
  const [a, b, tow] = traffic.cars;
  const frame = () => { traffic.update(1 / 60); routes.step(1 / 60, traffic); };
  return { town, traffic, routes, saved, a, b, tow, frame, sync };
}

for (const kind of ['braking', 'turn', 'red']) test(kind + ' collision brings both original cars to the lift, one by one', () => {
  const { town, traffic, routes, saved, a, b, tow, frame, sync } = setup(kind);
  const loads = new Set(), lifts = new Set(), assists = new Set();
  for (let i = 0; i < 180 * 60; i++) {
    frame();
    if (traffic.accident) {
      assert.equal(traffic.accident.kind, kind);
      routes.nextAccident = Infinity;
    }
    if (tow.assistance) assists.add(tow.assistance);
    for (const car of [a, b]) {
      if (car.parking === 'tow:' + tow.id && car.scale === 0.8) {
        if (!loads.size) sync(); // An unrelated edit keeps the recovery in progress.
        loads.add(car);
        assert.ok(tow.loaded && distance(tow, car) < 0.5 && car.height > 0.3);
      }
      if (car.lift?.height > 0.6) lifts.add(car);
    }
    if (lifts.size === 2 && !a.parking && !b.parking && routes.workshops.available(tow)) break;
  }
  assert.equal(assists.size, 2);
  assert.deepEqual([...loads], [b, a]);
  assert.deepEqual([...lifts], [b, a]);
  assert.ok(!tow.onDuty && tow.parking && !tow.loaded);
  assert.ok(!a.parking && !b.parking && !traffic.accident && !a.scale && !b.scale);
  assert.deepEqual(town, saved);
});

test('an unreachable workshop leaves the short self-clearing scene intact', () => {
  const { traffic, routes, tow, frame } = setup('braking', true);
  for (let i = 0; i < 13 * 60; i++) {
    frame();
    assert.ok(routes.workshops.available(tow));
  }
  assert.ok(!traffic.accident);
});

test('removing the workshop with a loaded truck frees both cars and releases the road', () => {
  const { town, traffic, routes, a, b, tow, frame, sync } = setup('braking');
  for (let i = 0; i < 40 * 60 && !tow.loaded; i++) frame();
  assert.ok(tow.loaded);
  town.items.length = 0;
  sync();
  assert.ok(!traffic.cars.includes(tow) && !traffic.accident && !routes.recovery.scene);
  assert.ok(!a.parking && !b.parking && !a.scale && !b.scale);
  const x = a.x;
  for (let i = 0; i < 60; i++) frame();
  assert.ok(a.x > x);
});
