import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, addPath, point } from '../src/map.js';
import { roadTiles } from '../src/land.js';

test('distant roads keep their detail without allocating the empty ground between them', () => {
  const town = blank();
  addPath(town, [point(2, 4), point(6, 4)]);
  addPath(town, [point(8002, 4), point(8006, 4)]);
  const { tiles, size, pitch, gutter } = roadTiles(town);
  assert.equal(tiles.length, 2);
  assert.ok((pitch - 2 * gutter) / size > 112);
});

test('wide diagonal streets cover both verges across tile seams in a bounded atlas', () => {
  const town = blank();
  addPath(town, [point(-650, -650), point(650, 650)], { lanes: 3 });
  const { tiles, size, columns, rows, pitch } = roadTiles(town);
  assert.ok(columns * pitch <= 4096 && rows * pitch <= 4096);
  for (let x = -650; x <= 650; x++) {
    for (const d of [-1.95, 0, 1.95]) {
      assert.ok(tiles.some((t) => t.x <= x + d && x + d < t.x + size && t.z <= x - d && x - d < t.z + size));
    }
  }
});
