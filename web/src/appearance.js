// Pick a look once per actor, independently of position, animation and game
// randomness. All eight hair silhouettes occur with every complexion.
const tones = [
  [0xf3b786, 0xd88759], [0x6a3829, 0x844535], [0xffe1c8, 0xf2a88f], [0xa65f3e, 0xc07153],
  [0xe69d61, 0xca7247], [0x48251f, 0x67372b], [0xfbcda9, 0xe89977], [0x85482e, 0x9e553c],
];
const styles = ['crop', 'bob', 'bun', 'curls', 'pony', 'waves', 'quiff', 'braids'];
const hair = [0x553022, 0xc7662e, 0xe7b458, 0x272132, 0x804025, 0x393133, 0xc8c0b8, 0x613688];
const colours = [
  0x227bd7, 0xf68b21, 0x008c8b, 0xdd3968, 0x8e51c8, 0x50983d, 0xcd3529, 0x409ed2,
  0xe76794, 0x00795e, 0x5355bd, 0xfabf20, 0x2d456d, 0x6fb8a4, 0x944653, 0xce51bf,
];
const looks = Array.from({ length: 256 }, (_, index) => {
  const block = (index >> 3) & 7, group = index >> 6;
  const tone = (index + 3 * block + group) & 7;
  const [skin, nose] = tones[tone];
  const shirt = (3 * tone + 2 * block + 5 * group) & 15;
  return {
    index, skin, nose, hair: hair[(tone * 5 + block * 3 + group) & 7],
    style: styles[(tone * 3 + block + 2 * group) & 7],
    shirt: colours[shirt], accent: colours[(shirt + 5 + block) & 15],
    glasses: (tone + block + group) % 4 === 1,
  };
});

export function appearance(seed = 0) {
  return looks[seed & 255];
}

// Face centre and dimensions match the head's leaves() call. A hat keeps
// the crown flat while the sides and back still show the hairstyle.
export function addHair(g, { leaves }, look, x, y, z, width, height, depth, hat = false) {
  const lock = (dx, dy, dz, w, h, d, colour = look.hair) =>
    leaves(g, colour, x + width * dx, y + height * dy, z + depth * dz, width * w, height * h, depth * d, 1);
  const { style } = look;
  lock(0, 0.045, -0.183, 1.025, 0.871, 0.746);
  if (!hat) {
    lock(0, 0.305, -0.04, 1.02, 0.528, 0.97);
    lock(-0.2, 0.31, 0.286, 0.575, 0.247, 0.277).rotation.z = 0.36;
  }
  if (style === 'crop') return;
  if (style === 'bun' || style === 'pony') {
    const bun = style === 'bun';
    lock(0, bun ? 0.17 : -0.14, -0.52, 0.38, 0.295, 0.261, look.accent);
    lock(0, bun ? 0.29 : -0.396, -0.626, bun ? 0.58 : 0.386, bun ? 0.56 : 0.774, 0.419);
    return;
  }
  if (style === 'quiff') {
    lock(0, hat ? -0.26 : 0.471, hat ? -0.388 : 0.268, 0.8, 0.442, 0.514).rotation.z = -0.3;
    return;
  }
  for (const side of [-1, 1]) {
    const sx = side * 0.429;
    if (style === 'curls') {
      for (let i = 0; i < 3; i++)
        lock(sx, 0.083 - i * 0.115, 0.118 - i * 0.23, 0.358, 0.388, 0.416);
      if (!hat) lock(side * 0.272, 0.394, 0.133, 0.526, 0.489, 0.633);
    } else if (style === 'braids') {
      for (let i = 0; i < 4; i++)
        lock(sx + side * (i % 2) * 0.04, -0.127 - 0.156 * i, -0.099, 0.24, 0.252, 0.265);
      lock(sx, -0.688, -0.099, 0.196, 0.112, 0.224, look.accent);
    } else {
      lock(sx, -0.147, -0.046, 0.288, 0.748, 0.584);
      if (style === 'waves') lock(sx, -0.428, -0.252, 0.393, 0.639, 0.641).rotation.z = side * 0.23;
    }
  }
}

export function addGlasses(g, { box }, look, x, y, z, width) {
  if (!look.glasses) return;
  const rim = (dx, dy, w, h) => box(g, 0x263346, x + dx * width, y + dy * width, z,
    w * width, h * width, 0.04 * width);
  rim(0, 0, 0.09, 0.041);
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    rim(side * 0.198, end * 0.139, 0.356, 0.039);
    rim(side * 0.198 + end * 0.159, 0, 0.039, 0.275);
  }
}
