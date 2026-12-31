// Temporary roadside jobs. The circular plot remains after pickup, so the
// player can still see where the next load will appear or erase the stop.
const white = 0xfff9eb,
  ink = 0x253650,
  grey = 0xc3cfda,
  blue = 0x2479cc,
  sky = 0x76daff,
  orange = 0xff7926,
  gold = 0xffc42c,
  red = 0xed3931,
  pink = 0xfe70a7,
  mint = 0x36bfad;
const sides = [-1, 1];

function autumn(g, { leaves, box, group }) {
  const colors = [orange, gold, 0xbc4b1b, red];
  leaves(g, 0xec7414, 0, 0.194, 0, 0.809, 0.31, 0.727, 1);
  for (let i = 0; i < 17; i++) {
    const piece = group(g, 0, 0, 0);
    piece.rotation.y = i * 2.4;
    const r = 0.422 - 0.02 * i;
    const leaf = group(piece, 0, 0.179 + i * 0.017, r);
    leaf.rotation.x = 0.5;
    const color = colors[i % 4];
    leaves(leaf, color, 0, 0, 0, 0.234, 0.085, 0.368);
    for (const s of sides)
      leaves(leaf, color, s * 0.082, 0, 0.01, 0.131, 0.071, 0.239).rotation.y = s * 0.87;
    box(leaf, 0xb95727, 0, 0.026, -0.084, 0.018, 0.019, 0.242);
  }
}

function snow(g, { leaves, box, round }) {
  const snowball = (x, y, z, size) => leaves(g, 0xf6fdff, x, y, z, size, size, size, 1);
  for (const s of sides) {
    snowball(s * 0.337, 0.233, -0.048, 0.443);
    snowball(s * 0.193, 0.201, 0.301, 0.353);
    box(g, 0x995435, s * 0.331, 0.548, 0, 0.383, 0.042, 0.046).rotation.z = s * 0.504;
  }
  snowball(0, 0.414, 0, 0.695);
  snowball(0, 0.871, 0, 0.501);
  round(g, red, 0, 0.686, 0, 0.258, 0.111);
  box(g, red, 0.146, 0.563, 0.259, 0.11, 0.337, 0.063).rotation.x = -0.24;
  for (const s of sides) leaves(g, ink, s * 0.097, 0.898, 0.225, 0.061, 0.071, 0.051);
  round(g, orange, 0, 0.835, 0.313, 0.057, 0.196, 0.095, 8).rotation.x = Math.PI / 2;
  round(g, blue, 0, 1.074, 0, 0.24, 0.093);
  round(g, blue, 0, 1.177, 0, 0.214, 0.143, 0.62);
  snowball(0, 1.269, 0, 0.162);
}

function breakdown(g, { box, round, group }) {
  const car = group(g, -0.027, 0.08, -0.127);
  car.rotation.y = Math.PI / 2;
  box(car, blue, 0, 0.193, 0, 0.437, 0.221, 0.842, 0.06);
  box(car, ink, 0, 0.345, -0.1, 0.407, 0.187, 0.486, 0.042);
  box(car, white, 0, 0.451, -0.099, 0.414, 0.073, 0.465, 0.034);
  box(car, white, 0, 0.359, -0.156, 0.419, 0.16, 0.034);
  for (const s of sides) {
    for (const end of sides) {
      round(car, ink, s * 0.198, 0.096, end * 0.267, 0.096, 0.084).rotation.z = Math.PI / 2;
      round(car, grey, s * 0.239, 0.096, end * 0.267, 0.053, 0.021).rotation.z = Math.PI / 2;
    }
    box(car, gold, s * 0.121, 0.215, 0.416, 0.086, 0.062, 0.038);
  }
  box(car, ink, 0, 0.306, 0.263, 0.337, 0.048, 0.207);
  box(car, blue, 0, 0.422, 0.22, 0.403, 0.042, 0.318).rotation.x = -1.033;
  // Reflective warning triangle in front of the propped hood.
  box(g, ink, 0.205, 0.125, 0.275, 0.441, 0.088, 0.142);
  box(g, red, 0.205, 0.195, 0.275, 0.43, 0.06, 0.066);
  for (const s of sides)
    box(g, red, 0.205 + s * 0.098, 0.355, 0.275, 0.062, 0.419, 0.066).rotation.z = s * 0.557;
}

