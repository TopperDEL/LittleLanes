// Park ornaments and playground, in save-file order. Y up, fronts face +Z.
const cream = 0xfff3d9,
  wood = 0x965336,
  honey = 0xd98842,
  red = 0xec4438,
  gold = 0xffbf22,
  blue = 0x2479c7,
  teal = 0x118581,
  ink = 0x334363,
  water = 0x42c7e9,
  foam = 0xbef8ff;
const sides = [-1, 1];

function duck(g, color, { box, leaves }) {
  leaves(g, color, 0, 0.074, 0, 0.424, 0.321, 0.668, 1);
  leaves(g, color, 0, 0.286, 0.197, 0.334, 0.356, 0.349, 1);
  box(g, 0xff7c1c, 0, 0.262, 0.37, 0.206, 0.065, 0.165);
  for (const s of sides) {
    leaves(g, ink, s * 0.108, 0.332, 0.311, 0.054, 0.067, 0.065);
    leaves(g, color, s * 0.171, 0.093, -0.084, 0.149, 0.22, 0.409);
  }
}

function pond(g, kit) {
  const { group, leaves, round } = kit;
  round(g, 0x99846a, 0, 0.089, 0, 1.188, 0.053, 1, 20);
  round(g, water, 0, 0.113, 0, 1.142, 0.035, 1, 20);
  const mother = group(g, 0.259, 0.137, 0.157);
  mother.rotation.y = 0.889;
  mother.scale.setScalar(1.307);
  duck(mother, cream, kit);
  for (const s of sides) {
    const chick = group(g, -0.518, 0.137, -0.244 + s * 0.169);
    chick.rotation.y = 1.159;
    chick.scale.setScalar(0.671);
    duck(chick, gold, kit);
    round(g, 0x6ab646, s * 0.68, 0.148, -s * 0.574, 0.193, 0.032, 1, 8);
    leaves(g, 0xff8eb2, s * 0.68, 0.211, -s * 0.574, 0.224, 0.151, 0.224);
  }
  for (let i = 0; i < 17; i++) {
    const a = i * Math.PI * 2 / 17;
    const stone = leaves(g, [0xabb3b4, 0xcac0a6, 0x949390][i % 3],
      1.178 * Math.sin(a), 0.132, 1.178 * Math.cos(a), 0.502, i % 2 ? 0.292 : 0.22, 0.309);
    stone.rotation.y = a;
  }
  for (let i = -1; i <= 1; i++) {
    const h = i ? 0.442 : 0.636;
    round(g, 0x478847, i * 0.176, h / 2 + 0.116, -1.019, 0.024, h, 1, 6);
    round(g, wood, i * 0.176, h + 0.177, -1.019, 0.054, 0.191, 1, 8);
  }
}

function fountain(g, { round, leaves, group, box }) {
  round(g, 0x839bb4, 0, 0.2, 0, 1.208, 0.264, 1, 20);
  round(g, cream, 0, 0.329, 0, 1.259, 0.117, 1, 20);
  round(g, water, 0, 0.383, 0, 1.121, 0.049, 1, 20);
  round(g, 0x839bb4, 0, 0.601, 0, 0.359, 0.421, 0.552);
  round(g, gold, 0, 0.815, 0, 0.245, 0.073);
  round(g, cream, 0, 0.946, 0, 0.21, 0.217, 2.385, 16);
  round(g, water, 0, 1.059, 0, 0.435, 0.054, 1, 16);
  round(g, water, 0, 1.341, 0, 0.127, 0.549, 0.472, 8);
  leaves(g, foam, 0, 1.637, 0, 0.224, 0.308, 0.221, 1);
  // The six parabolic jets fall from the top bowl into the lower pool.
  for (let i = 0; i < 6; i++) {
    const jet = group(g, 0, 1.084, 0);
    jet.rotation.y = i * Math.PI / 3;
    let y = 0;
    for (let j = 1; j <= 7; j++) {
      const t = j / 7, next = 1.412 * t - 2.084 * t * t;
      const segment = box(jet, i % 2 ? foam : 0x8be4fa, 0, (next + y) / 2, 0.19 + 0.12 * (j - 0.5),
        0.061, 0.061, Math.hypot(next - y, 0.12) + 0.022);
      segment.rotation.x = Math.atan2(y - next, 0.12);
      y = next;
    }
    leaves(jet, foam, 0, -0.666, 1.03, 0.277, 0.155, 0.226);
  }
}

