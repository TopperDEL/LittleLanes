import { heightAt } from './terrain.js';
import * as T from 'three';
import { distance } from './map.js';

const sides = [-1, 1], ink = 0x203147, bone = 0xfff4d0, ivory = 0xfffce9,
  brass = 0xffb629, red = 0xec4936, oak = 0x9a5737, clay = 0xc07b40,
  teal = 0x11818c, slate = 0x28526c, stone = 0x97b1bc;
const exhibit = ['Beine und Schwanz', 'Rippen und Arme', 'Schädel'];

// The field keeps every find that has not reached a display yet. No saved
// references between lots, so museums can be moved, deleted or built later.
export function brushDig(town, p) {
  let field, closest = 1.28;
  for (const item of town.items) {
    if (item.type !== 'dig' || item.variant !== 0) continue;
    const d = distance(p, item);
    if (d <= closest) { field = item; closest = d; }
  }
  if (!field) return { error: 'Tippe mit dem Pinsel auf ein Sandfeld.' };
  const found = field.progress ?? 0, sent = field.transferred ?? 0;
  if (sent === 3) return { error: 'Hier ist alles ausgegraben. Lege ein neues Sandfeld an.' };

  let museum;
  closest = Infinity;
  for (const item of town.items) {
    if (item.type !== 'dig' || item.variant !== 2 || item.progress === 3) continue;
    const d = distance(field, item);
    if (d < closest) { museum = item; closest = d; }
  }
  if (!museum && found === 3) return { error: 'Stelle ein freies Museum auf und tippe erneut auf das Sandfeld.' };
  if (!museum || sent === found) field.progress = found + 1;
  if (!museum) return { message: 'Fund ' + field.progress + '/3. Stelle ein Museum auf und pinsle hier weiter.' };

  field.transferred = sent + 1;
  museum.progress = (museum.progress ?? 0) + 1;
  return { message: museum.progress === 3 ? 'Der Schädel sitzt! Das T-Rex-Skelett ist komplett.'
    : exhibit[museum.progress - 1] + ' im Museum (' + museum.progress + '/3).' };
}

function rod(g, round, color, a, b, r, tip = 1, n = 7) {
  const d = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const m = round(g, color, (b[0] + a[0]) / 2, (b[1] + a[1]) / 2, (b[2] + a[2]) / 2,
    r, d.length(), tip, n);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
  return m;
}

function eye(g, parts, x, y, z) {
  for (const s of sides) {
    const eye = parts.group(g, x * s, y, z);
    eye.rotation.y = s * 0.63;
    parts.leaves(eye, ivory, 0, 0, 0, 0.116, 0.143, 0.073, 1);
    parts.leaves(eye, ink, 0, 0, 0.021, 0.092, 0.117, 0.061, 1);
    parts.leaves(eye, 0xffffff, -0.011, 0.023, 0.049, 0.027, 0.029, 0.015);
  }
}

// Keep the sculpt in model coordinates, with each joint hinged at its
// anatomical attachment. The offset child cancels the pivot at rest.
function joint(g, parts, name, x, y, z) {
  const pivot = parts.group(g, x, y, z);
  pivot.name = name;
  return parts.group(pivot, -x, -y, -z);
}

function feet(g, parts, color, dark, biped = false) {
  const { round, leaves } = parts;
  for (const s of sides) {
    for (const end of biped ? [0] : sides) {
      const x = s * 0.195, z = biped ? -0.074 + s * 0.068 : -0.035 + 0.236 * end;
      const name = (end > 0 ? 'fore' : 'hind') + (s < 0 ? 'L' : 'R');
      const leg = joint(g, parts, name, x, biped ? 0.508 : 0.354, z);
      if (biped) leaves(leg, color, s * 0.215, 0.392, -0.054 + 0.066 * s, 0.327, 0.46, 0.406, 1);
      round(leg, color, x, 0.226, z, 0.111, 0.34, 1.16, 8);
      round(leg, dark, x, 0.063, z + 0.018, 0.129, 0.126, 0.956, 8).scale.z = biped ? 0.191 : 0.134;
      for (let i = -1; i <= 1; i++)
        leaves(leg, bone, x + 0.059 * i, 0.047, z + (biped ? 0.171 : 0.126) - Math.abs(i) * 0.025,
          0.064, 0.081, 0.094);
    }
  }
}

