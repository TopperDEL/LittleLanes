import * as T from 'three';
import { distance, point, project, simplify } from './map.js';
import { seasonAt, seasonProgress, snowCover } from './seasons.js';

const brush = 3.2, maxStrokes = 128, maxPoints = 256;
const valid = p => [p?.x, p?.z].every(n => Number.isFinite(n) && Math.abs(n) < 1e6);

function lengthOf(points) {
  let length = 0;
  for (let i = 1; i < points.length; i++) length += distance(points[i - 1], points[i]);
  return length;
}

export function validMeadows(town) {
  if (!town) return false;
  const strokes = town.meadows;
  if (strokes === undefined) return true;
  if (!Array.isArray(strokes) || strokes.length > maxStrokes) return false;
  let count = 0;
  for (const stroke of strokes) {
    const { r, points } = stroke ?? {};
    if (!Number.isFinite(r) || r < 0.4 || r > 20 || !Array.isArray(points) || !points.length ||
        points.length > maxPoints || !points.every(valid) || lengthOf(points) > 101 * r) return false;
    count += points.length;
  }
  return count <= 4096;
}

export function addMeadow(town, samples) {
  if (!Array.isArray(samples) || !samples.length || samples.length > 1024 || !samples.every(valid))
    return 'Wähle eine Stelle auf der Spielfläche.';
  // A tap is one round stamp. A drag remains one erasable stroke, even if
  // its centre line crosses existing roads, water or other meadows.
  const path = samples.every(p => distance(p, samples[0]) < 0.18) ? [samples[0]] : simplify(samples, 0.13);
  if (path.length > maxPoints || lengthOf(path) > 100 * brush) return 'Ziehe einen kürzeren Wiesenstreifen.';
  const stroke = { r: brush, points: path.map(p => point(p.x, p.z)) };
  const meadows = [...(town.meadows ?? []), stroke];
  if (!validMeadows({ meadows })) return 'Die Wiese ist voll. Entferne zuerst einen Pinselstrich.';
  town.meadows = meadows;
  return '';
}

export function hitMeadow(town, p) {
  if (!valid(p)) return -1;
  return town.meadows?.findLastIndex(({ points, r }) => points.some((b, i) =>
    distance(p, i ? project(p, points[i - 1], b) : b) <= r)) ?? -1;
}

const pi = Math.PI;
// Round caps and just the outer arc of each bend. Reuse the same footprint
// for the live brush and the saved surface, independent of sample spacing.
function stroke({ points, r }, put) {
  function arc(p, start, span) {
    const n = Math.ceil(16 * span / pi);
    const rim = a => put(p.x + r * Math.sin(a), p.z + r * Math.cos(a));
    for (let j = 0; j < n; j++) {
      put(p.x, p.z);
      rim(start + j * span / n);
      rim(start + (j + 1) * span / n);
    }
  }
  let previous;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], length = distance(a, b);
    if (!length) continue;
    const angle = Math.atan2(b.x - a.x, b.z - a.z);
    if (previous === undefined) arc(a, angle + pi / 2, pi);
    else {
      const turn = Math.atan2(Math.sin(angle - previous), Math.cos(angle - previous));
      arc(a, turn > 0 ? previous - pi / 2 : angle + pi / 2, Math.abs(turn));
    }
    const x = r * (b.z - a.z) / length, z = r * (a.x - b.x) / length;
    put(a.x + x, a.z + z); put(a.x - x, a.z - z); put(b.x - x, b.z - z);
    put(b.x - x, b.z - z); put(b.x + x, b.z + z); put(a.x + x, a.z + z);
    previous = angle;
  }
  if (previous === undefined) arc(points[0], 0, 2 * pi);
  else arc(points.at(-1), previous - pi / 2, pi);
}

