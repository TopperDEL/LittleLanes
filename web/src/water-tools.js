import * as T from 'three';
import { distance, simplify } from './map.js';
import { lakeFrom, RIVER_WIDTH } from './water.js';

// A lake can be pulled from its centre, or traced around the shoreline.
// Ignore small bends during a radial drag, including hand jitter.
export function waterStroke(kind, path) {
  const points = simplify(path, 0.18);
  if (kind === 'river') return points;
  const a = points[0], b = points.at(-1), length = distance(a, b);
  const radial = points.length === 2 || (length > 0.1 && points.every(p =>
    Math.abs((b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)) < length ** 2 * 0.12));
  if (radial) return [a, b];
  if (points.length > 3 && length < 0.45) points.pop();
  return points;
}

// One reusable mesh for the entire drag. Opaque depth at each pixel avoids
// dark joins where the circular caps overlap the strips of a river.
export function waterGuide(world) {
  const material = new T.MeshBasicMaterial({
    color: 0x37cef5, side: T.DoubleSide, transparent: true, opacity: 0.68, depthFunc: T.LessDepth,
  });
  const geometry = new T.BufferGeometry();
  const vertices = new T.BufferAttribute(new Float32Array(180 * 14 * 9), 3);
  vertices.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('position', vertices);
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'water-guide';
  mesh.visible = mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  world.add(mesh);

  const disc = Array.from({ length: 12 }, (_, i) =>
    [RIVER_WIDTH / 2 * Math.cos(i * Math.PI / 6), RIVER_WIDTH / 2 * Math.sin(i * Math.PI / 6)]);
  function show(kind, points) {
    let count = 0;
    function put(p, x = 0, z = 0) {
      vertices.setXYZ(count++, p.x + x, 0.065, p.z + z);
    }
    if (kind === 'lake') {
      if (points.length === 2) points = lakeFrom(...points);
      if (points.length < 3) {
        mesh.visible = false;
        return;
      }
      const polygon = points.map(p => new T.Vector2(p.x, p.z));
      for (const face of T.ShapeUtils.triangulateShape(polygon, [])) {
        for (const i of face) put(points[i]);
      }
    } else {
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[i + 1];
        for (let j = 0; j < disc.length; j++) {
          put(a);
          put(a, ...disc[j]);
          put(a, ...disc[(j + 1) % disc.length]);
        }
        if (!b) continue;
        const ratio = RIVER_WIDTH / (2 * (distance(a, b) || 1));
        const x = (b.z - a.z) * ratio, z = (a.x - b.x) * ratio;
        put(a, x, z);
        put(b, x, z);
        put(b, -x, -z);
        put(a, x, z);
        put(b, -x, -z);
        put(a, -x, -z);
      }
    }
    geometry.setDrawRange(0, count);
    vertices.clearUpdateRanges();
    vertices.addUpdateRange(0, count * 3);
    vertices.needsUpdate = true;
    mesh.visible = count > 0;
  }
  return { material, show, hide() { mesh.visible = false; } };
}

// Small reliefs for the toolbar and turntable, separate from the drawn water.
export function waterBadge(model, variant, { box, round, group, leaves }) {
  const g = group(model, 0, 0, 0);
  g.rotation.x = 0.44;
  const shore = 0x9bce64, aqua = 0x53d8de, blue = 0x239be1;
  if (variant === 1) {
    for (const [layer, r, color] of [[0, 1, shore], [1, 0.9, aqua], [2, 0.78, blue]]) {
      const pool = round(g, color, 0, layer * 0.06, 0, r, 0.1, 1, 24);
      pool.scale.x *= 1.33;
    }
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
