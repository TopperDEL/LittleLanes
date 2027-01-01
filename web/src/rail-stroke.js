import { clamp, distance, point, simplify, nearestEnd, pinStroke, SNAP_RADIUS } from './map.js';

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

function* ends(town) {
  for (const rail of town.rails ?? []) {
    if (roundTrip(rail.points)) continue;
    yield { rail, at: rail.points[0], first: true };
    yield { rail, at: rail.points.at(-1) };
    if (rail.branch) yield { rail, at: rail.branch.at(-1), branch: true };
  }
}

export function trackEnds(town) {
  return Array.from(ends(town), end => end.at);
}

export function trackSnap(town, p, start = null) {
  return nearestEnd(ends(town), p, start)?.at ?? p;
}

const bendError = 'Zeichne den Bogen etwas weiter.';

// The preview follows the new stroke, even when extending from the first
// buffer. The committed line keeps its original direction for the switch.
export function draftTrack(town, raw) {
  const n = Math.min(768, raw.length);
  const samples = Array.from({ length: n }, (_, i) => raw[Math.round(i * (raw.length - 1) / (n - 1))]);
  let start = nearestEnd(ends(town), samples[0]);
  let end = nearestEnd(ends(town), samples.at(-1), start?.at);
  if (start && end) {
    if (start.at === end.at) return 'Ziehe vom Gleisende weiter weg.';
    if (start.rail.branch && end.rail.branch)
      return start.rail === end.rail ? 'Ein Gleis mit Weiche braucht offene Enden.' :
        'Verbinde eine Strecke mit Weiche mit einer Strecke ohne Weiche.';
  }
  const picks = pinStroke(samples, start?.at, end?.at).map(copy);
  // If either line has a switch, preserve its orientation and branch.
  const reverse = !!end && (!start || !!end.rail.branch);
  if (reverse) {
    picks.reverse();
    [start, end] = [end, start];
  }
  const closing = !start && picks.length > 2 && distance(picks[0], picks.at(-1)) <= SNAP_RADIUS;
  if (closing) picks[picks.length - 1] = copy(picks[0]);
  const points = simplify(picks, 0.23);
  if (closing && points.length < 4) return bendError;

  // Concatenate in drawing order. The two outside portions already have
  // smooth rail geometry, so preserve all of their interior vertices.
  const source = start?.rail, dest = end?.rail;
  const prefix = start ? [...(start.branch ? source.branch : source.points)] : [];
  if (start?.first) prefix.reverse();
  const loop = closing || (source && source === dest);
  const suffix = dest && !loop ? [...dest.points] : [];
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
  if (start?.first && !loop) line.reverse();
  if (reverse) preview.reverse();
  return { source, dest, line, preview, branch: start?.branch };
}
