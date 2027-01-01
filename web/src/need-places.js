import { blocked, distance, point, project, radius, roadWidth } from './map.js';
import { cableBlocks } from './cable.js';
import { fenceBlocks } from './fences.js';
import { ferryBlocks } from './ferry.js';
import { garlands } from './garlands.js';
import { RAIL_WIDTH, railSegments } from './rail.js';
import { heightAt, terrainBlocks } from './terrain.js';
import { waterBlocks } from './water.js';

// Model tops, rounded up. Only include destinations where people live,
// work or gather. Never instantiate meshes just to find a roof on sync.
const tops = {
  house: [1.9, 1.9, 1.9, 1.9], barn: [2], windmill: [3.2], shop: [2.3],
  neighbourhood: [2.3, 2.1, 2.2, 3.1, 1.9],
  park: [1, 1.8, 1.1, 1, 2.3, 1.9, 2.7],
  stall: [2.9, 3.2, 3, 3.1], nightMarket: { 2: 2.6, 3: 2.8 },
  rail: { 2: 1.9 }, airport: { 2: 1.4 }, dig: { 2: 2.3 }, winter: { 1: 2.4 },
};
const all = [0, 1, 2, 3, 4, 5, 9];
const preferences = {
  park: [1, 2, 3, 5, 9], shop: [0, 1, 2, 3, 4, 5],
  stall: [0, 1, 2, 3, 5, 9], nightMarket: [0, 1, 2, 3, 5, 9],
  barn: [0, 2, 3, 4], windmill: [0, 2, 4],
};

function place({ type, variant = 0, x, z }, y, at, { dx, dz, half }) {
  // Most buildings have no save ID. Item order changes when the player
  // erases a different toy, so identify the site by its position.
  const id = ['need', type, variant, x, z].join(':');
  const yaw = Math.atan2(at.x - x, at.z - z);
  const near = car => {
    if (car.hidden || car.ferry != null || car.parking != null || Math.abs(car.height ?? 0) > 0.15) return false;
    const u = car.x - at.x, v = car.z - at.z;
    return Math.abs(u * dx + v * dz) < 0.85 && Math.abs(u * dz - v * dx) <= half;
  };
  return { id, x, y, z, yaw, at, near, curb: type === 'stop', kinds: preferences[type] ?? all };
}

export function needPlaces(town, streetEvents = []) {
  const nodes = new Map(town.nodes.map(n => [n.id, { ...n, degree: 0, half: 0 }]));
  const roads = [];
  for (const edge of town.edges) {
    const a = nodes.get(edge.a), b = nodes.get(edge.b), half = roadWidth(edge) / 2;
    const length = distance(a, b);
    if (!length) continue;
    for (const n of [a, b]) {
      n.degree++;
      n.half = Math.max(n.half, half);
    }
    roads.push({ a, b, half, length, structure: edge.structure, dx: (b.x - a.x) / length, dz: (b.z - a.z) / length });
  }
  const streets = roads.filter(r => !r.structure);
  if (!streets.length) return [];
  const turns = [...nodes.values()].filter(n => n.degree !== 2 || n.signal);
  const rails = railSegments(town);
  // Keep the stopping car clear of U-turns, busy junctions and level crossings.
  const safe = at => !turns.some(n => distance(at, n) < (n.degree === 1 ? 1.2 : n.half + 1.4)) &&
    !rails.some(({ a, b }) => distance(at, project(at, a, b)) < RAIL_WIDTH / 2 + 1.1);

  const places = [];
  for (const item of town.items) {
    const y = tops[item.type]?.[item.variant ?? 0];
    if (!y) continue;
    let best;
    for (const road of streets) {
      const at = project(item, road.a, road.b), d = distance(at, item);
      if (d <= road.half + radius(item) + 1.8 && (!best || d < best.d)) best = { at, d, road };
    }
    if (best && safe(best.at)) places.push(place(item, y + heightAt(town, item), best.at, best.road));
  }

  // Also let a single bare street attract every kind of request. Keep
  // these temporary props off the footprint of a future breakdown.
  const breakdown = streetEvents.find(job => job.variant === 8);
  const strings = [...garlands(town.items).values()];
  const size = radius('stop');
  const clear = p => !(breakdown && distance(p, breakdown) < 2 * size) &&
    !blocked(p, town.items) && !fenceBlocks(town, p) && !waterBlocks(town, p) &&
    !terrainBlocks(town, p) && !ferryBlocks(town, p) && !cableBlocks(town, p) &&
    !rails.some(({ a, b }) => distance(p, project(p, a, b)) < RAIL_WIDTH / 2 + size) &&
    !strings.some(([a, b]) => b && distance(p, project(p, a, b)) < size) &&
    !roads.some(({ a, b, half }) => distance(p, project(p, a, b)) < half + size - 0.13);

  const curbs = [];
  for (const road of streets.sort((u, v) => v.length - u.length)) {
    const { a, dx, dz, half, length } = road;
    const count = Math.min(8, Math.max(1, Math.floor(length / 4)));
    for (let i = 0; i < count; i++) {
      const along = length * ((i + 0.5) / count);
      const at = point(a.x + dx * along, a.z + dz * along);
      if (curbs.some(p => distance(p.at, at) < 3) || !safe(at)) continue;
      for (const side of [-1, 1]) {
        const offset = side * (half + size);
        const p = { type: 'stop', x: at.x - dz * offset, z: at.z + dx * offset };
        if (!clear(p) || curbs.some(other => distance(other, p) < 2 * size)) continue;
        curbs.push(place(p, 0, at, road));
        if (curbs.length === 24) return places.concat(curbs);
        break;
      }
    }
  }
  return places.concat(curbs);
}
