import { network } from './rail-network.js';
import { project, clamp, distance, point, simplify, nearestEnd, pinStroke, SNAP_RADIUS } from './map.js';

const epsilon = 1e-6;
const copy = p => point(p.x, p.z);
const mix = (a, b, t) => point(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);

export const roundTrip = points => points.length > 2 && distance(points[0], points.at(-1)) < epsilon;

// Ease corners on a fresh stroke and only at the actual joins on extensions.
// Repeatedly simplifying the whole line drifts previous bends and switches.
function corner(a, b, c) {
  const x = distance(a, b), y = distance(b, c);
  if (Math.min(x, y) < epsilon) return null;
  const dot = clamp(((b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z)) / (x * y), -1, 1);
  if (dot < -0.5) return null;
  if (dot > 0.9999) return [b];
  const trim = Math.min(4.5, 0.45 * Math.min(x, y));
  const start = mix(b, a, trim / x), end = mix(b, c, trim / y);
  const count = Math.max(3, Math.ceil(Math.acos(dot) / 0.16));
  const curve = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    curve.push(mix(mix(start, b, t), mix(b, end, t), t));
  }
  return curve;
}

export function closest(town, p) {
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

function* ends(town) {
  const graph = network(town);
  const free = p => graph.at(p)?.links.size === 1;
  for (const rail of town.rails ?? []) {
    if (roundTrip(rail.points)) continue;
    if (free(rail.points[0])) yield { rail, at: rail.points[0], first: true };
    if (free(rail.points.at(-1))) yield { rail, at: rail.points.at(-1) };
    if (rail.branch && free(rail.branch.at(-1))) yield { rail, at: rail.branch.at(-1), branch: true };
  }
}

export function trackEnds(town) {
  return Array.from(ends(town), end => end.at);
}

// Prefer a free buffer, otherwise snap anywhere on the centreline.
// Don't recapture the starting end when drawing a short extension.
function magnet(town, p, start) {
  const cap = nearestEnd(ends(town), p, start);
  if (cap) return { cap, at: cap.at };
  const hit = closest(town, p);
  if (hit.d > 0.94 || (start && distance(hit.at, start) < epsilon)) return {};
  return { joint: hit, at: hit.at };
}

export function trackSnap(town, p, start = null) {
  return magnet(town, p, start).at ?? p;
}

// A cubic lead-in follows the main rail, then eases into the direction
// of the new stroke. Leave the far end of each segment for a second join.
function lead(points, hit) {
  if (!hit || points.length < 2) return;
  const [a, b] = points, x = hit.points[hit.i - 1], y = hit.points[hit.i];
  const span = distance(a, b), extent = Math.min(5, span * 0.48);
  if (extent < epsilon) return;
  const dot = (y.x - x.x) * (b.x - a.x) + (y.z - x.z) * (b.z - a.z);
  const amount = (dot < 0 ? -1 : 1) * extent * 0.34 / distance(x, y);
  const first = point(a.x + (y.x - x.x) * amount, a.z + (y.z - x.z) * amount);
  const end = mix(a, b, extent / span), last = mix(a, end, 0.62);
  const curve = [];
  for (let k = 1; k <= 16; k++) {
    const t = k / 16, m = mix(first, last, t);
    curve.push(mix(mix(mix(a, first, t), m, t), mix(m, mix(last, end, t), t), t));
  }
  points.splice(1, 0, ...curve);
}

const bendError = 'Zeichne den Bogen etwas weiter.';

// The preview follows the new stroke, even when extending from the first
// buffer. The committed line keeps its original direction for the switch.
export function draftTrack(town, raw) {
  const n = Math.min(768, raw.length);
  const samples = Array.from({ length: n }, (_, i) => raw[Math.round(i * (raw.length - 1) / (n - 1))]);
  let from = magnet(town, samples[0]);
  let to = magnet(town, samples.at(-1), from.at);
  let start = from.cap, end = to.cap;
  if (start && end && start.at === end.at) return 'Ziehe vom Gleisende weiter weg.';
  // A connector can join two older spurs or two sets of the same kind
  // without moving, deleting or merging their source trains.
  if (start && end && start.rail !== end.rail) {
    const types = r => r.trains ?? [r.variant];
    if (start.rail.branch && end.rail.branch ||
        types(start.rail).some(v => types(end.rail).includes(v))) start = end = null;
  }
  if (start && end && start.rail === end.rail && start.rail.branch) start = end = null;
  if (start && to.joint && start.rail === town.rails[to.joint.index]) start = null;
  if (end && from.joint && end.rail === town.rails[from.joint.index]) end = null;
  const picks = pinStroke(samples, from.at, to.at).map(copy);
  // If either line has a switch, preserve its orientation and branch.
  const reverse = !!end && (!start || !!end.rail.branch);
  if (reverse) {
    picks.reverse();
    [from, to] = [to, from];
    [start, end] = [end, start];
  }
  const closing = !start && picks.length > 2 && distance(picks[0], picks.at(-1)) <= SNAP_RADIUS;
  if (closing) picks[picks.length - 1] = copy(picks[0]);
  const points = simplify(picks, 0.23);
  if (closing && points.length < 4) return bendError;
  if (points.length === 2 && from.joint && to.joint && from.joint.points === to.joint.points &&
      from.joint.i === to.joint.i) return 'Hier liegt bereits ein Gleis.';

  // Concatenate in drawing order. The two outside portions already have
  // smooth rail geometry, so preserve all of their interior vertices.
  const source = start?.rail, dest = end?.rail;
  // Keep the new corner clear of existing junctions near the buffer.
  const expanded = network(town).expanded;
  const prefix = start ? [...expanded.get(start.branch ? source.branch : source.points)] : [];
  if (start?.first) prefix.reverse();
  const loop = closing || (source && source === dest);
  const suffix = dest && !loop ? [...expanded.get(dest.points)] : [];
  if (suffix.length && !end.first) suffix.reverse();
  const combined = [...prefix.slice(0, -1), ...points, ...suffix.slice(1)];
  const line = [], preview = [];
  const first = Math.max(0, prefix.length - 1), last = first + points.length - 1;
  const count = combined.length - (loop ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const b = combined[i];
    const join = i >= first && i <= last || (loop && i === 0);
    const bend = join && (loop || i > 0 && i < count - 1)
      ? corner(combined[(i + count - 1) % count], b, combined[(i + 1) % count]) : [b];
    if (!bend) return bendError;
    line.push(...bend);
    if (i >= first && i <= last) preview.push(...bend);
  }
  if (loop) {
    line.push(copy(line[0]));
    preview.push(copy(line[0]));
  }
  if (!loop) for (const path of [line, preview]) {
    lead(path, from.joint);
    if (to.joint) {
      lead(path.reverse(), to.joint);
      path.reverse();
    }
  }
  if (start?.first && !loop) line.reverse();
  if (reverse) preview.reverse();
  return { source, dest, line, preview, branch: start?.branch };
}
