// Nachtmarkt. Lamps share paint with unlit parts. Mark individual meshes so
// evening lighting can change without altering a shared material.
const ink = 0x233359,
  brass = 0xffb335,
  cream = 0xfff0d7,
  cherry = 0xf23842,
  teal = 0x138f97,
  pink = 0xf34386,
  warm = 0xffe890;
const sides = [-1, 1];

function light(mesh) {
  mesh.userData.lit = true;
}

function lampions(g, { box, round, group }) {
  for (const side of sides) {
    const x = side * 0.96;
    box(g, ink, x, 0.14, 0, 0.36, 0.28, 0.59);
    box(g, cherry, x, 1.43, 0, 0.145, 2.42, 0.145);
    box(g, brass, x, 0.33, 0, 0.235, 0.105, 0.235);
    box(g, ink, x, 2.49, 0, 0.235, 0.18, 0.235);
  }
  box(g, cherry, 0, 2.37, 0, 2.5, 0.125, 0.185);
  box(g, ink, 0, 2.66, 0, 2.59, 0.105, 0.34);
  box(g, brass, 0, 2.593, 0, 2.51, 0.044, 0.287);
  for (let i = -1; i <= 1; i++) {
    const paper = i ? 0xff9f26 : cherry;
    const lamp = group(g, i * 0.635, 2.31, 0);
    if (i) lamp.scale.setScalar(0.73);
    round(lamp, ink, 0, -0.087, 0, 0.024, 0.19, 1, 5);
    round(lamp, brass, 0, -0.197, 0, 0.204, 0.086, 1, 8);
    light(round(lamp, paper, 0, -0.319, 0, 0.338, 0.168, 0.58, 8));
    light(round(lamp, paper, 0, -0.583, 0, 0.338, 0.36, 1, 8));
    light(round(lamp, paper, 0, -0.847, 0, 0.196, 0.168, 1.724, 8));
    round(lamp, brass, 0, -0.583, 0, 0.35, 0.04, 1, 8);
    round(lamp, ink, 0, -0.966, 0, 0.209, 0.083, 1, 8);
    round(lamp, brass, 0, -1.123, 0, 0.068, 0.257, 0.42, 6);
  }
}

function pedestal(g, { round }) {
  round(g, ink, 0, 0.062, 0, 0.32, 0.124, 0.91, 8);
  round(g, teal, 0, 0.265, 0, 0.235, 0.286, 0.69, 8);
  round(g, brass, 0, 0.437, 0, 0.19, 0.084, 1, 8);
}

function lantern(g, parts) {
  const { round, box, leaves } = parts;
  pedestal(g, parts);
  round(g, ink, 0, 1.063, 0, 0.123, 1.19, 0.74, 8);
  round(g, brass, 0, 1.577, 0, 0.137, 0.094, 1, 8);
  round(g, ink, 0, 1.719, 0, 0.158, 0.196, 2.03, 6);
  light(round(g, warm, 0, 2.146, 0, 0.293, 0.67, 1.34, 6));
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3;
    const rib = box(g, ink, 0.342 * Math.sin(angle), 2.146, 0.342 * Math.cos(angle), 0.057, 0.72, 0.057);
    rib.rotation.set(0.147, angle, 0, 'YXZ');
  }
  round(g, brass, 0, 2.49, 0, 0.453, 0.074, 1, 6);
  round(g, teal, 0, 2.67, 0, 0.513, 0.29, 0.187, 6);
  leaves(g, brass, 0, 2.864, 0, 0.252, 0.252, 0.252);
}