function triceratops(g, parts) {
  const { leaves, round } = parts;
  const skin = 0x27baa5, shadow = 0x157882, crest = 0x2493b0;
  feet(g, parts, skin, shadow);
  const tail = joint(g, parts, 'tail', 0, 0.438, -0.249);
  rod(tail, round, skin, [0, 0.438, -0.249], [0, 0.35, -0.811], 0.177, 0.07);
  leaves(g, skin, 0, 0.455, -0.079, 0.736, 0.611, 0.963, 1);
  // A scalloped neck frill, a nose horn and two longer brow horns.
  const head = joint(g, parts, 'head', 0, 0.579, 0.249);
  const frill = parts.group(head, 0, 0.713, 0.275);
  frill.rotation.x = -0.34;
  leaves(frill, crest, 0, 0, 0, 1.034, 0.857, 0.214, 1);
  for (let i = -4; i <= 4; i++) {
    const x = Math.sin(i * 0.428), y = Math.cos(i * 0.428);
    leaves(frill, shadow, x * 0.427, y * 0.361, 0, 0.262, 0.248, 0.165);
    leaves(frill, brass, x * 0.434, y * 0.389, 0.063, 0.133, 0.143, 0.097);
  }
  leaves(head, skin, 0, 0.604, 0.422, 0.678, 0.619, 0.544, 1);
  leaves(head, 0xb1e5ab, 0, 0.489, 0.645, 0.39, 0.277, 0.264, 1);
  for (const s of sides) {
    rod(head, round, ivory, [s * 0.158, 0.806, 0.466], [s * 0.23, 1.091, 0.681], 0.087, 0.056);
    leaves(head, shadow, s * 0.091, 0.52, 0.756, 0.041, 0.052, 0.022);
    for (let i = 0; i < 3; i++)
      leaves(g, shadow, s * 0.276, 0.602, -0.265 + i * 0.151, 0.125, 0.106, 0.088);
  }
  rod(head, round, bone, [0, 0.598, 0.651], [0, 0.762, 0.778], 0.058, 0.01);
  eye(head, parts, 0.213, 0.667, 0.611);
}

function stegosaurus(g, parts) {
  const { leaves, round } = parts;
  const skin = 0xee833b;
  feet(g, parts, skin, 0xac5035);
  const tail = joint(g, parts, 'tail', 0, 0.477, -0.291);
  rod(tail, round, skin, [0, 0.477, -0.291], [0, 0.326, -0.815], 0.169, 0.034);
  leaves(g, skin, 0, 0.481, -0.036, 0.75, 0.683, 1.03, 1);
  leaves(g, 0xffc457, 0, 0.392, 0.193, 0.568, 0.445, 0.606, 1);
  // Stagger the plates in two rows from the tail to the shoulders.
  for (const [i, h] of [0.171, 0.263, 0.343, 0.394, 0.348, 0.266, 0.166].entries()) {
    const height = [0.537, 0.69, 0.832, 0.903, 0.891, 0.822, 0.673][i];
    const plate = parts.group(i === 0 ? tail : g, i % 2 ? 0.064 : -0.064, height, -0.52 + i * 0.139);
    plate.rotation.x = -0.482 + i * 0.142;
    plate.rotation.z = i % 2 ? -0.189 : 0.189;
    round(plate, i % 2 ? 0xaf3445 : 0xe94438, 0, -h * 0.241, 0, 0.058, h * 0.84, 1.29, 6).scale.z = h * 0.266;
    round(plate, brass, 0, h * 0.366, 0, 0.075, h * 0.385, 0.19, 6).scale.z = h * 0.343;
  }
  const head = joint(g, parts, 'head', 0, 0.402, 0.333);
  leaves(head, skin, 0, 0.391, 0.518, 0.456, 0.392, 0.47, 1);
  leaves(head, bone, 0, 0.338, 0.665, 0.304, 0.204, 0.243, 1);
  for (const s of sides) {
    for (const z of [-0.559, -0.677])
      rod(tail, round, ivory, [s * 0.05, 0.379, z], [s * 0.217, 0.517, z - 0.099], 0.044, 0.037);
    leaves(head, ink, s * 0.065, 0.356, 0.768, 0.029, 0.032, 0.019);
    for (let i = 0; i < 3; i++)
      leaves(g, 0xffd26f, s * 0.341, 0.522, -0.203 + i * 0.132, 0.086, 0.121, 0.101);
  }
  eye(head, parts, 0.148, 0.446, 0.644);
}

