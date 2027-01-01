import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point as p, distance, addPath } from '../src/map.js';
import { addRail, addTrain, canDrawTrack, hitRail, planTrain, railConflict, railPath, railTrains,
  removeRail, removeTrain, switchSnap, trackEnds, trackSnap, validRails } from '../src/rail.js';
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
  const direction = passenger.direction;
  let met = false, passed = false;
  for (let frame = 0; frame < 60 * 18; frame++) {
    traffic.update(1 / 60);
    if (distance(passenger.cars[1], freight.cars[1]) < .1) met = true;
    if (met && direction * (passenger.cars[1].x - freight.cars[1].x) > 5) passed = true;
  }
  assert.ok(met && passed);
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
  assert.ok(pauses[0] > 60);
  assert.equal(pauses[1], 0);
  assert.ok(laps.every(n => n >= 2));
});

test('a switch can be extended and takes independent trains to the selected spur', () => {
  const town = blank();
  draw(town, p(0, 0), p(0, 22));
  assert.equal(addRail(town, 3, [p(0, 9), p(8, 20)]), '');
  draw(town, p(8, 20), p(8, 27));
  for (const type of [1, 0]) assert.equal(addTrain(town, p(8, 22), type), '');
  const traffic = new Traffic(town);
  assert.ok(traffic.rail.trains[1].cars[0].x > 6);
  let main = false, spur = false;
  for (let frame = 0; frame < 60 * 36; frame++) {
    traffic.update(1 / 60);
    if (traffic.rail.trains[0].cars[0].x > 6) spur = true;
    if (traffic.rail.trains[0].cars[0].z > 20 && traffic.rail.trains[0].cars[0].x < 1) main = true;
  }
  assert.ok(main && spur);
  assert.ok(removeRail(town, p(8, 24)));
  assert.equal(town.rails[0].onSpur, undefined);
  assert.ok(validRails(town));
});

