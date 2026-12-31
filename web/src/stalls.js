// Jahrmarkt. Fronts face +Z, including signs and the counter displays.
const cream = 0xfff3d9,
  red = 0xf13c39,
  gold = 0xffbd24,
  blue = 0x206ec2,
  mint = 0x21baad,
  pink = 0xf35c9c,
  violet = 0x7d50b6,
  ink = 0x283859;
const sides = [-1, 1];

function cart(g, paint, trim, { box, round }) {
  box(g, paint, 0, 0.576, 0, 1.713, 0.562, 1.084, 0.061);
  box(g, trim, 0, 0.818, 0, 1.861, 0.105, 1.211, 0.038);
  box(g, trim, 0, 0.367, 0, 1.736, 0.094, 1.108);
  for (const s of sides) {
    for (const end of sides) {
      const x = end * 0.611;
      round(g, ink, x, 0.356, s * 0.574, 0.276, 0.123, 1, 10).rotation.x = Math.PI / 2;
      round(g, cream, x, 0.356, s * 0.64, 0.207, 0.041, 1, 10).rotation.x = Math.PI / 2;
      round(g, paint, x, 0.356, s * 0.664, 0.085, 0.032, 1, 8).rotation.x = Math.PI / 2;
    }
    box(g, ink, 0.962, 0.722, s * 0.368, 0.357, 0.067, 0.067);
  }
  box(g, trim, 1.122, 0.722, 0, 0.096, 0.097, 0.852);
  box(g, cream, 0, 0.596, 0.549, 0.268, 0.268, 0.047).rotation.z = Math.PI / 4;
  box(g, trim, 0, 0.596, 0.577, 0.146, 0.146, 0.035).rotation.z = Math.PI / 4;
}

function canopy(g, paint, { box }) {
  for (const s of sides) {
    box(g, paint, s * 0.871, 1.271, -0.398, 0.081, 0.884, 0.081);
    box(g, paint, s * 0.871, 1.207, 0.462, 0.081, 0.751, 0.081);
  }
  for (let i = -4; i <= 4; i++) {
    const color = i % 2 ? cream : paint;
    box(g, color, i * 0.233, 1.624, -0.013, 0.233, 0.092, 1.399).rotation.x = 0.168;
    box(g, color, i * 0.233, 1.456, 0.637, 0.233, 0.149, 0.078);
  }
}

function popcorn(g, kit) {
  const { box, leaves, round } = kit;
  cart(g, red, gold, kit);
  canopy(g, red, kit);
  // A glass case and a pair of takeaway cartons below the giant bucket.
  box(g, 0x338ca1, -0.338, 1.125, -0.057, 0.801, 0.508, 0.684);
  box(g, gold, -0.338, 1.393, -0.057, 0.852, 0.061, 0.752);
  for (let i = 0; i < 4; i++) {
    leaves(g, i % 2 ? cream : 0xffdf6c, -0.633 + i * 0.188, 1.004, 0.299, 0.253, 0.312, 0.141);
  }
  for (const x of [0.304, 0.604]) {
    round(g, red, x, 0.995, 0.186, 0.096, 0.249, 1.303, 8);
    leaves(g, cream, x, 1.115, 0.186, 0.279, 0.206, 0.269);
  }
  round(g, red, 0, 1.982, 0, 0.379, 0.727, 1.396);
  for (let i = 0; i < 6; i++) {
    const stripe = kit.group(g, 0, 1.982, 0);
    stripe.rotation.y = i * Math.PI / 3;
    box(stripe, cream, 0, 0, 0.449, 0.155, 0.718, 0.024).rotation.x = 0.2;
    leaves(stripe, i % 2 ? 0xffde69 : 0xfff5bc, 0, 0.444, 0.327, 0.381, 0.354, 0.425, 1);
  }
  round(g, cream, 0, 2.336, 0, 0.558, 0.085);
  leaves(g, cream, 0, 2.55, 0, 0.657, 0.516, 0.689, 1);
}

function balloons(g, kit) {
  const { box, group, leaves, round } = kit;
  cart(g, blue, mint, kit);
  round(g, gold, 0, 0.954, 0, 0.208, 0.183, 0.731);
  // The local Y axis runs from the brass tie point to each balloon's knot.
  function balloon(paint, x, y, z) {
    const string = group(g, 0, 1.011, 0);
    const length = Math.hypot(x, y, z);
    string.rotation.set(Math.atan2(z, y), 0, -Math.asin(x / length));
    box(string, ink, 0, length / 2, 0, 0.022, length, 0.022);
    round(string, paint, 0, length, 0, 0.063, 0.123, 0.397, 6);
    leaves(string, paint, 0, length + 0.327, 0, 0.571, 0.712, 0.57, 1);
    leaves(string, cream, -0.111, length + 0.504, 0.193, 0.124, 0.164, 0.097);
  }
  balloon(violet, -0.341, 1.215, -0.348);
  balloon(gold, 0.32, 1.188, -0.415);
  balloon(mint, -0.706, 0.81, -0.065);
  balloon(pink, 0.664, 0.84, 0.097);
  balloon(red, -0.302, 0.753, 0.356);
  balloon(blue, 0.24, 0.697, 0.435);
  balloon(0xff8536, 0.042, 1.446, 0.201);
}

