import { distance, nearestEnd, pinStroke, point, radius, RAMP_LENGTH, roadWidth, simplify } from './map.js';
import { postRadius, segmentGap } from './fences.js';
import { runwayEnds, RUNWAY_WIDTH } from './runway.js';

export const RIVER_WIDTH = 2;
export const WATER_BANK = 0.17;
export const MAX_WATER_POINTS = 128;
const maxShapes = 64, epsilon = 1e-6;
const valid = p => [p?.x, p?.z].every(n => Number.isFinite(n) && Math.abs(n) < 1e6);

// Explicit fixture for the 32-vertex perimeters used in older saves.
// The editor only submits a traced shore.
export function lakeFrom(center, edge) {
  if (!valid(center) || !valid(edge) || distance(center, edge) <= epsilon) return [];
  const dx = edge.x - center.x, dz = edge.z - center.z;
  return Array.from({ length: 32 }, (_, i) => {
    const angle = 2 * Math.PI * i / 32;
    const c = Math.cos(angle), s = Math.sin(angle);
    return point(center.x + dx * c - dz * s, center.z + dx * s + dz * c);
  });
}

function simpleLake(points) {
  const n = points.length, origin = points[0];
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i], b = points[(i + 1) % n];
    area += (a.x - origin.x) * (b.z - origin.z) - (b.x - origin.x) * (a.z - origin.z);
    // Adjacent edges share a vertex by design. All other intersections,
    // including touching or retraced edges, make the shoreline ambiguous.
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = points[j], d = points[(j + 1) % n];
      if (Math.max(a.x, b.x) < Math.min(c.x, d.x) || Math.max(c.x, d.x) < Math.min(a.x, b.x) ||
          Math.max(a.z, b.z) < Math.min(c.z, d.z) || Math.max(c.z, d.z) < Math.min(a.z, b.z)) continue;
      if (segmentGap(a, b, c, d) <= epsilon) return false;
    }
  }
  return Math.abs(area) > epsilon * epsilon;
}

function validShape(shape) {
  const { kind, points } = shape ?? {};
  if (kind !== 'lake' && kind !== 'river') return false;
  if (!Array.isArray(points) || points.length < (kind === 'lake' ? 3 : 2) || points.length > MAX_WATER_POINTS)
    return false;
  for (let i = 0; i < points.length; i++) {
    if (!valid(points[i]) || (i && distance(points[i - 1], points[i]) <= epsilon)) return false;
  }
  return kind === 'river' || (distance(points[0], points.at(-1)) > epsilon && simpleLake(points));
}

export function validWater(town) {
  if (!town) return false;
  if (town.water === undefined) return true;
  if (!Array.isArray(town.water) || town.water.length > maxShapes) return false;
  for (const shape of town.water) if (!validShape(shape)) return false;
  return true;
}

export function inside(points, p) {
  let contained = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.z > p.z) !== (b.z > p.z) &&
        p.x < a.x + (b.x - a.x) * (p.z - a.z) / (b.z - a.z)) contained = !contained;
  }
  return contained;
}

// Squared point-to-segment distance without temporary points. Rendering
// probes the banks many times when distributing reeds along the shore.
function gapSquared(p, a, b) {
  const x = b.x - a.x, z = b.z - a.z, dx = p.x - a.x, dz = p.z - a.z;
  const t = Math.max(0, Math.min(1, (dx * x + dz * z) / (x * x + z * z || 1)));
  return (dx - t * x) ** 2 + (dz - t * z) ** 2;
}

export function waterGap({ kind, points }, p) {
  const lake = kind === 'lake';
  if (lake && inside(points, p)) return 0;
  let gap = Infinity;
  for (let i = lake ? 0 : 1; i < points.length; i++)
    gap = Math.min(gap, gapSquared(p, points[i], points[i ? i - 1 : points.length - 1]));
  return Math.max(0, Math.sqrt(gap) - (lake ? 0 : RIVER_WIDTH / 2));
}

