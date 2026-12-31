import { Raycaster, Vector3 } from 'three';
import test from 'node:test';
import assert from 'node:assert/strict';
import { BuildMenu } from '../src/menu.js';
import { makeToolbar } from '../src/toolbar.js';
import { packs } from '../src/packs.js';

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
    previewSample(testPacks) {
      state.demo = testPacks;
      calls.push(testPacks ? 'tour' : 'preview');
    },
    placeSample() {
      return state.demo ? 'trial' : true;
    },
    pauseTrial() {
      calls.push('pauseTrial');
    },
    scaleSample(step) {
      calls.push(step);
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
  const menu = new BuildMenu(api, room, state.depth, () => calls.push('exit'));
  menu.sync();
  return { menu, state, calls };
}

test('direct model selection folds the tray and remembers a different toy in each category', () => {
  const { menu, state } = setup();
  for (const [tool, tabs] of Object.entries(packs)) {
    const models = tabs[0].toys;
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

test('street options, diagnostics keep a pending stroke and selected section', () => {
  const { menu, calls } = setup();
  menu.choose('road');
  assert.equal(menu.page, 'road');
  menu.choose('lanes');
  menu.choose('direction');
  for (const action of ['settings', 'depth', 'info', 'back', 'close']) menu.choose(action);
  assert.deepEqual(calls, ['lanes', 'direction']);
  menu.choose('edit');
  menu.choose('settings');
  menu.choose('close');
  menu.choose('direction');
  menu.choose('road');
  assert.deepEqual(calls.slice(-3), ['edit', 'direction', 'road']);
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

// Cast rays against the actual raised buttons and models.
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
  const toolbar = makeToolbar();
  t.after(toolbar.dispose);
  const draw = () => toolbar.paint(state, menu, new Set(), '');
  const hit = (x, y) => {
    toolbar.mesh.updateMatrixWorld(true);
    const origin = new Vector3((x - 900) / 1200, (420 - y) / 1200, 1);
    return toolbar.hit(new Raycaster(origin, new Vector3(0, 0, -1)))?.action;
  };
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
  assert.deepEqual(labels, ['Straße', 'Autos', 'Häuser', 'Natur', 'Radierer', 'Zurück', 'Zieh eine Straße.']);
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
  assert.ok(!labels.includes('Hand wechseln'));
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
    ['restore', 308],
    ['sample', 423],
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

test('sample preview allows resizing and cancellation without replacing the saved town', () => {
  const { menu, calls, state } = setup();
  menu.choose('sample');
  menu.choose('confirm');
  assert.equal(menu.page, 'place');
  menu.choose('smaller');
  menu.choose('bigger');
  menu.choose('close');
  assert.deepEqual(calls, ['preview', -1, 1, 'cancel']);
  menu.choose('sample');
  menu.choose('confirm');
  state.locked = true;
  menu.sync();
  assert.equal(menu.page, 'build');
  assert.deepEqual(calls.slice(-2), ['preview', 'cancel']);
});

test('each pack tab can be hit and remembers the selection when reopened', (t) => {
  const { tap, hit, state, labels, menu } = canvasUI(t);
  for (const [tool, tabs] of Object.entries(packs)) {
    const x = { car: 465, house: 791, tree: 1100 }[tool];
    const width = Math.min(440, 1420 / tabs.length);
    for (const [i, tab] of tabs.entries()) {
      tap(x, 525);
      assert.ok(labels.includes(tab.title));
      tap(1070 + (i + 0.5 - tabs.length / 2) * width, 54);
      const left = 1070 - 100 * tab.toys.length;
      for (const [j, toy] of tab.toys.entries()) {
        assert.ok(labels.includes(toy[2]));
        assert.equal(hit(left + 100 + j * 200, 190), 'model:' + (tab.start + j));
      }
      tap(left + 100, 190);
      assert.equal(state.choices[tool], tab.start);
      tap(x, 525);
      assert.equal(menu.tab, i);
      tap(x, 525);
    }
  }
});

test('a late selection from a hidden tab cannot change the active toy', () => {
  const { menu, state } = setup();
  menu.choose('car');
  menu.choose('tab:1');
  menu.choose('model:3');
  assert.equal(state.choices.car, 0);
  assert.equal(menu.page, 'models');
  menu.choose('model:10');
  assert.equal(state.choices.car, 10);
});

test('the open pack tour stays modal and always goes back without replacing the town', () => {
  const { menu, state, calls } = setup();
  for (const end of ['close', 'tracking']) {
    menu.choose('settings');
    menu.choose('town');
    menu.choose('tour');
    assert.equal(menu.page, 'place');
    menu.place();
    assert.equal(menu.page, 'trial');
    assert.equal(menu.modal, true);
    menu.choose('empty');
    menu.choose('confirm');
    menu.choose('pause');
    if (end === 'close') menu.choose('close');
    else {
      state.locked = true;
      menu.sync();
    }
    assert.equal(menu.page, 'build');
  }
  assert.deepEqual(calls, ['tour', 'pauseTrial', 'cancel', 'tour', 'pauseTrial', 'cancel']);
});
