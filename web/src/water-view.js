import { ferryRoutes } from './ferry.js';
import * as T from 'three';
import { distance, point, project, radius, roadWidth } from './map.js';
import { RIVER_WIDTH, WATER_BANK, waterGap } from './water.js';

const half = RIVER_WIDTH / 2;
const tau = Math.PI * 2;
const fract = x => x - Math.floor(x);

// Arc length, not sample index, drives both spacing and animation. A short
// hand-drawn bend should not make a ripple slow down or add extra plants.
function path(shape) {
  const lake = shape.kind === 'lake', points = shape.points;
  const segments = [];
  let length = 0, area = 0;
  for (let i = 0; i < points.length - (lake ? 0 : 1); i++) {
    const a = points[i], b = points[(i + 1) % points.length], d = distance(a, b);
    segments.push({ a, b, start: length, end: length + d,
      dx: (b.x - a.x) / d, dz: (b.z - a.z) / d, angle: Math.atan2(b.z - a.z, b.x - a.x) });
    length += d;
    area += a.x * b.z - a.z * b.x;
  }
  return { shape, lake, segments, length, area: area / 2 };
}

function sample(route, s) {
  const { segments } = route;
  let lo = 0, hi = segments.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid].end < s) lo = mid + 1;
    else hi = mid;
  }
  const { a, dx, dz, start } = segments[lo];
  return { x: a.x + dx * (s - start), z: a.z + dz * (s - start), dx, dz };
}

// Build the whole map from the outside in. All banks sit below all water,
// so connecting a river to a lake cuts a mouth through both shorelines.
// Equal-height faces always have identical paint and an upward normal.
function surface(routes) {
  const positions = [], colors = [], tint = new T.Color();
  let y;
  function triangle(a, b, c) {
    if ((b.x - a.x) * (c.z - a.z) > (b.z - a.z) * (c.x - a.x)) [b, c] = [c, b];
    positions.push(a.x, y, a.z, b.x, y, b.z, c.x, y, c.z);
    for (let i = 0; i < 3; i++) colors.push(tint.r, tint.g, tint.b);
  }
  function arc(p, r, angle, delta) {
    const n = Math.ceil(Math.abs(delta) / (Math.PI / 10));
    const at = a => point(p.x + r * Math.cos(a), p.z + r * Math.sin(a));
    let last = at(angle);
    for (let i = 1; i <= n; i++) {
      const next = at(angle + delta * i / n);
      triangle(p, last, next);
      last = next;
    }
  }
  function stroke({ lake, segments }, r) {
    let previous = lake ? segments.at(-1) : null;
    for (const edge of segments) {
      const { a, b, dx, dz, angle } = edge;
      const offset = (p, side) => point(p.x - dz * side, p.z + dx * side);
      const left = offset(a, r), right = offset(b, -r);
      triangle(left, right, offset(b, r));
      triangle(left, right, offset(a, -r));
      if (previous) {
        const turn = angle - previous.angle;
        const delta = Math.atan2(Math.sin(turn), Math.cos(turn));
        arc(a, r, previous.angle - Math.sign(delta) * Math.PI / 2, delta);
      } else arc(a, r, angle + Math.PI / 2, Math.PI);
      previous = edge;
    }
    if (!lake) arc(previous.b, r, previous.angle - Math.PI / 2, Math.PI);
  }
  function fill(points) {
    const contour = points.map(p => new T.Vector2(p.x, p.z));
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(contour, [])) triangle(points[a], points[b], points[c]);
  }
  const layers = [
    [0x80b74e, WATER_BANK, WATER_BANK],
    [0xe8c481, 0.116, 0.116],
    [0x9eeedd, 0.037, 0.037],
    [0x34cbd4, -0.07, 0],
    [0x1eadd6, -0.275, -0.31],
  ];
  layers.forEach(([color, river, shore], i) => {
    tint.setHex(color);
    y = 0.002 + i * 0.003;
    for (const route of routes) {
      if (!route.lake) stroke(route, half + river);
      else if (shore > 0) stroke(route, shore);
      else if (!shore) fill(route.shape.points);
      else {
        // Only contract convex lakes. Scaling a concave outline about its
        // centre could carry a triangle across a narrow inlet onto land.
        const { shape: { points }, segments, area } = route;
        const convex = segments.every(({ dx, dz }, j) => {
          const next = segments[(j + 1) % segments.length];
          return (dx * next.dz - dz * next.dx) * area >= 0;
        });
        if (!convex) fill(points);
        else {
          const x = points.reduce((v, p) => v + p.x, 0) / points.length;
          const z = points.reduce((v, p) => v + p.z, 0) / points.length;
          const scale = Math.max(0.58, 1 + shore / Math.sqrt(Math.abs(area) / Math.PI));
          fill(points.map(p => point(x + (p.x - x) * scale, z + (p.z - z) * scale)));
        }
      }
    }
  });
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function reeds(g, { round, leaves }) {
  for (let i = -1; i <= 1; i++) {
    const h = i ? 0.29 : 0.422;
    round(g, 0x50852f, i * 0.112, h / 2, 0, 0.02, h, 0.81, 5);
    round(g, 0xae5728, i * 0.112, h, 0, 0.046, 0.142, 0.89, 6);
    leaves(g, i ? 0x7ab637 : 0x98ca43, i * 0.136, 0.129, 0.046, 0.102, 0.381, 0.091).rotation.z = -i * 0.57;
  }
}

