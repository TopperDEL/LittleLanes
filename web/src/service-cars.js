// Service vehicles share a short wheelbase so that even the trucks can
// use the same turns and stopping distances as the passenger cars.
const rubber = 0x17223a,
  glass = 0x285374,
  silver = 0xc9dce6,
  white = 0xfffcf4,
  blue = 0x125fd5,
  teal = 0x00b8a5,
  red = 0xf33427,
  yellow = 0xffcb17,
  orange = 0xff741a;
const sides = [-1, 1];

function lightbar(g, box, z, y) {
  box(g, rubber, 0, y, z, 0.422, 0.036, 0.102);
  box(g, white, 0, y + 0.033, z, 0.2, 0.049, 0.095);
  for (const s of sides) box(g, 0x169aff, s * 0.139, y + 0.04, z, 0.139, 0.068, 0.105);
}

function fireEngine(g, box, round) {
  box(g, red, 0, 0.447, -0.212, 0.549, 0.363, 0.649, 0.036);
  box(g, silver, 0, 0.46, -0.536, 0.409, 0.244, 0.029);
  round(g, rubber, 0, 0.651, -0.314, 0.158, 0.059);
  lightbar(g, box, 0.366, 0.62);
  for (const s of sides) {
    // Roller shutters and the two ladder rails.
    for (const p of sides) {
      box(g, silver, s * 0.272, 0.462, -0.212 + p * 0.145, 0.02, 0.24, 0.263);
      box(g, rubber, s * 0.284, 0.387, -0.212 + p * 0.145, 0.013, 0.022, 0.109);
    }
    box(g, 0xffe449, s * 0.271, 0.283, 0, 0.019, 0.054, 0.98);
    box(g, white, s * 0.109, 0.707, -0.057, 0.038, 0.077, 0.919);
  }
  for (let i = 0; i < 8; i++) box(g, silver, 0, 0.708, -0.451 + i * 0.113, 0.209, 0.035, 0.033);
}

function police(g, box) {
  box(g, glass, 0, 0.438, -0.199, 0.493, 0.235, 0.661, 0.049);
  box(g, silver, 0, 0.573, -0.199, 0.493, 0.074, 0.67, 0.037);
  for (const z of [-0.452, -0.164, 0.123]) box(g, silver, 0, 0.441, z, 0.504, 0.228, 0.041);
  box(g, blue, 0, 0.289, 0, 0.555, 0.128, 1.048);
  for (const s of sides) {
    box(g, 0xe9f343, s * 0.278, 0.345, 0, 0.013, 0.032, 0.961);
    for (let i = 0; i < 3; i++)
      box(g, 0xe9f343, s * 0.279, 0.276, -0.422 + i * 0.068, 0.014, 0.086, 0.038).rotation.x = 0.329;
  }
  lightbar(g, box, 0.217, 0.624);
}

function ambulance(g, box) {
  box(g, white, 0, 0.499, -0.203, 0.558, 0.429, 0.686, 0.042);
  box(g, 0xff532a, 0, 0.314, 0, 0.563, 0.066, 1.062);
  box(g, 0xff532a, 0, 0.641, -0.205, 0.564, 0.049, 0.646);
  for (const s of sides) {
    box(g, teal, s * 0.279, 0.484, -0.21, 0.016, 0.076, 0.244);
    box(g, teal, s * 0.28, 0.484, -0.21, 0.017, 0.236, 0.078);
    box(g, glass, s * 0.117, 0.499, -0.545, 0.174, 0.154, 0.017);
  }
  box(g, teal, 0, 0.713, -0.227, 0.29, 0.018, 0.093);
  box(g, teal, 0, 0.714, -0.227, 0.093, 0.019, 0.29);
  lightbar(g, box, 0.303, 0.62);
}