function tyrannosaurus(g, parts) {
  const { box, leaves, round } = parts;
  const skin = 0x77bd4c, dark = 0x31815a, belly = 0xe0ef8d;
  feet(g, parts, skin, dark, true);
  const tail = joint(g, parts, 'tail', 0, 0.517, -0.189);
  rod(tail, round, skin, [0, 0.517, -0.189], [0, 0.355, -0.804], 0.206, 0.051);
  leaves(g, skin, 0, 0.593, 0.042, 0.646, 0.83, 0.756, 1).rotation.x = 0.369;
  leaves(g, belly, 0, 0.569, 0.241, 0.485, 0.619, 0.395, 1).rotation.x = 0.369;
  for (const s of sides) {
    const arm = joint(g, parts, s < 0 ? 'armL' : 'armR', s * 0.221, 0.722, 0.227);
    rod(arm, round, dark, [s * 0.221, 0.722, 0.227], [s * 0.309, 0.593, 0.349], 0.07, 0.727);
    leaves(arm, skin, s * 0.309, 0.608, 0.375, 0.135, 0.123, 0.193);
    for (const x of [0.274, 0.336])
      leaves(arm, ivory, s * x, 0.629, 0.451, 0.041, 0.059, 0.073);
  }
  for (let i = 0; i < 4; i++)
    leaves(i === 0 ? tail : g, dark, 0, 0.579 + i * 0.114, -0.481 + i * 0.126, 0.137, 0.227, 0.181);
  const head = joint(g, parts, 'head', 0, 0.856, 0.178);
  box(head, skin, 0, 1.096, 0.261, 0.669, 0.571, 0.646, 0.232);
  box(head, belly, 0, 0.919, 0.524, 0.488, 0.161, 0.461, 0.073);
  box(head, 0x74303b, 0, 1.016, 0.548, 0.484, 0.113, 0.411, 0.054);
  box(head, skin, 0, 1.149, 0.53, 0.591, 0.239, 0.482, 0.091);
  for (const s of sides) {
    leaves(head, dark, s * 0.118, 1.205, 0.749, 0.057, 0.068, 0.033);
    for (let i = 0; i < 3; i++) {
      round(head, ivory, s * 0.23, 1.004, 0.5 + i * 0.088, 0.037, 0.094, 0.077, 5).rotation.x = Math.PI;
      leaves(head, dark, s * (0.283 - 0.057 * i), 1.318, 0.263 - 0.089 * i, 0.115, 0.072, 0.074);
    }
    round(head, ivory, s * 0.134, 1.009, 0.724, 0.041, 0.121, 0.021, 6).rotation.x = Math.PI;
  }
  eye(head, parts, 0.277, 1.251, 0.465);
}

