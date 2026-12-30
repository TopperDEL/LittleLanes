import * as T from 'three';
import { variants } from './ui.js';
import { confirmations } from './menu.js';
import { depthModes } from './occlusion.js';

const ink = '#203654',
  paper = '#fff9ec',
  gold = '#ffcf38',
  grey = '#ebf0f3',
  blue = '#dcecfb';
const tools = [
  ['road', 'Straße'],
  ['car', 'Autos'],
  ['house', 'Häuser'],
  ['tree', 'Bäume'],
  ['erase', 'Radierer'],
  ['undo', 'Zurück'],
];
const hints = {
  road: 'Zieh eine Straße.',
  car: 'Setz mich auf die Straße!',
  house: 'Suche einen freien Platz.',
  tree: 'Pflanze deinen Baum.',
  erase: 'Was soll weg?',
  edit: 'Tippe eine Straße an.',
};
const icons = {
  settings:
    'M9.5 4 10 2h4l.5 2 2.5 1.4 2-.5 2 3.4-1.6 1.6v4.2l1.6 1.6-2 3.4-2-.5-2.5 1.4-.5 2h-4l-.5-2L7 18.6l-2 .5-2-3.4 1.6-1.6V9.9L3 8.3l2-3.4 2 .5ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  undo: 'M9 5 3 11l6 6M4 11h9q8 0 8 8',
  redo: 'M15 5l6 6-6 6m5-6h-9q-8 0-8 8',
  check: 'M5 12l5 5L20 6',
  close: 'M5 5l14 14M19 5 5 19',
  back: 'M14 5l-7 7 7 7',
  play: 'M6 4v16l14-8Z',
  pause: 'M5 4h5v16H5ZM14 4h5v16h-5Z',
};

