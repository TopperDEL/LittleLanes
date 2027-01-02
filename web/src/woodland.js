// The woodland toys share a forward-facing +Z pose and a small circular plot.
const ink = 0x23233b, cream = 0xfff2d5, nut = 0x8b4526, honey = 0xffbc38;
const moss = 0x78b841, bark = 0x733e29, cinnamon = 0xc76828;
const sides = [-1, 1];
const side = s => s < 0 ? 'L' : 'R';

// Keep the resting tilt on the meshes so each joint can return to zero.
function joint(group, parent, name, x, y, z) {
  const pivot = group(parent, x, y, z);
  pivot.name = name;
  return pivot;
}

function eyes(g, x, y, z, { oval, leaves }) {
  for (const s of sides) {
    oval(g, ink, s * x, y, z, 0.073, 0.092, 0.059);
    leaves(g, 0xffffff, s * x - 0.012, y + 0.018, z + 0.024, 0.023, 0.026, 0.016);
  }
}

function fox(g, kit) {
  const { group, oval, round, leaves } = kit;
  const orange = 0xf55920;
  // Lift the white-tipped brush clear of the hind legs as they swing back.
  const tail = joint(group, g, 'tail', 0, 0.523, -0.385);
  oval(tail, orange, 0.053, 0.044, -0.115, 0.255, 0.23, 0.392).rotation.y = -0.36;
  oval(tail, orange, 0.131, 0.174, -0.222, 0.326, 0.449, 0.311).rotation.x = -0.43;
  round(tail, cream, 0.131, 0.396, -0.269, 0.149, 0.325, 0.05, 8).rotation.x = -0.131;
  oval(g, orange, 0, 0.51, -0.06, 0.535, 0.497, 0.831);
  oval(g, cream, 0, 0.55, 0.239, 0.357, 0.524, 0.224);
  const neck = joint(group, g, 'head', 0, 0.65, 0.16);
  const head = group(neck, 0, 0.215, 0.093);
  head.rotation.z = -0.094;
  oval(head, orange, 0, 0, 0, 0.745, 0.61, 0.556);
  for (const s of sides) {
    for (const z of [-0.304, 0.173]) {
      const leg = joint(group, g, (z < 0 ? 'hind' : 'fore') + side(s), s * 0.133, 0.465, z);
      if (z < 0) oval(leg, orange, 0, -0.026, 0, 0.232, 0.374, 0.279);
      round(leg, orange, 0, -0.159, 0, 0.063, 0.318, 1.4, 8);
      round(leg, ink, 0, -0.374, 0.01, 0.078, 0.182, 0.85, 8);
    }
    const ear = joint(group, head, 'ear' + side(s), s * 0.198, 0.15, -0.036);
    round(ear, orange, s * 0.044, 0.125, 0, 0.156, 0.355, 0.058, 6).rotation.z = -s * 0.336;
    leaves(ear, nut, s * 0.055, 0.137, 0.077, 0.14, 0.236, 0.072).rotation.z = -s * 0.336;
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
  const tail = joint(group, g, 'tail', 0, 0.584, -0.493);
  oval(tail, cream, 0, 0.06, -0.053, 0.163, 0.224, 0.181).rotation.x = -0.574;
  const neck = joint(group, g, 'head', 0, 0.58, 0.135);
  oval(neck, coat, 0, 0.236, 0.071, 0.338, 0.674, 0.342).rotation.x = 0.373;
  oval(neck, cream, 0, 0.235, 0.212, 0.203, 0.471, 0.094).rotation.x = 0.373;
  const head = group(neck, 0, 0.509, 0.181);
  head.rotation.z = 0.067;
  oval(head, coat, 0, 0, 0, 0.514, 0.514, 0.478);
  for (const s of sides) {
    for (const z of [-0.393, 0.145]) {
      const leg = joint(group, g, (z < 0 ? 'hind' : 'fore') + side(s), s * 0.133, 0.527, z);
      round(leg, coat, 0, -0.24, 0, 0.05, 0.48, 1.36, 7);
      round(leg, bark, 0, -0.477, 0.006, 0.064, 0.1, 0.87, 7);
    }
    for (const [x, y, z] of [[0.171, 0.695, -0.241], [0.199, 0.675, -0.075], [0.205, 0.605, -0.33]])
      leaves(g, cream, s * x, y, z, 0.085, 0.082, 0.091);
    const base = joint(group, head, 'ear' + side(s), 0.16 * s, 0.1, -0.039);
    const ear = group(base, 0.113 * s, 0.08, 0);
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
  for (const s of sides) for (const z of sides) {
    const leg = joint(group, g, (z < 0 ? 'hind' : 'fore') + side(s), s * 0.212, 0.204, z * 0.24);
    round(leg, nut, 0, -0.102, 0, 0.086, 0.204, 1.11, 8);
  }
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
  const neck = joint(group, g, 'head', 0, 0.32, 0.195);
  const head = group(neck, 0, 0.04, 0.111);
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
  const tail = joint(group, g, 'tail', 0.025, 0.3, -0.16);
  oval(tail, russet, 0.155, 0.069, -0.149, 0.452, 0.795, 0.438).rotation.z = -0.514;
  oval(tail, russet, 0.292, 0.566, -0.178, 0.589, 0.768, 0.46).rotation.z = 0.153;
  oval(tail, cinnamon, 0.21, 0.765, -0.166, 0.551, 0.462, 0.5);
  oval(g, russet, -0.113, 0.439, 0.053, 0.49, 0.694, 0.491);
  oval(g, cream, -0.113, 0.406, 0.24, 0.322, 0.521, 0.185);
  const neck = joint(group, g, 'head', -0.113, 0.672, 0.128);
  const head = group(neck, 0, 0.172, 0.038);
  oval(head, russet, 0, 0, 0, 0.559, 0.486, 0.506);
  for (const s of sides) {
    const leg = joint(group, g, 'hind' + side(s), -0.113 + s * 0.19, 0.35, 0.02);
    oval(leg, russet, 0, -0.094, 0, 0.257, 0.406, 0.364);
    oval(leg, cinnamon, -s * 0.024, -0.277, 0.179, 0.175, 0.146, 0.377);
    const paw = joint(group, g, 'fore' + side(s), -0.113 + s * 0.16, 0.492, 0.214);
    oval(paw, russet, 0, 0, 0.1, 0.118, 0.146, 0.347).rotation.y = -s * 0.429;
    if (s < 0) {
      round(paw, honey, 0.16, -0.104, 0.209, 0.055, 0.211, 2.26, 9);
      round(paw, bark, 0.16, 0.027, 0.209, 0.141, 0.089, 0.809, 9);
      round(paw, nut, 0.18, 0.091, 0.209, 0.022, 0.081, 0.76, 6).rotation.z = -0.31;
    }
    const ear = joint(group, neck, 'ear' + side(s), s * 0.12, 0.302, 0.005);
    round(ear, russet, s * 0.033, 0.1, 0, 0.094, 0.294, 0.08, 7).rotation.z = -s * 0.319;
    leaves(ear, nut, s * 0.046, 0.118, 0.052, 0.079, 0.182, 0.059).rotation.z = -s * 0.319;
    oval(head, cream, s * 0.07, -0.086, 0.2, 0.199, 0.155, 0.108);
  }
  eyes(head, 0.119, 0.023, 0.227, kit);
  leaves(head, ink, 0, -0.044, 0.26, 0.092, 0.067, 0.052);
}

function owl(g, { group, round, oval, leaves }) {
  const coat = 0x784358;
  oval(g, coat, 0, 0.424, 0, 0.719, 0.749, 0.547);
  oval(g, cream, 0, 0.375, 0.188, 0.472, 0.513, 0.181);
  const head = joint(group, g, 'head', 0, 0.614, 0);
  oval(head, coat, 0, 0.18, 0, 0.824, 0.627, 0.592);
  for (const s of sides) {
    round(g, honey, s * 0.128, 0.061, 0.069, 0.095, 0.122, 0.81, 8);
    oval(g, 0x4a354e, s * 0.324, 0.43, -0.014, 0.216, 0.581, 0.435).rotation.z = s * 0.198;
    round(head, coat, s * 0.275, 0.404, -0.017, 0.123, 0.278, 0.044, 7).rotation.z = -s * 0.485;
    oval(head, cream, s * 0.182, 0.181, 0.196, 0.387, 0.407, 0.204);
    oval(head, honey, s * 0.165, 0.187, 0.288, 0.245, 0.251, 0.082);
    oval(head, ink, s * 0.165, 0.187, 0.316, 0.171, 0.191, 0.068);
    oval(head, 0xffffff, s * 0.165 - 0.034, 0.227, 0.345, 0.055, 0.055, 0.025);
    for (const y of [0.298, 0.422]) leaves(g, cinnamon, s * 0.044, y, 0.273, 0.132, 0.049, 0.024).rotation.z = s * 0.521;
  }
  round(head, 0xf28223, 0, 0.03, 0.299, 0.016, 0.164, 4.68, 6).rotation.x = -0.372;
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
  const bird = group(g, 0.417, 0.236, 0.042);
  bird.rotation.y = -1.415;
  // A low branch connects the bird's feet to the trunk.
  round(g, bark, 0.106, 0.317, 0.05, 0.084, 0.85, 0.64, 8).rotation.z = -1.263;
  for (const z of [-0.001, 0.101]) round(g, honey, 0.354, 0.482, z, 0.031, 0.182, 1, 7).rotation.z = -0.316;
  oval(bird, ink, 0, 0.566, 0, 0.464, 0.711, 0.457).rotation.x = 0.167;
  oval(bird, cream, 0, 0.54, 0.161, 0.349, 0.53, 0.19);
  // A positive local X rotation brings the tip of the beak down to the bark.
  const head = joint(group, bird, 'peck', 0, 0.698, 0.04);
  oval(head, ink, 0, 0.201, 0.051, 0.509, 0.465, 0.488);
  oval(head, 0xeb3147, 0, 0.357, 0.037, 0.483, 0.206, 0.451);
  oval(bird, ink, 0, 0.243, -0.124, 0.198, 0.475, 0.113).rotation.x = 0.529;
  for (const s of sides) {
    oval(bird, ink, s * 0.208, 0.553, -0.045, 0.142, 0.534, 0.329).rotation.x = 0.427;
    for (let i = 0; i < 3; i++) leaves(bird, cream, s * 0.271, 0.473 + i * 0.08,
      -0.074 + i * 0.031, 0.046, 0.042, 0.151).rotation.x = -0.338;
    oval(head, cream, s * 0.149, 0.2, 0.181, 0.211, 0.238, 0.162);
    oval(head, ink, s * 0.158, 0.236, 0.251, 0.077, 0.09, 0.061);
    leaves(head, 0xffffff, s * 0.158 - 0.011, 0.255, 0.28, 0.026, 0.034, 0.017);
  }
  round(head, honey, 0, 0.179, 0.384, 0.082, 0.265, 0.047, 8).rotation.x = Math.PI / 2;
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
