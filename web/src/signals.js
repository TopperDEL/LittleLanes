import { railBlocks } from './rail.js';
import { waterBlocks } from './water.js';
import { cableBlocks } from './cable.js';
import * as T from 'three';
import { distance, profile, project, radius, roadWidth } from './map.js';
import { runwayGap } from './runway.js';
import { signalState } from './traffic.js';

function incident(town) {
  const edges = new Map(town.nodes.map(n => [n.id, []]));
  for (const edge of town.edges) {
    edges.get(edge.a).push(edge);
    edges.get(edge.b).push(edge);
  }
  return edges;
}

const halfWidth = edges => Math.max(...edges.map(roadWidth)) / 2;

export function toggleSignal(town, p) {
  const ways = incident(town);
  let nearest, best = Infinity;
  for (const node of town.nodes) {
    const edges = ways.get(node.id);
    if (edges.length < 3 || (edges.length > 4 && !node.signal)) continue;
    const d = distance(p, node);
    if (d < best && d <= halfWidth(edges) + 0.28) {
      nearest = node;
      best = d;
    }
  }
  if (!nearest) return 'Ziele auf eine Kreuzung oder eine T-Einmündung.';
  if (nearest.signal) delete nearest.signal;
  else nearest.signal = true;
  return '';
}

export function pruneSignals(town) {
  const ways = incident(town);
  for (const node of town.nodes) {
    if (node.signal && ways.get(node.id).length < 3) delete node.signal;
  }
}

// The right verge of an approach pointing along +Z is on its -X side.
// Try a little farther upstream, then the opposite verge, if occupied.
function placement(town, nodes, poles, node, edge, dx, dz, clearance) {
  const offset = roadWidth(edge) / 2 + 0.31;
  let fallback;
  for (const side of [offset, -offset]) {
    for (const extra of [0, 0.59, 1.18, 1.77]) {
      const along = clearance + extra;
      const p = { x: node.x - dx * along - dz * side, z: node.z - dz * along + dx * side };
      if (poles.some(other => distance(other, p) < 0.66)) continue;
      if (town.edges.some(e => distance(p, project(p, nodes.get(e.a), nodes.get(e.b))) < roadWidth(e) / 2 + 0.17)) continue;
      const mast = { ...p, type: 'lightPost' };
      if (waterBlocks(town, mast) || railBlocks(town, mast)) continue;
      fallback ??= p;
      if (town.items.some(item => item.type === 'airfield' ? runwayGap(item, p) < 0.27 :
          distance(item, p) < radius(item) + 0.27)) continue;
      if (town.fences?.some(f => distance(p, project(p, f, f.end)) < 0.33)) continue;
      if (cableBlocks(town, mast)) continue;
      return p;
    }
  }
  return fallback ?? { x: node.x - dx * clearance - dz * offset, z: node.z - dz * clearance + dx * offset };
}

function approaches(town) {
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  const ways = incident(town), poles = [];
  for (const node of town.nodes) {
    if (!node.signal) continue;
    const edges = ways.get(node.id);
    if (edges.length < 3) continue;
    const clearance = halfWidth(edges) + 0.73;
    for (const edge of edges) {
      const forward = edge.b === node.id, { direction } = profile(edge);
      if (direction !== 'both' && direction !== (forward ? 'forward' : 'reverse')) continue;
      const from = nodes.get(forward ? edge.a : edge.b), length = distance(from, node);
      if (!length) continue;
      const dx = (node.x - from.x) / length, dz = (node.z - from.z) / length;
      const p = placement(town, nodes, poles, node, edge, dx, dz, clearance);
      poles.push({ ...p, node, dx, dz });
    }
  }
  return poles;
}

