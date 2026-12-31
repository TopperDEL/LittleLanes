import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as flush } from 'node:timers/promises';
import { CityAnchors } from '../src/city-anchors.js';

const head = { x: 100, y: 1.7, z: 15 };
const pose = (x = 101) => ({ transform: { position: { x, y: 0, z: 15 } } });
const entries = (...ids) => ids.map((handleId, id) => ({ handleId, id }));

function setup() {
  const session = new EventTarget(), space = new EventTarget();
  const calls = [], tracked = new Map();
  session.visibilityState = 'visible';
  session.restorePersistentAnchor = async id => {
    calls.push(id);
    return { anchorSpace: id };
  };
  const frame = {
    session,
    getViewerPose: () => ({ transform: { position: head } }),
    getPose(id, reference) {
      if (reference !== space) throw Error('Wrong space');
      const value = tracked.get(id);
      if (value instanceof Error) throw value;
      return value;
    },
  };
  return { session, space, frame, calls, tracked, anchors: new CityAnchors(session, space) };
}

test('nearby active anchors are reused without restoring or deleting them', () => {
  const { anchors, frame, calls, tracked } = setup();
  const anchor = { anchorSpace: 'active', delete: () => assert.fail('Deleted active anchor') };
  tracked.set('active', pose());
  anchors.setEntries(entries('home', 'home', null));
  assert.equal(anchors.update(frame, head, anchor, 'home'), true);
  assert.deepEqual(calls, []);
  assert.equal(anchors.here('home'), true);
  assert.equal(anchors.here(null), false);
  assert.equal(anchors.located('home').anchor, anchor);
  const latest = pose(104);
  tracked.set('active', latest);
  assert.equal(anchors.update(frame, head, anchor, 'home'), false);
  assert.equal(anchors.located('home').pose, latest);
  anchors.clear();
  assert.equal(anchors.located('home'), undefined);
});

test('restore only enables recognition with a live nearby anchor and real viewer tracking', async () => {
  const { anchors, frame, session, space, calls, tracked } = setup();
  anchors.setEntries(entries('a', 'a', 'b', undefined));
  anchors.update(frame, head);
  await flush();
  assert.deepEqual(calls, ['a', 'b']);
  assert.equal(anchors.here('a'), false);
  tracked.set('a', pose());
  tracked.set('b', pose(115));
  anchors.update(frame, head);
  assert.equal(anchors.here('a'), true);
  assert.equal(anchors.here('b'), false);
  for (const invalid of [null, { ...pose(), emulatedPosition: true }, new Error('Untracked'), pose(NaN)]) {
    tracked.set('a', invalid);
    anchors.update(frame, head);
    assert.equal(anchors.located('a'), undefined);
  }
  tracked.set('a', pose());
  anchors.update(frame, head);
  assert.equal(anchors.here('a'), true);
  space.dispatchEvent(new Event('reset'));
  assert.equal(anchors.here('a'), false);
  anchors.update(frame, head);
  session.visibilityState = 'hidden';
  session.dispatchEvent(new Event('visibilitychange'));
  assert.equal(anchors.here('a'), false);
  anchors.update(frame, head);
  assert.equal(anchors.here('a'), false);
  session.visibilityState = 'visible';
  frame.getViewerPose = () => ({ emulatedPosition: true });
  anchors.update(frame, head);
  assert.equal(anchors.here('a'), false);
  frame.getViewerPose = () => null;
  anchors.update(frame, head);
  assert.equal(anchors.here('a'), false);
});

test('late lookups cannot populate a reopened chooser or an ended session', async () => {
  const { anchors, frame, session, tracked } = setup();
  const pending = [];
  session.restorePersistentAnchor = () => new Promise(resolve => pending.push(resolve));
  tracked.set('answer', pose());
  for (let i = 0; i < 2; i++) {
    anchors.setEntries(entries('same'));
    anchors.update(frame, head);
  }
  pending[0]({ anchorSpace: 'answer' });
  await flush();
  anchors.update(frame, head);
  assert.equal(anchors.here('same'), false);
  session.dispatchEvent(new Event('end'));
  pending[1]({ anchorSpace: 'answer' });
  await flush();
  anchors.setEntries(entries('same'));
  anchors.update(frame, head);
  assert.equal(anchors.here('same'), false);
  assert.equal(pending.length, 2);
});

test('optional and failed lookups do not block access to other handles', async () => {
  const { anchors, frame, session, tracked } = setup();
  const calls = [];
  delete session.restorePersistentAnchor;
  anchors.setEntries(entries('error', 'missing', 'valid'));
  anchors.update(frame, head);
  assert.equal(anchors.here('error'), false);
  session.restorePersistentAnchor = async id => {
    calls.push(id);
    if (id !== 'valid') throw Error('Unavailable');
    return { anchorSpace: id };
  };
  tracked.set('valid', pose());
  anchors.update(frame, head);
  assert.equal(calls.length, 2);
  await flush();
  anchors.update(frame, head);
  await flush();
  anchors.update(frame, head);
  assert.deepEqual(calls, ['error', 'missing', 'valid']);
  assert.equal(anchors.here('valid'), true);
  assert.equal(anchors.here('error'), false);
});

test('two stalled requests cannot starve the rest of the chooser', async () => {
  const { anchors, frame, session, tracked } = setup();
  const waiting = [];
  session.restorePersistentAnchor = id => id === 'valid'
    ? Promise.resolve({ anchorSpace: id })
    : new Promise(resolve => waiting.push(resolve));
  anchors.setEntries(entries('stalled', 'delayed', 'valid'));
  tracked.set('valid', pose());
  anchors.update(frame, head);
  assert.equal(waiting.length, 2);
  for (const record of anchors.pending) record.started -= 6000;
  anchors.update(frame, head);
  waiting[0]({ anchorSpace: 'valid' });
  await flush();
  anchors.update(frame, head);
  assert.equal(anchors.here('valid'), true);
  assert.equal(anchors.here('stalled'), false);
});
