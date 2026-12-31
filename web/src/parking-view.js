import * as T from 'three';
import { parkingLayout } from './parking.js';
import { cityCar } from './city-cars.js';

const { ground, levels, liftZ, stallZ } = parkingLayout;
const white = 0xfffcf1, steel = 0x94aec2, road = 0x536477, ink = 0x20324b,
  blue = 0x246cc7, cyan = 0x42c8dc, glass = 0x23719a, teal = 0x178483,
  amber = 0xffbb27, orange = 0xf67822, red = 0xee372e, green = 0x38df84;
const sides = [-1, 1];
const gateX = 0.95, gateY = 0.555, gateZ = 1.77;
const lightX = -1.076, lightY = 1.135, lightZ = 1.635;

function sign(g, { box }) {
  box(g, white, 0, 0, 0, 0.824, 0.815, 0.139, 0.063);
  box(g, blue, 0, 0, 0, 0.755, 0.749, 0.148, 0.064);
  // Double-sided parking sign.
  for (const s of sides) {
    box(g, white, -0.137 * s, 0, s * 0.082, 0.11, 0.543, 0.022);
    for (const y of [0.222, -0.031]) box(g, white, s * 0.015, y, s * 0.083, 0.323, 0.102, 0.023);
    box(g, white, s * 0.161, 0.097, s * 0.082, 0.102, 0.263, 0.022);
  }
}

function arrow(g, color, { box }) {
  box(g, color, 0, 0, -0.073, 0.089, 0.006, 0.321);
  for (const s of sides)
    box(g, color, s * 0.074, 0, 0.092, 0.085, 0.007, 0.261).rotation.y = -0.717 * s;
}

function terminal(g, parts) {
  const { box, round, group } = parts;
  // +Z towards the road. Only the entering lane passes under the boom.
  box(g, road, 0, 0.007, 2.04, 1.85, 0.014, 1.88);
  for (const s of sides) {
    box(g, white, s * 0.858, 0.016, 2.083, 0.054, 0.005, 1.71);
    const marking = group(g, 0.42 * s, 0.018, 2.364);
    marking.rotation.y = s === 1 ? Math.PI : 0;
    arrow(marking, white, parts);
  }
  box(g, white, 0, 0.016, 2.215, 0.057, 0.005, 1.335);
  box(g, amber, 0.425, 0.018, 1.948, 0.725, 0.005, 0.074);
  box(g, ink, gateX, 0.068, gateZ, 0.287, 0.136, 0.312);
  box(g, amber, gateX, 0.362, gateZ - 0.059, 0.201, 0.537, 0.184, 0.027);
  box(g, ink, gateX, 0.319, gateZ + 0.035, 0.123, 0.125, 0.029);
  round(g, ink, gateX, gateY, gateZ, 0.105, 0.231, 1, 8).rotation.x = Math.PI / 2;
  round(g, white, gateX, gateY, gateZ + 0.117, 0.059, 0.031, 1, 8).rotation.x = Math.PI / 2;

  round(g, ink, lightX, 0.072, lightZ, 0.154, 0.144, 1, 8);
  round(g, steel, lightX, 0.683, lightZ - 0.094, 0.051, 1.221, 1, 8);
  const marker = group(g, lightX, 1.585, lightZ - 0.093);
  marker.scale.setScalar(0.784);
  sign(marker, parts);
  box(g, ink, lightX, lightY, lightZ - 0.087, 0.566, 0.286, 0.162, 0.044);
}

