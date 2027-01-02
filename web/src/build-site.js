import { Group } from 'three';

const cream = 0xfff3d9, glass = 0x285374, sky = 0x77cde0, ink = 0x203654,
  teal = 0x12837c, gold = 0xffbf22, brick = 0xd55c3b, wood = 0x8c4f36;
const sides = [-1, 1];

// Each delivery raises a complete section from the top of the previous one.
// Use the same heights for the delivery marker, including the empty slab.
const heights = [0.26, 2.64, 5.04, 7.5];
export const buildHeight = level => heights[level ?? 0];

function plot(g, { box, round, leaves }) {
  round(g, 0x86bd5f, 0, 0.045, 0, 1.27, 0.09, 1, 16);
  box(g, 0x93a7b2, 0, 0.155, 0, 1.782, 0.13, 1.782);
  box(g, cream, 0, 0.23, 0, 1.71, 0.06, 1.71);
  for (const s of sides) {
    for (let i = 0; i < 4; i++)
      box(g, i % 2 ? brick : 0xe27843, s * (0.111 + i * 0.218), 0.16, 0.897, 0.204, 0.095, 0.03);
    leaves(g, 0x248b56, s * 0.595, 0.156, 0.965, 0.26, 0.201, 0.217);
  }
  box(g, 0xb7bdbe, 0, 0.117, 1.036, 0.783, 0.065, 0.288);
  box(g, cream, 0, 0.175, 0.94, 0.706, 0.079, 0.199);
}

// The glass wraps all four faces. One band per floor and continuous
// uprights keep the number of parts independent of the number of panes.
function offices(g, bottom, height, width, floors, { box }) {
  const pitch = height / floors;
  // Stop the core and mullions inside the top slab to avoid coincident faces.
  const rise = height - 0.025, center = bottom + rise / 2;
  box(g, ink, 0, center, 0, width, rise, width);
  for (let i = 0; i < floors; i++) {
    const y = bottom + (i + 0.5) * pitch;
    box(g, i % 2 ? 0x277ea2 : 0x339ab5, 0, y, 0, width + 0.026, pitch - 0.095, width + 0.026);
    box(g, sky, 0, y + 0.133, 0, width + 0.033, 0.133, width + 0.033);
    box(g, cream, 0, y + pitch / 2 - 0.026, 0, width + 0.111, 0.052, width + 0.111);
  }
  for (const s of sides) {
    const face = s * width / 2;
    for (const t of sides) {
      box(g, cream, face, center, t * width / 2, 0.085, rise, 0.085);
      box(g, glass, face, center, t * width / 6, 0.061, rise, 0.047);
      box(g, glass, t * width / 6, center, face, 0.047, rise, 0.061);
    }
  }
}

function lobby(g, height, kit) {
  const { box, round, leaves } = kit;
  box(g, glass, 0, 0.48, 0, 1.492, 0.96, 1.492);
  for (const s of sides) {
    for (const t of sides) {
      box(g, cream, s * 0.728, 0.469, t * 0.728, 0.131, 0.938, 0.131);
      box(g, sky, s * 0.745, 0.488, t * 0.352, 0.035, 0.612, 0.556);
    }
    box(g, sky, s * 0.4, 0.488, -0.75, 0.524, 0.612, 0.035);
    box(g, cream, s * 0.309, 0.426, 0.753, 0.077, 0.852, 0.089);
    box(g, sky, s * 0.14, 0.401, 0.754, 0.245, 0.742, 0.048);
    box(g, gold, s * 0.059, 0.375, 0.792, 0.035, 0.179, 0.032);
    round(g, teal, s * 0.508, 0.092, 0.834, 0.102, 0.184, 1.21, 8);
    leaves(g, 0x64bf4e, s * 0.508, 0.365, 0.831, 0.303, 0.479, 0.307);
  }
  box(g, cream, 0, 0.905, 0, 1.674, 0.11, 1.674);
  box(g, gold, 0, 0.857, 0.904, 0.973, 0.099, 0.452, 0.034);
  offices(g, 0.96, height - 0.96, 1.491, 2, kit);
}

