import { clamp, distance, point, simplify } from './map.js';

const snap = 0.96, epsilon = 1e-6;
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

function endAt(town, p) {
  let nearest, best = snap;
  for (const rail of town.rails ?? []) {
    if (roundTrip(rail.points)) continue;
    for (const [at, first, branch] of [[rail.points[0], true], [rail.points.at(-1), false],
      [rail.branch?.at(-1), false, true]]) {
      if (!at) continue;
      const d = distance(p, at);
      if (d < best) {
        best = d;
        nearest = { rail, at, first, branch };
      }
    }
  }
  return nearest;
}

const bendError = 'Zeichne den Bogen etwas weiter.';
const joinError = 'Verbinde zwei freie Gleisenden ohne Weiche.';

// The preview follows the new stroke, even when extending from the first
// buffer. The committed line keeps its original direction for the switch.
export function draftTrack(town, raw) {
  const n = Math.min(768, raw.length);
  const picks = Array.from({ length: n }, (_, i) => copy(raw[Math.round(i * (raw.length - 1) / (n - 1))]));
  let start = endAt(town, picks[0]), end = endAt(town, picks.at(-1));
  if (start) picks[0] = copy(start.at);
  if (end) picks[n - 1] = copy(end.at);
  const reverse = !start && !!end;
  if (reverse) {
    picks.reverse();
    start = end;
    end = undefined;
  }
  const closing = !start && n > 2 && distance(picks[0], picks.at(-1)) < snap;
  if (closing) picks[n - 1] = copy(picks[0]);
  const points = simplify(picks, 0.23);
  if (closing && points.length < 4) return bendError;
  if (start && end && (start.rail.branch || end.rail.branch || start.at === end.at)) return joinError;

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
