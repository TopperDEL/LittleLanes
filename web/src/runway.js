// All dimensions include the end markings and are in model units.
export const MIN_RUNWAY = 5, MAX_RUNWAY = 18, JET_RUNWAY = 10;
export const RUNWAY_WIDTH = 2.4;
const approach = 4;
export const runwayLength = (item) => item.length ?? 8;

export function runwayFrom(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  return {
    type: 'airfield', variant: length >= JET_RUNWAY ? 1 : 0,
    x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, yaw: Math.atan2(dx, dz), length,
  };
}

export function runwayEnds(strip) {
  const half = runwayLength(strip) / 2, yaw = strip.yaw ?? 0;
  return [-half, half].map(d => ({
    x: strip.x + d * Math.sin(yaw), z: strip.z + d * Math.cos(yaw),
  }));
}

// Work in the strip's own coordinates. The eraser targets only the surface,
// while placement also protects the low part of the flight at either end.
const width = RUNWAY_WIDTH / 2;
const reach = strip => runwayLength(strip) / 2 + approach;
function local(strip, p) {
  const yaw = strip.yaw ?? 0, sin = Math.sin(yaw), cos = Math.cos(yaw);
  const dx = p.x - strip.x, dz = p.z - strip.z;
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}
function gap(p, halfLength) {
  return Math.hypot(Math.max(0, Math.abs(p.x) - width), Math.max(0, Math.abs(p.z) - halfLength));
}
export function runwayGap(strip, p, includeApproach = true) {
  return gap(local(strip, p), includeApproach ? reach(strip) : runwayLength(strip) / 2);
}

// Separating axes of two oriented rectangles. A long strip can cross the
// approach to another even if neither centre lies inside the other one.
export function runwaysOverlap(a, b) {
  const angle = (b.yaw ?? 0) - (a.yaw ?? 0);
  const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
  function overlapsAxes(strip, other) {
    const p = local(strip, other);
    return Math.abs(p.x) < width + width * c + reach(other) * s &&
      Math.abs(p.z) < reach(strip) + width * s + reach(other) * c;
  }
  return overlapsAxes(a, b) && overlapsAxes(b, a);
}

// A road segment has round caps. Its closest point to the corridor is
// either an intersection, a segment end, or opposite a rectangle corner.
export function runwayRoadOverlap(strip, start, end, radius) {
  const a = local(strip, start), b = local(strip, end), half = reach(strip);
  if (gap(a, half) < radius || gap(b, half) < radius) return true;
  const dx = b.x - a.x, dz = b.z - a.z;
  // Test the two rectangle axes and the normal to the road centreline.
  if (Math.abs(a.x + b.x) <= 2 * width + Math.abs(dx) &&
      Math.abs(a.z + b.z) <= 2 * half + Math.abs(dz) &&
      Math.abs(a.x * dz - a.z * dx) <= width * Math.abs(dz) + half * Math.abs(dx)) return true;
  for (const x of [-width, width]) for (const z of [-half, half]) {
    const t = ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1);
    if (t > 0 && t < 1 && Math.hypot(a.x + dx * t - x, a.z + dz * t - z) < radius) return true;
  }
  return false;
}
