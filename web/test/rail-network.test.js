import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point as p, distance, addPath } from '../src/map.js';
import { addRail, addTrain, getTurnouts, railPath, trackSnap, trackEnds, validRails, removeRail } from '../src/rail.js';
import { RailTraffic } from '../src/rail-traffic.js';
import { resized } from '../src/scale.js';
import { playableTown } from '../src/city-store.js';

function track(town, ...stroke) {
  assert.equal(addRail(town, 4, stroke), '');
  assert.ok(validRails(town));
}

function stop(town, variant, x, z) {
  const station = { type: 'rail', variant, x, z, yaw: 0 };
  town.items.push(station);
  return station;
}

function simulate(sim, seconds, check) {
  for (let frame = 0; frame < 60 * seconds; frame++) {
    sim.step(1 / 60);
    check?.(sim.trains[0]);
  }
}

test('drawing in either direction attaches to the centreline with a curved lead and no buffer at the joint', () => {
  for (const reverse of [false, true]) {
    const town = blank();
    track(town, p(-10, 0), p(10, 0));
    const stroke = [p(0, .6), p(-.2, .4), p(.1, 1.1), p(0, 10)];
    assert.deepEqual(trackSnap(town, stroke[0]), p(0, 0));
    if (reverse) stroke.reverse();
    const preview = railPath(town, 4, stroke);
    track(town, ...stroke);
    assert.deepEqual(town.rails[1].points, preview);
    const [a, b] = reverse ? preview.slice().reverse() : preview;
    assert.deepEqual(a, p(0, 0));
    assert.ok(Math.abs(b.x) > 3 * Math.abs(b.z));
    assert.deepEqual(trackEnds(town), [p(-10, 0), p(10, 0), p(0, 10)]);
    assert.equal(getTurnouts(town).length, 1);
    track(town, p(0, 10), p(5, 15));
    assert.equal(getTurnouts(town).length, 1);
    assert.ok(removeRail(town, p(5, 15)));
    assert.deepEqual(getTurnouts(town), []);
    assert.deepEqual(trackEnds(town), [p(-10, 0), p(10, 0)]);
  }
});

test('shuttles serve opposite-facing turnouts from the right direction after a save and scale change', () => {
  const town = { ...blank(), size: 35 };
  track(town, p(-14, 0), p(14, 0));
  track(town, p(-5, .2), p(3, 12));
  track(town, p(1, -10), p(6, -.35));
  assert.equal(addTrain(town, p(-7, 0), 1), '');
  stop(town, 5, 3.6, 9.5);
  stop(town, 5, 3.8, -8);
  stop(town, 2, -10, -2);
  const loaded = resized(JSON.parse(JSON.stringify(town)), -1);
  assert.ok(playableTown(loaded));
  assert.equal(getTurnouts(loaded).length, 2);
  const sim = new RailTraffic(loaded), [train] = sim.trains, visits = new Set();
  const prev = structuredClone(train.cars);
  let direction = train.direction, last, drop;
  simulate(sim, 165, t => {
    const turning = direction !== t.direction;
    if (turning) {
      assert.equal(t.speed, 0);
      prev.reverse();
      direction = t.direction;
    }
    for (const [i, car] of t.cars.entries()) {
      assert.ok(distance(prev[i], car) < .053);
      assert.ok(Math.cos(prev[i].yaw - car.yaw) * (turning ? -1 : 1) > Math.cos(.1));
      Object.assign(prev[i], car);
    }
    if (t.visit) {
      const { station, loading } = t.visit;
      assert.equal(station.variant, 5);
      assert.equal(t.speed, 0);
      assert.equal(t.loaded, !loading);
      if (loading) last = station;
      else {
        assert.notEqual(last, station);
        drop = true;
      }
      visits.add(station);
    }
  });
  assert.equal(visits.size, 2);
  assert.ok(drop && train.deliveries >= 1);
});

