import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Group } from 'three';
import { appearance } from '../src/appearance.js';
import { breakdownView } from '../src/breakdown-view.js';
import { getawayGeometry } from '../src/chase-view.js';
import { GETAWAY } from '../src/getaway.js';
import { batch } from '../src/land.js';
import { parts } from '../src/models.js';
import { thiefView } from '../src/thief-view.js';

test('skin tones combine independently with varied cuts, hair colours, glasses and outfits', () => {
  const looks = Array.from({ length: 256 }, (_, i) => appearance(i));
  const skins = new Set(looks.map(look => look.skin));
  assert.equal(skins.size, 8);
  assert.equal(new Set(looks.map(({ index, ...look }) => JSON.stringify(look))).size, 256);
  for (const tone of skins) {
    const same = looks.filter(look => look.skin === tone);
    for (const key of ['style', 'hair', 'glasses', 'shirt', 'accent'])
      assert.deepEqual(new Set(same.map(a => a[key])), new Set(looks.map(a => a[key])));
  }
  assert.equal(appearance(-1), appearance(255));
});

function painted(geometry, hex) {
  const rgb = new Color(hex).toArray().map(Math.fround);
  const attr = geometry.attributes.color;
  for (let i = 0; i < attr.count; i++) {
    if (attr.getX(i) === rgb[0] && attr.getY(i) === rgb[1] && attr.getZ(i) === rgb[2]) return true;
  }
  return false;
}

test('the same masked character runs, drives, gets out during a breakdown and returns to the car', () => {
  const world = new Group(), view = thiefView(world, batch, parts);
  const roadside = breakdownView(world, batch, parts), geometry = getawayGeometry(batch, parts);
  const actor = { x: 0, z: 0, yaw: Math.PI, time: 0, distance: 0, moving: true };
  for (let id = -8; id < 0; id++) {
    const look = appearance(id);
    view.show(actor, actor, id);
    const suspect = world.getObjectByName('thief'), cop = world.getObjectByName('officer');
    const head = suspect.getObjectByName('head').geometry;
    assert.ok(painted(cop.getObjectByName('head').geometry, appearance(id + 37).skin));
    assert.ok(painted(cop.getObjectByName('arms').geometry, appearance(id + 37).skin));
    const car = { id, variant: GETAWAY, x: 0, z: 0, yaw: 0 };
    const scene = { car, look: id };
    const driving = geometry(scene, false);
    assert.notEqual(geometry(scene, true), driving);
    assert.notEqual(geometry({ ...scene, prisoner: actor }, false), driving);
    roadside.show([{ ...car, breakdown: { age: 4.7 } }]);
    const driver = world.getObjectByName('driver').getObjectByName('head').geometry;
    for (const mesh of [head, driving, driver]) {
      assert.ok(painted(mesh, look.skin));
      assert.ok(painted(mesh, look.hair));
      assert.ok(painted(mesh, look.accent));
    }
    assert.equal(geometry(scene, false), driving);
    view.show({ ...actor, phase: 'caught', time: 10 }, null, id);
    assert.equal(suspect.getObjectByName('head').geometry, head);
  }
});
