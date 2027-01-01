import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPath,
  profile,
  roadWidth,
  sectionOf,
  changeSection,
  onRoad,
  streetOverlaps,
  blank,
  blocked,
  demo,
  distance,
  validPoint,
  nearest,
  point as p,
  prune,
  simplify,
  snap,
} from '../src/map.js';

const degree = (g, n) => g.edges.filter((e) => e.a === n.id || e.b === n.id).length;

function checkGraph(g) {
  const ids = new Set(g.nodes.map((n) => n.id));
  const segments = new Set();
  assert.equal(ids.size, g.nodes.length);
  for (const { a, b } of g.edges) {
    assert.ok(ids.has(a) && ids.has(b));
    assert.notEqual(a, b);
    const key = [Math.min(a, b), Math.max(a, b)].join(':');
    assert.ok(!segments.has(key), 'duplicate road');
    segments.add(key);
  }
  for (const n of g.nodes) {
    assert.ok(degree(g, n) > 0, 'orphan node');
    assert.ok(validPoint(n));
  }
}

test('crossing two streets creates one shared four-way junction in either order', () => {
  const x = [p(-6, 0), p(6, 0)],
    z = [p(0, -4), p(0, 4)];
  for (const order of [
    [x, z],
    [z, x],
  ]) {
    const g = blank();
    for (const path of order) addPath(g, path);
    checkGraph(g);
    assert.equal(g.nodes.length, 5);
    assert.equal(g.edges.length, 4);
    assert.equal(
      degree(
        g,
        g.nodes.find((n) => n.x === 0 && n.z === 0),
      ),
      4,
    );
  }
});

test('one stroke through two streets links both crossings in spatial order', () => {
  const g = blank();
  for (const x of [3, -3]) addPath(g, [p(x, -2), p(x, 2)]);
  addPath(g, [p(-8, 0), p(8, 0)]);
  checkGraph(g);
  assert.equal(g.edges.length, 7);
  const { a, b } = nearest(g, p(0, 0));
  assert.deepEqual(
    [a.x, b.x].sort((a, b) => a - b),
    [-3, 3],
  );
  assert.equal(degree(g, a), 4);
  assert.equal(degree(g, b), 4);
});

test('snapped endpoints share a node and a mid-street branch splits the old edge', () => {
  const g = blank();
  addPath(g, [p(-4, 0), p(4, 0)]);
  assert.deepEqual(snap(g, p(3.8, 0.1)), p(4, 0));
  assert.deepEqual(snap(g, p(1, 0.7)), p(1, 0));
  assert.deepEqual(snap(g, p(1, 2)), p(1, 2));
  assert.ok(validPoint(snap(g, p(100, -100))));
  addPath(g, [p(1, 3), snap(g, p(1, 0.7))]);
  checkGraph(g);
  assert.equal(g.edges.length, 3);
  assert.equal(
    degree(
      g,
      g.nodes.find((n) => n.x === 1 && n.z === 0),
    ),
    3,
  );
});

test('short streets snap to the closer endpoint regardless of drawing direction', () => {
  const a = p(0, 0),
    b = p(0.5, 0);
  for (const path of [
    [a, b],
    [b, a],
  ]) {
    const g = blank();
    addPath(g, path);
    assert.deepEqual(snap(g, p(0.05, 0.1)), a);
    assert.deepEqual(snap(g, p(0.45, 0.1)), b);
    assert.deepEqual(snap(g, b), b);
  }
});

test('short freehand gestures produce no phantom or duplicated points', () => {
  assert.deepEqual(simplify([]), []);
  assert.deepEqual(simplify([p(2, 3)]), [p(2, 3)]);
  assert.deepEqual(simplify([p(2, 3), p(4, 5)]), [p(2, 3), p(4, 5)]);
});

test('a closed loop stays closed when retraced in reverse or drawn twice', () => {
  const g = blank(),
    loop = [p(0, 0), p(5, 0), p(5, 4), p(0, 4), p(0, 0)];
  for (const path of [loop, [...loop].reverse(), loop]) addPath(g, path);
  checkGraph(g);
  assert.equal(g.nodes.length, 4);
  assert.equal(g.edges.length, 4);
  assert.ok(g.nodes.every((n) => degree(g, n) === 2));
});