function skeleton(g, stage, { box, round, leaves, group }) {
  // A side-on T-Rex. Its feet stand on the plinth. Each section attaches
  // to the previous one, so unfinished exhibits are self-supporting.
  function strut(a, b, r = 0.045, scale = 1) {
    rod(g, round, bone, a, b, r, scale);
  }
  if (!stage) return;
  for (const s of sides) {
    const z = s * 0.159, dx = s * 0.124;
    const ankle = [-0.285 + dx, 0.375, z], knee = [-0.054 + dx, 0.667, z];
    strut(ankle, knee);
    strut(knee, [-0.217, 1, z], 0.067, 0.945);
    for (const p of [knee, ankle]) leaves(g, ivory, ...p, 0.158, 0.132, 0.142);
    for (let i = -1; i <= 1; i++) strut(ankle, [dx - 0.013, 0.305, z + i * 0.103], 0.049, 0.309);
  }
  leaves(g, ivory, -0.216, 0.986, 0, 0.363, 0.257, 0.478, 1);
  let a = [-0.227, 1, 0];
  for (let i = 0; i < 7; i++) {
    const b = [a[0] - 0.113, a[1] - 0.041 - 0.039 * Math.sin(i * 0.92), 0];
    const r = 0.079 - i * 0.009;
    strut(a, b, r, 0.7);
    leaves(g, ivory, ...a, r * 2.92, r * 2.93, r * 2.72);
    a = b;
  }
  if (stage < 2) return;
  strut([-0.212, 1.032, 0], [0.307, 1.23, 0], 0.074, 0.81);
  strut([0.291, 1.221, 0], [0.472, 1.559, 0], 0.073, 0.687);
  for (let i = 0; i < 5; i++) {
    const x = -0.119 + i * 0.101, y = 1.081 + i * 0.039, r = 0.178 + Math.sin(i * 0.76) * 0.064;
    leaves(g, ivory, x, y + 0.016, 0, 0.117, 0.184, 0.183);
    for (const s of sides) {
      const elbow = [x - 0.037, y - 0.117, s * r];
      strut([x, y, 0], elbow, 0.031);
      strut(elbow, [x - 0.074, y - 1.48 * r, s * 0.069], 0.034, 0.69);
    }
  }
  for (const s of sides) {
    strut([0.232, 1.148, s * 0.116], [0.271, 0.946, s * 0.232], 0.041);
    strut([0.271, 0.946, s * 0.232], [0.462, 1.003, s * 0.229], 0.037, 0.613);
  }
  if (stage < 3) return;
  const skull = group(g, 0.567, 1.553, 0);
  skull.rotation.z = -0.162;
  leaves(skull, bone, 0, 0, 0, 0.526, 0.49, 0.419, 1);
  box(skull, bone, 0.257, 0.024, 0, 0.514, 0.244, 0.319, 0.086);
  box(skull, bone, 0.213, -0.241, 0, 0.534, 0.099, 0.246, 0.049).rotation.z = -0.269;
  for (const s of sides) {
    leaves(skull, ink, 0.023, 0.037, 0.197 * s, 0.166, 0.203, 0.055, 1);
    leaves(skull, ink, 0.408, 0.042, 0.154 * s, 0.092, 0.072, 0.029);
    rod(skull, round, bone, [-0.052, -0.05, 0.069 * s], [0.037, -0.211, 0.09 * s], 0.052);
    for (let i = 0; i < 4; i++)
      round(skull, ivory, 0.201 + i * 0.081, -0.133, s * 0.111, 0.037, 0.137, 0.033, 5).rotation.x = Math.PI;
  }
}

function counter(g, stage, z, y, { round }) {
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.216;
    round(g, ink, x, y, z, 0.086, 0.044, 1, 8);
    round(g, i < stage ? brass : stone, x, y + 0.036, z, 0.062, 0.037, 0.905, 8);
  }
}

