// The front axle moves back with the cab, leaving room inside the normal
// traffic footprint for the brushes and blade.
const rubber = 0x17223a,
  glass = 0x285374,
  steel = 0xb9cddd,
  cream = 0xfff8de,
  yellow = 0xffc521,
  orange = 0xff711b,
  blue = 0x1971cd,
  mint = 0x22b8a4;
const sides = [-1, 1];

function sweeper(g, { box, round }) {
  box(g, mint, 0, 0.455, -0.307, 0.503, 0.319, 0.474, 0.076);
  box(g, cream, 0, 0.611, -0.31, 0.422, 0.052, 0.367, 0.025);
  for (let i = -1; i <= 1; i++)
    box(g, glass, 0, 0.638, -0.31 + i * 0.079, 0.281, 0.019, 0.036);
  for (const s of sides) {
    box(g, cream, s * 0.245, 0.425, -0.307, 0.026, 0.057, 0.431);
    box(g, steel, s * 0.149, 0.155, 0.321, 0.054, 0.054, 0.24).rotation.x = 0.363;
    round(g, rubber, s * 0.149, 0.048, 0.433, 0.133, 0.087, 0.72);
    round(g, yellow, s * 0.149, 0.096, 0.433, 0.104, 0.029);
    round(g, mint, s * 0.149, 0.116, 0.433, 0.066, 0.041);
  }
}

function winterTruck(g, { box, round, leaves }) {
  // The grit hopper flares out above the chassis, feeding a rear spinner.
  box(g, blue, 0, 0.415, -0.227, 0.349, 0.202, 0.485);
  box(g, steel, 0, 0.515, -0.221, 0.51, 0.073, 0.531);
  leaves(g, cream, 0, 0.547, -0.221, 0.474, 0.129, 0.481, 1);
  round(g, steel, 0, 0.317, -0.459, 0.049, 0.241);
  round(g, orange, 0, 0.207, -0.465, 0.102, 0.035);
  box(g, steel, 0, 0.126, 0.429, 0.237, 0.077, 0.154);
  for (const s of sides) {
    box(g, blue, s * 0.204, 0.407, -0.228, 0.053, 0.21, 0.495).rotation.z = -s * 0.489;
    box(g, cream, s * 0.217, 0.427, -0.229, 0.062, 0.046, 0.501).rotation.z = -s * 0.489;
    box(g, orange, s * 0.143, 0.116, 0.502, 0.297, 0.189, 0.054).rotation.y = s * 0.232;
    box(g, rubber, s * 0.143, 0.03, 0.513, 0.297, 0.035, 0.042).rotation.y = s * 0.232;
    box(g, yellow, s * 0.275, 0.234, 0.477, 0.032, 0.173, 0.032);
  }
}

function towTruck(g, { box, round }) {
  box(g, rubber, 0, 0.344, -0.212, 0.481, 0.034, 0.568);
  box(g, blue, 0, 0.472, 0.031, 0.226, 0.249, 0.126);
  box(g, blue, 0, 0.575, -0.141, 0.128, 0.109, 0.434).rotation.x = 0.41;
  box(g, steel, 0, 0.662, -0.343, 0.078, 0.072, 0.253).rotation.x = 0.41;
  round(g, rubber, 0, 0.711, -0.46, 0.053, 0.097).rotation.z = Math.PI / 2;
  box(g, rubber, 0, 0.607, -0.483, 0.024, 0.189, 0.024);
  box(g, orange, 0, 0.486, -0.483, 0.062, 0.074, 0.043);
  box(g, orange, 0, 0.449, -0.446, 0.048, 0.037, 0.099);
  box(g, orange, 0, 0.474, -0.401, 0.043, 0.058, 0.031).rotation.x = 0.26;
  for (const s of sides) {
    round(g, yellow, s * 0.113, 0.516, 0.031, 0.049, 0.031).rotation.z = Math.PI / 2;
    box(g, blue, s * 0.238, 0.334, -0.198, 0.064, 0.131, 0.622);
    for (let i = 0; i < 4; i++)
      box(g, yellow, s * 0.271, 0.334, -0.397 + i * 0.132, 0.017, 0.122, 0.054).rotation.x = 0.413;
  }
}

function iceCreamVan(g, { box, round, leaves }, flavour) {
  box(g, cream, 0, 0.462, -0.201, 0.519, 0.356, 0.684, 0.049);
  box(g, flavour, 0, 0.64, -0.201, 0.531, 0.055, 0.69, 0.027);
  for (const s of sides) {
    box(g, glass, s * 0.259, 0.464, -0.206, 0.016, 0.167, 0.459);
    box(g, flavour, s * 0.269, 0.371, -0.206, 0.055, 0.036, 0.496);
    for (let i = -3; i <= 3; i++)
      box(g, i % 2 ? flavour : cream, s * 0.267, 0.563, -0.206 + i * 0.073, 0.059, 0.074, 0.073);
  }
  round(g, 0xed9c39, 0, 0.725, -0.21, 0.033, 0.157, 3.29, 8);
  leaves(g, flavour, 0, 0.837, -0.21, 0.264, 0.221, 0.264, 1);
  leaves(g, 0xca1634, 0.016, 0.948, -0.21, 0.092, 0.091, 0.091);
}

const designs = {
  17: [sweeper, cream, 0.272],
  18: [winterTruck, orange, 0.401],
  19: [towTruck, yellow, 0.544],
  20: [iceCreamVan, 0xffce4d, 0.544],
};

export function specialCar(g, variant, parts, loaded = false) {
  const { box, round } = parts;
  const [build, paint, nose] = designs[variant];
  const mid = (nose - 0.544) / 2;
  box(g, rubber, 0, 0.124, mid, 0.413, 0.116, nose + 0.46);
  box(g, paint, 0, 0.221, mid, 0.537, 0.229, nose + 0.544, 0.048);
  box(g, glass, 0, 0.429, nose - 0.202, 0.486, 0.244, 0.373, 0.041);
  box(g, paint, 0, 0.566, nose - 0.204, 0.503, 0.078, 0.383, 0.038);
  box(g, paint, 0, 0.426, nose - 0.373, 0.493, 0.217, 0.054);
  box(g, rubber, 0, 0.234, nose, 0.136, 0.075, 0.026);
  if (build !== iceCreamVan) {
    round(g, rubber, 0, 0.606, nose - 0.196, 0.069, 0.037, 1, 8);
    round(g, 0xff980a, 0, 0.653, nose - 0.196, 0.056, 0.072, 0.77, 8);
  }
  for (const s of sides) {
    for (const z of [-0.338, nose - 0.163]) {
      round(g, rubber, s * 0.25, 0.115, z, 0.115, 0.085).rotation.z = Math.PI / 2;
      round(g, steel, s * 0.291, 0.115, z, 0.064, 0.019).rotation.z = Math.PI / 2;
    }
    box(g, 0xfff6bd, s * 0.161, 0.265, nose, 0.106, 0.072, 0.038);
    box(g, 0xa9182d, s * 0.161, 0.238, -0.544, 0.103, 0.069, 0.037);
  }
  if (variant === 19 && loaded) {
    box(g, blue, 0, 0.334, -0.37, 0.57, 0.102, 0.96, 0.03);
    for (const s of sides) {
      box(g, steel, s * 0.19, 0.384, -0.37, 0.143, 0.018, 0.96);
      box(g, yellow, s * 0.284, 0.353, -0.37, 0.023, 0.071, 0.94);
      box(g, 0xcd2525, s * 0.207, 0.326, -0.85, 0.116, 0.071, 0.028);
    }
  } else build(g, parts, paint);
}
