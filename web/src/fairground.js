// One moving assembly per ride. Each Ferris wheel cabin hangs from its own pin.
const cream = 0xfff1ca,
  gold = 0xffb722,
  red = 0xeb3840,
  blue = 0x2858ad,
  teal = 0x08b5ad,
  violet = 0x9256cf,
  ink = 0x243658;
const sides = [-1, 1];
const colours = [red, teal, gold, violet];

function wheel(g, { box, round, group }) {
  const y = 1.86, radius = 1.24;
  const rotor = group(g, 0, y, 0);
  rotor.name = 'motor';
  for (const s of sides) {
    for (const foot of sides) {
      box(g, blue, foot * 0.361, 0.99, s * 0.392, 0.108, 1.907, 0.093).rotation.z = foot * 0.394;
      box(g, gold, foot * 0.719, 0.186, s * 0.392, 0.261, 0.17, 0.243);
    }
    round(g, red, 0, y, s * 0.445, 0.236, 0.099).rotation.x = Math.PI / 2;
    round(g, gold, 0, y, s * 0.503, 0.158, 0.067).rotation.x = Math.PI / 2;
  }
  round(g, blue, 0, y, 0, 0.134, 0.792).rotation.x = Math.PI / 2;

  for (let i = 0; i < 16; i++) {
    const angle = (i * Math.PI) / 8;
    const rim = group(rotor, 0, 0, 0);
    rim.rotation.z = angle + Math.PI / 16;
    for (const s of sides) {
      box(rim, red, 0, radius * Math.cos(Math.PI / 16), s * 0.242, 0.502, 0.072, 0.067);
      box(rim, gold, 0, 1.216, s * 0.284, 0.081, 0.08, 0.036);
    }
    if (i % 2) continue;
    const spoke = group(rotor, 0, 0, 0);
    spoke.rotation.z = angle;
    for (const s of sides) {
      box(spoke, blue, 0, radius / 2, s * 0.242, 0.048, radius, 0.043);
      box(spoke, gold, -0.239, 0.577, s * 0.242, 0.527, 0.039, 0.059).rotation.z = Math.PI / 8;
    }
    round(spoke, cream, 0, radius, 0, 0.044, 0.603, 1, 8).rotation.x = Math.PI / 2;

    const cabin = group(rotor, -radius * Math.sin(angle), radius * Math.cos(angle), 0);
    cabin.name = 'gondola';
    const paint = colours[(i / 2) % colours.length];
    box(cabin, paint, 0, -0.317, 0, 0.424, 0.158, 0.356, 0.064);
    box(cabin, cream, 0, -0.254, 0, 0.431, 0.054, 0.363);
    box(cabin, paint, 0, -0.055, 0, 0.407, 0.067, 0.349);
    for (const s of sides)
      box(cabin, gold, s * 0.159, -0.167, 0, 0.031, 0.202, 0.21);
  }
}

function horse(g, accent, { box, leaves }) {
  const coat = 0xffefcd, mane = 0x963c2b;
  leaves(g, coat, 0, 0, 0, 0.646, 0.322, 0.261, 1);
  box(g, accent, -0.027, 0.084, 0, 0.243, 0.146, 0.277);
  leaves(g, mane, -0.339, -0.058, 0, 0.155, 0.382, 0.113).rotation.z = -0.554;
  leaves(g, mane, 0.149, 0.188, 0, 0.216, 0.325, 0.179).rotation.z = -0.392;
  box(g, coat, 0.219, 0.151, 0, 0.145, 0.323, 0.147).rotation.z = -0.362;
  box(g, coat, 0.324, 0.289, 0, 0.29, 0.176, 0.173, 0.063).rotation.z = -0.25;
  box(g, accent, 0.405, 0.27, 0, 0.046, 0.184, 0.18).rotation.z = -0.25;
  for (const s of sides) {
    box(g, coat, 0.222, 0.392, s * 0.047, 0.049, 0.102, 0.047).rotation.z = 0.19;
    box(g, ink, 0.296, 0.317, s * 0.086, 0.036, 0.039, 0.017);
    for (const end of sides) {
      const step = end * 0.067 + s * 0.033;
      box(g, coat, end * 0.166 + step / 2, -0.175, s * 0.063, 0.054, 0.261, 0.06).rotation.z =
        Math.atan2(step, 0.261);
      box(g, ink, end * 0.166 + step, -0.305, s * 0.063, 0.086, 0.066, 0.067);
    }
  }
}

