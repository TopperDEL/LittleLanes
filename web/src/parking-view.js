import * as T from 'three';
import { isParkingLot, parkingLayout, rampHeight } from './parking.js';
import { cityCar } from './city-cars.js';

const { ground, levels, rampStart, rampEnd, stallX, stallZ, apron } = parkingLayout;
const white = 0xfffcf1, steel = 0x94aec2, road = 0x536477, ink = 0x20324b,
  blue = 0x246cc7, cyan = 0x42c8dc, glass = 0x23719a, teal = 0x178483,
  amber = 0xffbb27, orange = 0xf67822, red = 0xee372e, green = 0x38df84;
const sides = [-1, 1];
const edge = 1.65, back = -1.796;
const lightX = -1.73, lightY = 1.693, lightZ = 1.058;
const lamps = stallX.map(x => lightX + x * 0.204);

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
  box(g, color, 0, 0, -0.042, 0.089, 0.006, 0.383);
  for (const s of sides)
    box(g, color, s * 0.063, 0, 0.092, 0.085, 0.007, 0.261).rotation.y = -0.717 * s;
}

// A wide, flush apron meets a street along its shoulder. At a dead end,
// taper into the round cap instead, overlapping just the painted verge.
const approaches = [];
function approach(curb) {
  const shape = new T.BoxGeometry();
  const pos = shape.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const front = pos.getZ(i) > 0;
    const width = curb ? 1.73 : front ? 1.35 : edge;
    pos.setXYZ(i, Math.sign(pos.getX(i)) * width, pos.getY(i) > 0 ? (front ? 0.014 : ground) : 0,
      front ? 2.45 : apron);
  }
  shape.computeVertexNormals();
  return shape;
}

function terminal(g, parts, curb) {
  const { box, round, group } = parts;
  const index = curb ? 1 : 0;
  approaches[index] ??= approach(curb);
  box(g, road, 0, 0, 0, 1, 1, 1).geometry = approaches[index];
  const depth = curb ? 0.30 : 0.53;
  box(g, road, 0, 0.007, 2.45 + depth / 2, curb ? 3.46 : 1.85, 0.014, depth);
  const paint = group(g, 0, (ground + 0.014) / 2 + 0.005, (2.45 + apron) / 2);
  paint.rotation.x = Math.atan((ground - 0.014) / (2.45 - apron));
  for (const s of sides) {
    const marking = group(paint, 0.42 * s, 0, 0);
    marking.rotation.y = s === 1 ? Math.PI : 0;
    arrow(marking, white, parts);
    box(paint, white, s * (curb ? 1.65 : 1.424), 0, 0, 0.055, 0.006, 0.76)
      .rotation.y = curb ? 0 : -0.36 * s;
  }
  box(paint, white, 0, 0, 0, 0.049, 0.006, 0.69);
  // Four lamps in bay order remain visible from above and either side.
  round(g, ink, lightX, 0.07, lightZ, 0.116, 0.14, 1, 8);
  round(g, steel, lightX, 0.56, lightZ, 0.053, 0.94, 1, 8);
  const marker = group(g, lightX, 1.235, lightZ);
  marker.scale.setScalar(0.885);
  sign(marker, parts);
  box(g, ink, lightX, lightY - 0.043, lightZ, 0.745, 0.137, 0.164, 0.042);
}

// Form the ramp, edge beams and rails from the same rounded grade used by
// traffic. Extrude along X so even the two transitions are closed solids.
const rampSections = {};
const railEnd = 0.99; // Leave room for the front overhang of turning cars.
function section(start, bottom, top) {
  const shape = new T.Shape();
  const samples = 18;
  const at = i => start + (rampEnd - start) * i / samples;
  shape.moveTo(-start, rampHeight(start) + top);
  for (let i = 1; i <= samples; i++)
    shape.lineTo(-at(i), rampHeight(at(i)) + top);
  if (bottom == null) {
    shape.lineTo(-rampEnd, 0.02);
    shape.lineTo(-start, 0.02);
  } else {
    for (let i = samples; i >= 0; i--)
      shape.lineTo(-at(i), rampHeight(at(i)) + bottom);
  }
  return new T.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false })
    .translate(0, 0, -0.5).rotateY(Math.PI / 2);
}

