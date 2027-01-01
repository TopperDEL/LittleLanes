import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { blank, point } from '../src/map.js';
import { MAX_WATER_POINTS, addWater, waterConflict, waterGap } from '../src/water.js';
import { Shoreline, waterStroke, waterGuide } from '../src/water-tools.js';
import { showcase } from '../src/showcase.js';

test('a straight drag only starts the shore, taps add vertices and closing snaps to the first point', () => {
  const town = blank(), shore = new Shoreline();
  const a = point(2, 0), b = point(6, 0), c = point(4, 5), almost = point(2.2, 0.1);
  const drag = [a, point(3, -0.07), point(4, 0.21), point(5, -0.1), b];
  assert.deepEqual(shore.preview([], b), []);
  assert.deepEqual(shore.preview(drag, b), [a, b]);
  assert.equal(shore.started, false);
  assert.equal(shore.finish(drag, b), null);
  assert.equal(shore.started, true);
  assert.equal(shore.finish([a], a), null);
  assert.deepEqual(shore.preview([], c), [a, b, c]);
  assert.equal(shore.finish([c], point(4.08, 5.11)), null);
  assert.match(shore.tip, /grünen Startpunkt/);
  assert.deepEqual(shore.preview([], almost), [a, b, c]);
  assert.equal(addWater(town, 'lake', shore.finish([almost], almost)), '');
  assert.deepEqual(town.water[0].points, [a, b, c]);
  shore.clear();
  assert.equal(shore.started, false);
});

test('a long sequence of taps stays within the save budget and the green target still closes it', () => {
  const shore = new Shoreline(), town = blank();
  for (let i = 0; i < MAX_WATER_POINTS; i++) {
    const theta = i / MAX_WATER_POINTS * 2 * Math.PI;
    const q = point(14 * Math.cos(theta), 15 * Math.sin(theta));
    assert.equal(shore.finish([q], q), null);
  }
  const extra = point(16, 0), start = point(14, 0);
  assert.equal(shore.finish([extra], extra), null);
  assert.equal(shore.preview([], extra).length, MAX_WATER_POINTS);
  assert.equal(addWater(town, 'lake', shore.finish([start], start)), '');
  assert.equal(town.water[0].points.length, MAX_WATER_POINTS);
});

test('taps can be undone and a failed closure leaves the outline editable', () => {
  const town = blank(), shore = new Shoreline();
  const a = point(0, 0), b = point(5, 5), c = point(0, 5), d = point(5, 0);
  for (const q of [a, a, b, c, d]) assert.equal(shore.finish([q], q), null);
  assert.ok(addWater(town, 'lake', shore.finish([a], a)));
  assert.deepEqual(town, blank());
  shore.undo();
  assert.deepEqual(shore.finish([a], a), [a, b, c]);
  assert.equal(addWater(town, 'lake', shore.finish([a], a)), '');
  shore.undo();
  shore.undo();
  shore.undo();
  assert.equal(shore.started, false);
});

test('a freehand perimeter keeps its corners and closes automatically on release', () => {
  const town = blank(), a = point(2, 0), b = point(6, 0);
  const bank = [a, b, point(5, 6), point(3, 5), point(2, 3)];
  for (const end of [bank.at(-1), point(2.1, 0.01), a]) {
    const shore = new Shoreline();
    assert.deepEqual(shore.preview(bank, end), bank);
    const lake = shore.finish(bank, end);
    assert.deepEqual(lake, bank);
    assert.equal(addWater(town, 'lake', lake), '');
  }
  assert.equal(waterGap(town.water[0], a), 0);
  const river = waterStroke('river', [...bank, a]);
  assert.equal(river.length, 6);
  assert.equal(addWater(town, 'river', river), '');
});

test('one transient mesh previews taps, river bends and a concave lake with either winding', () => {
  const world = new Group(), ui = waterGuide(world);
  const mesh = world.getObjectByName('water-guide');
  const start = world.getObjectByName('shore-start');
  const contour = [point(4, 2), point(6, 4), point(2, 4), point(2, 0), point(6, 0)];
  ui.show('lake', [contour[0], contour[0]]);
  assert.equal(mesh.visible, false);
  ui.show('lake', contour.slice(0, 3), false);
  assert.ok(mesh.visible && !start.visible);
  const { color } = mesh.geometry.attributes;
  assert.ok(color.getX(0) > color.getX(mesh.geometry.drawRange.count - 1));
  for (const [kind, path] of [['lake', contour.slice(0, 2)], ['lake', contour], ['lake', [...contour].reverse()],
    ['river', contour], ['river', Array.from({ length: 171 }, (_, i) => point(i, i % 2))]]) {
    ui.show(kind, path);
    assert.ok(mesh.visible);
    assert.equal(start.visible, kind === 'lake' && path.length >= 3);
    if (start.visible) assert.deepEqual([start.position.x, start.position.z], [path[0].x, path[0].z]);
    const count = mesh.geometry.drawRange.count;
    if (kind === 'lake' && path.length === 2) assert.equal(count, 6);
    assert.ok(count > 0 && count <= mesh.geometry.attributes.position.count);
    assert.equal(count % 3, 0);
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  ui.show('lake', contour);
  ui.hide();
  assert.equal(mesh.visible, false);
  assert.equal(start.visible, false);
  assert.equal(world.children.length, 1);
});

test('the river in the tour reaches both lakes without flooding a road or toy', () => {
  const town = showcase(), [source, river, lake] = town.water;
  assert.deepEqual(town.water.map(w => w.kind), ['lake', 'river', 'lake']);
  assert.equal(waterConflict(town), false);
  assert.equal(waterGap(source, river.points[0]), 0);
  assert.equal(waterGap(lake, river.points.at(-1)), 0);
});