export function meadowGuide(world) {
  const material = new T.MeshBasicMaterial({ color: 0x9fec5d, depthWrite: false });
  const geometry = new T.BufferGeometry();
  const ring = new T.RingGeometry(brush - 0.12, brush, 32).rotateX(-pi / 2).toNonIndexed().attributes.position;
  const vertices = new T.BufferAttribute(new Float32Array((maxPoints + 2) * 18 * 9), 3);
  geometry.setAttribute('position', vertices.setUsage(T.DynamicDrawUsage));
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'meadow-guide';
  mesh.visible = mesh.frustumCulled = false;
  mesh.renderOrder = -4;
  world.add(mesh);

  function show(points) {
    mesh.visible = false;
    if (!Array.isArray(points) || !points.length || points.length > maxPoints || !points.every(valid)) return;
    let count = 0;
    // Keep an idle brush hollow so the newly painted grass and flowers are
    // visible immediately on release. During a drag, fill the entire path.
    if (points.length === 1) {
      material.color.setHex(0x24e6a1);
      const { x, z } = points[0];
      for (let i = 0; i < ring.count; i++) vertices.setXYZ(count++, x + ring.getX(i), -0.003, z + ring.getZ(i));
    } else {
      material.color.setHex(0x9fec5d);
      stroke({ points, r: brush }, (x, z) => vertices.setXYZ(count++, x, -0.003, z));
    }
    geometry.setDrawRange(0, count);
    vertices.clearUpdateRanges();
    vertices.addUpdateRange(0, count * 3);
    vertices.needsUpdate = true;
    mesh.visible = true;
  }
  return { material, show, hide() { mesh.visible = false; } };
}

