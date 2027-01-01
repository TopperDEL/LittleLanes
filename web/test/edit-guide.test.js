import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3 } from 'three';
import { editGuide, knobAt, KNOB_HIT, POINT_HIT } from '../src/edit-guide.js';

function setup() {
  const world = new Group(), guide = editGuide(world);
  const root = world.getObjectByName('edit-guide'), ring = root.getObjectByName('edit-ring');
  const { geometry } = root.getObjectByName('edit-grips');
  const { marker, tint } = geometry.attributes;
  const at = i => new Vector3().fromBufferAttribute(marker, i);
  const colors = i => new Vector3().fromBufferAttribute(tint, i);
  const path = () => world.getObjectByName('edit-path');
  return { ...guide, root, ring, geometry, marker, tint, at, colors, path };
}

test('the 3D twist knob follows the toy front, height and yaw at the hit-test position', () => {
  const { show, hide, root, ring, geometry, marker, at } = setup();
  const toy = { type: 'house', variant: 1, x: -3, z: 7, y: 1.4 };
  assert.equal(root.visible, false);
  assert.ok(knobAt(toy).z > toy.z);
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, -11]) {
    const item = { ...toy, yaw };
    const knob = knobAt(item);
    show({ toy: item, cursor: knob, rotate: true, turning: true, moving: true });
    assert.ok(root.visible && ring.visible);
    assert.equal(geometry.instanceCount, 1);
    assert.ok(marker.getW(0) < KNOB_HIT);
    assert.ok(at(0).distanceTo(new Vector3(knob.x, knob.y, knob.z)) < 1e-5);
    assert.ok(at(0).y > toy.y);
    assert.ok(Math.abs((knob.x - toy.x) - (ring.scale.x + 0.62) * Math.sin(yaw)) < 1e-6);
  }
  show({ toy, rotate: false });
  assert.equal(geometry.instanceCount, 0);
  assert.ok(ring.visible);
  hide();
  assert.equal(root.visible, false);
  show({});
  assert.equal(root.visible, false);
});

test('nearby grips have type colors, with priority for the pointed handle and no stale marks', () => {
  const { show, root, marker, tint, colors, geometry } = setup();
  const handles = ['road', 'river', 'rail', 'fence', 'runway'].map((kind, i) => ({ kind, x: i - 2, z: 0 }));
  const cursor = handles[2];
  handles.push({ ...cursor, x: 0.2 }, { kind: 'lake', x: -20, z: 0 });
  show({ cursor, handles });
  assert.equal(geometry.instanceCount, 5);
  assert.equal(new Set(Array.from({ length: 5 }, (_, i) => colors(i).toArray().join())).size, 5);
  show({ cursor, handles, active: { ...cursor } });
  assert.equal(geometry.instanceCount, 5);
  assert.equal(marker.getX(4), 0);
  assert.ok(marker.getW(4) > marker.getW(0) && marker.getW(4) < POINT_HIT);
  assert.deepEqual(tint.updateRanges, [{ start: 0, count: 20 }]);
  show({ cursor, handles, active: cursor, moving: true });
  assert.equal(geometry.instanceCount, 1);
  const valid = colors(0);
  show({ cursor, handles, active: cursor, moving: true, invalid: true });
  assert.ok(!valid.equals(colors(0)));
  show({ handles });
  assert.equal(root.visible, false);
});

test('separate traces use one reusable draw, including in large previews and over slopes', () => {
  const { show, path, root } = setup();
  const a = { x: 1, y: 0, z: 2 }, b = { x: 4, y: 2, z: 6 };
  const lines = [[a, b], [], [b], [{ x: -1, z: -5 }, { x: 2, z: 0 }]];
  show({ lines });
  const first = path();
  assert.equal(first.count, 2);
  const matrix = new Matrix4();
  first.getMatrixAt(0, matrix);
  const centre = new Vector3().setFromMatrixPosition(matrix);
  assert.ok(centre.distanceTo(new Vector3(2.5, 1.085, 4)) < 1e-5);
  const delta = new Vector3().setFromMatrixColumn(matrix, 0);
  assert.ok(delta.normalize().distanceTo(new Vector3(3, 2, 4).normalize()) < 1e-5);
  const valid = first.material.color.getHex();
  show({ lines, invalid: true });
  assert.equal(path(), first);
  assert.notEqual(path().material.color.getHex(), valid);
  const points = Array.from({ length: 520 }, (_, x) => ({ x, z: Math.sin(x) }));
  show({ lines: [points] });
  const larger = path();
  assert.equal(first.parent, null);
  assert.equal(larger.count, 519);
  assert.ok(larger.instanceMatrix.count >= 519);
  show({ lines });
  assert.equal(path(), larger);
  assert.deepEqual(larger.instanceMatrix.updateRanges, [{ start: 0, count: 32 }]);
  show({});
  assert.ok(!larger.visible && !root.visible);
});
