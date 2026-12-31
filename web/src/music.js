import * as T from 'three';
import { distance, project, roadWidth, validPoint } from './map.js';
import { segmentGap } from './fences.js';
import { railSegments, RAIL_WIDTH } from './rail.js';

// Same left-to-right colours as the bars on the xylophone car.
const paints = [0xff4a44, 0xffb32a, 0x32bc68, 0x17a3e6, 0x8866e3, null, 0xf04397];
const isPad = v => Number.isInteger(v) && !!paints[v];
const limit = 128, epsilon = 1e-6;
const ink = 0x223653, cream = 0xfff8df, teal = 0x12837f, gold = 0xffb826;
const sides = [-1, 1];

// A pad belongs to the centreline, not a particular edge ID. Splitting a
// street elsewhere and resizing the town preserve its musical sequence.
function layout(town) {
  const nodes = new Map(town.nodes.map(n => [n.id, { ...n, links: [] }]));
  const roads = town.edges.map(edge => {
    const a = nodes.get(edge.a), b = nodes.get(edge.b), d = distance(a, b);
    const road = { a, b, half: roadWidth(edge) / 2, structure: edge.structure,
      dx: (b.x - a.x) / d, dz: (b.z - a.z) / d };
    a.links.push(road);
    b.links.push(road);
    return road;
  });
  const ends = [];
  for (const n of nodes.values()) {
    const [a, b] = n.links;
    if (n.links.length === 2 && a.half === b.half && !a.structure && !b.structure &&
        Math.abs(a.dx * b.dx + a.dz * b.dz) > 0.95) continue;
    const berth = town.ferries?.some(f => f.a === n.id || f.b === n.id);
    const clearance = n.links.length === 1 ? (berth ? 1.65 : 1.1) : Math.max(...n.links.map(r => r.half)) + 0.65;
    ends.push({ x: n.x, z: n.z, clearance });
  }
  return { roads, ends, rails: railSegments(town) };
}

function locate(graph, p) {
  let nearest, gap = Infinity;
  for (const road of graph.roads) {
    const at = project(p, road.a, road.b), d = distance(p, at);
    if (d < gap && d <= road.half + 0.18) {
      nearest = { ...at, gap: d, half: road.half, yaw: Math.atan2(road.dx, road.dz), road };
      gap = d;
    }
  }
  return nearest;
}

function available(graph, site) {
  if (!site || site.road.structure || !Number.isFinite(site.yaw) ||
      graph.ends.some(n => distance(site, n) < n.clearance)) return false;
  const { dx, dz } = site.road;
  const side = s => ({ x: site.x + s * dz * site.half, z: site.z - s * dx * site.half });
  const a = side(-1), b = side(1);
  // Keep the entire key off elevated decks, ramps and railway crossings.
  return !graph.roads.some(r => r.structure && segmentGap(a, b, r.a, r.b) < r.half + 0.4) &&
    !graph.rails.some(r => segmentGap(a, b, r.a, r.b) < RAIL_WIDTH / 2 + 0.65);
}

function separate(notes, p) {
  return !notes?.some(other => distance(other, p) < 0.9 - epsilon);
}

export function planNote(town, p, variant) {
  if (!isPad(variant) || !p || !validPoint(p)) return 'Wähle ein Klangfeld für die Straße.';
  if (town.notes?.length >= limit) return '128 Klangfelder erreicht. Entferne zuerst ein Feld.';
  const graph = layout(town), site = locate(graph, p);
  if (!site) return 'Setze das Klangfeld auf eine Straße.';
  if (!available(graph, site)) return 'Wähle ein gerades Stück fern von Kreuzungen, Rampen und Bahnübergängen.';
  if (!separate(town.notes, site)) return 'Lass etwas mehr Abstand zum nächsten Klangfeld.';
  return { type: 'music', variant, id: town.serial, x: site.x, z: site.z, yaw: site.yaw };
}

export function validNotes(town) {
  if (town.notes === undefined) return true;
  if (!Array.isArray(town.notes) || town.notes.length > limit) return false;
  const graph = layout(town), ids = new Set(), placed = [];
  for (const note of town.notes) {
    if (note?.type !== 'music' || !isPad(note.variant) || !validPoint(note) || !Number.isFinite(note.yaw) ||
        !Number.isSafeInteger(note.id) || note.id < 1 || note.id >= town.serial || ids.has(note.id)) return false;
    const site = locate(graph, note);
    if (!available(graph, site) || site.gap > epsilon || Math.abs(note.yaw - site.yaw) > epsilon ||
        !separate(placed, note)) return false;
    ids.add(note.id);
    placed.push(note);
  }
  return true;
}

