import { across, along, changeLane, crossesTracks, passingOffsets, straightRoom } from './lane-change.js';

// Runtime-only vehicle. Slots 26–29 belong to the music cars.
export const GETAWAY = 30;

// Prefer sharp turns, but leave a way back to the hideout.
export function escapeTurn(road, draw, reachable) {
  const options = reachable ? road.next.filter(r => reachable.has(r)) : road.next;
  const through = options.filter(r => r.next.length);
  const exits = through.length ? through : options.length ? options : road.next;
  const bends = exits.filter(r => road.dx * r.dx + road.dz * r.dz < 0.75);
  if (bends.length && draw < 0.8) return bends[Math.floor(draw * bends.length / 0.8)];
  const choice = bends.length ? (draw - 0.8) / 0.2 : draw;
  return exits[Math.floor(choice * exits.length)];
}

// Both a getaway and a responding patrol may pull out. Check the entire
// pass including the return gap and the distance oncoming traffic can
// cover. Single-lane two-way streets can briefly lend the opposing lane.
export function manoeuvre(driver, traffic) {
  const { path } = driver, p = driver.occupied[1], r = p.road;
  if ((path.getaway && path.route?.edge === p.edge) || r.port != null || r.departure != null) return;
  const room = straightRoom(driver);
  if (room < 3 || (driver.checkAt ?? 0) > traffic.ticks) return;
  driver.checkAt = traffic.ticks + 5;
  const nearby = [];
  let ahead = Infinity;
  for (const other of traffic.drivers) {
    if (other === driver || other.pose.ferry != null || other.pose.parking != null) continue;
    const q = other.occupied[1], x = along(p, q, r), y = across(p, q, r);
    if (x < -6 || x > 32 || Math.abs(y) > 2 || Math.abs(q.grade?.height ?? 0) >= 1) continue;
    // Use the ordinary gap checks around a roadside incident, even in a chase.
    if ((other.pose.breakdown || other.pass?.bypass) && x > -2 && x < 12) return;
    nearby.push({ other, x, y });
    if (x > 0 && Math.abs(y) < 0.5) ahead = Math.min(x, ahead);
  }
  const passing = ahead <= 4.2;
  if (passing && (ahead < 2.3 || room < ahead + 3.65)) return;
  if (!passing && (!path.getaway || path.route)) return;
  // Break up consecutive feints with unequal stretches of straight driving.
  const length = passing ? Math.min(room, ahead + 4.65) : Math.min(room, 4.2 + 0.75 * Math.sin(path.at));
  if (crossesTracks(traffic, p, r, length)) return;
  const choices = passingOffsets(r);
  if (choices.length === 2 && Math.sin(path.at) > 0) choices.reverse();
  for (const offset of choices) {
    const leaders = [];
    const conflict = nearby.some(({ other, x, y }) => {
      if (Math.abs(y) >= 0.65 && Math.abs(y - offset) >= 0.72 && !other.pass) return false;
      const q = other.occupied[1], alignment = q.dx * r.dx + q.dz * r.dz;
      if (alignment < 0.9 || other.pass) {
        const approach = Math.max(0, -alignment) * other.cruise * (0.6 + length / 3.8);
        return x > -1.65 && x < length + 3.2 + approach;
      }
      // A faster suspect pulling away past the same obstacle leaves
      // room for the patrol to follow as soon as the first pass ends.
      if (passing && driver.pose.chasing && other.path.getaway && other.speed > 3 &&
          x > ahead + 1.6 && Math.abs(y) < 0.1) return false;
      if (x < -2.1 || x > length + 1.8 || (x < -1.35 && Math.abs(y) < 0.1)) return false;
      if (passing && x >= 2.3 && x < length - 3.35 && Math.abs(y) < 0.1 &&
          !other.pose.chasing && !other.path.getaway && !other.yieldTo) {
        leaders.push(other);
        return false;
      }
      return true;
    });
    if (!conflict && (!passing || leaders.length)) {
      changeLane(driver, offset, length, leaders);
      return;
    }
  }
  // Even with no space for a lane change, dart around within the lane.
  if (!passing && ahead > length + 2 && !nearby.some(({ x }) => x > -2 && x < length + 6)) {
    driver.swing = -(driver.swing || 1);
    changeLane(driver, 0.24 * driver.swing, length, []);
  }
}
