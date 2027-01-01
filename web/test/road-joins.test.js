import test from 'node:test';
import assert from 'node:assert/strict';
import { DirectionalLight, Group, Raycaster, Vector3 } from 'three';
import { batch, landscape } from '../src/land.js';
import { addPath, addStructure, blank, distance, LANE_WIDTH, point as p, roadWidth, structureConflict } from '../src/map.js';
import { groundStreets, structureJoins } from '../src/road-joins.js';
import { gradeAt, rampPosition, structureGrade, structureModel } from '../src/structures.js';
import { Traffic } from '../src/traffic.js';

const close = (x, y, epsilon = 1e-5) => assert.ok(Math.abs(x - y) < epsilon, `${x} ≠ ${y}`);
const down = new Vector3(0, -1, 0);

test('connected ramps have square paint ends, including a bend with no ordinary streets', t => {
  const strokes = [], caps = [];
  let path;
  const ctx = new Proxy({
    beginPath() { path = []; },
    lineTo(x, z) { path.push(p(x, z)); },
    stroke() { if (this.strokeStyle === '#596472') strokes.push({ cap: this.lineCap, path }); },
    arc(x, z) { caps.push(p(x, z)); },
  }, { get: (object, key) => object[key] ?? (() => {}) });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => delete globalThis.document);
  const world = new Group(), land = landscape(world, new DirectionalLight());
  const town = blank(), node = p(0, 0);
  assert.equal(addStructure(town, p(-18, 0), node, { structure: 'bridge' }), '');
  assert.equal(addStructure(town, node, p(16, 8), { structure: 'tunnel' }), '');
  const saved = JSON.stringify(town);
  land.rebuild(town);
  assert.equal(JSON.stringify(town), saved);
  assert.ok(strokes.length);
  assert.ok(strokes.every(s => s.cap === 'butt' && s.path.length === 3));
  assert.deepEqual(caps, []);
  const [left, center, right] = strokes[0].path;
  assert.deepEqual(center, node);
  assert.ok(left.x < 0 && right.x > 0 && right.z > 0);
  const joins = structureJoins(town);
  close(distance(node, left), joins.get(town.edges[0]).end.inset);
  close(distance(node, right), joins.get(town.edges[1]).start.inset);
  const deck = world.getObjectByName('structures');
  assert.ok(deck.geometry.attributes.trackUv.array.every(Number.isFinite));
  // Branching at the far end must replace the free cap on a live rebuild.
  const next = JSON.parse(saved);
  assert.equal(addPath(next, [p(16, 8), p(30, 8)]), '');
  land.rebuild(next);
  assert.ok(caps.some(q => q.x === 30));
  assert.ok(!caps.some(q => q.x === 16));
  assert.notEqual(world.getObjectByName('structures'), deck);
});

test('the approach paint meets the actual mesh and placement grade in either orientation', () => {
  for (const structure of ['bridge', 'tunnel']) for (const reverse of [false, true]) {
    const town = blank(), node = p(0, 0), end = p(0, 18);
    addPath(town, [p(-15, 0), node], { lanes: 2 });
    assert.equal(addStructure(town, reverse ? end : node, reverse ? node : end, { structure }), '');
    const edge = town.edges.find(e => e.structure);
    const a = town.nodes.find(n => n.id === edge.a), b = town.nodes.find(n => n.id === edge.b);
    const joins = structureJoins(town), join = joins.get(edge);
    const flat = groundStreets(town, joins), seam = flat.nodes.find(n => n.ramp).z;
    assert.ok(seam > roadWidth(town.edges[0]) / 2);
    const deck = batch(structureModel(edge, a, b, { join }));
    const surface = z => new Raycaster(new Vector3(0.42, 4, z), down).intersectObject(deck)[0]?.point.y;
    assert.equal(surface(seam - 0.12), undefined);
    close(surface(seam - 0.02), 0, 0.01);
    close(surface(seam + 0.01), 0, 0.01);
    for (const d of [0.25, 0.5, 1, 1.5, 2]) {
      const s = rampPosition(reverse ? 18 - d : d, 18, join);
      const z = reverse ? 18 - s : s;
      const preview = gradeAt(town, { edge, a, b, at: p(0, z) });
      close(preview.height, structureGrade(edge, 18, d / 18).height);
      close(surface(z), preview.height, 0.015);
    }
  }
});

test('a wide turning ramp cannot encroach on a crossing near the limit of a saved span', () => {
  const town = blank();
  addPath(town, [p(-12, 0), p(0, 0)], { lanes: 3 });
  assert.equal(addStructure(town, p(0, 0), p(0, 14), { structure: 'bridge', lanes: 3 }), '');
  const bridge = town.edges.find(e => e.structure);
  assert.ok(structureJoins(town).get(bridge).start.extent > 5);
  assert.equal(addPath(town, [p(-10, 5.2), p(10, 5.2)]), '');
  assert.ok(!structureConflict(town));
  const { start } = structureJoins(town).get(bridge);
  assert.ok(start.inset > 0 && start.inset < start.extent);
  close(start.extent, 5.2 - roadWidth() / 2);
});

test('cars do not jump in height or pitch when changing between angled ramps', () => {
  for (const lanes of [1, 3]) for (const reverse of [false, true]) {
    const town = blank(), node = p(0, 0);
    assert.equal(addStructure(town, p(-20, 0), node, { structure: 'bridge', lanes }), '');
    assert.equal(addStructure(town, node, p(0, 20), { structure: 'tunnel', lanes }), '');
    const side = (lanes - 0.5) * LANE_WIDTH;
    const spawn = reverse ? { x: side, z: 7, deck: 'tunnel' } : { x: -7, z: side, deck: 'bridge' };
    const traffic = new Traffic(town, [{ id: town.serial, variant: 1, ...spawn }]);
    const [car] = traffic.cars;
    let level = false, crossed = false;
    for (let i = 0; i < 7 * 60; i++) {
      const { height, pitch } = car;
      traffic.update(1 / 60);
      if (car.height === 0 && car.pitch === 0) level = true;
      if (level && (reverse ? car.height > 1 : car.hidden)) crossed = true;
      assert.ok(Math.abs(car.height - height) < 0.05);
      assert.ok(Math.abs(car.pitch - pitch) < 0.06);
    }
    assert.ok(crossed);
  }
});
