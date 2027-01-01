import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Scene, Vector3 } from 'three';
import { demonstration, tutorialView } from '../src/tutorial-view.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ≠ ' + b);

function setup(t) {
  const scene = new Scene(), content = new Group();
  const toolbar = { mesh: new Group(), target: id => id === 'car' ? new Vector3(0, 0, 0.02) : undefined };
  scene.add(content, toolbar.mesh);
  const view = tutorialView(scene, toolbar, content);
  const demo = scene.getObjectByName('tutorial-demo'), hand = demo.getObjectByName('tutorial-hand');
  const head = new Vector3(0, 1.6, 0), forward = new Vector3(0, 0, -1);
  function show(cue, milliseconds = 0, side = 'right', busy = false) {
    view.update(cue, milliseconds, head, forward, side, busy);
    return hand.position.clone();
  }
  t.after(() => {
    view.dispose();
    assert.equal(scene.getObjectByName('tutorial-demo'), undefined);
    assert.deepEqual(scene.children, [content, toolbar.mesh]);
  });
  return { demo, content, toolbar, hand, show, forward };
}

test('the demo closes before the stroke and opens before returning, while a tap has no travel', () => {
  for (let frame = 0; frame < 500; frame++) {
    const t = frame / 100;
    const { pinch, travel, trace } = demonstration(t, true);
    for (const v of [pinch, travel, trace]) assert.ok(v >= 0 && v <= 1);
    if (travel > 0 && travel < 1) assert.equal(pinch, t < 3 ? 1 : 0);
    assert.equal(demonstration(t, false).travel, 0);
  }
  assert.equal(demonstration(2, true).pinch, 1);
  assert.equal(demonstration(3, true).travel, 1);
  assert.equal(demonstration(4, true).trace, 0);
  assert.deepEqual(demonstration(5, true), demonstration(0, true));
});

test('the first road remains in place when looking at the menu, reverses for the left hand and hides while busy', t => {
  const { show, hand, demo, forward } = setup(t);
  const cue = { gesture: 'road' };
  const initial = show(cue);
  forward.set(1, 0, 0);
  assert.deepEqual(show(cue, 450), initial);
  assert.ok(show(cue, 3000).x > initial.x + 0.45);
  const left = show(cue, 5000, 'left');
  assert.equal(hand.children[0].scale.x, -1);
  assert.ok(show(cue, 8000, 'left').x < left.x - 0.45);
  show(cue, 8300, 'left', true);
  assert.ok(!demo.visible);
  show(cue, 8450);
  assert.ok(demo.visible);
  show(undefined);
  assert.ok(!demo.visible);
});

test('the hand targets actual controls on a movable stand and never points at a missing button', t => {
  const { demo, show, toolbar } = setup(t);
  const start = show({ action: 'car' });
  assert.equal(demo.visible, true);
  toolbar.mesh.position.x += 1;
  near(show({ action: 'car' }).x - start.x, 0.948);
  show({ action: 'model:999' });
  assert.equal(demo.visible, false);
});

test('floor cues follow the scale, height and rotation of the city rather than a fixed training map', t => {
  const { show, content, demo } = setup(t);
  content.position.set(-1.7, 0.85, 0.43);
  content.scale.setScalar(0.06);
  content.rotation.y = Math.PI / 3;
  const street = { a: { x: 2, z: -6 }, b: { x: 18, z: -6 }, width: 2 };
  show({ gesture: 'car', street });
  const marker = demo.children.find(c => c.visible && c.geometry?.type === 'SphereGeometry');
  const position = marker.position.clone();
  const road = content.localToWorld(new Vector3(10, 0, -6));
  near(position.x, road.x);
  near(position.z, road.z);
  near(position.y, road.y + 0.012);
  show({ gesture: 'house', street });
  assert.ok(marker.position.distanceTo(position) > 0.15);
  show({ gesture: 'move', home: { x: -1, z: -8 }, height: 3 });
  near(marker.position.y, 0.85 + 0.06 * 4.35);
  const home = marker.position.clone();
  show({ gesture: 'move', home: { x: -1, z: -8 }, height: 3 }, 3000);
  assert.ok(marker.position.distanceTo(home) > 0.2);
});
