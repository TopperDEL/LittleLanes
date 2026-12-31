import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point as p, distance, addPath } from '../src/map.js';
import { addRail, addTrain, hitRail, planTrain, railConflict, railPath, railTrains,
  removeRail, removeTrain, validRails } from '../src/rail.js';
import { Traffic } from '../src/traffic.js';
import { resized } from '../src/scale.js';

const rectangle = [p(-10, -8), p(10, -8), p(10, 8), p(-10, 8), p(-10, -8)];
const circle = Array.from({ length: 151 }, (_, i) =>
  p(Math.cos(i * Math.PI / 75) * 8, Math.sin(i * Math.PI / 75) * 8));

function draw(town, ...points) {
  assert.equal(addRail(town, 4, points), '');
  assert.ok(validRails(town));
  assert.equal(railConflict(town), false);
}

test('a short empty line can grow around several corners from either end before receiving a train', () => {
  const town = blank();
  draw(town, p(0, 0), p(3, 0));
  assert.deepEqual(railTrains(town.rails[0]), []);
  assert.equal(new Traffic(town).rail.trains.length, 0);
  assert.ok(addTrain(town, p(1, 0), 0));
  const copy = structuredClone(town);
  const preview = railPath(town, 4, [p(3.2, 0.1), p(3, 8), p(11, 8), p(11, 1)]);
  assert.deepEqual(town, copy);
  assert.ok(preview.length > 10);
  draw(town, p(3.2, 0.1), p(3, 8), p(11, 8), p(11, 1));
  draw(town, p(-9, 0), p(-0.2, 0));
  assert.equal(town.rails.length, 1);
  assert.equal(town.serial, 2);
  assert.deepEqual(town.rails[0].points[0], p(-9, 0));
  assert.deepEqual(town.rails[0].points.at(-1), p(11, 1));
  const plan = planTrain(town, p(-4, .45), 0);
  assert.equal(plan.yaw, Math.PI / 2);
  assert.equal(plan.z, 0);
  assert.ok(addTrain(town, p(-4, 4), 0));
  assert.equal(addTrain(town, p(-4, .45), 0), '');
  const [train] = new Traffic(town).rail.trains;
  assert.ok(distance(train.cars[1], plan) < 1e-6);
  assert.ok(addTrain(town, p(-4, 0), 0));
});

test('connect existing buffers and preserve both train selections and the surviving line ID', () => {
  const town = blank();
  assert.equal(addRail(town, 0, [p(-16, 0), p(-6, 0)]), '');
  assert.equal(addRail(town, 1, [p(16, 0), p(6, 0)]), '');
  draw(town, p(-6, 0), p(6, 0));
  assert.equal(town.rails.length, 1);
  assert.equal(town.rails[0].id, 1);
  assert.deepEqual(railTrains(town.rails[0]), [0, 1]);
  assert.ok(validRails(JSON.parse(JSON.stringify(town))));
  assert.ok(validRails(resized(town, -1)));
  const traffic = new Traffic(town);
  const [passenger, freight] = traffic.rail.trains;
  assert.ok(Math.cos(passenger.cars[0].yaw - freight.cars[0].yaw) < -0.999);
  for (let frame = 0; frame < 60 * 18; frame++) {
    traffic.update(1 / 60);
    assert.ok(distance(passenger.cars.at(-1), freight.cars.at(-1)) > 1.3);
  }
  assert.ok(removeTrain(town, freight.cars.at(-1), traffic.rail));
  assert.deepEqual(railTrains(town.rails[0]), [0]);
  traffic.syncRails(town);
  assert.ok(removeTrain(town, traffic.rail.trains[0].cars[1], traffic.rail));
  assert.equal(hitRail(town, p(0, 0)), 0);
  assert.equal(new Traffic(town).rail.trains.length, 0);
  assert.ok(removeRail(town, p(0, 0)));
  assert.equal(town.rails.length, 0);
});

test('closing a freehand circle or the last edge of a polygon leaves a continuous circuit', () => {
  for (const shape of [rectangle, circle]) {
    const town = blank();
    if (shape === rectangle) {
      for (let i = 1; i < shape.length; i++) draw(town, shape[i - 1], shape[i]);
    } else draw(town, ...shape.slice(0, -1));
    const [line] = town.rails;
    assert.equal(town.rails.length, 1);
    assert.deepEqual(line.points[0], line.points.at(-1));
    assert.ok(line.points.length > 20);
    const copy = structuredClone(town);
    assert.ok(addRail(town, 3, [p(0, -8), p(6, -13)]));
    assert.deepEqual(town, copy);
  }
});

