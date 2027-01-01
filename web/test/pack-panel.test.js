import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Raycaster, Vector3 } from 'three';
import { BuildMenu } from '../src/menu.js';
import { menuStand } from '../src/menu-stand.js';
import { makePackPanel } from '../src/pack-panel.js';
import { groups, packIds } from '../src/pack-filter.js';
import { packGuide } from '../src/pack-guide.js';
import { defaultChoices, packs } from '../src/packs.js';

// Only the canvas and game state are simulated. Cast from the viewer through
// the actual angled panel on the stand, including its world transform.
function setup(t) {
  const labels = [];
  globalThis.document = { createElement: () => ({ getContext: () => ({
    beginPath() {}, roundRect() {}, fill() {},
    clearRect() { labels.length = 0; },
    fillText(text) { labels.push(text); },
    measureText(text) { return { width: text.length * 18 }; },
  }) }) };
  t.after(() => { delete globalThis.document; });
  const state = { tool: 'road', choices: defaultChoices(), locked: false, disabledPacks: [] };
  const api = {
    state: () => state,
    setTool(tool) { state.tool = tool; },
    choose(i) { state.choices[state.tool] = i; },
    setPacks(ids) { state.disabledPacks = [...ids]; },
  };
  const menu = new BuildMenu(api, state, {}, () => {});
  const panel = makePackPanel(api, menu);
  const toolbar = new Group();
  toolbar.add(panel.mesh);
  const stand = menuStand(toolbar);
  t.after(() => { panel.dispose(); stand.dispose(); });
  const head = new Vector3(0, 1.65, 0), forward = new Vector3(0, 0, -1);
  const update = () => stand.update(head, forward, 1);
  update();
  panel.paint(state);
  function ray(x, y, height = 1250) {
    const target = new Vector3(x / 1200, (height / 2 - y) / 1200, 0).applyMatrix4(panel.mesh.matrixWorld);
    return new Raycaster(head, target.sub(head).normalize());
  }
  function hit(...args) {
    const pointer = ray(...args);
    assert.equal(stand.hit(pointer), undefined);
    return panel.hit(pointer);
  }
  function tap(action, ...args) {
    const target = hit(...args);
    assert.equal(target?.action, 'packs:' + action);
    assert.ok(target.distance > 0);
    panel.paint(state, target.action);
    panel.choose(target.action);
  }
  return { state, menu, panel, stand, update, ray, hit, tap, labels };
}

test('all groups expose every pack once, with separate read and toggle targets and full instructions', t => {
  const { tap, labels, state } = setup(t);
  const visited = [];
  for (const [i, group] of Object.keys(groups).entries()) {
    tap('group:' + group, 24 + (i + 0.5) * 1052 / Object.keys(groups).length, 175);
    const ids = groups[group];
    for (const [j, id] of ids.entries()) {
      const y = 228 + (j + 0.5) * 454 / ids.length;
      tap('read:' + id, 100, y); // on the raised toy
      assert.deepEqual(state.disabledPacks, visited);
      const { title, content, how, goal } = packGuide[id];
      if (['construction', 'farm-animals', 'fairground'].includes(id)) assert.ok(goal && labels.includes('Mit Ziel'));
      assert.ok(labels.join(' ').includes([title, content, goal ?? 'So geht’s', how].join(' ')));
      tap('toggle:' + id, 1018, y);
      visited.push(id);
      assert.deepEqual(state.disabledPacks, visited);
      assert.ok(labels.includes('An und zum Bauen'));
    }
  }
  assert.deepEqual([...visited].sort(), [...packIds].sort());
  assert.ok(labels.includes('0 / 20 an'));
  tap('toggle:music-road', 901, 625); // on the label, not the switch
  assert.deepEqual(state.disabledPacks, packIds.filter(id => id !== 'music-road'));
  assert.ok(labels.includes('1 / 20 an'));
});

test('solo opens the correct tray, build adds the selected pack and all/none preserve the selection', t => {
  const { panel, menu, state, labels, tap } = setup(t);
  tap('read:railway', 286, 364);
  tap('solo', 267, 1170);
  assert.deepEqual(state.disabledPacks, packIds.filter(id => id !== 'railway'));
  assert.equal(menu.page, 'models');
  assert.equal(packs[state.tool][menu.tab].id, 'railway');
  tap('group:service', 340, 174);
  panel.choose('packs:toggle:railway'); // stale event from another group
  tap('read:ice-cream', 325, 398);
  tap('build', 824, 1170);
  assert.deepEqual(state.disabledPacks, packIds.filter(id => !['railway', 'ice-cream'].includes(id)));
  assert.equal(packs[state.tool][menu.tab].id, 'ice-cream');
  tap('none', 864, 55);
  assert.deepEqual(state.disabledPacks, packIds);
  assert.equal(state.tool, 'road');
  assert.equal(menu.page, 'build');
  tap('all', 659, 55);
  assert.deepEqual(state.disabledPacks, []);
  assert.ok(labels.includes('20 / 20 an'));
  tap('build', 824, 1170);
  assert.deepEqual(state.disabledPacks, []);
  assert.equal(packs[state.tool][menu.tab].id, 'ice-cream');
});

test('text and gutters absorb pinches, while folding the panel releases the space behind it', t => {
  const { panel, labels, hit, tap, state } = setup(t);
  for (const [x, y] of [[100, 54], [831, 353], [320, 794], [824, 974]]) {
    assert.equal(hit(x, y)?.action, null);
  }
  assert.equal(hit(1110, 600), undefined);
  tap('toggle:parking', 1002, 455);
  tap('collapse', 1026, 59);
  assert.deepEqual(labels, ['Packs  19/20']);
  assert.equal(hit(1002, 455), undefined);
  assert.equal(hit(335, 59, 118), undefined);
  panel.choose('packs:none');
  assert.deepEqual(state.disabledPacks, ['parking']);
  tap('expand', 166, 59, 118);
  assert.ok(labels.includes('An und zum Bauen'));
  assert.ok(labels.join(' ').includes(packGuide.parking.how));
  assert.equal(hit(1002, 455).action, 'packs:toggle:parking');
});

test('dialogs and lost tracking block late hits even before the next panel repaint', t => {
  const { menu, state, hit, panel } = setup(t);
  for (const lock of [true, false]) {
    const action = hit(864, 55).action;
    if (lock) state.locked = true;
    else menu.choose('settings');
    assert.equal(hit(864, 55), undefined);
    panel.choose(action);
    assert.deepEqual(state.disabledPacks, []);
    panel.paint(state);
    assert.equal(panel.mesh.visible, false);
    state.locked = false;
    menu.close();
    panel.paint(state);
    assert.equal(panel.mesh.visible, true);
    assert.equal(hit(864, 55).action, action);
  }
});

test('controls follow a relocated and swivelled menu stand without repainting', t => {
  const { panel, stand, state, tap, ray, update } = setup(t);
  const old = ray(1010, 273);
  const yaw = stand.pose.yaw;
  assert.equal(panel.hit(old).action, 'packs:toggle:city-cars');
  stand.pose.position.set(3.2, 0, 2.4);
  stand.pose.placed = true;
  update();
  assert.ok(Math.abs(stand.pose.yaw - yaw) > 1);
  assert.equal(panel.hit(old), undefined);
  tap('toggle:city-cars', 1010, 273);
  assert.deepEqual(state.disabledPacks, ['city-cars']);
});
