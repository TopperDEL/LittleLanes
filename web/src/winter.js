import { heightAt } from './terrain.js';
import * as T from 'three';
import { clamp } from './map.js';
import { isWinter } from './street-events.js';

const sides = [-1, 1], snow = 0xfffcf4, ice = 0xb7e5fc, navy = 0x253858, red = 0xe83939;
const mint = 0x14ac98, pine = 0x12675b, gold = 0xffbb27, wood = 0xa4552a, bark = 0x75392c;
const half = 1.24, lane = 0.42, base = 0.156, rise = 1.37, top = base + rise;
const gate = top + 1.287;

// The two tracks follow the same slope, easing to level ground before the
// turntables. Positive local Z points downhill.
function height(z) {
  const t = clamp((half - z) / (2 * half), 0, 1);
  return base + rise * t * t * (3 - 2 * t);
}
function pitch(z) {
  return Math.atan(0.75 * rise / half * Math.max(0, 1 - (z / half) ** 2));
}

const terrain = new Map();
function surface(g, name, color, build) {
  if (!terrain.has(name)) {
    const faces = [];
    build((a, b, c, d) => faces.push(...a, ...b, ...c, ...a, ...c, ...d));
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(faces, 3));
    geometry.computeVertexNormals();
    terrain.set(name, new T.Mesh(geometry, new T.MeshLambertMaterial({ color })));
  }
  g.add(terrain.get(name).clone());
}

function slope(g) {
  const stations = [-2.038, ...Array.from({ length: 25 }, (_, i) => half * (i / 12 - 1)), 2.038];
  function section(name, color, width, upper, lower) {
    surface(g, name, color, quad => {
      const row = stations.map(z => {
        const y = height(z);
        return [[-width, y + upper, z], [width, y + upper, z], [width, lower(y), z], [-width, lower(y), z]];
      });
      for (let i = 1; i < row.length; i++) {
        const [a, b, c, d] = row[i - 1], [e, f, h, k] = row[i];
        quad(a, e, f, b);
        quad(a, d, k, e);
        quad(b, f, h, c);
      }
      quad(...row[0]);
      quad(...row.at(-1).reverse());
    });
  }
  section('cliff', 0x6588af, 1.011, -0.085, () => 0);
  section('ice', snow, 1.058, 0, y => y - 0.095);
  // A ribbon around both turns, with a dark conveyor on the uphill side.
  for (const s of sides) {
    const x = lane * s;
    surface(g, s > 0 ? 'run' : 'belt', s > 0 ? 0x93d9f9 : 0x286183, quad => {
      for (let i = 1; i <= 24; i++) {
        const point = (z, side) => [x + 0.271 * side, height(z) + 0.008, z];
        const a = stations[i], b = stations[i + 1];
        quad(point(a, -1), point(b, -1), point(b, 1), point(a, 1));
      }
    });
    surface(g, 'turn' + s, 0x93d9f9, quad => {
      const point = (i, radius) => {
        const t = Math.PI * i / 16;
        return [s * radius * Math.cos(t), height(half * s) + 0.008, s * (half + radius * Math.sin(t))];
      };
      for (let i = 0; i < 16; i++)
        quad(point(i, 0.149), point(i + 1, 0.149), point(i + 1, 0.691), point(i, 0.691));
    });
  }
}

