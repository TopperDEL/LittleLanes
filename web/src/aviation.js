// The strip runs along local Z. Markings and flush lights share the tyre plane.
const white = 0xfff9e9,
  red = 0xeb3a2a,
  blue = 0x1671d0,
  yellow = 0xffc42c,
  glass = 0x235274,
  steel = 0x879cb1,
  tyre = 0x202940;
const sides = [-1, 1];

export function airfield(g, variant, { box }) {
  box(g, 0x97cc62, 0, 0.02, 0, 2.4, 0.04, 8, 0.02);
  box(g, 0x495367, 0, 0.046, 0, 1.99, 0.018, 7.98);
  for (let i = -4; i <= 4; i++) box(g, white, 0, 0.056, i * 0.615, 0.047, 0.008, 0.31);
  for (const s of sides) {
    box(g, white, s * 0.882, 0.056, 0, 0.043, 0.008, 7.58);
    for (let i = -5; i <= 5; i++) {
      const light = i === -5 ? 0x39e193 : i === 5 ? red : 0xffee8d;
      box(g, light, s * 1.067, 0.048, i * 0.735, 0.071, 0.024, 0.088);
    }
    for (const end of sides) {
      box(g, white, s * 0.488, 0.056, end * 2.44, 0.194, 0.008, 0.616);
      for (let i = 0; i < 4; i++)
        box(g, white, s * (0.117 + i * 0.194), 0.056, end * 3.385, 0.111, 0.008, 0.66);
    }
  }
}

function wheel(g, { round }, x, z, radius) {
  const width = radius * 0.67;
  round(g, tyre, x, radius, z, radius, width).rotation.z = Math.PI / 2;
  round(g, steel, x, radius, z, radius * 0.51, width + 0.012).rotation.z = Math.PI / 2;
}

function biplane(g, parts) {
  const { round, box, leaves } = parts;
  round(g, red, 0, 0.358, 0.247, 0.165, 0.82).rotation.x = Math.PI / 2;
  round(g, red, 0, 0.358, -0.432, 0.056, 0.554, 2.95).rotation.x = Math.PI / 2;
  leaves(g, glass, 0, 0.5, -0.075, 0.254, 0.216, 0.317, 1);
  box(g, red, 0, 0.369, -0.611, 0.687, 0.053, 0.213, 0.026);
  box(g, red, 0, 0.479, -0.633, 0.067, 0.289, 0.226, 0.033).rotation.x = -0.22;
  box(g, white, 0, 0.527, -0.643, 0.074, 0.06, 0.208);
  for (const y of [0.287, 0.655]) {
    box(g, red, 0, y, 0.184, 1.9, 0.071, 0.368, 0.035);
    for (const s of sides) box(g, white, s * 0.761, y, 0.184, 0.107, 0.079, 0.363);
  }
  for (const s of sides) {
    for (const offset of sides) {
      box(g, tyre, s * 0.638, 0.47, 0.184 + offset * 0.063, 0.031, 0.39, 0.031).rotation.x =
        offset * 0.35;
      box(g, tyre, s * 0.139, 0.554, 0.184 + offset * 0.081, 0.026, 0.24, 0.026).rotation.z =
        -s * 0.52;
    }
    box(g, steel, s * 0.175, 0.192, 0.242, 0.048, 0.244, 0.046).rotation.z = s * 0.56;
    wheel(g, parts, s * 0.237, 0.242, 0.105);
  }
  box(g, steel, 0, 0.195, -0.494, 0.041, 0.272, 0.045);
  wheel(g, parts, 0, -0.494, 0.067);
  round(g, yellow, 0, 0.358, 0.613, 0.173, 0.107).rotation.x = Math.PI / 2;
  box(g, tyre, 0, 0.358, 0.69, 0.634, 0.078, 0.046, 0.023).rotation.z = 0.81;
  leaves(g, yellow, 0, 0.358, 0.716, 0.146, 0.151, 0.152, 1);
}

