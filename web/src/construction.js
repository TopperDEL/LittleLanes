// The crane's jib swings entirely above its own plot. The mast and the site
// supplies stay in the static batch when the turntable is lifted out.
const gold = 0xffc127,
  ochre = 0xe99311,
  white = 0xfff7df,
  red = 0xf13b27,
  blue = 0x2167c7,
  sky = 0x73c8ea,
  steel = 0x8394ae,
  ink = 0x263855;
const sides = [-1, 1];

function cone(g, x, z, { box, round }) {
  box(g, red, x, 0.109, z, 0.304, 0.055, 0.303);
  round(g, red, x, 0.282, z, 0.134, 0.299, 0.19, 8);
  round(g, white, x, 0.283, z, 0.102, 0.078, 0.713, 8);
}

function crane(g, kit) {
  const { group, box, round } = kit;
  box(g, steel, 0, 0.187, 0, 0.897, 0.213, 0.883, 0.048);
  box(g, gold, 0, 0.32, 0, 0.613, 0.104, 0.603);
  for (const s of sides) {
    for (const end of sides)
      box(g, gold, s * 0.167, 1.21, end * 0.167, 0.069, 1.809, 0.069);
    for (let i = 0; i < 5; i++) {
      const y = 0.531 + i * 0.342, angle = i % 2 ? 0.778 : -0.778;
      box(g, ochre, 0, y, s * 0.165, 0.043, 0.48, 0.044).rotation.z = angle;
      box(g, ochre, s * 0.166, y, 0, 0.044, 0.48, 0.043).rotation.x = angle;
    }
    cone(g, s * 0.99, 0.768, kit);
    // Two stacks of girders in the yard.
    for (let i = 0; i < 3; i++)
      box(g, i % 2 ? steel : blue, s * 0.851, 0.14 + i * 0.117, -0.273, 0.378, 0.116, 1.205);
    for (const end of sides)
      box(g, ink, s * 0.851, 0.252, -0.273 + end * 0.414, 0.393, 0.362, 0.053);
  }
  round(g, ink, 0, 2.101, 0, 0.291, 0.129, 1, 12);
  const jib = group(g, 0, 2.156, 0);
  jib.name = 'motor';
  // Operator cab and counterweight.
  box(jib, gold, 0, 0.086, 0, 0.837, 0.161, 0.567);
  box(jib, ink, 0.106, 0.313, 0, 0.478, 0.356, 0.463);
  box(jib, sky, 0.115, 0.33, 0, 0.487, 0.231, 0.477);
  for (const s of sides) box(jib, ink, 0.222, 0.331, s * 0.239, 0.039, 0.269, 0.032);
  box(jib, steel, -0.644, 0.274, 0, 0.371, 0.349, 0.441);
  for (const s of sides) box(jib, ink, -0.644 + s * 0.085, 0.265, 0, 0.059, 0.361, 0.451);
  // Twin lattice rails, red end caps and a mast-top warning light.
  box(jib, gold, 0.104, 0.477, 0, 1.944, 0.079, 0.455);
  box(jib, gold, 0.104, 0.705, 0, 1.944, 0.055, 0.37);
  for (const s of sides) {
    for (let i = 0; i < 9; i++)
      box(jib, ochre, -0.747 + i * 0.213, 0.59, s * 0.169, 0.052, 0.306, 0.049).rotation.z =
        i % 2 ? 0.803 : -0.803;
    box(jib, red, 0.104 + s * 0.918, 0.593, 0, 0.107, 0.257, 0.395);
  }
  round(jib, gold, 0, 0.816, 0, 0.119, 0.212, 0.471, 8);
  round(jib, red, 0, 0.973, 0, 0.068, 0.127, 0.821, 8);
  for (const s of sides) box(jib, ink, 0.864 + s * 0.061, -0.121, 0, 0.023, 1.163, 0.023);
  box(jib, red, 0.864, -0.705, 0, 0.251, 0.191, 0.146, 0.041);
  round(jib, white, 0.864, -0.704, 0, 0.053, 0.157).rotation.x = Math.PI / 2;
  // A short shank and a curved, open hook.
  box(jib, ink, 0.864, -0.853, 0, 0.05, 0.154, 0.06);
  for (let i = 0; i < 7; i++) {
    const angle = Math.PI / 2 + i * Math.PI / 4;
    box(jib, ink, 0.864 + 0.098 * Math.cos(angle), -1.02 + 0.098 * Math.sin(angle), 0,
      0.047, 0.096, 0.065).rotation.z = angle;
  }
}

function trailer(g, kit) {
  const { box, round } = kit;
  box(g, ink, 0, 0.393, -0.251, 1.927, 0.139, 0.941);
  for (const s of sides) {
    round(g, ink, 0.111, 0.259, -0.251 + s * 0.484, 0.179, 0.171).rotation.x = Math.PI / 2;
    round(g, steel, 0.111, 0.259, -0.251 + s * 0.577, 0.104, 0.044).rotation.x = Math.PI / 2;
    box(g, steel, s * 0.811, 0.217, -0.472, 0.097, 0.275, 0.161);
  }
  box(g, white, 0, 0.941, -0.248, 1.917, 0.984, 1.167);
  box(g, blue, 0, 0.511, -0.248, 1.934, 0.127, 1.187);
  box(g, blue, 0, 1.455, -0.248, 2.064, 0.143, 1.311, 0.064);
  for (const s of sides) {
    for (let i = 0; i < 4; i++)
      box(g, 0xe4dbbb, s * 0.959, 0.975, -0.707 + i * 0.302, 0.031, 0.816, 0.048);
    box(g, blue, -0.391, 0.997, -0.248 + s * 0.587, 0.81, 0.53, 0.067);
    box(g, sky, -0.391, 0.999, -0.248 + s * 0.624, 0.723, 0.441, 0.027);
    box(g, white, -0.391, 0.994, -0.248 + s * 0.639, 0.049, 0.452, 0.017);
  }
  box(g, blue, 0.463, 0.92, 0.345, 0.547, 0.926, 0.074);
  box(g, gold, 0.463, 0.907, 0.389, 0.467, 0.859, 0.04);
  box(g, sky, 0.463, 1.133, 0.415, 0.329, 0.277, 0.025);
  box(g, ink, 0.612, 0.88, 0.419, 0.108, 0.039, 0.049);
  for (let i = 0; i < 3; i++)
    box(g, steel, 0.463, 0.146 + 0.129 * i, 0.884 - 0.179 * i, 0.617, 0.125, 0.202);
  // A toolbox and a worker's hard hat on the roof.
  box(g, red, -0.442, 0.208, 0.694, 0.527, 0.251, 0.301, 0.043);
  box(g, ink, -0.442, 0.321, 0.694, 0.534, 0.064, 0.303);
  box(g, white, -0.442, 0.287, 0.846, 0.093, 0.09, 0.028);
  round(g, gold, -0.212, 1.558, -0.177, 0.493, 0.081, 1, 16);
  round(g, gold, -0.212, 1.699, -0.219, 0.39, 0.265, 0.684, 12);
  box(g, ochre, -0.212, 1.822, -0.22, 0.116, 0.085, 0.552, 0.039);
  cone(g, -1.017, 0.74, kit);
}

export function construction(g, variant, kit) {
  kit.box(g, 0xd8c49b, 0, 0.04, 0, 2.54, 0.08, 2.24, 0.04);
  if (variant === 0) crane(g, kit);
  else if (variant === 1) trailer(g, kit);
  else throw new RangeError('Unknown construction toy: ' + variant);
}
