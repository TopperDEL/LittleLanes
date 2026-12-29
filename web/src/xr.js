import { Room } from './room.js';
import { HandInput } from './input.js';
import { createOcclusion, requestAR } from './occlusion.js';
import * as THREE from 'three';

// Avoid projecting almost horizontal rays to remote points. This range
// travels with the controller and never constrains the town's coordinates.
const MAX_RAY_METRES = 15;
const INK = '#223954';
const TOOLS = [
  ['road', 'Straße', 'M7 3L3 21M17 3L21 21M12 4v3M12 11v3M12 18v3'],
  ['car', 'Autos', 'M3 17v-6l3-7h12l3 7v6H3M3 10h18M6 17v3M18 17v3M6 14h2M16 14h2'],
  ['house', 'Häuser', 'M2 11L12 3l10 8M5 9v12h14V9M10 21v-7h4v7'],
  ['tree', 'Bäume', 'M12 2L5 11h3l-5 6h18l-5-6h3zM12 17v5'],
  ['erase', 'Löschen', 'M3 7h18M6 7l1 14h10l1-14M9 7V3h6v4M10 11v6M14 11v6'],
  ['height', 'Höhe', 'M4 3h16M4 21h16M12 6v12M9 9l3-3 3 3M9 15l3 3 3-3'],
  ['undo', 'Zurück', 'M9 4L3 10l6 6M4 10h9a8 8 0 0 1 8 8v1'],
  ['redo', 'Vor', 'M15 4l6 6-6 6M20 10h-9a8 8 0 0 0-8 8v1'],
  ['exit', 'Beenden', 'M10 3H4v18h6M9 12h12M16 7l5 5-5 5'],
];

