import * as T from 'three';
import { distance } from './map.js';
import { RAIL_WIDTH, railCrossings, railTrains } from './rail.js';
import { freightStation, stationView, timberLoad } from './station-view.js';
import { getTurnouts, network } from './rail-network.js';
import { roundTrip } from './rail-stroke.js';

const cream = 0xfff3d9, snowWhite = 0xfffced, red = 0xe83930, gold = 0xffbc22,
  ink = 0x202c44, navy = 0x2d5076, glass = 0x237799,
  steel = 0xc3d4de, teal = 0x109687;
const sides = [-1, 1], railTop = 0.091, gauge = 0.56;

// Wheel flanges sit over the two rails. The axle and buffers all fit
// inside a 1.22 × 0.83 car, including the driving rods of the steam engine.
function chassis(g, steam, { round, box }) {
  box(g, ink, 0, 0.168, 0, 0.56, 0.103, 1.145);
  box(g, steam ? red : navy, 0, 0.243, 0, 0.726, 0.09, 1.148);
  for (const s of sides) {
    box(g, ink, 0, 0.187, s * 0.58, 0.194, 0.104, 0.054);
    for (const z of steam ? [-0.339, 0, 0.339] : [-0.349, 0.349]) {
      round(g, ink, s * 0.286, 0.14, z, 0.14, 0.108, 1, 12).rotation.z = Math.PI / 2;
      round(g, steam ? red : steel, s * 0.345, 0.14, z, 0.098, 0.029, 1, 10).rotation.z = Math.PI / 2;
      round(g, steam ? gold : navy, s * 0.364, 0.14, z, 0.042, 0.028, 1, 8).rotation.z = Math.PI / 2;
    }
    if (steam) box(g, steel, s * 0.381, 0.114, 0, 0.036, 0.05, 0.75);
  }
}

function steam(g, { round, box, leaves }) {
  // A brass-banded boiler with a flared funnel and a single headlamp.
  round(g, red, 0, 0.486, 0.169, 0.232, 0.714).rotation.x = Math.PI / 2;
  for (const z of [-0.039, 0.342]) round(g, gold, 0, 0.486, z, 0.242, 0.048).rotation.x = Math.PI / 2;
  round(g, ink, 0, 0.486, 0.523, 0.226, 0.067).rotation.x = Math.PI / 2;
  round(g, gold, 0, 0.486, 0.567, 0.118, 0.042).rotation.x = Math.PI / 2;
  round(g, cream, 0, 0.486, 0.591, 0.084, 0.026).rotation.x = Math.PI / 2;
  round(g, ink, 0, 0.773, 0.316, 0.071, 0.212, 1.29, 10);
  round(g, gold, 0, 0.887, 0.316, 0.117, 0.056, 1, 10);
  round(g, ink, 0, 0.919, 0.316, 0.081, 0.018, 1, 10);
  leaves(g, gold, 0, 0.741, 0.052, 0.19, 0.24, 0.19, 1);
  box(g, red, 0, 0.574, -0.317, 0.651, 0.589, 0.453);
  box(g, cream, 0, 0.522, -0.317, 0.663, 0.054, 0.466);
  for (const s of sides) {
    box(g, glass, s * 0.326, 0.687, -0.32, 0.039, 0.222, 0.279);
    box(g, gold, s * 0.324, 0.687, -0.32, 0.053, 0.225, 0.033);
    box(g, glass, s * 0.149, 0.68, -0.541, 0.211, 0.209, 0.023);
    box(g, gold, s * 0.27, 0.332, 0.183, 0.051, 0.078, 0.669);
  }
  box(g, navy, 0, 0.878, -0.304, 0.776, 0.114, 0.575, 0.052);
}

