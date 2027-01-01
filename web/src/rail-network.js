import { distance, point, project } from './map.js';

const epsilon = 1e-6;
const key = p => Math.round(p.x / epsilon) + '/' + Math.round(p.z / epsilon);

// Keep strokes intact for saving, extending and erasing. Split only the
// running network, including where two independently drawn tracks cross.
function split(a, b) {
  const x = b.a.x - a.a.x, z = b.a.z - a.a.z;
  const det = a.dx * b.dz - a.dz * b.dx;
  if (Math.abs(det) < 1e-10) {
    for (const [s, t] of [[a, b], [b, a]]) for (const p of [s.a, s.b])
      if (distance(p, project(p, t.a, t.b)) < epsilon) t.cuts.push(p);
    return;
  }
  const u = (x * b.dz - z * b.dx) / det, v = (x * a.dz - z * a.dx) / det;
  if (Math.min(u, v) < -1e-9 || Math.max(u, v) > 1 + 1e-9) return;
  const p = point(a.a.x + u * a.dx, a.a.z + u * a.dz);
  a.cuts.push(p);
  b.cuts.push(p);
}

function build(lines) {
  const nodes = new Map(), sections = [];
  function node(p) {
    const id = key(p);
    if (!nodes.has(id)) nodes.set(id, { at: p, links: new Set() });
    return nodes.get(id);
  }
  for (const line of lines) for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i];
    sections.push({ line, a, b, dx: b.x - a.x, dz: b.z - a.z, cuts: [a, b],
      left: Math.min(a.x, b.x), right: Math.max(a.x, b.x),
      low: Math.min(a.z, b.z), high: Math.max(a.z, b.z) });
  }
  const ordered = sections.slice().sort((a, b) => a.left - b.left);
  for (const [i, a] of ordered.entries()) for (let j = i + 1; j < ordered.length; j++) {
    const b = ordered[j];
    if (b.left > a.right + epsilon) break;
    if (a.line !== b.line && b.low <= a.high + epsilon && b.high >= a.low - epsilon) split(a, b);
  }
  const expanded = new Map(lines.map(line => [line, [line[0]]]));
  for (const { line, a, cuts } of sections) {
    let last = node(a);
    cuts.sort((p, q) => distance(p, a) - distance(q, a));
    for (const p of cuts) {
      const next = node(p);
      if (last === next) continue;
      last.links.add(next);
      next.links.add(last);
      expanded.get(line).push(next.at);
      last = next;
    }
  }
  return { nodes, expanded, at: p => nodes.get(key(p)) };
}

// Hover, preview, track meshes and traffic all share the same geometry.
// Edits replace strokes. Also detect in-place extension of legacy spurs.
const cache = new WeakMap();
export function network(town) {
  const lines = (town.rails ?? []).flatMap(r => r.branch ? [r.points, r.branch] : [r.points]);
  let graph = cache.get(town);
  if (!graph || graph.lines.length !== lines.length ||
      lines.some((line, i) => line !== graph.lines[i] || line.length !== graph.sizes[i])) {
    graph = { ...build(lines), lines, sizes: lines.map(l => l.length) };
    cache.set(town, graph);
  }
  return graph;
}

export function getTurnouts(town) {
  const result = [];
  for (const { at, links } of network(town).nodes.values()) {
    if (links.size < 3) continue;
    const angles = Array.from(links, n => Math.atan2(n.at.x - at.x, n.at.z - at.z));
    let best = Infinity, yaw;
    for (const a of angles) for (const b of angles) {
      const dot = Math.cos(a - b);
      if (dot < best) { best = dot; yaw = a; }
    }
    result.push({ x: at.x, z: at.z, yaw });
  }
  return result;
}

// Prefer the stem of a turnout as the common terminal. At that end the
// last carriage is clear of the points before a different route is chosen.
function score(home) {
  let prev = home, length = 0, [node] = home.links;
  while (true) {
    length += distance(node.at, prev.at);
    if (node.links.size !== 2) break;
    [prev, node] = [node, Array.from(node.links).find(n => n !== prev)];
  }
  const approach = Math.atan2(node.at.x - prev.at.x, node.at.z - prev.at.z);
  let worst = 1;
  for (const n of node.links) if (n !== prev)
    worst = Math.min(worst, Math.cos(approach - Math.atan2(n.at.x - node.at.x, n.at.z - node.at.z)));
  return Math.min(length, 4.5) + Math.max(-1, worst);
}

// On an open network a turnout may face away from the approaching
// train. Reach that arm from the opposite buffer on the return trip,
// instead of making a hairpin turn through the points. Every new
// terminal is connected once. All its routes have that buffer at the
// same end so a reversing engine stays in place when changing route.
function shuttleRoutes(tips) {
  const paths = [], terminals = new Map([[tips[0], false]]);
  for (const [origin, reverse] of terminals) {
    const stack = [origin], parent = new Map([[origin, null]]);
    while (stack.length) {
      const node = stack.pop(), prev = parent.get(node);
      for (const next of node.links) {
        if (next === prev) continue;
        if (prev && node.links.size > 2) {
          const a = prev.at, b = node.at, c = next.at;
          const dot = (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z);
          if (dot < -0.5 * distance(a, b) * distance(b, c)) continue;
        }
        parent.set(next, node);
        if (next.links.size !== 1) stack.push(next);
        else if (!terminals.has(next)) {
          terminals.set(next, !reverse);
          const points = [];
          for (let n = next; n; n = parent.get(n)) points.push(n.at);
          paths.push(reverse ? points : points.reverse());
          if (terminals.size === tips.length) return paths;
        }
      }
    }
  }
}

// Plan excursions only when editing. Walk each undirected edge once,
// recording a route to every terminal and across each closing link.
// No recursion or enumeration of all possible paths through a mesh.
function excursions(group) {
  const tips = [...group].filter(n => n.links.size === 1).sort((a, b) => score(b) - score(a));
  const degree = [...group].reduce((sum, n) => sum + n.links.size, 0);
  if (degree === 2 * (group.size - 1)) {
    const paths = shuttleRoutes(tips);
    if (paths) return paths;
  }
  const home = tips[0] ?? [...group].find(n => n.links.size === 2) ?? group.values().next().value;
  const paths = [], seen = new Set([home]), stack = [home];
  const pending = new Map(Array.from(group, n => [n, new Set(n.links)]));
  while (stack.length) {
    const node = stack.at(-1), edges = pending.get(node);
    if (!edges.size) {
      stack.pop();
      continue;
    }
    const next = edges.values().next().value;
    edges.delete(next);
    pending.get(next).delete(node);
    const visited = seen.has(next);
    if (visited || next.links.size === 1) {
      const points = stack.map(n => n.at);
      points.push(next.at);
      paths.push(points);
    }
    if (!visited) {
      seen.add(next);
      stack.push(next);
    }
  }
  return paths;
}

export function runningLines(town) {
  const graph = network(town), components = new Map(), result = new Map();
  for (const rail of town.rails ?? []) {
    const root = graph.at(rail.points[0]);
    if (components.has(root)) {
      result.set(rail, components.get(root));
      continue;
    }
    const group = new Set([root]);
    for (const node of group) for (const other of node.links) group.add(other);
    const simple = !rail.branch && graph.expanded.get(rail.points).length === rail.points.length &&
      group.size === new Set(rail.points.map(key)).size && [...group].every(n => n.links.size <= 2);
    const paths = simple ? [rail.points] : excursions(group);
    for (const node of group) components.set(node, paths);
    result.set(rail, paths);
  }
  return result;
}
