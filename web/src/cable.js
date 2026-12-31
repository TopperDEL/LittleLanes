import { clamp, distance, project, radius, roadWidth, simplify, validPoint } from './map.js';
import { fenceBlocks, segmentGap } from './fences.js';
import { garlands } from './garlands.js';
import { runwayRoadOverlap } from './runway.js';
import { waterBlocks } from './water.js';
import { railBlocks } from './rail.js';
import { heightAt } from './terrain.js';

export const MIN_CABLE = 4, MAX_CABLE = 22, CABLE_HEIGHT = 2.3;
const clearance = radius('alpine', 3), epsilon = 1e-6;
const bearing = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const valid = p => p && validPoint(p) && Math.abs(p.x) < 1e6 && Math.abs(p.z) < 1e6;
const between = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });

// Older towns have exactly two items per pair. Keeping posts in traversal
// order lets the same ID own a whole route, with no overlapping end posts.
export function cablePairs(items) {
  const pairs = new Map();
  for (const item of items) {
    if (item?.type !== 'alpine' || item.variant !== 3) continue;
    if (!pairs.has(item.pair)) pairs.set(item.pair, []);
    pairs.get(item.pair).push(item);
  }
  return pairs;
}

export function snapCable(town, p) {
  let nearest = p, best = 1.15;
  for (const line of cablePairs(town.items).values()) {
    for (const end of [line[0], line.at(-1)]) {
      const d = distance(p, end);
      if (d < best) { best = d; nearest = end; }
    }
  }
  return nearest;
}

function touches(item, a, b) {
  if (item === a || item === b) return false;
  return item.type === 'airfield' ? runwayRoadOverlap(item, a, b, clearance)
    : distance(item, project(item, a, b)) < radius(item) + clearance;
}

export function cableBlocks(town, item) {
  for (const line of cablePairs(town.items).values()) {
    for (let i = 1; i < line.length; i++) if (touches(item, line[i - 1], line[i])) return true;
  }
  return false;
}

const top = (town, post) => ({ x: post.x, z: post.z, y: heightAt(town, post) + CABLE_HEIGHT });

// Find the ridge where a hanging cabin would be closest to the hillside.
// The extra lateral samples catch steep banks beside a valley.
function ridge(town, a, b) {
  if (!town.terrain?.length) return;
  const length = distance(a, b), count = Math.ceil(length / 0.35);
  const x = (b.z - a.z) * 0.32 / length, z = (a.x - b.x) * 0.32 / length;
  let gap = 1.12, at;
  for (let i = 1; i < count; i++) {
    const t = i / count, p = between(a, b, t);
    const floor = Math.max(heightAt(town, p), heightAt(town, { x: p.x + x, z: p.z + z }),
      heightAt(town, { x: p.x - x, z: p.z - z }));
    const space = a.y + (b.y - a.y) * t - floor;
    if (space < gap) { gap = space; at = t; }
  }
  return at;
}

// The same route planner drives the pointer preview and the final edit.
// Ignore controller jitter, keep distinct bends and support long spans.
export function cablePath(town, samples) {
  if (!Array.isArray(samples) || samples.length < 2 || !samples.every(valid)) return [];
  const points = samples.slice();
  points[0] = snapCable(town, points[0]);
  points[points.length - 1] = snapCable(town, points.at(-1));
  const path = simplify(points, 0.79);
  for (let i = 1; i < path.length - 1;) {
    if (distance(path[i], path[i - 1]) < MIN_CABLE || distance(path[i], path.at(-1)) < MIN_CABLE)
      path.splice(i, 1);
    else i++;
  }
  const route = [top(town, path[0])];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const spans = Math.ceil(distance(a, b) / MAX_CABLE) || 1;
    if (spans > 200) return [route[0], top(town, b)];
    for (let j = 1; j <= spans; j++) route.push(top(town, j === spans ? b : between(a, b, j / spans)));
  }
  for (let i = 1; i < route.length && route.length < 200; i++) {
    const a = route[i - 1], b = route[i], length = distance(a, b);
    if (length < 2 * MIN_CABLE) continue;
    const at = ridge(town, a, b);
    if (at === undefined) continue;
    const margin = MIN_CABLE / length;
    route.splice(i, 0, top(town, between(a, b, clamp(at, margin, 1 - margin))));
    i--; // Another ridge can still obstruct either half.
  }
  return route;
}