function ramp(g, parts) {
  const { box, group } = parts;
  function strip(color, x, width, start, bottom, top) {
    const key = [start, bottom, top].join('/');
    rampSections[key] ??= section(start, bottom, top);
    box(g, color, x, 0, 0, width, 1, 1).geometry = rampSections[key];
  }
  strip(road, edge / 2, edge, rampStart, null, 0);
  strip(white, 0.84, 0.044, rampStart, 0, 0.006);
  for (const x of [0, edge - 0.03]) {
    strip(teal, x, 0.076, railEnd, null, 0.06);
    strip(white, x, 0.082, railEnd, 0.056, 0.107);
    strip(cyan, x, 0.055, railEnd, 0.214, 0.273);
    for (const z of [rampEnd, 0.04, 0.54, railEnd])
      box(g, steel, x, rampHeight(z) + 0.158, z, 0.044, 0.162, 0.048);
  }
  for (const x of stallX.slice(2)) {
    const z = (rampEnd + rampStart) / 2;
    const marking = group(g, x, rampHeight(z) + 0.008, z);
    marking.rotation.x = Math.atan(rampHeight(z - 0.5) - rampHeight(z + 0.5));
    marking.rotation.y = Math.PI;
    marking.scale.setScalar(1.34);
    arrow(marking, amber, parts);
  }
}

function garage(g, parts) {
  const { box, group } = parts;
  const upper = levels[1];
  ramp(g, parts);
  // Cut back the canopy over the ground floor so parked cars remain
  // visible from above. The open portal clears even a tall delivery van.
  for (const x of [-1.62, 0, 1.62]) {
    for (const z of [-1.717, x < 0 ? -1.02 : -0.54]) {
      box(g, teal, x, 0.573, z, 0.085, 1.131, 0.103);
      box(g, amber, x, 0.18, z, 0.092, 0.104, 0.113);
    }
  }
  for (const s of sides) {
    const front = s === 1 ? rampEnd : -0.94;
    const z = (front + back) / 2, depth = front - back;
    box(g, white, s * edge / 2, upper - 0.061, z, edge, 0.079, depth);
    box(g, s === 1 ? road : teal, s * edge / 2, upper - 0.013, z, edge, 0.026, depth);
    box(g, cyan, s * 1.648, upper - 0.056, z, 0.022, 0.048, depth - 0.052);
    for (const end of sides) {
      box(g, steel, s * 1.62, upper + 0.118, z + end * (depth / 2 - 0.048), 0.055, 0.24, 0.053);
    }
    box(g, white, s * 1.62, upper + 0.241, z, 0.062, 0.063, depth);
  }
  for (const x of [-0.84, 0, 0.84])
    box(g, steel, x, upper + 0.123, -1.766, 0.054, 0.247, 0.059);
  box(g, white, 0, upper + 0.241, -1.766, 3.27, 0.063, 0.053);

  // A glazed stair tower and overhanging canopy mark the second floor.
  const tower = group(g, -0.834, upper, -1.374);
  box(tower, white, 0, 0.314, 0, 1.056, 0.628, 0.596);
  box(tower, glass, 0, 0.353, 0, 1.075, 0.396, 0.608);
  for (const x of [-0.478, 0, 0.478]) box(tower, white, x, 0.356, 0, 0.052, 0.402, 0.625);
  box(tower, teal, 0, 0.658, 0, 1.277, 0.105, 0.776, 0.042);
  box(tower, cyan, 0, 0.703, 0, 1.233, 0.055, 0.73);
  box(tower, white, 0, 0.757, 0, 0.558, 0.059, 0.387);
  for (const x of [-0.162, 0, 0.162])
    box(tower, steel, x, 0.795, 0, 0.082, 0.024, 0.297);
}

function garden(g, { box, round, leaves }) {
  // Thin corner islands leave a clear line into both outer bays.
  for (const s of sides) {
    const x = s * 1.829;
    box(g, white, x, 0.064, 0.097, 0.377, 0.128, 1.47, 0.057);
    box(g, 0x339461, x, 0.135, 0.097, 0.32, 0.05, 1.36);
    for (let i = 0; i < 4; i++) {
      leaves(g, i % 2 ? 0x67bf50 : 0x31a457, x, 0.205, 0.601 - i * 0.338,
        0.356, i % 2 ? 0.31 : 0.41, 0.52, 1);
    }
  }
  round(g, 0x91512e, 1.836, 0.532, 0.154, 0.085, 0.936, 0.74, 7);
  leaves(g, 0x43ac52, 1.903, 1.235, 0.146, 0.815, 0.883, 0.851, 1);
  leaves(g, 0x84cd42, 1.915, 1.565, 0.053, 0.68, 0.763, 0.684, 1);
  round(g, ink, -1.837, 0.833, -0.441, 0.046, 1.489, 1, 8);
  box(g, ink, -1.694, 1.556, -0.441, 0.385, 0.065, 0.074);
  box(g, amber, -1.489, 1.568, -0.441, 0.329, 0.106, 0.279, 0.047);
  box(g, white, -1.489, 1.51, -0.441, 0.283, 0.05, 0.252);
}