function hill(g, { round, box, leaves, group }) {
  slope(g);
  // Start arch with three dark sockets for stored bonus runs.
  for (const s of sides) {
    const x = lane + s * 0.395;
    round(g, navy, x, top + 0.608, -half, 0.044, 1.216, 1, 8);
    for (let i = 0; i < 6; i++)
      round(g, i % 2 ? snow : red, x, top + 0.122 + i * 0.176, -half, 0.052, 0.176, 1, 8);
  }
  box(g, red, lane, gate, -half, 1.051, 0.291, 0.187, 0.047);
  box(g, snow, lane, gate + 0.144, -half, 1.09, 0.07, 0.216, 0.026);
  for (let i = -1; i <= 1; i++)
    round(g, navy, lane + i * 0.256, gate, -half + 0.095, 0.109, 0.052).rotation.x = Math.PI / 2;

  for (const s of sides) {
    // Rollers and wind flags alongside the lift and racing lane.
    const z = s * half;
    round(g, navy, -lane, height(z) + 0.009, z, 0.043, 0.584, 1, 8).rotation.z = Math.PI / 2;
    for (const side of sides)
      round(g, gold, -lane + side * 0.309, height(z) + 0.018, z, 0.079, 0.067, 1, 8).rotation.z = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const pos = -0.73 + i * 0.806, x = 0.899 * s;
      round(g, navy, x, height(pos) + 0.195, pos, 0.033, 0.45, 1, 6);
      box(g, s > 0 ? red : mint, x, height(pos) + 0.336, pos + 0.132, 0.053, 0.164, 0.291);
      leaves(g, gold, x, height(pos) + 0.448, pos, 0.1, 0.1, 0.1);
    }
    for (let i = 0; i < 4; i++) {
      const z = -1.68 + i * 0.494;
      const crag = group(g, s * 1.013, 0, z);
      const h = height(z) * (i % 2 ? 0.612 : 0.799);
      round(crag, 0x88afc8, 0, h / 2, 0, 0.361, h, 0.524, 6);
      round(crag, snow, 0, h, 0, 0.211, 0.119, 0.75, 6);
    }
  }
  for (const [x, z, scale] of [[-0.815, -1.782, 1], [0.83, 1.759, 0.79], [-0.88, 1.603, 0.566]]) {
    const fir = group(g, x, height(z), z);
    fir.scale.setScalar(scale);
    round(fir, wood, 0, 0.124, 0, 0.074, 0.247, 1, 7);
    round(fir, pine, 0, 0.429, 0, 0.311, 0.566, 0.1, 8);
    round(fir, mint, 0, 0.674, 0, 0.246, 0.534, 0.08, 8);
    round(fir, snow, 0, 0.802, 0, 0.177, 0.367, 0.07, 8);
  }
}

function sled(g, { box, leaves, round }) {
  for (const s of sides) {
    // Curled steel runners, wooden bench and tucked boots.
    box(g, navy, s * 0.16, 0.032, 0, 0.043, 0.057, 0.426);
    for (const z of sides)
      box(g, navy, s * 0.16, 0.063, z * 0.268, 0.044, 0.055, 0.157).rotation.x = -z * 0.544;
    box(g, wood, s * 0.16, 0.104, 0, 0.064, 0.104, 0.358);
    box(g, navy, s * 0.088, 0.254, 0.099, 0.12, 0.125, 0.285).rotation.x = -0.21;
    box(g, bark, s * 0.094, 0.249, 0.244, 0.123, 0.148, 0.111, 0.029);
  }
  box(g, red, 0, 0.16, 0, 0.422, 0.066, 0.446);
}

function rider(g, { box, leaves, round }) {
  const coat = 0xff6d21, skin = 0xffbc8e;
  for (const s of sides) {
    leaves(g, coat, s * 0.149, 0.41, 0.018, 0.126, 0.142, 0.262, 1).rotation.x = 0.464;
    leaves(g, mint, s * 0.162, 0.361, 0.146, 0.124, 0.119, 0.135, 1);
  }
  leaves(g, coat, 0, 0.373, -0.057, 0.34, 0.404, 0.295, 1);
  round(g, mint, 0, 0.518, -0.048, 0.169, 0.077);
  box(g, mint, 0, 0.504, -0.236, 0.109, 0.049, 0.296).rotation.x = 0.23;
  leaves(g, skin, 0, 0.685, -0.033, 0.424, 0.407, 0.441, 2);
  for (const s of sides) {
    leaves(g, navy, s * 0.076, 0.693, 0.166, 0.042, 0.06, 0.036, 1);
    leaves(g, red, s * 0.122, 0.625, 0.132, 0.056, 0.036, 0.022);
    box(g, bark, s * 0.024, 0.614, 0.168, 0.052, 0.014, 0.018).rotation.z = s * 0.442;
  }
  leaves(g, red, 0, 0.805, -0.044, 0.461, 0.309, 0.466, 1);
  round(g, gold, 0, 0.775, -0.043, 0.232, 0.074, 0.99);
  leaves(g, snow, 0.061, 0.961, -0.079, 0.149, 0.149, 0.149, 1);
}