function obstruction(town, candidate) {
  const pairs = cablePairs(town.items);
  if (!pairs.size) return '';
  const lights = garlands(town.items);
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  const spans = [];
  for (const [pair, posts] of pairs) {
    if (posts.length < 2 || !posts.every(valid)) return 'Die Seilbahn braucht mindestens zwei Masten.';
    for (let i = 1; i < posts.length; i++) spans.push({ pair, a: posts[i - 1], b: posts[i] });
    if (candidate !== undefined && pair !== candidate) continue;
    for (const p of posts) {
      if (fenceBlocks(town, p)) return 'Ein Mast steht auf dem Zaun.';
      if (waterBlocks(town, p)) return 'Die Masten brauchen festen Boden.';
      if (railBlocks(town, p)) return 'Halte die Gleise frei.';
    }
    for (let i = 2; i < posts.length; i++) {
      const a = bearing(posts[i - 2], posts[i - 1]), b = bearing(posts[i - 1], posts[i]);
      if (Math.abs(turn(a, b)) > Math.PI * 0.75) return 'Ziehe die Kurve etwas weiter.';
    }
  }
  for (const span of spans) {
    const { a, b, pair } = span;
    if (candidate !== undefined && pair !== candidate) continue;
    const length = distance(a, b);
    if (length < MIN_CABLE - epsilon) return 'Stelle die Masten weiter auseinander.';
    if (length > MAX_CABLE + epsilon) return 'Stelle die Masten näher zusammen.';
    if (ridge(town, top(town, a), top(town, b)) !== undefined)
      return 'Der Hang ist zu steil. Setze einen Mast auf den Bergkamm.';
    for (const item of town.items) if (touches(item, a, b))
      return item.type === 'airfield' ? 'Halte die Flugbahn frei.' : 'Ein Spielzeug steht der Seilbahn im Weg.';
    for (const edge of town.edges) {
      const start = nodes.get(edge.a), end = nodes.get(edge.b);
      const gap = roadWidth(edge) / 2 + clearance;
      if (edge.structure === 'bridge' && segmentGap(a, b, start, end) < gap)
        return 'Die Seilbahn braucht Abstand zur Brücke.';
      for (const p of [a, b]) {
        if (distance(p, project(p, start, end)) < gap - 0.13)
          return 'Stelle die Masten neben die Straße.';
      }
    }
    for (const { a: c, b: d } of spans) {
      if (a === c || a === d || b === c || b === d) continue;
      if (segmentGap(a, b, c, d) < 2 * clearance) return 'Seilbahnen dürfen sich nicht kreuzen.';
    }
    for (const [c, d] of lights.values()) {
      if (c && d && segmentGap(a, b, c, d) < clearance)
        return 'Die Seilbahn kreuzt eine Lichterkette.';
    }
  }
  return '';
}

export function cableConflict(town) {
  return !!obstruction(town);
}

// Face each end towards its neighbour. At bends put the upright outside
// the turn, where the suspended cabin can pass the angled guide wheels.
function orient(posts, pair) {
  return posts.map((post, i) => {
    let yaw;
    if (!i) yaw = bearing(post, posts[i + 1]);
    else if (i === posts.length - 1) yaw = bearing(post, posts[i - 1]);
    else {
      const a = bearing(posts[i - 1], post), delta = turn(a, bearing(post, posts[i + 1]));
      yaw = a + delta / 2 + (delta < 0 ? Math.PI : 0);
    }
    return { ...post, pair, yaw };
  });
}

function connect(town, points) {
  if (points.length < 2 || !points.every(valid)) return 'Wähle zwei Punkte auf der Spielfläche.';
  const pairs = cablePairs(town.items);
  const a = snapCable(town, points[0]), b = snapCable(town, points.at(-1));
  const head = pairs.get(a.pair) ?? [], tail = pairs.get(b.pair) ?? [];
  if (head === tail) return 'Wähle einen Endmast einer anderen Seilbahn.';
  if (head[0] === a) head.reverse();
  if (tail.at(-1) === b) tail.reverse();
  const fresh = points.slice(head.length ? 1 : 0, points.length - (tail.length ? 1 : 0));
  if (town.items.length + fresh.length > 200) return 'Für die Masten ist zu wenig Platz.';
  let serial = town.serial;
  const pair = a.pair ?? b.pair ?? serial++;
  const added = fresh.map(({ x, z }) => ({ type: 'alpine', variant: 3, x, z, id: serial++ }));
  const line = orient([...head, ...added, ...tail], pair);
  const items = town.items.filter(o => !head.includes(o) && !tail.includes(o)).concat(line);
  const error = obstruction({ ...town, items }, pair);
  if (error) return error;
  town.items = items;
  town.serial = serial;
  return '';
}

export function addCablePath(town, samples) {
  return connect(town, cablePath(town, samples));
}

export function addCable(town, a, b) {
  return connect(town, [a, b]);
}

export function removeCablePost(town, item) {
  if (item?.type !== 'alpine' || item.variant !== 3) return false;
  const line = cablePairs(town.items).get(item.pair);
  const i = line?.findIndex(p => p.id === item.id);
  if (i == null || i < 0) return false;
  const parts = [line.slice(0, i), line.slice(i + 1)].filter(posts => posts.length >= 2);
  town.items = town.items.filter(o => !line.includes(o));
  for (const [index, posts] of parts.entries())
    town.items.push(...orient(posts, index === 0 ? item.pair : town.serial++));
  return true;
}