function garage(g, parts) {
  const { box, round, group } = parts;
  terminal(g, parts);
  box(g, steel, 0, 0.005, -0.364, 2.203, 0.01, 2.951);
  // Behind the open lift shaft a small glazed attendant's office supports
  // both parking bays. The slot levels refer to the top of the asphalt.
  box(g, white, 0, 0.576, stallZ, 1.823, 1.112, 1.328);
  box(g, teal, 0, 0.108, stallZ, 1.922, 0.194, 1.394);
  box(g, glass, 0, 0.725, stallZ, 1.839, 0.603, 1.341);
  for (const x of [-0.379, 0.379]) box(g, white, x, 0.719, stallZ, 0.064, 0.62, 1.36);
  for (const s of sides) {
    box(g, white, s * 0.915, 0.683, stallZ, 0.044, 0.711, 0.059);
    box(g, amber, s * 0.935, 0.381, stallZ, 0.152, 0.086, 1.334);
    box(g, teal, s * 0.911, 1.326, -1.735, 0.183, 2.631, 0.198);
    box(g, teal, s * 0.911, 1.326, -0.44, 0.183, 2.63, 0.187);
    // Open-sided lift guides with small painted level indicators.
    box(g, ink, s * 0.897, 0.082, liftZ, 0.284, 0.163, 0.413);
    box(g, teal, s * 0.905, 1.585, liftZ, 0.177, 2.975, 0.234);
    box(g, steel, s * 0.791, 1.574, liftZ, 0.052, 2.913, 0.105);
    box(g, amber, s * 0.904, 3.066, liftZ, 0.248, 0.111, 0.308);
    for (const y of levels) {
      box(g, amber, s * 0.904, y, liftZ, 0.184, 0.072, 0.249);
      box(g, teal, s * 0.909, y - 0.077, 0, 0.137, 0.136, 0.843);
    }
  }
  for (const [i, y] of levels.entries()) {
    box(g, white, 0, y - 0.107, stallZ, 2.117, 0.167, 1.51, 0.039);
    box(g, road, 0, y - 0.031, stallZ, 2.011, 0.062, 1.474);
    box(g, amber, 0, y + 0.034, -1.698, 1.023, 0.066, 0.075);
    for (const s of sides) {
      box(g, i ? blue : cyan, s * 1.053, y - 0.108, stallZ, 0.024, 0.084, 1.297);
      box(g, white, s * 0.411, y + 0.002, stallZ, 0.048, 0.005, 1.312);
      for (const end of sides) {
        box(g, steel, s * 0.927, y + 0.124, stallZ + end * 0.58, 0.045, 0.276, 0.044);
      }
      box(g, white, s * 0.927, y + 0.251, stallZ, 0.059, 0.061, 1.283);
    }
    const marking = group(g, 0, y + 0.004, stallZ);
    arrow(marking, white, parts);
  }
  for (const s of sides) round(g, ink, s * 0.313, 2.929, -1.782, 0.04, 0.636, 1, 7);
  const logo = group(g, 0, 3.448, -1.79);
  logo.scale.setScalar(1.284);
  sign(logo, parts);
}

function boom(g, { box }) {
  box(g, white, -0.456, 0, 0, 0.912, 0.104, 0.074);
  for (let i = 0; i < 4; i++) box(g, red, -0.191 - 0.22 * i, 0, 0, 0.11, 0.108, 0.078);
}

function lift(g, { round, box }) {
  round(g, amber, 0, -0.022, 0, 0.711, 0.021, 1, 24);
  round(g, ink, 0, -0.008, 0, 0.698, 0.016, 1, 24);
  for (const s of sides) {
    box(g, steel, s * 0.225, 0.001, 0, 0.145, 0.004, 1.111);
    box(g, amber, s * 0.328, 0.003, 0, 0.036, 0.005, 1.071);
  }
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    box(g, i % 2 ? amber : white, 0.642 * Math.sin(a), 0.004, 0.642 * Math.cos(a),
      0.138, 0.008, 0.067).rotation.y = a;
  }
  // An asymmetric marker makes even the empty turntable's return visible.
  arrow(g, cyan, { box });
}

function piston(g, { round }) {
  round(g, steel, 0, 0.5, 0, 0.174, 1, 1, 10);
  round(g, teal, 0, 0.245, 0, 0.233, 0.49, 1, 10);
  round(g, amber, 0, 0.49, 0, 0.247, 0.055, 1, 10);
  round(g, teal, 0, 0.96, 0, 0.241, 0.078, 2.48, 16);
}

