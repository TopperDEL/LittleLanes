import { clamp, distance, point, project } from './map.js';
import { segmentGap } from './fences.js';
import { riverPath, routeWet } from './ferry.js';
import { waterGap } from './water.js';

const hull = 0.96, minVoyage = 2.5, maxShips = 16, dwell = 2.8;
const valid = p => [p?.x, p?.z].every(v => Number.isFinite(v) && Math.abs(v) < 1e6);
const heading = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const ease = t => t * t * (3 - 2 * t);

export function waterside(town, p) {
  let nearest = { d: Infinity };
  for (const { kind, points } of town.water ?? []) {
    for (let i = kind === 'lake' ? 0 : 1; i < points.length; i++) {
      const at = project(p, points.at(i - 1), points[i]), d = distance(p, at);
      if (d < nearest.d) nearest = { at, d };
    }
  }
  return nearest;
}

function segments(points) {
  const edges = [];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], span = distance(a, b);
    edges.push({ a, b, span, start: length, yaw: heading(a, b) });
    length += span;
  }
  return { length, edges };
}

function validPath(points) {
  if (!Array.isArray(points) || points.length < 2 || points.length > 130 ||
      !points.every(valid)) return false;
  const { edges, length } = segments(points);
  return length >= minVoyage && edges.every(edge => edge.span > 1e-6);
}

function clear(town, ships) {
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  const obstacles = [];
  for (const route of town.ferries ?? []) {
    const path = [nodes.get(route.a), ...route.points, nodes.get(route.b)];
    for (const e of segments(path).edges) obstacles.push({ ...e, gap: hull * 2 });
  }
  for (const { points } of ships) {
    const { edges } = segments(points);
    for (const e of edges) {
      if (obstacles.some(o => segmentGap(e.a, e.b, o.a, o.b) < o.gap)) return false;
    }
    for (const e of edges) obstacles.push({ ...e, gap: hull * 2 });
  }
  return true;
}

// Check ferry topology first. Only navigable stretches of one body of
// water are allowed, even if the course would be shorter across land.
export function validFreight(town) {
  const routes = town.freighters;
  if (routes === undefined) return true;
  if (!Array.isArray(routes) || routes.length > maxShips) return false;
  if (!routes.length) return true;
  const ids = new Set();
  for (const r of routes) {
    if (!r || !Number.isSafeInteger(r.id) || r.id < 1 || r.id >= town.serial || ids.has(r.id) ||
        !validPath(r.points) || !town.water?.some(shape => routeWet(shape, r.points))) return false;
    ids.add(r.id);
  }
  return clear(town, routes);
}

export function cargoPath(town, a, b) {
  for (const shape of town.water ?? []) {
    if (shape.kind !== 'river' || waterGap(shape, a) > 0.15 || waterGap(shape, b) > 0.15) continue;
    const path = riverPath(shape, a, b);
    if (path && validPath(path) && routeWet(shape, path)) return path;
  }
  const line = [point(a.x, a.z), point(b.x, b.z)];
  if (validPath(line) && town.water?.some(s => s.kind === 'lake' && routeWet(s, line))) return line;
  return null;
}

export function addFreighter(town, a, b) {
  if (town.freighters?.length >= maxShips) return '16 Frachter erreicht.';
  const points = valid(a) && valid(b) && cargoPath(town, a, b);
  if (!points) return 'Wähle zwei Punkte im selben Gewässer, mit Abstand zum Ufer.';
  const route = { id: town.serial, points };
  if (!clear(town, [...(town.freighters ?? []), route])) return 'Halte Abstand zu anderen Schiffsrouten.';
  (town.freighters ??= []).push(route);
  town.serial++;
  return '';
}

export function hitFreighter(town, p) {
  return town.freighters?.findIndex(({ points }) => points.some((b, i) =>
    i && distance(p, project(p, points[i - 1], b)) <= 0.74)) ?? -1;
}

// The ship is a shuttle. A crane can dispatch freight from either end.
// Turn on the spot at a berth and slow down smoothly on the last metre.
function sailing(ship, elapsed, forward) {
  const { edges, duration, length } = ship;
  const t = elapsed / duration, along = length * ease(t);
  const position = forward ? along : length - along;
  let i = 0;
  while (i < edges.length - 1 && position > edges[i].start + edges[i].span) i++;
  const { a, b, start, span, yaw } = edges[i];
  const u = clamp((position - start) / span, 0, 1);
  ship.x = a.x + (b.x - a.x) * u;
  ship.z = a.z + (b.z - a.z) * u;
  // Ease the bow onto each new heading near a river bend.
  const prev = edges[i - 1]?.yaw ?? yaw, next = edges[i + 1]?.yaw ?? yaw;
  const blend = Math.min(0.5, 0.4 / span);
  ship.yaw = yaw + (forward ? 0 : Math.PI) + (u < blend
    ? turn(yaw, prev) * (1 - u / blend) / 2
    : turn(yaw, next) * Math.max(0, 1 - (1 - u) / blend) / 2);
}

export function fleet(town) {
  const cranes = town.items.filter(o => o.type === 'harbor' && o.variant === 2);
  const stops = [];
  const ships = (town.freighters ?? []).map(({ id, points }) => {
    const path = segments(points);
    const docks = [];
    stops.push({ p: points[0], docks, index: 0 }, { p: points.at(-1), docks, index: 1 });
    return { ...path, id, duration: path.length / 1.15, docks };
  });
  // Each crane serves one berth. Ties resolve in construction order.
  for (const crane of cranes) {
    let stop, best = Infinity;
    for (const s of stops) {
      const d = distance(s.p, crane);
      if (!s.docks[s.index] && d <= 4.5 && d < best) { stop = s; best = d; }
    }
    if (stop) stop.docks[stop.index] = crane;
  }
  return seconds => {
    for (const ship of ships) {
      const half = dwell + ship.duration;
      const t = seconds % (half * 2), outgoing = t < half, elapsed = t % half;
      const home = !!ship.docks[0], loaded = outgoing ? home : !home && !!ship.docks[1];
      ship.crane = elapsed < dwell ? ship.docks[outgoing ? 0 : 1] : undefined;
      ship.loading = Math.min(1, elapsed / dwell);
      // The first departure has no preceding return cargo. In particular
      // a crane at only the far end must not unload a phantom first trip.
      const arrivedLoaded = !loaded && (home || (seconds >= half && !!ship.docks[1]));
      ship.loaded = ship.loading >= 0.5 ? loaded : arrivedLoaded;
      sailing(ship, Math.max(0, elapsed - dwell), outgoing);
      if (elapsed < dwell) ship.yaw += Math.PI * (1 - ease(ship.loading));
    }
    return ships;
  };
}
