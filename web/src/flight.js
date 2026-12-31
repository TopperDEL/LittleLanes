import { runwayLength } from './runway.js';

// Plan in room metres so small towns still have full-size flights. Only the
// runway, landing gear and final pose use model units. Aircraft face local +Z.
const surface = 0.06;
const defaultUnit = 0.04375;
const ramp = 1.05;
const radius = 0.68;
const clamp = t => Math.max(0, Math.min(1, t));
const ease = t => t * t * (3 - 2 * t);
const altitude = variant => variant === 1 ? 1.26 : 1.08;

// Integral of a half-cosine acceleration. Keep accelerating after lift-off
// on short strips, and mirror the same speed profile for braking.
function distance(s) {
  if (s >= 2 * ramp) return s - ramp;
  const u = s / (2 * ramp);
  return ramp * (u - Math.sin(Math.PI * u) / Math.PI);
}

function climb(d, half, height, end, unit) {
  const roll = half / 2;
  if (d <= roll) return { y: surface, pitch: 0 };
  // Reach a useful climb rate shortly past the threshold even on a tiny
  // runway. A cubic then continues at that slope and levels off at cruise.
  const rise = 0.76;
  const rotation = roll + 1.8 * unit;
  const u = clamp((d - roll) / rotation);
  const span = end - roll - rotation;
  const t = clamp((d - roll - rotation) / span);
  const initial = rise * rotation / 2;
  const delta = height - initial;
  const h = initial * u * u + delta * ease(t) + span * rise * t * (1 - t) ** 2;
  const slope = rise * u * (1 - t) * (1 - 3 * t) + 6 * t * (1 - t) * delta / span;
  const pitch = -Math.atan(slope);
  // Pivot around the wheels while rotating the nose clear of the strip.
  const y = surface + h / unit - 0.5 * Math.sin(pitch) * (1 - ease(t));
  return { y, pitch };
}

export const flightDuration = variant => variant === 1 ? 18 : 24;

// Leave through one end of the room and re-enter from the opposite side.
// The middle fifth of the timeline is entirely offstage, including the swap.
export function flightPose(seconds, variant, length = 8, metresPerUnit = defaultUnit) {
  const phase = (seconds / flightDuration(variant)) % 1;
  const sign = phase > 0.5 ? -1 : 1;
  const travel = clamp((Math.min(phase, 1 - phase) - 0.06) / 0.34);
  const half = length * metresPerUnit / 2;
  const d = distance((half + 3.6 + ramp) * travel);
  const { y, pitch } = climb(d, half, altitude(variant), half + 2.45, metresPerUnit);
  // Bend gently away from the extended centreline once above the town.
  const bend = clamp((d - half - 1.6) / 2);
  const fade = clamp((d - half - 2.55) / 1.05);
  return {
    x: 0.7 * bend ** 3 / metresPerUnit, y, z: sign * d / metresPerUnit,
    yaw: sign * Math.atan(1.05 * bend ** 2), pitch: sign * pitch,
    roll: bend ? -0.3 * Math.sin(Math.PI * bend) ** 2 : 0,
    scale: travel === 1 ? 0 : 1 - ease(fade),
  };
}

// A transfer joins two straight climbs (the second in reverse) with a
// common tangent between two level turns. Try both turn directions on
// each end so even parallel, crossing or back-to-back strips work.
function leg(strip, sign, unit) {
  const yaw = strip.yaw ?? 0;
  const half = runwayLength(strip) * unit / 2;
  const end = half + 1.8;
  return {
    half, end, yaw,
    x: strip.x * unit + sign * end * Math.sin(yaw),
    z: strip.z * unit + sign * end * Math.cos(yaw),
  };
}

function circle(p, dir) {
  return {
    x: p.x + dir * radius * Math.cos(p.yaw),
    z: p.z - dir * radius * Math.sin(p.yaw),
    dir,
  };
}

function sweep(angle) {
  const full = 2 * Math.PI;
  return ((angle % full) + full) % full;
}

function route(from, to, unit) {
  const a = leg(from, 1, unit), b = leg(to, -1, unit);
  let best;
  for (const i of [-1, 1]) {
    const start = circle(a, i);
    for (const j of [-1, 1]) {
      const finish = circle(b, j);
      const dx = finish.x - start.x, dz = finish.z - start.z;
      const offset = (j - i) * radius;
      const squared = dx * dx + dz * dz - offset * offset;
      if (squared < 0) continue; // Overlapping circles have no inner tangent.
      const line = Math.sqrt(squared);
      const heading = Math.atan2(dx, dz) - Math.atan2(offset, line);
      const first = radius * sweep(i * (heading - a.yaw));
      const last = radius * sweep(j * (b.yaw - heading));
      const total = a.end + first + line + last + b.end;
      if (!best || total < best.total) {
        const yaw = a.yaw + i * first / radius;
        best = { a, b, start, finish, first, line, last, total, yaw };
      }
    }
  }
  return best;
}

export function transferDuration(variant, from, to, metresPerUnit = defaultUnit) {
  const { total } = route(from, to, metresPerUnit);
  return (total + 2 * ramp) / (variant === 1 ? 0.85 : 0.62);
}

function bank(d, length, dir) {
  return -dir * 0.38 * ease(clamp(Math.min(d, length - d) / 0.28));
}

// Normalized time from one parked position to the next. Unlike flightPose,
// the result is in town coordinates, including the airfields' own rotations.
export function transferPose(t, variant, from, to, metresPerUnit = defaultUnit) {
  const { a, b, start, finish, first, line, last, total, yaw } = route(from, to, metresPerUnit);
  const progress = clamp(t);
  const s = distance(Math.min(progress, 1 - progress) * (total + 2 * ramp));
  const d = progress <= 0.5 ? s : total - s;
  const height = altitude(variant);
  if (d <= a.end || d >= total - b.end) {
    const outbound = d <= a.end;
    const strip = outbound ? from : to, path = outbound ? a : b;
    const sign = outbound ? 1 : -1;
    const along = outbound ? d : total - d;
    const { y, pitch } = climb(along, path.half, height, path.end, metresPerUnit);
    return {
      x: strip.x + sign * along * Math.sin(path.yaw) / metresPerUnit, y,
      z: strip.z + sign * along * Math.cos(path.yaw) / metresPerUnit,
      yaw: outbound ? a.yaw : yaw + finish.dir * last / radius,
      pitch: sign * pitch, roll: 0, scale: 1,
    };
  }
  const along = d - a.end;
  const cruise = { y: surface + height / metresPerUnit, pitch: 0, scale: 1 };
  if (along >= first && along <= first + line) {
    return {
      ...cruise, yaw, roll: 0,
      x: (start.x - start.dir * radius * Math.cos(yaw) + (along - first) * Math.sin(yaw)) / metresPerUnit,
      z: (start.z + start.dir * radius * Math.sin(yaw) + (along - first) * Math.cos(yaw)) / metresPerUnit,
    };
  }
  const entering = along < first;
  const center = entering ? start : finish;
  const offset = entering ? along : along - first - line;
  const angle = (entering ? a.yaw : yaw) + center.dir * offset / radius;
  return {
    ...cruise, yaw: angle, roll: bank(offset, entering ? first : last, center.dir),
    x: (center.x - center.dir * radius * Math.cos(angle)) / metresPerUnit,
    z: (center.z + center.dir * radius * Math.sin(angle)) / metresPerUnit,
  };
}
