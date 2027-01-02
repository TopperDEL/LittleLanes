import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Matrix4 } from 'three';
import { OBB } from 'three/addons/math/OBB.js';
import { makeModel } from '../src/models.js';
import { signalState, Traffic } from '../src/traffic.js';
import { structureGrade } from '../src/structures.js';

function graph(points, links = points.slice(1).map((_, i) => [i, i + 1])) {
  return {
    nodes: points.map(([x, z], id) => ({ id, x, z })),
    edges: links.map(([a, b]) => ({ a, b })),
  };
}
const car = (id, x, z) => ({ id, x, z, variant: id % 5 });
const gap = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
const maxStep = car => car.variant === 1 ? 0.048 : 0.034;
const standard = new Box3().setFromObject(makeModel('car', 0), true);
const bodyLength = standard.max.z - standard.min.z;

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

test('a timed stop keeps the car on its route and releases it on the next tick', () => {
  const t = new Traffic(graph([[-5, 0], [0, 0], [0, 10]]), [car(3, -2, 0.4)]);
  const c = t.cars[0];
  for (let i = 0; i < 45; i++) t.update(1 / 60);
  const before = { ...c };
  assert.ok(t.hold(c.id, 0.5));
  for (let i = 0; i < 60; i++) {
    if (i === 10) assert.ok(t.hold(c.id, 0.1));
    t.update(1 / 120);
    assert.deepEqual(c, before);
  }
  t.update(1 / 60);
  assert.ok(gap(before, c) > 0 && gap(before, c) < 0.002);
  for (let i = 0; i < 120; i++) t.update(1 / 60);
  assert.ok(c.z > 2 && c.yaw === 0);
});

test('followers queue behind a service vehicle and resume without jumping or passing through it', () => {
  const t = new Traffic(graph([[-30, 0], [30, 0]]), [car(1, 0, 0.4), car(2, -4, 0.4), car(3, -8, 0.4)]);
  assert.equal(t.cars.length, 3);
  const [lead, second, third] = t.cars;
  assert.ok(t.hold(lead.id, 16));
  for (let i = 0; i < 20 * 60; i++) {
    const prev = t.cars.map((c) => ({ ...c }));
    t.update(1 / 60);
    if (i < 16 * 60) assert.deepEqual(lead, prev[0]);
    t.cars.forEach((c, j) => {
      assert.ok(gap(c, prev[j]) < maxStep(c));
      assert.ok(c.x >= prev[j].x);
      if (j) assert.ok(t.cars[j - 1].x - c.x >= bodyLength - 1e-7);
    });
  }
  assert.ok(lead.x > 5 && second.x > 1 && third.x > -2);
});

test('a stop is scoped to the current car and requires a finite positive duration', () => {
  const t = new Traffic(graph([[-10, 0], [10, 0]]), [car(1, 0, 0.4)]);
  for (const seconds of [0, -1, NaN, Infinity]) assert.equal(t.hold(1, seconds), false);
  assert.equal(t.hold(2, 1), false);
  assert.ok(t.hold(1, 2));
  t.remove(1);
  assert.ok(t.add(car(1, 0, 0.4)));
  t.update(0.1);
  assert.ok(t.cars[0].x > 0);
});