export function hitNote(town, p) {
  if (!town.notes?.length || !p || !validPoint(p)) return -1;
  const graph = layout(town);
  return town.notes.findIndex(note => {
    const dx = p.x - note.x, dz = p.z - note.z;
    const sin = Math.sin(note.yaw), cos = Math.cos(note.yaw);
    if (Math.abs(dx * sin + dz * cos) > 0.43) return false;
    const site = locate(graph, note);
    return site && Math.abs(dx * cos - dz * sin) <= site.half + 0.1;
  });
}

// An eighth note in the XY plane. The same silhouette appears on the
// tower finial, the keyboard and the little notes floating up from cars.
function quaver(g, color, { box, round }) {
  const head = round(g, color, -0.104, -0.223, 0, 0.163, 0.089);
  head.rotation.x = Math.PI / 2;
  head.scale.z *= 0.78;
  box(g, color, 0.022, 0.042, 0, 0.075, 0.591, 0.088);
  box(g, color, 0.113, 0.232, 0, 0.105, 0.274, 0.089).rotation.z = 0.87;
  box(g, color, 0.211, 0.095, 0, 0.086, 0.167, 0.089).rotation.z = 0.11;
}

function key(g, variant, width, parts) {
  const { box, round, group } = parts;
  const color = paints[variant];
  box(g, ink, 0, 0.005, 0, width - 0.04, 0.008, 0.704);
  box(g, color, 0, 0.011, 0, width - 0.119, 0.005, 0.622);
  const mark = group(g, 0, 0.016, 0);
  mark.rotation.x = -Math.PI / 2;
  mark.scale.set(0.68, 0.68, 0.042);
  if (variant === 6) {
    for (const s of sides) {
      box(mark, cream, 0, 0, 0, 0.072, 0.813, 0.086).rotation.z = 0.664 * s;
      round(mark, cream, s * 0.227, 0.296, 0, 0.098, 0.087).rotation.x = Math.PI / 2;
    }
  } else quaver(mark, cream, parts);
  for (const s of sides) {
    const edge = s * (width / 2 - 0.141);
    box(g, cream, edge, 0.016, 0, 0.053, 0.006, 0.505);
    if (variant === 6) continue;
    const count = variant + 1;
    for (let i = 0; i < count; i++) {
      const x = s * (0.25 + (i + 0.5) * (width / 2 - 0.45) / count);
      round(g, cream, x, 0.016, 0, Math.min(0.063, (width / 2 - 0.45) / count * 0.36), 0.006, 1, 8);
    }
  }
}

function bell(g, { round, leaves }) {
  round(g, ink, 0, -0.106, 0, 0.052, 0.214);
  round(g, gold, 0, -0.285, 0, 0.24, 0.292, 0.52, 16);
  round(g, 0xe18013, 0, -0.425, 0, 0.335, 0.106, 0.69, 16);
  round(g, gold, 0, -0.482, 0, 0.356, 0.066, 0.94, 16);
  round(g, 0x9c4220, 0, -0.519, 0, 0.31, 0.019);
  leaves(g, 0xe93931, 0, -0.565, 0, 0.162, 0.188, 0.162, 1);
}

