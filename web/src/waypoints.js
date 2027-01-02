import { addPath, distance, MIN_STRUCTURE, point, project, structureConflict, validPoint } from './map.js';
import { network } from './rail-network.js';
import { validRails } from './rail.js';
import { MAX_WATER_POINTS, validWater } from './water.js';
import { ferryConflict, planFerry, riverPath, routeWet } from './ferry.js';
import { followFrontage } from './frontage.js';
import { isParkingLot, parkingAt } from './parking.js';
import { layoutError } from './connections.js';
import { MAX_RUNWAY, MIN_RUNWAY, runwayEnds, runwayFrom } from './runway.js';

const same = (a, b) => distance(a, b) < 1e-6;
const mix = (a, b, t) => point(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
const long = (a, b) => distance(a, b) >= 6;
const key = p => p.x + '/' + p.z;
const copy = p => point(p.x, p.z);
const ease = t => t * t * (3 - 2 * t);

// Short samples on one smooth stroke are not separate street corners.
// Let them follow the nearest handle, but never pull another junction,
// a different stroke, the end of a bridge or a signal out of place.
function roadHandles(town, nodes, add) {
  const links = new Map(town.nodes.map(n => [n.id, []]));
  for (const edge of town.edges) for (const id of [edge.a, edge.b]) links.get(id).push(edge);
  const fixed = new Set();
  for (const n of town.nodes) {
    const edges = links.get(n.id);
    if (n.signal || edges.length !== 2 || edges[0].stroke !== edges[1].stroke || edges.some(e => e.structure))
      fixed.add(n.id);
  }
  const picked = new Set(fixed);
  for (const n of town.nodes) {
    const follow = [];
    let crowded = false;
    for (const edge of links.get(n.id)) {
      let cur = n, way = edge, d = 0;
      while (way) {
        const neighbour = nodes.get(way.a === cur.id ? way.b : way.a);
        d += distance(cur, neighbour);
        if (d >= 2.7 || neighbour === n) break;
        if (d < 1.4 && picked.has(neighbour.id)) crowded = true;
        if (fixed.has(neighbour.id)) break;
        follow.push([neighbour.id, ease(1 - d / 2.7)]);
        cur = neighbour;
        way = links.get(cur.id).find(e => e !== way);
      }
    }
    if (fixed.has(n.id) || !crowded) {
      picked.add(n.id);
      add('road', n, { node: n.id, follow });
    }
  }
}

// Handles describe the town at pinch start. Midpoints are virtual until
// release, so simply activating the tool never changes the saved geometry.
export function waypoints(town, visible = town) {
  const handles = [], nodes = new Map(town.nodes.map(n => [n.id, n]));
  const add = (kind, p, ref) => handles.push({ kind, ...copy(p), ...ref });
  roadHandles(town, nodes, add);
  town.edges.forEach(({ a, b, structure }, edge) => {
    if (!structure && long(nodes.get(a), nodes.get(b)))
      add('road', mix(nodes.get(a), nodes.get(b), .5), { edge });
  });

  // Keep the ends and every switch. Between them only offer well-spaced
  // points, even on a bend made up of many short smoothing segments.
  const seen = new Set();
  if (visible.rails?.length) {
    const graph = network(town);
    for (const line of graph.expanded.values()) {
      let last;
      for (const [i, p] of line.entries()) {
        if (i && long(line[i - 1], p)) {
          last = mix(line[i - 1], p, .5);
          add('rail', last);
        }
        if (!i || i === line.length - 1 || graph.at(p).links.size !== 2 ||
            (distance(last, p) >= 2.4 && distance(p, line.at(-1)) > 1.2)) {
          const node = graph.at(p);
          if (!seen.has(node)) add('rail', node.at);
          seen.add(node);
          last = p;
        }
      }
    }
  }
  visible.water?.forEach(({ points, kind }, shape) => {
    let last;
    for (const [i, p] of points.entries()) {
      if ((i || kind === 'lake') && points.length < MAX_WATER_POINTS && long(points.at(i - 1), p))
        add(kind, mix(points.at(i - 1), p, .5), { shape, index: i, insert: true });
      if (i && same(points[0], p)) continue;
      if (!i || points.length <= 4 || distance(last, p) >= 1.45 || (kind === 'river' && i === points.length - 1)) {
        add(kind, p, { shape, index: i });
        last = p;
      }
    }
  });
  seen.clear();
  for (const f of visible.fences ?? []) for (const p of [f, f.end]) {
    if (!seen.has(key(p))) add('fence', p);
    seen.add(key(p));
  }
  for (const item of visible.items) if (item.type === 'airfield')
    runwayEnds(item).forEach((p, index) => add('runway', p, { id: item.id, index }));
  return handles;
}

// Preserve the longitudinal position and lane side of cars, and the
// centreline and heading of musical pads, including on one-way streets.
function followRoad(town, next, nodes, changes) {
  function carry(item, note, building) {
    let selected, best = Infinity;
    for (const edge of town.edges) {
      if (note || building ? edge.structure : item.deck && (edge.structure ?? 'ground') !== item.deck) continue;
      const a = nodes.get(edge.a), b = nodes.get(edge.b);
      if (note && Math.abs(Math.atan2(b.x - a.x, b.z - a.z) - item.yaw) > 1e-6) continue;
      const at = project(item, a, b), d = distance(at, item);
      if (d < best) {
        best = d;
        selected = { edge, a, b, at };
      }
    }
    if (!selected || !changes.has(selected.edge)) return;
    const { edge, a, b, at } = selected;
    const line = changes.get(edge), length = distance(a, b);
    const u = distance(a, at) / length * (line.length - 1), i = Math.min(line.length - 2, Math.floor(u));
    const start = line[i], end = line[i + 1], q = mix(start, end, u - i);
    const yaw = Math.atan2(end.x - start.x, end.z - start.z);
    const offset = note ? 0 : ((b.z - a.z) * (item.x - at.x) - (b.x - a.x) * (item.z - at.z)) / length;
    item.x = q.x + Math.cos(yaw) * offset;
    item.z = q.z - Math.sin(yaw) * offset;
    if (note) item.yaw = yaw;
    if (building) building.yaw += yaw - Math.atan2(b.x - a.x, b.z - a.z);
  }
  for (const car of next.cars) carry(car, false);
  for (const note of next.notes ?? []) carry(note, true);
  for (const item of next.items) {
    if (isParkingLot(item)) {
      if (item.curb) carry(item.curb, false, item);
      Object.assign(item, parkingAt(next, item));
    } else if (item.frontage) {
      carry(item.frontage, false, item);
      followFrontage(next, item);
    }
  }
}

function road(town, next, handle, target, lines) {
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  const changes = new Map(), moved = new Map();
  if (handle.node != null) moved.set(handle.node, target);
  for (const [id, weight] of handle.follow ?? []) {
    const p = nodes.get(id);
    moved.set(id, point(p.x + weight * (target.x - handle.x), p.z + weight * (target.z - handle.z)));
  }
  for (const [i, edge] of town.edges.entries()) {
    const { a, b } = edge;
    if (i !== handle.edge && !moved.has(a) && !moved.has(b)) continue;
    const line = i === handle.edge ? [nodes.get(a), target, nodes.get(b)] :
      [moved.get(a) ?? nodes.get(a), moved.get(b) ?? nodes.get(b)];
    changes.set(edge, line);
    lines.push(line);
  }
  if (town.nodes.some(n => n.id !== handle.node && distance(moved.get(n.id) ?? n, target) < .12) ||
      lines.some(line => distance(line[0], line[1]) < .12))
    return 'Lass etwas Abstand zum nächsten Straßenpunkt.';
  for (const [edge, [a, b]] of changes) if (edge.structure && distance(a, b) < MIN_STRUCTURE - 1e-6)
    return edge.structure === 'bridge' ? 'Die Brücke braucht mehr Länge.' : 'Der Tunnel braucht mehr Länge.';
  if (!next) return;
  for (const node of next.nodes) if (moved.has(node.id)) Object.assign(node, moved.get(node.id));
  // Reinsert the changed pieces with the drawing tool's intersection
  // logic. Keep the original stroke ids, styles and node attachments.
  for (const [edge, path] of changes) {
    if (edge.structure) continue;
    const index = next.edges.findIndex(e => e.a === edge.a && e.b === edge.b);
    if (index < 0) continue;
    next.edges.splice(index, 1);
    const stroke = next.serial;
    const error = addPath(next, path, edge);
    if (error) return error;
    if (next.edges.length > 500) return '500 Straßenabschnitte erreicht.';
    for (const e of next.edges) if (e.stroke === stroke) e.stroke = edge.stroke;
    if (next.serial === stroke + 1) next.serial = stroke;
  }
  if (structureConflict(next)) return 'Lass Brücken und Tunnel lang genug und die Rampen frei.';
  followRoad(town, next, nodes, changes);
}

// Taper the displacement along the path, not through space. A nearby
// parallel track stays put and adjacent switches remain fixed. Insert
// supporting samples only where a long straight rail needs a new bend.
function reshape(points, index, target, radius, rail) {
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) cumulative.push(cumulative[i - 1] + distance(points[i - 1], points[i]));
  const length = cumulative.at(-1), origin = cumulative[index], pick = points[index];
  const loop = same(points[0], points.at(-1));
  let left = loop ? length / 2 : origin, right = loop ? length / 2 : length - origin;
  if (rail && points.length === 2) return points.map((p, i) => i === index ? target : p);
  if (rail) for (const [i, p] of points.entries()) {
    if (rail.at(p)?.links.size === 2 || same(pick, p)) continue;
    const delta = cumulative[i] - origin;
    if (delta < 0) left = Math.min(left, -delta);
    if (delta > 0) right = Math.min(right, delta);
    if (loop) {
      left = Math.min(left, length - delta);
      right = Math.min(right, length + delta);
    }
  }
  const output = [];
  function push(p, at) {
    let delta = at - origin;
    if (loop && Math.abs(delta) > length / 2) delta -= Math.sign(delta) * length;
    if (Math.abs(delta) < 1e-6) return output.push(target);
    const reach = Math.min(radius, delta < 0 ? left : right);
    if (Math.abs(delta) >= reach) return output.push(p);
    const amount = ease(1 - Math.abs(delta) / reach);
    output.push(point(p.x + (target.x - pick.x) * amount, p.z + (target.z - pick.z) * amount));
  }
  for (const [i, p] of points.entries()) {
    const at = cumulative[i];
    if (rail && i && at - cumulative[i - 1] > .8) {
      const start = cumulative[i - 1];
      const near = d => loop ? Math.min(Math.abs(d - origin), length - Math.abs(d - origin)) : Math.abs(d - origin);
      const reverse = near(at) < near(start);
      const reach = Math.min(at - start, radius - Math.min(near(at), near(start)));
      const count = Math.ceil(reach / .65);
      for (let j = 1; j <= count; j++) {
        const d = reverse ? at - reach * (count - j + 1) / count : start + reach * j / count;
        if (d > start + 1e-6 && d < at - 1e-6) push(mix(points[i - 1], p, (d - start) / (at - start)), d);
      }
    }
    push(p, at);
  }
  return output;
}

