import { heightAt } from './terrain.js';
import * as T from 'three';
import { clamp, distance } from './map.js';

const red = 0xed3e33, cream = 0xfff3d9, blue = 0x26456c, gold = 0xffb228;
const teal = 0x119695, sky = 0x58cce5, ink = 0x332640, oak = 0x9f542a;
const sides = [-1, 1], tau = 2 * Math.PI;
const padHeight = 0.091, matHeight = 0.119;
const cloth = new Map(), canopies = new Map();

// Alternating gores bulge slightly between the seams. One mesh for each
// paint keeps the same model usable in the menu, ghost and instance batch.
function canopy(g, rings, panels, palette) {
  if (!canopies.has(palette)) canopies.set(palette, sew(rings, panels, palette));
  for (const [geometry, material] of canopies.get(palette)) g.add(new T.Mesh(geometry, material));
}

function sew(rings, panels, palette) {
  const faces = new Map();
  function vertex(j, i) {
    const [y, radius] = rings[j], angle = tau * i / (panels * 3);
    const r = i % 3 ? radius : radius * 0.953;
    return [r * Math.sin(angle), y, r * Math.cos(angle)];
  }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < panels * 3; i++) {
    const color = palette(j, Math.floor(i / 3));
    if (!faces.has(color)) faces.set(color, []);
    const a = vertex(j, i), b = vertex(j, i + 1), c = vertex(j + 1, i + 1), d = vertex(j + 1, i);
    faces.get(color).push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  return Array.from(faces, ([color, vertices]) => {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    if (!cloth.has(color)) cloth.set(color, new T.MeshLambertMaterial({ color }));
    return [geometry, cloth.get(color)];
  });
}

const colors = [
  (j, i) => j === 0 || j === 9 ? gold : i % 2 ? red : cream,
  (j, i) => {
    if (j === 0 || j === 9) return gold;
    if (j === 1 || j === 8) return blue;
    return (i + j) % 2 ? teal : i % 2 ? sky : cream;
  },
  j => [1, 3, 7].includes(j) ? ink : 0xffbd20,
];

function bee(g, { round, leaves, box }) {
  for (const s of sides) {
    const oval = (c, x, y, z, w, h, d) => leaves(g, c, x * s, y, z, w, h, d, 1);
    oval(0xbdeff7, 0.834, 1.821, -0.18, 0.434, 0.971, 0.262).rotation.z = -s * 0.68;
    oval(cream, 0.895, 1.922, -0.091, 0.17, 0.55, 0.112).rotation.z = -s * 0.68;
    oval(ink, 0.257, 1.741, 0.77, 0.142, 0.209, 0.11);
    oval(cream, 0.243, 1.779, 0.819, 0.051, 0.061, 0.035);
    oval(0xff7d60, 0.411, 1.588, 0.676, 0.153, 0.093, 0.095);
    box(g, ink, s * 0.068, 1.564, 0.815, 0.158, 0.035, 0.037).rotation.z = s * 0.36;
    round(g, ink, s * 0.311, 2.598, 0.14, 0.029, 0.406, 1, 6).rotation.z = -s * 0.44;
    oval(ink, 0.4, 2.787, 0.14, 0.18, 0.18, 0.18);
  }
}

function balloon(g, variant, kit) {
  const { round, box } = kit;
  const rings = [
    [0.711, 0.196], [0.809, 0.261], [1.035, 0.461], [1.272, 0.662],
    [1.479, 0.776], [1.696, 0.84], [1.883, 0.846], [2.089, 0.792],
    [2.292, 0.673], [2.477, 0.457], [2.568, 0.192],
  ];
  canopy(g, rings, 12, colors[variant]);
  if (variant === 2) bee(g, kit);
  round(g, variant === 0 ? red : blue, 0, 2.565, 0, 0.211, 0.048, 0.82);
  round(g, gold, 0, 2.597, 0, 0.096, 0.041, 0.85);
  round(g, ink, 0, 0.702, 0, 0.205, 0.037, 1.06);
  // Woven basket, raised rim, suspension cables and burner cup.
  round(g, 0xd88739, 0, 0.14, 0, 0.222, 0.28, 1.29, 8);
  round(g, oak, 0, 0.276, 0, 0.309, 0.065, 1, 8);
  round(g, ink, 0, 0.31, 0, 0.246, 0.01, 1, 8);
  for (const y of [0.042, 0.135, 0.22])
    round(g, oak, 0, y, 0, 0.233 + 0.23 * y, 0.021, 1, 8);
  for (const x of sides) for (const z of sides)
    box(g, ink, x * 0.154, 0.496, z * 0.154, 0.028, 0.487, 0.028).rotation.set(-z * 0.104, 0, x * 0.104);
  round(g, blue, 0, 0.348, 0, 0.073, 0.103, 1.48, 8);
}