function jet(g, parts) {
  const { box, round, leaves } = parts;
  round(g, white, 0, 0.305, 0.058, 0.146, 1.05).rotation.x = Math.PI / 2;
  round(g, white, 0, 0.305, -0.583, 0.059, 0.25, 2.47).rotation.x = Math.PI / 2;
  leaves(g, white, 0, 0.302, 0.557, 0.291, 0.292, 0.468, 2);
  leaves(g, glass, 0, 0.374, 0.558, 0.277, 0.172, 0.296, 1);
  box(g, blue, 0, 0.51, -0.598, 0.064, 0.432, 0.195, 0.031).rotation.x = -0.47;
  box(g, white, 0, 0.615, -0.655, 0.073, 0.052, 0.196).rotation.x = 0.15;
  box(g, blue, 0, 0.384, -0.62, 0.784, 0.049, 0.164, 0.024);
  for (const s of sides) {
    box(g, blue, s * 0.144, 0.303, 0.023, 0.014, 0.046, 0.927);
    for (let i = 0; i < 5; i++)
      round(g, glass, s * 0.134, 0.363, 0.342 - i * 0.127, 0.035, 0.023, 1, 8).rotation.z =
        Math.PI / 2;
    box(g, blue, s * 0.484, 0.271, -0.052, 0.924, 0.062, 0.279, 0.031).rotation.y = s * 0.32;
    box(g, white, s * 0.912, 0.319, -0.196, 0.041, 0.139, 0.21, 0.02).rotation.z = -s * 0.34;
    // Paired aft turbines with pale intake rims.
    round(g, blue, s * 0.19, 0.349, -0.395, 0.08, 0.31).rotation.x = Math.PI / 2;
    round(g, white, s * 0.19, 0.349, -0.244, 0.082, 0.037).rotation.x = Math.PI / 2;
    round(g, tyre, s * 0.19, 0.349, -0.225, 0.059, 0.014).rotation.x = Math.PI / 2;
    box(g, steel, s * 0.236, 0.167, -0.061, 0.035, 0.202, 0.045);
    wheel(g, parts, s * 0.236, -0.061, 0.081);
  }
  box(g, steel, 0, 0.133, 0.466, 0.033, 0.16, 0.039);
  wheel(g, parts, 0, 0.466, 0.068);
}

export function aircraft(g, variant, parts) {
  if (variant === 0) biplane(g, parts);
  else jet(g, parts);
}

function tower(g, { round, box, group }) {
  round(g, steel, 0, 0.125, 0, 0.68, 0.16, 1, 8);
  round(g, white, 0, 1.005, 0, 0.497, 1.68, 0.84, 8);
  box(g, blue, 0, 0.484, 0.464, 0.244, 0.61, 0.069);
  for (let i = 0; i < 3; i++)
    box(g, glass, 0, 0.968 + i * 0.249, 0.452 - i * 0.012, 0.257, 0.123, 0.056).userData.window = true;
  round(g, red, 0, 1.793, 0, 0.59, 0.124, 1.22, 8);
  round(g, glass, 0, 2.088, 0, 0.71, 0.478, 1.15, 8).userData.window = true;
  for (let i = 0; i < 8; i++) {
    const frame = group(g, 0, 2.088, 0);
    frame.rotation.y = (i * Math.PI) / 4;
    box(frame, white, 0, 0, 0.756, 0.046, 0.505, 0.056).rotation.x = 0.219;
  }
  round(g, white, 0, 2.339, 0, 0.904, 0.103, 1, 8);
  round(g, red, 0, 2.433, 0, 0.831, 0.113, 0.923, 8);
  round(g, steel, 0, 2.628, 0, 0.088, 0.334);
  const radar = group(g, 0, 2.845, 0);
  radar.rotation.y = 0.54;
  box(radar, white, 0, 0, 0, 0.964, 0.239, 0.145, 0.063);
  for (const s of sides) box(radar, red, s * 0.364, 0, 0, 0.118, 0.247, 0.155);
}

