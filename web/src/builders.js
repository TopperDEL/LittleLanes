// Construction toys use the standard traffic clearance, including the buckets.
const rubber = 0x192331,
  glass = 0x275877,
  steel = 0x91a6b8,
  yellow = 0xffc113,
  orange = 0xf5661e,
  white = 0xfffaeb,
  blue = 0x216cce;
const sides = [-1, 1];

function tipper(g, { group, box, leaves }) {
  box(g, steel, 0, 0.354, -0.024, 0.184, 0.173, 0.124);
  const bed = group(g, 0, 0.297, -0.485);
  bed.rotation.x = -0.221;
  box(bed, orange, 0, 0, 0.296, 0.551, 0.061, 0.614);
  box(bed, orange, 0, 0.147, 0.572, 0.538, 0.349, 0.044);
  box(bed, orange, 0, 0.128, 0.012, 0.526, 0.252, 0.042);
  box(bed, steel, 0, 0.077, 0.271, 0.451, 0.103, 0.516);
  for (const s of sides) {
    box(bed, orange, s * 0.247, 0.117, 0.287, 0.052, 0.237, 0.577);
    box(bed, yellow, s * 0.249, 0.233, 0.301, 0.075, 0.036, 0.609);
    for (let i = 0; i < 3; i++)
      box(bed, yellow, s * 0.274, 0.113, 0.131 + i * 0.159, 0.022, 0.222, 0.039).rotation.x = 0.241;
    for (let i = 0; i < 2; i++)
      leaves(bed, i ? 0x778497 : 0xb9c2ca, s * 0.109, 0.171, 0.156 + i * 0.238,
        0.284, 0.226, 0.284).rotation.y = s * 0.73;
  }
  leaves(bed, 0x9caab5, 0, 0.235, 0.303, 0.298, 0.227, 0.277);
}

function mixer(g, { box, group, round }) {
  // The barrel narrows to the discharge chute at the raised rear end.
  box(g, blue, 0, 0.354, -0.304, 0.373, 0.173, 0.123);
  const barrel = group(g, 0, 0.527, -0.164);
  barrel.rotation.x = Math.PI / 2 + 0.239;
  round(barrel, steel, 0, -0.324, 0, 0.111, 0.054);
  round(barrel, white, 0, -0.224, 0, 0.098, 0.161, 2.162);
  round(barrel, blue, 0, -0.101, 0, 0.212, 0.087, 1.179);
  round(barrel, white, 0, 0.007, 0, 0.25, 0.131);
  round(barrel, blue, 0, 0.113, 0, 0.25, 0.082, 0.91);
  round(barrel, white, 0, 0.201, 0, 0.227, 0.096, 0.537);
  box(g, steel, 0, 0.467, -0.479, 0.244, 0.058, 0.163).rotation.x = -0.213;
  for (const s of sides) {
    box(g, blue, s * 0.147, 0.414, -0.42, 0.036, 0.224, 0.056);
    box(g, white, s * 0.265, 0.255, 0.308, 0.018, 0.049, 0.389);
  }
}

function loader(g, { box, round }) {
  box(g, yellow, 0, 0.219, 0, 0.389, 0.171, 0.666, 0.034);
  box(g, glass, 0, 0.413, -0.079, 0.382, 0.309, 0.333, 0.036);
  box(g, yellow, 0, 0.573, -0.079, 0.43, 0.065, 0.369, 0.031);
  box(g, yellow, 0, 0.316, 0.205, 0.315, 0.127, 0.264, 0.029);
  box(g, rubber, 0, 0.285, 0.339, 0.208, 0.092, 0.016);
  for (const s of sides) {
    box(g, yellow, s * 0.183, 0.425, -0.151, 0.034, 0.273, 0.036);
    box(g, yellow, s * 0.221, 0.299, -0.204, 0.107, 0.043, 0.322);
    box(g, yellow, s * 0.188, 0.248, 0.221, 0.052, 0.067, 0.393).rotation.x = 0.35;
    round(g, rubber, s * 0.214, 0.301, 0.061, 0.038, 0.029).rotation.z = Math.PI / 2;
    box(g, white, s * 0.15, 0.503, 0.088, 0.072, 0.045, 0.033);
    box(g, steel, s * 0.251, 0.126, 0.464, 0.042, 0.173, 0.141).rotation.x = -0.307;
  }
  // Broad front scoop and the folded digging arm behind the driver.
  box(g, steel, 0, 0.136, 0.419, 0.513, 0.191, 0.051).rotation.x = -0.28;
  box(g, steel, 0, 0.062, 0.483, 0.541, 0.043, 0.159);
  box(g, rubber, 0, 0.059, 0.551, 0.544, 0.048, 0.03);
  box(g, yellow, 0, 0.436, -0.349, 0.101, 0.478, 0.095).rotation.x = -0.233;
  box(g, yellow, 0, 0.537, -0.448, 0.085, 0.288, 0.072).rotation.x = 0.371;
  round(g, rubber, 0, 0.651, -0.405, 0.059, 0.13).rotation.z = Math.PI / 2;
  box(g, steel, 0, 0.397, -0.487, 0.194, 0.13, 0.097, 0.027).rotation.x = 0.281;
  box(g, rubber, 0, 0.339, -0.449, 0.199, 0.038, 0.123);
}

const designs = {
  23: [tipper, 0x0b9da7],
  24: [mixer, 0xe83930],
  25: [loader, yellow],
};

export function builder(g, variant, kit) {
  const { box, round } = kit;
  const [build, paint] = designs[variant];
  const compact = build === loader;
  const axles = compact ? [[-0.207, 0.14], [0.225, 0.099]] : [[-0.323, 0.115], [0.329, 0.115]];
  box(g, rubber, 0, 0.127, 0, 0.414, 0.111, compact ? 0.634 : 0.983);
  for (const [z, r] of axles) {
    for (const s of sides) {
      round(g, rubber, s * 0.24, r, z, r, 0.107).rotation.z = Math.PI / 2;
      round(g, compact ? yellow : steel, s * 0.29, r, z, r * 0.547, 0.021).rotation.z = Math.PI / 2;
    }
  }
  if (!compact) {
    box(g, paint, 0, 0.21, 0.012, 0.534, 0.201, 1.051, 0.04);
    box(g, glass, 0, 0.431, 0.325, 0.493, 0.274, 0.392, 0.043);
    box(g, paint, 0, 0.452, 0.142, 0.498, 0.318, 0.048);
    box(g, paint, 0, 0.582, 0.324, 0.508, 0.069, 0.406, 0.034);
    box(g, rubber, 0, 0.215, 0.534, 0.139, 0.089, 0.026);
    for (const s of sides) {
      box(g, white, s * 0.161, 0.241, 0.536, 0.112, 0.067, 0.034);
      box(g, 0xb51729, s * 0.161, 0.232, -0.511, 0.102, 0.063, 0.035);
    }
  }
  round(g, rubber, 0, 0.616, compact ? -0.077 : 0.306, 0.068, 0.035, 1, 8);
  round(g, orange, 0, 0.659, compact ? -0.077 : 0.306, 0.054, 0.067, 0.78, 8);
  build(g, kit);
}