function coach(g, { box }) {
  box(g, red, 0, 0.372, 0, 0.694, 0.196, 1.108, 0.039);
  box(g, cream, 0, 0.597, 0, 0.685, 0.305, 1.099);
  for (const s of sides) {
    for (let i = 1; i < 4; i++) {
      box(g, glass, s * 0.344, 0.607, (i - 1.5) * 0.251, 0.03, 0.207, 0.192);
    }
    box(g, gold, s * 0.346, 0.444, 0.151, 0.028, 0.042, 0.731);
    box(g, navy, s * 0.346, 0.512, -0.377, 0.036, 0.447, 0.239);
    box(g, glass, s * 0.365, 0.607, -0.377, 0.016, 0.197, 0.167);
    box(g, gold, s * 0.373, 0.277, -0.377, 0.073, 0.039, 0.264);
    box(g, navy, 0, 0.511, s * 0.554, 0.278, 0.457, 0.036);
    box(g, glass, 0, 0.613, s * 0.574, 0.188, 0.168, 0.025);
    box(g, steel, 0, 0.858, s * 0.268, 0.199, 0.037, 0.136);
  }
  box(g, navy, 0, 0.788, 0, 0.767, 0.129, 1.175, 0.061);
}

function diesel(g, { box, round }) {
  box(g, teal, 0, 0.439, 0.178, 0.597, 0.332, 0.757, 0.054);
  box(g, gold, 0, 0.441, 0.178, 0.61, 0.092, 0.774);
  box(g, teal, 0, 0.438, -0.293, 0.71, 0.311, 0.493);
  box(g, cream, 0, 0.563, -0.293, 0.724, 0.042, 0.505);
  box(g, glass, 0, 0.699, -0.293, 0.705, 0.257, 0.522, 0.042);
  box(g, gold, 0, 0.859, -0.293, 0.792, 0.115, 0.579, 0.054);
  box(g, gold, 0, 0.696, -0.042, 0.045, 0.247, 0.047);
  for (let i = 0; i < 4; i++) box(g, ink, 0, 0.606, 0.172 + i * 0.079, 0.388, 0.023, 0.042);
  for (const s of sides) {
    box(g, gold, s * 0.34, 0.701, -0.105, 0.049, 0.26, 0.057);
    box(g, cream, s * 0.193, 0.454, 0.569, 0.113, 0.088, 0.039);
    round(g, ink, s * 0.144, 0.658, 0.073, 0.058, 0.147, 1, 7);
  }
}

function timber(g, { box }) {
  for (const s of sides) {
    for (const end of sides) box(g, gold, s * 0.33, 0.482, end * 0.287, 0.054, 0.41, 0.08);
  }
}

function crates(g, { box }) {
  for (const s of sides) {
    box(g, teal, 0, 0.337, s * 0.554, 0.721, 0.105, 0.039);
    box(g, gold, s * 0.352, 0.243, 0, 0.031, 0.052, 0.814);
  }
}

const vehicles = [steam, coach, diesel, timber, crates];
const names = ['steam', 'coach', 'diesel', 'timber', 'crates'];
const order = [[0, 1, 1], [2, 3, 4]];

function wagon(index, parts) {
  const g = new T.Group();
  chassis(g, index === 0, parts);
  vehicles[index](g, parts);
  return g;
}

