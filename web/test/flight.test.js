import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Vector3 } from 'three';
import { flightPose } from '../src/flight.js';

for (const [variant, period] of [[0, 24], [1, 18]]) {
  const pose = (t) => flightPose(t, variant);
  test(`aircraft ${variant} waits, takes off, banks, lands and stops on the strip`, () => {
    assert.deepEqual(pose(0), { x: 0, y: 0.06, z: 0, yaw: 0, pitch: 0, roll: 0 });
    assert.deepEqual(pose(1), pose(0));
    const stages = new Set();
    for (let frame = 0; frame < period * 60; frame++) {
      const { x, y, z, yaw, pitch, roll } = pose(frame / 60);
      assert.ok(y >= 0.06);
      if (y === 0.06) {
        assert.ok(x === 0 && Math.abs(z) < 3.2 && pitch === 0 && roll === 0);
        if (z > 1) stages.add('takeoff roll');
        if (z < -1) stages.add('landing roll');
      }
      if (z > 4 && pitch < -0.2) stages.add('climb');
      if (y > 3 && roll < -0.3) stages.add(z > 0 ? 'first turn' : 'second turn');
      if (z < -4 && pitch > 0.2) stages.add('descent');
      if (x > 5 && Math.cos(yaw) < -0.99) stages.add('downwind');
    }
    assert.deepEqual([...stages], [
      'takeoff roll', 'climb', 'first turn', 'downwind', 'second turn', 'descent', 'landing roll',
    ]);
    assert.equal(pose(period).yaw, 2 * Math.PI);
    assert.deepEqual(pose(period), pose(period + 1));
  });

  test(`aircraft ${variant} has no position or rotation jumps and faces its travel direction`, () => {
    let prev = pose(0);
    for (let frame = 1; frame <= (period + 2) * 120; frame++) {
      const next = pose(frame / 120);
      const { x, y, z, yaw, pitch, roll } = next;
      const step = new Vector3(x - prev.x, y - prev.y, z - prev.z);
      assert.ok(step.length() < 0.052);
      for (const key of ['yaw', 'pitch', 'roll']) assert.ok(Math.abs(next[key] - prev[key]) < 0.025);
      const nose = new Vector3(0, 0, 1).applyEuler(new Euler(pitch, yaw, roll, 'YXZ'));
      if (step.length() > 0.0001) assert.ok(nose.dot(step.normalize()) > 0.97);
      prev = next;
    }
  });
}
