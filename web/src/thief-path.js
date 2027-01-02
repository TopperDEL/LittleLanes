import { animalTraits } from './animal-traits.js';
import { ferryHousePosition, ferryRoutes, terminal } from './ferry.js';
import { postRadius, segmentGap } from './fences.js';
import { distance, project, radius, roadWidth } from './map.js';
import { RAIL_WIDTH, railSegments } from './rail.js';
import { runwayRoadOverlap } from './runway.js';
import { WATER_BANK, waterCrosses } from './water.js';

const body = 0.23;
const buildings = new Set(['house', 'shop', 'neighbourhood']);
const cover = new Set([...buildings, 'bank', 'tree', 'barn', 'windmill', 'depot', 'park', 'stall', 'woodland']);
const gap = (p, a, b) => distance(p, project(p, a, b));
const offset = (p, yaw, d, side = 0) => ({
  x: p.x + d * Math.sin(yaw) + side * Math.cos(yaw),
  z: p.z + d * Math.cos(yaw) - side * Math.sin(yaw),
  hide: false,
});

// A thief can cross a street but should never wait in a traffic lane.
// Test the entire swept segment, including after an edit or a skipped frame.
export function footways(town) {
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  const roads = [], barriers = [];
  for (const edge of town.edges) {
    const strip = { a: nodes.get(edge.a), b: nodes.get(edge.b), half: roadWidth(edge) / 2 };
    (edge.structure ? barriers : roads).push(strip);
  }
  for (const f of town.fences ?? []) barriers.push({ a: f, b: f.end, half: postRadius });
  for (const { a, b } of railSegments(town)) barriers.push({ a, b, half: RAIL_WIDTH / 2 });
  const props = town.items.filter(o => !animalTraits(o.type, o.variant));
  for (const f of ferryRoutes(town)) {
    for (const [a, b] of [[f.from, f.points[0]], [f.to, f.points.at(-1)]]) {
      barriers.push({ a, b, half: 0.68 });
      const port = terminal(town, a);
      props.push({ ...ferryHousePosition(a, b, port?.half, port?.next), type: 'stop' });
    }
  }
  function clear(a, b, entering) {
    for (const o of props) {
      if (o === entering) continue;
      if (o.type === 'airfield' ? runwayRoadOverlap(o, a, b, body) : gap(o, a, b) < radius(o) + body) return false;
    }
    if (town.terrain?.some(h => gap(h, a, b) < h.r + body)) return false;
    for (const strip of barriers) {
      const margin = strip.half + body;
      if (Math.max(a.x, b.x) + margin < Math.min(strip.a.x, strip.b.x) ||
          Math.min(a.x, b.x) - margin > Math.max(strip.a.x, strip.b.x) ||
          Math.max(a.z, b.z) + margin < Math.min(strip.a.z, strip.b.z) ||
          Math.min(a.z, b.z) - margin > Math.max(strip.a.z, strip.b.z)) continue;
      if (segmentGap(a, b, strip.a, strip.b) < margin) return false;
    }
    return !waterCrosses(town, a, b, body + WATER_BANK);
  }
  const verge = p => !roads.some(r => gap(p, r.a, r.b) < r.half + body);
  return { clear, verge, props };
}

// All front doors face local +Z. The cinema, bookshop and villa have
// off-centre entrances. Continue just inside the wall before disappearing.
function entrance(target) {
  const side = target.type === 'neighbourhood' ? [0, 0.25, 0.684, 0, -0.701][target.variant] : 0;
  const yaw = target.yaw ?? 0;
  return [offset(target, yaw, 0, side), offset(target, yaw, 1.6, side)];
}

export function thiefPathValid(town, route) {
  if (!route) return false;
  const { target, points } = route;
  const home = town.items.find(o => o.type === target.type && o.variant === target.variant && !distance(o, target));
  if (!home) return false;
  const [inside, front] = entrance(home);
  if (distance(points.at(-1), inside) > 1e-6 || distance(points.at(-2), front) > 1e-6) return false;
  const { clear, verge } = footways(town);
  return points.every((p, i) => (i >= points.length - 2 || verge(p)) &&
    (!i || clear(points[i - 1], p, i === points.length - 1 ? home : null)));
}

// Work backwards from the door. Each dash gets farther from the destination
// so reversing the route produces a winding approach without backtracking.
function nextStop(path, target, hidingPlaces, canStop, random) {
  const from = path.at(-1), previous = distance(from, target);
  const usable = p => distance(p, target) > previous + 0.8 && distance(p, target) < 14 &&
    distance(from, p) > 1.4 && distance(from, p) < 6.6 && canStop(from, p);
  const nearby = hidingPlaces.filter(o => distance(from, o) < 8 && distance(target, o) > previous);
  // Try both shoulders of nearby trees and building corners first.
  for (let i = 0; i < 8 && nearby.length; i++) {
    const [o] = nearby.splice(Math.floor(random() * nearby.length), 1);
    const yaw = Math.atan2(from.x - o.x, from.z - o.z), sign = random() < 0.5 ? 1 : -1;
    for (const side of [sign, -sign]) {
      const p = offset(o, yaw + side * 1.12, radius(o) + body + 0.07);
      if (usable(p)) return p;
    }
  }
  // With only a single house, alternate short tiptoes and longer crossings
  // to an open patch or the verge. Bound the search even in a closed yard.
  const heading = Math.atan2(from.x - target.x, from.z - target.z);
  const side = path.length % 2 ? 1 : -1;
  for (let i = 0; i < 16; i++) {
    const angle = heading + side * (i % 2 ? 1 : -1) * (0.25 + 0.17 * Math.floor(i / 2) + random() * 0.42);
    const p = offset(from, angle, i % 3 === 2 ? 6.4 : 2.1 + random() * 2);
    if (usable(p)) return p;
  }
}

// The desktop tour has a physical board edge. XR cities grow freely.
export function thiefPath(town, random = Math.random, inBounds = () => true) {
  const targets = town.items.filter(o => buildings.has(o.type));
  if (!targets.length) return null;
  const { clear, verge, props } = footways(town);
  const canStop = (from, p) => inBounds(p) && verge(p) && clear(from, p);
  for (let i = 0; i < 5 && targets.length; i++) {
    const [target] = targets.splice(Math.floor(random() * targets.length), 1);
    const points = entrance(target);
    if (!points.every(inBounds) || !clear(points[0], points[1], target)) continue;
    const hidingPlaces = props.filter(o => o !== target && cover.has(o.type));
    const legs = 3 + Math.floor(random() * 2);
    for (let j = 0; j < legs; j++) {
      const p = nextStop(points, target, hidingPlaces, canStop, random);
      if (!p) break;
      if (j) points.at(-1).hide = true;
      points.push(p);
      if (distance(p, target) >= 10) break;
    }
    if (points.length >= 4) return { target, points: points.reverse() };
  }
  return null;
}