function station(g, { box, round, leaves }) {
  // A clock tower above the ticket office and a sheltered platform.
  box(g, steel, 0, 0.054, 0.035, 1.97, 0.108, 1.548, 0.044);
  box(g, gold, 0, 0.109, 0.761, 1.887, 0.012, 0.049);
  box(g, 0xf1af5e, 0, 0.476, -0.161, 1.788, 0.744, 0.898);
  box(g, cream, 0, 0.249, -0.161, 1.815, 0.088, 0.926);
  const gable = round(g, 0xf1af5e, 0, 0.925, -0.157, 0.52, 1.784, 1, 3);
  gable.scale.z = 0.184;
  gable.rotation.set(-Math.PI / 2, -Math.PI / 2, 0, 'YXZ');
  for (const s of sides) {
    box(g, navy, 0, 0.986, -0.157 + s * 0.267, 1.949, 0.127, 0.658).rotation.x = s * 0.463;
    box(g, glass, s * 0.598, 0.537, 0.293, 0.381, 0.375, 0.036).userData.window = true;
    box(g, cream, s * 0.598, 0.537, 0.317, 0.042, 0.393, 0.036);
    box(g, cream, s * 0.598, 0.753, 0.313, 0.454, 0.073, 0.079);
    box(g, glass, s * 0.895, 0.542, -0.138, 0.035, 0.375, 0.423).userData.window = true;
    box(g, glass, s * 0.598, 0.537, -0.617, 0.38, 0.371, 0.037).userData.window = true;
    box(g, teal, s * 0.812, 0.453, 0.518, 0.053, 0.693, 0.055);
    box(g, red, s * 0.563, 0.818, 0.493, 0.747, 0.066, 0.458).rotation.x = 0.173;
  }
  box(g, cream, 0, 0.749, 0.158, 0.694, 1.291, 0.705);
  box(g, teal, 0, 0.416, 0.519, 0.429, 0.608, 0.051);
  for (const s of sides) box(g, glass, s * 0.095, 0.471, 0.55, 0.152, 0.398, 0.026).userData.window = true;
  box(g, red, 0, 0.818, 0.529, 0.528, 0.108, 0.09);
  round(g, navy, 0, 1.133, 0.53, 0.226, 0.081, 1, 16).rotation.x = Math.PI / 2;
  round(g, snowWhite, 0, 1.133, 0.579, 0.185, 0.027, 1, 16).rotation.x = Math.PI / 2;
  box(g, ink, -0.04, 1.17, 0.599, 0.123, 0.033, 0.022).rotation.z = -0.7;
  box(g, ink, 0.052, 1.19, 0.599, 0.155, 0.033, 0.026).rotation.z = 0.831;
  round(g, navy, 0, 1.582, 0.158, 0.606, 0.399, 0.186, 4).rotation.y = Math.PI / 4;
  leaves(g, gold, 0, 1.812, 0.158, 0.194, 0.194, 0.194);
  box(g, 0x965538, -0.567, 0.206, 0.507, 0.306, 0.194, 0.183, 0.024);
  box(g, gold, -0.567, 0.314, 0.507, 0.144, 0.045, 0.063);
  round(g, teal, 0.571, 0.206, 0.515, 0.114, 0.195, 1.147, 8);
  leaves(g, 0x67b842, 0.571, 0.385, 0.515, 0.371, 0.31, 0.337);
}

// Strokes saved separately can meet at a bend or a turnout. Continue
// the mitre into the straightest adjoining arm instead of leaving a
// square cut at the centreline. The sign follows the stroke direction.
function adjoining(node, edge, sign) {
  if (!node || node.links.size < 2) return edge;
  const arms = Array.from(node.links, ({ at }) => {
    const d = distance(node.at, at);
    return { dx: sign * (node.at.x - at.x) / d, dz: sign * (node.at.z - at.z) / d };
  });
  const dot = (a, b) => a.dx * b.dx + a.dz * b.dz;
  const adjacent = arms.reduce((a, b) => dot(edge, a) > dot(edge, b) ? a : b);
  // Only a diverging arm borrows sleepers from a straighter pair.
  // Three separate strokes must not all skip the centre of a turnout.
  const limit = -dot(edge, adjacent) - 1e-6;
  if (arms.length > 2 && arms.some(a => arms.some(b => dot(a, b) < limit))) {
    const sine = Math.abs(edge.dx * adjacent.dz - edge.dz * adjacent.dx);
    adjacent.skip = Math.min(0.9, 0.48 / sine);
  }
  return adjacent;
}