export function hitWater(town, p) {
  // The last drawn shape is on top at a confluence.
  for (let i = (town.water?.length ?? 0) - 1; i >= 0; i--) {
    if (waterGap(town.water[i], p) <= WATER_BANK + epsilon) return i;
  }
  return -1;
}

function crosses({ kind, points }, a, b, margin) {
  const lake = kind === 'lake';
  const padding = margin + (lake ? 0 : RIVER_WIDTH / 2) + epsilon;
  const left = Math.min(a.x, b.x) - padding, right = Math.max(a.x, b.x) + padding;
  const near = Math.min(a.z, b.z) - padding, far = Math.max(a.z, b.z) + padding;
  for (let i = lake ? 0 : 1; i < points.length; i++) {
    const c = points[i ? i - 1 : points.length - 1], d = points[i];
    if (Math.max(c.x, d.x) < left || Math.min(c.x, d.x) > right ||
        Math.max(c.z, d.z) < near || Math.min(c.z, d.z) > far) continue;
    if (segmentGap(a, b, c, d) <= padding) return true;
  }
  // With no bank crossings the whole segment can still be inside a lake.
  return lake && inside(points, a);
}

export function waterCrosses(town, a, b, radius = 0) {
  return town.water?.some(shape => crosses(shape, a, b, radius)) ?? false;
}

// Exact rectangular footprint, including water entirely inside the plot.
// A round cap at the inner end of a wide ramp would steal clearance from
// the middle of the bridge. Flat water can also lie under a flight path.
function onStrip(shape, a, b, half) {
  const length = distance(a, b);
  const x = (b.x - a.x) / length, z = (b.z - a.z) / length;
  const p = shape.points[0], dx = p.x - a.x, dz = p.z - a.z;
  const along = x * dx + z * dz;
  if (along >= 0 && along <= length && Math.abs(z * dx - x * dz) <= half) return true;
  const side = (p, width) => point(p.x + z * width, p.z - x * width);
  const corners = [side(a, half), side(b, half), side(b, -half), side(a, -half)];
  return corners.some((v, i) => crosses(shape, v, corners[(i + 1) % 4], WATER_BANK));
}

function blocks(shape, item) {
  if (item.type === 'airfield') return onStrip(shape, ...runwayEnds(item), RUNWAY_WIDTH / 2);
  return waterGap(shape, item) <= radius(item) + WATER_BANK + epsilon;
}

export function waterBlocks(town, item) {
  return town.water?.some(shape => blocks(shape, item)) ?? false;
}

function wetRoad(shape, edge, a, b) {
  const half = roadWidth(edge) / 2;
  if (edge.structure !== 'bridge' && edge.structure !== 'tunnel') return crosses(shape, a, b, half + WATER_BANK);
  const length = distance(a, b);
  if (length <= 2 * RAMP_LENGTH) return crosses(shape, a, b, half + WATER_BANK);
  const dx = (b.x - a.x) * RAMP_LENGTH / length, dz = (b.z - a.z) * RAMP_LENGTH / length;
  return waterGap(shape, a) <= half + WATER_BANK || waterGap(shape, b) <= half + WATER_BANK ||
    onStrip(shape, a, point(a.x + dx, a.z + dz), half) || onStrip(shape, b, point(b.x - dx, b.z - dz), half);
}

// A diagnostic for sample towns. Overlap is allowed in the editor.
export function waterConflict(town) {
  const nodes = new Map((town.nodes ?? []).map(n => [n.id, n]));
  return town.water?.some(shape =>
    town.items?.some(o => blocks(shape, o)) ||
    town.fences?.some(f => crosses(shape, f, f.end, postRadius + WATER_BANK)) ||
    town.edges?.some(e => wetRoad(shape, e, nodes.get(e.a), nodes.get(e.b)))) ?? false;
}

