import { clamp, distance, point, project, radius, RAMP_LENGTH, roadWidth, simplify } from './map.js';
import { postRadius, segmentGap } from './fences.js';
import { runwayRoadOverlap } from './runway.js';
import { WATER_BANK, waterCrosses } from './water.js';
import { draftTrack, roundTrip } from './rail-stroke.js';

export const RAIL_WIDTH = 1.12, MIN_RAIL = 10, MIN_BRANCH = 5, MIN_TRACK = 2;
const halfTrack = RAIL_WIDTH / 2, maxLines = 32, maxPoints = 512, epsilon = 1e-6;
const engine = variant => variant === 0 || variant === 1;
// Older saves put the locomotive type directly on the line. An explicit
// empty list keeps a bare track, including one whose last train was erased.
export const railTrains = rail => rail.trains ?? (engine(rail.variant) ? [rail.variant] : []);
const valid = p => [p?.x, p?.z].every(n => Number.isFinite(n) && Math.abs(n) < 1e6);
const gap = (p, a, b) => distance(p, project(p, a, b));
const dot = (a, b) => a.dx * b.dx + a.dz * b.dz;
const shift = (p, v, d) => point(p.x + v.dx * d, p.z + v.dz * d);
const lerp = (a, b, t) => point(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);

function segment(a, b, start = 0) {
  const length = distance(a, b);
  return {
    a, b, length, start, dx: (b.x - a.x) / length, dz: (b.z - a.z) / length,
    left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), near: Math.min(a.z, b.z), far: Math.max(a.z, b.z),
  };
}

// Skip distant pairs before projecting. A large town can contain hundreds
// of short road sections and many thousands of sleeper positions.
function nearbyGap(a, b, clearance) {
  if (a.right + clearance < b.left || a.left - clearance > b.right ||
      a.far + clearance < b.near || a.near - clearance > b.far) return Infinity;
  return segmentGap(a.a, a.b, b.a, b.b);
}

function path(points) {
  let length = 0;
  const segments = [];
  for (let i = 1; i < points.length; i++) {
    const part = segment(points[i - 1], points[i], length);
    segments.push(part);
    length += part.length;
  }
  return { length, segments };
}

export function railSegments(town) {
  const segments = [];
  for (const rail of town.rails ?? []) for (const points of [rail.points, rail.branch]) {
    if (!points) continue;
    for (let i = 1; i < points.length; i++) segments.push({ a: points[i - 1], b: points[i] });
  }
  return segments;
}

function touches(item, { a, b }) {
  return item.type === 'airfield' ? runwayRoadOverlap(item, a, b, halfTrack)
    : gap(item, a, b) < radius(item) + halfTrack;
}

export function railBlocks(town, item) {
  return railSegments(town).some(part => touches(item, part));
}

function closest(town, p) {
  let best = { index: -1, d: Infinity };
  for (const [index, rail] of (town.rails ?? []).entries()) {
    for (const points of [rail.points, rail.branch]) {
      if (!points) continue;
      for (let i = 1; i < points.length; i++) {
        const at = project(p, points[i - 1], points[i]), d = distance(p, at);
        if (d < best.d) best = { index, d, at, i, points, branch: points === rail.branch };
      }
    }
  }
  return best;
}

export function hitRail(town, p) {
  const hit = closest(town, p);
  return hit.d <= halfTrack + 0.19 ? hit.index : -1;
}

export function removeRail(town, p) {
  const hit = closest(town, p);
  if (hit.d > halfTrack + 0.19) return false;
  if (hit.branch) {
    const rail = town.rails[hit.index], i = switchIndex(rail);
    // Drop an inserted vertex, but retain an original bend in the route.
    if (i > 0 && i < rail.points.length - 1 &&
        gap(rail.points[i], rail.points[i - 1], rail.points[i + 1]) < epsilon) rail.points.splice(i, 1);
    delete rail.branch;
    if (rail.onSpur) {
      delete rail.onSpur;
      delete rail.start;
    }
  } else town.rails.splice(hit.index, 1);
  return true;
}