function cabin(g, { round, box, leaves }) {
  // A steep A-frame with frosted windows, a wreath and a stack of split logs.
  round(g, snow, 0, 0.051, 0, 1.178, 0.102, 0.973, 16);
  const wall = round(g, wood, 0, 0.692, 0, 0.992, 1.192, 1, 3);
  wall.scale.z = 1.181;
  wall.rotation.x = -Math.PI / 2;
  for (const s of sides) {
    box(g, bark, s * 0.452, 0.986, 0, 2.035, 0.118, 1.382).rotation.z = -s * 1.092;
    box(g, snow, s * 0.501, 1.046, 0, 2.083, 0.143, 1.421, 0.042).rotation.z = -s * 1.092;
    for (let i = 0; i < 4; i++) {
      const z = i * 0.312 - 0.521;
      round(g, ice, s * 0.966, 0.105, z, 0.011, 0.148, 4, 5);
    }
    const z = s * 0.612;
    round(g, bark, 0, 1.181, z, 0.207, 0.073).rotation.x = Math.PI / 2;
    round(g, gold, 0, 1.181, z * 1.065, 0.157, 0.027).rotation.x = Math.PI / 2;
    box(g, snow, 0, 1.181, z * 1.096, 0.034, 0.327, 0.019);
    box(g, snow, 0, 1.181, z * 1.096, 0.327, 0.034, 0.019);
    box(g, navy, s * 0.417, 0.552, 0.616, 0.17, 0.271, 0.069);
    box(g, gold, s * 0.417, 0.556, 0.66, 0.123, 0.172, 0.03);
    box(g, red, s * 0.417, 0.426, 0.66, 0.187, 0.045, 0.082);
  }
  box(g, snow, 0, 1.954, 0, 0.213, 0.138, 1.426, 0.045);
  box(g, bark, 0, 0.533, 0.618, 0.517, 0.87, 0.071);
  box(g, red, 0, 0.524, 0.654, 0.401, 0.754, 0.055);
  box(g, wood, 0, 0.144, 0.815, 0.638, 0.086, 0.281);
  leaves(g, gold, 0.139, 0.465, 0.712, 0.082, 0.082, 0.071);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    leaves(g, i % 2 ? pine : mint, 0.11 * Math.sin(a), 0.682 + 0.11 * Math.cos(a), 0.701, 0.114, 0.114, 0.094);
  }
  box(g, gold, 0, 0.578, 0.744, 0.13, 0.061, 0.031);
  box(g, red, 0.439, 1.745, -0.317, 0.231, 0.967, 0.266);
  box(g, navy, 0.439, 2.202, -0.317, 0.301, 0.086, 0.338);
  box(g, snow, 0.439, 2.26, -0.317, 0.319, 0.074, 0.357, 0.02);
  box(g, bark, 0.439, 2.303, -0.317, 0.172, 0.023, 0.207);
  for (const [x, y] of [[-0.545, 0.189], [-0.731, 0.189], [-0.638, 0.347]]) {
    round(g, bark, x, y, 0.744, 0.093, 0.292, 1, 8).rotation.x = Math.PI / 2;
    round(g, 0xffc882, x, y, 0.896, 0.067, 0.022, 1, 8).rotation.x = Math.PI / 2;
  }
}

