import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Vector3, Quaternion } from 'three';
import { roomLight } from '../src/light.js';

const makeSession = () =>
  Object.assign(new EventTarget(), {
    enabledFeatures: ['light-estimation'],
    requestLightProbe: async () => ({ probeSpace: {} }),
  });

test('room light rotates from the probe into the town frame and survives brief gaps', async () => {
  const session = makeSession();
  const content = new Group();
  content.rotation.y = Math.PI / 2;
  const calls = [];
  const update = roomLight(session, {}, content, (direction, weight) =>
    calls.push([direction?.clone() ?? null, weight]),
  );
  await Promise.resolve();
  const frame = {
    getLightEstimate: () => ({
      primaryLightIntensity: { x: 1, y: 2, z: 3 },
      primaryLightDirection: new Vector3(1, 1, 0),
    }),
    getPose: () => ({
      transform: { orientation: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2) },
    }),
  };
  assert.equal(update(frame, 0), 'Raumlicht');
  assert.ok(calls[0][0].distanceTo(new Vector3(-1, 1, 0).normalize()) < 1e-6);
  assert.ok(calls[0][1] > 0 && calls[0][1] < 1);
  frame.getLightEstimate = () => null;
  assert.equal(update(frame, 500), 'Raumlicht');
  assert.equal(calls.length, 1);
  assert.equal(update(frame, 1600), 'Standard');
  assert.equal(calls[1][0], null);
  session.dispatchEvent(new Event('end'));
  assert.deepEqual(calls.at(-1), [null, 1]);
});

test('unsupported and denied light probes leave the default shadows intact', async () => {
  for (const session of [
    new EventTarget(),
    Object.assign(makeSession(), {
      requestLightProbe: async () => {
        throw Error('denied');
      },
    }),
  ]) {
    const update = roomLight(session, {}, new Group(), () => assert.fail());
    await Promise.resolve();
    assert.equal(update({}, 100), 'Standard');
  }
});

test('ignore fallback direction without intensity and samples below the floor', async () => {
  const update = roomLight(makeSession(), {}, new Group(), (direction) => assert.equal(direction, null));
  await Promise.resolve();
  for (const [power, y] of [
    [0, 1],
    [1, -1],
    [1, NaN],
  ]) {
    assert.equal(
      update(
        {
          getPose: () => ({ transform: { orientation: new Quaternion() } }),
          getLightEstimate: () => ({
            primaryLightDirection: { x: 0, y, z: 0 },
            primaryLightIntensity: { x: power, y: power, z: power },
          }),
        },
        50,
      ),
      'Standard',
    );
  }
});
