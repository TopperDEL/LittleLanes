import { appearance, addHair, addGlasses } from './appearance.js';
// One station and one destination per service, in matching save-file order.
const cream = 0xfff3d9,
  white = 0xfcfbef,
  slate = 0x334363,
  glass = 0x285374,
  sky = 0x71c8de,
  blue = 0x155fc0,
  mint = 0x00b89c,
  green = 0x198555,
  gold = 0xffc521,
  red = 0xe43934,
  orange = 0xf57b20,
  wood = 0x995435;
const sides = [-1, 1];

function plus(g, y, z, size, { box }) {
  box(g, mint, 0, y, z, size, size / 3, 0.054);
  box(g, mint, 0, y, z, size / 3, size, 0.058);
}

function envelope(g, x, y, z, width, { box, group }) {
  const letter = group(g, x, y, z);
  letter.scale.setScalar(width);
  box(letter, white, 0, 0, 0, 1, 0.632, 0.117, 0.048);
  for (const s of sides) {
    box(letter, red, s * 0.221, 0.107, 0.066, 0.551, 0.065, 0.031).rotation.z = s * 0.573;
  }
  return letter;
}

function busSign(g, x, z, { round, box }) {
  round(g, slate, x, 0.641, z, 0.039, 1.21, 1, 8);
  round(g, green, x, 1.315, z, 0.285, 0.092, 1, 16).rotation.x = Math.PI / 2;
  round(g, gold, x, 1.315, z, 0.244, 0.116, 1, 16).rotation.x = Math.PI / 2;
  for (const s of sides) box(g, green, x + s * 0.091, 1.315, z, 0.067, 0.293, 0.14);
  box(g, green, x, 1.315, z, 0.197, 0.067, 0.141);
}

function bench(g, x, z, width, { box }) {
  for (const s of sides) box(g, slate, x + s * width * 0.345, 0.181, z, 0.059, 0.252, 0.2);
  box(g, wood, x, 0.305, z, width, 0.073, 0.268);
  box(g, wood, x, 0.414, z - 0.107, width, 0.182, 0.061).rotation.x = -0.132;
}

function fireStation(g, { box, round }) {
  box(g, 0xf6b06a, -0.33, 0.701, -0.239, 1.594, 1.242, 1.381);
  box(g, slate, -0.33, 1.348, -0.239, 1.742, 0.131, 1.534, 0.034);
  for (const s of sides) {
    const x = -0.33 + s * 0.383;
    box(g, white, x, 0.586, 0.464, 0.737, 1.009, 0.083);
    box(g, red, x, 0.553, 0.519, 0.643, 0.943, 0.062);
    box(g, glass, x, 0.77, 0.557, 0.519, 0.215, 0.043).userData.window = true;
    box(g, white, x, 0.77, 0.58, 0.044, 0.213, 0.019);
    for (let i = 0; i < 2; i++) box(g, 0xb1222d, x, 0.245 + i * 0.186, 0.557, 0.634, 0.031, 0.023);
    box(g, white, x, 0.092, 0.812, 0.081, 0.021, 0.514);
    round(g, blue, x, 1.475, 0.364, 0.098, 0.132, 0.85, 8);
  }
  // Tall hose-drying tower with ventilated sides and a roof beacon.
  box(g, red, 0.787, 1.244, -0.24, 0.666, 2.329, 1.382);
  box(g, slate, 0.787, 2.424, -0.24, 0.797, 0.127, 1.503);
  box(g, white, 0.787, 2.257, -0.24, 0.694, 0.087, 1.41);
  for (let i = 0; i < 3; i++) {
    box(g, glass, 0.787, 1.691 + i * 0.158, 0.454, 0.484, 0.091, 0.049).userData.window = true;
    box(g, glass, 1.124, 1.691 + i * 0.158, -0.24, 0.051, 0.091, 1.082).userData.window = true;
  }
  box(g, cream, 0.787, 0.546, 0.464, 0.47, 0.932, 0.057);
  box(g, slate, 0.787, 0.51, 0.504, 0.367, 0.86, 0.053);
  box(g, sky, 0.787, 0.636, 0.536, 0.281, 0.389, 0.024);
  round(g, white, 0.787, 2.539, -0.24, 0.171, 0.105);
  round(g, blue, 0.787, 2.663, -0.24, 0.14, 0.168, 0.68);
}

