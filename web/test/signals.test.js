import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { blank, point, addPath, onRoad, nearest, distance } from '../src/map.js';
import { batch } from '../src/land.js';
import { makeModel } from '../src/models.js';
import { toggleSignal, pruneSignals, signalDisplay } from '../src/signals.js';

function crossing(tee = false) {
  const town = blank();
  addPath(town, [point(-8, 0), point(8, 0)]);
  addPath(town, [point(0, -8), point(0, tee ? 0 : 8)]);
  return town;
}
const middle = town => town.nodes.find(n => n.x === 0 && n.z === 0);

test('signals are toggled only near junctions and survive until fewer than three arms remain', () => {
  const town = crossing();
  const node = middle(town);
  assert.ok(toggleSignal(town, point(5, 0)));
  assert.equal(toggleSignal(town, point(0.25, 0.3)), '');
  assert.equal(node.signal, true);
  assert.equal(toggleSignal(town, node), '');
  assert.ok(!('signal' in node));
  toggleSignal(town, node);
  town.edges.pop();
  pruneSignals(town);
  assert.equal(node.signal, true);
  town.edges.pop();
  pruneSignals(town);
  assert.ok(!('signal' in node));
  assert.ok(toggleSignal(town, node));
  const tee = crossing(true);
  assert.equal(toggleSignal(tee, point(0, 0)), '');
  assert.equal(middle(tee).signal, true);
});

test('one town batch and one self-lit lens mesh reflect all incoming phases from above and in front', () => {
  const town = crossing(), world = new T.Group();
  toggleSignal(town, middle(town));
  const display = signalDisplay(world, batch);
  display.sync(town);
  const root = world.getObjectByName('signals');
  assert.equal(root.children.length, 2);
  const lens = root.getObjectByName('signal-lenses');
  assert.equal(lens.count, 16);
  assert.ok(display.materials.includes(lens.material));
  const color = i => {
    const c = new T.Color();
    lens.getColorAt(i, c);
    return c.getHex();
  };
  const top = () => [3, 7, 11, 15].map(color).sort();
  const red = 0xff302a, yellow = 0xffd126, green = 0x20fd86;
  assert.deepEqual(top(), [green, green, red, red].sort());
  const version = lens.instanceColor.version;
  display.step(2);
  assert.equal(lens.instanceColor.version, version);
  display.step(4.9);
  assert.deepEqual(top(), [yellow, yellow, red, red].sort());
  display.step(5.8);
  assert.ok(top().every(c => c === red));
  display.step(7);
  const roof = new T.Box3().setFromObject(makeModel('car', 0), true).max.y;
  for (let i = 0; i < lens.count; i += 4) {
    const matrix = new T.Matrix4(), p = new T.Vector3();
    lens.getMatrixAt(i + 3, matrix);
    p.setFromMatrixPosition(matrix);
    assert.ok(!onRoad(nearest(town, p)));
    assert.ok(p.y > roof * 1.8 && p.y < roof * 2.2);
    let previous = p;
    for (let j = 0; j < 3; j++) {
      lens.getMatrixAt(i + j, matrix);
      const center = new T.Vector3().setFromMatrixPosition(matrix);
      assert.ok(center.y > roof && center.y < previous.y);
      if (j) assert.ok(distance(center, previous) < 1e-6, 'front lights form a vertical column');
      previous = center;
    }
    assert.equal(color(i + 3), Math.abs(p.x) > Math.abs(p.z) ? red : green);
    assert.equal([color(i), color(i + 1), color(i + 2)].filter(c => c === color(i + 3)).length, 1);
  }
  display.sync(blank());
  assert.equal(root.children.length, 0);
  display.step(9);
});

test('an outbound-only branch needs no light and an occupied corner moves the mast', () => {
  const town = crossing(true), world = new T.Group();
  toggleSignal(town, middle(town));
  const node = middle(town);
  const edge = town.edges.find(e => town.nodes.some(n => (n.id === e.a || n.id === e.b) && n.z < 0));
  edge.direction = edge.a === node.id ? 'forward' : 'reverse';
  const tree = { type: 'tree', x: -1.82, z: 1.4 };
  town.items.push(tree);
  signalDisplay(world, batch).sync(town);
  const lens = world.getObjectByName('signal-lenses');
  assert.equal(lens.count, 8);
  for (const index of [3, 7]) {
    const m = new T.Matrix4();
    lens.getMatrixAt(index, m);
    assert.ok(distance(new T.Vector3().setFromMatrixPosition(m), tree) > 0.51);
  }
});
