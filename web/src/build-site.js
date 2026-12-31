// Construction deliveries raise the three sections around their lower edges.
const cream = 0xfff3d9,
  wood = 0x8c4f36,
  brick = 0xd55c3b,
  roof = 0xe94b35,
  glass = 0x285374,
  sky = 0x77cde0,
  teal = 0x12837c,
  gold = 0xffbf22;
const sides = [-1, 1];

function plot(g, { box, leaves, round }) {
  box(g, 0x9aca5d, 0, 0.04, 0, 2.54, 0.08, 2.24, 0.04);
  box(g, 0xb7ac9f, 0, 0.15, -0.216, 1.913, 0.142, 1.494);
  box(g, 0xffd09b, 0, 0.232, -0.216, 1.798, 0.055, 1.396);
  box(g, cream, 0, 0.153, 0.569, 0.645, 0.146, 0.298);
  box(g, 0xf6daab, 0, 0.103, 0.894, 0.559, 0.049, 0.298);
  for (const s of sides) {
    // Brick courses mark the footprint even on the empty site.
    for (let i = 0; i < 4; i++) {
      box(g, i % 2 ? brick : 0xe27843, s * (0.117 + i * 0.225), 0.169, 0.539, 0.207, 0.095, 0.04);
    }
    box(g, cream, s * 0.788, 0.208, 0.996, 0.845, 0.072, 0.056);
    for (let i = 0; i < 5; i++) {
      box(g, cream, s * (0.402 + i * 0.19), 0.23, 1.039, 0.084, 0.302, 0.056);
    }
    leaves(g, 0x258f50, s * 0.927, 0.24, 0.734, 0.506, 0.483, 0.475);
    leaves(g, 0x76bd35, s * 0.697, 0.23, 0.758, 0.453, 0.387, 0.47);
    round(g, teal, s * 1.09, 0.158, -0.64, 0.116, 0.161, 1.18, 8);
    leaves(g, 0x258f50, s * 1.09, 0.424, -0.64, 0.314, 0.579, 0.333, 1);
  }
}

function windowPane(g, x, y, z, { box }) {
  box(g, cream, x, y, z, 0.444, 0.514, 0.059);
  box(g, glass, x, y, z + 0.036, 0.374, 0.441, 0.036);
  box(g, sky, x, y + 0.04, z + 0.058, 0.332, 0.319, 0.021);
  box(g, cream, x, y, z + 0.075, 0.036, 0.44, 0.023);
  box(g, cream, x, y - 0.249, z + 0.036, 0.513, 0.069, 0.152);
}

function walls(g, paint, kit) {
  const { box, group } = kit;
  box(g, paint, 0, 0.445, -0.216, 1.782, 0.89, 1.375);
  box(g, wood, 0, 0.897, -0.216, 1.869, 0.086, 1.441);
  for (const s of sides) {
    box(g, wood, s * 0.854, 0.432, 0.441, 0.109, 0.863, 0.112);
    windowPane(g, s * 0.535, 0.463, 0.476, kit);
    const side = group(g, s * 0.893, 0.463, -0.227);
    side.rotation.y = s * Math.PI / 2;
    windowPane(side, 0, 0, 0, kit);
    const rear = group(g, s * 0.429, 0.466, -0.906);
    rear.rotation.y = Math.PI;
    windowPane(rear, 0, 0, 0, kit);
  }
}

function entrance(g, kit) {
  const { box, round } = kit;
  walls(g, 0xffd095, kit);
  box(g, cream, 0, 0.414, 0.49, 0.505, 0.828, 0.073);
  box(g, teal, 0, 0.394, 0.541, 0.414, 0.788, 0.054);
  round(g, cream, 0, 0.559, 0.569, 0.134, 0.034).rotation.x = Math.PI / 2;
  round(g, glass, 0, 0.559, 0.597, 0.095, 0.027).rotation.x = Math.PI / 2;
  box(g, gold, 0.127, 0.33, 0.584, 0.067, 0.072, 0.065);
}

function balcony(g, kit) {
  const { box, leaves } = kit;
  walls(g, 0xffe6b9, kit);
  box(g, wood, 0, 0.427, 0.486, 0.46, 0.832, 0.059);
  box(g, sky, 0, 0.43, 0.529, 0.374, 0.712, 0.04);
  box(g, cream, 0, 0.43, 0.557, 0.039, 0.705, 0.022);
  box(g, wood, 0, 0.063, 0.672, 1.539, 0.116, 0.478);
  box(g, teal, 0, 0.376, 0.873, 1.542, 0.07, 0.088);
  for (let i = -4; i <= 4; i++) box(g, teal, i * 0.18, 0.23, 0.871, 0.064, 0.24, 0.057);
  for (const s of sides) {
    box(g, teal, s * 0.72, 0.375, 0.683, 0.069, 0.071, 0.389);
    box(g, brick, s * 0.49, 0.273, 0.966, 0.516, 0.153, 0.149);
    for (let i = -1; i <= 1; i++) {
      leaves(g, i ? 0xf6425d : gold, s * 0.49 + i * 0.155, 0.383, 0.975, 0.194, 0.181, 0.168);
    }
  }
}

function attic(g, { box, round }) {
  // Stepped gables tuck into the red tile panels on both sides.
  for (let i = 0; i < 7; i++) box(g, cream, 0, 0.05 + i * 0.095, -0.216, 1.778 - i * 0.251, 0.1, 1.371);
  for (const s of sides) {
    box(g, wood, s * 0.487, 0.405, -0.216, 1.214, 0.089, 1.638).rotation.z = -s * 0.646;
    box(g, roof, s * 0.513, 0.467, -0.216, 1.323, 0.139, 1.632, 0.036).rotation.z = -s * 0.646;
  }
  box(g, 0xbd3830, 0, 0.876, -0.216, 0.202, 0.126, 1.654, 0.053);
  round(g, teal, 0, 0.252, 0.48, 0.167, 0.057).rotation.x = Math.PI / 2;
  round(g, sky, 0, 0.252, 0.523, 0.114, 0.039).rotation.x = Math.PI / 2;
  box(g, brick, 0.549, 0.641, -0.557, 0.248, 0.711, 0.258);
  box(g, wood, 0.549, 1.001, -0.557, 0.32, 0.074, 0.334);
  box(g, glass, 0.549, 1.042, -0.557, 0.166, 0.014, 0.177);
}

export function site(g, variant, kit) {
  plot(g, kit);
  [entrance, balcony, attic].forEach((build, i) => {
    const level = kit.group(g, 0, 0.259 + i * 0.94, 0);
    level.name = 'level' + (i + 1);
    build(level, kit);
  });
}

export function supplies(g, variant, kit) {
  const { box, round, group } = kit;
  round(g, 0xd7d5c6, 0, 0.04, 0, 0.622, 0.08, 1, 16);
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
