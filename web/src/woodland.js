// The woodland toys share a forward-facing +Z pose and a small circular plot.
const ink = 0x23233b, cream = 0xfff2d5, nut = 0x8b4526, honey = 0xffbc38;
const moss = 0x78b841, bark = 0x733e29, cinnamon = 0xc76828;
const sides = [-1, 1];

function eyes(g, x, y, z, { oval, leaves }) {
  for (const s of sides) {
    oval(g, ink, s * x, y, z, 0.073, 0.092, 0.059);
    leaves(g, 0xffffff, s * x - 0.012, y + 0.018, z + 0.024, 0.023, 0.026, 0.016);
  }
}

function fox(g, kit) {
  const { group, oval, round, leaves } = kit;
  const orange = 0xf55920;
  // White-tipped brush curling around the seated fox.
  oval(g, orange, 0.112, 0.266, -0.33, 0.705, 0.272, 0.357).rotation.y = -0.24;
  oval(g, orange, 0.436, 0.342, -0.175, 0.367, 0.365, 0.607).rotation.x = -0.54;
  round(g, cream, 0.469, 0.572, 0.066, 0.159, 0.39, 0.05, 8).rotation.x = 0.77;
  oval(g, orange, -0.108, 0.469, -0.039, 0.581, 0.736, 0.633);
  oval(g, cream, -0.108, 0.517, 0.178, 0.357, 0.524, 0.224);
  const head = group(g, -0.108, 0.899, 0.128);
  head.rotation.z = -0.094;
  oval(head, orange, 0, 0, 0, 0.745, 0.61, 0.556);
  for (const s of sides) {
    const x = -0.108 + s * 0.126;
    oval(g, orange, -0.108 + s * 0.204, 0.221, -0.09, 0.271, 0.43, 0.454);
    round(g, orange, x, 0.33, 0.2, 0.077, 0.336, 1.15, 8);
    round(g, ink, x, 0.091, 0.225, 0.088, 0.182, 0.85, 8);
    round(head, orange, s * 0.242, 0.275, -0.036, 0.156, 0.355, 0.058, 6).rotation.z = -s * 0.336;
    leaves(head, nut, s * 0.253, 0.287, 0.041, 0.14, 0.236, 0.072).rotation.z = -s * 0.336;
    oval(head, cream, s * 0.161, -0.122, 0.164, 0.388, 0.196, 0.157).rotation.z = s * 0.314;
  }
  eyes(head, 0.154, 0.031, 0.249, kit);
  oval(head, cream, 0, -0.118, 0.276, 0.249, 0.178, 0.248);
  oval(head, ink, 0, -0.083, 0.398, 0.118, 0.086, 0.073);
}

function fawn(g, kit) {
  const { oval, round, group, leaves } = kit;
  const coat = 0xd98942;
  oval(g, coat, 0, 0.563, -0.135, 0.492, 0.447, 0.856);
  oval(g, cream, 0, 0.644, -0.546, 0.163, 0.224, 0.181).rotation.x = -0.574;
  oval(g, coat, 0, 0.816, 0.206, 0.338, 0.674, 0.342).rotation.x = 0.373;
  oval(g, cream, 0, 0.815, 0.347, 0.203, 0.471, 0.094).rotation.x = 0.373;
  const head = group(g, 0, 1.089, 0.316);
  head.rotation.z = 0.067;
  oval(head, coat, 0, 0, 0, 0.514, 0.514, 0.478);
  for (const s of sides) {
    for (const z of [-0.393, 0.145]) {
      round(g, coat, s * 0.133, 0.287, z, 0.05, 0.48, 1.36, 7);
      round(g, bark, s * 0.133, 0.05, z + 0.006, 0.064, 0.1, 0.87, 7);
    }
    for (const [x, y, z] of [[0.171, 0.695, -0.241], [0.199, 0.675, -0.075], [0.205, 0.605, -0.33]])
      leaves(g, cream, s * x, y, z, 0.085, 0.082, 0.091);
    const ear = group(head, 0.273 * s, 0.18, -0.039);
    ear.rotation.z = -s * 0.942;
    oval(ear, coat, 0, 0, 0, 0.158, 0.365, 0.121);
    oval(ear, 0xffac89, 0, 0.005, 0.048, 0.083, 0.268, 0.047);
  }
  eyes(head, 0.129, 0.028, 0.211, kit);
  oval(head, cream, 0, -0.107, 0.203, 0.304, 0.19, 0.257);
  oval(head, ink, 0, -0.074, 0.32, 0.117, 0.081, 0.075);
}

