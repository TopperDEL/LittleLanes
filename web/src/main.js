import { MIN_RUNWAY, MAX_RUNWAY, JET_RUNWAY, runwayFrom } from './runway.js';
import { playableTown } from './city-store.js';
import { addGarland, fitsGarland, removeToy } from './garlands.js';
import { showcase } from './showcase.js';
import { Services, access, buildJob } from './services.js';
import { usageLabel } from './usage.js';
import * as T from 'three';
import {
  profile,
  roadWidth,
  streetOverlaps,
  sectionOf,
  changeSection,
  onRoad,
  blank,
  demo,
  clamp,
  validPoint,
  distance,
  addPath,
  nearest,
  snap,
  prune,
  simplify,
  hitToy,
  blocked,
  runwayConflict,
} from './map.js';
import {
  MIN_SIZE,
  MAX_SIZE,
  DEFAULT_SIZE,
  sizeOf,
  metres,
  scaleControls,
  resized,
  applyScale,
  sampleOffset,
} from './scale.js';
import { Traffic } from './traffic.js';
import { makeModel } from './models.js';
import { landscape, batch } from './land.js';
import { setupXR } from './xr.js';
import { resetDepthUnpack } from './occlusion.js';
import { variants } from './packs.js';
import { welcome, unsupported, $ } from './ui.js';

welcome();
if (!navigator.xr || !window.isSecureContext) unsupported();
else
  navigator.xr.isSessionSupported('immersive-ar').then((supported) => {
    if (supported) start();
    else unsupported();
  }, unsupported);

