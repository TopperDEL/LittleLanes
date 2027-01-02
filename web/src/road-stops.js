import { workshopLayout } from './workshop.js';
import { appearance, addHair, addGlasses } from './appearance.js';
// Roadside scenery for the simulation and optional depots.
const white = 0xfff9eb,
  ink = 0x253650,
  grey = 0xc3cfda,
  blue = 0x2479cc,
  sky = 0x76daff,
  orange = 0xff7926,
  gold = 0xffc42c,
  red = 0xed3931,
  pink = 0xfe70a7,
  mint = 0x36bfad;
const sides = [-1, 1];

function autumn(g, { leaves, box, group }) {
  const colors = [orange, gold, 0xbc4b1b, red];
  leaves(g, 0xec7414, 0, 0.194, 0, 0.809, 0.31, 0.727, 1);
  for (let i = 0; i < 17; i++) {
    const piece = group(g, 0, 0, 0);
    piece.rotation.y = i * 2.4;
    const r = 0.422 - 0.02 * i;
    const leaf = group(piece, 0, 0.179 + i * 0.017, r);
    leaf.rotation.x = 0.5;
    const color = colors[i % 4];
    leaves(leaf, color, 0, 0, 0, 0.234, 0.085, 0.368);
    for (const s of sides)
      leaves(leaf, color, s * 0.082, 0, 0.01, 0.131, 0.071, 0.239).rotation.y = s * 0.87;
    box(leaf, 0xb95727, 0, 0.026, -0.084, 0.018, 0.019, 0.242);
  }
}

function snow(g, { leaves, box, round }) {
  const snowball = (x, y, z, size) => leaves(g, 0xf6fdff, x, y, z, size, size, size, 1);
  for (const s of sides) {
    snowball(s * 0.337, 0.233, -0.048, 0.443);
    snowball(s * 0.193, 0.201, 0.301, 0.353);
    box(g, 0x995435, s * 0.331, 0.548, 0, 0.383, 0.042, 0.046).rotation.z = s * 0.504;
  }
  snowball(0, 0.414, 0, 0.695);
  snowball(0, 0.871, 0, 0.501);
  round(g, red, 0, 0.686, 0, 0.258, 0.111);
  box(g, red, 0.146, 0.563, 0.259, 0.11, 0.337, 0.063).rotation.x = -0.24;
  for (const s of sides) leaves(g, ink, s * 0.097, 0.898, 0.225, 0.061, 0.071, 0.051);
  round(g, orange, 0, 0.835, 0.313, 0.057, 0.196, 0.095, 8).rotation.x = Math.PI / 2;
  round(g, blue, 0, 1.074, 0, 0.24, 0.093);
  round(g, blue, 0, 1.177, 0, 0.214, 0.143, 0.62);
  snowball(0, 1.269, 0, 0.162);
}

function customers(g, parts, variant) {
  const { group, box, leaves, round } = parts;
  for (const side of sides) {
    const person = group(g, side * 0.209, 0.08, -side * 0.069);
    person.rotation.y = -side * 0.145;
    const look = appearance(2 * variant + (side > 0 ? 1 : 0));
    const { skin, shirt: coat, accent } = look;
    if (side > 0) person.scale.setScalar(0.82);
    for (const s of sides) {
      box(person, ink, s * 0.072, 0.13, 0, 0.101, 0.189, 0.12);
      box(person, white, s * 0.072, 0.043, 0.027, 0.119, 0.086, 0.186, 0.034);
      const arm = group(person, s * 0.118, 0.379, 0);
      arm.rotation.z = s * (s === side ? 2.365 : 0.22);
      round(arm, coat, 0, -0.103, 0, 0.055, 0.22, 1, 8);
      leaves(arm, skin, 0, -0.221, 0, 0.13, 0.139, 0.137);
    }
    round(person, coat, 0, 0.315, 0, 0.149, 0.304, 0.759, 9);
    leaves(person, skin, 0, 0.612, 0, 0.383, 0.416, 0.377, 1);
    for (const s of sides) {
      leaves(person, ink, s * 0.069, 0.621, 0.171, 0.042, 0.054, 0.029);
      box(person, ink, s * 0.024, 0.547, 0.176, 0.055, 0.018, 0.017).rotation.z = s * 0.42;
    }
    round(person, accent, 0, 0.294, 0, 0.148, 0.049, 0.96, 9);
    const cap = side < 0 && variant === 9;
    addHair(person, parts, look, 0, 0.612, 0, 0.383, 0.416, 0.377, cap);
    addGlasses(person, parts, look, 0, 0.621, 0.194, 0.383);
    if (cap) {
      round(person, accent, 0, 0.779, 0, 0.186, 0.106, 0.697, 10);
      box(person, accent, 0, 0.737, 0.143, 0.266, 0.031, 0.223);
    }
  }
  // A scoop floats above the two customers. Tilt it towards the street
  // so its flavour stays visible from overhead and in the toy drawer.
  const flavor = [0xffce4d, 0xff5182, 0x39dca3][variant - 9];
  for (const [x, y, d] of [[0.203, 0.948, 0.099], [0.158, 1.064, 0.134]])
    leaves(g, white, x, y, 0.011, d, d, d, 1);
  const bubble = group(g, 0, 1.393, 0);
  bubble.rotation.x = -0.61;
  for (const x of [-0.208, 0.208, 0])
    leaves(bubble, white, x, 0, 0, 0.509, x ? 0.507 : 0.663, 0.196, 1);
  round(bubble, 0xcf7a37, 0, -0.113, 0.119, 0.02, 0.329, 7.7, 9);
  leaves(bubble, flavor, 0, 0.096, 0.161, 0.431, 0.406, 0.397, 1);
}

