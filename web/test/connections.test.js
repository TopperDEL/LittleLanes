import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, point as p, addPath, roadStroke } from '../src/map.js';
import { connections, roadEdit } from '../src/connections.js';
import { addParking } from '../src/parking.js';
import { addWater, lakeFrom } from '../src/water.js';
import { addRail, addTrain } from '../src/rail.js';

const xy = ({ x, z }) => p(x, z);
test('only the current tool advertises nearby compatible ends and highlights the one that snaps', () => {
  const town = blank();
  addPath(town, [p(-10, 0), p(0, 0)]);
  assert.equal(addRail(town, 4, [p(-10, 10), p(0, 10)]), '');
  assert.equal(addWater(town, 'river', [p(-10, 20), p(0, 20)]), '');
  assert.equal(addWater(town, 'lake', lakeFrom(p(0, 30), p(5, 30))), '');
  for (const [kind, z] of [['road', 0], ['rail', 10], ['river', 20]]) {
    const { markers } = connections(town, kind);
    for (const other of [0, 10, 20, 30, 40]) {
      if (other !== z) assert.deepEqual(markers(p(0, other)), { nearby: [], active: null, start: null });
    }
    const near = markers(p(2.4, z));
    assert.deepEqual(near.nearby.map(xy), [p(0, z)]);
    assert.equal(near.active, null);
    const hover = markers(p(1.2, z));
    assert.deepEqual(xy(hover.active), p(0, z));
    assert.deepEqual(hover.nearby, []);
    const afterTap = markers(p(0, z), [p(1, z)]);
    assert.deepEqual(xy(afterTap.start), p(0, z));
    assert.equal(afterTap.active, null);
    assert.deepEqual(afterTap.nearby, []);
  }
});

test('near an end a side tap stays on the highlighted T-junction, in either direction', () => {
  for (const reverse of [false, true]) {
    const town = blank(), branch = p(1.1, 1), ground = p(1.1, 8);
    addPath(town, [p(0, 0), p(10, 0)]);
    const before = structuredClone(town);
    const { markers } = connections(town, 'road');
    const [a, b] = reverse ? [ground, branch] : [branch, ground];
    const hint = markers(b, [a]);
    const q = reverse ? hint.active : hint.start;
    assert.deepEqual(xy(q), p(1.1, 0));
    assert.deepEqual(town, before);
    assert.equal(roadEdit(town, roadStroke(town, [a, b]), 'plain'), '');
    const site = town.nodes.find(n => n.x === q.x && n.z === q.z);
    assert.equal(town.edges.filter(e => e.a === site.id || e.b === site.id).length, 3);
  }
});

test('no false plus for duplicate roads, short spans, occupied caps or a cut through an entrance', () => {
  const town = blank();
  addPath(town, [p(0, 0), p(10, 0)]);
  addPath(town, [p(0, 6), p(10, 6)]);
  const end = p(0, 6);
  assert.equal(connections(town, 'road').markers(end, [p(10, 6)]).active, null);
  const bridge = connections(town, 'road', 'bridge');
  assert.equal(bridge.markers(end, [p(0, 12)]).active, null);
  assert.ok(bridge.markers(end, [p(0, 23)]).active);
  assert.equal(addParking(town, p(0, 0)), '');
  const before = structuredClone(town);
  const { markers } = connections(town, 'road');
  assert.equal(markers(p(0, 0)).active, null);
  assert.deepEqual(markers(p(0, -2)).nearby, []);
  const samples = [p(0, -5)];
  assert.equal(markers(end, samples).active, null);
  assert.deepEqual(markers(p(-2, 6), samples).nearby, []);
  samples.push(p(-4, 1));
  assert.ok(markers(end, samples).active);
  assert.deepEqual(town, before);
});

test('normal track markers offer branches and connect lines even when each has a passenger train', () => {
  const town = blank();
  for (const x of [-25, 5]) {
    assert.equal(addRail(town, 4, [p(x, 0), p(x + 20, 0)]), '');
    assert.equal(addTrain(town, p(x + 8, 0), 0), '');
  }
  const { markers } = connections(town, 'rail');
  assert.deepEqual(markers(p(-15, 0.6)).active, p(-15, 0));
  assert.ok(markers(p(5, 0)).active);
  const before = structuredClone(town);
  assert.deepEqual(markers(p(5, 0), [p(-5, 0)]), { nearby: [], start: p(-5, 0), active: p(5, 0) });
  assert.deepEqual(town, before);
  assert.equal(addRail(town, 4, [p(-5, 0), p(5, 0)]), '');
  assert.deepEqual(town.rails.flatMap(r => r.trains), [0, 0]);
});

test('river endpoints can meet but loops no longer advertise a free end', () => {
  const town = blank();
  assert.equal(addWater(town, 'river', [p(-10, 0), p(0, 0)]), '');
  assert.equal(addWater(town, 'river', [p(10, 0), p(17, 0)]), '');
  const before = structuredClone(town);
  const { markers } = connections(town, 'river');
  assert.deepEqual(markers(p(9, 0), [p(1, 0)]), { nearby: [], start: p(0, 0), active: p(10, 0) });
  assert.deepEqual(town, before);
  assert.equal(addWater(town, 'river', [p(1, 0), p(9, 0)]), '');
  assert.equal(addWater(town, 'river', [p(17, 0), p(17, 15), p(-10, 15), p(-10, 0)]), '');
  assert.deepEqual(connections(town, 'river').ends, []);
});