test('a figure-eight stroke connects its own crossing only once', () => {
  const g = blank();
  addPath(g, [p(-4, -3), p(4, 3), p(4, -3), p(-4, 3), p(-4, -3)]);
  checkGraph(g);
  assert.equal(g.nodes.length, 5);
  assert.equal(g.edges.length, 6);
  assert.equal(
    degree(
      g,
      g.nodes.find((n) => n.x === 0 && n.z === 0),
    ),
    4,
  );
});

test('collinear overlap subdivides only the shared span and ignores repeated taps', () => {
  const g = blank();
  addPath(g, [p(-6, 0), p(6, 0)]);
  addPath(g, [p(2, 0), p(2, 0), p(-2, 0)]);
  addPath(g, [p(4, 3), p(4.02, 3)]);
  checkGraph(g);
  assert.equal(g.edges.length, 3);
  const { a, b } = nearest(g, p(0, 0));
  assert.equal(distance(a, b), 4);
});

test('freehand smoothing suppresses jitter while keeping corners and closure', () => {
  const samples = [p(0, 0), p(1, 0.04), p(2, -0.08), p(4, 0), p(4.08, 1), p(4, 3)];
  assert.deepEqual(simplify(samples), [p(0, 0), p(4, 0), p(4, 3)]);
  const g = blank();
  addPath(g, simplify([...samples, p(0, 3), p(0.05, 0.01)]));
  checkGraph(g);
  assert.equal(g.nodes.length, 4);
  assert.ok(g.nodes.every((n) => degree(g, n) === 2));
});

test('erasing a branch prunes unused nodes, clearing the last street also removes cars', () => {
  const g = blank();
  addPath(g, [p(-4, 0), p(4, 0)]);
  addPath(g, [p(0, 0), p(0, 5)]);
  g.cars.push({ id: g.serial++, x: 2, z: 0, variant: 1 });
  g.items.push({ type: 'house', x: 3, z: 5 });
  const branch = nearest(g, p(0, 3)).edge;
  g.edges.splice(g.edges.indexOf(branch), 1);
  prune(g);
  checkGraph(g);
  assert.equal(g.nodes.length, 3);
  assert.equal(g.cars.length, 1);
  g.edges = [];
  prune(g);
  assert.deepEqual(g.nodes, []);
  assert.deepEqual(g.cars, []);
  assert.equal(g.items.length, 1);
  assert.equal(nearest(g, p(0, 0)).d, Infinity);
});

test('building beyond the old rectangle never clips a street at the session origin', () => {
  const g = blank();
  for (const x of [-500, 500]) {
    const start = p(x, -340),
      end = p(x, 375);
    assert.deepEqual(snap(g, start), start);
    addPath(g, [start, end]);
    assert.deepEqual(snap(g, end), end);
    assert.ok(changeSection(g, g.edges.at(-1), { lanes: 3, direction: 'both' }));
  }
  checkGraph(g);
});
test('a short extension escapes the original end cap, even with six lanes', () => {
  const g = blank();
  addPath(g, [p(-8, 0), p(0, 0)], { lanes: 3, direction: 'both' });
  const start = snap(g, p(-0.4, 0.8));
  assert.deepEqual(start, p(0, 0));
  const end = snap(g, p(0.75, 0), start);
  assert.deepEqual(end, p(0.75, 0));
  addPath(g, [start, end]);
  assert.equal(g.edges.length, 2);
});
test('an outer lane can be targeted beside a narrower road', () => {
  const g = blank();
  addPath(g, [p(-6, 0), p(6, 0)], { lanes: 3, direction: 'both' });
  addPath(g, [p(-6, 3.8), p(6, 3.8)], { lanes: 1, direction: 'forward' });
  assert.equal(nearest(g, p(0, 2.3)).edge.lanes, 3);
  assert.deepEqual(snap(g, p(0, 2.3)), p(0, 0));
});

