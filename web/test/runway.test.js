import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_RUNWAY, MAX_RUNWAY, JET_RUNWAY, runwayFrom, runwayLength, runwayEnds,
} from '../src/runway.js';
import {
  addPath, blank, blocked, changeSection, distance, hitToy, inApproach,
  point as p, runwayConflict, streetOverlaps,
} from '../src/map.js';
import { metres, resized, sampleOffset } from '../src/scale.js';

const tree = (x, z) => ({ type: 'tree', x, z });

test('drawn endpoints set the heading and raw length, even outside the allowed range', () => {
  assert.deepEqual([MIN_RUNWAY, JET_RUNWAY, MAX_RUNWAY], [5, 10, 18]);
  for (const length of [0, 3, 5, 9.99, 10, 18, 30]) {
    const strip = runwayFrom(p(3, -2), p(3, -2 + length));
    assert.equal(strip.variant, length >= 10 ? 1 : 0);
    assert.equal(strip.length, length);
    assert.equal(strip.yaw, 0);
  }
  const a = p(-2, 5), b = p(4, -3);
  for (const [start, end] of [[a, b], [b, a]]) {
    const strip = runwayFrom(start, end);
    assert.deepEqual([strip.type, strip.x, strip.z, strip.length], ['airfield', 1, 1, 10]);
    const [first, last] = runwayEnds(strip);
    assert.ok(distance(first, start) < 1e-10 && distance(last, end) < 1e-10);
  }
});

test('eraser hits the entire visible strip, excluding approaches and neighbouring plots', () => {
  const legacy = { type: 'airfield', variant: 1, x: 0, z: 0 };
  assert.equal(runwayLength(legacy), 8);
  assert.ok(hitToy(legacy, p(1.2, 4)));
  assert.ok(!hitToy(legacy, p(0, -4.25)));
  const jet = runwayFrom(p(-9, 1), p(9, 1));
  assert.ok(hitToy(jet, p(-9, 2.2)));
  assert.ok(hitToy(jet, p(9, -0.2)));
  assert.ok(!hitToy(jet, p(0, 2.4)));
  assert.ok(!hitToy(jet, p(11, 1)));
  assert.ok(hitToy(tree(0, 0), p(0, 0.69)));
  assert.ok(!hitToy(tree(0, 0), p(0, 0.71)));
});

test('rotated flight paths protect both ends and allow nearby trees beside the strip', () => {
  for (const length of [5, 10, 18]) {
    const strip = runwayFrom(p(0, -length / 2), p(0, length / 2));
    strip.yaw = Math.PI / 4;
    for (const sign of [-1, 1]) {
      const along = d => tree(sign * d * Math.SQRT1_2, sign * d * Math.SQRT1_2);
      const near = along(length / 2 + 4.5);
      assert.ok(blocked(strip, [near]) && blocked(near, [strip]));
      assert.ok(!inApproach(strip, along(length / 2 + 4.52)));
      const across = d => tree(sign * d * Math.SQRT1_2, -sign * d * Math.SQRT1_2);
      assert.ok(blocked(across(1.7), [strip]));
      assert.ok(!blocked(across(1.72), [strip]));
    }
  }
});

test('crossing two approaches is blocked even when neither centre is in the other strip', () => {
  const strip = runwayFrom(p(-9, 0), p(9, 0));
  const other = runwayFrom(p(12, 3), p(12, 13));
  assert.ok(blocked(strip, [other]) && blocked(other, [strip]));
  assert.ok(!blocked(strip, [{ ...other, x: 14.3 }]));
  assert.ok(!blocked(strip, [{ ...strip, z: 2.41 }]));
});

test('road centre, round caps, corners, approaches and lane widening check the drawn strip', () => {
  const strip = runwayFrom(p(-9, 0), p(9, 0));
  const road = (a, b) => {
    const town = blank();
    town.items.push(strip);
    addPath(town, [a, b]);
    return town;
  };
  for (const x of [-12, 0, 9]) assert.ok(streetOverlaps(road(p(x, -6), p(x, 6)), strip));
  assert.ok(streetOverlaps(road(p(13.6, 1.8), p(16, 5)), strip));
  assert.ok(!streetOverlaps(road(p(13.8, 2), p(16, 5)), strip));
  const nearby = road(p(-20, 2.31), p(20, 2.31));
  assert.ok(!streetOverlaps(nearby, strip));
  assert.equal(changeSection(nearby, nearby.edges[0], { lanes: 2, direction: 'both' }), true);
  assert.ok(streetOverlaps(nearby, strip));
});

test('resizing keeps the centre anchored and reports new road and scenery conflicts', () => {
  const city = { ...blank(), size: 35 };
  city.items.push({ ...runwayFrom(p(2, 3), p(2, 14)), id: 5 });
  addPath(city, [p(4.4, 0), p(4.4, 20)]);
  assert.ok(!runwayConflict(city));
  const next = resized(city, 1);
  const strip = next.items[0];
  assert.deepEqual([strip.id, strip.variant, strip.length], [5, 1, 11]);
  assert.ok(Math.abs(strip.x * metres(next) - 2 * metres(city)) < 1e-10);
  assert.ok(Math.abs(strip.z * metres(next) - 8.5 * metres(city)) < 1e-10);
  assert.ok(runwayConflict(next));
  city.edges = [];
  city.items.push(tree(2, 19));
  assert.ok(!runwayConflict(city));
  assert.ok(runwayConflict(resized(city, 1)));
  assert.ok(!runwayConflict(resized(city, -1)));
});

test('sample placement includes the drawn endpoints, excluding invisible approaches', () => {
  const city = { ...blank(), size: 35 };
  city.items.push(tree(0, 0), runwayFrom(p(1, 1), p(7, 9)));
  const offset = sampleOffset(city, p(1, 2));
  assert.deepEqual(offset, p(1 - 3.5 * metres(city), 2 - 4.5 * metres(city)));
});
