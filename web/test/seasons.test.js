import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, DirectionalLight, Matrix4, Vector3 } from 'three';
import { addPath, blank, point } from '../src/map.js';
import { addMeadow } from '../src/meadow.js';
import { landscape } from '../src/land.js';
import { seasonAt, seasonProgress, snowCover, SEASON_SECONDS } from '../src/seasons.js';
import { visibleTown } from '../src/pack-filter.js';
import { Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

test('four seasons share the play clock, with a continuous freeze and thaw', () => {
  for (const [i, season] of ['autumn', 'winter', 'spring', 'summer', 'autumn'].entries()) {
    const start = i * SEASON_SECONDS;
    assert.equal(seasonAt(start), season);
    assert.equal(seasonAt(start + SEASON_SECONDS - 0.001), season);
    assert.equal(seasonProgress(start), 0);
    assert.equal(seasonProgress(start + SEASON_SECONDS / 2), 0.5);
  }
  assert.equal(snowCover(45), 0);
  assert.ok(snowCover(48) > 0 && snowCover(48) < snowCover(56));
  assert.equal(snowCover(90), 1);
  assert.ok(snowCover(91) < 1 && snowCover(91) > snowCover(98));
  assert.equal(snowCover(98), 0);
});

function scene(t) {
  globalThis.document = { createElement: () => ({}) };
  t.after(() => delete globalThis.document);
  const world = new Group();
  const land = landscape(world, new DirectionalLight());
  const get = name => world.getObjectByName(name);
  return { land, get };
}

test('high slopes, summits and hut roofs thaw completely without rebaking the mountain', t => {
  const { land, get } = scene(t), town = blank();
  town.terrain = [{ x: 0, z: 0, r: 7, h: 5 }];
  town.items.push({ type: 'alpine', variant: 1, id: 1, x: 0, z: 0 },
    { type: 'alpine', variant: 2, id: 2, x: 4, z: 0 });
  land.rebuild(town);
  const ground = get('terrain'), details = get('terrain-details');
  const surfaces = ground.parent.children.filter(o => o.material === ground.material);
  assert.ok(surfaces.includes(details) && surfaces.length === 3);
  for (const mesh of surfaces) {
    const { color, position } = mesh.geometry.attributes;
    for (let i = 0; i < color.count; i++) {
      // The white stripe on the waymarker above the summit is real paint.
      if (position.getY(i) <= 7.55) assert.ok(Math.min(color.getX(i), color.getY(i), color.getZ(i)) < 0.6);
    }
  }
  const shader = { uniforms: {}, vertexShader: '#include <color_vertex>' };
  ground.material.onBeforeCompile(shader);
  for (const time of [48, 65, 92, 110, 150, 195]) {
    land.rebuild(town, 0, time);
    assert.equal(shader.uniforms.snowCover.value, snowCover(time));
    assert.ok(surfaces.every(o => o.parent === get('terrain').parent));
  }
});

test('winter reaches a meadow-only town, follows edits while paused and leaves no snow in an empty town', t => {
  const { land, get } = scene(t), town = blank();
  addMeadow(town, [point(32, -40), point(58, -40)]);
  land.rebuild(town, 0, 62);
  const flakes = get('snowfall');
  assert.ok(flakes.visible && flakes.count > 0 && land.materials.includes(flakes.material));
  assert.equal(flakes.position.x, 45);
  assert.equal(flakes.position.z, -40);
  const points = Array.from({ length: flakes.count }, (_, i) => {
    const matrix = new Matrix4();
    flakes.getMatrixAt(i, matrix);
    return new Vector3().setFromMatrixPosition(matrix).add(flakes.position);
  });
  assert.ok(points.some(p => p.x < 32) && points.some(p => p.x > 58));
  assert.ok(points.every(p => p.y > 0 && p.y <= 6));
  const before = flakes.instanceMatrix.array.slice();
  land.rebuild(structuredClone(town));
  assert.deepEqual(flakes.instanceMatrix.array, before);
  land.step(0.1, null, null, 0, 62.1);
  assert.notDeepEqual(flakes.instanceMatrix.array, before);
  addMeadow(town, [point(-1000, 600)]);
  land.rebuild(town);
  assert.ok(flakes.visible && flakes.count <= 1024);
  land.rebuild(blank());
  assert.equal(flakes.visible, false);
  assert.equal(flakes.count, 0);
});

test('the seasons pack alone runs a full year without streets or seasonal toys and survives a trial', t => {
  const { land, get } = scene(t), town = blank();
  addMeadow(town, [point(0, 0)]);
  town.items.push({ type: 'tree', variant: 0, x: 0, z: 0 }, { type: 'tree', variant: 4, x: 2, z: 0 });
  const saved = structuredClone(town);
  const routes = new Services();
  routes.setPackFilter(id => id === 'winter');
  const traffic = new Traffic(town);
  routes.sync(town);
  land.rebuild(town);
  const tick = dt => {
    routes.step(dt, traffic);
    land.step(dt, routes.stops, routes.sites, 0, routes.elapsed, routes);
    assert.equal(routes.stops.size, 0);
  };
  tick(27);
  assert.ok(get('tree-leaves').visible);
  tick(30);
  assert.ok(get('snowfall').visible && get('tree-snow').visible);
  assert.ok(!get('tree-crowns').visible && !get('tree-leaves').visible);
  tick(51);
  assert.ok(!get('snowfall').visible && get('meadow-flowers').visible && get('tree-blossoms').visible);
  land.rebuild(town, 0, 66);
  assert.ok(get('snowfall').visible && !get('meadow-flowers').visible);
  land.rebuild(town, 0, routes.elapsed);
  assert.ok(!get('snowfall').visible && get('meadow-flowers').visible);
  tick(60);
  assert.ok(get('tree-crowns').visible && !get('tree-blossoms').visible);
  tick(36);
  assert.ok(get('tree-leaves').visible);
  assert.deepEqual(town, saved);
});

test('turning seasons off gives permanent summer across edits and loads, then resumes the paused year', t => {
  const { land, get } = scene(t), town = blank(), routes = new Services();
  addMeadow(town, [point(2, 0)]);
  town.items.push({ type: 'tree', variant: 0, x: 0, z: 0 }, { type: 'tree', variant: 1, x: 4, z: 0 },
    { type: 'winter', variant: 2, id: 1, x: 0, z: 5 });
  const saved = structuredClone(town);
  function toggle(enabled) {
    routes.setPackFilter(id => id !== 'winter' || enabled);
    const layout = visibleTown(town, enabled ? [] : ['winter']);
    land.rebuild(layout, 0, routes.elapsed, routes);
    routes.sync(layout);
    return layout;
  }
  function tick(dt) {
    routes.step(dt, { cars: [] });
    land.step(dt, routes.stops, routes.sites, 0, routes.elapsed, routes);
  }
  function summer() {
    assert.equal(land.season, 'summer');
    assert.ok(get('tree-crowns').visible);
    assert.equal(get('meadow').material.color.getHex(), 0x74c24d);
    for (const name of ['tree-snow', 'tree-leaves', 'tree-blossoms', 'snowfall', 'meadow-flowers', 'winter-snowman', 'winter-grill'])
      assert.ok(!get(name)?.visible, name);
  }

  toggle(true);
  tick(30);
  assert.ok(get('tree-leaves').visible);
  tick(27);
  assert.ok(get('snowfall').visible && get('tree-snow').visible && get('winter-snowman'));
  const layout = toggle(false);
  summer();
  for (const dt of [50, 45, 45, 45, 90]) {
    tick(dt);
    summer();
  }
  land.rebuild(structuredClone(layout), 0);
  summer();
  toggle(true);
  assert.equal(routes.seasonTime(), 57);
  assert.ok(get('snowfall').visible && get('winter-snowman'));
  tick(53);
  assert.ok(get('tree-blossoms').visible && get('meadow-flowers').visible);
  toggle(false);
  summer();
  routes.clear();
  land.rebuild(layout, 0, routes.elapsed, routes);
  routes.sync(layout);
  tick(55);
  summer();
  toggle(true);
  assert.equal(land.season, 'autumn');
  assert.deepEqual(town, saved);
});

test('the live scene swaps only the seasonal truck and removes the whole fleet with its depot', t => {
  const { land, get } = scene(t), town = blank(), routes = new Services();
  addPath(town, [point(-10, 0), point(10, 0)]);
  town.items.push({ type: 'depot', id: town.serial++, variant: 6, x: 0, z: 2.6 });
  const traffic = new Traffic(town);
  routes.sync(town, traffic);
  land.showTraffic(traffic);
  routes.nextBreakdown = Infinity; // A breakdown postpones retirement of the seasonal truck.
  const tow = get('car/19');
  assert.ok(tow && get('car/17') && !get('car/18'));
  routes.step(SEASON_SECONDS, traffic);
  land.showTraffic(traffic);
  assert.equal(get('car/19'), tow);
  assert.ok(!get('car/17') && get('car/18'));
  routes.step(SEASON_SECONDS, traffic);
  land.showTraffic(traffic);
  assert.ok(!get('car/17') && !get('car/18'));
  assert.equal(get('car/19'), tow);
  town.items.length = 0;
  routes.sync(town, traffic);
  land.showTraffic(traffic);
  assert.ok(!get('car/19'));
});