function booth(g, paint, stripe, { box, leaves }) {
  box(g, ink, 0, 0.068, 0, 1.93, 0.136, 1.13);
  box(g, paint, 0, 0.396, 0, 1.89, 0.56, 1.09);
  box(g, cream, 0, 0.691, 0, 2.05, 0.13, 1.25, 0.052);
  for (const s of sides) {
    box(g, paint, s * 0.898, 1.228, -0.452, 0.096, 1.015, 0.096);
    box(g, paint, s * 0.898, 1.122, 0.452, 0.096, 0.801, 0.096);
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.31, c = i % 2 ? stripe : cream;
    box(g, c, x, 1.657, 0, 0.31, 0.099, 1.458).rotation.x = 0.231;
    box(g, c, x, 1.425, 0.69, 0.31, 0.155, 0.077);
    light(leaves(g, warm, x, 1.389, 0.74, 0.116, 0.116, 0.11));
  }
}

function snackBar(g, parts) {
  const { box, leaves, round } = parts;
  booth(g, teal, cherry, parts);
  // Grill, takeaway fries and squeeze bottles.
  box(g, ink, -0.354, 0.829, 0.124, 0.779, 0.15, 0.553);
  for (let i = 0; i < 3; i++) {
    round(g, 0xb64f30, -0.57 + i * 0.214, 0.949, 0.125, 0.061, 0.42, 1, 6).rotation.x = Math.PI / 2;
  }
  box(g, cherry, 0.29, 0.87, 0.29, 0.282, 0.238, 0.177);
  for (let i = -2; i <= 2; i++) {
    box(g, brass, 0.29 + i * 0.062, 1.01, 0.29, 0.047, i % 2 ? 0.31 : 0.237, 0.088).rotation.z = -i * 0.153;
  }
  for (const s of sides) {
    round(g, s < 0 ? cherry : brass, 0.58, 0.912, s * 0.112, 0.093, 0.323, 0.79, 6);
    round(g, cream, 0.58, 1.119, s * 0.112, 0.06, 0.107, 0.33, 6);
  }
  // Oversized cheeseburger above the striped awning.
  round(g, ink, 0, 1.726, 0, 0.298, 0.116, 1, 8);
  round(g, 0xe09139, 0, 1.856, 0, 0.476, 0.169, 1.06);
  round(g, 0x713335, 0, 1.995, 0, 0.531, 0.126);
  box(g, 0xffd334, 0, 2.076, 0, 0.911, 0.073, 0.911).rotation.y = 0.45;
  round(g, 0x7dc22c, 0, 2.15, 0, 0.565, 0.099, 0.896, 9);
  leaves(g, 0xffab45, 0, 2.211, 0, 1.123, 0.657, 1.123, 1);
  for (let i = -2; i <= 2; i++) {
    leaves(g, cream, i * 0.157, 2.494 - i * i * 0.016, i % 2 ? -0.184 : 0.205, 0.139, 0.118, 0.083);
  }
  for (let i = -3; i <= 3; i++) {
    box(g, cream, i * 0.225, 0.37, 0.547, 0.132, 0.132, 0.048).rotation.z = Math.PI / 4;
  }
}

function flowerMarket(g, parts) {
  const { box, round, leaves, group } = parts;
  booth(g, 0x29855e, 0x9d58cd, parts);
  // Large planters out front, smaller bouquets for sale on the counter.
  for (let i = 0; i < 6; i++) {
    const front = i < 3, x = (i % 3 - 1) * (front ? 0.604 : 0.532);
    const pot = group(g, x, front ? 0 : 0.756, front ? 0.79 : 0.236);
    if (front) pot.scale.setScalar(1.235);
    const color = [cream, cherry, pink, pink, 0xaf71ef, brass][i];
    round(pot, front ? teal : 0xea794a, 0, 0.121, 0, 0.136, 0.242, 1.31, 7);
    leaves(pot, 0x77b941, 0, 0.286, 0, 0.54, 0.291, 0.458);
    for (let j = -1; j <= 1; j++) {
      leaves(pot, color, j * 0.136, j ? 0.375 : 0.455, j ? 0.067 : -0.058, 0.207, 0.219, 0.194);
    }
  }
  const daisy = group(g, 0, 2.162, 0);
  daisy.rotation.x = -0.262;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    leaves(daisy, i % 2 ? pink : 0xff7aa8, 0.327 * Math.sin(a), 0.327 * Math.cos(a), 0, 0.325, 0.566, 0.235).rotation.z = -a;
  }
  const disc = round(daisy, 0xffcd38, 0, 0, 0, 0.232, 0.303);
  disc.rotation.x = Math.PI / 2;
  light(disc);
}