// Use a shared cross-section for the ballast and both steel rails.
function track(g, points, parts, crossings = [], graph) {
  const first = points[0], last = points.at(-1), loop = roundTrip(points);
  const head = graph?.at(first), tail = graph?.at(last);
  const edges = [];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], d = distance(a, b);
    if (!d) continue;
    const dx = (b.x - a.x) / d, dz = (b.z - a.z) / d;
    edges.push({ a, b, dx, dz, start: length, end: length + d, yaw: Math.atan2(dx, dz) });
    length += d;
  }
  if (!edges.length) return;
  const before = loop ? edges.at(-1) : adjoining(head, edges[0], 1);
  const after = loop ? edges[0] : adjoining(tail, edges.at(-1), -1);
  const strips = new Map(), bed = 0.016;
  function triangle(out, a, b, c) {
    // At a tight inside bend, neighbouring mitres can overlap. Keep
    // both triangles of the top face visible even when one flips.
    if (a[1] === b[1] && a[1] === c[1] &&
        (b[0] - a[0]) * (c[2] - a[2]) > (b[2] - a[2]) * (c[0] - a[0])) out.push(...a, ...c, ...b);
    else out.push(...a, ...b, ...c);
  }
  function quad(color, a, b, c, d) {
    if (!strips.has(color)) strips.set(color, []);
    const out = strips.get(color);
    triangle(out, a, b, c);
    triangle(out, a, c, d);
  }
  function section(i) {
    const a = edges[i - 1] ?? before, b = edges[i] ?? after;
    const p = i === 0 ? head?.at ?? first : i === edges.length ? tail?.at ?? last : a.b;
    // The bisector gives a mitre length of 2 / span. Cap it at twice
    // the half-width to avoid spikes where strokes meet at acute angles.
    const dx = a.dx + b.dx, dz = a.dz + b.dz, span = Math.hypot(dx, dz);
    const f = 2 / Math.max(span * span, span, 1e-8);
    const x = dz * f, z = -dx * f;
    return (side, y) => [p.x + x * side, y, p.z + z * side];
  }
  let a = section(0);
  for (let i = 0; i < edges.length; i++) {
    const b = section(i + 1), w = RAIL_WIDTH / 2;
    quad(0x887c72, a(-w, bed), b(-w, bed), b(w, bed), a(w, bed));
    for (const s of sides) {
      const l = s * gauge / 2 - 0.037, r = l + 0.074;
      quad(steel, a(l, railTop), b(l, railTop), b(r, railTop), a(r, railTop));
      quad(ink, a(l, bed), b(l, bed), b(l, railTop), a(l, railTop));
      quad(ink, a(r, railTop), b(r, railTop), b(r, bed), a(r, bed));
    }
    a = b;
  }
  for (const [color, vertices] of strips) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    g.add(new T.Mesh(geometry, new T.MeshLambertMaterial({ color })));
  }
  const count = Math.min(256, Math.max(1, Math.round(length / 0.349)));
  let index = 0;
  for (let i = 0; i < count; i++) {
    const s = length * (i + 0.5) / count;
    if (s < (before.skip ?? 0) || length - s < (after.skip ?? 0)) continue;
    while (s > edges[index].end) index++;
    const { a, dx, dz, start, yaw } = edges[index];
    const x = a.x + dx * (s - start), z = a.z + dz * (s - start);
    if (crossings.some(c => Math.abs((x - c.x) * c.dz - (z - c.z) * c.dx) < c.half + 0.161 &&
        Math.abs((x - c.x) * c.dx + (z - c.z) * c.dz) < 1)) continue;
    parts.box(g, 0x864532, x, 0.034, z, 0.969, 0.042, 0.152).rotation.y = yaw;
  }
  if (!graph || loop) return;
  if (head.links.size === 1) buffer(g, first, edges[0].yaw, parts);
  if (tail.links.size === 1) buffer(g, last, edges.at(-1).yaw + Math.PI, parts);
}

function buffer(g, p, yaw, { box, group }) {
  const stop = group(g, p.x, 0, p.z);
  stop.rotation.y = yaw;
  for (const s of sides) {
    box(stop, ink, s * 0.28, 0.182, 0, 0.083, 0.327, 0.091);
    box(stop, cream, s * 0.209, 0.352, 0.024, 0.132, 0.132, 0.129);
  }
  box(stop, red, 0, 0.352, 0.024, 0.868, 0.123, 0.112);
}

function lever(g, p, yaw, { box, group, leaves }) {
  const handle = group(g, p.x, 0, p.z);
  handle.rotation.y = yaw;
  box(handle, gold, 0.623, 0.087, 0, 0.167, 0.139, 0.297);
  box(handle, ink, 0.634, 0.289, 0.07, 0.043, 0.374, 0.044).rotation.x = 0.448;
  leaves(handle, red, 0.634, 0.452, 0.15, 0.151, 0.151, 0.151, 1);
}