test('dropping or moving a car in a running town starts it from rest', () => {
  const t = new Traffic(graph([[-20, 0], [20, 0]]));
  t.update(0.1);
  for (const x of [-10, 4]) {
    const drop = car(1, x, 0.42);
    assert.ok(x < 0 ? t.add(drop) : t.relocate(drop));
    const [d] = t.drivers;
    assert.equal(d.speed, 0);
    t.update(1 / 60);
    assert.ok(d.pose.x > x && d.pose.x < x + 0.001);
    for (let frame = 0; frame < 60; frame++) t.update(1 / 60);
    assert.ok(d.speed > 2);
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
  const bodies = t.cars.map(() => new OBB());
  const transform = new Matrix4();
  const moved = [0, 0, 0, 0];
  let yielded = false;
  for (let i = 0; i < 90 * 60; i++) {
    const prev = t.cars.map((c) => ({ ...c }));
    t.update(1 / 60);
    t.cars.forEach((c, j) => {
      const travel = gap(c, prev[j]);
      assert.ok(travel < maxStep(c));
      moved[j] += travel;
      yielded ||= travel === 0;
      const body = bodies[j].fromBox3(standard);
      body.halfSize.addScalar(-1e-7);
      body.applyMatrix4(transform.makeRotationY(c.yaw).setPosition(c.x, 0, c.z));
      for (let k = 0; k < j; k++) assert.ok(!body.intersectsOBB(bodies[k]));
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

test('three lanes in each direction remain distinct through intermediate vertices', () => {
  const g = graph([
    [-12, 0],
    [0, 0],
    [12, 0],
  ]);
  g.edges.forEach((edge) => {
    edge.lanes = 3;
  });
  const drops = [-2.1, -1.26, -0.42, 0.42, 1.26, 2.1].map((z, id) => car(id, z < 0 ? 6 : -6, z));
  const t = new Traffic(g, drops);
  assert.equal(t.cars.length, 6);
  for (let i = 0; i < 60 * 6; i++) {
    t.update(1 / 60);
    for (const c of t.cars) {
      const start = drops[c.id];
      assert.ok(Math.abs(c.z - start.z) < 1e-8);
      assert.equal(c.yaw, (Math.sign(start.z) * Math.PI) / 2);
    }
  }
  assert.ok(t.cars.every((c) => c.x * drops[c.id].x < 0));
});

test('one-way lanes are centered, face the allowed direction and restart only from the source', () => {
  for (const direction of ['forward', 'reverse'])
    for (const count of [1, 2, 3]) {
      const sign = direction === 'forward' ? 1 : -1;
      const g = graph([
        [-6, 0],
        [0, 0],
        [6, 0],
      ]);
      g.edges.forEach((edge) => Object.assign(edge, { direction, lanes: count }));
      const drops = Array.from({ length: count }, (_, i) => car(i, sign * 3, (i - (count - 1) / 2) * 0.84));
      const t = new Traffic(g, drops);
      assert.equal(t.cars.length, count);
      let respawns = 0;
      // Long enough for the bus, before the sports car completes a second run.
      for (let i = 0; i < 60 * 5; i++) {
        const before = t.cars.map((c) => c.x);
        t.update(1 / 60);
        for (const c of t.cars) {
          assert.ok(Math.abs(c.z - drops[c.id].z) < 1e-8);
          assert.equal(c.yaw, (sign * Math.PI) / 2);
          if (sign * (c.x - before[c.id]) < -1e-8) {
            assert.equal(before[c.id], 6 * sign);
            assert.equal(c.x, -6 * sign);
            respawns++;
          }
        }
      }
      assert.equal(respawns, count);
    }
});

test('a junction with incoming-only branches takes the sole legal turn', () => {
  const g = graph(
    [
      [-8, 0],
      [0, 0],
      [8, 0],
      [0, 8],
    ],
    [
      [0, 1],
      [1, 2],
      [3, 1],
    ],
  );
  g.edges[0].direction = 'forward';
  g.edges[1].direction = 'reverse';
  g.edges[2].direction = 'reverse';
  const t = new Traffic(g, [car(4, -5, 0)]);
  const c = t.cars[0];
  let turned = false;
  for (let i = 0; i < 60 * 6; i++) {
    const prev = { ...c };
    t.update(1 / 60);
    assert.ok(gap(prev, c) < 0.034);
    assert.ok(c.x <= 1e-8 && c.z >= -1e-8);
    turned ||= c.yaw > 0.25 && c.yaw < 1.25;
  }
  assert.ok(turned && c.z > 3 && c.yaw === 0);
});

test('a directed circuit changes widths without jumping or entering the opposing lane', () => {
  const g = graph(
    [
      [-6, -6],
      [6, -6],
      [6, 6],
      [-6, 6],
    ],
    [
      [0, 1],
      [1, 2],
      [3, 2],
      [3, 0],
    ],
  );
  g.edges.forEach((e, i) =>
    Object.assign(e, { direction: i === 2 ? 'reverse' : 'forward', lanes: [2, 1, 3, 2][i] }),
  );
  const t = new Traffic(g, [car(1, 0, -5.58)]);
  const c = t.cars[0];
  let turns = 0;
  for (let i = 0; i < 60 * 60; i++) {
    const prev = { ...c };
    t.update(1 / 60);
    assert.ok(gap(prev, c) < maxStep(c));
    assert.ok(Math.cos(c.yaw - prev.yaw) > 0.99);
    if (prev.x < 0 && c.x >= 0 && c.z < 0) turns++;
  }
  assert.ok(turns >= 2);
});

test('all vehicle models can be dropped bumper to bumper, including asymmetric trucks', () => {
  const town = graph([[-50, 0], [50, 0]]);
  const bounds = Array.from({ length: 30 }, (_, v) => new Box3().setFromObject(makeModel('car', v), true));
  let x = 0;
  const drops = [...bounds, bounds[0]].map((box, i) => {
    if (i) x += bounds[i - 1].min.z - box.max.z;
    return { id: i + 1, x, z: 0.42, variant: i % bounds.length };
  });
  for (const order of [drops, [...drops].reverse()]) {
    const traffic = new Traffic(town, order);
    assert.equal(traffic.cars.length, order.length);
    traffic.hold(1, 2);
    for (let frame = 0; frame < 60; frame++) traffic.update(1 / 60);
    traffic.cars.forEach((c, i) => assert.ok(gap(c, order[i]) < 1e-7, 'variant ' + c.variant));
  }
});

test('a drop can snap flush while a moving follower leaves room behind the same truck', () => {
  const town = graph([[-30, 0], [30, 0]]);
  const rear = -new Box3().setFromObject(makeModel('car', 24), true).min.z;
  const front = new Box3().setFromObject(makeModel('car', 5), true).max.z;
  for (const x of [-rear - front + 0.05, -4]) {
    const traffic = new Traffic(town, [
      { id: 1, x: 0, z: 0.42, variant: 24 },
      { id: 2, x, z: 0.42, variant: 5 },
    ]);
    const [lead, follower] = traffic.cars;
    assert.equal(follower.z, lead.z);
    traffic.hold(lead.id, 15);
    for (let frame = 0; frame < 12 * 60; frame++) {
      assert.ok(lead.x - follower.x >= rear + front - 1e-7);
      if (x > -2) assert.ok(Math.abs(lead.x - follower.x - rear - front) < 1e-7);
      traffic.update(1 / 60);
    }
    const clearance = lead.x - follower.x - rear - front;
    if (x > -2) assert.ok(Math.abs(clearance) < 1e-7);
    else assert.ok(clearance > 0.19 && clearance < 0.21);
  }
});

test('two copies of the same model keep different cruising speeds across reloads', () => {
  const town = graph([[-50, 0], [50, 0], [-50, 5], [50, 5]], [[0, 1], [2, 3]]);
  const drops = [1, 2].map((id, i) => ({ id, variant: 0, x: 0, z: i * 5 + 0.42 }));
  const run = order => {
    const traffic = new Traffic(town, order);
    const [a, b] = drops.map(d => traffic.cars.find(c => c.id === d.id));
    for (let period = 0; period < 2; period++) {
      const x = a.x, y = b.x;
      for (let frame = 0; frame < 8 * 60; frame++) traffic.update(1 / 60);
      assert.ok((a.x - x) / (b.x - y) > 1.05);
    }
    return [a.x, b.x];
  };
  assert.deepEqual(run(drops), run([...drops].reverse()));
});

test('sports cars vary speed, catch a bus and match its speed without jerky stops', () => {
  const town = graph([[-50, 0], [50, 0]]);
  const drops = [car(1, -6, 0.42), car(2, 0, 0.42)];
  for (const order of [drops, [...drops].reverse()]) {
    const traffic = new Traffic(town, order);
    const sports = traffic.cars.find(c => c.id === 1), bus = traffic.cars.find(c => c.id === 2);
    const speeds = [];
    for (let frame = 0; frame < 12 * 60; frame++) {
      const prev = sports.x;
      traffic.update(1 / 60);
      speeds.push((sports.x - prev) * 60);
      assert.ok(bus.x - sports.x >= bodyLength - 1e-7);
      if (frame === 60) assert.ok(sports.x + 6 > bus.x * 1.8);
      if (frame >= 6 * 60) {
        const clearance = bus.x - sports.x - bodyLength;
        assert.ok(clearance > 0.34 && clearance < 0.46);
        assert.ok(speeds.at(-1) > 1.2 && speeds.at(-1) < 1.5);
      }
    }
    assert.ok(Math.abs(speeds[10] - speeds[100]) > 0.02);
  }
});

test('ordinary traffic brakes progressively for a queue and pulls away gently in order', () => {
  const t = new Traffic(graph([[-30, 0], [30, 0]]), [car(1, -7, 0.42), car(4, 0, 0.42)]);
  const [follower, leader] = t.cars;
  t.hold(leader.id, 6);
  let braking = 0, accelerating = 0, previous = t.drivers[0].speed;
  for (let frame = 0; frame < 9 * 60; frame++) {
    const x = follower.x;
    t.update(1 / 60);
    const speed = (follower.x - x) * 60;
    assert.ok(speed >= 0 && leader.x - follower.x >= bodyLength + 0.19);
    if (frame > 0) {
      assert.ok(previous - speed < 3.5 / 60 && speed - previous < 2.9 / 60);
      if (frame < 6 * 60 && previous - speed > 0.01) braking++;
      if (frame >= 6 * 60 && speed - previous > 0.01) accelerating++;
    }
    if (frame === 6 * 60 - 1) assert.ok(speed < 0.01);
    previous = speed;
  }
  assert.ok(braking > 35 && accelerating > 25 && follower.x > 1);
});

test('a truck eases into a requested stop while an ordinary route can drive through', () => {
  const town = graph([[-20, 0], [20, 0]]);
  for (const radius of [0, 0.85]) {
    const t = new Traffic(town, [{ id: -1, variant: 11, x: -6, z: 0.42 }]);
    assert.ok(t.target(-1, { x: 0, z: 0 }, radius));
    const d = t.drivers[0];
    for (let i = 0; i < 300 && d.pose.x < -0.85; i++) {
      const speed = d.speed;
      t.update(1 / 60);
      assert.ok(speed - d.speed < 3.5 / 60);
    }
    assert.ok(d.pose.x >= -0.85);
    assert.ok(radius ? d.speed < 0.2 : d.speed > 1.6);
  }
});

test('braking for a red light and starting on green span multiple ticks', () => {
  const town = graph([[0, -20], [0, 0], [0, 20]]);
  town.nodes[1].signal = true;
  const t = new Traffic(town, [car(1, -0.42, -7)]);
  const d = t.drivers[0];
  let braking = 0;
  for (let i = 0; i < 7 * 60; i++) {
    const previous = d.speed;
    t.update(1 / 60);
    if (previous - d.speed > 0.02) braking++;
    assert.ok(previous - d.speed < 0.09 && d.speed - previous < 0.05);
    if (i >= 180 && i < 359) assert.equal(d.speed, 0);
    if (i === 359) assert.ok(d.speed > 0 && d.speed < 0.04);
  }
  assert.ok(braking > 45 && d.pose.z > -1);
});

test('only the selected rear-end pair reaches gentle bumper contact and the tail stays back', () => {
  const t = new Traffic(graph([[-40, 0], [40, 0]]),
    [car(2, 0, 0.42), car(1, -5, 0.42), car(6, -7.3, 0.42)]);
  const [lead, second, third] = t.drivers;
  for (let i = 0; i < 360; i++) t.update(1 / 60);
  const cruise = lead.cruise;
  lead.brakingLimit = 0;
  second.bumpTarget = lead;
  const clearance = (a, b) => a.pose.x - b.pose.x - a.rear - b.front;
  let contact = false;
  for (let i = 0; i < 120; i++) {
    const previous = lead.speed;
    t.update(1 / 60);
    assert.ok(lead.speed <= previous && previous - lead.speed <= 3.41 / 60);
    assert.equal(lead.cruise, cruise);
    assert.ok(clearance(second, third) >= 0.19 && clearance(lead, second) >= -1e-7);
    if (clearance(lead, second) < 0.03) {
      assert.ok(second.speed <= 0.33);
      if (clearance(lead, second) < 1e-7) contact = true;
    }
  }
  assert.ok(contact && lead.speed === 0 && second.speed === 0);
});

test('opposing approaches share a light, with yellow and an all-red interval before switching', () => {
  const node = { signal: true };
  for (const [x, z] of [[1, 0], [1, 1], [-1, -1]]) {
    assert.equal(signalState(node, x, z, 0), 'green');
    assert.equal(signalState(node, -x, -z, 4.7), 'yellow');
    assert.equal(signalState(node, x, z, 5.8), 'red');
    assert.equal(signalState(node, -z, x, 5.8), 'red');
    assert.equal(signalState(node, -z, x, 6), 'green');
    assert.equal(signalState(node, x, z, 12), 'green');
  }
  assert.equal(signalState({}, 0, 1, 0), 'green');
});

test('a queue waits behind the stop line on red and crosses the junction on green', () => {
  const town = graph([[0, -20], [0, 0], [0, 20]]);
  town.nodes[1].signal = true;
  const traffic = new Traffic(town, [car(1, -0.42, -4), car(6, -0.42, -6), car(11, -0.42, -8)]);
  const [lead, second, third] = traffic.cars;
  for (let i = 1; i < 6 * 60; i++) {
    traffic.update(1 / 60);
    assert.ok(lead.z < -1.7);
    if (i > 120) assert.ok(Math.abs(lead.z + 1.82) < 1e-8);
    assert.ok(lead.z - second.z >= bodyLength - 1e-7 && second.z - third.z >= bodyLength - 1e-7);
  }
  for (let i = 0; i <= 3 * 60; i++) traffic.update(1 / 60);
  assert.equal(traffic.time, 9);
  assert.ok(third.z > 0);
});

for (const structure of ['bridge', 'tunnel']) {
  test(`${structure} follows the deck in both directions and clears stopped cross traffic`, () => {
    const town = graph([[-10, 0], [10, 0], [0, -10], [0, 10]], [[0, 1], [2, 3]]);
    town.edges[0].structure = structure;
    const traffic = new Traffic(town, [car(1, -9.5, 0.42), car(6, 9.5, -0.42), car(2, -0.42, 0)]);
    assert.ok(traffic.hold(2, 15));
    const [east, west] = traffic.cars;
    let passed = false;
    for (let frame = 0; frame < 7 * 60; frame++) {
      traffic.update(1 / 60);
      for (const [car, dir] of [[east, 1], [west, -1]]) {
        const { height, slope, hidden } = structureGrade(town.edges[0], 20, (10 + dir * car.x) / 20);
        assert.ok(Math.abs(car.height - height) < 1e-8);
        assert.ok(Math.abs(car.pitch + Math.atan(slope)) < 1e-8);
        assert.equal(car.hidden, hidden);
        if (Math.abs(car.x) < 0.1) {
          assert.equal(car.hidden, structure === 'tunnel');
          passed = true;
        }
      }
    }
    assert.ok(passed && east.x > 8 && west.x < -8);
  });
}

test('installing and removing lights in live traffic preserves the clock, route and position', () => {
  const town = graph([[0, -20], [0, 0], [0, 20], [15, 0]], [[0, 1], [1, 2], [1, 3]]);
  const t = new Traffic(town, [car(1, -0.42, -6)]);
  for (let i = 0; i < 30; i++) t.update(1 / 60);
  const position = { ...t.cars[0] }, time = t.time;
  town.nodes[1].signal = true;
  t.syncSignals(town.nodes);
  assert.deepEqual(t.cars[0], position);
  assert.equal(t.time, time);
  for (let i = 0; i < 120; i++) t.update(1 / 60);
  assert.ok(Math.abs(t.cars[0].z + 1.82) < 1e-6);
  delete town.nodes[1].signal;
  t.syncSignals(town.nodes);
  t.update(0.1);
  assert.ok(t.cars[0].z > -1.82);
});

test('a vehicle dropped onto a bridge stays above the nearer perpendicular lane after reloading', () => {
  const town = graph([[0, -10], [0, 10], [-10, 0], [10, 0]], [[0, 1], [2, 3]]);
  town.edges[1].structure = 'bridge';
  const cars = [{ ...car(1, -0.42, 0), deck: 'bridge' }, { ...car(2, 0, 0.42), deck: 'ground' }];
  const traffic = new Traffic(town, cars);
  assert.equal(traffic.cars.length, 2);
  assert.ok(traffic.cars[0].height > 1);
  assert.equal(traffic.cars[1].height ?? 0, 0);
});
