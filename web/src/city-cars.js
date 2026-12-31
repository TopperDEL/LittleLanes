// The chassis fits the same traffic footprint as the starter cars, nose at +Z.
const rubber = 0x17223a,
  glass = 0x285374,
  silver = 0xc9dce6,
  cream = 0xfff3d9;
const sides = [-1, 1];

function retro(g, box, paint) {
  box(g, glass, 0, 0.39, -0.035, 0.467, 0.335, 0.656, 0.151);
  box(g, cream, 0, 0.531, -0.035, 0.419, 0.112, 0.49, 0.056);
  box(g, cream, 0, 0.405, -0.085, 0.475, 0.214, 0.039);
  box(g, paint, 0, 0.293, 0.316, 0.319, 0.132, 0.329, 0.066);
  for (const s of sides) {
    box(g, cream, s * 0.269, 0.25, 0, 0.018, 0.037, 0.364);
    for (const axle of sides)
      box(g, paint, s * 0.216, 0.223, axle * 0.31, 0.14, 0.177, 0.328, 0.07);
  }
}

function cabrio(g, box, paint) {
  const leather = 0xffc475;
  box(g, rubber, 0, 0.322, -0.062, 0.437, 0.042, 0.49, 0.02);
  for (const s of sides) {
    box(g, leather, s * 0.105, 0.345, -0.061, 0.173, 0.034, 0.188);
    box(g, leather, s * 0.105, 0.388, -0.173, 0.18, 0.124, 0.07, 0.032).rotation.x = -0.21;
    box(g, cream, s * 0.208, 0.403, 0.131, 0.024, 0.195, 0.035).rotation.x = -0.49;
  }
  box(g, glass, 0, 0.403, 0.131, 0.408, 0.181, 0.029).rotation.x = -0.49;
  box(g, cream, 0, 0.485, 0.087, 0.436, 0.023, 0.038);
  box(g, rubber, 0, 0.349, -0.323, 0.417, 0.052, 0.117, 0.025);
  box(g, paint, 0, 0.317, 0.342, 0.323, 0.051, 0.303, 0.025);
}

function wagon(g, box, paint) {
  box(g, glass, 0, 0.395, -0.092, 0.474, 0.236, 0.821, 0.048);
  box(g, paint, 0, 0.507, -0.092, 0.481, 0.063, 0.778, 0.031);
  for (const s of sides) {
    box(g, paint, 0, 0.398, -0.092 + s * 0.119, 0.482, 0.181, 0.039);
    box(g, rubber, 0, 0.548, -0.092 + s * 0.163, 0.419, 0.032, 0.041);
  }
  // Two straps wrap the suitcase on the roof rack.
  box(g, 0xf97827, 0, 0.609, -0.092, 0.343, 0.117, 0.464, 0.028);
  for (const s of sides)
    box(g, 0x803826, 0, 0.609, -0.092 + s * 0.129, 0.352, 0.127, 0.041);
  box(g, cream, 0.181, 0.603, -0.092, 0.027, 0.037, 0.112);
}

function taxi(g, box, paint) {
  box(g, glass, 0, 0.393, -0.062, 0.474, 0.231, 0.673, 0.055);
  box(g, paint, 0, 0.503, -0.062, 0.468, 0.069, 0.575, 0.034);
  box(g, paint, 0, 0.395, -0.066, 0.483, 0.177, 0.044);
  box(g, rubber, 0, 0.552, -0.021, 0.283, 0.043, 0.116);
  box(g, cream, 0, 0.604, -0.021, 0.239, 0.081, 0.093, 0.021);
  for (const s of sides) {
    box(g, cream, s * 0.269, 0.251, 0, 0.016, 0.085, 0.765);
    for (let i = -4; i <= 4; i++)
      box(g, rubber, s * 0.279, i % 2 ? 0.23 : 0.272, i * 0.085, 0.012, 0.043, 0.085);
  }
}

function delivery(g, box, paint) {
  box(g, glass, 0, 0.406, 0.315, 0.485, 0.221, 0.36, 0.042);
  box(g, paint, 0, 0.515, 0.304, 0.497, 0.066, 0.348, 0.032);
  box(g, cream, 0, 0.461, -0.182, 0.546, 0.394, 0.732, 0.049);
  box(g, silver, 0, 0.458, -0.549, 0.018, 0.31, 0.014);
  for (const s of sides) {
    box(g, rubber, s * 0.05, 0.42, -0.558, 0.054, 0.027, 0.019);
    // A taped parcel and two speed lines on each side.
    box(g, 0xe38933, s * 0.274, 0.461, -0.106, 0.019, 0.181, 0.206);
    box(g, 0xffd479, s * 0.284, 0.504, -0.106, 0.014, 0.097, 0.053);
    box(g, paint, s * 0.274, 0.503, -0.35, 0.015, 0.034, 0.193);
    box(g, paint, s * 0.274, 0.429, -0.32, 0.015, 0.034, 0.134);
  }
}

function pickup(g, box, paint) {
  box(g, glass, 0, 0.407, 0.134, 0.47, 0.245, 0.415, 0.052);
  box(g, cream, 0, 0.526, 0.13, 0.482, 0.069, 0.393, 0.034);
  box(g, paint, 0, 0.406, -0.037, 0.477, 0.199, 0.056);
  box(g, rubber, 0, 0.332, -0.307, 0.461, 0.023, 0.415);
  for (let i = -2; i <= 2; i++)
    box(g, 0xa2653f, i * 0.084, 0.346, -0.307, 0.071, 0.017, 0.379);
  for (const s of sides)
    box(g, paint, s * 0.239, 0.348, -0.29, 0.057, 0.147, 0.51, 0.023);
  box(g, paint, 0, 0.346, -0.528, 0.464, 0.144, 0.047);
  box(g, silver, 0, 0.381, -0.555, 0.123, 0.029, 0.019);
}

const designs = {
  5: [0x16b9a2, retro],
  6: [0xec366c, cabrio],
  7: [0x218852, wagon],
  8: [0xffbe24, taxi],
  9: [0x8547ce, delivery],
  10: [0xff6824, pickup],
};

export function cityCar(g, variant, { box, round }) {
  const [paint, build] = designs[variant];
  const short = build === retro;
  const end = short ? 0.494 : 0.556;
  box(g, rubber, 0, 0.112, 0, 0.43, 0.104, 2 * end - 0.13, 0.037);
  box(g, paint, 0, 0.213, 0, 0.542, 0.247, 2 * end, short ? 0.113 : 0.067);
  for (const s of sides) {
    for (const axle of sides) {
      const z = axle * (short ? 0.301 : 0.341);
      round(g, rubber, s * 0.25, 0.115, z, 0.115, 0.085).rotation.z = Math.PI / 2;
      round(g, short ? cream : silver, s * 0.291, 0.115, z, 0.064, 0.019).rotation.z = Math.PI / 2;
    }
    if (short)
      round(g, cream, s * 0.151, 0.236, end - 0.011, 0.059, 0.048).rotation.x = Math.PI / 2;
    else box(g, 0xfff6bd, s * 0.157, 0.241, end - 0.009, 0.136, 0.075, 0.039, 0.017);
    box(g, 0xa9182d, s * 0.157, 0.233, -end + 0.009, 0.135, 0.068, 0.039);
    box(g, silver, 0, 0.135, s * (end - 0.01), 0.405, 0.057, 0.047, 0.021);
  }
  box(g, rubber, 0, 0.205, end - 0.005, 0.131, 0.068, 0.03);
  build(g, box, paint);
}