const hinge = 2.209;
function tower(g, parts) {
  const { box, round, group, leaves } = parts;
  round(g, 0x148b82, 0, 0.076, 0, 1.107, 0.152, 0.962);
  round(g, 0xf5c775, 0, 0.149, 0, 0.932, 0.094);
  box(g, 0xffdab1, 0, 0.759, 0, 1.244, 1.161, 1.224, 0.063);
  for (const s of sides) {
    for (const z of sides) {
      box(g, cream, s * 0.602, 0.785, z * 0.586, 0.126, 1.149, 0.13);
      box(g, teal, s * 0.602, 1.773, z * 0.586, 0.142, 0.954, 0.153);
      box(g, gold, s * 0.602, 2.14, z * 0.586, 0.184, 0.103, 0.19);
    }
    const front = group(g, 0, 0, s * 0.614);
    front.rotation.y = s < 0 ? Math.PI : 0;
    box(front, ink, 0, 0.491, 0, 0.464, 0.607, 0.062);
    box(front, 0xf54b37, 0, 0.472, 0.041, 0.367, 0.551, 0.055);
    leaves(front, gold, 0.101, 0.452, 0.086, 0.081, 0.081, 0.079);
    for (let i = 0; i < 5; i++)
      box(front, paints[i], (i - 2) * 0.168, 1.046, 0.018, 0.135, 0.384 - i * 0.046, 0.062, 0.02);
    const face = group(g, s * 0.631, 0.768, 0);
    face.rotation.y = s * Math.PI / 2;
    round(face, ink, 0, 0, 0, 0.401, 0.057, 1, 20).rotation.x = Math.PI / 2;
    round(face, cream, 0, 0, 0.03, 0.349, 0.036, 1, 20).rotation.x = Math.PI / 2;
    box(face, ink, 0, 0.115, 0.058, 0.054, 0.263, 0.035);
    box(face, 0xd52f39, 0.076, 0.042, 0.062, 0.049, 0.221, 0.036).rotation.z = -1.05;
  }
  for (const y of [1.32, hinge]) {
    box(g, ink, 0, y, 0, 1.57, 0.123, 1.57, 0.047);
    box(g, cream, 0, y + 0.064, 0, 1.513, 0.056, 1.513);
  }
  round(g, teal, 0, 2.523, 0, 1.155, 0.493, 0.15, 4).rotation.y = Math.PI / 4;
  round(g, gold, 0, 2.795, 0, 0.197, 0.07);
  quaver(group(g, 0, 3.124, 0), 0xf5533c, parts);
}

export function musicBadge(g, variant, parts) {
  if (variant === 5) {
    tower(g, parts);
    bell(parts.group(g, 0, hinge, 0), parts);
  } else if (isPad(variant)) {
    const pad = parts.group(g, 0, 0, 0);
    pad.scale.y = 7;
    key(pad, variant, roadWidth(), parts);
  } else throw new RangeError('Unknown musical toy: ' + variant);
}

// Cross the centre of the key, in either direction. Interpolate the actual
// crossing point so slow frames cannot miss it or play a second note while
// a vehicle waits on the key. A respawn is not a drive across the town.
function crossed(note, previous, vx, vz, travel) {
  const x = previous.x - note.x, z = previous.z - note.z;
  const before = x * note.sin + z * note.cos;
  const along = vx * note.sin + vz * note.cos;
  if (Math.abs(along) < travel * 0.8) return false;
  const after = before + along;
  if (!(before < -epsilon && after >= -epsilon || before > epsilon && after <= epsilon)) return false;
  const at = -before / along;
  return Math.abs((x + at * vx) * note.cos - (z + at * vz) * note.sin) < note.half - 0.17;
}

