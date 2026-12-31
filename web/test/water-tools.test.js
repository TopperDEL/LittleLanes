import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { blank, point } from '../src/map.js';
import { addWater, waterConflict, waterGap } from '../src/water.js';
import { waterStroke, waterGuide } from '../src/water-tools.js';
import { showcase } from '../src/showcase.js';

test('a radial stroke with pinch jitter yields a circular lake, a freehand perimeter keeps its corners', () => {
  const town = blank(), a = point(2, 0), b = point(6, 0);
  const circle = waterStroke('lake', [a, point(3, -0.07), point(4, 0.21), point(5, -0.1), b, b]);
  assert.deepEqual(circle, [a, b]);
  assert.equal(addWater(town, 'lake', circle), '');
  const bank = [a, b, point(5, 6), point(3, 5), point(2, 3)];
  const lake = waterStroke('lake', [...bank, point(2.1, 0.01)]);
  assert.deepEqual(lake, bank);
  assert.equal(addWater(town, 'lake', lake), '');
  assert.equal(waterGap(town.water[0], a), 0);
  const river = waterStroke('river', [...bank, a]);
  assert.equal(river.length, 6);
  assert.equal(addWater(town, 'river', river), '');
});

test('one transient mesh previews taps, river bends and a concave lake with either winding', () => {
  const world = new Group(), ui = waterGuide(world);
  const mesh = world.getObjectByName('water-guide');
  const contour = [point(4, 2), point(6, 4), point(2, 4), point(2, 0), point(6, 0)];
  ui.show('lake', [contour[0], contour[0]]);
  assert.equal(mesh.visible, false);
  for (const [kind, path] of [['lake', contour.slice(0, 2)], ['lake', contour], ['lake', [...contour].reverse()],
    ['river', contour], ['river', Array.from({ length: 171 }, (_, i) => point(i, i % 2))]]) {
    ui.show(kind, path);
    assert.ok(mesh.visible);
    const count = mesh.geometry.drawRange.count;
    assert.ok(count > 0 && count <= mesh.geometry.attributes.position.count);
    assert.equal(count % 3, 0);
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  ui.hide();
  assert.equal(mesh.visible, false);
  assert.equal(world.children.length, 1);
});

test('the river in the tour reaches both lakes without flooding a road or toy', () => {
  const town = showcase(), [source, river, lake] = town.water;
  assert.deepEqual(town.water.map(w => w.kind), ['lake', 'river', 'lake']);
  assert.equal(waterConflict(town), false);
  assert.equal(waterGap(source, river.points[0]), 0);
  assert.equal(waterGap(lake, river.points.at(-1)), 0);
});