function bench(g, { box, leaves, round }) {
  for (const s of sides) {
    const x = -0.278 + s * 0.576;
    for (const end of sides) box(g, teal, x, 0.271, end * 0.206, 0.083, 0.41, 0.107);
    box(g, teal, x, 0.726, -0.264, 0.083, 0.678, 0.086).rotation.x = -0.167;
    box(g, teal, x, 0.546, 0.188, 0.072, 0.298, 0.077);
    box(g, teal, x, 0.698, -0.021, 0.097, 0.076, 0.543);
  }
  for (let i = 0; i < 3; i++) {
    box(g, honey, -0.278, 0.438, 0.174 * i - 0.172, 1.582, 0.087, 0.151);
    box(g, honey, -0.278, 0.636 + i * 0.181, -0.189 - i * 0.031, 1.582, 0.145, 0.073).rotation.x = -0.167;
  }
  box(g, wood, 0.868, 0.205, 0, 0.432, 0.266, 1.254);
  box(g, 0xc96945, 0.868, 0.325, 0, 0.497, 0.097, 1.319);
  for (let i = -2; i <= 2; i++) {
    const z = i * 0.249, x = i % 2 ? 0.977 : 0.777;
    const h = i % 2 ? 0.295 : 0.172;
    round(g, 0x288550, x, 0.359 + h / 2, z, 0.025, h, 1, 6);
    leaves(g, 0x6bc448, 0.863, 0.414, z, 0.503, 0.222, 0.372);
    leaves(g, [red, gold, 0xff8ac1, red, gold][i + 2], x, 0.392 + h, z, 0.264, 0.203, 0.268, 1);
    leaves(g, cream, x, 0.47 + h, z, 0.126, 0.101, 0.123);
  }
}

function picnic(g, { box, round, leaves }) {
  box(g, cream, 0, 0.109, 0, 1.996, 0.061, 1.77, 0.027);
  for (let i = -3; i <= 3; i++) {
    for (let j = -2; j <= 2; j++) {
      const paint = i % 2 && j % 2 ? red : 0xff8f89;
      if (i % 2 || j % 2) box(g, paint, i * 0.267, 0.143, j * 0.322, 0.267, 0.012, 0.322);
    }
  }
  box(g, honey, -0.347, 0.365, -0.208, 0.903, 0.432, 0.674, 0.054);
  box(g, wood, -0.347, 0.591, -0.208, 0.936, 0.087, 0.697);
  for (const s of sides) box(g, 0xffc15c, -0.347 + s * 0.293, 0.374, -0.208, 0.073, 0.461, 0.683);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * Math.PI / 8;
    box(g, wood, -0.347, 0.575 + Math.sin(a) * 0.358, -0.208 + Math.cos(a) * 0.358,
      0.101, 0.155, 0.059).rotation.x = -a;
  }
  round(g, teal, 0.502, 0.417, -0.37, 0.155, 0.568);
  round(g, cream, 0.502, 0.687, -0.37, 0.149, 0.143, 0.85);
  round(g, cream, 0.233, 0.185, 0.399, 0.367, 0.079, 1.085);
  for (const s of sides) {
    leaves(g, s < 0 ? red : gold, 0.233 + s * 0.145, 0.348, 0.399, 0.296, 0.281, 0.293, 1);
    leaves(g, 0x439249, 0.268 + s * 0.145, 0.484, 0.393, 0.155, 0.056, 0.09).rotation.z = 0.422;
  }
}

