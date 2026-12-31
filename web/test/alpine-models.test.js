import test from 'node:test';
import assert from 'node:assert/strict';
import { Raycaster, Vector3 } from 'three';
import { helicopter, hiker, gondola } from '../src/alpine-models.js';
import { makeModel, parts, previewModel } from '../src/models.js';
import { batch } from '../src/land.js';

// Check actual transformed vertices, including the windsock and sloping roof.
function bounds(model) {
  model.updateMatrixWorld(true);
  let min = Infinity, max = -Infinity, radius = 0, halfWidth = 0;
  const p = new Vector3();
  model.traverse(o => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      min = Math.min(min, p.y);
      max = Math.max(max, p.y);
      radius = Math.max(radius, Math.hypot(p.x, p.z));
      halfWidth = Math.max(halfWidth, Math.abs(p.x));
    }
  });
  assert.ok(Number.isFinite(radius) && min < max);
  return { min, max, radius, halfWidth };
}

function surface(model, x, z) {
  const ray = new Raycaster(new Vector3(x, 5, z), new Vector3(0, -1, 0));
  return ray.intersectObject(model)[0].point.y;
}

test('alpine scenery stays inside its plot and the preview models are batchable', () => {
  for (const [i, limit] of [1.65, 1.48, 1.26, 0.6].entries()) {
    const { min, radius } = bounds(makeModel('alpine', i));
    assert.ok(Math.abs(min) < 1e-6);
    assert.ok(radius <= limit);
    const preview = batch(previewModel('alpine', i));
    assert.ok(preview.geometry.attributes.position.count > 0);
  }
  assert.throws(() => makeModel('alpine', 4), RangeError);
});

test('landing pad is clear through the rotor sweep and the hiker has a level summit', () => {
  const base = makeModel('alpine', 0), peak = makeModel('alpine', 1);
  base.updateMatrixWorld(true);
  peak.updateMatrixWorld(true);
  for (let i = 0; i < 32; i++) {
    const x = Math.sin(i * Math.PI / 16), z = Math.cos(i * Math.PI / 16);
    for (const r of [0, 0.25, 0.58, 0.85, 0.93]) assert.ok(Math.abs(surface(base, x * r, z * r) - 0.1) < 0.005);
    assert.ok(Math.abs(surface(peak, x * 0.28, z * 0.28) - 2.55) < 1e-6);
  }
});

test('skids and boots touch ground, the winch and hand meet the hoist, and both rotors turn independently', () => {
  const heli = helicopter(parts), walker = hiker(parts);
  for (const model of [heli, walker]) assert.ok(Math.abs(bounds(model).min) < 1e-6);
  const main = heli.getObjectByName('mainRotor'), tail = heli.getObjectByName('tailRotor');
  assert.equal(main.parent, heli);
  assert.equal(tail.parent, heli);
  assert.ok(main.position.y > tail.position.y);
  main.rotation.y = Math.PI / 3;
  tail.rotation.x = Math.PI / 2;
  assert.ok(bounds(heli).radius < 0.99);
  const up = new Raycaster(new Vector3(0.38, 0, 0), new Vector3(0, 1, 0));
  assert.ok(Math.abs(up.intersectObject(heli)[0].point.y - 0.25) < 0.001);
  assert.ok(surface(walker, 0.26, 0.04) > 0.697);
});

test('the gondola hangs entirely below its suspension point and clears the upright', () => {
  const { min, max, halfWidth } = bounds(gondola(parts));
  assert.ok(min > -1 && min < -0.8);
  assert.ok(Math.abs(max) < 1e-6);
  assert.ok(halfWidth < 0.34);
  const mast = makeModel('alpine', 3);
  mast.updateMatrixWorld(true);
  assert.ok(surface(mast, 0, 0) >= 2.3);
});