// A single textured plane also supplies the hit coordinates. The desktop DOM
// is not available in immersive sessions without the DOM Overlay extension.
function makeToolbar() {
  const canvas = document.createElement('canvas');
  canvas.width = 1800;
  canvas.height = 492;
  const ctx = canvas.getContext('2d');
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    // Keep the original two rows at their familiar pointing heights.
    new THREE.PlaneGeometry(1.5, 0.41).translate(0, -0.045, 0),
    new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
    }),
  );
  mesh.renderOrder = 90;
  mesh.visible = false;

  function box(x, y, w, h, color, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fillStyle = color;
    ctx.fill();
  }
  function text(label, x, y, width, size = 34) {
    ctx.fillStyle = INK;
    ctx.font = 'bold ' + size + 'px sans-serif';
    ctx.fillText(label, x, y, width);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.2;
  ctx.lineCap = ctx.lineJoin = 'round';
  let previous;
  let showDepthInfo = false;
  let targets = [];
  function paint(state, hover, heightMode, height, hint) {
    const {
      tool,
      paused,
      variantName,
      hasSave,
      roadsVisible,
      undo,
      redo,
      locked,
      canMove,
      lanes = 1,
      direction = 'both',
      selected,
      hand,
      size,
      widthCm,
      smaller,
      bigger,
      depth,
    } = state;
    const diagnostics = showDepthInfo ? depth.diagnostics : null;
    const active = heightMode ? 'height' : tool;
    const key = [
      locked,
      canMove,
      active,
      paused,
      variantName,
      hasSave,
      roadsVisible,
      undo,
      redo,
      lanes,
      direction,
      selected,
      hand,
      size,
      widthCm,
      smaller,
      bigger,
      depth.label,
      diagnostics,
      height,
      hint,
      ...hover,
    ].join('|');
    if (previous === key) return;
    previous = key;
    targets = [];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    box(0, 0, 1800, 492, INK, 48);
    box(6, 6, 1788, 474, '#fffaf0', 42);
    function button(id, x, y, w, h, color, enabled) {
      if (enabled) targets.push({ id, x, y, w, h });
      ctx.globalAlpha = enabled ? 1 : 0.45;
      if (enabled && hover.has(id)) box(x, y, w, h, INK, 27);
      box(x + 5, y + 5, w - 10, h - 10, color, 22);
    }
    TOOLS.forEach(([id, label, icon], index) => {
      const x = 20 + 196 * index;
      const color = active === id ? '#ffcf39' : id === 'exit' ? '#ffe0d3' : '#f0f3ed';
      const enabled = locked ? id === 'exit' : id === 'undo' ? undo : id === 'redo' ? redo : true;
      button(id, x, 17, 190, 143, color, enabled);
      ctx.save();
      ctx.translate(x + 95 - 33, 28);
      ctx.scale(2.75, 2.75);
      ctx.strokeStyle = INK;
      ctx.stroke(new Path2D(icon));
      ctx.restore();
      text(label, x + 95, 121, 164);
    });
    const cycle = !heightMode && !!variantName;
    const actions = [
      canMove
        ? ['relocate', 'Hierher', true]
        : ['cycle', cycle ? variantName + '  ›  wechseln' : 'Modell wechseln', cycle],
      ['floor', 'Boden', true],
      ['roads', roadsVisible ? 'Belag aus' : 'Belag an', true],
      ['pause', paused ? 'Weiter' : 'Pause', true],
      ['sample', 'Beispiel', true],
      ['restore', 'Laden', hasSave],
      ['empty', 'Leeren', true],
    ];
    actions.forEach(([id, label, enabled], index) => {
      const x = index ? 20 + 196 * (index + 2) : 20;
      const width = index ? 190 : 582;
      const color = id === 'empty' ? '#ffe0d3' : index < 3 ? '#cfece5' : '#dfe9fa';
      button(id, x, 168, width, 105, color, enabled && (!locked || id === 'relocate' || id === 'restore'));
      text(label, x + width / 2, 223, width - 25);
    });
    // Selection-specific buttons deliberately stay disabled until a segment
    // is picked. The road tool instead adjusts defaults for the next stroke.
    const enabled = !locked && (active === 'road' || (active === 'edit' && selected));
    const count = lanes + (lanes === 1 ? ' Spur' : ' Spuren');
    const labels = { both: '⇄  Gegenverkehr', forward: '→  Einbahn vorwärts', reverse: '←  Einbahn zurück' };
    const row = [
      ['edit', 'Straße ändern', !locked],
      ['lanes', count + (direction === 'both' ? ' je Richtung' : ''), enabled],
      ['direction', labels[direction], enabled],
    ];
    row.forEach(([id, label, allow], index) => {
      const x = 20 + 441 * index;
      button(id, x, 280, 435, 102, active === id ? '#ffcf39' : '#e3eaf7', allow);
      text(label, x + 217, 333, 394);
    });
    // A wide, always-available switch with a highlighted active side.
    button('hand', 1343, 280, 435, 102, hover.has('hand') ? '#ffebad' : '#e3eaf7', true);
    box(1618, 294, 144, 74, '#ffcf39', 19);
    text('Hand wechseln', 1482, 333, 245);
    text(hand === 'left' ? 'Links' : 'Rechts', 1690, 333, 124);
    ctx.globalAlpha = 1;
    const defaults = {
      road: 'Zwei Punkte wählen oder eine Straße ziehen',
      edit: selected ? 'Spuren oder Richtung der markierten Straße ändern' : 'Wähle zuerst ein Straßenstück.',
      erase: 'Auto, Gebäude, Baum oder Straße auswählen',
      height: 'Hand auf die gewünschte Höhe halten, dann Pinch oder Auslöser',
      car: 'Wähle eine Straße für dein Auto',
      house: 'Wähle einen freien Platz für dein Gebäude',
      tree: 'Wähle einen freien Platz für deinen Baum',
    };
    if (hint || heightMode) box(26, 391, 692, 80, '#ffe6ad', 23);
    const help = hint || defaults[active];
    if (help.length > 41) {
      // Wrap long placement and tracking messages without shrinking the
      // size controls or changing the positions of other targets.
      const middle = Math.floor(help.length / 2);
      const before = help.lastIndexOf(' ', middle);
      const after = help.indexOf(' ', middle);
      const at = after < 0 || middle - before < after - middle ? before : after;
      text(help.slice(0, at), 372, 414, 663, 30);
      text(help.slice(at + 1), 372, 449, 663, 30);
    } else text(help, 372, 433, 663, 32);
    if (diagnostics) {
      box(724, 391, 724, 80, '#dfe9fa', 23);
      text(diagnostics[0], 1086, 416, 682, 30);
      text(diagnostics[1], 1086, 448, 682, 28);
    } else {
      box(724, 391, 526, 80, '#f4eee0', 23);
      button('smaller', 724, 388, 108, 86, '#ffcf39', smaller && !locked);
      text('−', 778, 433, 88, 55);
      button('bigger', 1142, 388, 108, 86, '#ffcf39', bigger && !locked);
      text('+', 1196, 433, 88, 55);
      ctx.globalAlpha = 1;
      const cm = widthCm.toFixed(1).replace('.', ',');
      text(size + ' % · ' + cm + ' cm Straße', 987, 433, 296, 29);
      text(height ? 'Höhe ' + Math.round(height * 100) + ' cm' : 'Am Boden', 1356, 433, 190, 29);
    }
    button('depth', 1454, 388, 228, 86, depth.label === 'Aus' ? '#e3eaf7' : '#cfece5', depth.available);
    text('Verdeckung', 1568, 416, 204, 29);
    text(depth.label, 1568, 448, 204, 28);
    // Keep diagnostics accessible even when the browser declined depth.
    button('depthInfo', 1684, 388, 94, 86, showDepthInfo ? '#ffcf39' : '#dfe9fa', true);
    if (!showDepthInfo) {
      ctx.strokeStyle = INK;
      ctx.beginPath();
      ctx.arc(1731, 431, 24, 0, Math.PI * 2);
      ctx.stroke();
    }
    text(showDepthInfo ? '×' : 'i', 1731, 433, 65, showDepthInfo ? 49 : 35);
    ctx.globalAlpha = 1;
    map.needsUpdate = true;
  }
  function actionAt(uv) {
    const px = uv.x * canvas.width,
      py = (1 - uv.y) * canvas.height;
    return targets.find(({ x, y, w, h }) => px >= x && px <= x + w && py >= y && py <= y + h)?.id;
  }
  function toggleDepthInfo() {
    showDepthInfo = !showDepthInfo;
  }
  return { mesh, paint, actionAt, toggleDepthInfo };
}