export function specialStop(g, variant, kit) {
  const build = variant >= 9 && variant <= 11 ? customers : [autumn, snow][variant - 6];
  if (!build) throw new RangeError('Unknown destination: ' + variant);
  kit.round(g, 0xd7d5c6, 0, 0.04, 0, 0.622, 0.08, 1, 16);
  const load = kit.group(g, 0, 0, 0);
  load.name = 'load';
  build(load, kit, variant);
}

// The two-post lift leaves the centre open for a mechanic. Its two tracks
// slide up the guide columns with the wheels of the visiting car.
export function liftPlatform(g, { box }) {
  for (const s of sides) {
    const x = s * 0.245;
    box(g, orange, x, -0.032, 0, 0.192, 0.07, 1.13);
    box(g, ink, x, -0.002, 0, 0.14, 0.012, 1.116);
    for (const end of sides)
      box(g, gold, x, -0.007, end * 0.519, 0.179, 0.027, 0.063);
    box(g, orange, s * 0.376, -0.022, 0, 0.12, 0.062, 0.19);
    box(g, gold, s * 0.435, 0.041, 0, 0.078, 0.168, 0.183);
    for (const z of [-0.08, 0.08])
      box(g, ink, s * 0.435, 0.061, z, 0.066, 0.028, 0.036);
  }
}

// The socket end and open jaws of a spanner, also used on the roof sign.
function spanner(g, { box, round }, color) {
  box(g, color, 0, -0.009, 0, 0.088, 0.455, 0.052);
  round(g, color, 0, -0.21, 0, 0.097, 0.055, 1, 8).rotation.x = Math.PI / 2;
  round(g, ink, 0, -0.21, 0, 0.05, 0.059, 1, 6).rotation.x = Math.PI / 2;
  box(g, color, 0, 0.164, 0, 0.222, 0.106, 0.057);
  for (const s of sides) {
    box(g, color, s * 0.092, 0.185, 0, 0.092, 0.113, 0.056).rotation.z = -s * 0.71;
    box(g, color, s * 0.123, 0.259, 0, 0.079, 0.121, 0.055);
  }
}

