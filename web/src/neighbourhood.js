// Lieblingshäuser. Keep the variant order stable for saved towns.
const cream = 0xfff3d9,
  glass = 0x285374,
  sky = 0x71c8de,
  slate = 0x334363,
  coral = 0xf24b36,
  gold = 0xffbe24,
  wood = 0x995435;
const sides = [-1, 1];

function entrance(g, x, z, paint, { box }) {
  box(g, cream, x, 0.506, z, 0.49, 0.85, 0.078);
  box(g, paint, x, 0.487, z + 0.042, 0.396, 0.8, 0.056);
  box(g, sky, x, 0.608, z + 0.078, 0.306, 0.447, 0.024);
  box(g, gold, x + 0.127, 0.313, z + 0.09, 0.053, 0.053, 0.056);
  box(g, cream, x, 0.112, z + 0.136, 0.58, 0.067, 0.276);
}

function shrub(g, x, z, { leaves }) {
  leaves(g, 0x248b56, x, 0.263, z, 0.398, 0.47, 0.4);
  leaves(g, 0x85c935, x, 0.397, z - 0.088, 0.32, 0.345, 0.348);
}

function bakery(g, kit) {
  const { box, group, leaves } = kit;
  const berry = 0xc53542;
  box(g, 0xffd695, 0, 0.67, -0.22, 2.12, 1.18, 1.38);
  box(g, berry, 0, 0.161, -0.22, 2.14, 0.155, 1.4);
  box(g, wood, 0, 1.245, -0.22, 2.32, 0.103, 1.552);
  box(g, 0xe15d35, 0, 1.348, -0.22, 2.25, 0.168, 1.508, 0.058);
  box(g, 0xaf4433, -0.83, 1.555, -0.638, 0.234, 0.34, 0.235);
  box(g, wood, -0.83, 1.733, -0.638, 0.309, 0.09, 0.312);
  entrance(g, 0, 0.48, berry, kit);
  for (const s of sides) {
    box(g, cream, s * 0.651, 0.58, 0.483, 0.658, 0.635, 0.062);
    box(g, glass, s * 0.651, 0.58, 0.519, 0.581, 0.54, 0.033).userData.window = true;
    box(g, wood, s * 0.651, 0.308, 0.561, 0.704, 0.066, 0.166);
    for (let i = -1; i <= 1; i++) {
      const x = s * 0.651 + i * 0.172;
      leaves(g, 0xffac37, x, 0.46, 0.558, 0.152, i ? 0.362 : 0.25, 0.17).rotation.z = -0.32 * i;
    }
    box(g, cream, s * 1.063, 0.694, -0.256, 0.058, 0.549, 0.693);
    box(g, sky, s * 1.093, 0.694, -0.256, 0.028, 0.458, 0.58);
    box(g, cream, s * 1.11, 0.694, -0.256, 0.035, 0.47, 0.041);
    shrub(g, s * 1.01, 0.802, kit);
  }
  for (let i = -4; i <= 4; i++) {
    const paint = i % 2 ? cream : berry;
    box(g, paint, i * 0.25, 1.127, 0.69, 0.25, 0.074, 0.526).rotation.x = 0.34;
    box(g, paint, i * 0.25, 0.984, 0.918, 0.25, 0.127, 0.075);
  }
  // The golden croissant curls down towards the pavement.
  box(g, wood, 0, 1.61, 0, 0.142, 0.41, 0.14);
  const pastry = group(g, 0, 1.899, 0);
  pastry.rotation.x = -0.38;
  leaves(pastry, 0xffb534, 0, 0, 0, 0.47, 0.46, 0.48, 1);
  for (const s of sides) {
    leaves(pastry, 0xf48a22, s * 0.231, -0.038, 0, 0.32, 0.389, 0.408, 1).rotation.z = -s * 0.36;
    leaves(pastry, 0xffb534, s * 0.414, -0.161, 0, 0.246, 0.313, 0.31, 1).rotation.z = s * 0.81;
    leaves(pastry, 0xe17718, s * 0.491, -0.335, 0, 0.15, 0.32, 0.167, 1);
  }
}

