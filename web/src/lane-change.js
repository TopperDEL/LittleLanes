import { LANE_WIDTH, profile } from './map.js';

export const along = (p, q, road) => (q.x - p.x) * road.dx + (q.z - p.z) * road.dz;
export const across = (p, q, road) => (q.z - p.z) * road.dx - (q.x - p.x) * road.dz;

// Splice a real, arc-length sampled lane change into the uncommitted
// straight. Keep all junction decisions, stop lines and grades downstream.
export function changeLane(driver, offset, length, leaders) {
  const { path } = driver, p = driver.occupied[1], r = p.road;
  const tail = path.samples.slice(1);
  path.samples = [{ x: p.x, z: p.z, dx: r.dx, dz: r.dz, road: r, s: path.at }];
  const ramp = Math.min(length / 2, 1.7);
  const count = Math.ceil(length * 6);
  for (let i = 1; i <= count; i++) {
    const x = length * i / count;
    const t = Math.min(1, x / ramp, (length - x) / ramp);
    const y = offset * t * t * (3 - 2 * t);
    const slope = offset * 6 * t * (1 - t) / ramp * (x > length / 2 ? -1 : 1);
    const k = Math.hypot(1, slope);
    path.append({
      x: p.x + x * r.dx - y * r.dz,
      z: p.z + x * r.dz + y * r.dx,
    }, (r.dx - slope * r.dz) / k, (r.dz + slope * r.dx) / k, r);
  }
  const merge = path.samples.at(-1), end = merge.s, extra = end - path.at - length;
  path.limit += extra;
  for (const sample of tail) {
    sample.s += extra;
    path.samples.push(sample);
  }
  for (const signal of path.signals) {
    signal.s += extra;
    signal.mark += extra;
  }
  driver.pass = { end, leaders, lane: r, merge };
  for (const car of leaders) car.yieldTo = driver;
}

// Leave a gap for the returning vehicle, even if a slow truck accelerates
// during the pass. A deleted or relocated overtaker immediately frees it.
export function yieldSpeed(driver) {
  const pass = driver.yieldTo.pass;
  if (!pass?.leaders.includes(driver)) {
    driver.yieldTo = null;
    return Infinity;
  }
  const left = along(driver.pose, pass.merge, pass.lane) - 3.3;
  return Math.min(1.05, Math.max(0, 3 * left));
}

// Only borrow an opposing lane on a two-way road with one lane per direction.
export function passingOffsets(road) {
  const choices = [];
  if (road.lane > 0) choices.push(-LANE_WIDTH);
  if (road.lane + 1 < road.count) choices.push(LANE_WIDTH);
  if (!choices.length && profile(road.edge).direction === 'both') choices.push(-LANE_WIDTH);
  return choices;
}

export function crossesTracks(traffic, p, road, length) {
  return traffic.rail.crossings.some(c => Math.abs(across(p, c, road)) < c.half + 1 &&
    along(p, c, road) > -2.5 && along(p, c, road) < length + 2.5);
}

export function straightRoom(driver) {
  const { path } = driver, p = driver.occupied[1], r = p.road;
  if (p.uTurn || r.edge.structure ||
      !path.samples[1] || path.samples[1].road !== r ||
      Math.abs(across(r.start, p, r)) > 1e-5 || p.dx * r.dx + p.dz * r.dz < 0.99999) return 0;
  return Math.min(path.samples[1].s - path.at - 0.2, r.length - along(r.start, p, r) - r.to.clearance);
}