function customers(g, { group, box, leaves, round }, variant) {
  for (const side of sides) {
    const person = group(g, side * 0.209, 0.08, -side * 0.069);
    person.rotation.y = -side * 0.145;
    const skin = side < 0 ? 0xb76945 : 0xffbe83;
    const coat = side < 0 ? mint : pink;
    if (side > 0) person.scale.setScalar(0.82);
    for (const s of sides) {
      box(person, ink, s * 0.072, 0.13, 0, 0.101, 0.189, 0.12);
      box(person, white, s * 0.072, 0.043, 0.027, 0.119, 0.086, 0.186, 0.034);
      const arm = group(person, s * 0.118, 0.379, 0);
      arm.rotation.z = s * (s === side ? 2.365 : 0.22);
      round(arm, coat, 0, -0.103, 0, 0.055, 0.22, 1, 8);
      leaves(arm, skin, 0, -0.221, 0, 0.13, 0.139, 0.137);
    }
    round(person, coat, 0, 0.315, 0, 0.149, 0.304, 0.759, 9);
    leaves(person, skin, 0, 0.612, 0, 0.383, 0.416, 0.377, 1);
    for (const s of sides) {
      leaves(person, ink, s * 0.069, 0.621, 0.171, 0.042, 0.054, 0.029);
      box(person, ink, s * 0.024, 0.547, 0.176, 0.055, 0.018, 0.017).rotation.z = s * 0.42;
    }
    if (side < 0) {
      round(person, gold, 0, 0.779, 0, 0.186, 0.106, 0.697, 10);
      box(person, gold, 0, 0.737, 0.143, 0.266, 0.031, 0.223);
    } else {
      leaves(person, 0x794329, 0, 0.716, -0.046, 0.391, 0.25, 0.399, 1);
      leaves(person, 0x794329, 0.109, 0.826, -0.052, 0.203, 0.205, 0.204, 1);
    }
  }
  // A scoop floats above the two customers. Tilt it towards the street
  // so its flavour stays visible from overhead and in the toy drawer.
  const flavor = [0xffce4d, 0xff5182, 0x39dca3][variant - 9];
  for (const [x, y, d] of [[0.203, 0.948, 0.099], [0.158, 1.064, 0.134]])
    leaves(g, white, x, y, 0.011, d, d, d, 1);
  const bubble = group(g, 0, 1.393, 0);
  bubble.rotation.x = -0.61;
  for (const x of [-0.208, 0.208, 0])
    leaves(bubble, white, x, 0, 0, 0.509, x ? 0.507 : 0.663, 0.196, 1);
  round(bubble, 0xcf7a37, 0, -0.113, 0.119, 0.02, 0.329, 7.7, 9);
  leaves(bubble, flavor, 0, 0.096, 0.161, 0.431, 0.406, 0.397, 1);
}

export function specialStop(g, variant, kit) {
  const build = variant >= 9 && variant <= 11 ? customers : [autumn, snow, breakdown][variant - 6];
  if (!build) throw new RangeError('Unknown destination: ' + variant);
  kit.round(g, 0xd7d5c6, 0, 0.04, 0, 0.622, 0.08, 1, 16);
  const load = kit.group(g, 0, 0, 0);
  load.name = 'load';
  build(load, kit, variant);
}

