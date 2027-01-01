import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { joinGuide } from '../src/join-guide.js';

function setup() {
  const world = new Group();
  const guide = joinGuide(world);
  const mesh = world.getObjectByName('join-guide');
  const { geometry, material } = mesh;
  const markers = geometry.getAttribute('marker');
  const targets = () => Array.from({ length: geometry.instanceCount }, (_, i) =>
    [markers.getX(i), markers.getZ(i), markers.getW(i)]);
  return { world, mesh, geometry, material, markers, targets, ...guide };
}

test('the join overlay replaces the pointed plus, marks only confirmed starts and clears stale targets', () => {
  const { show, hide, mesh, targets } = setup();
  const a = { x: 2, z: -5 }, b = { x: 8, z: 2 };
  assert.equal(mesh.visible, false);
  show('rail', [a, b], { ...a });
  assert.equal(mesh.visible, true);
  assert.deepEqual(targets(), [[8, 2, 0], [2, -5, 1]]);
  show('rail', [a, b], { ...a }, a);
  assert.deepEqual(targets(), [[8, 2, 0], [2, -5, 2]]);
  show('rail', [a, b], b, a);
  assert.deepEqual(targets(), [[2, -5, 2], [8, 2, 1]]);
  show('river', []);
  assert.equal(mesh.visible, false);
  assert.deepEqual(targets(), []);
  show('road', [], b);
  assert.deepEqual(targets(), [[8, 2, 1]]);
  hide();
  assert.equal(mesh.visible, false);
  assert.deepEqual(targets(), []);
});

test('one reusable draw covers the maximum road graph and two off-endpoint snaps below the toolbar', () => {
  const { show, world, mesh, geometry, material, markers, targets } = setup();
  const ends = Array.from({ length: 1000 }, (_, i) => ({ x: i * 2, z: i % 2 }));
  show('road', ends, { x: -1, z: -2 }, { x: -3, z: -4 });
  assert.ok(geometry.isInstancedBufferGeometry);
  assert.equal(geometry.instanceCount, 1002);
  assert.ok(geometry.instanceCount <= markers.count);
  assert.deepEqual(targets().slice(-3), [[1998, 1, 0], [-3, -4, 2], [-1, -2, 1]]);
  assert.ok(material.transparent && !material.depthTest && !material.depthWrite);
  assert.ok(mesh.renderOrder > 8 && mesh.renderOrder < 90);
  const colors = new Set();
  for (const kind of ['road', 'rail', 'river']) {
    show(kind, [ends[0]]);
    colors.add(material.uniforms.accent.value.getHex());
    assert.equal(geometry.getAttribute('marker'), markers);
    assert.deepEqual(markers.updateRanges, [{ start: 0, count: 4 }]);
    assert.deepEqual(targets(), [[0, 0, 0]]);
  }
  assert.equal(colors.size, 3);
  assert.equal(world.children.length, 1);
});