const cube = new T.BoxGeometry(), cylinder = new T.CylinderGeometry(1, 1, 1, 10);
const dark = new T.MeshLambertMaterial({ color: 0x24314a });
const gold = new T.MeshLambertMaterial({ color: 0xffb028 });
const silver = new T.MeshLambertMaterial({ color: 0xb7c9d6 });
const states = ['red', 'yellow', 'green'];
const glow = { red: new T.Color(0xff302a), yellow: new T.Color(0xffd126), green: new T.Color(0x20fd86) };
const off = new T.Color(0x101727);

function mast(root, pole, lenses, start) {
  const base = new T.Group();
  base.position.set(pole.x, 0, pole.z);
  base.rotation.y = Math.atan2(-pole.dx, -pole.dz);
  root.add(base);
  function piece(group, shape, paint, y, z, w, h, d) {
    const mesh = new T.Mesh(shape, paint);
    mesh.position.set(0, y, z);
    mesh.scale.set(w, h, d);
    group.add(mesh);
    return mesh;
  }
  piece(base, cylinder, dark, 0.033, 0, 0.094, 0.066, 0.094);
  piece(base, cylinder, silver, 0.35, 0, 0.03, 0.6, 0.03);
  piece(base, cylinder, gold, 0.096, 0, 0.055, 0.074, 0.055);
  piece(base, cylinder, dark, 0.61, 0, 0.046, 0.062, 0.046);
  // The head starts just above a car roof. Keep it upright on the
  // post and use the separate top light for the view from above.
  const head = new T.Group();
  head.position.y = 0.85;
  head.scale.setScalar(0.45);
  base.add(head);
  piece(head, cube, gold, 0, -0.017, 0.477, 1.037, 0.196);
  piece(head, cube, dark, 0, 0.072, 0.414, 0.977, 0.155);
  head.updateWorldMatrix(true, false);
  const lens = new T.Object3D();
  function glass(index, y, z, tilt, size) {
    lens.position.set(0, y, z);
    lens.rotation.x = tilt;
    lens.scale.set(size, 0.053, size);
    lens.updateMatrix();
    lenses.setMatrixAt(start + index, lens.matrix.premultiply(head.matrixWorld));
  }
  for (let i = 0; i < 3; i++) {
    const y = 0.311 * (1 - i);
    piece(head, cylinder, silver, y, 0.159, 0.141, 0.038, 0.141).rotation.x = Math.PI / 2;
    glass(i, y, 0.189, Math.PI / 2, 0.123);
  }
  // An upward repeater keeps the phase readable from above the play mat.
  piece(head, cylinder, dark, 0.526, 0, 0.174, 0.061, 0.174);
  glass(3, 0.565, 0, 0, 0.142);
}

// Two draw calls for the whole town. Lamps share one instance buffer,
// updated only on phase changes from the traffic simulation's own clock.
export function signalDisplay(world, batch) {
  const root = new T.Group();
  root.name = 'signals';
  world.add(root);
  const light = new T.MeshBasicMaterial({ toneMapped: false });
  let poles = [], lenses, masts;

  function step(seconds) {
    for (let i = 0; i < poles.length; i++) {
      const pole = poles[i];
      const next = signalState(pole.node, pole.dx, pole.dz, seconds);
      if (pole.state === next) continue;
      pole.state = next;
      for (let j = 0; j < 3; j++) lenses.setColorAt(i * 4 + j, states[j] === next ? glow[next] : off);
      lenses.setColorAt(i * 4 + 3, glow[next]);
      lenses.instanceColor.needsUpdate = true;
    }
  }

  function sync(town, seconds = 0) {
    root.clear();
    masts?.geometry.dispose();
    lenses?.dispose();
    masts = lenses = null;
    poles = approaches(town);
    if (!poles.length) return;
    const models = new T.Group();
    lenses = new T.InstancedMesh(cylinder, light, poles.length * 4);
    lenses.name = 'signal-lenses';
    poles.forEach((pole, i) => mast(models, pole, lenses, i * 4));
    masts = batch(models);
    root.add(masts, lenses);
    step(seconds);
  }
  return { sync, step, materials: [light] };
}