function flame(g, { leaves }) {
  leaves(g, 0xff6214, 0, 0.138, 0, 0.211, 0.331, 0.211, 1);
  leaves(g, 0xffea65, 0, 0.088, 0, 0.229, 0.186, 0.229, 1);
}

function parcel(g, { box }) {
  box(g, gold, 0, 0.143, 0, 0.399, 0.286, 0.293, 0.026);
  box(g, red, 0, 0.148, 0, 0.058, 0.293, 0.304);
  box(g, red, 0, 0.148, 0, 0.41, 0.298, 0.049);
  box(g, cream, 0.113, 0.295, 0.062, 0.123, 0.016, 0.076).rotation.y = -0.24;
  for (const s of sides) box(g, red, s * 0.052, 0.338, 0, 0.123, 0.049, 0.047).rotation.z = s * 0.46;
}

const stripes = (_, i) => i % 2 ? red : cream;
function chute(g, { box, round }) {
  canopy(g, [[0.878, 0.532], [1.04, 0.467], [1.159, 0.314], [1.222, 0.097]], 8, stripes);
  round(g, red, 0, 1.219, 0, 0.103, 0.025);
  for (const s of sides) {
    box(g, blue, s * 0.327, 0.566, 0, 0.017, 0.768, 0.017).rotation.z = -s * 0.532;
    box(g, blue, 0, 0.566, s * 0.314, 0.017, 0.775, 0.017).rotation.x = s * 0.588;
  }
}

function pad(g, { round, box }) {
  round(g, blue, 0, 0.033, 0, 0.736, 0.066, 0.96, 16);
  round(g, cream, 0, 0.073, 0, 0.63, 0.027, 1, 16);
  round(g, teal, 0, 0.085, 0, 0.456, 0.012, 1, 16);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    box(g, gold, 0.574 * Math.sin(a), padHeight, 0.574 * Math.cos(a), 0.182, 0.031, 0.122).rotation.y = a;
  }
}

function mat(g, { round, box }) {
  round(g, blue, 0, 0.028, 0, 1.009, 0.056, 0.98, 24);
  round(g, gold, 0, 0.059, 0, 0.921, 0.029, 1, 24);
  round(g, teal, 0, 0.077, 0, 0.801, 0.021, 1, 24);
  box(g, cream, 0, 0.096, 0, 1.007, 0.018, 0.654);
  for (const s of sides)
    box(g, blue, s * 0.233, 0.108, -0.105, 0.611, 0.01, 0.053).rotation.y = s * 0.66;
  round(g, red, 0, 0.112, 0.073, 0.107, 0.012, 1);
  // A post box beside the landing spot keeps the flat mat recognisable
  // even when a player looks across the room at a shallow angle.
  box(g, blue, 0.673, 0.28, -0.594, 0.094, 0.479, 0.102);
  box(g, red, 0.673, 0.576, -0.594, 0.365, 0.381, 0.346, 0.059);
  box(g, ink, 0.673, 0.638, -0.42, 0.239, 0.058, 0.029);
  box(g, cream, 0.673, 0.511, -0.416, 0.164, 0.087, 0.023);
}

// A small round confirmation sign rises from the letter box on delivery.
function received(g, { round, box }) {
  round(g, blue, 0, 0.209, 0, 0.024, 0.417, 1, 6);
  round(g, 0x24b758, 0, 0.44, 0, 0.262, 0.084, 1, 14).rotation.x = 1.05;
  for (const s of sides) {
    const mark = box(g, cream, s * 0.067, s < 0 ? 0.419 : 0.466, s < 0 ? 0.076 : 0.048,
      s < 0 ? 0.151 : 0.248, 0.061, 0.052);
    mark.rotation.set(-0.52, 0, s < 0 ? -0.717 : 0.771);
  }
}