function civicHall(g, paint, { box }) {
  box(g, white, 0, 0.824, -0.23, 2.183, 1.49, 1.373);
  box(g, paint, 0, 1.555, -0.23, 2.348, 0.144, 1.514, 0.045);
  box(g, paint, 0, 0.219, -0.23, 2.207, 0.232, 1.405);
  for (const s of sides) {
    box(g, glass, s * 0.178, 0.477, 0.503, 0.332, 0.787, 0.109).userData.window = true;
    box(g, sky, s * 0.178, 0.576, 0.561, 0.255, 0.506, 0.038);
    for (const y of [0.601, 1.212]) {
      box(g, glass, s * 0.743, y, 0.463, 0.532, 0.368, 0.055).userData.window = true;
      box(g, sky, s * 0.743, y + 0.034, 0.5, 0.472, 0.247, 0.033);
      box(g, glass, s * 1.096, y, -0.235, 0.058, 0.367, 1.089).userData.window = true;
      box(g, sky, s * 1.127, y + 0.034, -0.235, 0.031, 0.247, 1.013);
      box(g, white, s * 1.143, y, -0.235, 0.024, 0.37, 0.057);
    }
    box(g, white, s * 0.422, 0.507, 0.838, 0.07, 0.852, 0.07);
  }
  box(g, paint, 0, 0.92, 0.69, 1.092, 0.104, 0.562);
  box(g, cream, 0, 0.105, 0.789, 0.977, 0.062, 0.56);
}

function police(g, kit) {
  const { box, round } = kit;
  civicHall(g, blue, kit);
  box(g, blue, 0, 0.92, -0.21, 2.263, 0.132, 1.434);
  box(g, 0xd7e936, 0, 0.984, -0.21, 2.267, 0.043, 1.448);
  for (const s of sides) {
    round(g, slate, s * 0.881, 1.658, 0.191, 0.147, 0.067);
    round(g, blue, s * 0.881, 1.759, 0.191, 0.117, 0.157, 0.794);
  }
  // A blue shield with a gold eight-point badge.
  box(g, slate, 0, 1.542, 0.375, 0.245, 0.545, 0.417);
  box(g, blue, 0, 1.851, 0.556, 0.796, 0.578, 0.185, 0.067);
  for (const s of sides) box(g, blue, s * 0.158, 1.575, 0.561, 0.465, 0.241, 0.157).rotation.z = s * 0.519;
  box(g, gold, 0, 1.833, 0.668, 0.357, 0.357, 0.061);
  box(g, gold, 0, 1.833, 0.673, 0.357, 0.357, 0.061).rotation.z = Math.PI / 4;
  round(g, blue, 0, 1.833, 0.705, 0.097, 0.045).rotation.x = Math.PI / 2;
}

function clinic(g, kit) {
  const { box, round } = kit;
  civicHall(g, mint, kit);
  box(g, white, 0, 1.47, 0.491, 0.855, 1.063, 0.19, 0.058);
  plus(g, 1.552, 0.6, 0.636, kit);
  round(g, slate, 0, 1.658, -0.273, 0.616, 0.076, 1, 20);
  for (const s of sides) box(g, gold, s * 0.195, 1.705, -0.273, 0.132, 0.021, 0.705);
  box(g, gold, 0, 1.706, -0.273, 0.389, 0.022, 0.127);
}

function recycling(g, { box, round, leaves }) {
  box(g, slate, 0, 0.235, -0.975, 2.411, 0.309, 0.107);
  for (const s of sides) {
    box(g, slate, s * 1.137, 0.637, -0.446, 0.087, 1.136, 0.087);
    box(g, orange, s * 1.137, 0.31, -0.446, 0.111, 0.468, 0.11);
    box(g, white, s * 1.137, 0.395, -0.446, 0.122, 0.092, 0.126);
  }
  box(g, green, 0, 1.206, -0.437, 2.47, 0.122, 1.213, 0.045);
  box(g, white, 0, 1.126, 0.137, 2.393, 0.088, 0.076);
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.736,
      c = [blue, green, gold][i];
    box(g, c, x, 0.388, 0.029, 0.652, 0.61, 1.281);
    box(g, slate, x, 0.687, 0.03, 0.576, 0.05, 1.19);
    for (const s of sides) {
      box(g, c, x + s * 0.308, 0.703, 0.029, 0.066, 0.073, 1.318);
      box(g, white, x + s * 0.212, 0.376, 0.677, 0.075, 0.314, 0.034).rotation.z = -0.312;
      leaves(g, i === 1 ? 0x8ed348 : 0xe8c59d, x + s * 0.096, 0.705, 0.341 + s * 0.148, 0.343, 0.283, 0.413);
    }
    box(g, c, x, 0.696, 0.674, 0.677, 0.091, 0.056);
    round(g, c, x, 0.101, 0.908, 0.122, 0.046, 1, 8);
  }
}