function makePointer() {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.78,
    depthTest: false,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 6), material);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), material.clone());
  beam.renderOrder = 100;
  tip.renderOrder = 101;
  group.add(beam, tip);
  group.visible = false;
  function draw(ray, distance, active) {
    group.visible = true;
    group.position.copy(ray.origin);
    group.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, ray.direction);
    beam.scale.y = distance ?? 0.45;
    beam.position.y = beam.scale.y / 2;
    tip.visible = distance !== undefined;
    if (!tip.visible) return;
    tip.position.y = distance;
    tip.material.color.set(active ? '#ffb500' : '#22aedb');
    tip.material.opacity = 1;
  }
  return { group, draw };
}

// Read targetRaySpace for both Touch controllers and hand pinches. Using the
// event frame gives the pose at select time, even between animation frames.
function playSession({ renderer, scene, world, content, camera, api }, session, depth) {
  const xr = renderer.xr;
  const space = xr.getReferenceSpace();
  const desktop = camera.clone(false);
  const oldColor = renderer.getClearColor(new THREE.Color());
  const oldAlpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  camera.near = 0.025;
  camera.far = 30;
  api.cancel();

  const room = new Room(session, space, world, api);
  const toolbar = makeToolbar();
  const input = new HandInput();
  const pointer = makePointer();
  const overlays = [toolbar.mesh, pointer.group];
  scene.add(...overlays);
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0));
  const point = new THREE.Vector3();
  const hover = new Set();
  const origin = new THREE.Vector3();
  const head = new THREE.Vector3();
  const forward = new THREE.Vector3();
  let drag,
    pending,
    feedback,
    initialized = false,
    heightMode = false;
  let following = false,
    lastFrame = 0;

  function cancel() {
    drag = pending = feedback = null;
    heightMode = false;
    api.cancel();
  }
  function setHeight(height) {
    cancel();
    room.setHeight(height);
    plane.constant = -height;
  }
  function followHead(viewer, now) {
    if (!viewer) return;
    const { position, orientation } = viewer.transform;
    head.copy(position);
    forward.set(0, 0, -1).applyQuaternion(orientation);
    const yaw = Math.atan2(-forward.x, -forward.z);
    const menu = toolbar.mesh;
    const dt = Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;
    if (!initialized) {
      world.position.set(position.x, 0, position.z);
      world.rotation.y = yaw;
      origin.copy(head);
      menu.rotation.y = yaw;
    }
    // Dead zones keep the controls stationary during small movements.
    // Turning or walking shifts only the toolbar, never the town.
    const delta = THREE.MathUtils.euclideanModulo(yaw - menu.rotation.y + Math.PI, 2 * Math.PI) - Math.PI;
    const angle = Math.abs(delta),
      distance = origin.distanceTo(head);
    if (angle > 0.55 || distance > 0.31) following = true;
    if (angle < 0.02 && distance < 0.02) following = false;
    if (initialized && (!following || drag || (hover.size && angle < 1 && distance < 0.65))) return;
    const weight = 1 - Math.exp(-5 * dt);
    origin.lerp(head, weight);
    menu.rotation.y += delta * weight;
    menu.position.copy(origin);
    menu.translateZ(-1.38);
    menu.position.y += 0.035;
    menu.updateMatrixWorld(true);
    initialized = menu.visible = true;
  }

  function aim(frame, source, draw = false) {
    if (!initialized || session.visibilityState !== 'visible') return;
    const pose = frame.getPose(source.targetRaySpace, space);
    if (!pose) return;
    const ray = raycaster.ray;
    input.aim(ray, source, pose, performance.now());
    const hit = raycaster.intersectObject(toolbar.mesh)[0];
    if (hit) {
      if (draw) pointer.draw(ray, hit.distance, true);
      return { ui: true, action: toolbar.actionAt(hit.uv) };
    }
    if (source !== input.source) return;
    // Keep a short beam visible even if the ray misses the play area.
    if (room.locked || !ray.intersectPlane(plane, point)) {
      if (draw) pointer.draw(ray);
      return;
    }
    const distance = point.distanceTo(ray.origin);
    if (distance > MAX_RAY_METRES) {
      if (draw) pointer.draw(ray);
      return { tooFar: true };
    }
    content.worldToLocal(point);
    if (draw) pointer.draw(ray, distance, !!drag);
    return { x: point.x, z: point.z };
  }

  // Measure the physical grip or pinching fingers, not the pointing ray.
  function measure(frame, source) {
    const joint = (name) => {
      const jointSpace = source.hand?.get(name);
      return jointSpace && frame.getJointPose?.(jointSpace, space)?.transform.position.y;
    };
    const finger = joint('index-finger-tip'),
      thumb = joint('thumb-tip');
    const height =
      finger != null && thumb != null
        ? (finger + thumb) / 2
        : source.gripSpace && frame.getPose(source.gripSpace, space)?.transform.position.y;
    if (Number.isFinite(height)) setHeight(Math.max(0, height));
    else
      feedback = {
        text: 'Hand oder Controller kurz ruhig halten und erneut versuchen.',
        until: performance.now() + 2500,
      };
  }

  const prompts = {
    sample: 'Aktuelle Stadt ersetzen? Noch einmal „Beispiel“ wählen.',
    restore: 'Stand vom Spielstart laden? Noch einmal „Laden“ wählen.',
    relocate: 'Ort neu setzen? Noch einmal „Hierher“ wählen.',
    empty: 'Alle Straßen und Objekte entfernen? Noch einmal „Leeren“ wählen.',
  };
  const actions = {
    exit: () => session.end(),
    undo: () => api.undo(),
    redo: () => api.redo(),
    pause: () => api.pause(),
    cycle: () => api.cycle(),
    roads: () => api.toggleRoads(),
    depth: () => {
      feedback = { text: depth.cycle(), until: performance.now() + 2600 };
    },
    lanes: () => api.lanes(),
    direction: () => api.direction(),
    smaller: () => api.resize(-1),
    bigger: () => api.resize(1),
    hand: () => {
      const side = input.swap(performance.now());
      if (side)
        feedback = {
          text: side === 'right' ? 'Rechte Hand bevorzugt.' : 'Linke Hand bevorzugt.',
          until: performance.now() + 1800,
        };
    },
    floor: () => setHeight(0),
    height: () => {
      heightMode = true;
    },
    sample: () => api.reset('sample'),
    restore: () => room.restore(),
    relocate: () => room.relocate(),
    empty: () => api.reset('empty'),
  };
  function choose(action) {
    if (action === 'depthInfo') return toolbar.toggleDepthInfo();
    const confirmed = pending?.action === action && performance.now() < pending.until;
    // Preserve selected segments and pending road starts while adjusting
    // parameters. The editor also handles undo of a pending start itself.
    if (
      !['undo', 'lanes', 'direction', 'pause', 'roads', 'hand', 'smaller', 'bigger', 'depth'].includes(action)
    )
      cancel();
    else {
      pending = feedback = null;
      heightMode = false;
    }
    if (prompts[action] && !confirmed) {
      pending = { action, until: performance.now() + 5000 };
    } else if (actions[action]) actions[action]();
    else api.setTool(action);
  }
  function outOfReach() {
    feedback = {
      text: 'Das Ziel ist über 15 m entfernt. Wähle einen näheren Punkt.',
      until: performance.now() + 3000,
    };
  }
  function start({ frame, inputSource }) {
    if (drag || !initialized || session.visibilityState !== 'visible') return;
    const hit = aim(frame, inputSource);
    if (inputSource !== input.source && hit?.action !== 'hand') return;
    if (hit?.ui) {
      if (hit.action) choose(hit.action);
      return;
    }
    pending = feedback = null;
    if (heightMode) return measure(frame, inputSource);
    if (hit?.tooFar) return outOfReach();
    if (!hit) {
      feedback = { text: 'Ziele auf die Spielfläche in deiner Nähe.', until: performance.now() + 2300 };
      return;
    }
    drag = { inputSource, origin: hit };
    api.down(hit);
  }
  function move(hit, release) {
    if (hit?.tooFar) {
      cancel();
      return outOfReach();
    }
    if (!hit || hit.ui) return cancel();
    const { origin } = drag;
    // At small scales the tap tolerance must still cover a little physical
    // pinch jitter, regardless of how many road units that represents.
    const movement = Math.hypot(hit.x - origin.x, hit.z - origin.z) * content.scale.x;
    if (movement > Math.max(0.018, 0.25 * content.scale.x)) drag.moved = true;
    if (release) {
      api.up(drag.moved ? hit : origin);
      drag = null;
    } else if (drag.moved) api.move(hit);
  }
  function end({ frame, inputSource }) {
    if (drag?.inputSource === inputSource) move(aim(frame, inputSource), true);
  }
  const events = new AbortController();
  const options = { signal: events.signal };
  session.addEventListener('selectstart', start, options);
  session.addEventListener('selectend', end, options);
  let wasHidden = false;
  session.addEventListener(
    'visibilitychange',
    () => {
      cancel();
      if (session.visibilityState === 'hidden') wasHidden = true;
      if (wasHidden && session.visibilityState === 'visible') {
        wasHidden = false;
        feedback = {
          text: 'Für mehr Platz auf der Quest „Grenze → Roomscale“ wählen.',
          until: performance.now() + 5200,
        };
      }
    },
    options,
  );
  space.addEventListener(
    'reset',
    ({ transform }) => {
      cancel();
      if (!transform || !initialized || room.anchor || room.locked) return;
      // WebXR reports the new origin in the previous coordinate system.
      // Convert back so the roads stay put when the headset recenters.
      const height = world.position.y;
      world.applyMatrix4(new THREE.Matrix4().fromArray(transform.matrix).invert());
      if (height === 0) world.position.y = 0;
      plane.constant = -world.position.y;
    },
    options,
  );
  session.addEventListener(
    'end',
    () => {
      events.abort();
      cancel();
      scene.remove(...overlays);
      for (const obj of overlays) {
        obj.traverse((child) => {
          child.geometry?.dispose();
          child.material?.map?.dispose();
          child.material?.dispose();
        });
      }
      renderer.setClearColor(oldColor, oldAlpha);
      camera.copy(desktop, false);
      world.position.set(0, 0, 0);
      world.quaternion.identity();
    },
    { once: true },
  );

  return function update() {
    const frame = xr.getFrame();
    if (!frame) return;
    const now = performance.now();
    const viewer = frame.getViewerPose(space);
    followHead(viewer, now);
    if (initialized) {
      room.update(frame, head, Math.atan2(-forward.x, -forward.z));
      plane.constant = -world.position.y;
    }
    depth.update(viewer, world.position.y);
    if (room.locked && drag) cancel();
    hover.clear();
    pointer.group.visible = false;
    const sources = Array.from(session.inputSources);
    const tracked =
      session.visibilityState === 'visible'
        ? sources.filter((source) => frame.getPose(source.targetRaySpace, space))
        : [];
    const active = input.pick(sources, tracked, drag?.inputSource);
    const hit = active && aim(frame, active, true);
    if (drag) move(hit, false);
    if (hit?.action) hover.add(hit.action);
    // The other hand can always switch control, but it never draws a second
    // pointer, places a toy, or interrupts the active hand's stroke.
    if (!drag && tracked.some((source) => source !== active && aim(frame, source)?.action === 'hand')) {
      hover.add('hand');
    }
    api.hover(drag || heightMode || hit?.ui || hit?.tooFar ? null : (hit ?? null));
    if (pending && now >= pending.until) pending = null;
    if (feedback && now >= feedback.until) feedback = null;
    const state = api.state();
    state.locked = room.locked;
    state.canMove = room.canMove;
    state.hand = input.side;
    state.depth = depth;
    const missing = !active && tracked.length ? 'Mit der anderen Hand auf „Hand wechseln“ zielen.' : '';
    const hint = prompts[pending?.action] || room.hint || feedback?.text || missing || state.message;
    toolbar.paint(state, hover, heightMode, room.height, hint);
  };
}

export function setupXR(context) {
  const { renderer, button, api } = context;
  const startDepth = createOcclusion(renderer, context.materials);
  button.hidden = false;
  let update;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local-floor');
  button.disabled = false;
  button.addEventListener('click', async () => {
    button.disabled = true;
    let session;
    try {
      const request = await requestAR(navigator.xr);
      session = request.session;
      if (session.environmentBlendMode !== 'alpha-blend') {
        throw new Error('Passthrough unavailable');
      }
      await renderer.xr.setSession(session);
      update = playSession(context, session, startDepth(session, request.depthError));
      session.addEventListener(
        'end',
        () => {
          update = null;
          button.disabled = false;
        },
        { once: true },
      );
    } catch (error) {
      if (session) await session.end().catch(() => {});
      button.disabled = false;
      api.notify('Passthrough konnte nicht starten. Prüfe die XR-Berechtigung im Quest Browser.');
      console.warn('WebXR', error);
    }
  });

  return () => update?.();
}
