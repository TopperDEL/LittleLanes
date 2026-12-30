import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildMenu, eitherHand } from '../src/menu.js';
import { makeToolbar } from '../src/toolbar.js';
import { variants } from '../src/ui.js';

function setup() {
  const calls = [];
  const state = {
    tool: 'road',
    choices: { car: 0, tree: 0, house: 0 },
    hasSave: true,
    occupied: true,
    size: 35,
    widthCm: 9.5,
    height: 0,
    smaller: true,
    bigger: true,
    lanes: 1,
    direction: 'both',
    selected: false,
    undo: false,
    redo: false,
    locked: false,
    canMove: false,
    depth: { available: false, label: 'Ohne Tiefe', diagnostics: ['Kein Zugriff', 'Test'] },
  };
  const api = {
    state: () => state,
    setTool(id) {
      state.tool = id;
      calls.push(id);
    },
    choose(i) {
      state.choices[state.tool] = i;
    },
    reset(id) {
      calls.push(id);
    },
    cancel() {
      calls.push('cancel');
    },
    lanes() {
      calls.push('lanes');
    },
    direction() {
      calls.push('direction');
    },
    undo() {
      calls.push('undo');
    },
    redo() {
      calls.push('redo');
    },
  };
  const room = Object.assign(state, {
    relocate() {
      calls.push('relocate');
    },
    restore() {
      calls.push('restore');
    },
    setHeight(y) {
      state.height = y;
    },
  });
  const input = {
    swap() {
      calls.push('swap');
    },
  };
  const menu = new BuildMenu(api, room, input, state.depth, () => calls.push('exit'));
  menu.sync();
  return { menu, state, calls };
}

test('direct model selection folds the tray and remembers a different toy in each category', () => {
  const { menu, state } = setup();
  for (const [tool, models] of Object.entries(variants)) {
    menu.choose(tool);
    assert.equal(menu.page, 'models');
    assert.equal(menu.modal, false);
    menu.choose('model:' + (models.length - 1));
    assert.equal(menu.page, 'build');
  }
  menu.choose('car');
  assert.deepEqual(state.choices, { car: 4, tree: 4, house: 6 });
  menu.choose('car');
  assert.equal(menu.page, 'build');
});

test('street options, diagnostics and hand changes keep a pending stroke and selected section', () => {
  const { menu, calls } = setup();
  menu.choose('road');
  assert.equal(menu.page, 'road');
  menu.choose('lanes');
  menu.choose('direction');
  for (const action of ['settings', 'depth', 'info', 'back', 'hand', 'close']) menu.choose(action);
  assert.deepEqual(calls, ['lanes', 'direction', 'swap']);
  menu.choose('edit');
  menu.choose('settings');
  menu.choose('close');
  menu.choose('direction');
  menu.choose('road');
  assert.deepEqual(calls.slice(-3), ['edit', 'direction', 'road']);
});

test('the inactive hand can always reach the hand switch but never confirm or build', () => {
  for (const a of ['settings', 'close', 'back', 'hand']) assert.ok(eitherHand(a));
  for (const a of ['undo', 'empty', 'confirm', 'road', 'model:1', 'floor', undefined])
    assert.ok(!eitherHand(a));
});

test('replacing a town needs a separate confirmation, closing or backing out disarms it', () => {
  const { menu, calls } = setup();
  for (const action of ['empty', 'restore', 'sample', 'exit']) {
    menu.choose('settings');
    if (action !== 'exit') menu.choose('town');
    const page = menu.page;
    menu.choose(action);
    assert.equal(menu.modal, true);
    assert.equal(menu.page, 'confirm');
    menu.choose('back');
    assert.equal(menu.page, page);
    menu.choose(action);
    menu.choose('close');
    menu.choose('confirm');
  }
  assert.deepEqual(calls, []);
  menu.choose('settings');
  menu.choose('town');
  menu.choose('empty');
  menu.choose('confirm');
  assert.deepEqual(calls, ['empty']);
  assert.equal(menu.modal, false);
});