function museum(g, stage, parts) {
  const { round, box, group, leaves } = parts;
  round(g, stone, 0, 0.048, 0, 1.232, 0.096, 0.972, 16);
  round(g, bone, 0, 0.123, 0, 1.143, 0.078, 0.964, 16);
  round(g, teal, 0, 0.172, 0, 1.053, 0.05, 1, 16);
  box(g, slate, 0, 0.245, 0.094, 1.798, 0.102, 0.831, 0.049);
  box(g, brass, 0, 0.218, 0.098, 1.803, 0.034, 0.841);
  counter(g, stage, 0.777, 0.202, parts);
  for (const s of sides) {
    const x = 0.742 * s;
    round(g, slate, x, 0.205, -0.567, 0.197, 0.191, 1, 8);
    round(g, bone, x, 1.067, -0.567, 0.134, 1.626, 0.798, 8);
    for (const y of [0.375, 1.747]) round(g, brass, x, y, -0.567, 0.142, 0.089, 1, 8);
    box(g, ivory, x, 1.836, -0.567, 0.345, 0.105, 0.341);
    // Velvet rope on either side keeps the front open to the viewer.
    for (const z of [0.325, 0.73]) {
      round(g, brass, x, 0.344, z, 0.036, 0.414, 1, 6);
      leaves(g, brass, x, 0.547, z, 0.144, 0.146, 0.139);
    }
    box(g, red, x, 0.463, 0.526, 0.064, 0.061, 0.411);
  }
  box(g, slate, 0, 1.965, -0.567, 1.926, 0.196, 0.372);
  box(g, ivory, 0, 2.081, -0.567, 1.988, 0.083, 0.392);
  // A three-toed footprint marks the gallery from both directions.
  round(g, brass, 0, 2.018, -0.567, 0.28, 0.438, 1, 10).rotation.x = Math.PI / 2;
  for (const s of sides) {
    const crest = group(g, 0, 1.971, -0.567 + s * 0.217);
    leaves(crest, slate, 0, 0, 0, 0.223, 0.193, 0.032, 1);
    for (let i = -1; i <= 1; i++)
      leaves(crest, slate, i * 0.119, i ? 0.117 : 0.166, 0, 0.082, 0.146, 0.04).rotation.z = -i * 0.487;
  }
  skeleton(group(g, 0, 0, 0.087), stage, parts);
}

function fossil(g, index, color, { box, leaves, round }) {
  if (index === 0) {
    box(g, color, 0, 0, 0, 0.103, 0.068, 0.432);
    for (const s of sides) for (const z of sides)
      leaves(g, color, s * 0.05, 0, z * 0.21, 0.139, 0.105, 0.143);
  } else if (index === 1) {
    round(g, color, 0, 0, 0, 0.048, 0.511, 1, 6).rotation.x = Math.PI / 2;
    for (let i = -2; i <= 2; i++) {
      const rib = Math.cos(i * 0.52) * 0.066 + 0.097;
      for (const s of sides)
        box(g, color, s * rib * 0.444, 0, i * 0.09, rib, 0.056, 0.049).rotation.y = -0.266 * s;
    }
  } else {
    leaves(g, color, 0, 0, -0.086, 0.364, 0.141, 0.327, 1);
    box(g, color, 0, 0, 0.091, 0.228, 0.088, 0.243);
    for (const s of sides) {
      round(g, oak, s * 0.069, 0.057, -0.074, 0.052, 0.031, 1, 8);
      for (const x of [0.027, 0.083]) box(g, color, x * s, 0, 0.222, 0.039, 0.077, 0.061);
    }
  }
}

const patchX = i => (i - 1) * 0.548;

