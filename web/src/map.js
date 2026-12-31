// Planar road graph in model units. Its extent grows with the player.
import { runwayGap, runwayRoadOverlap, runwaysOverlap } from './runway.js';

export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
export const point = (x, z) => ({ x, z });
export const validPoint = (p) => Number.isFinite(p.x) && Number.isFinite(p.z);
export const blank = () => ({ nodes: [], edges: [], items: [], cars: [], serial: 1 });

// Saves from the first browser version have neither field.
export const LANE_WIDTH = 0.84;
export function profile(edge = {}) {
  const { lanes, direction } = edge;
  return {
    lanes: lanes === 2 || lanes === 3 ? lanes : 1,
    direction: direction === 'forward' || direction === 'reverse' ? direction : 'both',
  };
}
export function roadWidth(edge) {
  const { lanes, direction } = profile(edge);
  return LANE_WIDTH * lanes * (direction === 'both' ? 2 : 1) + 0.5;
}
export function onRoad(hit, margin = 0) {
  return !!hit.edge && hit.d <= roadWidth(hit.edge) / 2 + margin;
}
// Clearance uses the outer edge of every road, including a wider but more
// distant street at an intersection. A small allowance covers garden plots.
export function streetOverlaps(graph, obj) {
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  if (obj.type === 'airfield') return graph.edges.some(e =>
    runwayRoadOverlap(obj, nodes.get(e.a), nodes.get(e.b), roadWidth(e) / 2),
  );
  return graph.edges.some(
    (e) =>
      distance(obj, project(obj, nodes.get(e.a), nodes.get(e.b))) <
      radius(obj.type) + roadWidth(e) / 2 - 0.13,
  );
}

// A freehand stroke is one editable section up to the next junction, even
// when a curve consists of many tiny edges. Older saves have no stroke id.
export function sectionOf(graph, edge) {
  if (!edge) return [];
  if (edge.stroke == null) return [edge];
  const ways = new Map(graph.nodes.map((n) => [n.id, []]));
  for (const e of graph.edges) {
    ways.get(e.a).push(e);
    ways.get(e.b).push(e);
  }
  const found = new Set([edge]);
  for (const e of found) {
    for (const id of [e.a, e.b]) {
      const connected = ways.get(id);
      if (connected.length !== 2) continue;
      for (const other of connected) {
        if (other.stroke === edge.stroke && other.direction === edge.direction && other.lanes === edge.lanes)
          found.add(other);
      }
    }
  }
  return [...found];
}

export function changeSection(graph, edge, settings) {
  const shape = profile(settings);
  const section = sectionOf(graph, edge);
  if (!section.length) return false;
  if (roadWidth(shape) > roadWidth(edge)) {
    const wider = { nodes: graph.nodes, edges: section.map((e) => ({ ...e, ...shape })) };

    if (graph.items.some((o) => streetOverlaps(wider, o))) return false;
  }
  for (const e of section) Object.assign(e, shape);
  return true;
}

export function project(p, a, b) {
  const x = b.x - a.x,
    z = b.z - a.z;
  const t = clamp(((p.x - a.x) * x + (p.z - a.z) * z) / (x * x + z * z || 1), 0, 1);
  return point(a.x + x * t, a.z + z * t);
}

export function nearest(graph, p) {
  const dict = new Map(graph.nodes.map((n) => [n.id, n]));
  let best = { d: Infinity },
    onSurface = false;
  for (const edge of graph.edges) {
    const a = dict.get(edge.a),
      b = dict.get(edge.b),
      at = project(p, a, b),
      d = distance(p, at);
    const contains = d <= roadWidth(edge) / 2;
    if ((contains && !onSurface) || (contains === onSurface && d < best.d)) {
      onSurface = contains;
      best = { edge, at, d, a, b };
    }
  }
  return best;
}

export function snap(graph, q, start = null) {
  const hit = nearest(graph, q);
  if (!onRoad(hit)) return q;
  let target = hit.at;
  for (const node of [hit.a, hit.b].sort((a, b) => distance(a, hit.at) - distance(b, hit.at))) {
    if (distance(hit.at, node) < 0.57) {
      target = point(node.x, node.z);
      break;
    }
  }
  // End caps can be wider than a short extension. Do not trap that stroke
  // inside the magnet of the very node the player is trying to extend.
  if (start && distance(start, target) < 0.12 && distance(start, q) >= 0.55) return q;
  return target;
}