export function railBadge(g, variant, parts) {
  if (variant === 2) return station(g, parts);
  if (variant === 5) return freightStation(g, parts);
  if (variant === 4) {
    const arc = Array.from({ length: 13 }, (_, i) => {
      const a = (i - 6) * 0.121;
      return { x: 1.84 * Math.sin(a), z: 1.84 * Math.cos(a) - 1.53 };
    });
    track(g, arc, parts);
    return;
  }
  if (variant === 3) {
    const joint = { x: 0, z: 0 };
    track(g, [{ x: 0, z: 1.44 }, joint, { x: -1.02, z: -1.35 }], parts);
    track(g, [joint, { x: 1.02, z: -1.35 }], parts);
    lever(g, joint, 0, parts);
    return;
  }
  if (!order[variant]) throw new RangeError('Unknown railway toy: ' + variant);
  const preview = parts.group(g, 0, 0, 0);
  track(preview, [{ x: 0, z: -1.361 }, { x: 0, z: 1.361 }], parts);
  for (let i = 0; i < 2; i++) {
    const car = wagon(order[variant][i], parts);
    if (variant === 1 && i === 1) timberLoad(parts.group(car, 0, 0.288, 0), parts);
    car.position.set(0, railTop, i ? -0.671 : 0.671);
    preview.add(car);
  }
}

function crossing(g, c, { box, group, round }) {
  const bed = group(g, c.x, 0, c.z);
  bed.rotation.y = Math.atan2(c.rx, c.rz);
  const span = (2 * c.half + 0.405) / Math.abs(c.dx * c.rz - c.dz * c.rx);
  box(bed, 0x788494, 0, 0.043, 0, 1.14, 0.051, span);
  for (const side of sides) {
    box(bed, cream, side * 0.512, 0.072, 0, 0.046, 0.011, span);
    const offset = c.half + 0.175;
    const x = c.x + side * (-c.dx * 1.5 - c.dz * offset);
    const z = c.z + side * (-c.dz * 1.5 + c.dx * offset);
    const mast = group(g, x, 0, z);
    mast.rotation.y = Math.atan2(side * c.dx, side * c.dz);
    box(mast, ink, 0, 0.068, 0, 0.296, 0.136, 0.313);
    box(mast, gold, 0, 0.372, 0, 0.21, 0.539, 0.203);
    round(mast, ink, 0, 0.533, 0, 0.107, 0.237, 1, 8).rotation.x = Math.PI / 2;
    // The white cross stands behind the moving arm, clear of its sweep.
    box(mast, steel, 0, 0.804, 0.122, 0.066, 0.59, 0.059);
    for (const s of sides) {
      const sign = group(mast, 0, 1.004, 0.131 + s * 0.024);
      sign.rotation.z = s * 0.741;
      box(sign, snowWhite, 0, 0, 0, 0.551, 0.083, 0.036);
      for (const end of sides) box(sign, red, end * 0.234, 0, 0, 0.093, 0.086, 0.044);
    }
  }
}

function arm({ box }) {
  const gate = new T.Group();
  box(gate, snowWhite, 0.5, 0, 0, 1, 0.099, 0.071);
  for (let i = 0; i < 5; i++) box(gate, red, 0.15 + i * 0.2, 0, 0, 0.1, 0.103, 0.075);
  return gate;
}

