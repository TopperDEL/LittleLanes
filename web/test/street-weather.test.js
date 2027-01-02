import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, DirectionalLight, ShaderLib } from 'three';
import { landscape } from '../src/land.js';
import { addPath, addStructure, blank, point } from '../src/map.js';
import { resized } from '../src/scale.js';
import { StreetTracks, refillSeconds } from '../src/street-events.js';
import { Services } from '../src/services.js';
import { Traffic } from '../src/traffic.js';

function setup(t, town) {
  const ctx = new Proxy({}, { get: () => () => {} });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => delete globalThis.document);
  const world = new Group(), land = landscape(world, new DirectionalLight());
  const routes = new Services({ spontaneous: false });
  const traffic = new Traffic(town, town.cars);
  routes.sync(town, traffic);
  land.rebuild(town, 0, routes.elapsed, routes);
  const roads = world.children.find(o => o.material?.map?.isCanvasTexture);
  const shader = { ...ShaderLib.basic, uniforms: {} };
  roads.material.onBeforeCompile(shader);
  const { streetCover, streetTracks, streetClock } = shader.uniforms;

  // Interpolate the same UVs as the GPU on the road tile under the car.
  function remaining(x, z, channel = 0) {
    const { position: p, trackUv: uv } = roads.geometry.attributes;
    const { data, width, height } = streetTracks.value.image;
    for (let i = 0; i < p.count; i += 4) {
      const dx = (x - p.getX(i)) / (p.getX(i + 2) - p.getX(i));
      const dz = (z - p.getZ(i)) / (p.getZ(i + 2) - p.getZ(i));
      if (dx < 0 || dx > 1 || dz < 0 || dz > 1) continue;
      const col = Math.floor(width * (uv.getX(i) + dx * (uv.getX(i + 2) - uv.getX(i))));
      const row = Math.floor(height * (uv.getY(i) + dz * (uv.getY(i + 2) - uv.getY(i))));
      return Math.max(0, data[(row * width + col) * 4 + channel] / 4 - streetClock.value);
    }
    assert.fail('Missing road tile');
  }
  return { land, world, routes, traffic, streetCover, remaining, streetTracks };
}

test('only the active crew clears its actual lane, even beyond the last dispatch waypoint', t => {
  const town = blank();
  addPath(town, [point(0, 0), point(140, 0)]);
  addPath(town, [point(8000, 4), point(8020, 4)]);
  town.items.push({ type: 'depot', id: town.serial++, variant: 6, x: 8001, z: 6.6 });
  town.cars.push({ id: town.serial++, variant: 1, x: 12, z: -0.42 });
  const { land, routes, traffic, streetCover, remaining, streetTracks } = setup(t, town);
  assert.ok(routes.streetEvents.every(job => job.x < 150));
  assert.ok(traffic.cars.some(c => c.variant === 17));
  routes.elapsed = 10;
  for (let i = 0; i < 60; i++) {
    traffic.update(0.1);
    routes.step(0.1, traffic);
    land.step(0.1, routes.stops, routes.sites, traffic.time, routes.elapsed, routes);
  }
  assert.equal(streetCover.value, -1);
  assert.equal(remaining(12, -0.42), 0);
  assert.ok(remaining(8002, 4.42) < remaining(8007, 4.42));
  for (let x = 8002; x < 8009; x += 0.1) {
    assert.ok(remaining(x, 4.42) > 0);
    assert.equal(remaining(x, 3.58), 0);
  }
  const last = remaining(8006, 4.42), version = streetTracks.value.version;
  land.showTraffic(traffic);
  assert.equal(remaining(8006, 4.42), last);
  routes.step(3, traffic);
  land.step(3, routes.stops, routes.sites, 0, routes.elapsed, routes);
  assert.equal(streetTracks.value.version, version);
  assert.equal(remaining(8006, 4.42), last - 3);
  land.rebuild(town, 0, routes.elapsed + refillSeconds, routes);
  assert.equal(remaining(8006, 4.42), 0);
});

test('winter tracks separate decks and survive a paused edit, resize and trial', t => {
  const town = blank();
  addPath(town, [point(0, 4), point(16, 4)]);
  assert.equal(addStructure(town, point(8, -6), point(8, 14), { structure: 'bridge' }), '');
  const { land, world, routes, streetCover, remaining } = setup(t, town);
  const deck = world.getObjectByName('structures');
  const { trackUv } = deck.geometry.attributes;
  assert.ok(trackUv.array.every(Number.isFinite));
  assert.ok(trackUv.array.some((v, i) => i % 2 === 0 && v > 0), 'bridge deck');
  assert.ok(trackUv.array.some(v => v < 0), 'railings and supports');
  const shader = { ...ShaderLib.lambert, uniforms: {} };
  deck.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.streetCover, streetCover);
  const plough = { variant: 18, x: 8, z: 4.42, height: 1.7 };
  routes.elapsed = 57;
  routes.tracks.update(routes.elapsed, [plough, { ...plough, x: 3, height: 0 }]);
  land.rebuild(town, 0, routes.elapsed, routes);
  assert.equal(streetCover.value, 1);
  assert.equal(remaining(8, 4.42, 1), refillSeconds);
  assert.equal(remaining(8, 4.42), 0);
  assert.equal(remaining(3, 4.42), refillSeconds);
  assert.equal(remaining(3, 4.42, 1), 0);
  const trial = new Services();
  land.rebuild(town, 0, 57, trial);
  assert.equal(remaining(3, 4.42), 0);
  land.rebuild(resized(town, -10), 0, 57, routes);
  assert.equal(remaining(6, 8.84), refillSeconds);
  assert.equal(remaining(3, 4.42), 0);
  routes.clear();
  land.rebuild(town, 0, 57, routes);
  assert.equal(remaining(3, 4.42), 0);
});

test('trails stop at teleports, parking, ferries and tunnels and never reappear in another season', () => {
  const tracks = new StreetTracks(), car = { variant: 17, x: 1, z: 0 };
  tracks.update(20, [car]);
  car.x = 5;
  tracks.update(21, [car]);
  for (const flags of [{ hidden: true }, { parking: 0 }, { ferry: 0 }, { variant: 3 }, { variant: 18 }])
    tracks.update(21.1, [{ ...car, ...flags, x: 6 }]);
  assert.deepEqual(tracks.samples.map(p => p.x), [1, 5]);
  tracks.update(34, [car]);
  assert.equal(tracks.samples.length, 0);
  tracks.update(44, [{ ...car }]);
  tracks.update(45, [car]);
  assert.equal(tracks.samples.length, 0);
  tracks.update(89, [{ ...car, variant: 18 }]);
  tracks.update(90, []);
  assert.equal(tracks.samples.length, 1);
  tracks.update(99, []);
  assert.equal(tracks.samples.length, 0);
});
