import test from 'node:test';
import assert from 'node:assert/strict';
import { siteFor } from '../src/site.js';

test('live cities and each preview have separate saves and copy the correct headset link', () => {
  const live = siteFor(new URL('https://little-lanes.com/?view=1'));
  const preview = siteFor(new URL('https://little-lanes.com/test/pr-24/index.html?build=abc'));
  const other = siteFor(new URL('https://little-lanes.com/test/pr-25/'));
  assert.equal(live.autosave, 'littlelanes-xr-v1');
  assert.equal(live.cities, 'littlelanes-city-v1:');
  assert.equal(live.url, 'https://little-lanes.com/');
  assert.equal(preview.url, 'https://little-lanes.com/test/pr-24/');
  for (const key of ['cities', 'autosave']) assert.equal(new Set([live[key], preview[key], other[key]]).size, 3);
});