function pole(g, { round, box }) {
  round(g, blue, 0, 0.053, 0, 0.499, 0.106, 0.87, 12);
  round(g, gold, 0, 0.155, 0, 0.192, 0.128, 0.72, 10);
  round(g, blue, 0, 0.918, 0, 0.065, 1.52, 0.735, 9);
  for (const y of [0.28, 1.428, 1.696]) round(g, gold, 0, y, 0, 0.091, 0.077, 1, 10);
  for (const yaw of [0, Math.PI / 2]) box(g, blue, 0, 1.186, 0, 1.116, 0.049, 0.049).rotation.y = yaw;
  for (const s of sides) {
    round(g, gold, 0.533 * s, 1.186, 0, 0.091, 0.135, 0.78, 4);
    round(g, s > 0 ? red : cream, 0, 1.186, s * 0.533, 0.091, 0.135, 0.78, 4);
  }
}

function vane(g, { box, round, leaves }) {
  box(g, gold, 0, 1.584, 0, 0.062, 0.062, 1.583);
  round(g, red, 0, 1.584, 0.847, 0.143, 0.346, 0.047, 5).rotation.x = Math.PI / 2;
  for (const s of sides) box(g, teal, 0, 1.584 + s * 0.067, -0.762,
    0.102, 0.148, 0.302).rotation.x = s * 0.356;
  // Enamel rooster, facing downwind along the arrow.
  for (let i = 0; i < 3; i++) leaves(g, [blue, teal, sky][i], 0, 2.142 - i * 0.08,
    -0.414 - i * 0.054, 0.177, 0.648, 0.222, 1).rotation.x = -0.521 - i * 0.344;
  leaves(g, 0xf57726, 0, 1.986, -0.074, 0.389, 0.568, 0.759, 1);
  leaves(g, gold, 0, 2.253, 0.192, 0.399, 0.438, 0.413, 1);
  round(g, 0xff851f, 0, 2.235, 0.429, 0.089, 0.192, 0.05, 6).rotation.x = Math.PI / 2;
  leaves(g, red, 0, 2.129, 0.338, 0.104, 0.196, 0.129, 1);
  for (let i = 0; i < 3; i++)
    leaves(g, red, 0, 2.427 + i * 0.025, 0.054 + i * 0.093, 0.137, 0.182, 0.133, 1);
  for (const s of sides) {
    leaves(g, ink, s * 0.161, 2.285, 0.288, 0.066, 0.076, 0.068, 1);
    leaves(g, red, s * 0.173, 1.987, -0.147, 0.112, 0.292, 0.415, 1).rotation.x = 0.612;
  }
}

function envelope(variant) {
  return (g, kit) => balloon(g, variant, kit);
}
const models = {
  post: envelope(0), check: envelope(1), bee: envelope(2),
  flame, parcel, chute, pad, mat, received, pole, vane,
};
const shells = ['post', 'check', 'bee'];

export function balloonBadge(g, variant, kit) {
  if (variant < 3) {
    pad(g, kit);
    const craft = kit.group(g, 0, padHeight, 0);
    balloon(craft, variant, kit);
    flame(kit.group(craft, 0, 0.401, 0), kit);
    parcel(kit.group(craft, 0, 0.007, 0.367), kit);
  } else if (variant === 3) mat(g, kit);
  else if (variant === 4) {
    pole(g, kit);
    vane(kit.group(g, 0, 0, 0), kit);
  } else throw new RangeError('Unknown balloon toy: ' + variant);
}

