import { distance, point, profile, project, radius, roadWidth } from './map.js';
import { inside, RIVER_WIDTH, WATER_BANK, waterGap } from './water.js';
import { postRadius, segmentGap } from './fences.js';
import { railSegments, RAIL_WIDTH } from './rail.js';
import { runwayRoadOverlap } from './runway.js';

const maxFerries = 16, maxPier = 7, epsilon = 1e-6;
// The 1.6 × 1.04 hull can turn anywhere inside this circle.
const hull = 0.96, pier = 0.68;
const valid = p => [p?.x, p?.z].every(n => Number.isFinite(n) && Math.abs(n) < 1e6);
const gap = (p, a, b) => distance(p, project(p, a, b));
const between = (a, b, t) => point(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);

function nearest(shape, p) {
  let best;
  for (let i = 1; i < shape.points.length; i++) {
    const a = shape.points[i - 1], b = shape.points[i];
    const at = project(p, a, b), d = distance(p, at);
    if (!best || d < best.d) best = { at, d, i };
  }
  return best;
}

// Retain each bend between the two projections, in the order of travel.
// Do not use the river's original vertices by reference in the save.
export function riverPath(shape, start, end) {
  if (shape?.kind !== 'river' || shape.points.length < 2 || !valid(start) || !valid(end)) return null;
  const a = nearest(shape, start), b = nearest(shape, end);
  const middle = shape.points.slice(Math.min(a.i, b.i), Math.max(a.i, b.i));
  if (a.i > b.i) middle.reverse();
  const result = [a.at];
  for (const p of [...middle, b.at]) {
    if (distance(p, result.at(-1)) > epsilon) result.push(point(p.x, p.z));
  }
  return result.length > 1 ? result : null;
}

// A transverse river crossing has just 0.4 units of travel for this hull.
// It never turns: check the whole swept rectangle inside one river capsule.
function shortCrossing(shape, a, b) {
  const length = distance(a, b);
  if (length <= epsilon || length > 0.4 + epsilon) return false;
  const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
  const corners = [];
  for (const offset of [-0.52, 0.52]) for (const d of [-0.8, length + 0.8])
    corners.push(point(a.x + dx * d + dz * offset, a.z + dz * d - dx * offset));
  return shape.points.some((v, i, points) => i &&
    corners.every(p => gap(p, points[i - 1], v) <= RIVER_WIDTH / 2 + epsilon));
}

export function routeWet(shape, points, clearance = hull) {
  if (!shape || !Array.isArray(points) || points.length < 2 || !points.every(valid)) return false;
  const bank = shape.points;
  if (shape.kind === 'lake') {
    // Staying clear of every edge, including the closing edge, also covers
    // narrow inlets that might fall between discrete samples of a route.
    if (!inside(bank, points[0])) return false;
    for (let i = 1; i < points.length; i++) for (let j = 0; j < bank.length; j++) {
      if (segmentGap(points[i - 1], points[i], bank[j], bank[(j + 1) % bank.length]) < clearance - epsilon)
        return false;
    }
    return true;
  }
  if (shape.kind !== 'river') return false;
  const tolerance = RIVER_WIDTH / 2 - clearance + epsilon;
  for (let i = 1; i < points.length; i++) {
    // A river segment including the two round end caps is convex. Both
    // ends in the same inset capsule imply clearance along the full leg.
    const a = points[i - 1], b = points[i];
    if (!bank.some((v, j) => j && gap(a, bank[j - 1], v) <= tolerance &&
        gap(b, bank[j - 1], v) <= tolerance))
      return points.length === 2 && clearance === hull && shortCrossing(shape, a, b);
  }
  return true;
}

