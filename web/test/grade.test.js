import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addPath, addStructure, blank, changeSection, distance, nearest, point as p, profile,
  prune, sectionOf, snap, structureConflict,
} from '../src/map.js';
import { resized } from '../src/scale.js';

const span = town => town.edges.find(e => e.structure);
const degree = (town, node) => town.edges.filter(e => e.a === node.id || e.b === node.id).length;

for (const structure of ['bridge', 'tunnel']) {
  test(`${structure} connects at the ends, never at the crossing, whichever road is drawn first`, () => {
    for (const first of [true, false]) {
      const town = blank(), settings = { structure, lanes: 2, direction: 'reverse' };
      const ground = () => {
        for (const x of [-7, 0, 7]) addPath(town, [p(x, -6), p(x, 6)]);
      };
      if (first) ground();
      const stroke = town.serial;
      assert.equal(addStructure(town, p(-7, 0), p(7, 0), settings), '');
      if (!first) ground();
      const edge = span(town);
      assert.equal(edge.structure, structure);
      assert.equal(edge.stroke, stroke);
      assert.deepEqual(profile(edge), profile(settings));
      assert.equal(town.edges.length, 6);
      assert.equal(town.nodes.length, 8);
      assert.ok(!town.nodes.some(n => n.x === 0 && n.z === 0));
      assert.equal(nearest(town, p(0, 0)).edge.structure, structure === 'bridge' ? 'bridge' : undefined);
      for (const node of town.nodes) assert.equal(degree(town, node), node.z === 0 ? 3 : 1);
      assert.deepEqual(sectionOf(town, edge), [edge]);
      assert.equal(structureConflict(town), false);
      assert.ok(changeSection(town, edge, { lanes: 3, direction: 'both' }));
      assert.equal(edge.structure, structure);
      assert.equal(town.edges.filter(e => e.lanes === 3).length, 1);
      town.edges.splice(town.edges.indexOf(edge), 1);
      prune(town);
      assert.equal(town.edges.length, 5);
      assert.equal(nearest(town, p(0, 0)).d, 0);
    }
  });

  test(`${structure} ramps reject crossings without leaving partially split roads or changing serial`, () => {
    const town = blank();
    const settings = { structure };
    assert.ok(addStructure(town, p(-6, 0), p(6, 0), settings));
    assert.deepEqual(town, blank());
    addPath(town, [p(-5, -12), p(-5, 12)]);
    const before = structuredClone(town);
    assert.ok(addStructure(town, p(-7, 0), p(7, 0), settings));
    assert.deepEqual(town, before);
    const reverse = blank();
    assert.equal(addStructure(reverse, p(-7, 0), p(7, 0), settings), '');
    const original = structuredClone(reverse);
    assert.ok(addPath(reverse, [p(5, -8), p(5, -4), p(5, 9)]));
    assert.deepEqual(reverse, original);
    assert.ok(addStructure(reverse, p(7, 0), p(-7, 0), settings));
    assert.deepEqual(reverse, original);
  });
}

test('snapping favours ground crossings and structure endpoints, never the interior', () => {
  const town = blank();
  assert.equal(addStructure(town, p(0, -8), p(0, 8), { structure: 'bridge' }), '');
  assert.deepEqual(snap(town, p(0.23, -8.3)), p(0, -8));
  assert.deepEqual(snap(town, p(0.2, 0.3)), p(0.2, 0.3));
  addPath(town, [p(7, 0), p(-7, 0)]);
  assert.ok(distance(snap(town, p(0.2, 0.3)), p(0.2, 0)) < 1e-10);
  const end = p(0, 12);
  addPath(town, [snap(town, p(0.3, 8.16)), end]);
  assert.equal(degree(town, town.nodes.find(n => n.z === 8)), 2);
});

test('a bridge above a tunnel is legal but two intersecting spans at the same height are not', () => {
  const town = blank();
  const bridge = { structure: 'bridge' };
  assert.equal(addStructure(town, p(-8, -8), p(8, 8), bridge), '');
  const before = structuredClone(town);
  assert.ok(addStructure(town, p(-8, 8), p(8, -8), bridge));
  assert.deepEqual(town, before);
  assert.equal(addStructure(town, p(-8, 8), p(8, -8), { structure: 'tunnel' }), '');
  assert.equal(town.edges.length, 2);
  assert.equal(town.nodes.length, 4);
});

test('widening and resizing also respect clearance at the two ramps', () => {
  const town = { ...blank(), size: 35 };
  addPath(town, [p(1, -8), p(1, 8)]);
  assert.equal(addStructure(town, p(-7, 0), p(7, 0), { structure: 'bridge' }), '');
  const ground = town.edges.find(e => !e.structure);
  assert.equal(changeSection(town, ground, { lanes: 3, direction: 'both' }), false);
  assert.equal(ground.lanes, 1);
  assert.equal(structureConflict(resized(town, 1)), true);
  assert.equal(structureConflict(resized(town, -1)), false);
});
