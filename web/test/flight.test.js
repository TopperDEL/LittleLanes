import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Vector3 } from 'three';
import { flightDuration, flightPose, transferDuration, transferPose } from '../src/flight.js';

// Compare motion in metres per frame, even when the toy town changes size.
function checkStep(prev, next, unit) {
  assert.ok(next.scale >= 0 && next.scale <= 1);
  assert.ok(Math.abs(next.scale - prev.scale) < 0.025);
  if (!next.scale && !prev.scale) return;
  const { x, y, z, yaw, pitch, roll } = next;
  const step = new Vector3(x - prev.x, y - prev.y, z - prev.z).multiplyScalar(unit);
  assert.ok(step.length() < 0.023);
  for (const key of ['yaw', 'pitch', 'roll']) assert.ok(Math.abs(next[key] - prev[key]) < 0.035);
  const nose = new Vector3(0, 0, 1).applyEuler(new Euler(pitch, yaw, roll, 'YXZ'));
  if (step.length() > 1e-7) assert.ok(nose.dot(step.normalize()) > 0.98);
}

for (const variant of [0, 1]) {
  const period = flightDuration(variant);
  test(`aircraft ${variant} leaves the room and approaches from the other end only after disappearing`, () => {
    const parked = { x: 0, y: 0.06, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 };
    assert.deepEqual(flightPose(1, variant), parked);
    assert.deepEqual(flightPose(period, variant), parked);
    assert.deepEqual(flightPose(7, variant), flightPose(7, variant, 8, 0.04375));
    for (const [unit, length] of [[0.025, 5], [0.04375, 8], [0.125, 5], [0.125, 18]]) {
      const pose = t => flightPose(t, variant, length, unit);
      const phases = new Set();
      let prev = pose(0);
      for (let frame = 1; frame <= period * 60; frame++) {
        const next = pose(frame / 60);
        checkStep(prev, next, unit);
        const { x, y, z, pitch, roll, scale } = next;
        const height = (y - 0.06) * unit;
        const beyond = (Math.abs(z) - length / 2) * unit;
        assert.ok(height >= 0 && height <= 1.4 && beyond <= 3.61 && Math.abs(x) * unit <= 1);
        if (beyond >= 4 * unit) assert.ok(y >= 3, 'clear trees beyond the reserved approach');
        if (height < 0.6) assert.ok(x === 0 && roll === 0);
        if (y === 0.06) {
          assert.ok(Math.abs(z) <= length / 4 && pitch === 0);
          if (Math.abs(z) > length / 5) phases.add(z > 0 ? 'accelerate' : 'brake');
        }
        if (pitch < -0.2) phases.add('climb');
        if (Math.abs(roll) > 0.2) phases.add(z > 0 ? 'bank out' : 'bank in');
        if (scale < 1) assert.ok(height >= 1 && beyond > 2.5);
        if (!scale) {
          assert.ok(beyond >= 3);
          phases.add('away');
        }
        if (pitch > 0.2) phases.add('descend');
        if (frame >= 0.41 * period * 60 && frame <= 0.59 * period * 60) assert.equal(scale, 0);
        if (next.scale || prev.scale) assert.ok(z >= prev.z);
        prev = next;
      }
      assert.deepEqual([...phases], ['accelerate', 'climb', 'bank out', 'away', 'bank in', 'descend', 'brake']);
    }
  });

  test(`aircraft ${variant} flies directly between nearby, opposing, crossing and aligned strips`, () => {
    for (const unit of [0.025, 0.04375, 0.125]) {
      const from = { x: -7, z: 3, yaw: Math.PI / 2, length: 18 };
      for (const to of [
        { x: -7, z: 7, yaw: Math.PI / 2, length: 8 },
        { x: 4, z: -11, yaw: -Math.PI / 2, length: 16 },
        { x: 19, z: 22, yaw: -0.8 },
        { x: -7 + 4.1 / unit + 11.5, z: 3, yaw: Math.PI / 2, length: 5 },
      ]) {
        const duration = transferDuration(variant, from, to, unit);
        const pose = t => transferPose(t, variant, from, to, unit);
        const frames = Math.ceil(60 * duration);
        let prev = pose(0), highest = 0;
        const stages = new Set();
        for (let i = 0; i <= frames; i++) {
          const next = pose(i / frames);
          checkStep(prev, next, unit);
          const { x, y, z, yaw, pitch, scale } = next;
          assert.equal(scale, 1);
          const height = (y - 0.06) * unit;
          assert.ok(height >= 0 && height <= 1.4);
          highest = Math.max(highest, height);
          if (height < 0.6) {
            const departure = i < frames / 2;
            const strip = departure ? from : to;
            const dx = x - strip.x, dz = z - strip.z;
            assert.ok(Math.abs(Math.cos(strip.yaw - yaw) - 1) < 1e-8);
            assert.ok(Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) < 1e-8);
            const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
            if (i === 0 || i === frames) assert.ok(Math.abs(along) < 1e-8);
            if (y === 0.06 && Math.abs(along) > 0.5) {
              assert.ok(Math.abs(along) <= (strip.length ?? 8) / 4);
              stages.add(along > 0 ? 'accelerate' : 'brake');
            }
          }
          if (pitch < -0.2) stages.add('climb');
          if (pitch > 0.2) stages.add('descend');
          prev = next;
        }
        assert.ok(highest >= 1);
        assert.deepEqual([...stages], ['accelerate', 'climb', 'descend', 'brake']);
      }
    }
  });
}
