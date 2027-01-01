// The same plots become an orchard and a small seasonal market once the snow melts.
const wood = 0xb35c2f, bark = 0x75392c, cream = 0xfff3d9, mint = 0x14ac98;
const ink = 0x253858, berry = 0xea3836, gold = 0xffbb27, orange = 0xff791c;
const sides = [-1, 1];
export const ground = { spring: 0x97d95b, summer: 0x74bb47, autumn: 0xdfaa4f, winter: 0xfffcf4 };

function blossom(g, { leaves }, color) {
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 0.4;
    leaves(g, color, 0.115 * Math.sin(a), 0.115 * Math.cos(a), 0, 0.178, 0.192, 0.116);
  }
  leaves(g, gold, 0, 0, 0.035, 0.156, 0.156, 0.127, 1);
}

export function orchard(g, kit, season) {
  const { leaves, round, group } = kit;
  const spring = season === 'spring', autumn = season === 'autumn';
  const base = autumn ? 0xf47521 : spring ? 0xff83a4 : 0x319954;
  const light = autumn ? gold : spring ? 0xffb7cb : 0x80cc43;
  round(g, ground[season], 0, 0.056, 0, 1.041, 0.112, 0.96, 16);
  round(g, bark, 0, 0.774, 0, 0.222, 1.526, 0.642, 9);
  leaves(g, base, 0, 1.923, 0, 1.986, 1.921, 1.986, 2);
  leaves(g, light, -0.21, 2.343, -0.183, 1.601, 1.368, 1.542, 1);
  for (const s of sides) {
    const top = group(g, -0.143 + s * 0.477, 2.757, 0.298);
    top.rotation.x = -0.833;
    if (spring) blossom(top, kit, cream);
    else if (!autumn) leaves(top, berry, 0, 0, 0, 0.303, 0.303, 0.303, 1);
  }
  for (let i = 0; i < 8; i++) {
    const bough = group(g, 0, 0, 0);
    bough.rotation.y = Math.PI * i / 4;
    const h = 1.712 + (i % 2) * 0.371;
    const tip = group(bough, 0, h, 0.715);
    round(bough, wood, 0, 0.93, 0.262, 0.09, 0.92, 0.767, 6).rotation.x = 0.752;
    leaves(tip, i % 2 ? light : base, 0, 0, 0, 0.779, 0.831, 0.713, 1);
    if (autumn) {
      leaves(bough, i % 2 ? berry : orange, 0, 0.125, 0.813, 0.164, 0.045, 0.315).rotation.y = 0.61;
    } else if (spring) {
      const flower = group(tip, 0, 0.095, 0.344);
      flower.rotation.x = -0.46;
      blossom(flower, kit, cream);
    } else {
      leaves(tip, berry, 0, -0.148, 0.299, 0.288, 0.28, 0.291, 1);
      leaves(tip, 0x96ed49, 0.064, 0, 0.352, 0.176, 0.095, 0.086).rotation.z = 0.63;
    }
  }
}

function pumpkin(g, { round, leaves }, color) {
  for (let i = 0; i < 7; i++) {
    const a = i * Math.PI * 2 / 7;
    leaves(g, color, 0.181 * Math.sin(a), 0.237, 0.181 * Math.cos(a), 0.337, 0.498, 0.337, 1);
  }
  round(g, 0x397541, 0, 0.483, 0, 0.053, 0.206, 0.66, 6).rotation.z = -0.36;
  leaves(g, 0x6bb442, -0.062, 0.482, 0.061, 0.203, 0.064, 0.131).rotation.z = -0.3;
}