function hedgehog(g, kit) {
  const { group, oval, round } = kit;
  const face = 0xffd697;
  for (const x of sides) for (const z of sides)
    round(g, nut, x * 0.212, 0.102, z * 0.24, 0.086, 0.204, 1.11, 8);
  oval(g, face, 0, 0.291, 0, 0.663, 0.458, 0.937);
  oval(g, bark, 0, 0.422, -0.102, 0.816, 0.666, 0.904);
  // Stagger the short quills along three arcs across the back.
  for (let row = 0; row < 3; row++) {
    for (let i = -3; i <= 3; i++) {
      const ridge = group(g, 0, 0.419, 0.112 - row * 0.215);
      ridge.rotation.z = i * 0.401 + (row === 1 ? 0.129 : 0);
      round(ridge, (row + i) % 2 ? nut : 0xb55d31, 0, 0.35 + Math.abs(i) * 0.012,
        0, 0.129, 0.288, 0.035, 6).rotation.x = -0.539;
    }
  }
  const head = group(g, 0, 0.36, 0.306);
  oval(head, face, 0, 0, 0, 0.611, 0.47, 0.465);
  for (const s of sides) {
    oval(head, nut, s * 0.254, 0.14, 0.049, 0.128, 0.145, 0.095);
    oval(head, 0xff9979, s * 0.184, -0.051, 0.174, 0.105, 0.061, 0.049);
  }
  eyes(head, 0.129, 0.04, 0.204, kit);
  round(head, face, 0, -0.042, 0.264, 0.136, 0.221, 0.364, 9).rotation.x = Math.PI / 2;
  oval(head, ink, 0, -0.028, 0.381, 0.132, 0.106, 0.111);
}

function squirrel(g, kit) {
  const { group, round, oval, leaves } = kit;
  const russet = 0xd05822;
  // A large upright curl and a little acorn held between both paws.
  oval(g, russet, 0.18, 0.369, -0.309, 0.452, 0.795, 0.438).rotation.z = -0.514;
  oval(g, russet, 0.317, 0.866, -0.338, 0.589, 0.768, 0.46).rotation.z = 0.153;
  oval(g, cinnamon, 0.235, 1.065, -0.326, 0.551, 0.462, 0.5);
  oval(g, russet, -0.113, 0.439, 0.053, 0.49, 0.694, 0.491);
  oval(g, cream, -0.113, 0.406, 0.24, 0.322, 0.521, 0.185);
  const head = group(g, -0.113, 0.844, 0.166);
  oval(head, russet, 0, 0, 0, 0.559, 0.486, 0.506);
  round(g, honey, -0.113, 0.388, 0.423, 0.055, 0.211, 2.26, 9);
  round(g, bark, -0.113, 0.519, 0.423, 0.141, 0.089, 0.809, 9);
  round(g, nut, -0.093, 0.583, 0.423, 0.022, 0.081, 0.76, 6).rotation.z = -0.31;
  for (const s of sides) {
    oval(g, russet, -0.113 + s * 0.19, 0.256, 0.02, 0.257, 0.406, 0.364);
    oval(g, cinnamon, -0.113 + s * 0.166, 0.073, 0.199, 0.175, 0.146, 0.377);
    oval(g, russet, -0.113 + s * 0.16, 0.492, 0.314, 0.118, 0.146, 0.347).rotation.y = -s * 0.429;
    round(head, russet, s * 0.153, 0.23, -0.033, 0.094, 0.294, 0.08, 7).rotation.z = -s * 0.319;
    leaves(head, nut, s * 0.166, 0.248, 0.019, 0.079, 0.182, 0.059).rotation.z = -s * 0.319;
    oval(head, cream, s * 0.07, -0.086, 0.2, 0.199, 0.155, 0.108);
  }
  eyes(head, 0.119, 0.023, 0.227, kit);
  leaves(head, ink, 0, -0.044, 0.26, 0.092, 0.067, 0.052);
}