function lilies(g, { round, leaves }) {
  round(g, 0x39a465, 0, 0.027, 0, 0.212, 0.02, 1, 10);
  round(g, 0x71ba42, 0.212, 0.031, -0.144, 0.116, 0.024, 1, 8);
  for (let i = 0; i < 5; i++) {
    const a = tau * i / 5;
    leaves(g, 0xff9ec5, 0.069 * Math.sin(a), 0.09, 0.069 * Math.cos(a), 0.124, 0.128, 0.124);
  }
  leaves(g, 0xffd24b, 0, 0.126, 0, 0.126, 0.096, 0.126);
}

function stones(g, { leaves }) {
  leaves(g, 0x92a4ae, -0.086, 0.075, 0, 0.354, 0.266, 0.241);
  leaves(g, 0xbbbdb3, 0.119, 0.051, 0.035, 0.238, 0.163, 0.216);
}

function roomFor(route, p, r) {
  if (waterGap(route.shape, p) > 0) return false;
  return !route.lake || route.segments.every(({ a, b }) => distance(p, project(p, a, b)) >= r);
}

function decorate(town, routes, parts) {
  const root = new T.Group(), placed = [];
  const nodes = new Map((town.nodes ?? []).map(n => [n.id, n]));
  // Leave the ramps and sailing lanes clear of shoreline decorations.
  const shipping = (town.freighters ?? []).map(r => r.points);
  for (const { from, to, points } of ferryRoutes(town)) shipping.push([from, ...points, to]);
  const details = [reeds, stones, lilies, stones, reeds, lilies];
  for (const route of routes) {
    const count = Math.min(20, Math.max(1, Math.round(route.length / (route.lake ? 2.44 : 1.94))));
    for (let i = 0; i < count; i++) {
      if (placed.length === 64) return root;
      const t = (i + 0.21 + 0.51 * fract(i * 0.618)) / count;
      const { x, z, dx, dz } = sample(route, route.length * t);
      const side = route.lake ? -Math.sign(route.area) : i % 2 ? -1 : 1;
      const at = d => point(x - side * dz * d, z + side * dx * d);
      const edge = route.lake ? 0 : half;
      const shore = at(edge + 0.092);
      // A bank can disappear under a second waterway, or under a second
      // bend of the same stream. Never grow reeds out of the open water.
      if (waterGap(route.shape, shore) < 0.065 ||
          routes.some(other => other !== route && waterGap(other.shape, shore) < 0.36)) continue;
      const detail = details[i % details.length];
      const p = detail === lilies ? at(edge - 0.51) : shore;
      if (detail === lilies && !roomFor(route, p, 0.38)) continue;
      if (shipping.some(points => points.some((b, j) =>
        j && distance(p, project(p, points[j - 1], b)) < 1.01))) continue;
      if (placed.some(q => distance(p, q) < 0.87)) continue;
      if (town.items?.some(o => distance(p, o) < radius(o.type) + 0.33)) continue;
      if (town.fences?.some(f => distance(p, project(p, f, f.end)) < 0.43)) continue;
      if (town.edges?.some(e => distance(p, project(p, nodes.get(e.a), nodes.get(e.b))) < roadWidth(e) / 2 + 0.33)) continue;
      const group = parts.group(root, p.x, 0.012, p.z);
      group.rotation.y = Math.atan2(-dz, dx);
      detail(group, parts);
      placed.push(p);
    }
  }
  return root;
}