function ease(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

const liftTime = 3.55, lowerTime = 1.15, dropTime = 3.15, returnDelay = 4.05, landingTime = 2.8;
const dropHeight = 3.21;
function direction(item, time) {
  return item.yaw + 0.26 * Math.sin(0.82 * time + item.id);
}

// Sample the nearest vane at takeoff. Editing it in flight changes the next
// journey without teleporting the current balloon or its falling parcel.
function departure(home, mat, vanes, time) {
  let nearest, range = Infinity;
  for (const { item } of vanes) {
    const d = distance(item, home);
    if (d < range) { nearest = item; range = d; }
  }
  const wind = nearest ? direction(nearest, time) : -0.85 + 0.45 * Math.sin(time * 0.4);
  const length = distance(home, mat.item), travel = Math.max(2.5, length / 2);
  return {
    mat, time, travel, drift: Math.min(length * 0.23, nearest ? 1.6 : 0.68),
    dx: Math.sin(wind), dz: Math.cos(wind),
    end: time + liftTime + 2 * travel + lowerTime + returnDelay + landingTime,
  };
}

// A single instance buffer per moving part, independent of the number of
// balloons. Keep the baked geometry across edits, including undo/redo.
function instances(world, batch, kit) {
  const bright = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const templates = {}, meshes = {};
  const frame = new T.Object3D(), local = new T.Matrix4();
  function reserve(name, count) {
    const old = meshes[name];
    if (old && count && old.instanceMatrix.count >= count) return;
    if (old) {
      old.removeFromParent();
      old.dispose();
      delete meshes[name];
    }
    if (!count) return;
    if (!templates[name]) {
      const g = new T.Group();
      models[name](g, kit);
      templates[name] = batch(g);
    }
    const model = templates[name], glow = name === 'flame' || name === 'received';
    const mesh = new T.InstancedMesh(model.geometry, glow ? bright : model.material, count);
    mesh.name = 'balloon-' + name;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = !glow;
    world.add(mesh);
    meshes[name] = mesh;
  }
  function put(name, x, y, z, yaw, roll = 0, scale = 1) {
    frame.position.set(x, y, z);
    frame.rotation.set(0, yaw, roll, 'YXZ');
    frame.scale.setScalar(scale);
    frame.updateMatrix();
    const mesh = meshes[name];
    mesh.setMatrixAt(mesh.count++, frame.matrix);
  }
  // Coordinates relative to the most recent put(), e.g. the burner cup.
  function attach(name, x, y, z, scale, height = scale) {
    if (scale <= 0) return;
    local.makeScale(scale, height, scale).setPosition(x, y, z).premultiply(frame.matrix);
    const mesh = meshes[name];
    mesh.setMatrixAt(mesh.count++, local);
  }
  function start() {
    for (const key in meshes) meshes[key].count = 0;
  }
  function finish() {
    for (const key in meshes) {
      const mesh = meshes[key];
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return { reserve, put, attach, start, finish, materials: [bright] };
}

export function balloonView(world, batch, kit) {
  const { reserve, put, attach, start, finish, materials } = instances(world, batch, kit);
  let states = new Map(), pads = [], mats = [], vanes = [], time = 0, sequence = 0, clearance = 0;

  // Each journey holds an exclusive reservation through landing. Serve the
  // longest-waiting pilot and prefer a new destination when several are free.
  function dispatch() {
    for (const pad of pads) {
      if (!pad.flight || time < pad.flight.end) continue;
      pad.ready = pad.flight.end + 1.6;
      pad.flight.mat.busy = false;
      pad.flight = null;
    }
    while (mats.length) {
      let pilot, target;
      for (const p of pads)
        if (!p.flight && p.ready <= time && (!pilot || p.turn < pilot.turn)) pilot = p;
      if (!pilot) break;
      for (const m of mats) {
        if (m.busy) continue;
        if (!target || target.item.id === pilot.last ||
          (m.item.id !== pilot.last && m.turn < target.turn)) target = m;
      }
      if (!target) break;
      pilot.turn = target.turn = ++sequence;
      target.busy = true;
      pilot.last = target.item.id;
      pilot.flight = departure(pilot.item, target, vanes, time);
    }
  }

  function falling(flight, age, heading) {
    const target = flight.mat.item, u = clamp(age / dropTime, 0, 1);
    // Brief free fall, then the open canopy brakes the parcel to a soft stop.
    const fall = u < 0.27 ? 0.32 * (u / 0.27) ** 2 : 1 - 0.68 * ((1 - u) / 0.73) ** 2.5;
    const drift = 0.25 * Math.sin(Math.PI * u), offset = 0.367 * (1 - ease(u));
    const scale = 1 - ease((age - dropTime - 1.2) / 0.72);
    if (scale > 0) {
      put('parcel', target.x + offset * Math.sin(heading) + flight.dx * drift,
        target.elevation + matHeight + (dropHeight + 0.007 - matHeight) * (1 - fall),
        target.z + offset * Math.cos(heading) + flight.dz * drift,
        heading, drift * 0.6 * Math.sin(tau * u), scale);
      attach('chute', 0, 0, 0, ease((age - 0.64) / 0.56) * (1 - ease((u - 0.865) / 0.135)));
    }
    const show = ease((age - dropTime) / 0.28);
    flight.mat.sign = (show + 0.12 * Math.sin(Math.PI * show)) * (1 - ease((age - dropTime - 1.8) / 0.4));
  }

  function drawPilot({ item, flight }) {
    const phase = time * 1.45 + item.id, heading = item.yaw + 0.45;
    const deck = item.elevation + padHeight;
    let x = item.x, y = deck, z = item.z, air = 0, sway = 0, heat = 0, down = 0, age = -1;
    put('pad', x, item.elevation, z, item.yaw);
    if (flight) {
      const { time: departureTime, mat, travel, drift, dx, dz } = flight;
      const elapsed = time - departureTime, over = elapsed - liftTime - travel;
      age = over - lowerTime;
      const lift = ease((elapsed - 0.75) / landingTime), lower = ease(over / lowerTime);
      const rise = ease((age - 2.9) / (returnDelay - 2.9));
      const back = ease((age - returnDelay) / travel);
      down = ease((age - returnDelay - travel) / landingTime);
      const away = ease((elapsed - liftTime) / travel) - back;
      air = lift - down;
      sway = Math.sin(Math.PI * away);
      x += (mat.item.x - x) * away + dx * drift * sway;
      z += (mat.item.z - z) * away + dz * drift * sway;
      const altitude = Math.max(clearance, Math.max(item.elevation, mat.item.elevation) + 4.72) + (item.id % 3) * 0.56;
      const release = mat.item.elevation + dropHeight;
      y += (altitude - deck) * air - (altitude - release) * (lower - rise) + 0.21 * sway ** 2;
      heat = ease(elapsed / 0.48) - lift + 0.46 * sway + ease((age - 2.48) / 0.52) - rise;
    }
    const idle = (1 - air) * Math.sin(phase);
    put(shells[item.variant], x, y, z, item.yaw + air * 0.45 + sway * 0.19 + idle * 0.035,
      idle * 0.012 + sway * 0.06 * Math.sin(phase));
    attach('flame', 0, 0.401, 0, 0.67 + 0.33 * heat, 0.27 + heat * 0.72 + 0.09 * Math.sin(phase * 11));
    if (age < 0 || down > 0) attach('parcel', 0, 0.007, 0.367, age < 0 ? 1 : down);
    else falling(flight, age, heading);
  }

  function draw() {
    start();
    for (const mat of mats) mat.sign = 0;
    for (const pilot of pads) drawPilot(pilot);
    for (const { item, sign } of mats) {
      put('mat', item.x, item.elevation, item.z, item.yaw);
      attach('received', 0.673, 0.73, -0.594, sign);
    }
    for (const { item } of vanes) {
      put('pole', item.x, item.elevation, item.z, item.yaw);
      put('vane', item.x, item.elevation, item.z, direction(item, time));
    }
    finish();
  }

  function sync(town) {
    clearance = 0;
    for (const hill of town.terrain ?? []) clearance = Math.max(clearance, hill.h + 0.75);
    const next = new Map();
    for (const [index, toy] of town.items.entries()) {
      const { type, variant, id = -index - 1, x, z, yaw = 0 } = toy;
      if (type !== 'balloon') continue;
      const old = states.get(id), item = old?.item;
      const state = item && item.x === x && item.z === z && item.yaw === yaw && item.variant === variant
        ? old : { item: { variant, id, x, z, yaw }, ready: 0, turn: 0 };
      state.item.elevation = heightAt(town, toy);
      next.set(id, state);
    }
    states = next;
    const all = [...states.values()];
    pads = all.filter(s => s.item.variant < 3);
    mats = all.filter(s => s.item.variant === 3);
    vanes = all.filter(s => s.item.variant === 4);
    for (const mat of mats) mat.busy = false;
    for (const pad of pads) {
      const target = pad.flight?.mat;
      if (!target) continue;
      if (states.get(target.item.id) !== target) pad.flight = null;
      else target.busy = true;
    }
    shells.forEach((key, i) => reserve(key, pads.filter(s => s.item.variant === i).length));
    for (const key of ['pad', 'flame', 'parcel', 'chute']) reserve(key, pads.length);
    for (const key of ['mat', 'received']) reserve(key, mats.length);
    for (const key of ['pole', 'vane']) reserve(key, vanes.length);
    draw();
  }

  function step(dt) {
    if (!states.size || !Number.isFinite(dt) || dt <= 0) return;
    dispatch();
    time += dt;
    draw();
  }
  return { sync, step, materials };
}