function owl(g, { round, oval, leaves }) {
  const coat = 0x784358;
  oval(g, coat, 0, 0.424, 0, 0.719, 0.749, 0.547);
  oval(g, cream, 0, 0.375, 0.188, 0.472, 0.513, 0.181);
  oval(g, coat, 0, 0.794, 0, 0.824, 0.627, 0.592);
  for (const s of sides) {
    round(g, honey, s * 0.128, 0.061, 0.069, 0.095, 0.122, 0.81, 8);
    oval(g, 0x4a354e, s * 0.324, 0.43, -0.014, 0.216, 0.581, 0.435).rotation.z = s * 0.198;
    round(g, coat, s * 0.275, 1.018, -0.017, 0.123, 0.278, 0.044, 7).rotation.z = -s * 0.485;
    oval(g, cream, s * 0.182, 0.795, 0.196, 0.387, 0.407, 0.204);
    oval(g, honey, s * 0.165, 0.801, 0.288, 0.245, 0.251, 0.082);
    oval(g, ink, s * 0.165, 0.801, 0.316, 0.171, 0.191, 0.068);
    oval(g, 0xffffff, s * 0.165 - 0.034, 0.841, 0.345, 0.055, 0.055, 0.025);
    for (const y of [0.298, 0.422]) leaves(g, cinnamon, s * 0.044, y, 0.273, 0.132, 0.049, 0.024).rotation.z = s * 0.521;
  }
  round(g, 0xf28223, 0, 0.644, 0.299, 0.016, 0.164, 4.68, 6).rotation.x = -0.372;
}

function log(g, x, height, radius, { round, box }) {
  round(g, 0x9f542d, x, height / 2, 0, radius, height, 0.852, 10);
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    const h = height * (i % 2 ? 0.73 : 0.516);
    box(g, bark, x + Math.sin(a) * radius * 0.925, h / 2, Math.cos(a) * radius * 0.925,
      radius * 0.165, h, radius * 0.147).rotation.y = a;
  }
  round(g, 0xffcc79, x, height + 0.006, 0, radius * 0.735, 0.015, 1, 10);
  round(g, 0xd68b40, x, height + 0.018, 0, radius * 0.468, 0.011, 1, 10);
  round(g, 0xffcf7f, x, height + 0.027, 0, radius * 0.376, 0.011, 1, 10);
}

