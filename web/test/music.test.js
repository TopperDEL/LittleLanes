import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3 } from 'three';
import { blank, point as p, addPath, addStructure, distance } from '../src/map.js';
import { Traffic } from '../src/traffic.js';
import { parts } from '../src/models.js';
import { batch } from '../src/land.js';
import { musicBadge, musicView, planNote, validNotes, hitNote } from '../src/music.js';

function street(options) {
  const town = blank();
  addPath(town, [p(-10, 0), p(10, 0)], options);
  return town;
}

function pad(town, x, variant = 0, z = 0) {
  const note = planNote(town, p(x, z), variant);
  assert.equal(typeof note, 'object', String(note));
  (town.notes ??= []).push(note);
  town.serial++;
  return note;
}

function scene(town) {
  const world = new Group(), view = musicView(world, batch, parts), calls = [];
  view.sync(town);
  const step = (time, ...cars) => view.step(cars, time, (...args) => calls.push(args));
  const mesh = name => world.getObjectByName(name);
  return { view, step, mesh, calls };
}

test('planning and erasing use the entire road width on both one-way and two-way streets', () => {
  for (const [options, offset] of [[{}, .88], [{ direction: 'reverse' }, .5], [{ lanes: 3 }, 2.5]]) {
    const town = street(options), saved = structuredClone(town);
    const plan = planNote(town, p(1, offset), 4);
    assert.deepEqual(town, saved);
    assert.deepEqual(plan, { type: 'music', variant: 4, id: town.serial, x: 1, z: 0, yaw: Math.PI / 2 });
    pad(town, 1, 4);
    pad(town, 2, 6);
    assert.ok(validNotes(town));
    assert.equal(hitNote(town, p(1.25, -offset)), 0);
    assert.equal(hitNote(town, p(2, offset)), 1);
    assert.equal(hitNote(town, p(1.5, 0)), -1);
    assert.equal(hitNote(town, p(1, 4)), -1);
    for (const x of [1.5, 9.5]) assert.equal(typeof planNote(town, p(x, 0), 2), 'object');
    for (const [x, z, v] of [[0, 4, 3], [0, 0, 5], [0, 0, 7]])
      assert.equal(typeof planNote(town, p(x, z), v), 'string');
  }
});

test('pads can sit at crossings but stay on a ground lane', () => {
  const town = street();
  pad(town, -5);
  addPath(town, [p(0, -6), p(0, 6)]);
  assert.ok(validNotes(town));
  assert.equal(typeof planNote(town, p(0, 1), 1), 'object');
  addPath(town, [p(-5, 0), p(-5, 6)]);
  assert.equal(validNotes(town), true);
  for (const structure of ['bridge', 'tunnel']) {
    const map = street();
    assert.equal(addStructure(map, p(0, -8), p(0, 8), { structure }), '');
    assert.equal(typeof planNote(map, p(0, 0), 0), 'object');
    assert.equal(typeof planNote(map, p(0, -5), 1), 'string');
    assert.equal(typeof planNote(map, p(5, 0), 3), 'object');
  }
  const rail = street();
  rail.rails = [{ points: [p(0, -8), p(0, 8)] }];
  assert.equal(typeof planNote(rail, p(0, 0), 0), 'object');
  assert.equal(typeof planNote(rail, p(4, 0), 0), 'object');
});

test('save validation tracks road edits and uniform scaling and rejects fabricated keys', () => {
  const town = blank();
  assert.ok(validNotes(town));
  addPath(town, [p(-7, 7), p(6, -6)]);
  const note = pad(town, 3, 0, -3);
  assert.ok(validNotes(town));
  for (const item of [...town.nodes, note]) { item.x *= 1.17; item.z *= 1.17; }
  assert.ok(validNotes(town));
  for (const change of [{ type: 'tree' }, { variant: 5 }, { variant: 1.5 }, { id: town.serial },
    { yaw: note.yaw + 1 }, { yaw: Infinity }, { x: 9 }, { z: NaN }])
    assert.equal(validNotes({ ...town, notes: [{ ...note, ...change }] }), false);
  for (const notes of [null, {}, [null], [note, note], [note, { ...note, x: 0, z: 0 }], Array(129).fill(note)])
    assert.equal(validNotes({ ...town, notes }), false);
  assert.equal(validNotes({ ...town, edges: [] }), false);
});