// Remove hand jitter, then cut each corner with a quadratic Bézier. Keep
// both termini fixed and leave a tangent between consecutive curves.
function smooth(raw) {
  const n = Math.min(384, raw.length);
  const sparse = Array.from({ length: n }, (_, i) => {
    const p = raw[Math.round(i * (raw.length - 1) / (n - 1))];
    return point(p.x, p.z);
  });
  const points = simplify(sparse, 0.24);
  const result = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], a = segment(points[i - 1], p), b = segment(p, points[i + 1]);
    if (dot(a, b) < 0.3) return null;
    const trim = Math.min(3.2, 0.44 * Math.min(a.length, b.length));
    const first = shift(p, a, -trim), last = shift(p, b, trim);
    const count = Math.max(3, Math.ceil(Math.acos(clamp(dot(a, b), -1, 1)) / 0.17));
    for (let k = 0; k <= count; k++) {
      const t = k / count;
      result.push(lerp(lerp(first, p, t), lerp(p, last, t), t));
    }
  }
  result.push(points.at(-1));
  return result;
}

function validPath(points, minimum, loop = false) {
  if (!Array.isArray(points) || points.length < 2 || points.length > maxPoints) return false;
  for (const p of points) if (!valid(p)) return false;
  const { segments, length } = path(points);
  if (length < minimum - epsilon) return false;
  if (loop && dot(segments[0], segments.at(-1)) < 0.9) return false;
  for (const [i, s] of segments.entries()) {
    if (s.length <= epsilon) return false;
    if (i && dot(s, segments[i - 1]) < 0.9) return false;
    for (let j = 0; j < i - 1; j++) {
      const prev = segments[j];
      if (loop && j === 0 && i === segments.length - 1) continue;
      const d = nearbyGap(s, prev, RAIL_WIDTH);
      const gap = Math.min(s.start - prev.start - prev.length,
        loop ? length - s.start - s.length + prev.start : Infinity);
      if (d <= epsilon || (d < RAIL_WIDTH && gap > 1.5)) return false;
    }
  }
  return true;
}

function switchIndex(rail) {
  return rail.points.findIndex(p => p.x === rail.branch[0].x && p.z === rail.branch[0].z);
}

function validLine(rail) {
  if (!rail || !Array.isArray(rail.points) || !rail.points.every(valid)) return false;
  const loop = roundTrip(rail.points), modern = rail.variant === 4;
  if (!modern && (loop || !engine(rail.variant) || rail.trains !== undefined)) return false;
  if (modern && (!Array.isArray(rail.trains) || rail.trains.length > 2 || !rail.trains.every(engine) ||
      new Set(rail.trains).size !== rail.trains.length)) return false;
  if (rail.start !== undefined && (!Number.isFinite(rail.start) || rail.start < 0 || rail.start > 1)) return false;
  if (rail.onSpur !== undefined && (rail.onSpur !== true || !rail.branch)) return false;
  const min = modern && !loop ? [MIN_TRACK, 6.5, MIN_RAIL][rail.trains.length] : MIN_RAIL;
  if (!validPath(rail.points, min, loop)) return false;
  if (rail.branch === undefined) return true;
  if (loop || !validPath(rail.branch, MIN_BRANCH)) return false;
  const i = switchIndex(rail);
  if (i < 1 || i >= rail.points.length - 1) return false;
  const main = path(rail.points), spur = path(rail.branch);
  const at = main.segments[i].start;
  if (Math.min(at, main.length - at) < MIN_BRANCH - epsilon ||
      dot(main.segments[i - 1], spur.segments[0]) < 0.9) return false;
  // Only the switch itself is shared. The diverging route must clear its
  // parent track before reaching its terminus and must never rejoin it.
  for (const s of spur.segments) for (const m of main.segments) {
    const d = nearbyGap(s, m, RAIL_WIDTH);
    if (d <= epsilon && (s.start || (m.a !== rail.points[i] && m.b !== rail.points[i]))) return false;
    if (s.start >= 3.5 && d < RAIL_WIDTH) return false;
    if (s.b === rail.branch.at(-1) && gap(s.b, m.a, m.b) < RAIL_WIDTH) return false;
  }
  return true;
}

export function validRails(town) {
  if (!town) return false;
  if (town.rails === undefined) return true;
  if (!Array.isArray(town.rails) || town.rails.length > maxLines) return false;
  const ids = new Set();
  for (const rail of town.rails) {
    if (!rail || !Number.isSafeInteger(rail.id) || rail.id < 1 || rail.id >= town.serial || ids.has(rail.id) ||
        !validLine(rail)) return false;
    ids.add(rail.id);
  }
  return true;
}