function chargingStation(g, parts) {
  const { box, round, group, leaves } = parts;
  round(g, teal, 0, 0.067, 0, 1.059, 0.134, 0.972, 12);
  box(g, ink, -0.093, 0.215, -0.126, 0.817, 0.184, 0.666, 0.063);
  box(g, white, -0.093, 0.991, -0.126, 0.687, 1.477, 0.506, 0.104);
  box(g, teal, -0.093, 1.698, -0.126, 0.738, 0.139, 0.551, 0.062);
  box(g, ink, -0.093, 1.311, 0.135, 0.521, 0.437, 0.062, 0.027);
  box(g, cyan, -0.093, 1.318, 0.175, 0.406, 0.301, 0.034);
  for (let i = 0; i < 3; i++)
    box(g, green, -0.211 + i * 0.103, 1.319, 0.195, 0.069, 0.169, 0.018);
  round(g, teal, -0.093, 0.762, 0.136, 0.224, 0.058, 1, 12).rotation.x = Math.PI / 2;
  for (const s of sides)
    box(g, amber, -0.093, 0.762 + s * 0.079, 0.18, 0.078, 0.226, 0.036).rotation.z = -0.572;
  box(g, amber, -0.093, 0.762, 0.18, 0.135, 0.062, 0.04);
  // Coiled cable with the plug resting in a holster on the right.
  const path = [[0.232, 0.614], [0.368, 0.383], [0.524, 0.306], [0.701, 0.393],
    [0.772, 0.661], [0.741, 0.954], [0.525, 1.19]];
  for (let i = 1; i < path.length; i++) {
    const [x, y] = path[i - 1], [xx, yy] = path[i];
    round(g, ink, (x + xx) / 2, (y + yy) / 2, -0.109, 0.044,
      Math.hypot(xx - x, yy - y) + 0.023, 1, 7).rotation.z = Math.atan2(x - xx, yy - y);
  }
  const plug = group(g, 0.467, 1.229, -0.109);
  plug.rotation.z = 0.39;
  box(plug, teal, 0, 0, 0, 0.156, 0.373, 0.179, 0.058);
  box(g, ink, 0.347, 1.341, -0.109, 0.21, 0.167, 0.198);
  for (const s of sides) {
    round(g, steel, s * 0.55, 0.299, 0.559, 0.069, 0.362, 1, 8);
    leaves(g, amber, s * 0.55, 0.478, 0.559, 0.166, 0.156, 0.166);
  }
}

function meter(g, parts) {
  const { box, round, group } = parts;
  round(g, steel, 0, 0.067, 0, 0.669, 0.134, 0.934, 12);
  round(g, ink, 0, 0.181, 0, 0.241, 0.168, 0.782, 8);
  round(g, 0x58758e, 0, 0.657, 0, 0.109, 0.869, 1, 9);
  const badge = group(g, 0, 0.673, 0.112);
  badge.scale.setScalar(0.472);
  sign(badge, parts);
  box(g, orange, 0, 1.275, 0, 0.606, 0.507, 0.384, 0.089);
  for (const [c, r, depth] of [[orange, 0.39, 0.389], [ink, 0.316, 0.406], [white, 0.261, 0.418]]) {
    round(g, c, 0, 1.608, 0, r, depth, 1, 16).rotation.x = Math.PI / 2;
  }
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.474;
    box(g, i > 1 ? red : teal, Math.sin(a) * 0.213, 1.608 + Math.cos(a) * 0.213, 0.212,
      0.036, 0.066, 0.018).rotation.z = -a;
  }
  box(g, red, -0.048, 1.669, 0.226, 0.044, 0.219, 0.022).rotation.z = 0.643;
  round(g, ink, 0, 1.605, 0.24, 0.05, 0.028, 1, 9).rotation.x = Math.PI / 2;
  box(g, ink, 0, 1.218, 0.194, 0.305, 0.067, 0.05);
}

export function parkingBadge(g, variant, parts) {
  if (variant === 1) return chargingStation(g, parts);
  if (variant === 2) return meter(g, parts);
  if (variant !== 0) throw new RangeError('Unknown parking toy: ' + variant);
  garage(g, parts);
  cityCar(parts.group(g, 0, levels[1], stallZ), 6, parts);
  lift(parts.group(g, 0, ground, liftZ), parts);
  boom(parts.group(g, gateX, gateY, gateZ), parts);
  for (const s of sides)
    parts.leaves(g, s > 0 ? red : green, lightX + s * 0.122, lightY, lightZ, 0.172, 0.172, 0.103, 1);
}

