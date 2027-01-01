import test from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { pickToy, rotatable, turnGuide } from '../src/placement.js';
import { point as p } from '../src/map.js';

test('free objects rotate, line tools, rolling stock and two-step operations keep their gestures', () => {
  for (const choice of [['house', 0], ['tree', 2], ['depot', 0], ['rail', 2], ['rail', 5], ['harbor', 2],
    ['alpine', 2], ['music', 5], ['parking', 1], ['dig', 2]]) assert.ok(rotatable(choice));
  for (const choice of [undefined, ['car', 0], ['water', 0], ['rail', 0], ['rail', 3], ['rail', 4],
    ['fence', 0], ['lightPost', 0], ['terrain', 0], ['meadow', 0], ['parking', 0], ['airfield', 0], ['music', 2],
    ['harbor', 0], ['harbor', 1], ['alpine', 3], ['dig', 1]]) assert.ok(!rotatable(choice));
});

test('the arrow follows the pinned elevated model throughout the turn and hides on release', () => {
  const world = new Group(), model = new Group(), guide = turnGuide(world);
  const ring = world.getObjectByName('turn-guide');
  assert.equal(ring.visible, false);
  model.position.set(1, 3, 5);
  for (const angle of [-Math.PI, -0.51, 0, 1.21, Math.PI]) {
    model.rotation.y = angle;
    guide.show(model, 'house', 1);
    assert.equal(ring.visible, true);
    assert.ok(ring.position.equals(model.position));
    assert.equal(ring.rotation.y, angle);
  }
  guide.hide();
  assert.equal(ring.visible, false);
});

test('the eraser favours the nearest centre, breaking ties in reverse placement order', () => {
  const first = { type: 'house', variant: 0, ...p(0, 0) };
  const toys = [first, { ...first, x: 0.7 }, { ...first, variant: 1 }, { id: 8, type: 'animal', ...p(0, 0) }];
  const live = new Map([[8, p(5, 5)]]);
  assert.equal(pickToy(toys, live, p(0, 0)), 2);
  assert.equal(pickToy(toys, live, p(0.65, 0)), 1);
  assert.equal(pickToy(toys, live, p(5, 5)), 3);
  assert.equal(pickToy(toys, live, p(15, 15)), -1);
});