function sandField(g, found, sent, parts) {
  const { round, leaves, box, group } = parts;
  round(g, clay, 0, 0.068, 0, 1.213, 0.136, 0.966, 12);
  round(g, 0xf6c368, 0, 0.145, 0, 1.149, 0.065, 0.953, 12);
  for (const s of sides) {
    box(g, oak, 0, 0.201, s * 0.559, 1.922, 0.136, 0.086);
    box(g, oak, s * 0.891, 0.202, 0, 0.082, 0.136, 1.264);
    for (const t of sides) round(g, brass, s * 0.892, 0.289, t * 0.553, 0.057, 0.059, 1, 8);
  }
  counter(g, found, 0.774, 0.185, parts);
  for (let i = 0; i < 3; i++) {
    const patch = group(g, patchX(i), 0.177, 0);
    if (i < found) {
      round(patch, i < sent ? 0xe9a957 : clay, 0, 0, 0, 0.242, 0.042, 0.95, 10).scale.z = 0.433;
      const find = group(patch, 0, 0.046, 0);
      find.rotation.y = 0.323 - i * 0.313;
      fossil(find, i, i < sent ? 0xb57541 : ivory, parts);
    } else {
      leaves(patch, 0xffd57f, 0, 0.034, -0.066, 0.537, 0.293, 0.857, 1);
      leaves(patch, 0xf3b754, 0.017, 0.025, 0.26, 0.419, 0.219, 0.376);
      leaves(patch, bone, 0.069, 0.149, -0.127, 0.142, 0.085, 0.211);
    }
  }
  // Survey flag, a little metal pail, loose stones and a spade.
  round(g, oak, -0.74, 0.693, -0.734, 0.035, 1.151, 1, 7);
  leaves(g, brass, -0.74, 1.283, -0.734, 0.121, 0.12, 0.12);
  round(g, red, -0.494, 1.074, -0.734, 0.163, 0.507, 0, 4).rotation.z = -Math.PI / 2;
  round(g, teal, 0.604, 0.314, -0.763, 0.137, 0.28, 1.24, 9);
  round(g, ink, 0.604, 0.456, -0.763, 0.145, 0.016, 1, 9);
  box(g, stone, 0.991, 0.336, -0.171, 0.193, 0.311, 0.069);
  box(g, oak, 0.993, 0.646, -0.171, 0.055, 0.428, 0.062);
  box(g, red, 0.993, 0.873, -0.171, 0.213, 0.073, 0.071);
  for (let i = 0; i < 4; i++)
    leaves(g, i % 2 ? stone : clay, -1.014, 0.206, (i - 1.5) * 0.169, 0.147, 0.143, 0.167);
}

function brush(g, { round, box, leaves }) {
  box(g, 0xf7ba58, 0, 0.222, 0, 0.539, 0.406, 0.217, 0.054);
  for (let i = -2; i <= 2; i++)
    box(g, 0xffdf8d, i * 0.102, 0.179, 0, 0.077, 0.354, 0.227);
  box(g, slate, 0, 0.491, 0, 0.554, 0.229, 0.254, 0.039);
  box(g, stone, 0, 0.507, 0, 0.556, 0.133, 0.255);
  for (const s of sides)
    round(g, brass, s * 0.164, 0.508, 0, 0.041, 0.277, 1, 8).rotation.x = Math.PI / 2;
  round(g, red, 0, 0.723, 0, 0.199, 0.313, 0.538, 9);
  round(g, red, 0, 1.231, 0, 0.107, 0.725, 1.17, 9);
  round(g, brass, 0, 0.915, 0, 0.119, 0.082, 1, 9);
  leaves(g, red, 0, 1.587, 0, 0.258, 0.238, 0.258, 1);
  round(g, ink, 0, 1.501, 0, 0.057, 0.261, 1, 9).rotation.x = Math.PI / 2;
}

export function digBadge(g, variant, parts) {
  if (variant === 0) sandField(g, 2, 0, parts);
  else if (variant === 1) brush(g, parts);
  else if (variant === 2) museum(g, 3, parts);
  else if (variant === 3) triceratops(g, parts);
  else if (variant === 4) stegosaurus(g, parts);
  else if (variant === 5) tyrannosaurus(g, parts);
  else throw new RangeError('Unknown excavation toy: ' + variant);
}