// One static mesh for every track, one instance group per type of car,
// and a single instance buffer for every moving gate in the town.
export function railView(world, batch, parts) {
  const root = new T.Group(), pose = new T.Object3D();
  root.name = 'railway';
  world.add(root);
  const models = new Map(), stock = new Map();
  const stations = stationView(world, batch, parts, railTop);
  const light = new T.MeshBasicMaterial({ toneMapped: false });
  const lens = new T.CylinderGeometry(0.094, 0.094, 0.121, 10);
  const off = new T.Color(0x402034), warning = new T.Color(0xff291c), dim = new T.Color(0xc42219);
  let key, fixed, gates, lamps, crossings = [];

  function instances(index, count) {
    if (!models.has(index)) models.set(index, batch(index === 'gate' ? arm(parts) : wagon(index, parts)));
    const model = models.get(index);
    const mesh = new T.InstancedMesh(model.geometry, model.material, count);
    mesh.name = index === 'gate' ? 'barriers' : names[index];
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    root.add(mesh);
    return mesh;
  }

  function step(rail) {
    for (const mesh of stock.values()) mesh.count = 0;
    pose.scale.setScalar(1);
    for (const train of rail?.trains ?? []) {
      train.cars.forEach((car, i) => {
        const mesh = stock.get(order[train.variant][i]);
        if (!mesh || mesh.count >= mesh.instanceMatrix.count) return;
        pose.position.set(car.x, railTop, car.z);
        pose.rotation.set(0, car.yaw, 0);
        pose.updateMatrix();
        mesh.setMatrixAt(mesh.count++, pose.matrix);
      });
    }
    for (const mesh of stock.values()) mesh.instanceMatrix.needsUpdate = true;
    stations.step(rail);
    if (!gates) return;
    gates.count = 0;
    for (const c of crossings) {
      const active = rail?.closed?.has(c.id);
      const closed = rail?.gate?.(c.id) ?? (active ? 1 : 0);
      const offset = c.half + 0.175;
      for (const side of sides) {
        pose.position.set(c.x + side * (-c.dx * 1.5 - c.dz * offset), 0.533,
          c.z + side * (-c.dz * 1.5 + c.dx * offset));
        pose.rotation.set(0, Math.atan2(side * c.dx, side * c.dz), (1 - closed) * 1.478, 'YXZ');
        pose.scale.set(2 * c.half + 0.162, 1, 1);
        pose.updateMatrix();
        gates.setMatrixAt(gates.count, pose.matrix);
        // Flash as soon as the crossing is reserved, even if an existing
        // car is still clearing the road before the arms can descend.
        pose.position.x += side * c.dx * 0.131;
        pose.position.z += side * c.dz * 0.131;
        pose.position.y = 1.004;
        pose.rotation.set(Math.PI / 2, pose.rotation.y, 0, 'YXZ');
        pose.scale.setScalar(1);
        pose.updateMatrix();
        lamps.setMatrixAt(gates.count, pose.matrix);
        lamps.setColorAt(gates.count++, active ? Math.sin(rail.time * 8) < 0 ? dim : warning : off);
      }
    }
    gates.instanceMatrix.needsUpdate = true;
    lamps.instanceMatrix.needsUpdate = lamps.instanceColor.needsUpdate = true;
  }

  function sync(town) {
    stations.sync(town);
    const rails = town.rails ?? [];
    const next = rails.length ? JSON.stringify([rails, town.nodes, town.edges]) : '';
    if (key === next) return;
    key = next;
    fixed?.geometry.dispose();
    gates?.dispose();
    lamps?.dispose();
    for (const mesh of stock.values()) mesh.dispose();
    root.clear();
    stock.clear();
    fixed = gates = lamps = null;
    crossings = [];
    if (!rails.length) return;
    crossings = railCrossings(town);
    const scenery = new T.Group(), counts = new Map();
    const graph = network(town);
    for (const rail of rails) {
      const local = crossings.filter(c => c.railId === rail.id);
      track(scenery, rail.points, parts, local, graph);
      if (rail.branch) track(scenery, rail.branch, parts, local, graph);
      for (const type of railTrains(rail))
        for (const index of order[type]) counts.set(index, (counts.get(index) ?? 0) + 1);
    }
    for (const p of getTurnouts(town)) {
      // Keep the handle on the clear side of a fork. At a diamond
      // crossing, put it in the corner between the two lines.
      const { links } = graph.at(p);
      const side = Array.from(links, n => Math.sin(Math.atan2(n.at.x - p.x, n.at.z - p.z) - p.yaw));
      const yaw = p.yaw + (side.reduce((a, b) => a + b, 0) > 0 ? Math.PI : 0);
      const along = links.size > 3 ? 0.694 : 0;
      lever(scenery, { x: p.x + Math.sin(yaw) * along, z: p.z + Math.cos(yaw) * along }, yaw, parts);
    }
    for (const c of crossings) crossing(scenery, c, parts);
    fixed = batch(scenery);
    fixed.name = 'tracks';
    root.add(fixed);
    for (const [index, count] of counts) stock.set(index, instances(index, count));
    if (crossings.length) {
      gates = instances('gate', crossings.length * 2);
      lamps = new T.InstancedMesh(lens, light, crossings.length * 2);
      lamps.name = 'crossing-lights';
      root.add(lamps);
    }
    step();
  }

  return { sync, step, materials: [light] };
}