test('scenery rejects invalid positions and occupied plots', () => {
  const tree = (x, z) => ({ type: 'tree', x, z });
  assert.equal(blocked(tree(0, 0), []), false);
  assert.equal(blocked(tree(11.5, 0), []), false);
  assert.equal(blocked(tree(29, 19), []), false);
  assert.equal(blocked(tree(180, 0), []), false);
  assert.equal(blocked(tree(0, Infinity), []), true);
  assert.equal(blocked(tree(1, 0), [{ type: 'house', x: 0, z: 0 }]), true);
});

test('the demo has a connected, editable road network and car starts on asphalt', () => {
  const g = demo();
  checkGraph(g);
  assert.ok(g.nodes.length && g.cars.length && g.items.length);
  const seen = new Set([g.nodes[0].id]);
  for (const id of seen) {
    for (const { a, b } of g.edges) {
      if (a === id) seen.add(b);
      if (b === id) seen.add(a);
    }
  }
  assert.equal(seen.size, g.nodes.length);
  assert.ok(g.edges.length >= g.nodes.length, 'demo contains a driving loop');
  assert.ok(g.cars.every((c) => nearest(g, c).d < 0.9));
  assert.ok(g.cars.every(c => [0, 1, 4].includes(c.variant)), 'the starter town only uses ordinary garage cars');
  const ids = [...g.nodes, ...g.cars].map((o) => o.id);
  assert.equal(ids.length, new Set(ids).size);
  assert.ok(g.serial > Math.max(...ids));
  g.edges.length = 0;
  prune(g);
  assert.ok(demo().cars.length > 0, 'reset uses fresh data');
});

test('old streets remain two-way, including after a new crossing splits the save', () => {
  const g = blank();
  addPath(g, [p(-8, 0), p(8, 0)]);
  g.edges = g.edges.map(({ a, b }) => ({ a, b }));
  addPath(g, [p(0, 8), p(0, -8)], { lanes: 3, direction: 'reverse' });
  for (const edge of g.edges) {
    const from = g.nodes.find((n) => n.id === edge.a),
      to = g.nodes.find((n) => n.id === edge.b);
    if (from.z === to.z) {
      assert.deepEqual(profile(edge), { lanes: 1, direction: 'both' });
      assert.ok(from.x < to.x);
    } else {
      assert.deepEqual(profile(edge), { lanes: 3, direction: 'reverse' });
      assert.ok(from.z > to.z);
    }
  }
});

test('one-way freehand section keeps its direction when split and edits stop at junctions', () => {
  const g = blank(),
    style = { lanes: 2, direction: 'reverse' };
  addPath(g, [p(8, 0), p(5, 1), p(-5, 1), p(-8, 0)], style);
  addPath(g, [p(0, -6), p(0, 6)]);
  const e = nearest(g, p(6, 1)).edge;
  const section = sectionOf(g, e);
  assert.equal(section.length, 2);
  assert.ok(changeSection(g, e, { lanes: 3, direction: 'forward' }));
  for (const part of section) assert.deepEqual(profile(part), { lanes: 3, direction: 'forward' });
  assert.deepEqual(profile(nearest(g, p(-4, 1)).edge), style);
  assert.ok(g.nodes.find((n) => n.id === e.a).x > g.nodes.find((n) => n.id === e.b).x);
  assert.equal(profile(nearest(g, p(0, 4)).edge).direction, 'both');
});

test('wide roads are selectable across all six lanes and allow overlapping buildings', () => {
  const g = blank(),
    wide = { lanes: 3, direction: 'both' };
  addPath(g, [p(-8, 0), p(8, 0)]);
  g.items.push({ type: 'house', x: 0, z: 3 });
  const [house] = g.items;
  assert.ok(changeSection(g, g.edges[0], wide));
  assert.ok(streetOverlaps(g, house));
  assert.ok(onRoad(nearest(g, p(0, 2.4))));
  assert.deepEqual(snap(g, p(0, 2.4)), p(0, 0));
  assert.ok(!onRoad(nearest(g, p(0, 2.9))));
  assert.ok(roadWidth(wide) > 5);
  assert.deepEqual(snap(g, p(200, 100)), p(200, 100));
});