test('two trains keep their order through the loop seam, a station, and gated road crossings', () => {
  const town = blank();
  addPath(town, [p(0, -18), p(0, 18)]);
  draw(town, ...rectangle);
  town.items.push({ type: 'rail', variant: 2, x: -12, z: 0 });
  for (const type of [0, 1]) assert.equal(addTrain(town, p(5, -8), type), '');
  const traffic = new Traffic(town, [{ id: town.serial++, variant: 0, x: .42, z: 13 }]);
  const { trains, crossings } = traffic.rail;
  assert.equal(crossings.length, 2);
  assert.equal(trains.length, 2);
  const previous = trains.map(t => structuredClone(t.cars));
  const laps = [0, 0], pauses = [0, 0];
  let roadPassed = false, gatesLowered = false;
  for (let frame = 0; frame < 100 * 60; frame++) {
    traffic.update(1 / 60);
    for (const [j, train] of trains.entries()) {
      if (train.cars[0].x > 0 && previous[j][0].x <= 0 && train.cars[0].z < -7) laps[j]++;
      if (train.wait && distance(train.cars[1], p(-10, 0)) < .1) pauses[j]++;
      for (const [i, car] of train.cars.entries()) {
        const last = previous[j][i];
        assert.ok(distance(car, last) < .053);
        assert.ok(Math.abs(car.yaw - last.yaw) < .08);
        for (const other of trains[1 - j].cars) assert.ok(distance(car, other) > 1.34);
        for (const gate of crossings) {
          if (Math.abs(car.x) < gate.half + .61 && Math.abs(car.z - gate.z) < .5) {
            assert.equal(traffic.rail.gate(gate.id), 1);
            gatesLowered = true;
            assert.ok(Math.abs(traffic.cars[0].z - gate.z) >= 2.22 - 1e-6);
          }
        }
        Object.assign(last, car);
      }
    }
    if (traffic.cars[0].z < -9) roadPassed = true;
  }
  assert.ok(roadPassed && gatesLowered);
  assert.ok(pauses.every(count => count > 60));
  assert.ok(laps.every(n => n >= 2));
});

test('a switch can be extended and takes both coupled trains to the selected spur', () => {
  const town = blank();
  draw(town, p(0, 0), p(0, 22));
  assert.equal(addRail(town, 3, [p(0, 9), p(8, 20)]), '');
  draw(town, p(8, 20), p(8, 27));
  for (const type of [1, 0]) assert.equal(addTrain(town, p(8, 22), type), '');
  const traffic = new Traffic(town);
  assert.ok(traffic.rail.trains.every(t => t.cars[0].x > 6));
  let main = false;
  for (let frame = 0; frame < 60 * 36; frame++) {
    traffic.update(1 / 60);
    if (traffic.rail.trains[0].cars[0].z > 20 && traffic.rail.trains[0].cars[0].x < 1) main = true;
  }
  assert.ok(main);
  assert.ok(removeRail(town, p(8, 24)));
  assert.equal(town.rails[0].onSpur, undefined);
  assert.ok(validRails(town));
});

test('the last train can leave an empty crossing and a short crossing cannot be permanently blocked', () => {
  const town = blank();
  addPath(town, [p(0, -10), p(0, 10)]);
  draw(town, p(-6, 0), p(6, 0));
  assert.equal(addTrain(town, p(0, 0), 0), '');
  assert.ok(addTrain(town, p(0, 0), 1));
  const traffic = new Traffic(town);
  const [gate] = traffic.rail.crossings;
  assert.equal(traffic.rail.gate(gate.id), 1);
  assert.ok(removeTrain(town, p(0, 0), traffic.rail));
  traffic.syncRails(town);
  assert.equal(traffic.rail.gate(gate.id), 0);
  assert.equal(traffic.rail.closed.size, 0);
});

test('invalid train lists, duplicate types, bad fractions and self-crossing strokes fail without mutation', () => {
  const town = blank();
  assert.ok(addRail(town, 4, [p(-6, -6), p(6, 6), p(-6, 6), p(6, -6)]));
  assert.deepEqual(town, blank());
  draw(town, p(-10, 0), p(10, 0));
  for (const extra of [{ trains: [2] }, { trains: [0, 0] }, { trains: null }, { start: 4 },
    { onSpur: true }, { start: NaN }]) {
    assert.equal(validRails({ ...town, rails: [{ ...town.rails[0], ...extra }] }), false);
  }
});