function crossing(a, b, c, d) {
  const u = b.x - a.x,
    v = b.z - a.z,
    x = d.x - c.x,
    z = d.z - c.z,
    det = u * z - v * x;
  if (Math.abs(det) < 1e-7) return null;
  const t = ((c.x - a.x) * z - (c.z - a.z) * x) / det,
    s = ((c.x - a.x) * v - (c.z - a.z) * u) / det;
  return t >= -1e-6 && t <= 1.000001 && s >= -1e-6 && s <= 1.000001 ? point(a.x + t * u, a.z + t * v) : null;
}

// Split both streets at every crossing. Reusing shared endpoints makes T-junctions
// and erasure independent of the order in which the user drew the streets.
export function addPath(graph, path, settings) {
  const stroke = graph.serial++;
  const style = { ...profile(settings), stroke };
  const lookup = new Map(graph.nodes.map((n) => [n.id, n]));
  const makeNode = (p) => {
    const near = graph.nodes.find((n) => distance(p, n) < 0.12);
    if (near) return near;
    const n = { id: graph.serial++, x: p.x, z: p.z };
    lookup.set(n.id, n);
    graph.nodes.push(n);
    return n;
  };
  const connect = (a, b, properties = style) => {
    if (a === b || graph.edges.some((e) => (e.a === a.id && e.b === b.id) || (e.a === b.id && e.b === a.id)))
      return;
    graph.edges.push({ ...properties, a: a.id, b: b.id });
  };
  for (let i = 1; i < path.length; i++) {
    const a = makeNode(path[i - 1]),
      b = makeNode(path[i]);
    if (a === b) continue;
    const line = new Set([a, b]);
    for (const edge of [...graph.edges]) {
      const c = lookup.get(edge.a),
        d = lookup.get(edge.b);
      const hit = crossing(a, b, c, d);
      const cuts = new Set([c, d]);
      if (hit) {
        const node = makeNode(hit);
        cuts.add(node);
        line.add(node);
      } else {
        for (const n of [a, b]) if (distance(n, project(n, c, d)) < 0.001) cuts.add(n);
        for (const n of [c, d]) if (distance(n, project(n, a, b)) < 0.001) line.add(n);
      }
      if (cuts.size > 2) {
        graph.edges.splice(graph.edges.indexOf(edge), 1);
        const chain = [...cuts].sort((p, q) => distance(p, c) - distance(q, c));
        for (let j = 1; j < chain.length; j++) connect(chain[j - 1], chain[j], edge);
      }
    }
    const chain = [...line].sort((p, q) => distance(p, a) - distance(q, a));
    for (let j = 1; j < chain.length; j++) connect(chain[j - 1], chain[j]);
  }
  prune(graph);
}
export function prune(g) {
  const used = new Set(g.edges.flatMap((e) => [e.a, e.b]));
  g.nodes = g.nodes.filter((n) => used.has(n.id));
  if (!g.edges.length) g.cars = [];
}

export function simplify(samples, tolerance = 0.18) {
  if (samples.length <= 2) return samples.slice();
  let index = 0,
    large = tolerance;
  const a = samples[0],
    b = samples.at(-1);
  for (let i = 1; i < samples.length - 1; i++) {
    const d = distance(samples[i], project(samples[i], a, b));
    if (d > large) {
      large = d;
      index = i;
    }
  }
  return index
    ? simplify(samples.slice(0, index + 1), tolerance)
        .slice(0, -1)
        .concat(simplify(samples.slice(index), tolerance))
    : [a, b];
}

const footprints = {
  tree: 0.51, animal: 0.85, stop: 0.65, ride: 1.65, park: 1.4, airfield: 4.18,
  woodland: 0.85, lightPost: 0.36, nightMarket: 1.36,
};
export const radius = (type) => footprints[type] ?? 1.28;
export function hitToy(item, p) {
  if (item.type === 'airfield') return runwayGap(item, p, false) < 0.19;
  return distance(item, p) < radius(item.type) + 0.19;
}

export function inApproach(strip, toy) {
  if (strip.type !== 'airfield') return false;
  if (toy.type === 'airfield') return runwaysOverlap(strip, toy);
  return runwayGap(strip, toy) < radius(toy.type);
}

