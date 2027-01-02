import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Raycaster, Vector3 } from 'three';
import { batch } from '../src/land.js';
import { makeModel, previewModel } from '../src/models.js';
import { refuseLayout } from '../src/workshop.js';

test('the refuse truck fits the open bay and appears only as a sample in the menu', () => {
  const { ground, towX: x, towZ: z } = refuseLayout;
  const yard = batch(makeModel('depot', 3));
  const preview = batch(previewModel('depot', 3));
  const truck = new Box3().setFromObject(batch(makeModel('car', 14)));
  const { min, max } = new Box3().setFromObject(preview);
  assert.ok(min.x >= -1.271 && max.x <= 1.271 && min.z >= -1.121 && max.z <= 1.121);
  assert.ok(min.y >= -1e-6);
  for (const dx of [truck.min.x, 0, truck.max.x]) {
    for (const dy of [0.029, 0.18, 0.43, truck.max.y]) {
      const door = new Raycaster(new Vector3(x + dx, ground + dy, 1.2), new Vector3(0, 0, -1));
      assert.ok(door.intersectObject(yard)[0]?.point.z < z + truck.min.z);
    }
  }
  const front = new Raycaster(new Vector3(x, ground + 0.432, 1.2), new Vector3(0, 0, -1));
  assert.ok(front.intersectObject(preview)[0].point.z > z + 0.5);
});

test('the bin fits between the refuse truck guides, above the steel ledge and clear of the lights', () => {
  const truck = batch(makeModel('car', 14));
  for (const x of [-0.21, 0, 0.21]) {
    for (const y of [0.347, 0.48, 0.611]) {
      const ray = new Raycaster(new Vector3(x, y, -1), new Vector3(0, 0, 1));
      const back = ray.intersectObject(truck)[0]?.point.z;
      assert.ok(back > -0.44 && back < -0.39);
    }
  }
});