function cinema(g, kit) {
  const { box, group, round } = kit;
  const ruby = 0xcb2947;
  box(g, 0x38517b, 0, 0.885, -0.215, 2.224, 1.61, 1.475);
  box(g, ruby, 0, 1.534, -0.082, 1.53, 0.737, 1.32);
  box(g, gold, 0, 1.91, -0.082, 1.596, 0.079, 1.38);
  box(g, ruby, 0, 0.106, 0.806, 1.024, 0.038, 0.597);
  for (const s of sides) {
    entrance(g, s * 0.25, 0.534, ruby, kit);
    box(g, gold, s * 0.919, 0.907, 0.544, 0.093, 1.631, 0.093);
    box(g, ruby, s * 1.116, 0.866, -0.192, 0.068, 1.104, 0.778);
    box(g, gold, s * 1.157, 0.866, -0.192, 0.037, 0.94, 0.603);
    box(g, slate, s * 1.183, 0.866, -0.192, 0.029, 0.852, 0.503);
    for (let i = -1; i <= 1; i++) {
      box(g, i ? cream : coral, s * 1.2, 0.866 + i * 0.243, -0.192, 0.029, 0.137, 0.396);
    }
    // Two film reels, tilted so their holes are visible from above.
    const reel = group(g, s * 0.352, 1.671, 0.669);
    reel.rotation.x = -0.284;
    round(reel, cream, 0, 0, 0, 0.335, 0.139, 1, 16).rotation.x = Math.PI / 2;
    round(reel, gold, 0, 0, 0.079, 0.074, 0.043, 1, 8).rotation.x = Math.PI / 2;
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4;
      const x = Math.sin(a) * 0.207,
        y = Math.cos(a) * 0.207;
      round(reel, slate, x, y, 0.072, 0.073, 0.017, 1, 8).rotation.x = Math.PI / 2;
    }
  }
  box(g, gold, 0, 1.087, 0.782, 2.316, 0.264, 0.622, 0.046);
  box(g, ruby, 0, 1.086, 0.791, 2.33, 0.161, 0.63);
  for (let i = -6; i <= 6; i++) box(g, cream, i * 0.168, 1.091, 1.11, 0.076, 0.079, 0.015);
}

function bookshop(g, kit) {
  const { box, group } = kit;
  const pine = 0x167364;
  box(g, pine, 0, 0.721, -0.225, 2.17, 1.282, 1.415);
  box(g, cream, 0, 1.346, -0.225, 2.304, 0.123, 1.558);
  box(g, 0x254655, 0, 1.453, -0.225, 2.198, 0.112, 1.454);
  entrance(g, 0.684, 0.488, wood, kit);
  box(g, gold, -0.326, 0.652, 0.5, 1.309, 0.812, 0.075);
  box(g, 0x433046, -0.326, 0.652, 0.542, 1.219, 0.719, 0.042);
  const spines = [coral, sky, 0x75ba6b, gold, cream, 0xe66a91];
  for (let row = 0; row < 2; row++) {
    const y = 0.295 + row * 0.35;
    box(g, wood, -0.326, y, 0.591, 1.31, 0.051, 0.19);
    for (let i = 0; i < 9; i++) {
      const h = 0.199 + ((i + row) % 3) * 0.038;
      box(g, spines[(i + 2 * row) % spines.length], -0.858 + i * 0.132, y + h / 2 + 0.025, 0.596, 0.113, h, 0.098);
    }
  }
  box(g, gold, 0, 1.159, 0.579, 2.106, 0.073, 0.234);
  box(g, wood, 0, 1.574, -0.119, 0.996, 0.16, 0.294);
  const sign = group(g, 0, 1.608, -0.119);
  sign.rotation.x = 0.788;
  for (const s of sides) {
    box(g, cream, s * 1.094, 0.707, -0.275, 0.051, 0.719, 0.79);
    box(g, sky, s * 1.124, 0.707, -0.275, 0.025, 0.628, 0.69);
    box(g, cream, s * 1.138, 0.707, -0.275, 0.022, 0.649, 0.051);
    shrub(g, s * 1.024, 0.808, kit);
    const page = group(sign, 0, 0, 0);
    page.rotation.z = s * 0.321;
    box(page, coral, s * 0.359, 0, 0, 0.735, 0.089, 0.862);
    box(page, cream, s * 0.338, 0.081, 0, 0.671, 0.113, 0.779);
    for (let i = -1; i <= 1; i++) {
      box(page, pine, s * 0.331, 0.144, i * 0.158, i === 1 ? 0.298 : 0.441, 0.02, 0.062);
    }
  }
}

