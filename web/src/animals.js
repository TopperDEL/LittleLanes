// Farm toys face +Z, with the soles of the feet on the ground. All details
// use solid colours so that the landscape can batch the whole herd.
const milk = 0xfff9e9, ink = 0x20243c, pink = 0xff9498, rose = 0xc3465f;
const sides = [-1, 1];

export function animal(g, variant, { box, round, group, leaves }) {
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
  function legs(coat, feet, width, length, height, r) {
    for (const side of sides) {
      for (const end of sides) {
        const x = side * width, z = end * length - 0.08;
        round(g, coat, x, height / 2 + 0.04, z, r, height - 0.06, 1.15, 8);
        round(g, feet, x, 0.047, z, r * 1.13, 0.094, 0.95, 8);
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
    round(g, milk, 0, 0.383, -0.562, 0.032, 0.393, 1, 7).rotation.x = 0.24;
    leaves(g, charcoal, 0, 0.193, -0.606, 0.106, 0.174, 0.102);
    box(g, 0xee4531, 0, 0.586, 0.34, 0.436, 0.11, 0.277, 0.05);
    round(g, 0xffb820, 0, 0.46, 0.489, 0.088, 0.147, 0.51, 9);
    const head = group(g, 0, 0.792, 0.416);
    head.rotation.z = -0.08;
    box(head, milk, 0, 0, 0, 0.534, 0.459, 0.453, 0.161);
    for (const s of sides) {
      oval(head, charcoal, s * 0.313, 0.104, 0, 0.264, 0.136, 0.144).rotation.z = s * 0.29;
      round(head, 0xffc463, s * 0.182, 0.228, -0.028, 0.071, 0.188, 0.12, 8).rotation.z = -s * 0.41;
    }
    oval(head, charcoal, 0.127, 0.078, 0.207, 0.204, 0.245, 0.053);
    eyes(head, 0.123, 0.044, 0.236, true);
    muzzle(head, pink, rose, -0.121, 0.231, 0.452);
  } else if (variant === 1) {
    // Chestnut pony with a white blaze, socks and a swept mane.
    const chestnut = 0xbf612f, mane = 0x572e2a;
    legs(chestnut, mane, 0.158, 0.297, 0.548, 0.071);
    for (const s of sides) round(g, milk, s * 0.158, 0.14, 0.217, 0.078, 0.102, 1, 8);
    oval(g, chestnut, 0, 0.58, -0.098, 0.589, 0.547, 1.095);
    oval(g, mane, 0, 0.424, -0.641, 0.161, 0.544, 0.159).rotation.x = 0.369;
    oval(g, chestnut, 0, 0.816, 0.283, 0.36, 0.708, 0.423).rotation.x = 0.384;
    oval(g, mane, 0, 0.964, 0.152, 0.189, 0.617, 0.217).rotation.x = 0.434;
    const head = group(g, 0, 1.101, 0.438);
    head.rotation.x = 0.471;
    oval(head, chestnut, 0, 0, 0, 0.454, 0.429, 0.541);
    oval(head, chestnut, 0, -0.024, 0.174, 0.334, 0.281, 0.457);
    for (const s of sides) {
      oval(head, chestnut, s * 0.131, 0.2, -0.095, 0.113, 0.247, 0.116).rotation.z = -s * 0.238;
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
    oval(g, milk, 0, 0.437, -0.492, 0.212, 0.212, 0.212);
    const head = group(g, 0, 0.569, 0.348);
    head.rotation.z = 0.129;
    oval(head, face, 0, 0, 0, 0.435, 0.462, 0.377);
    for (const s of sides) {
      oval(head, face, s * 0.265, 0.079, 0, 0.282, 0.119, 0.148).rotation.z = -s * 0.424;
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
    const tail = group(g, 0, 0.462, -0.542);
    tail.rotation.y = Math.PI / 2;
    for (let i = 0; i < 7; i++) {
      const arc = i * Math.PI / 4;
      box(tail, rose, Math.cos(arc) * 0.075, Math.sin(arc) * 0.075, 0, 0.032, 0.071, 0.032).rotation.z = arc;
    }
    const head = group(g, 0, 0.478, 0.308);
    oval(head, blush, 0, 0, 0, 0.563, 0.495, 0.451);
    for (const s of sides) {
      const ear = group(head, 0.171 * s, 0.192, 0);
      ear.rotation.z = -s * 0.362;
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
    oval(g, caramel, 0, 0.487, -0.456, 0.123, 0.41, 0.128).rotation.x = -0.605;
    oval(g, milk, 0, 0.638, -0.558, 0.12, 0.157, 0.119).rotation.x = -0.605;
    round(g, 0xe63232, 0, 0.448, 0.227, 0.19, 0.085);
    round(g, 0xffc32a, 0, 0.384, 0.417, 0.053, 0.035).rotation.x = Math.PI / 2;
    const head = group(g, 0, 0.683, 0.279);
    head.rotation.z = 0.143;
    box(head, caramel, 0, 0, 0, 0.472, 0.441, 0.438, 0.162);
    for (const s of sides) {
      oval(head, cocoa, s * 0.242, -0.025, -0.05, 0.173, 0.428, 0.272).rotation.z = s * 0.26;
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
    oval(g, milk, 0, 0.151, -0.278, 0.191, 0.181, 0.191);
    const head = group(g, 0, 0.585, 0.076);
    oval(head, coat, 0, 0, 0, 0.472, 0.422, 0.418);
    for (const s of sides) {
      oval(g, coat, s * 0.136, 0.145, -0.069, 0.226, 0.287, 0.32);
      oval(g, milk, s * 0.133, 0.059, 0.067, 0.151, 0.118, 0.293);
      oval(g, coat, s * 0.098, 0.299, 0.13, 0.104, 0.209, 0.114).rotation.z = -s * 0.365;
      const ear = group(head, 0.127 * s, 0.291, -0.035);
      ear.rotation.z = s === 1 ? -0.178 : 0.421;
      oval(ear, coat, 0, 0, 0, 0.151, 0.486, 0.119);
      oval(ear, pink, 0, 0, 0.039, 0.09, 0.386, 0.054);
      oval(head, milk, s * 0.047, -0.066, 0.176, 0.144, 0.123, 0.11);
    }
    eyes(head, 0.108, 0.029, 0.181);
    leaves(head, rose, 0, -0.032, 0.223, 0.078, 0.058, 0.046);
  }
}