function track(town, next, handle, target, lines) {
  const graph = network(town), changed = new Map();
  for (const [i, rail] of town.rails.entries()) for (const part of ['points', 'branch']) {
    if (!rail[part]) continue;
    const points = graph.expanded.get(rail[part]).slice();
    let index = points.findIndex(p => same(p, handle));
    if (index < 0) {
      index = points.findIndex((p, j) => j && same(project(handle, points[j - 1], p), handle));
      if (index < 0) continue;
      points.splice(index, 0, copy(handle));
    }
    const moved = reshape(points, index, target, 6, graph);
    lines.push(moved);
    if (!changed.has(i)) changed.set(i, next ? next.rails[i] : { ...rail });
    changed.get(i)[part] = next ? moved.map(copy) : moved;
  }
  if (!validRails({ serial: town.serial, rails: [...changed.values()] })) return 'Lass dem Gleis mehr Länge und Platz für sanfte Bögen.';
}

function water(town, next, handle, target, lines) {
  const { shape, index, insert, kind } = handle;
  const before = town.water[shape], points = before.points.slice();
  if (insert) points.splice(index, 0, copy(handle));
  const lake = kind === 'lake';
  if (lake) points.push(points[0]);
  const moved = reshape(points, index, target, 2.3);
  lines.push(moved);
  const outline = lake ? moved.slice(0, -1) : moved;
  if (!validWater({ water: [{ kind, points: outline }] }))
    return lake ? 'Ziehe ein Ufer, das sich nicht selbst kreuzt.' : 'Lass den Fluss etwas länger.';
  if (!next) return;
  const after = next.water[shape];
  after.points = outline.map(copy);
  if (lake) return;
  // A freighter follows the new course, including bends added between
  // its docks. On a transverse ferry crossing the piers own the route.
  for (const ship of next.freighters ?? []) {
    if (!routeWet(before, ship.points)) continue;
    const dock = p => moved[points.findIndex(q => same(q, p))] ?? p;
    const path = riverPath(after, dock(ship.points[0]), dock(ship.points.at(-1)));
    if (path) ship.points = path;
  }
}

