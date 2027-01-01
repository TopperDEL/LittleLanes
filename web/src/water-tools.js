import * as T from 'three';
import { distance, simplify } from './map.js';
import { MAX_WATER_POINTS, RIVER_WIDTH } from './water.js';

const closeRadius = 0.6;

// Keep the stroke open in memory. Rendering and storage connect the last
// point to the first, so a return to the start doesn't need a duplicate.
export function waterStroke(kind, path) {
  const points = simplify(path, kind === 'lake' ? 0.24 : 0.18);
  if (kind === 'lake' && points.length > 3 && distance(points[0], points.at(-1)) < closeRadius) points.pop();
  return points;
}

export class Shoreline {
  points = [];
  get started() { return this.points.length > 0; }
  get tip() {
    if (!this.started) return 'Seerand zeichnen oder nacheinander Uferpunkte antippen.';
    if (this.points.length < 3) return 'Tippe den nächsten Uferpunkt an.';
    if (this.points.length >= MAX_WATER_POINTS) return 'Zum Schließen den grünen Startpunkt antippen.';
    return 'Weiterzeichnen oder zum Schließen den grünen Startpunkt antippen.';
  }
  clear() { this.points = []; }
  undo() { this.points.pop(); }

  draft(samples, p) {
    const points = this.points.slice();
    if (!samples.length && !this.started) return { points };
    const tap = samples.every(q => distance(q, p) < 0.36);
    const stroke = tap ? [samples[0] ?? p] : waterStroke('lake', [...samples, p]);
    const gap = points.length ? distance(points[0], stroke.at(-1)) : Infinity;
    const closing = points.length >= 3 && gap < closeRadius;
    if (points.length >= MAX_WATER_POINTS) return { points, complete: closing };
    if (tap && gap < 0.18 && !closing) return { points };
    if (closing) stroke.pop();
    for (const q of stroke) {
      if (points.length === MAX_WATER_POINTS && stroke.length <= 2) break;
      if (!points.length || distance(points.at(-1), q) > 0.18) points.push(q);
    }
    // A straight drag gives the first two vertices. Only a traced outline
    // or an explicit return to the start commits the lake.
    return { points, complete: closing || (stroke.length >= 3 && points.length >= 3) };
  }
  preview(samples, p) { return this.draft(samples, p).points; }
  finish(samples, p) {
    const { points, complete } = this.draft(samples, p);
    if (complete) return points;
    this.points = points;
    return null;
  }
}

// One reusable mesh for the entire drag. Opaque depth at each pixel avoids
// dark joins where the circular caps overlap the strips of a river.
export function waterGuide(world) {
  const water = new T.Color(0x37cef5), edge = new T.Color(0xb9ffff);
  const material = new T.MeshBasicMaterial({
    vertexColors: true, side: T.DoubleSide, transparent: true, opacity: 0.68, depthFunc: T.LessDepth,
  });
  const geometry = new T.BufferGeometry();
  const vertices = new T.BufferAttribute(new Float32Array(180 * 14 * 9), 3);
  vertices.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', vertices);
  const colors = new T.BufferAttribute(new Float32Array(vertices.array.length), 3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('color', colors);
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'water-guide';
  mesh.visible = mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  world.add(mesh);
  const start = new T.Mesh(new T.RingGeometry(0.31, closeRadius, 28),
    new T.MeshBasicMaterial({ color: 0x66ff80, side: T.DoubleSide, transparent: true, depthTest: false }));
  start.name = 'shore-start';
  start.rotation.x = -Math.PI / 2;
  start.renderOrder = 7;
  start.visible = false;
  mesh.add(start);

  const disc = Array.from({ length: 12 }, (_, i) =>
    [RIVER_WIDTH / 2 * Math.cos(i * Math.PI / 6), RIVER_WIDTH / 2 * Math.sin(i * Math.PI / 6)]);
  function show(kind, points, canClose = true) {
    let count = 0, tint = kind === 'lake' ? edge : water;
    function put(p, x = 0, z = 0) {
      colors.setXYZ(count, tint.r, tint.g, tint.b);
      vertices.setXYZ(count++, p.x + x, tint === edge ? 0.07 : 0.065, p.z + z);
    }
    function strip(a, b, half) {
      const length = distance(a, b);
      if (!length) return;
      const x = (b.z - a.z) * half / length, z = (a.x - b.x) * half / length;
      put(a, x, z);
      put(b, x, z);
      put(b, -x, -z);
      put(a, x, z);
      put(b, -x, -z);
      put(a, -x, -z);
    }
    start.visible = kind === 'lake' && points.length >= 3 && canClose;
    if (kind === 'lake') {
      for (let i = 1; i < points.length; i++) strip(points[i - 1], points[i], 0.09);
      if (points.length >= 3) {
        start.position.set(points[0].x, 0.08, points[0].z);
        strip(points.at(-1), points[0], 0.09);
        const polygon = points.map(p => new T.Vector2(p.x, p.z));
        tint = water;
        for (const face of T.ShapeUtils.triangulateShape(polygon, [])) {
          for (const i of face) put(points[i]);
        }
      }
    } else {
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[i + 1];
        for (let j = 0; j < disc.length; j++) {
          put(a);
          put(a, ...disc[j]);
          put(a, ...disc[(j + 1) % disc.length]);
        }
        if (b) strip(a, b, RIVER_WIDTH / 2);
      }
    }
    geometry.setDrawRange(0, count);
    for (const attr of [vertices, colors]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count * 3);
      attr.needsUpdate = true;
    }
    mesh.visible = count > 0;
  }
  return { material, show, hide() { mesh.visible = start.visible = false; } };
}

// Small reliefs for the toolbar and turntable, separate from the drawn water.
export function waterBadge(model, variant, { box, round, group, leaves }) {
  const g = group(model, 0, 0, 0);
  g.rotation.x = 0.44;
  const shore = 0x9bce64, aqua = 0x53d8de, blue = 0x239be1;
  if (variant === 1) {
    // Two bays and a smaller inlet, with the reeds on the far shore.
    for (const [x, z, r] of [[-0.54, -0.15, 0.83], [0.09, -0.45, 0.51], [0.47, 0.18, 0.85]])
      for (const [layer, color] of [shore, aqua, blue].entries())
        round(g, color, x, layer * 0.06, z, r - layer * 0.1, 0.1, 1, 16);
    for (const [x, z] of [[0.56, 0.2], [0.27, 0.38], [0.33, 0.04]])
      round(g, 0x83c952, x, 0.192, z, 0.15, 0.045, 1, 8);
    leaves(g, 0xff8598, 0.56, 0.29, 0.2, 0.22, 0.2, 0.23);
    for (const x of [-0.88, -0.75, -0.62]) {
      box(g, 0x498c45, x, 0.28, -0.54, 0.048, 0.46, 0.048);
      box(g, 0x97512c, x, 0.51 + x * 0.09, -0.54, 0.083, 0.22, 0.083);
    }
  } else {
    for (let i = 0; i <= 12; i++) {
      const z = i * 0.18 - 1.08, x = 0.42 * Math.sin(2.7 * z);
      for (const [layer, r, color] of [[0, 0.58, shore], [1, 0.48, aqua], [2, 0.38, blue]])
        round(g, color, x, layer * 0.055, z, r, 0.08, 1, 12);
    }
  }
  for (const z of [-0.32, 0.13]) {
    const x = variant ? -0.33 : 0.42 * Math.sin(2.7 * z);
    box(g, 0xe9ffff, x, 0.18, z, 0.4, 0.04, 0.07);
  }
}
