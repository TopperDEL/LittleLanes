import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, occupied, addPath, point as p } from '../src/map.js';
import { defaultChoices } from '../src/packs.js';
import { BuildMenu } from '../src/menu.js';

function setup(layout = blank(), phase = 'new') {
  const room = { phase, locked: ['search', 'missing', 'lost'].includes(phase) };
  const state = { tool: 'road', roadMode: 'plain', choices: defaultChoices() };
  const api = {
    snapshot: () => ({ ...layout }),
    state: () => ({ ...state, occupied: occupied(layout) }),
    reset() { layout = blank(); },
    setTool(tool) { state.tool = tool; state.roadMode = 'plain'; },
    choose(i) { state.choices[state.tool] = i; },
    roadMode(mode) { state.roadMode = mode; },
    cancel() {},
  };
  const menu = new BuildMenu(api, room, {});
  const choose = (...actions) => actions.forEach(id => menu.choose(id));
  const cue = source => menu.tutorialCue(api.state(), source);
  function edit(change) {
    layout = structuredClone(layout);
    change(layout);
    return cue();
  }
  return { choose, cue, menu, edit, room, api, state, restore(town) { layout = town; return cue(); } };
}

const road = town => addPath(town, [p(2, 8), p(8, 8)]);
const car = town => town.cars.push({ id: town.serial++, variant: 0, x: 5, z: 8 });
const house = town => town.items.push({ type: 'house', variant: 0, x: 3, z: 11 });
const controller = { targetRayMode: 'tracked-pointer', handedness: 'left' };

test('only an empty new session or an explicitly cleared town offers the tutorial automatically', () => {
  for (const phase of ['search', 'missing', 'lost', 'ready', 'local']) {
    const { menu, choose } = setup(blank(), phase);
    assert.equal(menu.page, 'build');
    choose('tutorial:start');
    assert.ok(!menu.tutorial);
  }
  const town = blank();
  road(town);
  const { menu, choose, cue, api } = setup(town);
  assert.equal(menu.page, 'build');
  choose('settings', 'town', 'empty', 'back');
  assert.equal(menu.page, 'town');
  choose('empty', 'confirm');
  assert.equal(menu.page, 'tutorial');
  assert.equal(menu.modal, true);
  assert.equal(api.state().occupied, false);
  choose('house', 'confirm', 'move');
  assert.equal(menu.page, 'tutorial');
  choose('tutorial:skip', 'tutorial:start');
  menu.sync();
  assert.equal(menu.page, 'build');
  assert.equal(cue(), undefined);
});

test('skip, stop and replay leave play unrestricted and never create or replace a toy', () => {
  const { menu, choose, cue, api, edit, room } = setup();
  assert.equal(menu.page, 'tutorial');
  choose('tutorial:skip');
  const first = api.snapshot();
  choose('settings', 'tutorial:offer', 'tutorial:start');
  assert.equal(cue().gesture, 'road');
  assert.deepEqual(api.snapshot(), first);
  edit(road);
  assert.equal(cue().step, 2);
  choose('settings');
  assert.equal(cue(), undefined);
  choose('close');
  assert.equal(cue().step, 2);
  choose('tutorial:stop');
  assert.equal(cue(), undefined);
  const before = api.snapshot();
  choose('settings', 'tutorial:offer', 'tutorial:start');
  assert.equal(cue().step, 1);
  assert.deepEqual(api.snapshot(), before);
  room.locked = true;
  menu.sync();
  assert.equal(cue(), undefined);
  choose('settings', 'tutorial:offer');
  assert.equal(menu.page, 'settings');
});

test('guidance follows actual committed edits in order, failed attempts, other tools and Undo/Redo', () => {
  const { choose, cue, state, api, edit, restore } = setup();
  choose('tutorial:start');
  const initial = api.snapshot();
  assert.match(cue().instruction, /Pinch/);
  assert.match(cue(controller).instruction, /Auslöser/);
  state.roadOrigin = p(-2, 7);
  assert.equal(cue().gesture, 'endpoint');
  assert.equal(cue().roadOrigin, state.roadOrigin);
  state.roadOrigin = null;
  choose('road', 'mode:river');
  assert.equal(cue().action, 'road');
  choose('road');
  assert.equal(cue().action, 'mode:plain');
  choose('mode:plain');
  assert.equal(edit(road).action, 'car');
  const built = api.snapshot();
  assert.equal(restore(initial).step, 1);
  assert.equal(restore(built).step, 2);
  choose('car', 'tab:2');
  assert.equal(cue().action, 'tab:0');
  choose('tab:0');
  assert.equal(cue().action, 'model:0');
  choose('model:1');
  assert.equal(cue().gesture, 'car');
  assert.equal(cue().street.a.x, 2);
  assert.equal(cue().street.b.z, 8);
  assert.equal(cue().step, 2);
  assert.equal(edit(car).action, 'house');
  const driven = api.snapshot();
  assert.equal(restore(built).step, 2);
  assert.equal(restore(driven).step, 3);
  choose('house', 'model:0');
  assert.equal(cue().gesture, 'house');
  assert.match(cue(controller).instruction, /Auslöser/);
  assert.equal(edit(house).action, 'move');
  const placed = api.snapshot();
  choose('move');
  assert.equal(cue().gesture, 'move');
  assert.equal(cue().home.x, 3);
  assert.equal(edit(t => { t.items[0].yaw = 2; }).done, false);
  assert.equal(edit(t => { t.items[0].x += 4; }).done, true);
  const moved = api.snapshot();
  assert.equal(restore(placed).done, false);
  assert.equal(restore(moved).done, true);
  choose('tutorial:stop');
  assert.equal(cue(), undefined);
  assert.equal(state.tool, 'road');
  assert.deepEqual(api.snapshot(), moved);
});

test('replay targets the new stroke, handles distractions and returns to a missing prerequisite', () => {
  const town = blank();
  addPath(town, [p(-50, 0), p(50, 0)]);
  const { choose, cue, edit } = setup(town, 'ready');
  choose('settings', 'tutorial:offer', 'tutorial:start');
  assert.equal(cue().step, 1);
  edit(road);
  choose('car', 'model:0');
  assert.equal(cue().street.a.z, 8);
  edit(car);
  assert.equal(edit(t => t.items.push({ ...p(4, 12), type: 'tree' })).step, 3);
  edit(house);
  choose('move');
  assert.equal(edit(t => { t.size = 50; t.items[1].x *= 0.7; }).done, false);
  choose('erase');
  assert.equal(edit(t => t.items.pop()).step, 3);
  assert.equal(edit(t => t.cars.pop()).step, 2);
  assert.equal(edit(t => { t.nodes = []; t.edges = []; }).step, 1);
});

test('loading a named city, but not closing its picker, ends guidance', () => {
  const { menu, choose, cue } = setup();
  choose('tutorial:start');
  menu.page = 'cities';
  menu.library.view = 'list';
  menu.close();
  assert.equal(cue().step, 1);
  menu.page = 'cities';
  menu.library.view = 'loaded';
  menu.close();
  assert.equal(cue(), undefined);
});