function garage(g, { box, round, leaves }) {
  box(g, white, -0.585, 0.76, -0.234, 1.117, 1.36, 1.398);
  box(g, ink, -0.585, 0.625, 0.466, 0.947, 1.08, 0.056);
  for (let i = 0; i < 5; i++)
    box(g, orange, -0.585, 0.198 + 0.199 * i, 0.502, 0.877, 0.182, 0.059);
  box(g, ink, -0.585, 0.79, 0.536, 0.68, 0.11, 0.021);
  box(g, ink, -1.144, 0.87, -0.213, 0.041, 0.462, 1.043);
  box(g, sky, -1.165, 0.886, -0.213, 0.037, 0.351, 0.971);
  // Drive-through wash, striped vertical brushes and foam on the roof.
  for (const s of sides) {
    const x = 0.552 + s * 0.429;
    box(g, blue, x, 0.734, -0.738, 0.14, 1.351, 0.203);
    round(g, ink, x, 0.739, 0.272, 0.06, 1.342);
    for (let i = 0; i < 7; i++)
      round(g, i % 2 ? sky : blue, x, 0.255 + i * 0.154, 0.272, 0.163, 0.154, 1, 10);
    box(g, white, x, 0.095, 0.742, 0.061, 0.029, 0.59);
  }
  box(g, grey, 0, 1.43, -0.214, 2.413, 0.127, 1.652);
  box(g, orange, 0, 1.536, -0.214, 2.451, 0.119, 1.691, 0.052);
  box(g, blue, 0.552, 1.323, 0.478, 1.189, 0.231, 0.231);
  for (let i = 0; i < 3; i++)
    leaves(g, i === 1 ? white : sky, 0.168 + i * 0.292, 1.631 + (i % 2) * 0.092, 0.092, 0.402, 0.428, 0.402, 1);
  round(g, ink, -0.626, 1.699, 0.078, 0.221, 0.224);
  round(g, gold, -0.626, 1.889, 0.078, 0.159, 0.226, 0.779);
}

function gelateria(g, { box, round, leaves }) {
  box(g, mint, 0, 0.701, -0.457, 2.223, 1.242, 0.924);
  box(g, ink, 0, 0.867, 0.017, 1.967, 0.762, 0.066);
  box(g, sky, 0, 0.846, 0.055, 1.864, 0.655, 0.027);
  box(g, white, 0, 0.358, 0.467, 1.968, 0.556, 0.572);
  box(g, pink, 0, 0.537, 0.473, 2.005, 0.085, 0.61);
  box(g, ink, 0, 0.652, 0.472, 1.876, 0.055, 0.502);
  for (let i = 0; i < 5; i++) {
    const flavor = [pink, gold, mint, 0x995435, white][i];
    leaves(g, flavor, -0.716 + i * 0.358, 0.684, 0.466, 0.326, 0.186, 0.427, 1);
  }
  box(g, white, 0, 1.323, -0.39, 2.358, 0.131, 1.205, 0.056);
  for (let i = -4; i <= 4; i++) {
    const color = i % 2 ? white : pink;
    box(g, color, i * 0.259, 1.262, 0.452, 0.259, 0.096, 0.864).rotation.x = 0.195;
    box(g, color, i * 0.259, 1.105, 0.859, 0.259, 0.197, 0.073);
  }
  // A sundae big enough to spot from the far side of the table.
  round(g, blue, 0, 1.425, -0.206, 0.32, 0.088);
  round(g, blue, 0, 1.559, -0.206, 0.116, 0.269);
  round(g, sky, 0, 1.793, -0.206, 0.206, 0.351, 2.681, 16);
  for (const s of sides) {
    leaves(g, s < 0 ? pink : gold, s * 0.231, 2.019, -0.206, 0.57, 0.568, 0.551, 1);
  }
  leaves(g, white, 0, 2.233, -0.17, 0.481, 0.491, 0.49, 1);
  leaves(g, red, 0, 2.505, -0.174, 0.223, 0.215, 0.223, 1);
  box(g, 0xd88c3e, 0.388, 2.229, -0.338, 0.103, 0.791, 0.099).rotation.z = -0.501;
}

export function specialDepot(g, variant, kit) {
  kit.box(g, 0xd7d5c6, 0, 0.04, 0, 2.54, 0.08, 2.24, 0.04);
  if (variant === 9) gelateria(g, kit);
  else if (variant >= 6 && variant <= 8) garage(g, kit);
  else throw new RangeError('Unknown station: ' + variant);
}
