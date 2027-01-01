import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';
import { buildHeight, resourcePile } from '../src/build-site.js';
import { batch } from '../src/land.js';
import { radius } from '../src/map.js';
import { makeModel, parts } from '../src/models.js';
import { buildJob } from '../src/services.js';

function bounds(model, limit) {
  const mesh = batch(model);
  const { position, normal, color } = mesh.geometry.attributes;
  assert.ok(position.count && normal.array.every(Number.isFinite) && color.array.every(Number.isFinite));
  for (let i = 0; i < position.count; i++) {
    assert.ok(Math.hypot(position.getX(i), position.getZ(i)) <= limit);
  }
  return new Box3().setFromObject(mesh);
}

test('three tower sections grow from their own lower edges and match each delivery marker height', () => {
  const tower = makeModel('depot', buildJob);
  const limit = radius('depot', buildJob);
  assert.equal(buildHeight(), buildHeight(0));
  assert.equal(buildHeight(null), buildHeight(0));
  assert.equal(bounds(tower, limit).max.y, 7.5);
  for (let i = 3; i >= 1; i--) {
    const level = tower.getObjectByName('level' + i);
    tower.remove(level);
    const below = bounds(tower, limit), section = bounds(level, limit);
    assert.equal(below.min.y, 0);
    assert.ok(Math.abs(below.max.y - buildHeight(i - 1)) < 1e-6);
    assert.ok(Math.abs(section.min.y - level.position.y) < 1e-6);
    assert.ok(Math.abs(section.min.y - below.max.y) < 1e-6);
    assert.ok(Math.abs(section.max.y - buildHeight(i)) < 1e-6);
  }
});

test('the material pickup fits its clearing and the arrow floats above the load', () => {
  const pile = resourcePile(parts);
  const arrow = pile.getObjectByName('pickup-arrow');
  pile.remove(arrow);
  const load = bounds(pile, 1.1), marker = bounds(arrow, 1.1);
  assert.equal(load.min.y, 0);
  assert.ok(marker.min.y > load.max.y);
  assert.ok(marker.min.x < 0 && marker.max.x > 0 && marker.min.z < 0 && marker.max.z > 0);
});