function snowman(g, { round, leaves, box }) {
  round(g, ice, 0, 0.052, 0, 0.816, 0.104, 0.921, 14);
  leaves(g, snow, 0, 0.605, 0, 1.311, 1.161, 1.311, 2);
  leaves(g, snow, 0, 1.36, 0, 1.001, 0.936, 1.001, 2);
  for (const s of sides) {
    leaves(g, navy, s * 0.172, 1.433, 0.449, 0.096, 0.124, 0.094, 1);
    leaves(g, 0xff9985, s * 0.272, 1.314, 0.409, 0.139, 0.078, 0.036, 1);
    round(g, bark, s * 0.786, 1.014, 0, 0.047, 0.82, 0.763, 7).rotation.z = -s * 0.997;
    round(g, bark, s * 0.928, 1.21, 0, 0.033, 0.224, 0.761, 6).rotation.z = s * 0.131;
    leaves(g, red, s * 1.094, 1.229, 0, 0.211, 0.208, 0.216, 1);
  }
  for (let i = -2; i <= 2; i++)
    leaves(g, navy, i * 0.078, 1.201 + 0.019 * i * i, 0.463, 0.046, 0.051, 0.047);
  for (const y of [0.457, 0.694, 0.901])
    leaves(g, navy, 0, y, y > 0.8 ? 0.547 : 0.631, 0.103, 0.103, 0.103);
  round(g, 0xff7926, 0, 1.357, 0.647, 0.116, 0.407, 0.113, 9).rotation.x = 1.49;
  round(g, red, 0, 1.051, 0, 0.471, 0.173, 0.873, 14);
  box(g, red, -0.253, 0.869, 0.514, 0.159, 0.504, 0.084).rotation.x = -0.455;
  for (let i = 0; i < 2; i++)
    box(g, gold, -0.253, 0.679 + i * 0.079, 0.598 - i * 0.038, 0.166, 0.042, 0.103).rotation.x = -0.455;
  round(g, navy, 0, 1.723, 0, 0.469, 0.081, 1, 16);
  round(g, navy, 0, 1.933, 0, 0.302, 0.411, 1.136, 14);
  round(g, gold, 0, 1.825, 0, 0.318, 0.117, 1.028, 14);
  for (const s of sides)
    leaves(g, mint, 0.208 + s * 0.072, 1.923, 0.254, 0.094, 0.216, 0.079, 1).rotation.z = -s * 0.621;
  leaves(g, red, 0.208, 1.826, 0.275, 0.116, 0.116, 0.119, 1);
}

const tiers = [[0.647, 0.931, 0.919], [1.124, 0.778, 0.841], [1.559, 0.605, 0.782], [1.957, 0.456, 0.849]];
function tree(g, { round, box, group }) {
  round(g, snow, 0, 0.056, 0, 1.041, 0.112, 0.96, 16);
  round(g, bark, 0, 0.458, 0, 0.172, 0.732, 0.84, 9);
  for (const [i, [y, r, h]] of tiers.entries()) {
    round(g, i % 2 ? 0x138060 : pine, 0, y + h / 2, 0, r, h, 0.035);
    round(g, snow, 0, y + h * 0.7, 0, r * 0.692, h * 0.658, 0.04);
  }
  for (const [i, color] of [red, mint, gold].entries()) {
    const gift = group(g, (i - 1) * 0.461, 0.11, i === 1 ? 0.748 : 0.533);
    gift.rotation.y = 0.523 * (i - 1);
    const h = [0.322, 0.244, 0.402][i];
    box(gift, color, 0, h / 2, 0, 0.395, h, 0.341, 0.03);
    box(gift, snow, 0, h / 2, 0, 0.076, h + 0.013, 0.355);
    box(gift, snow, 0, h / 2, 0, 0.406, h + 0.014, 0.076);
    for (const s of sides) box(gift, snow, s * 0.051, h + 0.035, 0, 0.134, 0.05, 0.053).rotation.z = s * 0.484;
  }
}

function lights(g, { leaves }) {
  for (const [i, [y, r]] of tiers.entries()) {
    const count = 12 - i * 2;
    for (let j = 0; j < count; j++) {
      const a = (2 * j + i) * Math.PI / count;
      leaves(g, [gold, red, 0x39e5fb, 0xfff185][(j + i) % 4],
        (r - 0.106) * Math.sin(a), y + 0.101, (r - 0.106) * Math.cos(a), 0.149, 0.16, 0.149);
    }
  }
  surface(g, 'star', 0xffd12a, quad => {
    const point = (i, radius) => [radius * Math.sin(i * Math.PI / 5), 2.913 + radius * Math.cos(i * Math.PI / 5), 0];
    for (let i = 0; i < 10; i += 2) {
      const a = point(i, 0.271), b = point(i - 1, 0.134), c = point(i + 1, 0.134);
      quad(a, b, [0, 2.913, 0.103], c);
      quad(a, c, [0, 2.913, -0.103], b);
    }
  });
}