function garage(g, kit) {
  const { box, round, group } = kit;
  const { liftX, liftZ, towX, towZ, ground } = workshopLayout;
  // Shallow service building with a roller shutter, open side door, tool
  // board and a row of red drawers behind the lift.
  box(g, white, 0, 0.681, -0.851, 2.396, 1.208, 0.478);
  box(g, blue, 0, 0.222, -0.851, 2.415, 0.284, 0.487);
  box(g, ink, -0.732, 0.611, -0.602, 0.874, 1.062, 0.043);
  for (let i = 0; i < 6; i++)
    box(g, orange, -0.732, 0.171 + 0.165 * i, -0.573, 0.805, 0.15, 0.042);
  for (const x of [-0.93, -0.534]) {
    box(g, ink, x, 0.826, -0.551, 0.34, 0.121, 0.032);
    box(g, sky, x, 0.826, -0.53, 0.28, 0.077, 0.018);
  }
  box(g, ink, -0.108, 0.526, -0.594, 0.361, 0.9, 0.047);
  box(g, blue, -0.108, 1.022, -0.581, 0.399, 0.115, 0.09);
  box(g, ink, 0.65, 0.802, -0.59, 0.929, 0.534, 0.047);
  for (let i = 0; i < 3; i++) {
    const tool = group(g, 0.366 + i * 0.259, 0.806, -0.535);
    tool.scale.setScalar(0.625 - i * 0.102);
    spanner(tool, kit, i === 0 ? gold : grey);
    box(g, red, 0.65, 0.155 + 0.117 * i, -0.545, 0.91, 0.113, 0.166);
    box(g, white, 0.65, 0.163 + 0.117 * i, -0.453, 0.39, 0.026, 0.02);
  }
  box(g, ink, 0.65, 0.476, -0.543, 0.982, 0.069, 0.19);
  box(g, blue, 0, 1.247, -0.81, 2.451, 0.156, 0.603);
  box(g, orange, 0, 1.351, -0.796, 2.516, 0.109, 0.644, 0.039);
  for (const x of [-0.63, 0, 0.63]) {
    box(g, ink, x, 0.84, -1.092, 0.58, 0.552, 0.026);
    box(g, sky, x, 0.84, -1.106, 0.5, 0.472, 0.02);
  }
  for (const s of sides) {
    box(g, ink, s * 1.198, 0.84, -0.851, 0.028, 0.552, 0.353);
    box(g, sky, s * 1.214, 0.84, -0.851, 0.014, 0.474, 0.278);
  }
  box(g, grey, 0.74, 1.457, -0.829, 0.598, 0.117, 0.383);
  for (let i = 0; i < 4; i++)
    box(g, ink, 0.552 + i * 0.125, 1.515, -0.829, 0.066, 0.024, 0.278);
  const badge = group(g, -0.378, 1.746, -0.808);
  badge.rotation.x = -0.39;
  for (const [c, r, d] of [[white, 0.456, 0.112], [ink, 0.412, 0.121]])
    round(badge, c, 0, 0, 0, r, d, 1, 20).rotation.x = Math.PI / 2;
  for (const s of sides) {
    const logo = group(badge, 0, 0, s * 0.093);
    logo.rotation.z = -0.711;
    spanner(logo, kit, gold);
  }
  // Tow bay and stack of spare tyres next to the shutter.
  for (const s of sides) box(g, white, towX + s * 0.377, ground + 0.003, towZ, 0.044, 0.006, 1.276);
  box(g, gold, towX, ground + 0.004, towZ + 0.638, 0.788, 0.008, 0.068);
  for (let i = 0; i < 3; i++) {
    round(g, ink, -1.108, 0.142 + i * 0.117, -0.275, 0.148, 0.11, 1, 12);
    round(g, grey, -1.108, 0.198 + i * 0.117, -0.275, 0.082, 0.011, 1, 12);
  }
  // Two guide posts and the recessed channels of the lift.
  for (const s of sides) {
    const x = liftX + s * 0.473;
    box(g, ink, liftX + s * 0.245, ground + 0.001, liftZ, 0.2, 0.002, 1.154);
    box(g, ink, x, 0.114, liftZ, 0.19, 0.068, 0.268);
    box(g, blue, x, 0.613, liftZ, 0.117, 1.014, 0.156);
    box(g, grey, x - s * 0.051, 0.61, liftZ, 0.036, 0.912, 0.136);
    box(g, gold, x, 1.134, liftZ, 0.148, 0.092, 0.202, 0.023);
    box(g, ink, x, 0.692, liftZ + 0.078, 0.11, 0.193, 0.044);
    for (const t of sides)
      round(g, t > 0 ? mint : red, x, 0.697 + t * 0.044, liftZ + 0.106, 0.028, 0.019, 1, 8)
        .rotation.x = Math.PI / 2;
  }
}

function gelateria(g, { box, round, leaves }) {
  box(g, mint, 0, 0.701, -0.457, 2.223, 1.242, 0.924);
  box(g, ink, 0, 0.867, 0.017, 1.967, 0.762, 0.066);
  box(g, sky, 0, 0.846, 0.055, 1.864, 0.655, 0.027);
  box(g, white, 0, 0.358, 0.467, 1.968, 0.556, 0.572);
  box(g, pink, 0, 0.537, 0.473, 2.005, 0.085, 0.61);
  box(g, ink, 0, 0.652, 0.472, 1.876, 0.055, 0.502);
  for (let i = 0; i < 5; i++) {
    const flavor = [pink, gold, mint, 0x995435, white][i];
    leaves(g, flavor, -0.716 + i * 0.358, 0.684, 0.466, 0.326, 0.186, 0.427, 1);
  }
  box(g, white, 0, 1.323, -0.39, 2.358, 0.131, 1.205, 0.056);
  for (let i = -4; i <= 4; i++) {
    const color = i % 2 ? white : pink;
    box(g, color, i * 0.259, 1.262, 0.452, 0.259, 0.096, 0.864).rotation.x = 0.195;
    box(g, color, i * 0.259, 1.105, 0.859, 0.259, 0.197, 0.073);
  }
  // A sundae big enough to spot from the far side of the table.
  round(g, blue, 0, 1.425, -0.206, 0.32, 0.088);
  round(g, blue, 0, 1.559, -0.206, 0.116, 0.269);
  round(g, sky, 0, 1.793, -0.206, 0.206, 0.351, 2.681, 16);
  for (const s of sides) {
    leaves(g, s < 0 ? pink : gold, s * 0.231, 2.019, -0.206, 0.57, 0.568, 0.551, 1);
  }
  leaves(g, white, 0, 2.233, -0.17, 0.481, 0.491, 0.49, 1);
  leaves(g, red, 0, 2.505, -0.174, 0.223, 0.215, 0.223, 1);
  box(g, 0xd88c3e, 0.388, 2.229, -0.338, 0.103, 0.791, 0.099).rotation.z = -0.501;
}

export function specialDepot(g, variant, kit) {
  kit.box(g, 0xd7d5c6, 0, 0.04, 0, 2.54, 0.08, 2.24, 0.04);
  if (variant === 9) gelateria(g, kit);
  else if (variant >= 6 && variant <= 8) garage(g, kit);
  else throw new RangeError('Unknown station: ' + variant);
}