function apartments(g, kit) {
  const { box, leaves } = kit;
  box(g, 0xf89759, 0, 1.414, -0.203, 1.487, 2.674, 1.374);
  box(g, slate, 0, 2.792, -0.203, 1.677, 0.129, 1.545, 0.035);
  box(g, 0x59748b, -0.359, 2.941, -0.49, 0.474, 0.197, 0.445);
  entrance(g, 0, 0.49, 0x13796c, kit);
  for (const s of sides) {
    box(g, cream, s * 0.67, 1.389, 0.49, 0.104, 2.62, 0.088);
    shrub(g, s * 0.602, 0.794, kit);
    for (let i = 0; i < 3; i++) {
      const y = 0.571 + i * 0.861;
      box(g, cream, s * 0.75, y, -0.244, 0.057, 0.561, 0.8);
      box(g, glass, s * 0.778, y, -0.244, 0.03, 0.47, 0.706).userData.window = true;
      box(g, sky, s * 0.793, y + 0.046, -0.244, 0.023, 0.327, 0.659);
      box(g, cream, s * 0.808, y, -0.244, 0.024, 0.482, 0.051);
    }
  }
  for (let i = 0; i < 2; i++) {
    const y = 0.987 + i * 0.867;
    box(g, cream, 0, y, 0.665, 1.542, 0.099, 0.465);
    box(g, glass, 0, y + 0.371, 0.495, 1.06, 0.656, 0.057).userData.window = true;
    box(g, sky, 0, y + 0.415, 0.526, 0.972, 0.501, 0.032);
    box(g, cream, 0, y + 0.371, 0.55, 0.054, 0.661, 0.033);
    box(g, 0x178880, 0, y + 0.165, 0.864, 1.471, 0.272, 0.065);
    box(g, cream, 0, y + 0.304, 0.872, 1.516, 0.056, 0.082);
    for (const s of sides) box(g, 0x178880, s * 0.701, y + 0.165, 0.661, 0.064, 0.269, 0.35);
    const x = i ? -0.328 : 0.328;
    box(g, wood, x, y + 0.173, 0.959, 0.553, 0.161, 0.149);
    for (let j = -1; j <= 1; j++) leaves(g, j ? coral : gold, x + j * 0.161, y + 0.284, 0.96, 0.217, 0.198, 0.186);
  }
  for (let i = 0; i < 3; i++) box(g, cream, 0, 0.095, 0.818 + i * 0.118, 0.463, 0.029, 0.086);
}

function villa(g, kit) {
  const { box, round } = kit;
  const white = 0xfffcf0;
  box(g, white, 0, 0.512, -0.253, 2.127, 0.87, 1.284);
  box(g, glass, 0.365, 0.546, -0.241, 1.421, 0.744, 1.363).userData.window = true;
  box(g, sky, 0.385, 0.588, 0.452, 1.314, 0.568, 0.03);
  for (let i = 0; i < 3; i++) box(g, slate, i * 0.45 - 0.079, 0.547, 0.473, 0.041, 0.742, 0.039);
  entrance(g, -0.701, 0.408, wood, kit);
  box(g, white, 0, 0.968, -0.203, 2.39, 0.154, 1.654, 0.041);
  box(g, 0xdd9859, 0, 1.058, -0.203, 2.242, 0.036, 1.496);
  box(g, wood, -0.515, 1.423, -0.351, 1.139, 0.721, 1.114);
  box(g, glass, -0.513, 1.434, 0.217, 0.997, 0.533, 0.051).userData.window = true;
  box(g, sky, -0.513, 1.478, 0.25, 0.929, 0.355, 0.034);
  for (let i = 0; i < 4; i++) box(g, 0xffca80, i * 0.102 - 0.957, 1.437, 0.284, 0.045, 0.67, 0.052);
  box(g, white, -0.522, 1.814, -0.351, 1.354, 0.142, 1.346, 0.043);
  // Rooftop terrace, parasol and sun bed above the plunge pool.
  for (const x of [-1.093, 0.039, 1.089]) box(g, slate, x, 1.207, 0.508, 0.039, 0.285, 0.046);
  box(g, white, 0, 1.354, 0.508, 2.239, 0.049, 0.068);
  box(g, white, 1.089, 1.354, -0.185, 0.058, 0.049, 1.42);
  box(g, slate, 1.089, 1.207, -0.863, 0.039, 0.285, 0.046);
  box(g, white, 0.569, 1.126, 0.077, 0.725, 0.106, 0.315);
  box(g, coral, 0.827, 1.266, 0.077, 0.313, 0.062, 0.309).rotation.z = 0.683;
  round(g, wood, 0.618, 1.457, -0.458, 0.033, 0.812, 1, 6);
  round(g, coral, 0.618, 1.771, -0.458, 0.49, 0.187, 0.084, 10);
  round(g, cream, 0.618, 1.66, -0.458, 0.49, 0.042, 1, 10);
  box(g, white, 0.424, 0.106, 0.791, 1.432, 0.076, 0.539);
  box(g, 0x22cade, 0.424, 0.141, 0.791, 1.299, 0.018, 0.396);
  for (const s of sides) box(g, cream, -0.706, 0.091, 0.862 + s * 0.122, 0.475, 0.031, 0.189);
  shrub(g, -1.085, 0.762, kit);
}

const buildings = [bakery, cinema, bookshop, apartments, villa];

export function neighbourhood(g, variant, kit) {
  const build = buildings[variant];
  if (!build) throw new RangeError('Unknown neighbourhood building: ' + variant);
  kit.box(g, variant < 3 ? 0xe3d3b8 : 0xa2d464, 0, 0.04, 0, 2.54, 0.08, 2.24, 0.04);
  build(g, kit);
}