function start() {
  const canvas = $('game'),
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.1, 360);
  // Keep the room pose independent of the model scale and its pivot.
  const root = new T.Group(),
    world = new T.Group();
  scene.add(root);
  root.add(world);
  let renderer;
  try {
    renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (e) {
    const msg = document.createElement('p');
    msg.textContent =
      'Little Lanes braucht WebGL 2. Bitte öffne das Spiel in einem Browser mit aktivierter Grafikbeschleunigung.';
    $('status').textContent = msg.textContent;
    return;
  }
  const sun = new T.DirectionalLight(0xffefd7, 2.24);
  sun.position.set(-72, 104, 49);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.021;
  sun.shadow.bias = -0.00015;
  sun.shadow.radius = 2;
  world.add(sun, sun.target, new T.HemisphereLight(0xfffaff, 0xd1d3da, 1.94));

  const storage = 'littlelanes-xr-v1';
  let town = blank(),
    paused = false,
    tool = 'road',
    models = { car: 0, house: 0, tree: 0 },
    audio,
    timer;
  let roadsVisible = true,
    saved = null,
    handleId = null,
    height = 0;
  const history = [],
    future = [];
  function notify(msg, ms = 2300) {
    clearTimeout(timer);
    $('toast').textContent = msg;
    $('toast').hidden = !msg;
    if (msg) timer = setTimeout(() => notify(''), ms);
  }
  function readSave() {
    try {
      const data = JSON.parse(localStorage.getItem(storage));
      if (data?.nodes && data?.items && data?.edges && data?.cars) return playableTown(data);
    } catch {
      notify('Der Browser blockiert das Speichern.');
    }
    return null;
  }
  function snapshot() {
    return { ...town, handleId, height };
  }
  function save(data = snapshot()) {
    // Write the anchor handle and the layout atomically. Never save XR poses,
    // passthrough imagery, room meshes, or access tokens on a server.
    try {
      localStorage.setItem(storage, JSON.stringify(data));
      return true;
    } catch {
      notify('Speichern im Browser nicht möglich');
      return false;
    }
  }
  function tone(hz = 480) {
    if (!window.AudioContext) return;
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
    const osc = audio.createOscillator(),
      gain = audio.createGain(),
      t = audio.currentTime;
    osc.frequency.setValueAtTime(hz, t);
    osc.frequency.exponentialRampToValueAtTime(hz * 1.58, t + 0.09);
    gain.gain.setValueAtTime(0.055, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.145);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }
  const routes = new Services((msg) => {
    if (!$('toast').textContent) notify(msg, 2000);
    tone(620);
  }, save);
  const current = () => variants[tool]?.[models[tool]];
  let traffic, land, drag, roadStart, stats;
  let drawing = profile(),
    selected = null;
  function selection() {
    return selected && town.edges.find((e) => e.a === selected.a && e.b === selected.b);
  }
  function markSelection() {
    const edge = selection();
    if (!edge) selected = null;
    land.highlight(edge ? sectionOf(town, edge) : null);
  }
  function configure(property) {
    const edge = selection();
    if (tool === 'edit' && !edge) return notify('Wähle zuerst einen Straßenabschnitt.');
    if (tool !== 'edit' && tool !== 'road') return;
    const before = edge ? profile(edge) : drawing;
    const choices = property === 'lanes' ? [1, 2, 3] : ['both', 'forward', 'reverse'];
    const first = choices.indexOf(before[property]);
    for (let i = 1; i < choices.length; i++) {
      const after = { ...before, [property]: choices[(first + i) % choices.length] };
      if (!edge) {
        drawing = after;
        tone(395);
        return;
      }
      const next = structuredClone(town);
      if (!changeSection(next, next.edges[town.edges.indexOf(edge)], after)) continue;
      edit(next);
      if (i > 1) notify('Zu wenig Platz für die breitere Straße. Nächste passende Einstellung aktiv.');
      return;
    }
    notify('Für weitere Spuren fehlt Platz. Versetze zuerst die Objekte daneben.');
  }
  const motorPool = new Map(),
    vehicles = new Map();
  const trace = new T.Group(),
    pathMesh = new T.Mesh(
      new T.PlaneGeometry(1, 1),
      new T.MeshBasicMaterial({ color: 0x314866, transparent: true, opacity: 0.65, depthWrite: false }),
    );
  pathMesh.rotation.x = -Math.PI / 2;
  const ring = new T.Mesh(
    new T.RingGeometry(0.24, 0.34, 32),
    new T.MeshBasicMaterial({ color: 0xffe536, depthTest: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.renderOrder = 8;
  ring.visible = false;
  world.add(trace, ring);
  function handle(p) {
    ring.visible = !!p;
    if (p) ring.position.set(p.x, 0.056, p.z);
  }
  const guides = [];
  function preview(points) {
    trace.clear();
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i];
      const m = guides[i] ?? (guides[i] = pathMesh.clone());
      m.position.set((a.x + b.x) / 2, 0.035, (a.z + b.z) / 2);
      m.rotation.order = 'YXZ';
      m.rotation.y = Math.atan2(a.z - b.z, b.x - a.x);
      m.scale.set(distance(a, b) + 0.16, roadWidth(drawing) - 0.26, 1);
      trace.add(m);
    }
    handle(points.at(-1));
  }
  let runwayStart, runwayTip, lightStart, post, sample, sampleTarget, trial, cityPreview;
  function cancelGarland() {
    lightStart = null;
    if (post) post.visible = false;
  }
  function cancel() {
    cancelGarland();
    runwayStart = runwayTip = null;
    if (sample) {
      sample = null;
      if (trial || cityPreview) {
        traffic = cityPreview ?? trial.traffic;
        trial = cityPreview = null;
        for (const obj of vehicles.values()) world.remove(obj);
        vehicles.clear();
        world.visible = true;
        land.setRoadsVisible(roadsVisible);
        rebuild(false);
      } else {
        world.visible = true;
        land.setRoadsVisible(roadsVisible);
        rebuild();
      }
    }
    hideGhost();
    drag = roadStart = undefined;
    handle(null);
    trace.clear();
    notify('');
  }

  function rebuild(resetCars = true, terrain = true, layout = town) {
    applyScale(world, layout);
    if (!terrain) land.resizeShadows();
    if (terrain) {
      land.rebuild(layout);
      markSelection();
    }
    if (resetCars) {
      traffic = new Traffic(layout, layout.cars);
      for (const obj of vehicles.values()) world.remove(obj);
      vehicles.clear();
    }
    if (!sample) routes.sync(layout, traffic.cars);
    stats = usageLabel(layout, traffic.cars.length);
    for (const [id, obj] of vehicles) {
      if (!traffic.cars.some((c) => c.id === id)) {
        world.remove(obj);
        vehicles.delete(id);
      }
    }
    for (const car of traffic.cars) {
      if (vehicles.has(car.id)) continue;
      if (!motorPool.has(car.variant)) motorPool.set(car.variant, batch(makeModel('car', car.variant)));
      const obj = motorPool.get(car.variant).clone();
      vehicles.set(car.id, obj);
      world.add(obj);
    }
  }
  function edit(next, resetCars = true, terrain = true) {
    history.push(town);
    if (history.length > 60) history.shift();
    future.length = 0;
    town = next;
    save();
    rebuild(resetCars, terrain);
    tone();
  }
  function undo() {
    if (roadStart || drag || lightStart || runwayStart) {
      cancel();
      return;
    }
    if (history.length) {
      future.push(town);
      town = history.pop();
      save();
      rebuild();
      tone(270);
    }
  }
  function redo() {
    cancel();
    if (future.length) {
      history.push(town);
      town = future.pop();
      save();
      rebuild();
      tone();
    }
  }
  function setTool(id) {
    cancel();
    selected = null;
    markSelection();
    tool = id;
    if (id === 'edit' && !roadsVisible) {
      roadsVisible = true;
      land.setRoadsVisible(true);
    }
    tone(350);
  }
  function choose(i) {
    if (!variants[tool]?.[i]) return;
    hideGhost();
    cancelGarland();
    if (runwayStart) handle(null);
    runwayStart = runwayTip = null;
    models[tool] = i;
    tone(395);
  }
  function pause() {
    paused = !paused;
    tone(paused ? 260 : 590);
  }
  let ghost;
  const ghostPaint = new T.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.66,
    depthWrite: false,
  });
  function hideGhost() {
    if (!ghost) return;
    world.remove(ghost);
    ghost.geometry.dispose();
    ghost = null;
  }
  function plot(p, hit) {
    const [type, variant] = current();
    return { type, variant, ...p, yaw: hit.d < 5 ? Math.atan2(hit.at.x - p.x, hit.at.z - p.z) : 0 };
  }
  function allowed(obj) {
    return !blocked(obj, town.items) && !streetOverlaps(town, obj);
  }
  const cm = units => Math.round(units * metres(town) * 100) + ' cm';
  function runwayError(strip) {
    if (strip.length < MIN_RUNWAY) return 'Zu kurz · ab ' + cm(MIN_RUNWAY);
    if (strip.length > MAX_RUNWAY) return 'Zu lang · bis ' + cm(MAX_RUNWAY);
    if (!allowed(strip)) return 'Halte Bahn und Anflug frei.';
    return '';
  }
  function previewRunway(a, b) {
    const strip = runwayFrom(a, b), error = runwayError(strip);
    runwayTip = cm(strip.length) + ' · ' + (error || (strip.variant ? 'Jet' : 'Doppeldecker · Jet ab ' + cm(JET_RUNWAY)));
    if (!ghost) {
      const field = makeModel('airfield');
      field.remove(field.getObjectByName('plane'));
      ghost = batch(field);
      ghost.material = ghostPaint;
      ghost.castShadow = false;
      world.add(ghost);
    }
    ghost.position.set(strip.x, 0.02, strip.z);
    ghost.rotation.y = strip.yaw;
    ghost.scale.z = Math.max(0.01, strip.length / 8);
    ghostPaint.color.set(error ? 0xff4444 : 0xffffff);
  }
  function placeRunway(a, b) {
    hideGhost();
    runwayTip = null;
    if (!runwayStart && distance(a, b) < 0.36) {
      runwayStart = a;
      handle(a);
      return;
    }
    const strip = runwayFrom(runwayStart ?? a, b);
    const error = runwayError(strip);
    if (error) {
      if (runwayStart) handle(runwayStart);
      return notify(error);
    }
    if (town.items.length >= 200) return notify('Die Stadt ist voll.');
    const next = structuredClone(town);
    strip.id = next.serial++;
    next.items.push(strip);
    runwayStart = null;
    handle(null);
    edit(next, false);
    notify(strip.variant ? 'Landebahn für Jets und kleine Flugzeuge.' : 'Landebahn für kleine Flugzeuge.');
  }
  function hover(p) {
    if (drag) return;
    if (roadStart) {
      if (p) preview([roadStart, snap(town, p, roadStart)]);
      else {
        trace.clear();
        handle(roadStart);
      }
      return;
    }
    if (!p || !validPoint(p) || !current()) {
      hideGhost();
      return;
    }
    if (current()[0] === 'airfield') {
      if (runwayStart) return previewRunway(runwayStart, p);
      handle(p);
      return;
    }
    const hit = nearest(town, p),
      obj = plot(p, hit);
    const isCar = obj.type === 'car';
    if (!ghost) {
      ghost = batch(makeModel(obj.type, obj.variant));
      ghost.material = ghostPaint;
      ghost.castShadow = false;
      world.add(ghost);
    }
    const ok = isCar ? onRoad(hit, 0.31) : allowed(obj) && (!lightStart || fitsGarland(lightStart, obj));
    ghostPaint.color.set(ok ? 0xffffff : 0xff4444);
    ghost.position.set(p.x, 0.13, p.z);
    if (isCar && ok) {
      const dx = hit.b.x - hit.a.x,
        dz = hit.b.z - hit.a.z;
      const side = dx * (p.z - hit.at.z) - dz * (p.x - hit.at.x);
      const { direction } = profile(hit.edge);
      const backwards = direction === 'reverse' || (direction === 'both' && side < 0);
      ghost.rotation.y = Math.atan2(dx, dz) + (backwards ? Math.PI : 0);
    } else ghost.rotation.y = obj.yaw;
  }
  function place(p) {
    if (tool === 'edit') {
      const hit = nearest(town, p);
      selected = onRoad(hit, 0.12) ? { a: hit.edge.a, b: hit.edge.b } : null;
      markSelection();
      if (selected) tone(410);
      else notify('Wähle einen Straßenabschnitt.');
      return;
    }
    const next = structuredClone(town);
    if (tool === 'erase') {
      const car = traffic.cars.find((c) => distance(c, p) < 0.64);
      if (car) {
        traffic.remove(car.id);
        next.cars = next.cars.filter((c) => c.id !== car.id);
        return edit(next, false, false);
      }
      const i = next.items.findIndex((o) => hitToy(o, p));
      if (i !== -1) {
        removeToy(next, i);
        return edit(next, false);
      }
      const hit = nearest(next, p);
      if (!onRoad(hit, 0.08)) return notify('Ziele auf ein Spielzeug oder eine Straße.');
      next.edges.splice(next.edges.indexOf(hit.edge), 1);
      prune(next);
      return edit(next);
    }
    const [type, variant] = current(),
      hit = nearest(town, p);
    if (type === 'car') {
      if (!onRoad(hit, 0.31)) return notify('Setze dein Auto auf eine Straße.');
      if (next.cars.length >= 32) return notify('Es sind schon 32 Autos unterwegs.');
      const car = { id: next.serial++, variant, ...p };
      next.cars.push(car);
      if (!traffic.add(car)) return notify('Hier ist es voll. Wähle eine andere Stelle.');
      edit(next, false, false);
    } else {
      const obj = plot(p, hit);
      if (next.items.length >= 200) return notify('Die Stadt ist voll.');
      if (!allowed(obj)) return notify('Wähle einen freien Platz.');
      if (type === 'lightPost') {
        if (next.items.length > 198) return notify('Eine Lichterkette braucht zwei freie Plätze.');
        if (!lightStart) {
          if (!post) {
            post = batch(makeModel('lightPost'));
            world.add(post);
          }
          post.visible = true;
          post.position.set(obj.x, 0, obj.z);
          lightStart = obj;
          return notify('Wähle den zweiten Pfosten. Rot heißt, er passt hier nicht.');
        }
        if (!addGarland(next, lightStart, obj)) return notify('Ändere den Abstand, bis die rote Markierung verschwindet.');
        cancelGarland();
        return edit(next, false);
      }
      if (type === 'stop' || type === 'depot') {
        if (!access(town, obj)) notify('Für Touren braucht dieses Modell eine Straße in der Nähe.');
      }
      if (type === 'airfield' || type === 'stop' || (type === 'depot' && variant === buildJob)) obj.id = next.serial++;
      next.items.push(obj);
      edit(next, false);
    }
  }

  function down(p) {
    hideGhost();
    if (!validPoint(p)) return;

    notify('');
    drag = { start: p, points: [roadStart || snap(town, p)] };
    if (tool === 'road') handle(drag.points[0]);
  }
  function move(p) {
    if (drag && current()?.[0] === 'airfield') return previewRunway(runwayStart ?? drag.start, p);
    if (!drag || tool !== 'road') return;
    const q = p;
    if (!roadStart && distance(q, drag.points.at(-1)) > 0.32 && drag.points.length < 170) drag.points.push(q);
    preview([...drag.points, snap(town, p, drag.points[0])]);
  }
  function up(p) {
    if (!drag) return;
    const { start, points } = drag;
    drag = undefined;
    trace.clear();
    handle(null);
    if (current()?.[0] === 'airfield') return placeRunway(start, p);
    if (tool !== 'road') return place(start);
    const end = snap(town, p, points[0]);
    if (!roadStart && distance(start, p) < 0.36 && points.length < 3) {
      roadStart = points[0];
      handle(roadStart);
      tone(335);
      return notify('Wähle den Endpunkt deiner Straße.');
    }
    function retry(message) {
      if (roadStart) handle(roadStart);
      notify(message);
    }
    if (points.length > 1 && distance(points.at(-1), end) < 1.1) points.pop();
    const path = simplify([...points, end]);
    if (path.length === 2 && distance(path[0], end) < 0.55)
      return retry('Wähle einen etwas weiter entfernten Endpunkt.');
    const next = structuredClone(town);
    const stroke = next.serial;
    addPath(next, path, drawing);
    const added = { nodes: next.nodes, edges: next.edges.filter((e) => e.stroke === stroke) };
    if (!added.edges.length) return retry('Hier liegt bereits eine Straße. Wähle einen anderen Endpunkt.');
    if (next.edges.length > 500) return retry('500 Straßenabschnitte erreicht. Entferne zuerst eine Straße.');
    const obstacle = next.items.find((o) => streetOverlaps(added, o));
    if (obstacle) return retry('Ein Spielzeug ist im Weg. Wähle eine andere Strecke.');
    roadStart = null;
    edit(next);
  }
  const api = {
    down,
    move,
    up,
    cancel,
    setTool,
    choose,
    undo,
    redo,
    pause,
    notify,
    hover,
    unsupported,
    resize(step) {
      const next = resized(town, step, traffic.cars);
      if (next === town) return;
      if (runwayConflict(next))
        return notify('Die Flugbahn braucht mehr Platz. Versetze zuerst den Flugplatz.');
      cancel();
      edit(next);
    },
    lanes() {
      configure('lanes');
    },
    direction() {
      configure('direction');
    },
    toggleRoads() {
      roadsVisible = !roadsVisible;
      land.setRoadsVisible(roadsVisible);
    },
    reset() {
      routes.clear();
      setTool('road');
      edit({ ...blank(), size: sizeOf(town) });
    },
    snapshot,
    previewCity(data) {
      cancel();
      cityPreview = traffic;
      sampleTarget = null;
      sample = data;
      land.setRoadsVisible(true);
      world.visible = false;
      rebuild(true, true, sample);
    },
    loadCity(data) {
      if (!save(data)) throw new Error('Speicher voll oder gesperrt. Stadt nicht geladen.');
      // The named record stays untouched. Only the working copy autosaves.
      sample = cityPreview = null;
      cancel();
      const { handleId: id, height: y, ...layout } = data;
      handleId = id ?? null;
      height = y ?? 0;
      tool = 'road';
      selected = null;
      town = layout;
      history.length = future.length = 0;
      paused = false;
      routes.clear();
      roadsVisible = world.visible = true;
      land.setRoadsVisible(true);
      rebuild();
    },
    previewSample(testPacks = false) {
      setTool('road');
      sampleTarget = null;
      if (testPacks) {
        // Only the renderer is shared. Never replace the player's layout,
        // driver positions, pause state, history, route progress or save.
        trial = { traffic, routes: new Services(() => {}), paused: false, running: false };
        sample = showcase();
      } else sample = { ...demo(), size: sizeOf(town) };
      land.setRoadsVisible(true);
      world.visible = false;
      rebuild(true, true, sample);
      if (trial) trial.routes.sync(sample, traffic.cars);
    },
    moveSample(target) {
      if (!sample) return;
      sampleTarget = target;
      sample.offset = sampleOffset(sample, target);
      world.visible = true;
      applyScale(world, sample);
    },
    scaleSample(step) {
      if (!sample) return;
      sample.size = clamp(sample.size + step * 5, MIN_SIZE, MAX_SIZE);
      if (sampleTarget) sample.offset = sampleOffset(sample, sampleTarget);
      applyScale(world, sample);
      land.resizeShadows();
    },
    toggleEvening() {
      if (trial) {
        sample.evening = !sample.evening;
        land.setEvening(sample.evening);
      } else {
        cancel();
        edit({ ...structuredClone(town), evening: !town.evening }, false);
      }
    },
    pauseTrial() {
      if (trial) trial.paused = !trial.paused;
    },
    placeSample() {
      if (cityPreview || !sample?.offset) return false;
      if (trial) {
        trial.running = true;
        return 'trial';
      }
      routes.clear();
      const next = sample;
      sample = null;
      roadsVisible = true;
      edit(next);
      return true;
    },
    begin() {
      routes.clear();
      cancel();
      tool = 'road';
      drawing = profile();
      selected = null;
      models = { car: 0, house: 0, tree: 0 };
      paused = false;
      saved = readSave();
      handleId = null;
      height = 0;
      town = { ...blank(), size: saved?.size ?? DEFAULT_SIZE };
      history.length = future.length = 0;
      roadsVisible = true;
      land.setRoadsVisible(true);
      rebuild();
      return saved;
    },
    restore() {
      if (!saved) return;
      const { handleId: id, height: y, ...layout } = saved;
      handleId = id || null;
      height = y || 0;
      selected = null;
      routes.clear();
      town = structuredClone(layout);
      history.length = future.length = 0;
      save();
      rebuild();
    },
    setHandle(id) {
      handleId = id;
      return save();
    },
    setHeight(y) {
      height = y;
      if (town.edges.length || town.items.length) save();
    },
    state: () => ({
      tool,
      ...profile(selection() || drawing),
      ...scaleControls(sample ?? town, selection() || drawing),
      selected: !!selection(),
      paused,
      roadsVisible,
      message: $('toast').textContent,
      occupied: !!(town.edges.length || town.items.length),
      hasSave: !!(saved?.items.length || saved?.edges.length),
      choices: models,
      trialTours: trial?.routes.completed,
      trialPaused: trial?.paused,
      stats: routes.completed ? stats + '   ·   Touren ' + routes.completed : stats,
      roadStarted: !!roadStart,
      evening: !!(sample ?? town).evening,
      runwayTip: current()?.[0] === 'airfield' && (runwayTip ||
        ('Ziehe ' + cm(MIN_RUNWAY) + ' bis ' + cm(MAX_RUNWAY) + ' · Jet ab ' + cm(JET_RUNWAY))),
      lightStarted: !!lightStart,
      undo: !!(history.length || roadStart || lightStart || runwayStart),
      redo: !!future.length,
    }),
  };
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  land = landscape(world, sun);
  const updateXR = setupXR({
    renderer,
    scene,
    world: root,
    content: world,
    setDirection: land.setDirection,
    camera,
    button: $('xr'),
    api,
    materials: [...land.materials, pathMesh.material, ghostPaint],
  });
  let last = 0;
  renderer.setAnimationLoop((time) => {
    if (!renderer.xr.isPresenting) return;
    const dt = clamp((time - last) / 1000, 0, 0.1);
    last = time;
    updateXR();
    if (!traffic) return;
    if (root.visible && (trial ? trial.running && !trial.paused : !paused && !sample)) {
      const currentRoutes = trial?.routes ?? routes;
      traffic.update(dt);
      currentRoutes.step(dt, traffic);
      land.step(dt, currentRoutes.stops, currentRoutes.sites);
    }
    for (const car of traffic.cars) {
      const obj = vehicles.get(car.id);
      obj.position.set(car.x, 0.014, car.z);
      obj.rotation.y = car.yaw;
    }
    renderer.render(scene, camera);
    resetDepthUnpack(renderer.getContext());
  });
}