function carousel(g, parts) {
  const { group, round, leaves } = parts;
  const rotor = group(g, 0, 0.185, 0);
  rotor.name = 'motor';
  round(rotor, 0xed9965, 0, 0, 0, 1.445, 0.115, 1, 24);
  round(g, teal, 0, 1.012, 0, 0.33, 1.541);
  for (const y of [0.372, 1.574]) round(g, gold, 0, y, 0, 0.397, 0.146);
  for (let i = 0; i < 6; i++) {
    const mount = group(rotor, 0, 0, 0);
    mount.rotation.y = (i * Math.PI) / 3;
    round(mount, gold, 0, 0.821, 1.013, 0.029, 1.548, 1, 8);
    horse(group(mount, 0, i % 2 ? 0.887 : 0.62, 1.013), colours[i % colours.length], parts);
  }
  // Layered canvas roof with a scalloped edge and a gold finial.
  round(g, gold, 0, 1.816, 0, 1.547, 0.099, 1, 24);
  for (let i = 0; i < 16; i++) {
    const trim = group(g, 0, 1.787, 0);
    trim.rotation.y = (i * Math.PI) / 8;
    leaves(trim, i % 2 ? cream : red, 0, -0.063, 1.475, 0.655, 0.271, 0.219, 1);
  }
  for (let i = 0; i < 5; i++) {
    const r = 1.572 - i * 0.284;
    round(g, i % 2 ? cream : red, 0, 1.925 + i * 0.13, 0, r, 0.135, (r - 0.284) / r, 24);
  }
  leaves(g, gold, 0, 2.602, 0, 0.328, 0.347, 0.328, 1);
}

// Curved handle in the XY plane. The two ends tuck into the cup wall.
function handle(g, { box }, x, y, size) {
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.734;
    box(g, cream, x + size * Math.cos(a), y + size * Math.sin(a), 0,
      0.063, size * 0.871, 0.077).rotation.z = a;
  }
}

function teacups(g, parts) {
  const { round, group, leaves } = parts;
  const rotor = group(g, 0, 0.18, 0);
  rotor.name = 'motor';
  round(rotor, violet, 0, 0, 0, 1.548, 0.114, 1, 24);
  round(rotor, 0xffd57b, 0, 0.059, 0, 1.461, 0.031, 1, 24);
  for (let i = 0; i < 4; i++) {
    const table = group(rotor, 0, 0, 0);
    table.rotation.y = Math.PI / 4 + (i * Math.PI) / 2;
    const cup = group(table, 0.955, 0, 0);
    cup.rotation.y = Math.PI / 4;
    round(cup, cream, 0, 0.104, 0, 0.454, 0.061, 1.09);
    round(cup, colours[i], 0, 0.342, 0, 0.268, 0.422, 1.535);
    round(cup, cream, 0, 0.568, 0, 0.423, 0.057);
    round(cup, 0x924428, 0, 0.599, 0, 0.357, 0.017);
    handle(cup, parts, 0.336, 0.363, 0.155);
    for (const s of sides)
      leaves(cup, cream, 0, 0.393, s * 0.367, 0.152, 0.148, 0.044).rotation.x = s * 0.329;
  }
  // A fixed teapot stands above the four revolving cups.
  round(g, teal, 0, 0.433, 0, 0.271, 0.353);
  leaves(g, teal, 0, 0.885, 0, 0.845, 0.798, 0.845, 1);
  round(g, cream, 0, 1.221, 0, 0.354, 0.138, 0.62);
  leaves(g, gold, 0, 1.342, 0, 0.226, 0.203, 0.226, 1);
  round(g, teal, -0.454, 1.024, 0, 0.147, 0.502, 0.64).rotation.z = 0.805;
  round(g, cream, -0.633, 1.218, 0, 0.106, 0.116, 1.231).rotation.z = 0.382;
  handle(g, parts, 0.289, 0.936, 0.23);
}

const rides = [wheel, carousel, teacups];

export function ride(g, variant, parts) {
  parts.round(g, blue, 0, 0.065, 0, 1.581, 0.13, 1, 24);
  parts.round(g, gold, 0, 0.094, 0, 1.606, 0.047, 1, 24);
  rides[variant](g, parts);
}