function hangar(g, { box }) {
  box(g, 0xd4e2eb, 0, 0.53, -0.162, 2.28, 0.936, 1.72);
  box(g, glass, 0, 0.52, 0.698, 1.94, 0.878, 0.06).userData.window = true;
  for (const s of sides) {
    box(g, blue, s * 0.994, 0.505, 0.749, 0.181, 0.876, 0.097);
    box(g, yellow, s * 0.956, 0.139, 0.94, 0.135, 0.147, 0.143);
    for (let i = 0; i < 4; i++)
      box(g, glass, s * 1.142, 0.734, -0.746 + i * 0.381, 0.025, 0.236, 0.283).userData.window = true;
  }
  // The gable follows the roof panels so the trim hides the joints.
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.191;
    const y = 1.606 * Math.cos(a);
    const x = 1.606 * Math.sin(a);
    box(g, 0xd4e2eb, x * 0.868, y * 0.868, -0.162, 0.307, 0.399, 1.72).rotation.z = -a;
    box(g, blue, x, y, -0.162, 0.328, 0.126, 1.909).rotation.z = -a;
  }
  box(g, 0xd4e2eb, 0, 1.055, -0.162, 1.44, 0.351, 1.72);
  for (let i = 0; i < 3; i++)
    box(g, steel, 0, 1.01 + i * 0.137, 0.731, 1.951, 0.122, 0.093);
  box(g, yellow, 0, 0.925, 0.746, 1.977, 0.076, 0.102);
  box(g, yellow, 0, 0.084, 0.916, 0.079, 0.016, 0.388);
}

function terminal(g, { box, round }) {
  box(g, glass, 0, 0.654, -0.284, 2.251, 1.179, 1.371).userData.window = true;
  for (let i = -3; i <= 3; i++)
    box(g, white, i * 0.363, 0.648, 0.409, 0.051, 1.18, 0.075);
  box(g, white, 0, 1.255, -0.284, 2.466, 0.135, 1.522, 0.057);
  box(g, blue, 0, 1.337, -0.284, 2.118, 0.058, 1.198);
  for (const s of sides) {
    for (let i = -1; i <= 1; i++)
      box(g, white, s * 1.116, 0.648, -0.284 + i * 0.481, 0.058, 1.18, 0.051);
    round(g, white, s * 0.911, 0.41, 0.884, 0.041, 0.695);
    box(g, 0x6dc6db, s * 0.184, 0.382, 0.443, 0.32, 0.618, 0.046);
    box(g, yellow, s * 0.047, 0.357, 0.471, 0.026, 0.154, 0.028);
  }
  box(g, yellow, 0, 0.763, 0.663, 2.352, 0.104, 0.738, 0.035);
  box(g, blue, 0, 1.042, 0.475, 0.751, 0.466, 0.082, 0.039);
  // Departure pictogram.
  box(g, white, 0, 1.046, 0.523, 0.062, 0.353, 0.025);
  box(g, white, 0, 0.908, 0.526, 0.176, 0.042, 0.024);
  for (const s of sides)
    box(g, white, s * 0.126, 1.039, 0.524, 0.277, 0.062, 0.024).rotation.z = -s * 0.32;
}

function windsock(g, { round, box }) {
  round(g, steel, -0.596, 0.164, 0, 0.302, 0.186, 0.68);
  round(g, white, -0.596, 0.966, 0, 0.043, 1.526);
  round(g, red, -0.596, 1.752, 0, 0.071, 0.118);
  for (const s of sides)
    box(g, steel, -0.436, 1.55, s * 0.116, 0.427, 0.036, 0.038).rotation.y = -s * 0.625;
  for (let i = 0; i < 5; i++) {
    const radius = 0.241 - i * 0.028;
    round(g, i % 2 ? white : red, -0.152 + i * 0.256, 1.53 - i * 0.052, 0,
      radius, 0.268, (radius - 0.028) / radius).rotation.z = -Math.PI / 2 - 0.2;
  }
}

const buildings = [tower, hangar, terminal, windsock];

export function airport(g, variant, parts) {
  const { box } = parts;
  box(g, variant === 3 ? 0x97cc62 : 0xbec5ce, 0, 0.038, 0, 2.54, 0.076, 2.24, 0.038);
  buildings[variant](g, parts);
}
