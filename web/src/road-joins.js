import { distance, profile, roadWidth, RAMP_LENGTH, spanOverlap } from './map.js';

// Two equal verges meet at halfWidth * tan(turn / 2) along each
// branch. Leave room for the round end of a wider or branching street.
// Cap the setback on hairpins so it can never consume the entire ramp.
function landing(way, branches) {
  if (branches.length === 1) return 0;
  let inset = 0.24;
  for (const other of branches) {
    if (other === way) continue;
    const dot = Math.max(-1, Math.min(1, way.x * other.x + way.z * other.z));
    const radius = Math.max(way.half, other.half);
    const corner = radius * Math.sqrt((1 + dot) / Math.max(1 - dot, 0.001));
    const through = branches.length === 2 && way.half === other.half && way.flow === -other.flow;
    const reach = through ? Math.abs(way.x * other.z - way.z * other.x) : 1;
    inset = Math.max(inset, corner + 0.1, radius * reach + 0.06);
  }
  return Math.min(RAMP_LENGTH - 1.15, inset);
}

// Share the approach dimensions between the paint, the 3D models and
// traffic. Compute them from the current graph, never store them in saves.
export function structureJoins({ nodes, edges }, only) {
  const joins = new Map(), ways = new Map();
  for (const edge of only ? [only] : edges) if (edge.structure) {
    joins.set(edge, {});
    ways.set(edge.a, []);
    ways.set(edge.b, []);
  }
  if (!joins.size) return joins;
  const points = new Map(nodes.map(n => [n.id, n]));
  for (const edge of edges) {
    if (!ways.has(edge.a) && !ways.has(edge.b)) continue;
    const a = points.get(edge.a), b = points.get(edge.b);
    if (!a || !b) continue;
    const length = distance(a, b);
    if (!length) continue;
    const { direction } = profile(edge);
    const flow = direction === 'both' ? 0 : direction === 'forward' ? 1 : -1;
    for (const [from, to] of [[a, b], [b, a]]) {
      ways.get(from.id)?.push({ edge, x: (to.x - from.x) / length, z: (to.z - from.z) / length,
        half: roadWidth(edge) / 2, flow: from === a ? flow : -flow });
    }
  }
  for (const [edge, join] of joins) {
    const a = points.get(edge.a), b = points.get(edge.b);
    const length = a && b && distance(a, b);
    if (!length) {
      joins.delete(edge);
      continue;
    }
    for (const side of ['start', 'end']) {
      const branches = ways.get(side === 'start' ? a.id : b.id);
      const inset = landing(branches.find(w => w.edge === edge), branches);
      // Borrow space for a gentler slope on wide bends. Keep a central
      // span even on the shortest bridge and respect every crossing.
      const limit = length / 2 - 1;
      const extra = Math.max(0, Math.min(inset - 0.6, limit - RAMP_LENGTH));
      join[side] = { inset, extent: RAMP_LENGTH + extra };
    }
    if (join.start.extent === RAMP_LENGTH && join.end.extent === RAMP_LENGTH) continue;
    for (const road of edges) {
      if (road === edge) continue;
      const c = points.get(road.a), d = points.get(road.b);
      if (!c || !d) continue;
      const overlap = spanOverlap(a, b, edge, c, d, road);
      if (!overlap) continue;
      const { near, far, radius } = overlap;
      join.start.extent = Math.min(join.start.extent, Math.max(RAMP_LENGTH, near - radius));
      join.end.extent = Math.min(join.end.extent, Math.max(RAMP_LENGTH, length - far - radius));
    }
  }
  return joins;
}

// Only the paint graph gets short level extensions. Each ends square at
// the matching deck. Node IDs, routes and the saved graph stay unchanged.
export function groundStreets(town, joins) {
  if (!joins.size) return town;
  const nodes = town.nodes.slice(), points = new Map(nodes.map(n => [n.id, n]));
  const edges = town.edges.filter(e => !e.structure);
  for (const [edge, { start, end }] of joins) {
    const a = points.get(edge.a), b = points.get(edge.b);
    const length = distance(a, b);
    const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
    for (const [from, d] of [[a, start.inset], [b, -end.inset]]) {
      if (!d) continue;
      const id = Symbol();
      nodes.push({ id, x: from.x + d * dx, z: from.z + d * dz, ramp: true });
      edges.push({ ...edge, structure: undefined, [d > 0 ? 'b' : 'a']: id });
    }
  }
  return { ...town, nodes, edges };
}
