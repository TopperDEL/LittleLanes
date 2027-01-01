import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Matrix4, Vector3 } from 'three';
import { alpineLife } from '../src/alpine.js';
import { balloonView } from '../src/balloons.js';
import { brushDig, digView } from '../src/dig.js';
import { harborView } from '../src/harbor-view.js';
import { batch } from '../src/land.js';
import { addPath, blank, point } from '../src/map.js';
import { parts } from '../src/models.js';
import { musicView, planNote } from '../src/music.js';
import { winterView } from '../src/winter.js';

const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-5, x + ' should equal ' + y);
function placed(builder, type, variants) {
  const town = blank(), world = new Group(), view = builder(world, batch, parts);
  town.items = variants.map((variant, i) => ({ type, variant, id: town.serial++, x: 8 * i, z: 0, yaw: 0 }));
  town.terrain = town.items.map(({ x, z }, i) => ({ x, z, r: 4, h: i + 2 }));
  const saved = structuredClone(town);
  view.sync(town);
  assert.deepEqual(town, saved);
  const mesh = name => world.getObjectByName(name);
  function height(name, index = 0, localY = 0) {
    const m = new Matrix4();
    assert.ok(mesh(name)?.count > index, name);
    mesh(name).getMatrixAt(index, m);
    return new Vector3(0, localY, 0).applyMatrix4(m).y;
  }
  return { town, mesh, height, ...view };
}

test('balloon pad, wind vane, flight and falling parcel track different ground levels', () => {
  const { height, step } = placed(balloonView, 'balloon', [0, 3, 4]);
  close(height('balloon-pad'), 2);
  close(height('balloon-post'), 2.091);
  close(height('balloon-mat'), 3);
  close(height('balloon-pole'), 4);
  step(5);
  assert.ok(height('balloon-post') > 7);
  step(7);
  close(height('balloon-parcel'), 3.119);
  close(height('balloon-vane'), 4);
  step(8);
  close(height('balloon-post'), 2.091);
});

test('brush and fossil move from the raised field to the higher museum', () => {
  const { town, mesh, step, sync } = placed(digView, 'dig', [0, 2]);
  const before = mesh('dig-sites');
  town.terrain[0].h = 1;
  sync(town);
  assert.notEqual(mesh('dig-sites'), before);
  brushDig(town, town.items[0]);
  sync(town);
  close(mesh('brush').position.y, 1.286);
  step(1.239);
  assert.ok(Math.abs(mesh('find').position.y - 4.286) < 0.02);
});

test('winter animation stays on the hill and follows terrain repaints', () => {
  const { town, height, step, sync } = placed(winterView, 'winter', [0, 1, 2, 3]);
  step(1, undefined, 53);
  const parts = ['hill', 'sled', 'rider', 'slat'].map(name => 'winter-' + name);
  const start = parts.map(name => height(name));
  town.terrain[0].h = 4;
  sync(town);
  parts.forEach((name, i) => close(height(name), start[i] + 2));
  close(height('winter-cabin'), 3);
  close(height('winter-snowman'), 4);
  close(height('winter-lights'), 5);
});

test('raised crane reaches the ship at water level and its chain always ends at the hook', () => {
  const { town, height, step } = placed(harborView, 'harbor', [2, 3]);
  close(height('beacon'), 3 + 2.351);
  close(height('craneHead'), 2);
  const ship = { x: 3, z: 0, yaw: 0, loaded: true, crane: town.items[0] };
  for (const loading of [0.29, 0.35, 0.6]) {
    step([], [{ ...ship, loading }]);
    close(height('hook'), height('chain', 0, -1));
    if (loading === 0.29) {
      close(height('hook'), 0.864);
      close(height('containers'), 0);
    }
  }
});

test('music bell and its flash stay on the raised tower, leaving the road at its original level', () => {
  const { town, height, sync, step } = placed(musicView, 'music', [5]);
  addPath(town, [point(-10, -5), point(10, -5)]);
  town.notes = [planNote(town, point(0, -5), 1)];
  sync(town);
  const car = { id: 45, variant: 1, x: -0.2, z: -5.42 };
  step([car], 0);
  step([{ ...car, x: 0.2 }], 0.2, () => {});
  close(height('bells'), 2 + 2.209);
  close(height('keys'), 2 + 1.327);
  close(height('keys', 1), 0.021);
});

test('rescue helicopter returns the hiker to the raised helipad', () => {
  const { mesh, step } = placed(alpineLife, 'alpine', [0, 1]);
  const helicopter = mesh('helicopter'), hiker = mesh('hiker');
  close(helicopter.position.y, 2.1);
  close(hiker.position.y, 3 + 2.55);
  for (let i = 0; i < 1800 && hiker.visible; i++) {
    step(1 / 60);
    assert.ok(hiker.position.y >= 2.1 - 1e-5);
  }
  assert.equal(hiker.visible, false);
  close(helicopter.position.y, 2.1);
});