export function musicView(world, batch, parts) {
  const root = new T.Group(), pose = new T.Object3D(), color = new T.Color();
  world.add(root);
  root.name = 'music';
  const glow = new T.MeshBasicMaterial({ toneMapped: false });
  const previous = new Map(), layers = new Map();
  let pads = [], towers = [], fixed, signature, last, frame = 0;
  let bells, lights, notes;

  function layer(name, count, build) {
    let mesh = layers.get(name);
    if (count && (!mesh || mesh.instanceMatrix.count < count)) {
      let model = mesh;
      if (mesh) {
        root.remove(mesh);
        mesh.dispose();
      } else {
        const g = new T.Group();
        build(g);
        model = batch(g);
      }
      mesh = new T.InstancedMesh(model.geometry, name === 'bells' ? model.material : glow, count);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      root.add(mesh);
      layers.set(name, mesh);
    }
    if (mesh) mesh.count = 0;
    return mesh;
  }

  function place(mesh, x, y, z, yaw, tilt, sx, sy, sz, paint) {
    pose.position.set(x, y, z);
    pose.rotation.set(0, yaw, tilt, 'YXZ');
    pose.scale.set(sx, sy, sz);
    pose.updateMatrix();
    if (paint != null) mesh.setColorAt(mesh.count, color.setHex(paint));
    mesh.setMatrixAt(mesh.count++, pose.matrix);
  }

  function animate(time) {
    for (const mesh of layers.values()) mesh.count = 0;
    for (const tower of towers) {
      const t = time - tower.hit;
      const swing = t < 1.4 ? 0.52 * Math.sin(17 * t) * Math.exp(-2.2 * t) : 0;
      place(bells, tower.x, hinge, tower.z, tower.yaw, swing, 1, 1, 1);
      if (t < 0.65)
        place(lights, tower.x, 1.327, tower.z, tower.yaw, 0, 1.58, 0.073 * (1 - t / 0.65), 1.58, tower.color);
    }
    for (const pad of pads) {
      const t = time - pad.hit;
      if (t >= 0.92) continue;
      const paint = paints[pad.variant];
      if (t < 0.38) for (const s of sides) {
        place(lights, pad.x + s * 0.293 * pad.sin, 0.021, pad.z + s * 0.293 * pad.cos,
          pad.yaw, 0, pad.half * 2 - 0.12, 0.012, 0.135 * (1 - t / 0.38), t < 0.15 ? 0xffffff : paint);
      }
      const offset = pad.side * (pad.half - 0.165 + 0.135 * Math.sin(7 * t));
      const size = 0.77 * Math.min(1, (0.92 - t) * 4);
      place(notes, pad.x + pad.cos * offset, 0.41 + 1.49 * t, pad.z - pad.sin * offset,
        pad.yaw + t * 2.8, 0.28 * Math.sin(t * 11), size, size, size, paint);
    }
    for (const mesh of layers.values()) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  function sync(town) {
    const sites = town.items.filter(o => o.type === 'music' && o.variant === 5);
    const graph = town.notes?.length ? layout(town) : null;
    const keys = (town.notes ?? []).map(n => ({ ...n, half: locate(graph, n)?.half })).filter(n => n.half);
    const next = JSON.stringify([sites, keys]);
    if (signature === next) return;
    signature = next;
    previous.clear();
    last = undefined;
    if (fixed) {
      root.remove(fixed);
      fixed.geometry.dispose();
      fixed = null;
    }
    const group = new T.Group();
    towers = sites.map(site => {
      const g = parts.group(group, site.x, 0, site.z);
      g.rotation.y = site.yaw ?? 0;
      tower(g, parts);
      return { ...site, yaw: g.rotation.y, hit: -Infinity };
    });
    pads = keys.map(site => {
      const g = parts.group(group, site.x, 0, site.z);
      g.rotation.y = site.yaw;
      key(g, site.variant, 2 * site.half, parts);
      return { ...site, cos: Math.cos(site.yaw), sin: Math.sin(site.yaw), hit: -Infinity,
        nearby: towers.filter(t => distance(site, t) <= 8) };
    });
    if (group.children.length) {
      fixed = batch(group);
      fixed.name = 'keyboard';
      root.add(fixed);
    }
    bells = layer('bells', towers.length, g => bell(g, parts));
    notes = layer('quavers', pads.length, g => quaver(g, 0xffffff, parts));
    lights = layer('keys', 2 * pads.length + towers.length, g => parts.box(g, 0xffffff, 0, 0, 0, 1, 1, 1));
    animate(0);
  }

  function step(cars, time, play) {
    if (!pads.length || !Number.isFinite(time)) return;
    if (time < last) {
      previous.clear();
      for (const pad of pads) pad.hit = -Infinity;
      for (const tower of towers) tower.hit = -Infinity;
    }
    const dt = time - last;
    frame++;
    for (const car of cars) {
      if (car.hidden || car.ferry != null || car.parking != null || Math.abs(car.height ?? 0) > 0.08) {
        previous.delete(car.id);
        continue;
      }
      let prev = previous.get(car.id);
      if (!prev) {
        prev = { x: car.x, z: car.z };
        previous.set(car.id, prev);
      }
      const dx = car.x - prev.x, dz = car.z - prev.z, travel = Math.hypot(dx, dz);
      if (dt > 0 && travel > 1e-8 && travel < Math.min(1.7, dt * 4 + 0.05)) {
        for (const pad of pads) {
          if (prev.note === pad.id && time - prev.hit < 0.35) continue;
          if (!crossed(pad, prev, dx, dz, travel)) continue;
          prev.note = pad.id;
          prev.hit = pad.hit = time;
          pad.side = pad.side === 1 ? -1 : 1;
          for (const tower of pad.nearby) {
            tower.hit = time;
            tower.color = paints[pad.variant];
          }
          play?.(pad.variant, car.variant);
        }
      }
      prev.x = car.x;
      prev.z = car.z;
      prev.seen = frame;
    }
    for (const [id, prev] of previous) if (prev.seen !== frame) previous.delete(id);
    if (time !== last) animate(time);
    last = time;
  }
  return { sync, step, materials: [glow] };
}