function parkingLot(g, parts, variant, curb) {
  const { box } = parts;
  const raised = variant === 0;
  box(g, road, 0, ground / 2, (back + apron) / 2, edge * 2, ground, apron - back);
  terminal(g, parts, curb);
  if (raised) garage(g, parts);
  else garden(g, parts);
  for (const x of stallX) {
    const y = raised && x > 0 ? levels[1] : ground;
    // A wheel stop and T-shaped paint at the mouth of every stall.
    box(g, amber, x, y + 0.034, -1.762, 0.546, 0.069, 0.063);
    for (const s of sides) {
      box(g, white, x + s * 0.314, y + 0.004, -0.512, 0.163, 0.007, 0.051);
      box(g, ink, x + s * 0.171, y + 0.064, -1.762, 0.081, 0.018, 0.065);
    }
  }
  for (const x of [-1.603, -0.84, 0, 0.84, 1.603]) {
    if (raised && x === 0) continue;
    const y = raised && x > 0 ? levels[1] : ground;
    box(g, white, x, y + 0.004, -1.11, 0.045, 0.007, 1.246);
  }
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

export function parkingModel(parts, variant, curb, samples = []) {
  const g = new T.Group();
  parkingLot(g, parts, variant, curb);
  for (const [i, x] of lamps.entries())
    parts.leaves(g, samples.includes(i) ? red : green, x, lightY, lightZ, 0.141, 0.141, 0.141, 1);
  return g;
}

export function parkingBadge(g, variant, parts) {
  if (variant === 1) return chargingStation(g, parts);
  if (variant === 2) return meter(g, parts);
  if (variant !== 0 && variant !== 3) throw new RangeError('Unknown parking toy: ' + variant);
  // Sample cars only on the menu. In the world, traffic draws every car.
  const samples = [0, 2];
  g.add(parkingModel(parts, variant, true, samples));
  for (const i of samples) {
    const y = variant === 0 && i === 2 ? levels[1] : ground;
    const car = parts.group(g, stallX[i], y, stallZ);
    car.rotation.y = Math.PI;
    cityCar(car, i === 2 ? 6 : 8, parts);
  }
}

// All lots share one static mesh and one set of instanced vacancy lights.
export function parkingView(world, batch, parts) {
  const root = new T.Group();
  root.name = 'parking';
  world.add(root);
  const led = new T.MeshBasicMaterial({ toneMapped: false });
  const lamp = new T.IcosahedronGeometry(0.071, 1);
  const free = new T.Color(green), full = new T.Color(red), arriving = new T.Color(amber);
  const states = new Map();
  let lots = [], key, decks, lights;

  function step(parking = [], time = 0) {
    if (!lots.length) return;
    states.clear();
    for (const state of parking) states.set(state.id, state);
    for (let i = 0; i < lots.length; i++) {
      const state = states.get(lots[i].id);
      for (let j = 0; j < lamps.length; j++) {
        const color = state?.slots[j] != null ? full :
          state?.reserved === j && Math.sin(time * 9) > 0 ? arriving : free;
        lights.setColorAt(i * lamps.length + j, color);
      }
    }
    lights.instanceColor.needsUpdate = true;
  }

  function sync(town) {
    const sites = town.items.filter(isParkingLot);
    const next = JSON.stringify(sites);
    if (key === next) return;
    key = next;
    decks?.geometry.dispose();
    lights?.dispose();
    root.clear();
    states.clear();
    decks = lights = undefined;
    lots = sites;
    if (!lots.length) return;
    const scenery = new T.Group();
    lights = new T.InstancedMesh(lamp, led, lamps.length * lots.length);
    lights.name = 'vacancy';
    const pose = new T.Matrix4();
    for (const [i, item] of lots.entries()) {
      const g = parts.group(scenery, item.x, 0, item.z);
      g.rotation.y = item.yaw;
      parkingLot(g, parts, item.variant, item.curb);
      g.updateMatrix();
      for (const [j, x] of lamps.entries()) {
        pose.makeTranslation(x, lightY, lightZ).premultiply(g.matrix);
        lights.setMatrixAt(i * lamps.length + j, pose);
      }
    }
    decks = batch(scenery);
    decks.name = 'decks';
    root.add(decks, lights);
    step();
  }

  return { sync, step, materials: [led] };
}