function slat(g, { box }) {
  box(g, gold, 0, 0, 0, 0.465, 0.017, 0.065);
}
function credit(g, { round }) {
  round(g, gold, 0, 0, 0, 0.083, 0.032).rotation.x = Math.PI / 2;
}

const toys = [hill, cabin, snowman, tree];
const slats = 9;
export function winterBadge(g, variant, kit) {
  toys[variant](g, kit);
  if (variant === 0) {
    const start = kit.group(g, lane, top + 0.047, -half);
    sled(start, kit);
    rider(start, kit);
    for (let i = 0; i < slats; i++) {
      const z = half * (1 - 2 * (i + 0.5) / slats);
      const tread = kit.group(g, -lane, height(z) + 0.022, z);
      tread.rotation.x = pitch(z);
      slat(tread, kit);
    }
  } else if (variant === 3) lights(g, kit);
}

const descent = 2.15, turn = 1.47, tow = 3.86;
const length = descent + 2 * turn + tow, interval = length + 0.59;
const names = ['hill', 'cabin', 'snowman', 'tree'];
function ease(t) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}

// One continuous oval. The two semicircles turn the rider around on level
// snow. While climbing, the yellow slats travel exactly as far as the sled.
function ride(t) {
  let x = lane, z = -half, yaw = 0, tilt = 0;
  const up = ease((t - descent - turn) / tow);
  if (t < descent) {
    z += 2 * half * ease((t / descent) ** 1.32);
    tilt = pitch(z);
  } else if (t < descent + turn) {
    yaw = -Math.PI * ease((t - descent) / turn);
    x = lane * Math.cos(yaw);
    z = half - lane * Math.sin(yaw);
  } else if (t < descent + turn + tow) {
    x = -lane;
    z = half - 2 * half * up;
    yaw = -Math.PI;
    tilt = -pitch(z);
  } else {
    yaw = -Math.PI * (1 + ease((t - descent - turn - tow) / turn));
    x = lane * Math.cos(yaw);
    z -= lane * Math.sin(yaw);
  }
  return { x, y: height(z) + 0.047, z, yaw, tilt, up };
}