function postOffice(g, kit) {
  const { box } = kit;
  civicHall(g, gold, kit);
  box(g, 0xe17130, 0, 1.644, -0.13, 1.346, 0.095, 0.676);
  envelope(g, 0, 2.016, -0.13, 1.281, kit).rotation.x = -0.272;
  for (const s of sides) {
    box(g, gold, s * 0.851, 0.42, 0.825, 0.364, 0.667, 0.363, 0.039);
    box(g, slate, s * 0.851, 0.615, 1.012, 0.273, 0.068, 0.032);
    box(g, red, s * 0.851, 0.415, 1.012, 0.2, 0.085, 0.035);
  }
}

function busStation(g, kit) {
  const { box } = kit;
  box(g, white, 0, 0.128, -0.332, 2.399, 0.107, 1.387);
  box(g, sky, -0.355, 0.693, -0.759, 1.573, 1.032, 0.08);
  for (const x of [-1.108, -0.293, 0.502, 1.112]) box(g, slate, x, 0.721, -0.689, 0.068, 1.107, 0.071);
  box(g, gold, 0.804, 0.737, -0.275, 0.609, 1.127, 0.98);
  box(g, glass, 0.804, 0.847, 0.226, 0.452, 0.504, 0.052).userData.window = true;
  box(g, white, 0.804, 0.58, 0.24, 0.481, 0.054, 0.142);
  box(g, green, 0, 1.29, -0.327, 2.498, 0.137, 1.433, 0.044);
  box(g, gold, 0, 1.218, 0.331, 2.399, 0.082, 0.106);
  bench(kit.group(g, 0, 0.102, 0), -0.337, -0.375, 1.278, kit);
  busSign(g, -0.951, 0.238, kit);
  box(g, slate, 0, 0.088, 0.727, 2.431, 0.029, 0.705);
  for (const s of sides) {
    box(g, gold, s * 0.816, 0.11, 0.73, 0.077, 0.02, 0.592).rotation.y = -0.606;
    box(g, gold, s * 1.058, 0.11, 0.723, 0.077, 0.021, 0.356).rotation.y = -0.606;
  }
}

function campfire(g, { round, leaves }, load) {
  for (const s of sides) {
    round(g, wood, 0, s < 0 ? 0.112 : 0.227, 0, 0.098, 1.021, 1, 8).rotation.set(Math.PI / 2, 0, s * 0.821);
    leaves(load, red, s * 0.187, 0.516, -0.043, 0.487, 0.853, 0.511).rotation.z = -s * 0.297;
  }
  leaves(load, orange, 0, 0.766, 0, 0.659, 1.239, 0.502).rotation.z = -0.114;
  leaves(load, gold, 0, 0.573, 0.189, 0.436, 0.89, 0.349).rotation.z = 0.178;
}

function barricade(g, { box, round }) {
  for (const s of sides) {
    box(g, slate, s * 0.407, 0.114, -0.145, 0.152, 0.112, 0.421);
    box(g, slate, s * 0.407, 0.394, -0.145, 0.078, 0.677, 0.075);
    round(g, gold, s * 0.407, 0.807, -0.145, 0.094, 0.161, 0.81, 8);
  }
  box(g, white, 0, 0.515, -0.108, 1.037, 0.326, 0.105);
  for (let i = -1; i <= 1; i++) box(g, red, i * 0.318, 0.515, -0.048, 0.132, 0.306, 0.046).rotation.z = -0.351;
  box(g, orange, 0.173, 0.113, 0.292, 0.389, 0.072, 0.37);
  round(g, orange, 0.173, 0.359, 0.292, 0.163, 0.439, 0.205, 8);
  round(g, white, 0.173, 0.354, 0.292, 0.121, 0.108, 0.708, 8);
}