export function cart(g, kit, season) {
  const { box, round, leaves, group } = kit;
  const spring = season === 'spring', trim = spring ? mint : 0xb64623;
  // Four wheels, a planked counter and a striped canvas awning.
  for (const s of sides) {
    for (const x of [-0.62, 0.62]) {
      round(g, ink, x, 0.273, s * 0.493, 0.273, 0.123).rotation.x = Math.PI / 2;
      round(g, gold, x, 0.273, s * 0.562, 0.144, 0.045).rotation.x = Math.PI / 2;
    }
    box(g, wood, s * 0.839, 1.276, -0.345, 0.078, 1.802, 0.078);
  }
  box(g, trim, 0, 0.468, 0, 1.757, 0.463, 0.901, 0.047);
  box(g, gold, 0, 0.705, 0, 1.91, 0.098, 1.061, 0.031);
  for (let i = -4; i <= 4; i++) {
    const color = i % 2 ? cream : trim;
    box(g, color, i * 0.219, 2.145, -0.364, 0.219, 0.087, 0.817).rotation.x = 0.185;
    box(g, color, i * 0.219, 2.012, 0.033, 0.219, 0.164, 0.067);
  }
  if (spring) {
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.34, z = i % 2 ? 0.035 : 0.264, y = i % 2 ? 1.451 : 1.267;
      round(g, 0xde7043, x, 0.877, z, 0.114, 0.244, 1.35, 8);
      round(g, 0x367432, x, (y + 0.98) / 2, z, 0.025, y - 0.98, 1, 6);
      leaves(g, 0x74be41, x - 0.057, 1.082, z, 0.185, 0.096, 0.106).rotation.z = -0.47;
      const flower = group(g, x, y, z);
      flower.rotation.x = -0.456;
      blossom(flower, kit, [cream, 0xff78a4, 0xaf82fd, 0xff78a4, cream][i + 2]);
    }
  } else {
    for (const s of sides) {
      const side = group(g, s * 0.591, 0.754, 0.14);
      side.scale.setScalar(0.718);
      pumpkin(side, kit, s > 0 ? gold : 0xed5718);
    }
    const centre = group(g, 0, 0.754, 0.015);
    centre.scale.setScalar(1.271);
    pumpkin(centre, kit, orange);
  }
}

export function grill(g, { box, round, leaves, group }) {
  // A red kettle barbecue with the lid tipped up behind the hot grate.
  round(g, 0xf4cf91, 0, 0.047, 0, 1.172, 0.094, 0.938, 16);
  for (const s of sides) {
    for (const z of sides)
      round(g, ink, s * 0.274, 0.421, z * 0.244, 0.049, 0.662, 1, 7);
    box(g, wood, s * 0.808, 0.89, 0, 0.49, 0.088, 0.663);
    round(g, s > 0 ? berry : gold, s * 0.847, 1.095, 0, 0.11, 0.321, 0.946);
    round(g, cream, s * 0.847, 1.302, 0, 0.071, 0.11, 0.293);
  }
  round(g, ink, 0, 0.32, 0, 0.469, 0.053);
  round(g, berry, 0, 0.801, 0, 0.389, 0.414, 1.613, 18);
  round(g, ink, 0, 1.024, 0, 0.647, 0.085, 1, 18);
  round(g, orange, 0, 1.073, 0, 0.549, 0.032, 1, 18);
  for (let i = -4; i <= 4; i++)
    box(g, ink, i * 0.128, 1.105, 0, 0.061, 0.053, 2 * Math.sqrt(0.36 - (i * 0.128) ** 2));
  for (let i = -1; i <= 1; i++) {
    leaves(g, 0xc36a2b, 0, 1.201, i * 0.216, 0.747, 0.151, 0.161, 1);
    for (const s of sides)
      box(g, bark, s * 0.102, 1.269, i * 0.216, 0.034, 0.019, 0.109).rotation.y = 0.46;
  }
  const lid = group(g, 0, 1.621, -0.648);
  lid.rotation.x = -1.392;
  leaves(lid, berry, 0, 0, 0, 1.314, 0.607, 1.314, 2);
  round(lid, ink, 0, -0.145, 0, 0.622, 0.356, 0.98, 18);
  box(lid, ink, 0, 0.316, 0, 0.381, 0.138, 0.115, 0.039);
}