export function blocked(p, items) {
  return !validPoint(p) || items.some((item) => {
    if (p.type === 'airfield') return inApproach(p, item);
    if (item.type === 'airfield') return inApproach(item, p);
    return distance(item, p) < radius(p.type) + radius(item.type);
  });
}

export function runwayConflict(town) {
  return town.items.some(strip => strip.type === 'airfield' && (
    streetOverlaps(town, strip) || town.items.some(o => o !== strip && inApproach(strip, o))
  ));
}

export function demo() {
  const g = blank(),
    loop = [];
  const arc = (x, z, r, start) => {
    for (let i = 0; i <= 7; i++) {
      const a = ((start + (i * 90) / 7) * Math.PI) / 180;
      loop.push(point(x + r * Math.cos(a), z + r * Math.sin(a)));
    }
  };
  arc(-6.8, -3.15, 3.05, 180);
  arc(4.05, -2.55, 3.65, 270);
  arc(4.85, 1.9, 2.85, 360);
  arc(-6.45, 1.35, 3.4, 450);
  addPath(g, [...loop, loop[0]]);
  addPath(g, [
    point(-1.5, -6.2),
    point(-1.5, -2.1),
    point(-1.42, -1.4),
    point(-1.17, -0.76),
    point(-0.8, -0.25),
    point(0.17, 0.8),
    point(0.55, 1.46),
    point(0.75, 2.15),
    point(0.8, 2.7),
    point(0.8, 4.75),
  ]);
  addPath(g, [point(7.7, -1.3), point(14.8, -1.3)]);
  const put = (type, variant, x, z, yaw = 0) => g.items.push({ type, variant, x, z, yaw });
  put('house', 0, -7.12, 2.03, 0.22);
  put('house', 1, -3.72, 2.1, -0.12);
  put('windmill', 0, -5.7, -3.1, 0.35);
  put('shop', 0, 2.12, -2.87, 0.15);
  put('house', 2, 4.74, 2.12, -0.36);
  put('barn', 0, -12.97, -1.9, 0.75);
  put('house', 3, 2.6, -8.7, 0.12);
  put('house', 0, 6.17, -8.49, -0.38);
  put('house', 1, 5.67, 7.77, 0.3);
  const trees = [
    [-8, -2.2, 0],
    [-7.55, -3.34, 1],
    [-3.26, -3.88, 1],
    [-3.45, -1.56, 2],
    [-5.21, 0.56, 3],
    [5.1, -3.44, 1],
    [5.87, -2.42, 0],
    [4.7, -1.79, 4],
    [2.53, 2.65, 2],
    [5.88, 0.47, 0],
    [-11.9, 1.53, 1],
    [-13.2, 2.26, 2],
    [-13.9, 1, 1],
    [-11.46, 3.72, 3],
    [-10.3, 5.21, 4],
    [-9.12, 6.05, 0],
    [-8.23, 7.27, 1],
    [-6.94, 7.36, 2],
    [-10.8, 7.39, 1],
    [8.52, 4.72, 0],
    [8.93, 3.43, 4],
    [7.54, 5.64, 1],
    [8.38, 7.31, 2],
    [-9.79, -6.58, 2],
    [-10.73, -5.78, 4],
    [-11.05, -7.4, 1],
    [-6.5, -8.14, 1],
    [-4.78, -8.8, 0],
    [-3.94, -8.12, 2],
    [0.02, -8.44, 4],
    [8.83, -5.53, 1],
    [9.46, -6.58, 0],
    [13.77, 3.4, 1],
    [14.79, 2.46, 2],
    [14.4, 5.72, 0],
    [13.62, -4.76, 3],
    [14.81, -5.64, 1],
  ];
  for (const [x, z, i] of trees) put('tree', i, x, z);
  for (const [x, z, variant] of [
    [-5, 5.18, 0],
    [3.5, 4.32, 1],
    [-9.43, -1, 2],
    [-3.26, -6.6, 4],
    [4, -5.8, 0],
    [7.27, 1.86, 3],
    [-1.88, -1.1, 1],
    [11, -1.7, 2],
  ]) {
    g.cars.push({ id: g.serial++, x, z, variant });
  }
  return g;
}