// World-space UVs keep the pattern continuous where strokes overlap. One
// small repeating texture serves the whole town, even far-apart meadows.
function turf() {
  const size = 128, data = new Uint8Array(size * size * 4);
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
    const a = 2 * pi * x / size, b = 2 * pi * z / size;
    const shade = 235 + 9 * Math.sin(2 * a + Math.cos(b)) + 8 * Math.cos(3 * b + Math.sin(a));
    data.fill(shade, 4 * (z * size + x), 4 * (z * size + x) + 3);
    data[4 * (z * size + x) + 3] = 255;
  }
  for (let i = 0; i < 26; i++) {
    const x = (7 + 37 * i) % size, z = (13 + 19 * i + 5 * i * i) % size;
    for (const s of [-1, 0, 1]) for (let j = 0; j < (s ? 4 : 6); j++) {
      const u = (x + Math.round((s + 0.36 * Math.sin(i)) * j * 0.83) + size) % size;
      const v = (z - j + size) % size;
      const start = 4 * (v * size + u);
      data.fill(i % 3 ? 184 : 255, start, start + 3);
    }
  }
  const map = new T.DataTexture(data, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function petals() {
  const positions = [], colors = [];
  // Five scalloped petals followed by the golden centre on the same flat layer.
  function disc(radii, count, green, blue) {
    for (let i = 0; i < count; i++) {
      positions.push(0, 0, 0);
      for (const j of [i, i + 1]) {
        const a = 2 * pi * j / count, r = radii[j % radii.length];
        positions.push(r * Math.sin(a), 0, r * Math.cos(a));
      }
      for (let j = 0; j < 3; j++) colors.push(1, green, blue);
    }
  }
  disc([0.43, 0.87, 1, 1, 0.87], 25, 1, 1);
  disc([0.31], 8, 0.48, 0.014);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const fract = x => x - Math.floor(x);
function seeds(strokes) {
  const seeds = [], limit = Math.floor(512 / strokes.length);
  for (const { points, r } of strokes) {
    // Seed in brush units, keeping the patch anchored when road width changes.
    const length = lengthOf(points), scale = r / brush;
    const count = Math.min(limit, Math.ceil((pi + 2 * length / r) * 2.8));
    const offset = fract((points[0].x * 0.34 + points[0].z * 0.56) / scale);
    let at = 0, j = 0;
    for (let i = 0; i < count; i++) {
      const d = length * (i + 0.5) / count;
      while (j + 1 < points.length && at + distance(points[j], points[j + 1]) < d) {
        at += distance(points[j], points[j + 1]);
        j++;
      }
      const a = points[j], b = points[j + 1] ?? a, t = (d - at) / (distance(a, b) || 1);
      const angle = 2 * pi * (i * 0.382 + offset), size = 0.23 * scale * (0.65 + 0.35 * fract(0.69 * i));
      const radius = (r - size) * Math.sqrt(fract(0.45 + 0.57 * i));
      seeds.push({
        x: a.x + (b.x - a.x) * t + radius * Math.sin(angle),
        z: a.z + (b.z - a.z) * t + radius * Math.cos(angle),
        angle, size, delay: fract(0.79 * i + offset) * 0.29,
      });
    }
  }
  return seeds.sort((a, b) => a.delay - b.delay);
}

const colors = { autumn: 0xcbb653, winter: 0xd9edff, spring: 0x9ade58, summer: 0x74c24d };
const smooth = T.MathUtils.smoothstep;

export function meadowView(world) {
  const grass = new T.MeshLambertMaterial({ depthWrite: false });
  const bloom = new T.MeshLambertMaterial({ vertexColors: true, depthWrite: false });
  const pose = new T.Object3D(), tint = new T.Color();
  let key, ground, flowers, buds, last, time = 0;

  function step(elapsed) {
    time = elapsed;
    if (!ground) return;
    const season = seasonAt(time), t = seasonProgress(time);
    const base = season === 'autumn' || season === 'winter' ? colors.autumn : colors.spring;
    if (season === 'winter' || season === 'spring')
      grass.color.setHex(base).lerp(tint.setHex(colors.winter), snowCover(time));
    else if (season === 'summer')
      grass.color.setHex(base).lerp(tint.setHex(colors.summer), smooth(t, 0, 0.25));
    else grass.color.setHex(colors.summer).lerp(tint.setHex(base), smooth(t, 0, 0.46));
    const growth = season === 'spring' ? Math.min(0.5, t) : season === 'summer' ? Math.max(0, 0.5 - t) : 0;
    if (last === growth) return;
    last = growth;
    flowers.count = 0;
    for (const { x, z, angle, size, delay } of buds) {
      if (growth <= delay) break;
      pose.position.set(x, -0.006, z);
      pose.rotation.y = angle;
      const radius = size * smooth(growth, delay, delay + 0.18);
      pose.scale.set(radius, 1, radius);
      pose.updateMatrix();
      flowers.setMatrixAt(flowers.count++, pose.matrix);
    }
    flowers.visible = flowers.count > 0;
    flowers.instanceMatrix.needsUpdate = true;
  }

  function sync(town) {
    const strokes = town.meadows ?? [], signature = JSON.stringify(strokes);
    if (key === signature) return;
    key = signature;
    if (ground) {
      ground.removeFromParent();
      ground.geometry.dispose();
      flowers.removeFromParent();
      flowers.dispose();
      flowers.geometry.dispose();
      ground = flowers = buds = null;
    }
    if (!strokes.length) return;
    grass.map ??= turf();
    const positions = [], uv = [];
    for (const path of strokes) stroke(path, (x, z) => {
      positions.push(x, -0.012, z);
      uv.push(x / 6, z / 6);
    });
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    ground = new T.Mesh(geometry, grass);
    ground.name = 'meadow';
    buds = seeds(strokes);
    flowers = new T.InstancedMesh(petals(), bloom, buds.length);
    flowers.name = 'meadow-flowers';
    flowers.frustumCulled = false;
    flowers.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const color = new T.Color(), palette = [0xfff9ec, 0xff81b3, 0xffd938, 0xfffbff, 0xe3b3ff];
    buds.forEach((seed, i) => flowers.setColorAt(i, color.setHex(palette[i % palette.length])));
    // Draw both opaque layers first, without writing depth. Even a tunnel
    // ramp below zero can cover them. Transparent roads follow both layers.
    ground.renderOrder = -6;
    flowers.renderOrder = -5;
    world.add(ground, flowers);
    last = undefined;
    step(time);
  }
  return { sync, step, materials: [grass, bloom] };
}

export function meadowBadge(g, variant, { round, leaves, group }) {
  round(g, 0x569934, 0, 0.08, 0, 1.05, 0.16, 1, 16);
  round(g, 0x97d840, 0, 0.18, 0, 1.06, 0.12, 0.97, 16);
  for (const [x, z, height, color] of [[-0.47, 0.25, 0.52, 0xff7da7], [0.05, -0.35, 0.82, 0xffffff], [0.48, 0.35, 0.39, 0xffdf62]]) {
    round(g, 0x299751, x, height / 2 + 0.24, z, 0.044, height, 1, 6);
    const head = group(g, x, height + 0.24, z);
    head.rotation.x = 0.83;
    for (let i = 0; i < 5; i++) {
      const a = 2 * pi * i / 5;
      leaves(head, color, 0.19 * Math.sin(a), 0, 0.19 * Math.cos(a), 0.28, 0.15, 0.28, 1);
    }
    leaves(head, 0xffa520, 0, 0.06, 0, 0.22, 0.15, 0.22, 1);
  }
}