test('a short crossing remains gated with two independent trains', () => {
  const town = blank();
  addPath(town, [p(0, -10), p(0, 10)]);
  draw(town, p(-6, 0), p(6, 0));
  assert.equal(addTrain(town, p(0, 0), 0), '');
  const traffic = new Traffic(town);
  const [gate] = traffic.rail.crossings;
  assert.equal(traffic.rail.gate(gate.id), 1);
  assert.equal(addTrain(town, p(0, 0), 1), '');
  traffic.syncRails(town);
  assert.equal(traffic.rail.trains.length, 2);
  assert.deepEqual(traffic.rail.crossings, [gate]);
  assert.equal(traffic.rail.gate(gate.id), 1);
  assert.ok(removeTrain(town, traffic.rail.trains[1].cars[0], traffic.rail));
  traffic.syncRails(town);
  assert.deepEqual(traffic.rail.crossings, [gate]);
  assert.ok(removeTrain(town, traffic.rail.trains[0].cars[0], traffic.rail));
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

test('markers, previews and drawing share the same end magnets on taps and shaky freehand strokes', () => {
  const town = blank();
  draw(town, p(-10, 0), p(10, 0));
  const [first, last] = trackEnds(town);
  assert.deepEqual([first, last], [p(-10, 0), p(10, 0)]);
  assert.equal(trackSnap(town, p(-10, 1.35)), first);
  const miss = p(-10, 1.36);
  assert.equal(trackSnap(town, miss), miss);
  const stroke = [p(9.8, 1.3), p(9.4, .7), p(10.2, .3), p(11.25, .4), p(12, 0), p(20, 0)];
  assert.equal(trackSnap(town, stroke[0]), last);
  const saved = structuredClone(town);
  assert.ok(canDrawTrack(town, stroke));
  const preview = railPath(town, 4, stroke);
  assert.deepEqual(preview, [last, p(20, 0)]);
  assert.deepEqual(town, saved);
  draw(town, ...stroke);
  assert.deepEqual(town.rails[0].points.slice(1), preview);
  const short = p(-10.7, 0);
  assert.equal(trackSnap(town, short, first), short);
  draw(town, first, short);
  assert.deepEqual(trackEnds(town), [short, p(20, 0)]);
  assert.equal(town.rails.length, 1);
  assert.ok(!canDrawTrack(town, [short, p(-10.8, 0)]));
});

test('a different end can catch the final drag samples and a closed circuit also accepts a branch', () => {
  const town = blank();
  draw(town, p(-10, 0), p(-5, 0));
  draw(town, p(5, 0), p(10, 0));
  const samples = [p(-5, -1.2), p(-4.3, -.9), p(-2, 0), p(3, 0), p(5.3, .8), p(5, 1.2)];
  assert.ok(canDrawTrack(town, samples));
  assert.deepEqual(railPath(town, 4, samples), [p(-5, 0), p(5, 0)]);
  draw(town, ...samples);
  assert.deepEqual(trackEnds(town), [p(-10, 0), p(10, 0)]);
  const close = [p(10, .2), p(10, 10), p(-10, 10), p(-10, 1.3)];
  assert.ok(canDrawTrack(town, close));
  draw(town, ...close);
  assert.deepEqual(trackEnds(town), []);
  const seam = p(10, 0);
  assert.ok(distance(trackSnap(town, seam), seam) < 0.94);
  assert.ok(canDrawTrack(town, [p(0, 0), p(3, -7)]));
  assert.equal(switchSnap(town, p(0, 0)), null);
});

test('a switch has three usable ends and its guide projects only onto the eligible part of the track', () => {
  for (const reverse of [true, false]) {
    const town = blank();
    draw(town, p(-10, 0), p(10, 0));
    assert.equal(switchSnap(town, p(-5.1, 0)), null);
    assert.equal(switchSnap(town, p(0, 2)), null);
    assert.deepEqual(switchSnap(town, p(0, .7)), p(0, 0));
    const stroke = [p(0, .7), p(7, 7)];
    const preview = railPath(town, 3, stroke);
    assert.equal(addRail(town, 3, stroke), '');
    assert.deepEqual(town.rails[0].branch, preview);
    assert.equal(switchSnap(town, p(-4, 0)), null);
    assert.deepEqual(trackEnds(town), [p(-10, 0), p(10, 0), p(7, 7)]);
    assert.ok(canDrawTrack(town, [p(7, 7), p(10, 0)]));
    assert.equal(addTrain(town, p(-8, 0), 1), '');
    draw(town, p(12, 12), p(20, 20));
    assert.equal(addTrain(town, p(14, 14), 0), '');
    const join = [p(7.7, 6), p(12.3, 12.9)];
    if (reverse) join.reverse();
    assert.ok(canDrawTrack(town, join));
    draw(town, ...join);
    assert.equal(town.rails.length, 1);
    assert.deepEqual(trackEnds(town), [p(-10, 0), p(10, 0), p(20, 20)]);
    assert.deepEqual(town.rails[0].trains, [1, 0]);
    const traffic = new Traffic(town);
    for (let frame = 0; frame < 60 * 45; frame++) traffic.update(1 / 60);
    assert.ok(traffic.rail.trains.every(t => t.cars.every(c => Number.isFinite(c.x + c.z))));
  }
});

test('drawing a switch towards the first buffer mirrors the line and keeps the selected train position', () => {
  const town = blank();
  draw(town, p(-13, 0), p(13, 0));
  assert.equal(addTrain(town, p(6, 0), 0), '');
  const [line] = town.rails;
  const stroke = [p(0, .78), p(.23, .62), p(-.4, .58), p(-8, 6)];
  const preview = railPath(town, 3, stroke);
  assert.equal(addRail(town, 3, stroke), '');
  const [switched] = town.rails;
  assert.deepEqual(switched.branch, preview);
  assert.deepEqual(switched.points[0], line.points.at(-1));
  assert.equal(switched.start, 1 - line.start);
  assert.ok(validRails(town));
  const traffic = new Traffic(town);
  const [train] = traffic.rail.trains;
  assert.ok(distance(train.cars[1], p(6, 0)) < 1e-6);
  let onSpur = false;
  for (let frame = 0; frame < 60 * 38; frame++) {
    traffic.update(1 / 60);
    if (train.cars[0].z > 4) onSpur = true;
  }
  assert.ok(onSpur);
});