function lakeRoute(shape, a, b) {
  // One straight, uninterrupted chord. Each dry end must enter the water
  // once, so a pier cannot jump an island or a concave peninsula.
  const hits = [];
  const dx = b.x - a.x, dz = b.z - a.z;
  for (let i = 0; i < shape.points.length; i++) {
    const c = shape.points[i], d = shape.points[(i + 1) % shape.points.length];
    const x = d.x - c.x, z = d.z - c.z, determinant = dx * z - dz * x;
    if (Math.abs(determinant) < epsilon) continue;
    const t = ((c.x - a.x) * z - (c.z - a.z) * x) / determinant;
    const u = ((c.x - a.x) * dz - (c.z - a.z) * dx) / determinant;
    if (t > 0 && t < 1 && u >= -epsilon && u <= 1 + epsilon &&
        !hits.some(s => Math.abs(s - t) < epsilon)) hits.push(t);
  }
  if (hits.length !== 2) return null;
  const mid = (hits[0] + hits[1]) / 2;
  for (const depth of [1.15, hull]) {
    const clear = t => {
      const p = between(a, b, t);
      return inside(shape.points, p) && shape.points.every((v, i, points) =>
        gap(p, v, points[(i + 1) % points.length]) >= depth);
    };
    if (!clear(mid)) continue;
    const points = hits.sort((x, y) => x - y).map(shore => {
      let wet = mid;
      for (let i = 0; i < 32; i++) {
        const t = (shore + wet) / 2;
        if (clear(t)) wet = t;
        else shore = t;
      }
      return between(a, b, wet);
    });
    if (distance(...points) >= 0.25 && routeWet(shape, points)) return points;
  }
  return null;
}

function riverRoute(shape, a, b) {
  const u = nearest(shape, a), v = nearest(shape, b);
  if (u.i === v.i && distance(u.at, v.at) < 0.5) {
    const center = between(u.at, v.at, 0.5);
    const c = shape.points[u.i - 1], d = shape.points[u.i], length = distance(c, d);
    const x = (d.z - c.z) / length, z = (c.x - d.x) / length;
    const side = p => Math.sign((p.x - center.x) * x + (p.z - center.z) * z);
    if (side(a) !== side(b)) {
      const points = [a, b].map(p => point(center.x + side(p) * x * 0.16, center.z + side(p) * z * 0.16));
      return shortCrossing(shape, ...points) ? points : null;
    }
    return null;
  }
  return riverPath(shape, a, b);
}

export function ferryRoutes(town) {
  if (!town.ferries?.length) return [];
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  return town.ferries.map(f => ({ ...f, from: nodes.get(f.a), to: nodes.get(f.b) }))
    .filter(route => route.from && route.to);
}

function terminal(town, node) {
  const ways = town.edges.filter(e => e.a === node.id || e.b === node.id);
  if (ways.length !== 1 || ways[0].structure || profile(ways[0]).direction !== 'both') return null;
  const edge = ways[0];
  const next = town.nodes.find(n => n.id === (edge.a === node.id ? edge.b : edge.a));
  return next ? { node, next, half: roadWidth(edge) / 2 } : null;
}

export function pierAt(town, p) {
  let nearest, best = Infinity;
  for (const node of town.nodes) {
    const d = distance(p, node);
    if (d >= best || d > 3.5) continue;
    const port = terminal(town, node);
    if (port && d <= port.half + 0.7) {
      nearest = node;
      best = d;
    }
  }
  return nearest;
}

export function validFerries(town) {
  if (!town) return false;
  if (town.ferries === undefined) return true;
  if (!Array.isArray(town.ferries) || town.ferries.length > maxFerries) return false;
  const ids = new Set(), ports = new Set();
  for (const f of town.ferries) {
    if (!Array.isArray(town.nodes) || !Array.isArray(town.edges)) return false;
    if (!Number.isSafeInteger(f?.id) || f.id < 1 || f.id >= town.serial || ids.has(f.id)) return false;
    ids.add(f.id);
    for (const id of [f.a, f.b]) {
      const node = town.nodes.find(n => n.id === id);
      if (!node || ports.has(id) || !terminal(town, node)) return false;
      ports.add(id);
    }
    if (!Array.isArray(f.points) || f.points.length < 2 || f.points.length > 128) return false;
    for (let i = 0; i < f.points.length; i++) {
      if (!valid(f.points[i]) || (i && distance(f.points[i - 1], f.points[i]) <= epsilon)) return false;
    }
  }
  return true;
}

function segments({ from, to, points }) {
  const pieces = [{ a: from, b: points[0], width: pier, dock: true },
    { a: to, b: points.at(-1), width: pier, dock: true }];
  for (let i = 1; i < points.length; i++) pieces.push({ a: points[i - 1], b: points[i], width: hull });
  return pieces;
}

function touches(item, { a, b, width }) {
  return item.type === 'airfield' ? runwayRoadOverlap(item, a, b, width)
    : gap(item, a, b) < radius(item) + width;
}

export function ferryBlocks(town, item) {
  return ferryRoutes(town).some(route => segments(route).some(s => touches(item, s)));
}