function shoreline(samples, lake) {
  // Budget the input to the recursive simplifier as well as the saved
  // result. Preserve endpoints on long strokes instead of truncating.
  const n = Math.min(512, samples.length);
  const path = [];
  for (let i = 0; i < n; i++) {
    const p = samples[Math.round(i * (samples.length - 1) / (n - 1))];
    if (!path.length || distance(path.at(-1), p) > epsilon) path.push(point(p.x, p.z));
  }
  if (lake && path.length) {
    if (distance(path[0], path.at(-1)) <= epsilon) path.pop();
    if (path.length < 3) return [];
    // Keep individual taps and imported perimeters exactly where they were
    // placed. validShape checks intersections before anything is saved.
    if (path.length <= MAX_WATER_POINTS) return path;
    if (!simpleLake(path)) return [];
    path.push(path[0]);
  }
  let tolerance = 0.1, points;
  do {
    points = simplify(path, tolerance);
    if (lake) points.pop();
    tolerance *= 1.5;
  } while (points.length > MAX_WATER_POINTS);
  return points;
}

// A river has a source and a mouth. Closed loops and lake shores have no
// attachment points. Keep the actual saved point references for highlighting.
function* tips(town) {
  for (const shape of town.water ?? []) {
    const { points } = shape;
    if (shape.kind !== 'river' || distance(points[0], points.at(-1)) <= epsilon) continue;
    yield { shape, at: points[0], first: true };
    yield { shape, at: points.at(-1), first: false };
  }
}

export function riverEnds(town) {
  return Array.from(tips(town), tip => tip.at);
}

export function riverSnap(town, p, start = null) {
  return nearestEnd(tips(town), p, start)?.at ?? p;
}

function draft(town, samples) {
  const from = nearestEnd(tips(town), samples[0]);
  const to = nearestEnd(tips(town), samples.at(-1), from?.at);
  const points = shoreline(pinStroke(samples, from?.at, to?.at), false);
  return { from, to, points };
}

export function riverPath(town, samples) {
  return samples.length < 2 ? samples.map(p => riverSnap(town, p)) : draft(town, samples).points;
}

// Keep the first attached river flowing in its original direction, even
// when the extension was drawn upstream. When joining like ends, the other
// river has to change direction. Never reverse an existing save in place.
function join({ from, to, points }) {
  if (from?.first || (!from && to && !to.first)) {
    [from, to] = [to, from];
    points.reverse();
  }
  if (from) {
    const head = from.shape.points;
    const prefix = from.first ? head.slice(1).reverse() : head.slice(0, -1);
    points = prefix.concat(points);
  }
  if (to && from?.shape !== to.shape) {
    const tail = to.shape.points;
    const suffix = to.first ? tail.slice(1) : tail.slice(0, -1).reverse();
    points = points.concat(suffix);
  }
  return points;
}

export function addWater(town, kind, samples) {
  const lake = kind === 'lake';
  if ((!lake && kind !== 'river') || !Array.isArray(samples) ||
      samples.length < (lake ? 3 : 2) || !samples.every(valid))
    return lake ? 'Zeichne den Seerand mit mindestens drei Uferpunkten.' : 'Wähle zwei Punkte auf der Spielfläche.';
  const stroke = lake ? null : draft(town, samples);
  if (!lake && stroke.points.length < 2) return 'Ziehe einen längeren Fluss.';
  const points = lake ? shoreline(samples, true) : join(stroke);
  const shape = { kind, points };
  if (points.length > MAX_WATER_POINTS) return 'Dieser Fluss hat zu viele Bögen. Beginne einen neuen Fluss.';
  if (!validShape(shape)) return lake ? 'Ziehe ein Ufer, das sich nicht selbst kreuzt.' : 'Ziehe einen längeren Fluss.';
  const water = (town.water ?? []).filter(w => w !== stroke?.from?.shape && w !== stroke?.to?.shape);
  if (water.length >= maxShapes) return '64 Gewässer erreicht. Entferne zuerst ein Gewässer.';
  town.water = [...water, shape];
  return '';
}
