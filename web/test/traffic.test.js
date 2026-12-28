import test from 'node:test';
import assert from 'node:assert/strict';
import { Traffic } from '../src/traffic.js';

function graph(points, links = points.slice(1).map((_, i) => [i, i + 1])) {
  return {
    nodes: points.map(([x, z], id) => ({ id, x, z })),
    edges: links.map(([a, b]) => ({ a, b })),
  };
}
const car = (id, x, z) => ({ id, x, z, variant: id % 5 });
const gap = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);

test('empty, isolated and degenerate streets have no traffic', () => {
  for (const g of [
    graph([]),
    graph([[1, 2]]),
    graph([
      [1, 2],
      [1, 2],
    ]),
  ]) {
    const t = new Traffic(g, [car(1, 0, 0)]);
    t.update(0.2);
    assert.deepEqual(t.cars, []);
  }
});

test('adding and removing cars preserves the other cars and their routes', () => {
  const g = graph(
    [
      [-8, 0],
      [8, 0],
      [-8, 6],
      [8, 6],
    ],
    [
      [0, 1],
      [2, 3],
    ],
  );
  const original = car(1, -3, 0.4);
  const t = new Traffic(g, [original]),
    control = new Traffic(g, [original]);
  const poses = t.cars,
    first = t.cars[0];
  const compare = () => {
    assert.equal(t.cars, poses);
    assert.equal(t.cars[0], first);
    assert.deepEqual(first, control.cars[0]);
  };
  for (let i = 0; i < 600; i++) {
    t.update(1 / 60);
    control.update(1 / 60);
    if (i === 150) {
      assert.equal(t.add(car(2, 0, 6)), true);
      assert.equal(t.add(car(3, -6, 6)), true);
      assert.equal(t.add(car(2, 6, 6)), false);
      assert.deepEqual(
        poses.map((c) => c.id),
        [1, 2, 3],
      );
    }
    if (i === 300) {
      assert.equal(t.remove(2), true);
      assert.equal(t.remove(2), false);
      assert.deepEqual(
        poses.map((c) => c.id),
        [1, 3],
      );
    }
    compare();
  }
  assert.deepEqual(original, car(1, -3, 0.4));
});

test('failed spawns leave a full road unchanged, erasing a car frees its space', () => {
  const a = car(1, 0.2, 0),
    b = car(2, 0.2, 0);
  assert.equal(new Traffic(graph([])).add(a), false);
  const t = new Traffic(
    graph([
      [0, 0],
      [0.4, 0],
    ]),
  );
  assert.equal(t.add(a), true);
  const before = { ...t.cars[0] };
  assert.equal(t.add(b), false);
  assert.deepEqual(t.cars, [before]);
  assert.equal(t.remove(a.id), true);
  assert.deepEqual(t.cars, []);
  assert.equal(t.add(b), true);
  assert.equal(t.cars[0].id, b.id);
});

test('spawn chooses the nearest lane and drives on the right in either direction', () => {
  const g = graph(
    [
      [0, -6],
      [0, 6],
      [10, -6],
      [10, 6],
    ],
    [
      [0, 1],
      [2, 3],
    ],
  );
  const t = new Traffic(g, [car(2, 9.7, 0), car(4, 10.3, 0)]);
  assert.deepEqual(t.cars, [
    { ...car(2, 9.58, 0), yaw: 0 },
    { ...car(4, 10.42, 0), yaw: Math.PI },
  ]);
  t.update(0.2);
  assert.ok(t.cars[0].z > 0 && t.cars[1].z < 0);
});

test('turns follow the lane continuously, including U-turns at both endpoints', () => {
  const t = new Traffic(
    graph([
      [-5, 0],
      [0, 0],
      [0, 5],
    ]),
    [car(5, -4, 0.4)],
  );
  const c = t.cars[0];
  let reachedEnd = false,
    cameBack = false,
    diagonal = false;
  for (let i = 0; i < 60 * 16; i++) {
    const prev = { ...c };
    t.update(1 / 60);
    assert.ok(gap(prev, c) < 0.034);
    assert.ok(Math.cos(c.yaw - prev.yaw) > 0.99);
    diagonal ||= c.yaw > 0.2 && c.yaw < 1.3;
    reachedEnd ||= c.z > 5;
    cameBack ||= reachedEnd && c.x < -5;
  }
  assert.ok(diagonal && cameBack);
});

test('small connected road fragments form a drivable loop', () => {
  const n = 140;
  const g = graph(
    Array.from({ length: n }, (_, i) => [
      4 * Math.cos((i * 2 * Math.PI) / n),
      4 * Math.sin((i * 2 * Math.PI) / n),
    ]),
  );
  g.edges.push({ a: n - 1, b: 0 });
  const t = new Traffic(g, [car(0, 3.6, 0)]);
  let far = false,
    returned = false;
  for (let i = 0; i < 18 * 60; i++) {
    t.update(1 / 60);
    const c = t.cars[0];
    assert.ok(Math.abs(Math.hypot(c.x, c.z) - 3.58) < 0.02);
    far ||= c.x < -3.5;
    returned ||= far && c.x > 3.5;
  }
  assert.ok(returned);
});

test('traffic yields at a busy junction without freezing or overlapping', () => {
  const g = graph(
    [
      [0, 0],
      [7, 0],
      [-7, 0],
      [0, 7],
      [0, -7],
    ],
    [
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
    ],
  );
  const t = new Traffic(
    g,
    g.nodes.slice(1).map((n) => car(n.id, n.x, n.z)),
  );
  assert.equal(t.cars.length, 4);
  const moved = [0, 0, 0, 0];
  let yielded = false;
  for (let i = 0; i < 90 * 60; i++) {
    const prev = t.cars.map((c) => ({ ...c }));
    t.update(1 / 60);
    t.cars.forEach((c, j) => {
      const travel = gap(c, prev[j]);
      assert.ok(travel < 0.034);
      moved[j] += travel;
      yielded ||= travel === 0;
      for (let k = 0; k < j; k++) {
        const d = t.cars[k];
        for (const a of [-0.36, 0, 0.36])
          for (const b of [-0.36, 0, 0.36]) {
            const dx = c.x + a * Math.sin(c.yaw) - d.x - b * Math.sin(d.yaw);
            const dz = c.z + a * Math.cos(c.yaw) - d.z - b * Math.cos(d.yaw);
            assert.ok(Math.hypot(dx, dz) >= 0.74);
          }
      }
    });
  }
  assert.ok(yielded && moved.every((d) => d > 100));
});

test('fixed steps are refresh-rate independent and resume ignores long pauses', () => {
  const g = graph([
    [-8, 0],
    [8, 0],
  ]);
  const run = (rate) => {
    const t = new Traffic(g, [car(3, 0, 0)]);
    for (let i = 0; i < rate * 2; i++) t.update(1 / rate);
    return t;
  };
  const t = run(60);
  assert.deepEqual(t.cars, run(120).cars);
  const prev = { ...t.cars[0] };
  t.update(NaN);
  t.update(-1);
  t.update(Infinity);
  assert.deepEqual(t.cars[0], prev);
  t.update(300);
  assert.ok(gap(prev, t.cars[0]) <= 0.5);
});