export function hitFerry(town, p) {
  return ferryRoutes(town).findIndex(route => segments(route).some(s => gap(p, s.a, s.b) <= s.width + 0.12));
}

function suitable(town, land, berth) {
  const port = terminal(town, land);
  if (!port) return false;
  const span = distance(land, berth), road = distance(land, port.next);
  if (span > maxPier || span <= epsilon || road <= epsilon) return false;
  const dot = (land.x - port.next.x) * (berth.x - land.x) + (land.z - port.next.z) * (berth.z - land.z);
  return dot >= 0.5 * road * span && !town.water?.some(shape => waterGap(shape, land) < port.half + WATER_BANK);
}

function obstruction(town, routes) {
  if (!routes.length) return '';
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  const rails = railSegments(town), other = [];
  for (const route of routes) {
    const { from, to, points } = route;
    if (!suitable(town, from, points[0]) || !suitable(town, to, points.at(-1)))
      return 'Führe beide Straßenenden näher ans Wasser und in Richtung Ufer.';
    if (!town.water?.some(shape => routeWet(shape, points)))
      return 'Die Fähre braucht einen durchgehenden Wasserweg.';
    const parts = segments(route);
    for (const s of parts) {
      const near = (a, b, margin) => segmentGap(s.a, s.b, a, b) < s.width + margin;
      if (other.some(p => near(p.a, p.b, p.width))) return 'Diese Fährstrecke ist bereits belegt.';
      if (town.items?.some(o => touches(o, s))) return 'Ein Spielzeug versperrt die Fährstrecke.';
      if (town.fences?.some(f => near(f, f.end, postRadius))) return 'Ein Zaun versperrt den Anleger.';
      if (rails.some(r => near(r.a, r.b, RAIL_WIDTH / 2))) return 'Halte die Gleise frei.';
      for (const edge of town.edges) {
        const a = nodes.get(edge.a), b = nodes.get(edge.b);
        // The middle of a tunnel is below the water. Its approaches
        // already have to be dry under the ordinary road placement rules.
        if (!s.dock && edge.structure === 'tunnel') continue;
        if (s.dock) {
          if (a === s.a || b === s.a) continue;
          // Short road segments entirely behind the quay are harmless.
          const behind = p => (p.x - s.a.x) * (s.b.x - s.a.x) + (p.z - s.a.z) * (s.b.z - s.a.z) <= 0;
          if (!edge.structure && behind(a) && behind(b)) continue;
        }
        if (near(a, b, roadWidth(edge) / 2)) return 'Halte den Anleger und die Fährstrecke frei.';
      }
    }
    other.push(...parts);
  }
  return '';
}

export function ferryConflict(town) {
  return !validFerries(town) || !!obstruction(town, ferryRoutes(town));
}

export function planFerry(town, start, end) {
  if (town.ferries?.length >= maxFerries) return '16 Fähren erreicht. Entferne zuerst eine Verbindung.';
  if (!town.water?.length) return 'Zeichne zuerst einen Fluss oder See.';
  const a = valid(start) && pierAt(town, start), b = valid(end) && pierAt(town, end);
  if (!a || !b || a === b) return 'Wähle zwei verschiedene Straßenenden mit Verkehr in beide Richtungen.';
  if (town.ferries?.some(f => [f.a, f.b].includes(a.id) || [f.a, f.b].includes(b.id)))
    return 'An diesem Straßenende liegt schon eine Fähre.';
  const choices = [];
  for (const shape of town.water) {
    const points = shape.kind === 'lake' ? lakeRoute(shape, a, b) : riverRoute(shape, a, b);
    if (points) choices.push({ points, length: distance(a, points[0]) + distance(b, points.at(-1)) });
  }
  choices.sort((u, v) => u.length - v.length);
  const routes = ferryRoutes(town);
  let error = 'Wähle Straßenenden am selben Fluss oder See.';
  for (const { points } of choices) {
    const ferry = { id: town.serial, a: a.id, b: b.id, points };
    error = obstruction(town, [...routes, { ...ferry, from: a, to: b }]);
    if (error) continue;
    return ferry;
  }
  return error;
}

export function addFerry(town, start, end) {
  const ferry = planFerry(town, start, end);
  if (typeof ferry === 'string') return ferry;
  (town.ferries ??= []).push(ferry);
  town.serial++;
  return '';
}