function swings(g, { box, group, round }) {
  const height = 2.112;
  for (const s of sides) {
    for (const end of sides) {
      box(g, teal, s * 0.974, 1.097, end * 0.351, 0.119, 2.144, 0.116).rotation.x = -end * 0.329;
      box(g, blue, s * 0.974, 0.168, end * 0.688, 0.222, 0.175, 0.226);
    }
    box(g, gold, s * 0.974, 0.912, 0, 0.141, 0.101, 0.862);
  }
  round(g, red, 0, height, 0, 0.103, 2.318).rotation.z = Math.PI / 2;
  const seats = group(g, 0, height, 0);
  seats.name = 'seats';
  for (const s of sides) {
    for (const end of sides) {
      const x = s * 0.431 + end * 0.255;
      round(seats, ink, x, -0.794, 0, 0.026, 1.588, 1, 6);
      round(seats, gold, x, -0.081, 0, 0.057, 0.164, 1, 8);
    }
    box(seats, s < 0 ? gold : red, s * 0.431, -1.588, 0, 0.674, 0.105, 0.429, 0.046);
  }
}

function slide(g, { box }) {
  for (const s of sides) {
    box(g, blue, -0.789, 0.906, s * 0.329, 0.108, 1.732, 0.109).rotation.z = -0.201;
    box(g, blue, -0.253, 0.749, s * 0.329, 0.096, 1.37, 0.099);
    box(g, gold, -0.443, 1.75, s * 0.329, 0.479, 0.106, 0.111);
    box(g, gold, -0.253, 1.586, s * 0.329, 0.099, 0.382, 0.111);
  }
  for (let i = 0; i < 4; i++) box(g, teal, -0.913 + i * 0.058, 0.33 + i * 0.289, 0, 0.188, 0.085, 0.721);
  // Joined segments soften the crest and flatten the run-out.
  const path = [[-0.751, 1.411], [-0.219, 1.411], [0.004, 1.291], [0.739, 0.304], [0.946, 0.197], [1.207, 0.197]];
  for (let i = 1; i < path.length; i++) {
    const [x0, y0] = path[i - 1], [x1, y1] = path[i];
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2;
    const angle = Math.atan2(y1 - y0, x1 - x0), length = Math.hypot(x1 - x0, y1 - y0);
    box(g, gold, x, y, 0, length + 0.035, 0.087, 0.672).rotation.z = angle;
    for (const s of sides) box(g, red, x, y + 0.065, s * 0.337, length + 0.056, 0.216, 0.077).rotation.z = angle;
  }
}

function castle(g, { box, round }) {
  box(g, honey, 0, 1.044, -0.142, 1.522, 0.165, 0.688);
  for (const s of sides) {
    const x = s * 0.774;
    const paint = s < 0 ? teal : blue;
    box(g, honey, x, 0.9, -0.123, 0.762, 1.637, 0.823);
    box(g, paint, x, 1.652, -0.123, 0.842, 0.161, 0.896);
    box(g, ink, x, 1.372, 0.301, 0.299, 0.372, 0.053);
    for (const side of sides) {
      box(g, paint, x + side * 0.273, 1.791, -0.123, 0.243, 0.207, 0.872);
      box(g, wood, x + side * 0.295, 0.624, 0.307, 0.082, 1.082, 0.114);
    }
    round(g, ink, x, 2.115, -0.124, 0.039, 0.863, 1, 8);
    box(g, s < 0 ? gold : red, x - s * 0.226, 2.339, -0.124, 0.478, 0.309, 0.078);
    round(g, gold, x, 2.579, -0.124, 0.079, 0.124, 1, 8);
  }
  for (let i = 0; i < 5; i++) {
    const y = 0.237 + i * 0.195;
    box(g, [red, blue, teal, gold, red][i], -0.774 + (i % 2 ? 0.12 : -0.12), y, 0.342, 0.195, 0.097, 0.131);
    box(g, cream, 0.774, y, 0.38, 0.655, 0.061, 0.077);
  }
  for (const s of sides) {
    box(g, red, 0, 1.405, s * 0.31 - 0.142, 0.829, 0.075, 0.071);
    for (let i = -1; i <= 1; i++) box(g, cream, i * 0.229, 1.26, s * 0.31 - 0.142, 0.051, 0.312, 0.051);
  }
}

const toys = [pond, fountain, bench, picnic, swings, slide, castle];

export function park(g, variant, kit) {
  const build = toys[variant];
  if (!build) throw new RangeError('Unknown park toy: ' + variant);
  kit.round(g, variant === 1 ? 0xd4c59f : 0x9ed359, 0, 0.04, 0, 1.365, 0.08, 1, 24);
  build(g, kit);
}