test('tracking loss cancels edits and recovery cancels a stale relocation prompt', () => {
  const { menu, state, calls } = setup();
  menu.choose('empty');
  state.locked = state.canMove = true;
  menu.sync();
  menu.choose('confirm');
  menu.choose('erase');
  menu.choose('relocate');
  state.locked = state.canMove = false;
  menu.sync();
  menu.choose('confirm');
  assert.deepEqual(calls, []);
  state.locked = state.canMove = true;
  menu.sync();
  menu.choose('relocate');
  menu.choose('confirm');
  assert.deepEqual(calls, ['cancel', 'relocate']);
});

// Exercise the same canvas and UV coordinates used by the XR raycaster.
function canvasUI(t) {
  const labels = [];
  const noop = () => {};
  const ctx = {
    clearRect() {
      labels.length = 0;
    },
    fillText(value) {
      labels.push(value);
    },
    beginPath: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    save: noop,
    restore: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    setLineDash: noop,
  };
  const canvas = { getContext: () => ctx };
  globalThis.document = { createElement: () => canvas };
  globalThis.Path2D = class {};
  t.after(() => {
    delete globalThis.document;
    delete globalThis.Path2D;
  });
  const { menu, state } = setup();
  const toolbar = makeToolbar(noop);
  const draw = () => toolbar.paint(state, menu, new Set(), '');
  const hit = (x, y) => toolbar.actionAt({ x: x / canvas.width, y: 1 - y / canvas.height });
  const tap = (x, y) => {
    const action = hit(x, y);
    assert.ok(action, 'Expected a button at ' + [x, y]);
    menu.choose(action);
    draw();
  };
  draw();
  return { hit, tap, draw, state, labels, menu };
}

test('the default bar hides technical controls, consumes disabled areas and passes through clear space', (t) => {
  const { hit, tap, state, labels } = canvasUI(t);
  assert.deepEqual(labels, ['Straße', 'Autos', 'Häuser', 'Bäume', 'Radierer', 'Zurück', 'Zieh eine Straße.']);
  assert.equal(hit(12, 12), undefined);
  assert.equal(hit(1650, 528), null);
  assert.equal(hit(102, 248), 'settings');
  tap(465, 525);
  assert.equal(hit(1070, 180), 'model:2');
  tap(1070, 180);
  assert.equal(state.choices.car, 2);
  assert.equal(hit(1070, 180), undefined);
  tap(791, 525);
  assert.equal(hit(1670, 181), 'model:6');
});

test('floor and live diagnostics are reachable only inside settings, even without depth access', (t) => {
  const { hit, tap, state, labels, menu } = canvasUI(t);
  state.height = 0.7;
  tap(83, 248);
  assert.ok(menu.modal);
  assert.ok(labels.includes('Verdeckung'));
  tap(732, 181);
  tap(577, 190);
  assert.equal(state.height, 0);
  tap(380, 80);
  tap(700, 297);
  assert.equal(hit(586, 197), null);
  tap(910, 430);
  assert.ok(labels.includes('Kein Zugriff'));
  tap(1410, 76);
  assert.ok(!menu.modal);
  assert.ok(!labels.includes('Boden'));
});

test('picking a road section enables lane changes and locked tracking leaves recovery accessible', (t) => {
  const { hit, tap, draw, state } = canvasUI(t);
  tap(137, 507);
  tap(544, 246);
  assert.equal(hit(935, 242), null);
  state.selected = true;
  draw();
  assert.equal(hit(935, 242), 'lanes');
  state.locked = state.canMove = true;
  draw();
  assert.equal(hit(560, 465), 'restore');
  assert.equal(hit(1083, 465), 'relocate');
  assert.equal(hit(935, 242), undefined);
});

test('a repeated pinch at the same position cannot confirm a reset or relocation', (t) => {
  const { hit, tap, draw, state, menu } = canvasUI(t);
  for (const [action, y] of [
    ['restore', 230],
    ['sample', 384],
    ['empty', 561],
  ]) {
    menu.choose('settings');
    menu.choose('town');
    draw();
    tap(1100, y);
    menu.choose(action);
    assert.notEqual(hit(1100, y), 'confirm');
    menu.choose('back');
    assert.equal(menu.page, 'town');
    menu.close();
  }
  state.locked = state.canMove = true;
  draw();
  tap(1100, 472);
  assert.notEqual(hit(1100, 472), 'confirm');
  assert.equal(hit(1100, 600), 'confirm');
});