// Clip to the bridge/tunnel width in its own coordinate system. Trains
// may pass through the middle without a barrier, never through the ramps.
function clearOfRamps(road, track) {
  const across = p => (p.x - road.a.x) * road.dz - (p.z - road.a.z) * road.dx;
  const along = p => (p.x - road.a.x) * road.dx + (p.z - road.a.z) * road.dz;
  const x = across(track.a), u = across(track.b) - x, z = along(track.a), v = along(track.b) - z;
  const width = road.half + halfTrack;
  const from = u ? z + v * clamp((-width - x) / u, 0, 1) : z;
  const to = u ? z + v * clamp((width - x) / u, 0, 1) : z + v;
  return Math.min(from, to) >= RAMP_LENGTH + halfTrack &&
    Math.max(from, to) <= road.length - RAMP_LENGTH - halfTrack;
}

function roadMap(town) {
  const nodes = new Map((town.nodes ?? []).map(n => [n.id, { ...n, links: [] }]));
  const roads = (town.edges ?? []).map(edge => {
    const a = nodes.get(edge.a), b = nodes.get(edge.b);
    const road = { ...segment(a, b), half: roadWidth(edge) / 2, structure: edge.structure };
    a.links.push(road);
    b.links.push(road);
    return road;
  });
  const junctions = [...nodes.values()].filter(n => {
    const [a, b] = n.links;
    return n.links.length !== 2 || a.structure || b.structure || a.half !== b.half || Math.abs(dot(a, b)) < 0.98;
  });
  return { roads, junctions };
}

const crossingError = 'Kreuze die Straße möglichst rechtwinklig auf einem geraden Stück.';
const clearanceError = 'Lass mehr Abstand zwischen Bahnübergang, Weiche und Gleisende.';
const queueError = 'Verlängere das Gleis, damit beide Züge den Bahnübergang freigeben können.';
// The short coupled pair has four cars. At least one buffer must leave
// the whole road clear, otherwise its barrier could never reopen.
function trapsPair(gate, length) {
  const det = Math.abs(gate.dx * gate.rz - gate.dz * gate.rx);
  return !gate.branch && Math.max(gate.distance, length - gate.distance) <=
    0.75 + 3 * 1.35 + 0.61 + (gate.half + 0.22) / det;
}
function crossings(route, graph, all) {
  const { railId, branch, segments, length, fork, loop } = route;
  const nearby = [], gates = [];
  for (const s of segments) for (const r of graph.roads) {
    const width = halfTrack + r.half;
    if (nearbyGap(s, r, width) >= width) continue;
    if (r.structure) {
      if (!clearOfRamps(r, s)) return 'Halte die Rampen der Brücke oder des Tunnels frei.';
      continue;
    }
    const det = s.dx * r.dz - s.dz * r.dx;
    if (Math.abs(det) < 0.93) return crossingError;
    nearby.push({ s, r });
    const x = r.a.x - s.a.x, z = r.a.z - s.a.z;
    const t = (x * r.dz - z * r.dx) / det;
    const u = (x * s.dz - z * s.dx) / det;
    if (t < -epsilon || t > s.length + epsilon || u < -epsilon || u > r.length + epsilon) continue;
    const p = shift(s.a, s, t), at = s.start + t, deck = r.half / Math.abs(det);
    if (!loop && (at < deck + (branch ? 3.5 : 4.5) || length - at < deck + 4.5 || Math.abs(at - fork) < deck + 3.5))
      return clearanceError;
    if (graph.junctions.some(n => distance(n, p) < 2.3))
      return 'Halte Abstand zu Straßenenden und Kreuzungen.';
    // A vertex on either polyline can produce two hits at the same place.
    if (gates.some(g => distance(g, p) < epsilon)) continue;
    if (all.some(g => distance(g, p) < 4.5)) return 'Lass mehr Platz zwischen den Bahnübergängen.';
    const gate = {
      id: railId + '/' + (branch ? 1 : 0) + '/' + (at / length).toFixed(12),
      railId, branch, distance: at, ...p, dx: r.dx, dz: r.dz, half: r.half, rx: s.dx, rz: s.dz,
    };
    gates.push(gate);
    all.push(gate);
  }
  // Near misses, parallel overlaps and dead ends must never gain a gate.
  for (const { s, r } of nearby) {
    const range = (r.half + halfTrack) / 0.93 + epsilon;
    const near = d => d >= s.start - range && d <= s.start + s.length + range;
    if (!gates.some(g => (near(g.distance) || loop && (near(g.distance + length) || near(g.distance - length))) &&
        gap(g, r.a, r.b) <= range)) return crossingError;
  }
  return '';
}

