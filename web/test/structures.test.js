import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Raycaster, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { LANE_WIDTH, point as p, roadWidth } from '../src/map.js';
import {
  MIN_STRUCTURE, RAMP_LENGTH, STRUCTURE_HEIGHT, structureGrade, structureModel,
} from '../src/structures.js';

const flat = { height: 0, slope: 0, hidden: false };
const close = (x, y, tolerance = 1e-5) => assert.ok(Math.abs(x - y) < tolerance, `${x} ≠ ${y}`);
const down = new Vector3(0, -1, 0);
const onTop = (mesh, x, z) => new Raycaster(new Vector3(x, 6, z), down).intersectObject(mesh)[0];

test('the approach grade is tangent to the street and span, with slope in model units', () => {
  assert.deepEqual([MIN_STRUCTURE, RAMP_LENGTH, STRUCTURE_HEIGHT], [14, 4, 1.7]);
  assert.deepEqual(structureGrade({}, 3, 0.5), flat);
  for (const structure of ['bridge', 'tunnel']) for (const length of [14, 29]) {
    const at = d => structureGrade({ structure }, length, d / length);
    const rise = structure === 'bridge' ? 1.7 : -1.7;
    for (const z of [-1, 0, length, length + 1]) assert.deepEqual(at(z), flat);
    for (const d of [4, length / 2, length - 4]) {
      close(at(d).height, rise);
      close(at(d).slope, 0);
      assert.equal(at(d).hidden, structure === 'tunnel');
    }
    close(at(2).height, rise / 2);
    for (let z = 0.04; z < 4; z += 0.05) {
      close(at(z).height, at(length - z).height);
      close(at(z).slope, -at(length - z).slope);
      close(at(z).slope, (at(z + 0.001).height - at(z - 0.001).height) / 0.002);
      assert.equal(at(z).hidden, at(length - z).hidden);
    }
    assert.ok(!at(3).hidden);
    assert.equal(at(3.55).hidden, structure === 'tunnel');
  }
});

for (const structure of ['bridge', 'tunnel']) {
  test(`${structure} follows all lane widths, is batchable, and leaves room for crossing traffic`, () => {
    for (const lanes of [1, 2, 3]) for (const direction of ['forward', 'reverse', 'both']) {
      const edge = { structure, lanes, direction };
      const model = structureModel(edge, p(0, 0), p(0, 14));
      const mesh = batch(model);
      const bounds = new Box3().setFromObject(mesh);
      close(bounds.min.x, -roadWidth(edge) / 2);
      close(bounds.max.x, roadWidth(edge) / 2);
      close(bounds.min.z, 0);
      close(bounds.max.z, 14);
      for (const attr of Object.values(mesh.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite));
      const count = lanes * (direction === 'both' ? 2 : 1);
      const x = LANE_WIDTH * (count - 1) / 2;
      for (const z of [0.1, 0.68, 1.7, 2.25, 11.9, 12.35, 13.35, 13.98]) {
        const y = structureGrade(edge, 14, z / 14).height;
        close(onTop(mesh, x, z).point.y, y, 0.036);
      }
      for (const z of [4.23, 7, 9.77]) {
        const hit = onTop(mesh, x, z);
        if (structure === 'bridge') close(hit.point.y, 1.7, 0.036);
        else assert.equal(hit, undefined);
        for (const y of [0.05, 0.6, 1.32]) {
          const cross = new Raycaster(new Vector3(-5, y, z), new Vector3(1, 0, 0));
          assert.equal(cross.intersectObject(mesh).length, 0);
        }
      }
      if (structure === 'tunnel') for (const z of [3.1, 10.9]) assert.ok(onTop(mesh, 0, z).point.y > 0.8);
      mesh.geometry.dispose();
    }
  });

  test(`${structure} transforms into the edge frame and caps only the requested free ends`, () => {
    const edge = { structure, lanes: 2 };
    const start = p(-4, 12), end = p(8, -4);
    const model = structureModel(edge, start, end, { capStart: true });
    const center = model.localToWorld(new Vector3(0, 0, 20));
    close(center.x, end.x);
    close(center.z, end.z);
    const mesh = batch(model);
    assert.ok(onTop(mesh, start.x - 0.6, start.z + 0.8));
    assert.ok(!onTop(mesh, end.x + 0.6, end.z - 0.8));
    const reverse = batch(structureModel(edge, start, end, { capEnd: true }));
    assert.ok(!onTop(reverse, start.x - 0.6, start.z + 0.8));
    assert.ok(onTop(reverse, end.x + 0.6, end.z - 0.8));
  });
}
