import * as T from 'three';
import { packs, categories } from './packs.js';
import { groups, packIds } from './pack-filter.js';
import { packGuide } from './pack-guide.js';
import { makePreviews } from './previews.js';

const ink = '#203654', paper = '#fff9ec', gold = '#ffcf38', mint = '#7eefcf';
const blue = '#dcecfb', teal = '#006853', grey = '#e9edf0';
const width = 1100, height = 1250, unit = 1 / 1200;
const tabs = Object.values(packs).flat();
const icons = { 'mountain-rescue': 1, dinosaurs: 3, 'night-market': 2, 'music-road': 5 };

// Hinged at the right edge of the sign. Use one texture for the text and all
// buttons. Both the label and the whole surrounding button are valid targets.
export function makePackPanel(api, menu) {
  const mesh = new T.Group(), toys = new T.Group(), previews = makePreviews();
  mesh.name = 'pack-panel';
  mesh.position.set(0.785, 0.02, 0.015);
  mesh.rotation.y = -0.55;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'middle';
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const face = new T.Mesh(new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ map, transparent: true, toneMapped: false, depthTest: false, depthWrite: false }));
  face.renderOrder = 91;
  mesh.add(face, toys);
  let group = 'car', selected = groups.car[0], collapsed = false;
  let previous, hover, w, h;
  const targets = [];

  function box(x, y, w, h, color, radius = 23) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
  }
  function text(value, x, y, max, size, color = ink, align = 'center', font = '900') {
    ctx.font = font + ' ' + size + 'px nunito, sans-serif';
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y, max);
  }
  function button(action, label, x, y, w, h, color, size = 36) {
    targets.push({ action, x, y, w, h });
    const lit = hover === action;
    if (lit) box(x, y, w, h, color === gold ? ink : gold, 27);
    box(x + 5, y + 5, w - 10, h - 10, color);
    if (label) text(label, x + w / 2, y + h / 2 + 2, w - 36, size);
  }
  function paragraph(value, top, bottom) {
    // Fit the real font metrics, including browser fallbacks while loading.
    const max = width - 112;
    let size = 37, lines;
    do {
      ctx.font = '700 ' + size + 'px nunito, sans-serif';
      lines = [''];
      for (const word of value.split(' ')) {
        const line = (lines.at(-1) + ' ' + word).trim();
        if (ctx.measureText(line).width > max) lines.push(word);
        else lines[lines.length - 1] = line;
      }
      if (lines.length * (size + 5) <= bottom - top || size <= 26) break;
      size--;
    } while (true);
    lines.forEach((line, i) => text(line, 56, top + (size + 5) * (i + 0.5), max, size, ink, 'left', '700'));
  }
  function row(id, y, step, on) {
    const active = selected === id;
    const center = y + step / 2;
    button('read:' + id, '', 24, y, 805, step, active ? gold : '#ffffff');
    const icon = tabs.find(tab => tab.id === id).toys[icons[id] ?? 0];
    const model = previews.model(icon, Math.min(93, step - 10) * unit);
    model.position.x = 101 * unit;
    model.position.y = (height / 2 - center) * unit;
    toys.add(model);
    const { title, goal } = packGuide[id];
    text(title, 182, center + 2, goal ? 376 : 560, 43, ink, 'left');
    if (goal) {
      box(580, center - 25, 136, 50, mint);
      text('Mit Ziel', 648, center + 1, 120, 29, teal);
    }
    text(active ? '▾' : '›', 765, center, 48, 46);
    button('toggle:' + id, '', 834, y, 242, step, on ? mint : grey);
    text(on ? 'An' : 'Aus', 905, center + 2, 95, 36, on ? teal : ink);
    box(969, center - 23, 80, 46, on ? teal : '#657689');
    box(on ? 1009 : 975, center - 17, 34, 34, '#ffffff');
  }
  function draw(disabled) {
    const count = packIds.length - disabled.length;
    box(0, 0, w, h, ink, 45);
    if (collapsed) {
      button('expand', 'Packs  ' + count + '/' + packIds.length, 6, 6, w - 12, h - 12, gold, 36);
      return;
    }
    text('Pack-Test', 42, 59, 283, 54, paper, 'left');
    text(count + ' / ' + packIds.length + ' an', 435, 60, 198, 35, mint);
    button('all', 'Alle an', 568, 14, 192, 90, mint);
    button('none', 'Alle aus', 769, 14, 190, 90, blue);
    button('collapse', '−', 972, 14, 107, 90, paper, 60);
    box(9, 117, width - 18, height - 126, paper, 36);
    const tools = Object.keys(groups), span = (width - 48) / tools.length;
    tools.forEach((key, i) => button('group:' + key, categories[key], 24 + i * span, 130, span, 89,
      key === group ? gold : blue, 35));
    const list = groups[group], step = 454 / list.length;
    list.forEach((id, i) => row(id, 228 + i * step, step, !disabled.includes(id)));
    const info = packGuide[selected];
    box(28, 697, width - 56, 410, '#e8f4fc', 28);
    text(info.title, 56, 739, width - 112, 44, ink, 'left');
    paragraph(info.content, 771, 897);
    text(info.goal ?? 'So geht’s', 56, 923, width - 112, 34, teal, 'left');
    paragraph(info.how, 946, 1098);
    button('solo', 'Nur dieses Pack', 24, 1119, 519, 104, mint, 41);
    button('build', disabled.includes(selected) ? 'An und zum Bauen' : 'Zum Bauen  →', 557, 1119, 519, 104, gold, 41);
  }
  function paint(state, action) {
    mesh.visible = !menu.modal && !state.locked;
    if (!mesh.visible) return;
    const disabled = state.disabledPacks ?? [];
    hover = action?.startsWith('packs:') ? action.slice(6) : null;
    const key = [collapsed, group, selected, hover, ...disabled].join('/');
    if (key === previous) return;
    previous = key;
    w = collapsed ? 332 : width;
    h = collapsed ? 118 : height;
    face.scale.set(w * unit, h * unit, 1);
    face.position.x = w * unit / 2;
    map.repeat.set(w / width, h / height);
    map.offset.y = 1 - h / height;
    ctx.clearRect(0, 0, width, height);
    toys.clear();
    targets.length = 0;
    draw(disabled);
    map.needsUpdate = true;
    mesh.updateWorldMatrix(true, true);
  }
  function hit(raycaster) {
    if (!mesh.visible || !previous || menu.modal || menu.room.locked) return;
    const result = raycaster.intersectObject(face, false)[0];
    if (!result) return;
    const x = w * result.uv.x, y = h * (1 - result.uv.y);
    const target = targets.find(t => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h);
    // Text and gutters swallow the pinch so it cannot place a toy behind the sign.
    return { action: target ? 'packs:' + target.action : null, distance: result.distance };
  }
  function choose(action) {
    if (menu.modal || menu.room.locked || !targets.some(t => 'packs:' + t.action === action)) return;
    const [, kind, id] = action.split(':');
    const disabled = api.state().disabledPacks ?? [];
    switch (kind) {
      case 'expand': collapsed = false; break;
      case 'collapse': collapsed = true; break;
      case 'group':
        if (id !== group) selected = groups[id][0];
        group = id;
        break;
      case 'read': selected = id; break;
      case 'toggle':
        selected = id;
        api.setPacks(disabled.includes(id) ? disabled.filter(k => k !== id) : [...disabled, id]);
        break;
      case 'none': api.setPacks(packIds); break;
      case 'all': api.setPacks([]); break;
      case 'solo':
      case 'build':
        api.setPacks((kind === 'solo' ? packIds : disabled).filter(k => k !== selected));
        menu.openPack(selected);
        break;
    }
    menu.sync();
    paint(api.state());
  }
  function dispose() {
    mesh.removeFromParent();
    previews.dispose();
    face.geometry.dispose();
    face.material.dispose();
    map.dispose();
  }
  return { mesh, hit, paint, choose, dispose };
}