// Static decks share one draw call. The actual vehicles are always drawn
// by traffic, including when a lift moves or the garage is full.
export function parkingView(world, batch, parts) {
  const root = new T.Group(), pose = new T.Object3D();
  root.name = 'parking';
  world.add(root);
  const led = new T.MeshBasicMaterial({ toneMapped: false });
  const lamp = new T.IcosahedronGeometry(0.083, 1);
  const free = new T.Color(green), full = new T.Color(red), arriving = new T.Color(amber);
  const models = new Map(), states = new Map();
  let lots = [], key, decks, tables, rams, gates, lights;

  function instances(build, name) {
    if (!models.has(build)) {
      const model = new T.Group();
      build(model, parts);
      models.set(build, batch(model));
    }
    const model = models.get(build);
    const mesh = new T.InstancedMesh(model.geometry, model.material, lots.length);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    return mesh;
  }

  function place(mesh, i, lot, x, y, z, turn = 0, roll = 0, height = 1) {
    const { item, sin, cos } = lot;
    pose.position.set(item.x + x * cos + z * sin, y, item.z - x * sin + z * cos);
    pose.rotation.set(0, item.yaw + turn, roll, 'YXZ');
    pose.scale.set(1, height, 1);
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
  }

  function step(parking = [], time = 0) {
    if (!lots.length) return;
    states.clear();
    for (const state of parking) states.set(state.id, state);
    for (let i = 0; i < lots.length; i++) {
      const lot = lots[i], state = states.get(lot.item.id);
      const y = state?.lift ?? ground, gate = state?.gate ?? 0;
      place(tables, i, lot, 0, y, liftZ, state?.turn);
      place(rams, i, lot, 0, 0, liftZ, 0, 0, y - 0.018);
      place(gates, i, lot, gateX, gateY, gateZ, 0, -gate * Math.PI / 2);
      const reserved = gate > 0 && Math.sin(time * 9) > 0 ? state.slots.indexOf(null) : -1;
      for (let j = 0; j < 2; j++) {
        const color = state?.slots[j] != null ? full : reserved === j ? arriving : free;
        lights.setColorAt(i * 2 + j, color);
      }
    }
    tables.instanceMatrix.needsUpdate = rams.instanceMatrix.needsUpdate = true;
    gates.instanceMatrix.needsUpdate = lights.instanceColor.needsUpdate = true;
  }

  function sync(town) {
    const garages = town.items.filter(o => o.type === 'parking' && o.variant === 0);
    const next = JSON.stringify(garages);
    if (key === next) return;
    key = next;
    decks?.geometry.dispose();
    for (const mesh of root.children) if (mesh.isInstancedMesh) mesh.dispose();
    root.clear();
    states.clear();
    decks = tables = rams = gates = lights = undefined;
    lots = garages.map(item => ({ item, sin: Math.sin(item.yaw), cos: Math.cos(item.yaw) }));
    if (!lots.length) return;

    const scenery = new T.Group();
    for (const item of garages) {
      const g = parts.group(scenery, item.x, 0, item.z);
      g.rotation.y = item.yaw;
      garage(g, parts);
    }
    decks = batch(scenery);
    decks.name = 'decks';
    root.add(decks);
    tables = instances(lift, 'turntables');
    rams = instances(piston, 'pistons');
    gates = instances(boom, 'parking-arms');
    lights = new T.InstancedMesh(lamp, led, 2 * lots.length);
    lights.name = 'vacancy';
    for (let i = 0; i < lots.length; i++) {
      for (let j = 0; j < 2; j++)
        place(lights, i * 2 + j, lots[i], lightX + sides[j] * 0.122, lightY, lightZ);
    }
    root.add(lights);
    step();
  }

  return { sync, step, materials: [led] };
}