export function winterView(world, batch, kit) {
  const glow = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const templates = new Map(), meshes = new Map(), pose = new T.Object3D();
  const hinge = new T.Matrix4(), lean = new T.Matrix4();
  // The same renderer shows both the player's layout and temporary trials.
  // Service sessions survive layout edits. A trial's state can be collected
  // as soon as the game drops that session, without touching the real one.
  const sessions = new WeakMap();
  function stateFor(key) {
    if (!sessions.has(key)) sessions.set(key, { time: 0, progress: 0, credits: 0, frost: 0, loaded: new Map() });
    return sessions.get(key);
  }
  let state = stateFor(world), hills = [], figures = [];

  function resize(name, model, count, luminous = false) {
    const old = meshes.get(name);
    if (old?.instanceMatrix.count === count) return;
    if (old) {
      old.removeFromParent();
      old.dispose();
      meshes.delete(name);
    }
    if (!count) return;
    if (!templates.has(name)) {
      const group = new T.Group();
      model(group, kit);
      templates.set(name, batch(group));
    }
    const source = templates.get(name);
    const mesh = new T.InstancedMesh(source.geometry, luminous ? glow : source.material, count);
    mesh.name = 'winter-' + name;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = !luminous;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    meshes.set(name, mesh);
    world.add(mesh);
  }

  function put(name, i, item, x = 0, y = 0, z = 0, yaw = 0, angle = 0, scale = 1) {
    const a = item.yaw ?? 0, sin = Math.sin(a), cos = Math.cos(a);
    pose.position.set(item.x + x * cos + z * sin, item.elevation + y, item.z + z * cos - x * sin);
    pose.rotation.set(angle, yaw + a, 0, 'YXZ');
    pose.scale.setScalar(scale);
    pose.updateMatrix();
    const mesh = meshes.get(name);
    mesh.setMatrixAt(i, pose.matrix);
    if (i === 0) mesh.instanceMatrix.needsUpdate = true;
  }

  function draw() {
    const { time, progress, credits, frost } = state;
    glow.color.setScalar(1.02 + 0.22 * Math.sin(time * 2.22));
    figures.forEach((item, i) => put('snowman', i, item, 0, 0, 0, 0, 0, 0.8 + frost * 0.2));
    if (!hills.length) return;
    const sled = ride(progress);
    const lamps = meshes.get('credit');
    lamps.count = 0;
    // The boots stay on the runners while the child leans at the hips to
    // keep looking ahead on the descent and on the uphill conveyor.
    hinge.makeTranslation(0, 0.25, -0.057).multiply(lean.makeRotationX(-0.74 * sled.tilt));
    hinge.multiply(lean.makeTranslation(0, -0.25, 0.057));
    const riders = meshes.get('rider');
    riders.instanceMatrix.needsUpdate = true;
    hills.forEach((item, i) => {
      put('sled', i, item, sled.x, sled.y, sled.z, sled.yaw, sled.tilt);
      riders.setMatrixAt(i, pose.matrix.multiply(hinge));
      for (let j = 0; j < slats; j++) {
        const u = ((j + 0.5) / slats + sled.up) % 1;
        const z = half * (1 - 2 * u);
        const scale = clamp(Math.min(u, 1 - u) * 28, 0.001, 1);
        put('slat', i * slats + j, item, -lane, height(z) + 0.022, z, 0, pitch(z), scale);
      }
      for (let j = 0; j < credits; j++)
        put('credit', lamps.count++, item, lane + (j - 1) * 0.256, gate, -half + 0.125);
    });
    lamps.visible = lamps.count > 0;
  }

  function sync(town) {
    const groups = names.map(() => []);
    for (const item of town.items) {
      if (item.type === 'winter') groups[item.variant].push({ ...item, elevation: heightAt(town, item) });
    }
    hills = groups[0];
    figures = groups[2];
    groups.forEach((items, i) => {
      resize(names[i], toys[i], items.length);
      if (i !== 2) items.forEach((item, j) => put(names[i], j, item));
    });
    resize('lights', lights, groups[3].length, true);
    groups[3].forEach((item, i) => put('lights', i, item));
    resize('sled', sled, hills.length);
    resize('rider', rider, hills.length);
    resize('slat', slat, hills.length * slats);
    resize('credit', credit, hills.length * 3, true);
    draw();
  }

  // Services keeps a load assigned until the plough unloads. Count the
  // pickup only once, even if an edit recreates the job during that trip.
  function pickups(stops) {
    const { loaded } = state;
    for (const id of loaded.keys()) {
      if (stops?.get(id)?.car !== loaded.get(id)) loaded.delete(id);
    }
    if (!stops) return;
    for (const [id, job] of stops) {
      if (job.variant !== 7 || job.car == null || loaded.has(id)) continue;
      loaded.set(id, job.car);
      // Remember the load even when the hill is hidden, so enabling the
      // winter pack mid-trip cannot earn a lap for an earlier pickup.
      if (hills.length) state.credits = Math.min(3, state.credits + 1);
    }
  }

  function step(dt, stops, seconds, session = world) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    state = stateFor(session);
    const next = Number.isFinite(seconds) ? seconds : state.time + dt;
    // A fresh service clock belongs to another city or a new play session.
    if (next < state.time) {
      state.progress = state.credits = state.frost = 0;
      state.loaded.clear();
    }
    state.time = next;
    pickups(stops);
    const winter = isWinter(next);
    state.frost = clamp(state.frost + (winter ? dt : -dt) * 0.67, 0, 1);
    if (!hills.length) state.progress = 0;
    if (!meshes.size) return;
    // Finish the current lap when winter ends. Every cleared pile then
    // buys one complete extra lap on all hills, up to three in reserve.
    if (hills.length && (state.progress || winter || state.credits)) {
      if (!state.progress && !winter) state.credits--;
      state.progress += dt;
      if (state.progress >= interval) state.progress = 0;
    }
    draw();
  }
  return { sync, step, materials: [glow] };
}
