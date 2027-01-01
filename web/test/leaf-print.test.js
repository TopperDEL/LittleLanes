import test from 'node:test';
import assert from 'node:assert/strict';
import { RepeatWrapping } from 'three';
import { leafPrint } from '../src/leaf-print.js';

test('the repeating leaf print stays in place and leaves asphalt visible throughout', () => {
  const map = leafPrint();
  assert.equal(map.wrapS, RepeatWrapping);
  assert.equal(map.wrapT, RepeatWrapping);
  assert.deepEqual(map.image, leafPrint().image);
  const { data, width } = map.image;
  const cell = width / 8;
  for (let z = 0; z < width; z += cell) for (let x = 0; x < width; x += cell) {
    let leaves = 0;
    for (let j = z; j < z + cell; j++) for (let i = x; i < x + cell; i++)
      leaves += data[4 * (j * width + i) + 3] / 255;
    const coverage = leaves / (cell * cell);
    assert.ok(coverage > 0.1 && coverage < 0.4);
  }
});