test('a moving vehicle plays the keys once in each direction including a drum beat', () => {
  const town = street();
  const tune = [0, 1, 2, 3, 4, 6];
  for (const [i, variant] of tune.entries()) pad(town, i - 3, variant);
  const { step, calls } = scene(town);
  const traffic = new Traffic(town, [{ id: town.serial++, variant: 1, x: -7, z: .42 }]);
  step(0, ...traffic.cars);
  for (let i = 0; i < 80 && calls.length < 12; i++) {
    traffic.update(.25);
    step(traffic.time, ...traffic.cars);
  }
  assert.deepEqual(calls, [...tune, ...tune.reverse()].map(v => [v, 1]));
});

test('stopped, paused, off-road, perpendicular and respawned cars cannot retrigger a note', () => {
  const town = street();
  pad(town, 0, 3);
  const { step, calls } = scene(town);
  const a = { id: 8, variant: 26, x: -.2, z: .42 }, b = { id: 9, variant: 12, x: .2, z: -.42 };
  step(0, a, b);
  a.x = b.x = 0;
  step(.1, a, b);
  for (const t of [.1, .2, .4, 2]) step(t, a, b);
  a.x = .2;
  b.x = -.2;
  step(2.1, a, b);
  assert.deepEqual(calls, [[3, 26], [3, 12]]);
  for (const [i, extra] of [{ hidden: true }, { height: 1 }, { height: -1 }, { parking: 4 },
    { ferry: 3 }, { z: 1.8 }].entries()) {
    step(3 + i, { ...a, ...extra, x: -.2 });
    step(3.2 + i, { ...a, ...extra, x: .2 });
  }
  step(10, { ...b, x: -.01, z: -.3 });
  step(10.2, { ...b, x: .01, z: .3 });
  step(11, { ...b, x: -8 });
  step(11.25, { ...b, x: 8 });
  step(0, { ...b, x: -.2 });
  step(0, { ...b, x: .2 });
  assert.equal(calls.length, 2);
});

test('a note flashes the pad, raises a colored quaver and swings only the nearby bell', () => {
  const town = street({ lanes: 3 });
  pad(town, 0, 6);
  for (const x of [0, 11]) town.items.push({ type: 'music', variant: 5, id: town.serial++, x, z: 5 });
  const { mesh, step, calls, view } = scene(town);
  const car = { id: 9, variant: 25, x: -.25, z: -2.1 };
  const matrix = (part, i = 0) => {
    const out = new Matrix4();
    mesh(part).getMatrixAt(i, out);
    return out;
  };
  const fixed = mesh('keyboard'), far = matrix('bells', 1), near = matrix('bells');
  step(0, car);
  step(.16, { ...car, x: .25 });
  assert.deepEqual(calls, [[6, 25]]);
  assert.equal(mesh('quavers').count, 1);
  assert.equal(mesh('keys').count, 3);
  const first = new Vector3().setFromMatrixPosition(matrix('quavers'));
  step(.25);
  const swinging = matrix('bells');
  assert.ok(!swinging.equals(near) && matrix('bells', 1).equals(far));
  assert.ok(new Vector3().setFromMatrixPosition(matrix('quavers')).y > first.y);
  step(.25);
  assert.ok(swinging.equals(matrix('bells')));
  view.sync(structuredClone(town));
  assert.equal(mesh('keyboard'), fixed);
  step(2);
  assert.ok(matrix('bells').equals(near));
  assert.equal(mesh('quavers').count, 0);
  assert.equal(mesh('keys').count, 0);
  view.sync(blank());
  assert.equal(mesh('keyboard'), undefined);
  assert.equal(mesh('bells').count, 0);
});

test('the tower and all pad badges stay inside the toy footprint', () => {
  for (let i = 0; i <= 6; i++) {
    const g = new Group();
    musicBadge(g, i, parts);
    const pos = batch(g).geometry.attributes.position;
    assert.ok(pos.count > 0);
    for (let j = 0; j < pos.count; j++) {
      assert.ok(distance(p(pos.getX(j), pos.getZ(j)), p(0, 0)) <= 1.28);
      assert.ok(pos.getY(j) >= 0);
    }
  }
});
