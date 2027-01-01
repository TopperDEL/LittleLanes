import test from 'node:test';
import assert from 'node:assert/strict';
import { packs } from '../src/packs.js';
import { packGuide } from '../src/pack-guide.js';

const tabs = Object.values(packs).flat().filter(tab => !['base', 'water'].includes(tab.id));

test('the guide lists every expansion once in build order, excluding the base game and water tools', () => {
  const ids = [...new Set(tabs.map(tab => tab.id))];
  assert.equal(ids.length, 20);
  assert.deepEqual(Object.keys(packGuide), ids);
  assert.equal(new Set(Object.values(packGuide).map(entry => entry.title)).size, ids.length);
});

test('the guide uses the menu names and includes both tabs of each multi-tab pack', () => {
  for (const { id, title } of tabs) {
    const guide = packGuide[id];
    if (tabs.filter(tab => tab.id === id).length === 1) assert.equal(guide.title, title);
    else assert.ok([guide.title, guide.content, guide.how].some(text => text.includes(title)), title);
  }
});

test('each expansion has compact, distinct text for its contents and how to play', () => {
  for (const [id, guide] of Object.entries(packGuide)) {
    assert.notEqual(guide.content, guide.how);
    for (const [field, max] of Object.entries({ title: 18, content: 125, how: 175 })) {
      const text = guide[field];
      assert.equal(typeof text, 'string', id + '.' + field);
      assert.equal(text, text.trim());
      assert.ok(text.length > 0 && text.length <= max, id + '.' + field + ' length ' + text.length);
      assert.doesNotMatch(text, /[\r\n]/);
    }
  }
});