function inspect(town) {
  const all = [], error = message => ({ crossings: [], error: message });
  if (!town.rails?.length) return { crossings: all };
  const graph = roadMap(town), previous = [];
  for (const rail of town.rails) {
    if (!validLine(rail)) return error('Zeichne das Gleis länger und mit sanften Bögen.');
    const main = path(rail.points);
    const fork = rail.branch ? main.segments[switchIndex(rail)].start : Infinity;
    const routes = [{ ...main, railId: rail.id, branch: false, fork, loop: roundTrip(rail.points) }];
    if (rail.branch) routes.push({ ...path(rail.branch), railId: rail.id, branch: true, fork: 0 });
    for (const route of routes) {
      for (const s of route.segments) {
        if (previous.some(p => nearbyGap(s, p, RAIL_WIDTH) < RAIL_WIDTH))
          return error('Halte Abstand zum anderen Gleis.');
        if (town.items?.some(o => touches(o, s))) return error('Ein Spielzeug steht im Gleis.');
        if (waterCrosses(town, s.a, s.b, halfTrack + WATER_BANK)) return error('Das Gleis braucht trockenen Boden.');
        if (town.fences?.some(f => segmentGap(s.a, s.b, f, f.end) < halfTrack + postRadius))
          return error('Ein Zaun steht im Weg.');
      }
      const message = crossings(route, graph, all);
      if (message) return error(message);
    }
    if (!routes[0].loop && railTrains(rail).length === 2 &&
        all.some(g => g.railId === rail.id && trapsPair(g, main.length))) return error(queueError);
    for (const route of routes) previous.push(...route.segments);
  }
  return { crossings: all, error: '' };
}

export function railConflict(town) {
  return !!inspect(town).error;
}

export function railCrossings(town) {
  return inspect(town).crossings;
}

function branchAt(town, raw) {
  const hit = closest(town, raw[0]);
  const rail = town.rails?.[hit.index];
  if (!rail || hit.d > 0.94) return 'Beginne die Weiche auf einem Gleis.';
  if (roundTrip(rail.points)) return 'Setze die Weiche an ein offenes Gleis.';
  if (rail.branch) return 'Dieses Gleis hat schon eine Weiche.';
  const points = [...rail.points];
  let i = hit.i;
  if (distance(points[i - 1], hit.at) < 0.05) i--;
  else if (distance(points[i], hit.at) >= 0.05) points.splice(i, 0, hit.at);
  if (i < 1 || i === points.length - 1) return clearanceError;
  const start = points[i], heading = segment(points[i - 1], start);
  const branch = draftTrack({}, [start, ...raw.slice(1)]).line;
  if (!branch || distance(start, branch[1]) <= epsilon) return 'Zeichne einen sanften Abzweig.';
  const out = segment(start, branch[1]);
  if (dot(heading, out) < 0.3) return 'Ziehe die Weiche in Richtung des zweiten Gleisendes.';
  // Ease out of the parent tangent without moving the chosen terminus.
  const extent = Math.min(out.length, 5);
  const first = shift(start, heading, extent * 0.36), last = shift(start, out, extent * 0.64);
  const end = shift(start, out, extent);
  const curve = [start];
  for (let k = 1; k <= 8; k++) {
    const t = k / 8;
    const middle = lerp(first, last, t);
    curve.push(lerp(lerp(lerp(start, first, t), middle, t), lerp(middle, lerp(last, end, t), t), t));
  }
  if (out.length > extent + epsilon) curve.push(branch[1]);
  curve.push(...branch.slice(2));
  const next = { ...rail, points, branch: curve };
  const trial = { ...town, rails: town.rails.map(r => r === rail ? next : r) };
  const error = inspect(trial).error;
  if (error) return error;
  town.rails[hit.index] = next;
  return '';
}

export function addRail(town, variant, raw) {
  if (!Array.isArray(raw) || raw.length < 2 || !raw.every(valid)) return 'Wähle zwei Punkte auf der Spielfläche.';
  if (variant === 3) return branchAt(town, raw);
  if (variant === 4) return drawTrack(town, raw);
  if (variant !== 0 && variant !== 1) return 'Wähle einen Zug aus.';
  if (town.rails?.length >= maxLines) return '32 Züge erreicht. Entferne zuerst ein Gleis.';
  const points = smooth(raw);
  if (!points) return 'Zeichne sanftere Kurven.';
  if (path(points).length < MIN_RAIL) return 'Das Gleis braucht mehr Länge.';
  const rail = { id: town.serial, variant, points };
  const error = inspect({ ...town, rails: [...(town.rails ?? []), rail] }).error;
  if (error) return error;
  (town.rails ??= []).push(rail);
  town.serial++;
  return '';
}