function marquee(g, parts) {
  const { box, leaves, round, group } = parts;
  pedestal(g, parts);
  round(g, ink, 0, 1.17, 0, 0.117, 1.424, 1, 8);
  round(g, brass, 0, 1.051, 0, 0.163, 0.11, 1, 8);
  const sign = group(g, 0, 1.775, 0);
  sign.rotation.z = 0.14;
  box(sign, ink, -0.305, 0, 0, 1.797, 0.843, 0.312, 0.124);
  box(sign, pink, -0.305, 0, 0, 1.69, 0.728, 0.337, 0.087);
  // A three-sided cylinder on its side gives the arrow a solid, double-sided point.
  const tip = round(sign, pink, 0.649, 0, 0, 0.71, 0.375, 1, 3);
  tip.scale.z = 0.607;
  tip.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  for (const side of sides) {
    for (let i = 0; i < 6; i++) {
      const bulb = round(sign, warm, -0.973 + i * 0.239, side * 0.244, 0, 0.061, 0.392, 1, 8);
      bulb.rotation.x = Math.PI / 2;
      light(bulb);
    }
    const bar = box(sign, 0x52f6ee, 0.653, side * 0.135, 0, 0.556, 0.084, 0.403);
    bar.rotation.z = -side * 0.585;
    light(bar);
  }
  light(box(sign, 0x52f6ee, -0.018, 0, 0, 1.761, 0.097, 0.405));
  const star = group(sign, -0.685, 0.681, 0);
  star.rotation.z = -0.314;
  for (let i = 0; i < 4; i++) {
    box(star, teal, 0, 0, 0, 0.152, i % 2 ? 0.722 : 0.985, 0.127 + i * 0.005).rotation.z = i * Math.PI / 4;
  }
  light(leaves(star, warm, 0, 0, 0, 0.475, 0.475, 0.428, 1));
}

const displays = [lampions, lantern, snackBar, flowerMarket, marquee];

export function nightMarket(g, variant, parts) {
  const build = displays[variant];
  if (!build) throw new RangeError('Unknown night market item: ' + variant);
  build(g, parts);
}

export function lightPost(g, variant, parts) {
  const { round, leaves } = parts;
  pedestal(g, parts);
  round(g, ink, 0, 1.53, 0, 0.098, 2.135, 0.721, 8);
  round(g, brass, 0, 2.437, 0, 0.134, 0.095, 1, 8);
  round(g, teal, 0, 2.542, 0, 0.102, 0.124, 1.418, 8);
  light(leaves(g, warm, 0, 2.735, 0, 0.348, 0.348, 0.348));
}

const bulbs = [0xff5673, warm, 0x4ff1d6, 0xff9442, 0xb694ff];

export function garland(g, length, { box, leaves }, rise = 0) {
  const segments = Math.max(3, Math.min(20, Math.round(length / 0.455)));
  const step = length / segments, sag = Math.min(0.514, length * 0.123);
  let y = 2.6;
  for (let i = 1; i <= segments; i++) {
    const t = i / segments, x = i * step;
    const next = 2.6 + rise * t - 4 * sag * t * (1 - t);
    const wire = box(g, ink, x - step / 2, (y + next) / 2, 0, Math.hypot(step, next - y), 0.028, 0.028);
    wire.rotation.z = Math.atan2(next - y, step);
    if (i < segments) {
      box(g, ink, x, next - 0.037, 0, 0.076, 0.086, 0.076);
      light(leaves(g, bulbs[(i - 1) % bulbs.length], x, next - 0.148, 0, 0.193, 0.244, 0.193));
    }
    y = next;
  }
}
