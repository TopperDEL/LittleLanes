import { clamp, distance, pinStroke, point, project, radius, roadWidth, simplify } from './map.js';
import { segmentGap } from './fences.js';
import { runwayRoadOverlap } from './runway.js';
import { draftTrack, roundTrip } from './rail-stroke.js';
export { trackEnds, trackSnap } from './rail-stroke.js';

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
  let left = Infinity, right = -Infinity, near = Infinity, far = -Infinity;
  for (const [i, s] of segments.entries()) {
    if (s.length <= epsilon) return false;
    if (i && dot(s, segments[i - 1]) < 0.9) return false;
    left = Math.min(left, s.left);
    right = Math.max(right, s.right);
    near = Math.min(near, s.near);
    far = Math.max(far, s.far);
  }

  // The endpoint guide also runs this check on hover. Sweep along the
  // longer axis so only sections near one another need a distance test.
  const horizontal = right - left >= far - near;
  const ordered = segments.slice().sort((a, b) => horizontal ? a.left - b.left : a.near - b.near);
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i], limit = (horizontal ? a.right : a.far) + RAIL_WIDTH;
    for (let j = i + 1; j < ordered.length; j++) {
      const b = ordered[j];
      if ((horizontal ? b.left : b.near) >= limit) break;
      const prev = a.start < b.start ? a : b, next = prev === a ? b : a;
      if (prev.start + prev.length === next.start || (loop && prev === segments[0] && next === segments.at(-1)))
        continue;
      const d = nearbyGap(prev, next, RAIL_WIDTH);
      const gap = Math.min(next.start - prev.start - prev.length,
        loop ? length - next.start - next.length + prev.start : Infinity);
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

const lineError = 'Zeichne das Gleis länger und mit sanften Bögen.';

// A coupled pair must be able to clear a crossing at one of the buffers.
function trapsPair(gate, length) {
  const det = Math.abs(gate.dx * gate.rz - gate.dz * gate.rx);
  return !gate.branch && Math.max(gate.distance, length - gate.distance) <=
    0.75 + 3 * 1.35 + 0.61 + (gate.half + 0.22) / det;
}

// A visual overlap is always fine. Only install working barriers where
// cars and trains can stop and clear them. Check each intersection on its
// own so drawing across the far end of a route never disables other gates.
function crossings(route, graph, all) {
  const { railId, branch, segments, length, fork, loop, coupled } = route;
  for (const s of segments) for (const r of graph.roads) {
    if (r.structure || s.left > r.right + epsilon || s.right < r.left - epsilon ||
        s.near > r.far + epsilon || s.far < r.near - epsilon) continue;
    const det = s.dx * r.dz - s.dz * r.dx;
    if (Math.abs(det) < 0.93) continue;
    const x = r.a.x - s.a.x, z = r.a.z - s.a.z;
    const t = (x * r.dz - z * r.dx) / det;
    const u = (x * s.dz - z * s.dx) / det;
    if (t < -epsilon || t > s.length + epsilon || u < -epsilon || u > r.length + epsilon) continue;
    const p = shift(s.a, s, t), at = s.start + t, deck = r.half / Math.abs(det);
    if (!loop && (at < deck + (branch ? 3.5 : 4.5) || length - at < deck + 4.5 ||
        Math.abs(at - fork) < deck + 3.5)) continue;
    if (graph.junctions.some(n => distance(n, p) < 2.3) || all.some(g => distance(g, p) < 4.5)) continue;
    const gate = {
      id: railId + '/' + (branch ? 1 : 0) + '/' + (at / length).toFixed(12),
      railId, branch, distance: at, ...p, dx: r.dx, dz: r.dz, half: r.half, rx: s.dx, rz: s.dz,
    };
    if (!coupled || !trapsPair(gate, length)) all.push(gate);
  }
}

export function railConflict(town) {
  return !validRails(town);
}

export function railCrossings(town) {
  if (!town.rails?.length || !town.edges?.length) return [];
  const all = [], graph = roadMap(town);
  for (const rail of town.rails) {
    const main = path(rail.points);
    const fork = rail.branch ? main.segments[switchIndex(rail)].start : Infinity;
    const loop = roundTrip(rail.points), coupled = !loop && railTrains(rail).length === 2;
    crossings({ ...main, railId: rail.id, branch: false, fork, loop, coupled }, graph, all);
    if (rail.branch) crossings({ ...path(rail.branch), railId: rail.id, branch: true, fork: 0 }, graph, all);
  }
  return all;
}

function switchStart(town, p) {
  const hit = closest(town, p);
  const rail = town.rails?.[hit.index];
  if (!rail || hit.d > 0.94) return 'Beginne die Weiche auf einem Gleis.';
  if (roundTrip(rail.points)) return 'Setze die Weiche an ein offenes Gleis.';
  if (rail.branch) return 'Dieses Gleis hat schon eine Weiche.';
  const points = [...rail.points];
  let i = hit.i;
  if (distance(points[i - 1], hit.at) < 0.05) i--;
  else if (distance(points[i], hit.at) >= 0.05) points.splice(i, 0, hit.at);
  const { segments, length } = path(points);
  const at = segments[i]?.start ?? length;
  if (Math.min(at, length - at) < MIN_BRANCH - epsilon) return 'Beginne die Weiche weiter vom Gleisende entfernt.';
  return { rail, index: hit.index, points, i, start: points[i] };
}

export function switchSnap(town, p) {
  return valid(p) ? switchStart(town, p).start ?? null : null;
}

function planBranch(town, raw) {
  const origin = switchStart(town, raw[0]);
  if (typeof origin === 'string') return origin;
  const { rail, index, points, i, start } = origin;
  const branch = draftTrack({}, pinStroke(raw, start)).line;
  if (!branch || distance(start, branch[1]) <= epsilon) return 'Zeichne einen sanften Abzweig.';
  const out = segment(start, branch[1]);
  // The train approaches the switch from the stem. Let the player choose
  // that side by drawing the spur, regardless of the original stroke order.
  let heading = segment(points[i - 1], start);
  const reverse = dot(heading, out) < 0.3;
  if (reverse) {
    heading = segment(points[i + 1], start);
    if (dot(heading, out) < 0.3) return 'Ziehe die Weiche schräg vom Gleis weg.';
    points.reverse();
  }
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
  if (reverse && rail.start != null) next.start = 1 - rail.start;
  return { index, next };
}

export function addRail(town, variant, raw) {
  if (!Array.isArray(raw) || raw.length < 2 || !raw.every(valid)) return 'Wähle zwei Punkte auf der Spielfläche.';
  if (variant === 3) {
    const plan = planBranch(town, raw);
    if (typeof plan === 'string') return plan;
    if (!validLine(plan.next)) return 'Zeichne einen längeren Abzweig vom Hauptgleis weg.';
    town.rails[plan.index] = plan.next;
    return '';
  }
  if (variant === 4) return drawTrack(town, raw);
  if (variant !== 0 && variant !== 1) return 'Wähle einen Zug aus.';
  if (town.rails?.length >= maxLines) return '32 Züge erreicht. Entferne zuerst ein Gleis.';
  const points = smooth(raw);
  if (!points) return 'Zeichne sanftere Kurven.';
  if (path(points).length < MIN_RAIL) return 'Das Gleis braucht mehr Länge.';
  const rail = { id: town.serial, variant, points };
  if (!validLine(rail)) return lineError;
  (town.rails ??= []).push(rail);
  town.serial++;
  return '';
}

// Freehand geometry is independent of the trains placed on it. Extend from
// either painted buffer, connect two open lines, or return to the start.
export function railPath(town, variant, samples) {
  if (samples.length < 2 || !samples.every(valid)) return samples;
  if (variant === 3) {
    const plan = planBranch(town, samples);
    if (typeof plan !== 'string') return plan.next.branch;
    return [switchSnap(town, samples[0]) ?? samples[0], ...samples.slice(1)];
  }
  const plan = draftTrack(town, samples);
  return typeof plan === 'string' ? samples : plan.preview;
}

function planTrack(town, raw) {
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
  return validLine(next) ? { source, dest, next } : lineError;
}

export function canDrawTrack(town, samples) {
  return samples.length >= 2 && samples.every(valid) && typeof planTrack(town, samples) !== 'string';
}

function drawTrack(town, raw) {
  const plan = planTrack(town, raw);
  if (typeof plan === 'string') return plan;
  const { source, dest, next } = plan;
  const rails = (town.rails ?? []).filter(r => r !== dest || r === source);
  if (source) rails[rails.indexOf(source)] = next;
  else rails.push(next);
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