function firstAid(g, kit) {
  const { box } = kit;
  box(g, slate, 0, 0.963, 0, 0.368, 0.103, 0.113);
  for (const s of sides) box(g, slate, s * 0.145, 0.85, 0, 0.083, 0.176, 0.108);
  box(g, mint, 0, 0.465, -0.061, 0.785, 0.813, 0.548, 0.14);
  box(g, white, 0, 0.427, 0.252, 0.651, 0.529, 0.225, 0.074);
  plus(g, 0.433, 0.367, 0.387, kit);
  for (const s of sides) box(g, slate, s * 0.369, 0.311, -0.009, 0.148, 0.379, 0.337);
}

function bins(g, { box, leaves, round }, load) {
  for (const s of sides) {
    const x = s * 0.231;
    box(g, slate, x, 0.379, -0.128, 0.361, 0.576, 0.407, 0.038);
    box(g, s < 0 ? green : gold, x, 0.674, -0.128, 0.412, 0.087, 0.469);
    for (const t of sides) round(g, glass, x + t * 0.174, 0.155, -0.228, 0.082, 0.057, 1, 8).rotation.z = Math.PI / 2;
  }
  leaves(load, 0x667289, 0.123, 0.262, 0.259, 0.451, 0.436, 0.402, 1);
  leaves(load, slate, 0.123, 0.49, 0.259, 0.159, 0.157, 0.143);
}

function mailbox(g, kit, load) {
  const { box } = kit;
  box(g, slate, 0, 0.328, -0.112, 0.118, 0.554, 0.14);
  box(g, gold, 0, 0.798, -0.112, 0.769, 0.644, 0.484, 0.075);
  box(g, slate, 0, 0.938, 0.144, 0.641, 0.108, 0.044);
  envelope(load, 0, 0.853, 0.273, 0.52, kit).rotation.x = -0.884;
}

function busStop(g, kit, load, seed = 0) {
  const look = appearance(seed + 192);
  const { round, leaves, box } = kit;
  const person = kit.group(load, 0.198, 0, -0.164);
  round(person, look.shirt, 0, 0.298, 0, 0.138, 0.439, 0.74, 8);
  round(person, look.accent, 0, 0.283, 0, 0.139, 0.056, 0.94, 8);
  leaves(person, look.skin, 0, 0.611, 0, 0.296, 0.319, 0.296, 1);
  addHair(person, kit, look, 0, 0.611, 0, 0.296, 0.319, 0.296);
  addGlasses(person, kit, look, 0, 0.61, 0.15, 0.296);
  for (const s of sides) {
    leaves(person, slate, s * 0.052, 0.61, 0.136, 0.032, 0.045, 0.025);
    box(person, look.shirt, s * 0.124, 0.376, 0, 0.067, 0.184, 0.085).rotation.z = 0.186 * s;
    leaves(person, look.skin, s * 0.141, 0.275, 0, 0.089, 0.092, 0.091);
  }
  busSign(g, -0.253, -0.164, kit);
  bench(g, 0.177, 0.156, 0.668, kit);
}

const stations = [fireStation, police, clinic, recycling, postOffice, busStation];
const destinations = [campfire, barricade, firstAid, bins, mailbox, busStop];

export function depot(g, variant, kit) {
  const build = stations[variant];
  if (!build) throw new RangeError('Unknown station: ' + variant);
  kit.box(g, 0xd7d5c6, 0, 0.04, 0, 2.54, 0.08, 2.24, 0.04);
  build(g, kit);
}

export function stop(g, variant, kit, seed) {
  const build = destinations[variant];
  if (!build) throw new RangeError('Unknown destination: ' + variant);
  kit.round(g, variant === 0 ? 0xb79579 : 0xd7d5c6, 0, 0.04, 0, 0.622, 0.08, 1, 16);
  const load = kit.group(g, 0, 0, 0);
  load.name = 'load';
  build(variant === 1 || variant === 2 ? load : g, kit, load, seed);
}
