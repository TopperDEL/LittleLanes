import test from 'node:test';
import assert from 'node:assert/strict';
import { drawCityKeyboard, typeCityName } from '../src/city-keyboard.js';

function keyboard(state) {
  const keys = new Map(), labels = [];
  const button = (action, x, y, w, h, color, enabled = true) => {
    assert.ok(x >= 100 && y >= 4 && x + w <= 1700 && y + h <= 714, action);
    for (const key of keys.values())
      assert.ok(x >= key.x + key.w || x + w <= key.x || y >= key.y + key.h || y + h <= key.y, action);
    keys.set(action, { x, y, w, h, enabled });
  };
  const label = (action, title, x, y, w, color, enabled) => button(action, x, y, w, 106, color, enabled);
  drawCityKeyboard({ panel() {}, text: value => labels.push(value), button, label }, state);
  return { keys, labels };
}

test('German letters, spaces, shift and digits compose a name', () => {
  const state = { name: '' };
  for (const key of 'groß öl') assert.ok(typeCityName(state, 'key:' + key));
  typeCityName(state, 'numbers');
  typeCityName(state, 'key:-');
  typeCityName(state, 'key:2');
  typeCityName(state, 'numbers');
  typeCityName(state, 'shift');
  typeCityName(state, 'key:ü');
  assert.equal(state.name, 'Groß Öl-2Ü');
  assert.equal(state.numbers, false);
  assert.equal(state.shift, false);
  assert.equal(typeCityName(state, 'saveName'), false);
  assert.equal(typeCityName(state, 'back'), false);
  assert.equal(typeCityName(state, 'key:unknown'), false);
});

test('limit and backspace count a visible symbol once and leave the name editable', () => {
  const state = { name: '🏘️' + 'a'.repeat(23) };
  typeCityName(state, 'key:b');
  assert.equal(state.name, '🏘️' + 'a'.repeat(23));
  assert.ok(state.error);
  typeCityName(state, 'eraseChar');
  assert.equal(state.error, '');
  typeCityName(state, 'key:c');
  assert.ok(state.name.endsWith('c'));
  for (let i = 0; i < 24; i++) typeCityName(state, 'eraseChar');
  assert.equal(state.name, '');
  assert.equal(state.shift, true);
});

test('keyboard draws disjoint targets, disables empty saves and exposes numbers and punctuation', () => {
  const state = { name: '' };
  const first = keyboard(state);
  assert.equal(first.keys.get('saveName').enabled, false);
  assert.equal(first.keys.get('eraseChar').enabled, false);
  for (const key of 'abcdefghijklmnopqrstuvwxyzäöüß ') assert.ok(first.keys.has('key:' + key));
  assert.ok(first.labels.includes('Ö'));
  typeCityName(state, 'key: ');
  typeCityName(state, 'key:a');
  typeCityName(state, 'key: ');
  typeCityName(state, 'key: ');
  assert.equal(state.name, 'A ');
  typeCityName(state, 'numbers');
  const second = keyboard(state);
  for (const key of '0123456789-.,') assert.ok(second.keys.has('key:' + key));
  for (const action of ['numbers', 'eraseChar', 'back', 'saveName']) assert.ok(second.keys.get(action).enabled);
});