function candyFloss(g, kit) {
  const { box, round, group, leaves } = kit;
  cart(g, pink, cream, kit);
  round(g, 0x7c9fbc, -0.364, 1.014, 0.149, 0.248, 0.308, 1.6);
  round(g, cream, -0.364, 1.153, 0.149, 0.417, 0.071);
  round(g, pink, -0.364, 1.2, 0.149, 0.349, 0.047);
  for (let i = 0; i < 3; i++) {
    const floss = group(g, 0.458, 0.863, 0.049);
    floss.rotation.z = (i - 1) * 0.536;
    const paint = [0xff93c5, 0x70daec, 0xb794f4][i];
    box(floss, cream, 0, 0.264, 0, 0.047, 0.526, 0.047);
    leaves(floss, paint, 0, 0.571, 0, 0.317, 0.491, 0.32, 1);
    leaves(floss, paint, 0, 0.753, 0, 0.389, 0.374, 0.391, 1);
  }
  // Flat candy ribbon on the face of the tilted lollipop.
  const pop = group(g, -0.184, 2.303, -0.213);
  pop.rotation.x = -0.194;
  box(pop, cream, 0, -0.824, 0, 0.105, 1.419, 0.104);
  round(pop, pink, 0, 0, 0, 0.639, 0.203, 1, 24).rotation.x = Math.PI / 2;
  round(pop, cream, 0, 0, 0, 0.585, 0.229, 1, 24).rotation.x = Math.PI / 2;
  let x = 0, y = 0;
  for (let i = 1; i <= 40; i++) {
    const a = i * Math.PI / 10;
    const u = 0.013 * i * Math.cos(a),
      v = 0.013 * i * Math.sin(a),
      length = Math.hypot(u - x, v - y) + 0.03;
    const segment = box(pop, red, (x + u) / 2, (y + v) / 2, 0.12, length, 0.114, 0.031);
    segment.rotation.z = Math.atan2(v - y, u - x);
    x = u;
    y = v;
  }
}

function ringToss(g, kit) {
  const { box, leaves, round, group } = kit;
  box(g, violet, 0, 0.443, 0, 2.062, 0.731, 1.303);
  box(g, gold, 0, 0.817, 0, 2.205, 0.12, 1.449, 0.036);
  for (let i = -3; i <= 3; i++) {
    box(g, i % 2 ? gold : cream, i * 0.271, 0.446, 0.675, 0.148, 0.148, 0.067).rotation.z = Math.PI / 4;
  }
  canopy(g, violet, kit);
  for (let i = -1; i <= 1; i++) {
    round(g, cream, i * 0.553, 1.068, 0.13, 0.058, 0.407, 0.764, 8);
    const ring = group(g, i * 0.553, 0.924, 0.134);
    for (let j = 0; j < 8; j++) {
      const a = j * Math.PI / 4;
      const x = 0.178 * Math.sin(a), z = 0.178 * Math.cos(a);
      box(ring, [red, mint, blue][i + 1], x, 0, z, 0.18, 0.081, 0.076).rotation.y = a;
    }
  }
  const bear = group(g, 0, 1.886, 0);
  const fur = 0xbd6d34;
  leaves(bear, fur, 0, 0.125, 0, 0.721, 0.859, 0.658, 1);
  leaves(bear, 0xffce81, 0, 0.116, 0.227, 0.474, 0.547, 0.279, 1);
  leaves(bear, fur, 0, 0.741, 0, 0.947, 0.867, 0.799, 1);
  leaves(bear, cream, 0, 0.657, 0.342, 0.479, 0.343, 0.242, 1);
  leaves(bear, ink, 0, 0.722, 0.459, 0.18, 0.119, 0.087);
  for (const s of sides) {
    leaves(bear, fur, s * 0.353, 1.002, 0, 0.392, 0.389, 0.256, 1);
    leaves(bear, 0xffba78, s * 0.353, 1.002, 0.089, 0.252, 0.25, 0.129);
    leaves(bear, ink, s * 0.171, 0.843, 0.348, 0.103, 0.119, 0.093);
    leaves(bear, fur, s * 0.416, 0.226, 0, 0.293, 0.516, 0.304, 1).rotation.z = s * 0.751;
    leaves(bear, fur, s * 0.245, -0.097, 0.226, 0.339, 0.377, 0.484, 1);
    leaves(bear, red, s * 0.107, 0.426, 0.31, 0.229, 0.162, 0.153);
  }
}

const stalls = [popcorn, balloons, candyFloss, ringToss];

export function stall(g, variant, kit) {
  const build = stalls[variant];
  if (!build) throw new RangeError('Unknown fair stall: ' + variant);
  kit.box(g, 0xffdc98, 0, 0.04, 0, 2.54, 0.08, 2.24, 0.04);
  build(g, kit);
}