// One XR plane. Canvas coordinates are shared by painting and hit testing.
// Transparent space between panels stays available to point at the town.
export function makeToolbar(preview) {
  const canvas = document.createElement('canvas');
  canvas.width = 1800;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineCap = ctx.lineJoin = 'round';
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1.5, 0.6).translate(0, 0.05, 0),
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
    }),
  );
  mesh.renderOrder = 90;
  mesh.visible = false;
  let previous, hover;
  const targets = [];
  function actionAt(uv) {
    const x = uv.x * canvas.width,
      y = (1 - uv.y) * canvas.height;
    // null consumes a ray on a panel or disabled control. undefined misses.
    for (let i = targets.length - 1; i >= 0; i--) {
      const t = targets[i];
      if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) return t.id;
    }
  }
  function box(x, y, w, h, color, radius = 30) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function text(label, x, y, width, size = 40, color = ink) {
    ctx.fillStyle = color;
    ctx.font = '900 ' + size + 'px nunito, sans-serif';
    ctx.fillText(label, x, y, width);
  }
  function icon(id, x, y, size, color = ink) {
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.lineWidth = 2.6;
    ctx.fillStyle = ctx.strokeStyle = color;
    const path = new Path2D(icons[id]);
    if (id === 'play' || id === 'pause') ctx.fill(path);
    else ctx.stroke(path);
    ctx.restore();
  }
  function panel(x, y, w, h, radius = 52) {
    targets.push({ id: null, x, y, w, h });
    box(x, y, w, h, ink, radius);
    box(x + 7, y + 7, w - 14, h - 24, paper, radius - 7);
  }
  function button(id, x, y, w, h, color, enabled = true, radius = 30) {
    targets.push({ id: enabled ? id : null, x, y, w, h });
    ctx.globalAlpha = enabled ? 1 : 0.45;
    if (enabled && hover.has(id)) box(x, y, w, h, ink, radius);
    box(x + 7, y + 7, w - 14, h - 14, color, radius - 6);
  }
  function label(id, value, x, y, w, color = grey, enabled = true) {
    button(id, x, y, w, 106, color, enabled);
    text(value, x + w / 2, y + 55, w - 42);
    ctx.globalAlpha = 1;
  }
  function check(x, y) {
    box(x - 25, y - 25, 50, 50, ink, 25);
    icon('check', x, y, 37, paper);
  }
  function symbol(id, x, y) {
    if (id === 'undo') return icon(id, x, y, 100);
    ctx.save();
    ctx.translate(x, y);
    if (id === 'road') {
      const path = new Path2D('M-65 61C-32 -19 40 34 61 -60');
      ctx.lineCap = 'butt';
      for (const [width, color] of [
        [85, '#8fc35a'],
        [75, '#fff9ec'],
        [67, '#405270'],
        [6, paper],
      ]) {
        if (width === 6) ctx.setLineDash([23, 16]);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke(path);
      }
    } else {
      ctx.rotate(-0.74);
      box(-60, -26, 120, 63, '#287295', 10);
      box(-60, -26, 60, 63, '#c13244', 10);
      box(-60, -35, 120, 54, '#62c6e8', 10);
      box(-60, -35, 60, 54, '#ff6370', 10);
      box(-15, -35, 30, 72, paper, 2);
      box(-7, -35, 6, 72, ink, 2);
    }
    ctx.restore();
  }
  function bar(state) {
    tools.forEach(([id, name], i) => {
      const primary = i < 4;
      const x = primary ? 25 + i * 307 : 1280 + (i - 4) * 247;
      const w = primary ? 294 : 236;
      const active = state.tool === id || (id === 'road' && state.tool === 'edit');
      button(id, x, 402, w, 270, active ? gold : primary ? grey : paper, id !== 'undo' || state.undo, 44);
      const cx = x + w / 2;
      if (variants[id]) preview(ctx, variants[id][state.choices[id]], cx, 504, 155);
      else symbol(id, cx, primary ? 504 : 514);
      text(id === 'road' && state.tool === 'edit' ? 'Ändern' : name, cx, 618, w - 28, primary ? 46 : 38);
      if (active) check(x + w - 30, 431);
      ctx.globalAlpha = 1;
    });
    box(1257, 420, 5, 226, '#d4dee8');
  }
  function picker({ tool, choices }) {
    const items = variants[tool],
      width = items.length * 200 + 36;
    const left = 1070 - width / 2;
    panel(left, 98, width, 249);
    items.forEach((v, i) => {
      const x = left + 18 + i * 200,
        active = i === choices[tool];
      button('model:' + i, x, 115, 200, 201, active ? gold : grey);
      preview(ctx, v, x + 100, 191, 118);
      text(v[2], x + 100, 276, 174, 35);
      if (active) check(x + 170, 143);
    });
  }
  function street({ tool, selected, lanes, direction }) {
    const edit = tool === 'edit';
    const enabled = !edit || selected;
    const count = lanes + (lanes === 1 ? ' Spur' : ' Spuren') + (direction === 'both' ? ' je Richtung' : '');
    const directions = { both: '⇄ Gegenverkehr', forward: '→ Einbahn vorwärts', reverse: '← Einbahn zurück' };
    panel(360, 173, 1438, 166);
    label(edit ? 'road' : 'edit', edit ? 'Neue Straße' : 'Straße ändern', 380, 198, 407, blue);
    label('lanes', count, 792, 198, 491, grey, enabled);
    label('direction', directions[direction], 1288, 198, 489, grey, enabled);
  }
  function message(hint, y, width) {
    const w = Math.min(width, hint.length * 24 + 105);
    const x = 915;
    targets.push({ id: null, x: x - w / 2, y, w, h: 92 });
    box(x - w / 2, y, w, 92, ink, 40);
    if (hint.length > 49) {
      const mid = Math.floor(hint.length / 2);
      const before = hint.lastIndexOf(' ', mid),
        after = hint.indexOf(' ', mid);
      const at = after < 0 || mid - before < after - mid ? before : after;
      text(hint.slice(0, at), x, y + 27, w - 50, 35, paper);
      text(hint.slice(at + 1), x, y + 66, w - 50, 35, paper);
    } else text(hint, x, y + 48, w - 50, 43, paper);
  }
  function build(state, menu, hint) {
    const { tool, paused, redo, locked, canMove, hasSave } = state;
    if (!locked && !hint && state.roadStarted) hint = 'Wähle den Endpunkt deiner Straße.';
    panel(8, 174, 151, 158, 74);
    button('settings', 15, 179, 137, 137, paper, true, 67);
    icon('settings', 84, 248, 80);
    if (locked) {
      if (hint) message(hint, 205, 1370);
      if (canMove) {
        panel(429, 389, 942, 170);
        label('restore', 'Laden', 454, 416, 434, grey, hasSave);
        label('relocate', 'Hierher', 912, 416, 434, gold);
      }
      return;
    }
    panel(179, 174, 151, 158, 74);
    button('pause', 186, 179, 137, 137, paused ? gold : paper, true, 67);
    icon(paused ? 'play' : 'pause', 255, 248, 76);
    panel(0, 376, 1800, 330, 68);
    bar(state);
    const options = tool === 'edit' || menu.page === 'road';
    if (menu.page === 'models') {
      picker(state);
      if (hint) message(hint, 0, 1410);
      return;
    }
    if (options) {
      street(state);
      message(
        hint || (state.selected ? 'Ändere die markierte Straße.' : hints[tool]),
        43,
        redo ? 1100 : 1410,
      );
    } else {
      message(hint || hints[tool], 205, 1100);
    }
    if (redo) {
      const y = options ? 5 : 174;
      panel(1490, y, 293, 158);
      button('redo', 1506, y + 18, 261, 110, blue);
      icon('redo', 1568, y + 73, 58);
      text('Vor', 1680, y + 75, 112);
    }
  }
  function dialog(state, menu, hint) {
    const { locked, height, size, smaller, bigger, widthCm, depth, hand, roadsVisible, hasSave } = state;
    const titles = {
      settings: 'Einstellungen',
      surface: 'Spielfläche',
      depth: 'Verdeckung',
      town: 'Meine Stadt',
      height: 'Höhe festlegen',
      confirm: 'Bist du sicher?',
    };
    panel(289, 4, 1222, 710);
    if (menu.page !== 'settings') {
      button('back', 321, 27, 119, 108, grey);
      icon('back', 381, 81, 61);
    } else icon('settings', 381, 81, 64);
    text(titles[menu.page], 900, 85, 805, 57);
    button('close', 1360, 27, 119, 108, grey);
    icon('close', 1420, 81, 52);
    function row(id, name, value, y, enabled = true) {
      button(id, 323, y, 1154, 104, grey, enabled);
      ctx.textAlign = 'left';
      text(name, 377, y + 54, 574);
      ctx.textAlign = 'right';
      text(value, 1420, y + 54, 452, 39, '#34597c');
      ctx.textAlign = 'center';
      ctx.globalAlpha = 1;
    }
    const altitude = height ? Math.round(height * 100) + ' cm' : 'Boden';
    switch (menu.page) {
      case 'settings':
        row('surface', 'Spielfläche', altitude + '   ›', 141, !locked);
        row('depth', 'Verdeckung', depth.label + '   ›', 248);
        row('hand', 'Hand wechseln', hand === 'left' ? 'Links' : 'Rechts', 355);
        row('town', 'Meine Stadt', '›', 462, !locked || hasSave);
        row('exit', 'Beenden', '›', 569);
        break;
      case 'surface': {
        label('floor', 'Boden', 323, 155, 564, height ? grey : gold);
        label('height', 'Höhe festlegen', 913, 155, 564, height ? gold : grey);
        row('asphalt', 'Straßenbelag', roadsVisible ? 'An' : 'Aus', 276);
        label('smaller', '−', 323, 399, 204, gold, smaller);
        text('Größe   ' + size + ' %', 900, 454, 645, 46);
        label('bigger', '+', 1273, 399, 204, gold, bigger);
        const level = height ? 'Höhe ' + altitude : 'Am Boden';
        text('Straßenbreite ' + widthCm.toFixed(1).replace('.', ',') + ' cm   ·   ' + level, 900, 594, 1090);
        break;
      }
      case 'height':
        text('Halte Hand oder Controller auf die gewünschte Höhe.', 900, 266, 1090);
        text('Dann die Finger schließen oder den Auslöser drücken.', 900, 358, 1090);
        if (hint) text(hint, 900, 458, 1090, 36);
        label('close', 'Abbrechen', 580, 536, 640, blue);
        break;
      case 'depth':
        depthModes.forEach((mode, i) => {
          const x = 323 + (i % 2) * 590,
            y = 150 + Math.floor(i / 2) * 111;
          const active = depth.available && i === depth.mode;
          label('depth:' + i, mode, x, y, 564, active ? gold : grey, depth.available);
          if (active) check(x + 508, y + 53);
        });
        label('info', menu.diagnostics ? 'Diagnose schließen' : 'Diagnose öffnen', 323, 394, 1154, blue);
        if (menu.diagnostics) {
          const [status, details] = depth.diagnostics;
          text(status, 900, 553, 1100, 39);
          text(details, 900, 622, 1100, 37);
        } else text(hint || depth.label, 900, 579, 1100);
        break;
      case 'town':
        label('restore', 'Stand vom Spielstart laden', 323, 177, 1154, grey, hasSave);
        label('sample', 'Beispielstadt öffnen', 323, 331, 1154, grey, !locked);
        label('empty', 'Stadt leeren', 323, 508, 1154, '#ffe0d3', !locked && state.occupied);
        break;
      case 'confirm': {
        const [question, answer] = confirmations[menu.pending];
        // A second pinch in the same place must never accept the prompt.
        const y = menu.pending === 'empty' || menu.pending === 'exit' ? 360 : 546;
        text(question, 900, 275, 1070, 45);
        label('back', 'Abbrechen', 323, y, 564, gold);
        label('confirm', answer, 913, y, 564, '#ffe0d3');
        break;
      }
    }
  }

  function paint(state, menu, hovered, hint) {
    const { choices, depth } = state;
    const key = [
      menu.page,
      menu.pending,
      menu.diagnostics,
      state.locked,
      state.canMove,
      state.occupied,
      state.tool,
      choices.car,
      choices.house,
      choices.tree,
      state.paused,
      state.hasSave,
      state.roadsVisible,
      state.undo,
      state.redo,
      state.lanes,
      state.direction,
      state.selected,
      state.roadStarted,
      state.hand,
      state.size,
      state.widthCm,
      state.height,
      hint,
      ...hovered,
      menu.modal && depth.label,
      menu.modal && depth.mode,
      menu.diagnostics && depth.diagnostics,
    ].join('|');
    if (key === previous) return;
    previous = key;
    hover = hovered;
    targets.length = 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (menu.modal) dialog(state, menu, hint);
    else build(state, menu, hint);
    map.needsUpdate = true;
  }
  return { mesh, paint, actionAt };
}