function tower(g, height, kit) {
  offices(g, 0, height, 1.253, 4, kit);
  for (const s of sides) {
    kit.box(g, gold, 0, height / 2, s * 0.655, 0.067, height - 0.052, 0.036);
    kit.box(g, gold, s * 0.655, height / 2, 0, 0.036, height - 0.052, 0.067);
  }
}

function crown(g, height, kit) {
  const { box, round } = kit;
  offices(g, 0, 1.124, 0.982, 2, kit);
  box(g, gold, 0, 1.161, 0, 1.184, 0.074, 1.184);
  box(g, ink, 0, 1.279, 0, 0.934, 0.162, 0.934);
  box(g, cream, 0, 1.388, 0, 0.963, 0.072, 0.963);
  round(g, teal, 0, 1.52, 0, 0.539, 0.208, 0.519, 4).rotation.y = Math.PI / 4;
  round(g, gold, 0, 1.66, 0, 0.269, 0.112, 0.8, 8);
  round(g, cream, 0, 1.944, 0, 0.143, 0.487, 0.437, 8);
  round(g, ink, 0, 2.276, 0, 0.046, 0.218, 1, 8);
  round(g, 0xff422e, 0, height - 0.072, 0, 0.083, 0.144, 0.85, 8);
}

export function site(g, variant, kit) {
  plot(g, kit);
  [lobby, tower, crown].forEach((build, i) => {
    const level = kit.group(g, 0, buildHeight(i), 0);
    level.name = 'level' + (i + 1);
    build(level, buildHeight(i + 1) - buildHeight(i), kit);
  });
}

function pallet(g, { box, group }) {
  for (let i = -1; i <= 1; i++) box(g, wood, i * 0.334, 0.139, 0, 0.105, 0.118, 0.731);
  for (let i = -2; i <= 2; i++) box(g, 0xecad6e, 0, 0.221, i * 0.15, 0.866, 0.062, 0.129);
  const load = group(g, 0, 0, 0);
  load.name = 'load';
  for (let i = 0; i < 4; i++) {
    const layer = group(load, 0, 0.339 + i * 0.173, 0);
    if (i % 2) layer.rotation.y = Math.PI / 2;
    for (const s of sides) {
      for (let j = -1; j <= 1; j++) {
        box(layer, (i + j + s) % 3 ? brick : 0xf48948, s * 0.18, 0, j * 0.237, 0.345, 0.163, 0.224);
      }
    }
  }
  for (const s of sides) box(load, gold, s * 0.204, 0.597, 0, 0.05, 0.697, 0.723);
}

export function supplies(g, variant, kit) {
  kit.round(g, 0xd7d5c6, 0, 0.04, 0, 0.622, 0.08, 1, 16);
  pallet(g, kit);
}

export function resourcePile(kit) {
  const { box, round, group } = kit;
  const g = new Group();
  round(g, 0xd7d5c6, 0, 0.04, 0, 1.075, 0.08, 1, 16);
  for (const s of sides) {
    const stack = group(g, 0.398 * s, 0.014, 0.217);
    stack.scale.setScalar(0.82);
    pallet(stack, kit);
  }
  for (let i = 0; i < 3; i++)
    box(g, i % 2 ? glass : 0x7197b5, 0, 0.147 + 0.131 * i, -0.427, 1.536, 0.126, 0.394);
  for (const s of sides) box(g, ink, s * 0.528, 0.28, -0.427, 0.062, 0.405, 0.413);
  // A solid downward arrow stays legible when the player walks around it.
  const arrow = group(g, 0, 0.956, 0);
  arrow.name = 'pickup-arrow';
  for (let i = 0; i < 2; i++) {
    const tip = round(arrow, gold, 0, 0.47 + i * 0.006, 0, 0.467, 0.198, 1, 3);
    tip.rotation.set(Math.PI / 2, i * Math.PI / 2, 0, 'YXZ');
  }
  box(arrow, gold, 0, 0.905, 0, 0.204, 0.456, 0.204);
  box(arrow, ink, 0, 1.037, 0, 0.212, 0.058, 0.212);
  return g;
}
