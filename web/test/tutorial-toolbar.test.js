import test from 'node:test';
import assert from 'node:assert/strict';
import { Raycaster, Vector3 } from 'three';
import { defaultChoices } from '../src/packs.js';
import { makeToolbar } from '../src/toolbar.js';

function setup(t) {
  const sheets = [];
  globalThis.document = {
    createElement() {
      const labels = [];
      sheets.push(labels);
      const ctx = new Proxy({
        clearRect() { labels.length = 0; },
        fillText(text) { labels.push(text); },
      }, { get: (target, key) => target[key] ?? (() => {}) });
      return { getContext: () => ctx };
    },
  };
  globalThis.Path2D = class {};
  const toolbar = makeToolbar();
  t.after(() => {
    toolbar.dispose();
    delete globalThis.document;
    delete globalThis.Path2D;
  });
  const state = { tool: 'road', roadMode: 'plain', depth: { label: 'Standard' }, choices: defaultChoices() };
  const menu = { tab: 0, input: { preferred: 'right' } };
  const draw = (page, hover, hint = '') => {
    menu.page = page;
    menu.modal = !['build', 'road', 'models'].includes(page);
    toolbar.paint(state, menu, new Set([hover]), hint);
  };
  // Exercise targeting after the stand moves and swivels.
  toolbar.mesh.position.set(-1.3, 1, -2);
  toolbar.mesh.rotation.set(-0.15, 0.6, 0);
  function check(...actions) {
    for (const action of actions) {
      const local = toolbar.target(action);
      assert.ok(local, action);
      const surface = toolbar.mesh.localToWorld(local);
      const origin = toolbar.mesh.localToWorld(new Vector3(0, 0, 1.5));
      const ray = new Raycaster(origin, surface.sub(origin).normalize());
      assert.equal(toolbar.hit(ray)?.action, action);
    }
  }
  return { sheets, state, draw, check, toolbar };
}

test('the welcome card offers a genuine choice and settings allow replay only when unlocked', t => {
  const { toolbar, draw, check, state, sheets } = setup(t);
  draw('tutorial');
  check('tutorial:start', 'tutorial:skip');
  assert.match(sheets[0].join(' '), /Pinch.*Auslöser.*Selbst bauen.*Tutorial starten/);
  assert.equal(toolbar.target('road'), undefined);
  const start = toolbar.target('tutorial:start');
  draw('tutorial', 'tutorial:start');
  assert.deepEqual(toolbar.target('tutorial:start'), start);
  draw('settings');
  check('tutorial:offer', 'exit', 'hand:left', 'hand:right');
  assert.equal(toolbar.target('tutorial:start'), undefined);
  state.locked = true;
  draw('settings');
  assert.equal(toolbar.target('tutorial:offer'), undefined);
  check('exit', 'hand:left', 'hand:right');
  assert.equal(sheets.length, 1);
});

test('the hand and the real ray agree on controls including filtered model and road palettes', t => {
  const { draw, state, check, toolbar, sheets } = setup(t);
  state.tutorial = { step: 2, total: 4, title: 'Dein erstes Auto', instruction: 'Tippe auf „Verkehr“.', action: 'car' };
  draw('build');
  check('tutorial:stop', 'car', 'house', 'move');
  assert.ok(!sheets[0].join(' ').includes('Straße ziehen'));
  draw('build', null, 'Kein Platz.');
  assert.ok(sheets[0].includes('Kein Platz.'));
  state.tool = 'car';
  state.tutorial.action = 'model:0';
  draw('models');
  check('tutorial:stop', 'tab:0', 'model:0', 'house');
  const tab = toolbar.target('tab:0');
  state.disabledPacks = ['aviation', 'railway', 'harbor'];
  draw('models', 'tab:0');
  check('tutorial:stop', 'tab:0', 'model:0');
  assert.notDeepEqual(toolbar.target('tab:0'), tab);
  state.redo = true;
  state.tool = 'road';
  draw('road');
  check('tutorial:stop', 'redo', 'mode:plain');
  assert.equal(toolbar.target('model:0'), undefined);
  assert.equal(toolbar.target('mode:rail'), undefined);
});

test('the instruction updates within a step and the banner hides for dialogs, recovery and free play', t => {
  const { draw, state, check, sheets, toolbar } = setup(t);
  const guide = state.tutorial = { step: 4, total: 4, title: 'Das Haus versetzen',
    instruction: 'Ziele auf das Haus. Mit Pinch greifen, verschieben und loslassen.' };
  draw('build');
  assert.equal(sheets[1].join(' '), '4 / 4 Das Haus versetzen ' + guide.instruction + ' Beenden');
  const banner = toolbar.mesh.children.at(-1);
  const version = banner.material.map.version;
  draw('build');
  assert.equal(banner.material.map.version, version);
  guide.instruction = 'Ziehe es zur Seite.';
  draw('build');
  assert.ok(sheets[1].includes(guide.instruction));
  guide.done = true;
  draw('build');
  assert.ok(sheets[1].includes('Weiterbauen'));
  check('tutorial:stop');
  draw('settings');
  assert.equal(banner.visible, false);
  assert.equal(toolbar.target('tutorial:stop'), undefined);
  state.locked = true;
  draw('build');
  assert.equal(toolbar.target('tutorial:stop'), undefined);
  state.locked = false;
  draw('build');
  assert.equal(banner.visible, true);
  state.tutorial = null;
  draw('build');
  assert.equal(banner.visible, false);
  assert.equal(toolbar.target('tutorial:stop'), undefined);
  assert.match(sheets[0].join(' '), /Straße ziehen/);
});