function currents(routes) {
  const waves = [], perShape = Math.min(18, Math.floor(128 / routes.length));
  for (const route of routes) {
    const count = Math.min(perShape, Math.max(1, Math.round(route.lake ? Math.abs(route.area) / 4.3 : route.length / 2.8)));
    if (!route.lake) {
      for (let i = 0; i < count; i++) waves.push({ route, start: route.length * (i + 0.37) / count });
    } else {
      const xs = route.shape.points.map(p => p.x), zs = route.shape.points.map(p => p.z);
      const x = Math.min(...xs), z = Math.min(...zs), w = Math.max(...xs) - x, h = Math.max(...zs) - z;
      for (let i = 0, n = 0; i < count * 8 && n < count; i++) {
        const p = point(x + w * fract(0.5 + i * 0.618), z + h * fract(0.5 + i * 0.414));
        if (roomFor(route, p, 0.51)) {
          waves.push(p);
          n++;
        }
      }
    }
  }
  return waves;
}

export function waterView(world, batch, parts) {
  const root = new T.Group(), pose = new T.Object3D();
  root.name = 'water';
  world.add(root);
  const blue = new T.MeshLambertMaterial({ vertexColors: true });
  const sheen = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const glint = new T.Group();
  for (const s of [-1, 1]) parts.box(glint, 0xe7fff9, s * 0.092, 0, 0, 0.214, 0.009, 0.041).rotation.y = s * 0.31;
  parts.box(glint, 0x83eeee, 0.097, 0, -0.128, 0.211, 0.009, 0.034);
  const ripple = batch(glint).geometry;
  let key, time = 0, waves = [], glints;

  function step(dt) {
    if (!glints) return;
    if (Number.isFinite(dt) && dt > 0) time += dt;
    waves.forEach((wave, i) => {
      const phase = time * 1.68 + i * 2.399;
      let size = 0.79 + 0.21 * Math.sin(phase);
      if (wave.route) {
        const { route } = wave;
        const s = (wave.start + time * 0.69) % route.length;
        // Blend the transverse offset through bends, shrinking it on a
        // hairpin instead of jumping from one side of the channel to the other.
        const { x, z } = sample(route, s);
        const from = sample(route, Math.max(0, s - 0.28));
        const to = sample(route, Math.min(route.length, s + 0.28));
        const dx = to.x - from.x, dz = to.z - from.z;
        const offset = 0.57 * Math.sin(phase * 0.52);
        pose.position.set(x + dz * offset, 0.026, z - dx * offset);
        pose.rotation.y = Math.atan2(dx, dz);
        size *= Math.min(1, s * 2, (route.length - s) * 2);
      } else {
        pose.position.set(wave.x + 0.083 * Math.sin(phase), 0.028, wave.z + 0.064 * Math.cos(phase));
        pose.rotation.y = 0.124 * Math.cos(phase);
      }
      pose.scale.setScalar(size);
      pose.updateMatrix();
      glints.setMatrixAt(i, pose.matrix);
    });
    glints.instanceMatrix.needsUpdate = true;
  }

  function sync(town) {
    const water = town.water ?? [];
    const next = water.length ? JSON.stringify([water, town.nodes, town.edges, town.items, town.fences, town.ferries, town.freighters]) : '';
    if (next === key) return;
    key = next;
    for (const mesh of root.children) {
      if (mesh.isInstancedMesh) mesh.dispose();
      else mesh.geometry.dispose();
    }
    root.clear();
    glints = null;
    waves = [];
    if (!water.length) return;
    const routes = water.map(path);
    const sheet = new T.Mesh(surface(routes), blue);
    sheet.name = 'water-surface';
    sheet.receiveShadow = true;
    root.add(sheet);
    const details = decorate(town, routes, parts);
    if (details.children.length) root.add(batch(details));
    waves = currents(routes);
    if (waves.length) {
      glints = new T.InstancedMesh(ripple, sheen, waves.length);
      glints.name = 'ripples';
      glints.frustumCulled = false;
      glints.instanceMatrix.setUsage(T.DynamicDrawUsage);
      root.add(glints);
      step(0);
    }
  }
  return { sync, step, materials: [blue, sheen] };
}