// A single static draw plus a brief brush stroke and a fossil travelling
// towards the gallery. Saved towns need only the two progress counters.
export function digView(world, batch, parts) {
  const root = new T.Group(), tokens = [];
  root.name = 'excavations';
  world.add(root);
  let fixed, previous = new Map(), key, action, tool;

  function stroke(field, index, gallery) {
    if (!tool) {
      const g = new T.Group();
      brush(g, parts);
      tool = batch(g);
      tool.name = 'brush';
      root.add(tool);
    }
    if (!tokens[index]) {
      const g = new T.Group();
      fossil(g, index, ivory, parts);
      tokens[index] = batch(g);
      tokens[index].name = 'find';
    }
    const token = tokens[index];
    root.add(token);
    const x = field.x + patchX(index) * Math.cos(field.yaw);
    const z = field.z - patchX(index) * Math.sin(field.yaw);
    action = { elapsed: 0, x, z, elevation: field.elevation, yaw: field.yaw, token, gallery };
    step(0);
  }

  function finish() {
    tool.visible = false;
    root.remove(action.token);
    action = undefined;
  }

  function step(dt) {
    if (!action || !Number.isFinite(dt) || dt < 0) return;
    action.elapsed += dt;
    const { elapsed, x, z, elevation, yaw, token, gallery } = action;
    if (elapsed >= 1.24) return finish();

    const t = Math.min(1, elapsed / 0.41), sweep = Math.sin(t * Math.PI * 4);
    tool.visible = t < 1;
    tool.scale.setScalar(0.536 * Math.min(1, (1 - t) * 4));
    tool.position.set(x + 0.118 * sweep * Math.cos(yaw), elevation + 0.286, z - 0.118 * sweep * Math.sin(yaw));
    tool.rotation.set(-0.355, yaw, 0.294 + sweep * 0.425, 'YXZ');

    const u = Math.max(0, (elapsed - 0.31) / 0.93), arc = Math.sin(u * Math.PI);
    const k = gallery ? u * u * (3 - 2 * u) : 0;
    token.visible = u > 0;
    const ground = elevation + ((gallery?.elevation ?? elevation) - elevation) * k;
    token.position.set(x + ((gallery?.x ?? x) - x) * k, ground + 0.286 + arc * (gallery ? 2.602 : 1.117) + k,
      z + ((gallery?.z ?? z) - z) * k);
    token.scale.setScalar(Math.min(1, arc * 2.4) * 1.32);
    token.rotation.set(arc * 1.17, yaw + u * Math.PI * 2, 0);
  }

  function sync(town) {
    const sites = town.items.filter(o => o.type === 'dig' && (o.variant === 0 || o.variant === 2))
      .map(({ id, variant, x, z, yaw = 0, progress = 0, transferred = 0 }) =>
        ({ id, variant, x, z, yaw, progress, transferred, elevation: heightAt(town, { x, z }) }));
    const next = JSON.stringify(sites);
    if (next === key) return;
    key = next;
    if (action) finish();
    if (fixed) {
      root.remove(fixed);
      fixed.geometry.dispose();
      fixed = undefined;
    }
    const group = new T.Group();
    let field, gallery, index;
    for (const site of sites) {
      const { id, variant, x, z, yaw, progress, transferred } = site;
      const model = parts.group(group, x, site.elevation, z);
      model.rotation.y = yaw;
      if (variant === 0) sandField(model, progress, transferred, parts);
      else museum(model, progress, parts);

      const old = previous.get(id);
      if (!old || old.variant !== variant || old.x !== x || old.z !== z) continue;
      const brushed = progress === old.progress + 1;
      const sent = transferred === old.transferred + 1;
      if (variant === 0 && (brushed || sent)) {
        field = site;
        index = (sent ? transferred : progress) - 1;
      } else if (variant === 2 && brushed) gallery = site;
    }
    previous = new Map(sites.map(s => [s.id, s]));
    if (sites.length) {
      fixed = batch(group);
      fixed.name = 'dig-sites';
      root.add(fixed);
    }
    if (field) stroke(field, index, gallery);
  }

  return { sync, step, materials: [] };
}
