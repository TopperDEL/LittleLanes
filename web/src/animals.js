// Farm toys face +Z, with the soles of the feet on the ground. All details
// use solid colours so that the landscape can batch the whole herd.
const milk = 0xfff9e9, ink = 0x20243c, pink = 0xff9498, rose = 0xc3465f;
const sides = [-1, 1];

export function animal(g, variant, { box, round, group, leaves }) {
  // Keep the joint axes neutral. The toy's sculpted head tilt belongs to
  // the mesh beneath the neck, so a nod always lowers the muzzle.
  function joint(parent, name, x, y, z) {
    const node = group(parent, x, y, z);
    node.name = name;
    return node;
  }
  function earBase(head, side, x, y, z, tilt = 0, rise = 0) {
    const hinge = joint(head.parent, side < 0 ? 'earL' : 'earR', side * x, y, z);
    hinge.position.applyQuaternion(head.quaternion).add(head.position);
    const ear = group(hinge, 0, 0, 0);
    ear.quaternion.copy(head.quaternion);
    // On upright ears, move the hinge down the sloping ear to its base.
    ear.rotateZ(tilt).translateY(rise);
    hinge.position.sub(ear.position);
    return ear;
  }
  function oval(parent, color, x, y, z, w, h, d) {
    return leaves(parent, color, x, y, z, w, h, d, 1);
  }
  function eyes(head, x, y, z, dark = false) {
    for (const side of sides) {
      const at = x * side;
      if (dark) oval(head, milk, at, y, z - 0.015, 0.094, 0.11, 0.053);
      oval(head, ink, at, y, z, 0.065, 0.079, 0.048);
      leaves(head, 0xffffff, at - 0.01, y + 0.016, z + 0.02, 0.023, 0.023, 0.013);
    }
  }
  function muzzle(head, skin, dots, y, z, w) {
    oval(head, skin, 0, y, z, w, 0.181, 0.158);
    for (const side of sides) leaves(head, dots, side * w * 0.2, y + 0.014, z + 0.071, 0.039, 0.047, 0.021);
  }
  function legs(coat, feet, width, length, height, r, socks = false) {
    for (const side of sides) {
      for (const end of sides) {
        const name = (end > 0 ? 'fore' : 'hind') + (side < 0 ? 'L' : 'R');
        const leg = joint(g, name, side * width, height, end * length - 0.08);
        round(leg, coat, 0, 0.04 - height / 2, 0, r, height - 0.06, 1.15, 8);
        round(leg, feet, 0, 0.047 - height, 0, r * 1.13, 0.094, 0.95, 8);
        if (socks && end > 0) round(leg, milk, 0, 0.14 - height, 0, 0.078, 0.102, 1, 8);
      }
    }
  }

  if (variant === 0) {
    // Dairy cow, with a heart-shaped pair of spots and a brass bell.
    const charcoal = 0x35384c;
    legs(milk, charcoal, 0.186, 0.293, 0.42, 0.083);
    box(g, milk, 0, 0.498, -0.08, 0.627, 0.536, 0.963, 0.204);
    for (const s of sides) {
      oval(g, charcoal, s * 0.295, 0.492, -0.198, 0.085, 0.306, 0.244).rotation.x = 0.45;
      oval(g, charcoal, s * 0.298, 0.531, -0.081, 0.084, 0.247, 0.192).rotation.x = -0.49;
    }
    oval(g, charcoal, -0.069, 0.744, -0.295, 0.369, 0.098, 0.238);
    const tail = joint(g, 'tail', 0, 0.574, -0.515);
    round(tail, milk, 0, -0.191, -0.047, 0.032, 0.393, 1, 7).rotation.x = 0.24;
    leaves(tail, charcoal, 0, -0.381, -0.091, 0.106, 0.174, 0.102);
    box(g, 0xee4531, 0, 0.586, 0.34, 0.436, 0.11, 0.277, 0.05);
    round(g, 0xffb820, 0, 0.46, 0.489, 0.088, 0.147, 0.51, 9);
    const neck = joint(g, 'head', 0, 0.664, 0.29);
    const head = group(neck, 0, 0.128, 0.126);
    head.rotation.z = -0.08;
    box(head, milk, 0, 0, 0, 0.534, 0.459, 0.453, 0.161);
    for (const s of sides) {
      const ear = earBase(head, s, 0.212, 0.074, 0);
      oval(ear, charcoal, s * 0.101, 0.03, 0, 0.264, 0.136, 0.144).rotation.z = s * 0.29;
      round(head, 0xffc463, s * 0.182, 0.228, -0.028, 0.071, 0.188, 0.12, 8).rotation.z = -s * 0.41;
    }
    oval(head, charcoal, 0.127, 0.078, 0.207, 0.204, 0.245, 0.053);
    eyes(head, 0.123, 0.044, 0.236, true);
    muzzle(head, pink, rose, -0.121, 0.231, 0.452);
  } else if (variant === 1) {
    // Chestnut pony with a white blaze, socks and a swept mane.
    const chestnut = 0xbf612f, mane = 0x572e2a;
    legs(chestnut, mane, 0.158, 0.297, 0.548, 0.071, true);
    oval(g, chestnut, 0, 0.58, -0.098, 0.589, 0.547, 1.095);
    const tail = joint(g, 'tail', 0, 0.64, -0.558);
    oval(tail, mane, 0, -0.216, -0.083, 0.161, 0.544, 0.159).rotation.x = 0.369;
    const neck = joint(g, 'head', 0, 0.645, 0.203);
    oval(neck, chestnut, 0, 0.171, 0.08, 0.36, 0.708, 0.423).rotation.x = 0.384;
    oval(neck, mane, 0, 0.319, -0.051, 0.189, 0.617, 0.217).rotation.x = 0.434;
    const head = group(neck, 0, 0.456, 0.235);
    head.rotation.x = 0.471;
    oval(head, chestnut, 0, 0, 0, 0.454, 0.429, 0.541);
    oval(head, chestnut, 0, -0.024, 0.174, 0.334, 0.281, 0.457);
    for (const s of sides) {
      const ear = earBase(head, s, 0.11, 0.113, -0.095);
      oval(ear, chestnut, s * 0.021, 0.087, 0, 0.113, 0.247, 0.116).rotation.z = -s * 0.238;
    }
    oval(head, milk, 0, 0.131, 0.215, 0.087, 0.086, 0.368).rotation.x = 0.417;
    oval(head, mane, -0.058, 0.186, 0.061, 0.232, 0.139, 0.367).rotation.z = 0.429;
    eyes(head, 0.149, 0.051, 0.195);
    muzzle(head, 0xf1ba82, mane, -0.046, 0.371, 0.375);
  } else if (variant === 2) {
    // Dark-faced lamb with a scalloped fleece.
    const wool = 0xffefcb, face = 0x494257;
    legs(face, ink, 0.157, 0.231, 0.364, 0.061);
    oval(g, wool, 0, 0.438, -0.075, 0.666, 0.572, 0.842);
    for (const z of [-0.31, -0.075, 0.16]) {
      for (const s of sides) oval(g, wool, s * 0.205, 0.48, z, 0.354, 0.439, 0.369);
      oval(g, milk, 0, 0.632, z, 0.413, 0.29, 0.355);
    }
    const tail = joint(g, 'tail', 0, 0.437, -0.417);
    oval(tail, milk, 0, 0, -0.075, 0.212, 0.212, 0.212);
    const neck = joint(g, 'head', 0, 0.495, 0.219);
    const head = group(neck, 0, 0.074, 0.129);
    head.rotation.z = 0.129;
    oval(head, face, 0, 0, 0, 0.435, 0.462, 0.377);
    for (const s of sides) {
      const ear = earBase(head, s, 0.169, 0.122, 0);
      oval(ear, face, s * 0.096, -0.043, 0, 0.282, 0.119, 0.148).rotation.z = -s * 0.424;
      oval(head, milk, s * 0.129, 0.166, 0.025, 0.218, 0.213, 0.27);
    }
    oval(head, milk, 0, 0.2, 0.058, 0.22, 0.211, 0.27);
    eyes(head, 0.093, 0, 0.164, true);
    leaves(head, pink, 0, -0.083, 0.185, 0.098, 0.064, 0.059);
  } else if (variant === 3) {
    // Piglet with an upturned snout and a curled tail.
    const blush = 0xffa6ac;
    legs(blush, 0xab485b, 0.153, 0.217, 0.288, 0.062);
    oval(g, blush, 0, 0.399, -0.066, 0.666, 0.582, 0.873);
    const root = joint(g, 'tail', 0, 0.462, -0.467);
    const tail = group(root, 0, 0, -0.075);
    tail.rotation.y = Math.PI / 2;
    for (let i = 0; i < 7; i++) {
      const arc = i * Math.PI / 4;
      box(tail, rose, Math.cos(arc) * 0.075, Math.sin(arc) * 0.075, 0, 0.032, 0.071, 0.032).rotation.z = arc;
    }
    const neck = joint(g, 'head', 0, 0.427, 0.179);
    const head = group(neck, 0, 0.051, 0.129);
    oval(head, blush, 0, 0, 0, 0.563, 0.495, 0.451);
    for (const s of sides) {
      const ear = earBase(head, s, 0.171, 0.192, 0, -s * 0.362, 0.066);
      round(ear, pink, 0, 0, 0, 0.111, 0.261, 0.078, 6);
      leaves(ear, rose, 0, 0.012, 0.05, 0.073, 0.156, 0.043).rotation.x = -0.369;
    }
    eyes(head, 0.128, 0.048, 0.194);
    muzzle(head, 0xff748c, 0x9f314a, -0.047, 0.222, 0.276);
  } else if (variant === 4) {
    // Floppy-eared farm dog, with a red collar and a gold tag.
    const caramel = 0xe89939, cocoa = 0x883d27;
    legs(caramel, milk, 0.122, 0.204, 0.302, 0.061);
    oval(g, caramel, 0, 0.362, -0.06, 0.438, 0.418, 0.735);
    const tail = joint(g, 'tail', 0, 0.34, -0.355);
    oval(tail, caramel, 0, 0.147, -0.101, 0.123, 0.41, 0.128).rotation.x = -0.605;
    oval(tail, milk, 0, 0.298, -0.203, 0.12, 0.157, 0.119).rotation.x = -0.605;
    round(g, 0xe63232, 0, 0.448, 0.227, 0.19, 0.085);
    round(g, 0xffc32a, 0, 0.384, 0.417, 0.053, 0.035).rotation.x = Math.PI / 2;
    const neck = joint(g, 'head', 0, 0.483, 0.189);
    const head = group(neck, 0, 0.2, 0.09);
    head.rotation.z = 0.143;
    box(head, caramel, 0, 0, 0, 0.472, 0.441, 0.438, 0.162);
    for (const s of sides) {
      const ear = earBase(head, s, 0.203, 0.122, -0.05);
      oval(ear, cocoa, s * 0.039, -0.147, 0, 0.173, 0.428, 0.272).rotation.z = s * 0.26;
    }
    eyes(head, 0.106, 0.041, 0.221);
    oval(head, 0xf3536e, 0, -0.181, 0.251, 0.086, 0.137, 0.052);
    oval(head, milk, 0, -0.077, 0.215, 0.278, 0.184, 0.196);
    oval(head, ink, 0, -0.032, 0.304, 0.126, 0.088, 0.072);
  } else if (variant === 5) {
    // Sitting rabbit, pink ear linings and a cotton tail.
    const coat = 0xc4cee3;
    oval(g, coat, 0, 0.279, -0.056, 0.402, 0.546, 0.436);
    oval(g, milk, 0, 0.25, 0.083, 0.285, 0.343, 0.211);
    const tail = joint(g, 'tail', 0, 0.151, -0.209);
    oval(tail, milk, 0, 0, -0.069, 0.191, 0.181, 0.191);
    const neck = joint(g, 'head', 0, 0.423, 0.029);
    const head = group(neck, 0, 0.162, 0.047);
    oval(head, coat, 0, 0, 0, 0.472, 0.422, 0.418);
    for (const s of sides) {
      const hind = joint(g, s < 0 ? 'hindL' : 'hindR', s * 0.136, 0.238, -0.069);
      oval(hind, coat, 0, -0.093, 0, 0.226, 0.287, 0.32);
      oval(hind, milk, -s * 0.003, -0.179, 0.136, 0.151, 0.118, 0.293);
      const fore = joint(g, s < 0 ? 'foreL' : 'foreR', s * 0.127, 0.375, 0.13);
      oval(fore, coat, -s * 0.029, -0.076, 0, 0.104, 0.209, 0.114).rotation.z = -s * 0.365;
      const ear = earBase(head, s, 0.127, 0.291, -0.035, s === 1 ? -0.178 : 0.421, 0.148);
      oval(ear, coat, 0, 0, 0, 0.151, 0.486, 0.119);
      oval(ear, pink, 0, 0, 0.039, 0.09, 0.386, 0.054);
      oval(head, milk, s * 0.047, -0.066, 0.176, 0.144, 0.123, 0.11);
    }
    eyes(head, 0.108, 0.029, 0.181);
    leaves(head, rose, 0, -0.032, 0.223, 0.078, 0.058, 0.046);
  }
}