function refitFerries(next) {
  if (!ferryConflict(next)) return;
  const nodes = new Map(next.nodes.map(n => [n.id, n]));
  const old = next.ferries;
  next.ferries = [];
  for (const f of old) {
    const path = planFerry(next, nodes.get(f.a), nodes.get(f.b));
    if (typeof path === 'string') return path;
    next.ferries.push({ ...f, points: path.points });
  }
}

export function moveWaypoint(town, handle, p, preview = false) {
  const lines = [];
  if (!handle || !p || !validPoint(p) || Math.max(Math.abs(p.x), Math.abs(p.z)) >= 1e6)
    return { error: 'Wähle einen Punkt auf der Spielfläche.', lines };
  const next = preview ? null : structuredClone(town);
  const target = copy(p);
  let error;
  switch (handle.kind) {
    case 'road': error = road(town, next, handle, target, lines); break;
    case 'rail': error = track(town, next, handle, target, lines); break;
    case 'river': case 'lake': error = water(town, next, handle, target, lines); break;
    case 'runway': {
      const strip = town.items.find(item => item.id === handle.id);
      const ends = runwayEnds(strip);
      ends[handle.index] = target;
      lines.push(ends);
      const plan = runwayFrom(...ends);
      if (plan.length < MIN_RUNWAY || plan.length > MAX_RUNWAY) error = 'Prüfe die Länge der Landebahn.';
      else if (next) Object.assign(next.items.find(item => item.id === handle.id), plan);
      break;
    }
    case 'fence':
      for (const f of next?.fences ?? town.fences) {
        if (!same(f, handle) && !same(f.end, handle)) continue;
        const line = [same(f, handle) ? target : copy(f), same(f.end, handle) ? target : copy(f.end)];
        lines.push(line);
        if (distance(...line) < .12) error = 'Lass Abstand zum nächsten Zaunpfosten.';
        if (next) {
          Object.assign(f, copy(line[0]));
          f.end = copy(line[1]);
        }
      }
      break;
  }
  if (!error && !lines.length) error = 'Wähle einen Wegpunkt.';
  if (!error && next && ['road', 'river', 'lake'].includes(handle.kind))
    error = refitFerries(next) || layoutError(next);
  return error || preview ? { error, lines } : { next, lines };
}