// Freehand geometry is independent of the trains placed on it. Extend from
// either painted buffer, connect two open lines, or return to the start.
export function railPath(town, variant, samples) {
  if (samples.length < 2 || !samples.every(valid)) return samples;
  if (variant === 3) {
    const hit = closest(town, samples[0]);
    const raw = hit.d <= 0.94 ? [hit.at, ...samples.slice(1)] : samples;
    return draftTrack({}, raw).preview ?? raw;
  }
  const plan = draftTrack(town, samples);
  return typeof plan === 'string' ? samples : plan.preview;
}

function drawTrack(town, raw) {
  const draft = draftTrack(town, raw);
  if (typeof draft === 'string') return draft;
  const { source, dest, line, branch } = draft;
  if (!source && town.rails?.length >= maxLines) return '32 Strecken erreicht. Entferne zuerst ein Gleis.';
  if (line.length > maxPoints) return 'Diese Strecke hat zu viele Bögen. Beginne ein neues Gleis.';
  if (path(line).length < MIN_TRACK) return 'Zeichne ein längeres Gleisstück.';
  const trains = source ? [...railTrains(source)] : [];
  if (dest && dest !== source) {
    for (const type of railTrains(dest)) {
      if (trains.includes(type)) return 'Entferne vor dem Verbinden einen der gleichartigen Züge.';
      trains.push(type);
    }
  }
  const next = { ...source, id: source?.id ?? town.serial, variant: 4, trains, [branch ? 'branch' : 'points']: line };
  delete next.start;
  delete next.onSpur;
  const rails = (town.rails ?? []).filter(r => r !== dest || r === source);
  if (source) rails[rails.indexOf(source)] = next;
  else rails.push(next);
  const error = inspect({ ...town, rails }).error;
  if (error) return error;
  town.rails = rails;
  if (!source) town.serial++;
  return '';
}

export function planTrain(town, p, variant) {
  if (!engine(variant)) return 'Wähle einen Personen- oder Güterzug.';
  const hit = valid(p) && closest(town, p);
  if (!hit || hit.d > 0.94) return 'Setze den Zug auf ein Gleis.';
  const rail = town.rails[hit.index], trains = railTrains(rail);
  if (trains.includes(variant)) return 'Dieser Zug fährt schon auf der Strecke.';
  const length = path(rail.points).length;
  if (length < (trains.length ? MIN_RAIL : 6.5) - epsilon)
    return 'Verlängere das Gleis für diesen Zug.';
  if (trains.length && !roundTrip(rail.points) && length < 18 && town.edges?.length &&
      railCrossings(town).some(g => g.railId === rail.id && trapsPair(g, length))) return queueError;
  const a = hit.points[hit.i - 1], b = hit.points[hit.i];
  const prefix = hit.branch ? rail.points.slice(0, switchIndex(rail)) : [];
  const route = path([...prefix, ...hit.points]);
  const s = route.segments[prefix.length + hit.i - 1].start + distance(a, hit.at);
  return { ...hit.at, yaw: Math.atan2(b.x - a.x, b.z - a.z), railId: rail.id,
    start: clamp(s / route.length, 0, 1), onSpur: hit.branch };
}

export function addTrain(town, p, variant) {
  const plan = planTrain(town, p, variant);
  if (typeof plan === 'string') return plan;
  const rail = town.rails.find(r => r.id === plan.railId);
  rail.trains = [...railTrains(rail), variant];
  rail.variant = 4;
  rail.start = plan.start;
  if (plan.onSpur) rail.onSpur = true;
  else delete rail.onSpur;
  return '';
}

// Test the moving carriages, not the original drop position. Removing a
// train leaves its rails, stations, crossing equipment and sibling intact.
export function removeTrain(town, p, live) {
  for (const train of live?.trains ?? []) {
    if (!train.cars.some(c => {
      const dx = p.x - c.x, dz = p.z - c.z;
      const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
      return Math.abs(dx * sin + dz * cos) < 0.73 && Math.abs(dx * cos - dz * sin) < 0.56;
    })) continue;
    const rail = town.rails?.find(r => r.id === (train.railId ?? train.id));
    if (!rail || !railTrains(rail).includes(train.variant)) continue;
    rail.trains = railTrains(rail).filter(v => v !== train.variant);
    rail.variant = 4;
    delete rail.start;
    delete rail.onSpur;
    return true;
  }
  return false;
}
