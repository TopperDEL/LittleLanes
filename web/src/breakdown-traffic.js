import { across, along, changeLane, crossesTracks, passingOffsets, straightRoom } from './lane-change.js';

// Centre-to-centre distance. Leave room for both the triangle behind the
// rear bumper and the first part of the lane change in front of it.
export const queueGap = 2.65;
const mergeGap = 2.7;

export function canBreakDown(driver, traffic) {
  const { pose, speed, pass, holdTicks, yieldTo } = driver;
  if (pose.variant === 19 || driver.accident || speed < 0.4 || pass || holdTicks || yieldTo?.pass || pose.hidden || pose.ferry != null ||
      pose.parking != null || pose.atExit || pose.scale < 1) return false;
  const p = driver.occupied[1], r = p.road;
  if (p.uTurn || p.edge.structure || p.dx * r.dx + p.dz * r.dz < 0.999 ||
      Math.abs(across(r.start, p, r)) > 0.02) return false;
  const at = along(r.start, p, r);
  // Keep the triangle and the queue out of junctions. Leave room to
  // rejoin on longer stretches, even when the bend itself is clear.
  const behind = r.from.degree >= 3 ? r.from.clearance + 1.4 : 2.1;
  const front = r.to.degree >= 3 ? r.to.clearance : 1.1;
  const margin = 0.4 * r.length;
  if (at < Math.max(behind, Math.min(margin, 1.25 + queueGap)) ||
      r.length - at < Math.max(front, Math.min(margin, r.to.clearance + mergeGap)) ||
      crossesTracks(traffic, p, r, 0)) return false;
  return !traffic.drivers.some(other => {
    if (other === driver || other.pose.ferry != null || other.pose.parking != null) return false;
    const q = other.occupied[1], x = along(p, q, r);
    if (Math.abs(q.grade?.height ?? 0) >= 1) return false;
    if (other.pass && Math.abs(x) < 9 && Math.abs(across(p, q, r)) < 1.6) return true;
    return x < 0 && x > -queueGap && Math.abs(across(p, q, r)) < 0.65;
  });
}

// Estimate time to clear the whole manoeuvre, including acceleration from
// rest. Check both the borrowed lane and the gap to come back into.
function clear(driver, stopped, traffic, length, offset) {
  const p = driver.occupied[1], r = p.road;
  const seconds = 0.6 + (length + 0.6) / driver.cruise;
  for (const other of traffic.drivers) {
    if (other === driver || other === stopped || other.pose.ferry != null || other.pose.parking != null) continue;
    const q = other.occupied[1], x = along(p, q, r), y = across(p, q, r);
    if (Math.abs(q.grade?.height ?? 0) >= 1) continue;
    if (Math.abs(y) > 0.65 && Math.abs(y - offset) > 0.7 &&
        (!other.pass || Math.abs(y) > 2.4)) continue;
    const heading = q.dx * r.dx + q.dz * r.dz;
    const travel = Math.max(other.speed, other.cruise * 1.05) * seconds;
    if (heading < 0.9 || other.pass) {
      if (x > -1.6 && x < length + 2.4 + travel) return false;
    } else if (Math.abs(y) < 0.5) {
      // The queue behind us waits in its own lane.
      if (x > 0 && x < length + 1.5) return false;
    } else if (x > -1.6 - travel && x < length + 1.5) return false;
  }
  return true;
}

// One car at a time. Re-evaluate from a standstill as soon as the last
// oncoming car clears, without altering the queued driver's destination.
export function passBreakdown(driver, stopped, traffic) {
  const p = driver.occupied[1], q = stopped.occupied[1], r = p.road;
  if (r !== q.road || stopped.yieldTo?.pass || driver.yieldTo?.pass) return;
  const ahead = along(p, q, r);
  if (ahead < 2.5 || ahead > queueGap + 0.2 || (driver.checkAt ?? 0) > traffic.ticks) return;
  driver.checkAt = traffic.ticks + 5;
  const length = ahead + mergeGap;
  if (straightRoom(driver) < length || crossesTracks(traffic, p, r, length)) return;
  for (const offset of passingOffsets(r)) {
    if (!clear(driver, stopped, traffic, length, offset)) continue;
    changeLane(driver, offset, length, [stopped]);
    driver.pass.bypass = offset;
    return;
  }
}

// Keep late arrivals (e.g. a car newly placed on the road) from closing
// the escape route after the overtaker has committed to the borrowed lane.
export function reservedByPass(pass, p) {
  const { lane, merge, bypass } = pass;
  const x = along(p, merge, lane), y = across(merge, p, lane);
  return x > -1.45 && x < queueGap + mergeGap + 1.3 && Math.abs(p.grade?.height ?? 0) < 1 &&
    (Math.abs(y - bypass) < 0.68 || (x < 2.1 && Math.abs(y) < 0.68));
}