function woodpecker(g, kit) {
  const { group, oval, round, leaves } = kit;
  log(g, -0.325, 1.464, 0.259, kit);
  const bird = group(g, 0.193, 0.236, 0.042);
  bird.rotation.y = -0.855;
  // A low branch connects the bird's feet to the trunk.
  round(g, bark, 0, 0.356, 0.079, 0.084, 0.684, 0.64, 8).rotation.z = -1.263;
  for (const z of [0.03, 0.132]) round(g, honey, 0.114, 0.482, z, 0.031, 0.182, 1, 7).rotation.z = -0.316;
  oval(bird, ink, 0, 0.566, 0, 0.464, 0.711, 0.457).rotation.x = 0.167;
  oval(bird, cream, 0, 0.54, 0.161, 0.349, 0.53, 0.19);
  oval(bird, ink, 0, 0.899, 0.091, 0.509, 0.465, 0.488);
  oval(bird, 0xeb3147, 0, 1.055, 0.077, 0.483, 0.206, 0.451);
  oval(bird, ink, 0, 0.243, -0.124, 0.198, 0.475, 0.113).rotation.x = 0.529;
  for (const s of sides) {
    oval(bird, ink, s * 0.208, 0.553, -0.045, 0.142, 0.534, 0.329).rotation.x = 0.427;
    for (let i = 0; i < 3; i++) leaves(bird, cream, s * 0.271, 0.473 + i * 0.08,
      -0.074 + i * 0.031, 0.046, 0.042, 0.151).rotation.x = -0.338;
    oval(bird, cream, s * 0.149, 0.898, 0.221, 0.211, 0.238, 0.162);
    oval(bird, ink, s * 0.158, 0.934, 0.291, 0.077, 0.09, 0.061);
    leaves(bird, 0xffffff, s * 0.158 - 0.011, 0.953, 0.32, 0.026, 0.034, 0.017);
  }
  round(bird, honey, 0, 0.877, 0.424, 0.082, 0.265, 0.047, 8).rotation.x = Math.PI / 2;
}

function toadstool(g, x, z, scale, color, { group, round }) {
  const stem = group(g, x, 0, z);
  stem.scale.setScalar(scale);
  round(stem, cream, 0, 0.33, 0, 0.136, 0.66, 0.614, 9);
  round(stem, 0xffd39b, 0, 0.54, 0, 0.223, 0.089, 1.46, 10);
  round(stem, color, 0, 0.67, 0, 0.392, 0.218, 0.567, 10);
  round(stem, color, 0, 0.82, 0, 0.222, 0.084, 0.449, 10);
  round(stem, cream, 0, 0.864, 0, 0.06, 0.018, 1, 8);
  for (let i = 0; i < 5; i++) {
    const a = (2 * i + 1) * Math.PI / 5;
    const spot = group(stem, 0.301 * Math.sin(a), 0.677, 0.301 * Math.cos(a));
    spot.rotation.y = a;
    round(spot, cream, 0, 0, 0, 0.049, 0.027, 1, 7).rotation.x = 0.925;
  }
}

function mushrooms(g, kit) {
  const { leaves, round } = kit;
  round(g, moss, 0, 0.05, 0, 0.731, 0.1, 0.959, 13);
  toadstool(g, -0.156, -0.193, 1.09, 0xed3036, kit);
  toadstool(g, 0.336, 0.086, 0.777, 0xff882f, kit);
  toadstool(g, -0.195, 0.352, 0.572, 0xbc3435, kit);
  for (const s of sides)
    leaves(g, 0x359344, s * 0.534, 0.17, 0.119, 0.144, 0.311, 0.131).rotation.z = -s * 0.472;
}

function stump(g, kit) {
  const { oval, round } = kit;
  log(g, 0, 0.627, 0.487, kit);
  for (let i = 0; i < 5; i++) {
    const a = 2 * Math.PI * i / 5;
    oval(g, nut, 0.424 * Math.sin(a), 0.131, 0.424 * Math.cos(a), 0.348, 0.262, 0.579).rotation.y = a;
  }
  round(g, bark, 0.463, 0.527, -0.091, 0.094, 0.479, 0.54, 7).rotation.z = -0.655;
  oval(g, moss, 0.639, 0.772, -0.084, 0.296, 0.131, 0.17).rotation.z = 0.427;
  oval(g, 0x389548, 0.552, 0.811, -0.081, 0.134, 0.262, 0.144).rotation.z = 0.451;
  toadstool(g, -0.386, 0.331, 0.411, 0xf1532c, kit);
}

const toys = [fox, fawn, hedgehog, squirrel, owl, woodpecker, mushrooms, stump];

export function woodland(g, variant, kit) {
  const build = toys[variant];
  if (!build) throw new RangeError('Unknown woodland toy: ' + variant);
  build(g, { ...kit, oval: (...args) => kit.leaves(...args, 1) });
}