test('a lone goods platform loads once and never counts a return as a delivery', () => {
  const t = blank();
  track(t, p(-10, 0), p(10, 0));
  assert.equal(addTrain(t, p(-7, 0), 1), '');
  stop(t, 5, -4, 2);
  const sim = new RailTraffic(t);
  simulate(sim, 65);
  const [freight] = sim.trains;
  assert.equal(freight.loaded, true);
  assert.equal(freight.deliveries, 0);
  stop(t, 5, 10, 1);
  sim.sync(t);
  assert.equal(sim.trains[0], freight);
  simulate(sim, 30);
  assert.ok(freight.deliveries > 0);
});

test('a station visit survives unrelated edits, cancels if erased, and can begin at a buffer', () => {
  const town = blank();
  track(town, p(0, 0), p(19, 0));
  assert.equal(addTrain(town, p(0, 0), 0), '');
  stop(town, 2, 0, 1);
  const sim = new RailTraffic(town);
  simulate(sim, 1);
  const [train] = sim.trains;
  assert.ok(Math.abs(train.visit.progress - 1 / 3) < 1e-6);
  sim.sync(structuredClone(town));
  assert.notEqual(train.visit.station, town.items[0]);
  town.items.length = 0;
  sim.sync(town);
  assert.equal(train.visit, null);
  assert.equal(train.passengers, 0);
  const station = stop(town, 2, 12, 1.95);
  sim.sync(town);
  let boarded = false, returned = false;
  simulate(sim, 25, t => {
    if (t.visit?.station === station && t.visit.progress >= 0.5) {
      if (t.passengers === 3) returned = true;
      else boarded = true;
    }
  });
  assert.ok(boarded && returned);
});

test('trains visit all four arms of a crossing and operate barriers on the other line', () => {
  const town = blank();
  addPath(town, [p(-8, 8), p(8, 8)]);
  track(town, p(-14, 0), p(14, 0));
  track(town, p(0, -16), p(0, 16));
  assert.equal(getTurnouts(town).length, 1);
  assert.equal(addTrain(town, p(-10, 0), 0), '');
  const sim = new RailTraffic(town), reached = new Set();
  const [gate] = sim.crossings;
  let over = false;
  simulate(sim, 130, t => {
    for (const c of t.cars) {
      if (Math.abs(c.x) > 12) reached.add('x' + Math.sign(c.x));
      if (Math.abs(c.z) > 14) reached.add('z' + Math.sign(c.z));
      if (Math.abs(c.z - 8) < gate.half + .5) {
        over = true;
        assert.equal(sim.gate(gate.id), 1);
      }
    }
  });
  assert.ok(over);
  assert.equal(reached.size, 4);
});

test('a connection between two running lines joins both middles and reaches all termini', () => {
  const town = blank();
  track(town, p(-15, 0), p(15, 0));
  track(town, p(-15, 12), p(15, 12));
  track(town, p(-5, .4), p(5, 11.7));
  assert.equal(getTurnouts(town).length, 2);
  assert.equal(trackEnds(town).length, 4);
  assert.equal(addTrain(town, p(-9, 0), 0), '');
  const sim = new RailTraffic(town), touched = new Set();
  simulate(sim, 190, train => {
    for (const [i, tip] of trackEnds(town).entries()) {
      if (train.cars.some(c => distance(c, tip) < 1)) touched.add(i);
    }
  });
  assert.equal(touched.size, 4);
});

test('a through line crossing a circuit keeps both arcs and both outer ends in service', () => {
  const town = blank();
  track(town, p(-12, 0), p(12, 0), p(12, 12), p(-12, 12), p(-12, 0));
  track(town, p(0, -8), p(0, 20));
  assert.equal(getTurnouts(town).length, 2);
  assert.equal(addTrain(town, p(0, -5), 1), '');
  const sim = new RailTraffic(town);
  const visited = new Set();
  simulate(sim, 160, train => {
    const { x, z } = train.cars[1];
    if (z < -4) visited.add('north');
    if (z > 16) visited.add('south');
    if (x > 10) visited.add('east');
    if (x < -10) visited.add('west');
  });
  assert.equal(visited.size, 4);
});