function refuseTruck(g, box, round) {
  box(g, orange, 0, 0.475, -0.142, 0.552, 0.451, 0.527, 0.062);
  // A bin tips into the opening at y=.48, clear of the two guide arms.
  box(g, rubber, 0, 0.481, -0.403, 0.477, 0.296, 0.033);
  box(g, silver, 0, 0.314, -0.494, 0.546, 0.063, 0.135);
  box(g, orange, 0, 0.65, -0.407, 0.536, 0.076, 0.172, 0.028);
  for (const s of sides) {
    box(g, orange, s * 0.246, 0.483, -0.456, 0.062, 0.332, 0.135).rotation.x = 0.205;
    box(g, silver, s * 0.265, 0.467, -0.45, 0.033, 0.318, 0.044).rotation.x = 0.38;
    for (let i = 0; i < 2; i++)
      box(g, white, s * 0.247, 0.409 + i * 0.129, -0.546 + i * 0.027, 0.057, 0.059, 0.02).rotation.x = 0.205;
    for (let i = 0; i < 3; i++)
      box(g, 0xffb636, s * 0.273, 0.473, -0.302 + i * 0.146, 0.021, 0.301, 0.038).rotation.x = 0.266;
    box(g, white, s * 0.271, 0.293, 0.298, 0.016, 0.053, 0.34);
    round(g, rubber, s * 0.144, 0.619, 0.306, 0.063, 0.031, 1, 8);
    round(g, yellow, s * 0.144, 0.664, 0.306, 0.051, 0.067, 0.78, 8);
  }
}

function postVan(g, box, round, group) {
  box(g, yellow, 0, 0.443, -0.2, 0.523, 0.366, 0.683, 0.059);
  box(g, rubber, 0, 0.446, -0.541, 0.019, 0.263, 0.022);
  for (const s of sides) {
    box(g, glass, s * 0.116, 0.494, -0.54, 0.163, 0.134, 0.02, 0.009);
    box(g, rubber, s * 0.053, 0.382, -0.542, 0.053, 0.022, 0.019);
    const side = group(g, s * 0.261, 0.463, -0.198);
    side.rotation.y = s * Math.PI / 2;
    box(side, white, 0, 0, 0, 0.332, 0.196, 0.02);
    for (const d of sides)
      box(side, 0x234567, d * 0.079, 0.023, 0.012, 0.196, 0.023, 0.012).rotation.z = d * 0.625;
    box(g, rubber, s * 0.269, 0.287, 0, 0.018, 0.046, 0.954);
  }
}

function cityBus(g, box) {
  box(g, glass, 0, 0.455, 0, 0.513, 0.355, 1.084, 0.061);
  box(g, white, 0, 0.633, 0, 0.534, 0.08, 1.079, 0.038);
  box(g, silver, 0, 0.684, -0.202, 0.318, 0.06, 0.354, 0.029);
  box(g, white, 0, 0.332, 0, 0.539, 0.066, 1.093);
  for (const z of [-0.438, -0.198, 0.048, 0.292, 0.452])
    box(g, teal, 0, 0.481, z, 0.522, 0.249, 0.029);
  box(g, rubber, 0, 0.552, 0.538, 0.361, 0.083, 0.023);
  box(g, yellow, 0, 0.552, 0.551, 0.222, 0.033, 0.014);
}

const designs = {
  11: [red, fireEngine],
  12: [silver, police],
  13: [white, ambulance],
  14: [orange, refuseTruck],
  15: [yellow, postVan],
  16: [teal, cityBus],
};

export function serviceCar(g, variant, { box, round, group }) {
  const [paint, build] = designs[variant];
  box(g, rubber, 0, 0.111, 0, 0.434, 0.107, 0.989);
  box(g, paint, 0, 0.223, 0, 0.541, 0.241, 1.109, 0.048);
  for (const s of sides) {
    for (const axle of sides) {
      round(g, rubber, s * 0.25, 0.115, axle * 0.341, 0.115, 0.085).rotation.z = Math.PI / 2;
      round(g, silver, s * 0.291, 0.115, axle * 0.341, 0.064, 0.019).rotation.z = Math.PI / 2;
    }
    box(g, 0xfff6bd, s * 0.169, 0.239, 0.546, 0.104, 0.069, 0.038);
    box(g, 0xa9182d, s * 0.169, 0.233, -0.546, 0.104, 0.068, 0.038);
    box(g, silver, 0, 0.143, s * 0.546, 0.43, 0.059, 0.043);
  }
  box(g, rubber, 0, 0.221, 0.552, 0.147, 0.071, 0.028);
  if (build !== cityBus) {
    box(g, glass, 0, 0.433, 0.327, 0.493, 0.262, 0.404, 0.042);
    box(g, paint, 0, 0.572, 0.319, 0.506, 0.078, 0.398, 0.038);
    box(g, paint, 0, 0.439, 0.154, 0.507, 0.227, 0.066);
  }
  build(g, box, round, group);
}
