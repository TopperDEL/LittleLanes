// Fixed-step traffic simulation on a directed lane graph.
// Distances here are in tabletop units. A car facing +Z has its right side at -X.
import { distance as dist, LANE_WIDTH, profile, roadWidth } from './map.js';
import { GETAWAY, escapeTurn, manoeuvre } from './getaway.js';
import { workZoneStop } from './work-zone.js';
import { yieldSpeed } from './lane-change.js';
import { canBreakDown, passBreakdown, queueGap, reservedByPass } from './breakdown-traffic.js';
import { structureJoins } from './road-joins.js';
import { structureGrade } from './structures.js';
import { RailTraffic } from './rail-traffic.js';
import { FerryTraffic } from './ferry-traffic.js';
import { ParkingTraffic } from './parking.js';
import { Dispatch, travelDistance } from './dispatch.js';

const TICK = 1 / 60;
const EPS = 1e-8;
export const HALF_WIDTH = 0.3005;
const BRAKE = 2.6;
const STOP_GAP = 0.2;

// Local -Z/+Z extents measured from makeModel('car', variant). Keep the
// asymmetric overhangs of utility vehicles without creating meshes at runtime.
function bumpers(variant) {
  if (variant === 5) return [0.5075, 0.5075];
  if (variant >= 11 && variant <= 16) return [0.5675, 0.5675];
  if (variant === 17) return [0.5625, 0.566];
  if (variant === 18) return [0.567, 0.567581152];
  if (variant >= 19 && variant <= 22) return [0.5625, 0.563];
  if (variant === 23) return [0.549459284, 0.553];
  if (variant === 24) return [0.564788591, 0.553];
  if (variant === 25) return [0.544135793, 0.566];
  return [0.5695, 0.5695];
}

// Opposite directions share a phase. A short all-red interval lets the
// last vehicle clear the junction before cross traffic starts.
export function signalState(node, dx, dz, seconds) {
  if (!node.signal) return 'green';
  const across = Math.abs(dx) === Math.abs(dz) ? dx * dz >= 0 : Math.abs(dx) > Math.abs(dz);
  const phase = (seconds + (across ? 0 : 6)) % 12;
  return phase < 4.5 ? 'green' : phase < 5.5 ? 'yellow' : 'red';
}

function cruiseSpeed(variant) {
  if (variant === GETAWAY) return 5.25;
  if (variant === 1) return 2.65; // sports car
  if (variant === 2 || variant === 9) return 1.34; // bus, delivery van
  if ([14, 16, 17, 18, 19, 23, 24, 25].includes(variant)) return 1.69; // heavy service vehicles
  if (variant === 6 || (variant >= 11 && variant <= 13)) return 1.9;
  return 1.8;
}

const along = (p, edge, t) => ({ x: p.x + edge.dx * t, z: p.z + edge.dz * t });
// Trim outer lanes earlier so a right turn clears the inside of a wide junction.
const bend = (side) => 1.25 + Math.max(0, Math.abs(side) - LANE_WIDTH / 2);

function lanes({ nodes, edges }) {
  const joins = structureJoins({ nodes, edges });
  const points = new Map(nodes.map((n) => [n.id, { ...n, exits: [], arrivals: [], degree: 0 }]));
  const roads = [];
  for (const edge of edges) {
    const { a, b } = edge;
    const { lanes: count, direction } = profile(edge);
    const start = points.get(a),
      end = points.get(b);
    if (!start || !end || !(dist(start, end) > 0.001)) continue;
    start.degree++;
    end.degree++;
    for (const p of [start, end]) p.clearance = Math.max(p.clearance ?? 0, roadWidth(edge) / 2 + 0.73);
    const oneWay = direction !== 'both';
    const addDirection = (from, to) => {
      const length = dist(from, to);
      const join = joins.get(edge);
      const approach = join && from === end ? { start: join.end, end: join.start } : join;
      const dx = (to.x - from.x) / length,
        dz = (to.z - from.z) / length;
      for (let lane = 0; lane < count; lane++) {
        const side = LANE_WIDTH * (oneWay ? lane - (count - 1) / 2 : lane + 0.5);
        const offset = (p) => ({ x: p.x - dz * side, z: p.z + dx * side });
        const road = { edge, from, to, length, dx, dz, side, lane, count, approach, start: offset(from), end: offset(to) };
        from.exits.push(road);
        to.arrivals.push(road);
        roads.push(road);
      }
    };
    if (direction !== 'reverse') addDirection(start, end);
    if (direction !== 'forward') addDirection(end, start);
  }
  for (const r of roads) {
    // Choose a street first, preserving the relative lane across width changes.
    // A U-turn is legal only when a return lane actually exists.
    const rank = (r.lane + 0.5) / r.count;
    const exits = r.to.exits.filter((next) => next.lane === Math.floor(rank * next.count));
    r.next = exits.filter((next) => next.to !== r.from);
    if (!r.next.length) r.next = exits;
    if (r.next.length > 1) r.fork = Math.max(bend(r.side), ...r.next.map(n => bend(n.side)));
  }
  return roads;
}

// Walk upstream from the initial drop to find a source on the same network.
// A loop with an outbound spur has no source, so reuse the original lane.
function sourceFor(road) {
  const queue = [road],
    visited = new Set([road.from]);
  const rank = (road.lane + 0.5) / road.count;
  for (const lane of queue) {
    if (!lane.from.arrivals.length) return lane;
    for (const prev of lane.from.arrivals) {
      if (visited.has(prev.from) || prev.lane !== Math.floor(rank * prev.count)) continue;
      visited.add(prev.from);
      queue.push(prev);
    }
  }
  return road;
}

// Keep a short, arc-length parameterized path ahead of each car. Unlike a
// pre-planned trip, the route continues indefinitely on loops and tiny islands.
class Path {
  constructor(road, t, seed, route = null, getaway = null) {
    this.getaway = getaway;
    this.road = road;
    this.seed = seed;
    this.route = route;
    this.samples = [{ ...along(road.start, road, t), s: 0, dx: road.dx, dz: road.dz }];
    this.at = 0;
    this.signals = [];
    this.limit = Infinity;
    this.extend();
  }

  append(p, dx, dz, road = this.road, uTurn = false, turn = 0) {
    const last = this.samples.at(-1);
    const length = dist(p, last);
    if (length > 1e-6) this.samples.push({ ...p, dx, dz, road, uTurn, turn, s: last.s + length });
  }

  straight(end, road) {
    this.append(end, road.dx, road.dz, road);
  }

  setRoute(route) {
    if (this.route === route) return;
    this.route = route;
    // Keep the entire driven path and any curve we've already entered.
    // Restore the random state so clearing a request resumes the usual trip.
    const index = this.samples.findIndex(p => p.choice && p.s >= this.at);
    if (index < 0) return;
    const point = this.samples[index];
    this.samples.length = index + 1;
    this.road = point.choice.road;
    this.seed = point.choice.seed;
    this.limit = Infinity;
    this.signals = this.signals.filter(t => t.mark <= point.s);
    this.extend();
  }

  extend() {
    while (this.limit === Infinity && this.samples.at(-1).s < this.at + 2.5) {
      const r = this.road;
      // The sampled preview may already contain the next junction even
      // when the car is far away. Keep the point shared by all legal turns.
      if (r.fork && dist(this.samples.at(-1), r.end) > r.fork)
        this.straight(along(r.end, r, -r.fork), r);
      const last = this.samples.at(-1);
      // Keep approach positions even before a light is installed. A live
      // toggle can then use the existing route without resetting the town.
      if (!last.choice && (r.to.signal || r.to.degree >= 3)) {
        const stop = last.s + dist(last, r.end) - r.to.clearance;
        this.signals.push({ s: Math.max(this.at, stop), road: r, mark: last.s });
      }
      if (r.fork) last.choice ??= { road: r, seed: this.seed };
      // A local PRNG keeps the same scene reproducible across refresh rates.
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
      if (!r.next.length) {
        this.straight(r.end, r);
        this.limit = this.samples.at(-1).s;
        return;
      }
      const draw = this.seed / 2 ** 32;
      const next = this.route?.steps.get(r)?.next ??
        (this.getaway ? escapeTurn(r, draw, this.getaway.exits) : r.next[Math.floor(draw * r.next.length)]);
      const reverse = next.to === r.from;
      const radius = Math.max(bend(r.side), bend(next.side));
      const trim = reverse ? 0 : Math.min(radius, dist(this.samples.at(-1), r.end));
      const a = along(r.end, r, -trim);
      const d = along(next.start, next, reverse ? 0 : Math.min(radius, next.length * 0.48));
      this.straight(a, r);
      this.connect(a, d, r, next, reverse);
      this.road = next;
    }
  }

  connect(a, d, r, next, reverse) {
    // Cubic fillets meet both lanes tangentially. U-turns stay on the
    // rounded asphalt cap, even when the whole street is one short edge.
    // A +Z-facing car has its right lamps at local -X. Ignore gentle
    // bends in freehand streets, but signal smaller turns at a junction.
    const angle = Math.atan2(r.dx * next.dz - r.dz * next.dx, r.dx * next.dx + r.dz * next.dz);
    const turn = reverse ? 1 : Math.abs(angle) >= Math.PI / (r.to.degree >= 3 ? 12 : 4) ? -Math.sign(angle) : 0;
    const k = dist(a, d) * (reverse ? 2 / 3 : 0.39);
    const b = along(a, r, k),
      c = along(d, next, -k);
    for (let i = 1; i <= 12; i++) {
      const t = i / 12,
        u = 1 - t;
      const axis = (key) =>
        u ** 3 * a[key] + 3 * u * u * t * b[key] + 3 * u * t * t * c[key] + t ** 3 * d[key];
      const tangent = (key) =>
        u * u * (b[key] - a[key]) + 2 * u * t * (c[key] - b[key]) + t * t * (d[key] - c[key]);
      const dx = tangent('x'),
        dz = tangent('z'),
        length = Math.hypot(dx, dz);
      this.append(
        { x: axis('x'), z: axis('z') },
        length ? dx / length : next.dx,
        length ? dz / length : next.dz,
        i <= 6 ? r : next, reverse && r.to, turn,
      );
    }
  }

  reverseAt(p, road, next, route) {
    // Replace only the future path, starting exactly at the patrol's nose
    // direction. The real lane and the usual reservation checks still apply.
    const d = along(next.start, next, (p.x - next.start.x) * next.dx + (p.z - next.start.z) * next.dz);
    this.samples = [{ x: p.x, z: p.z, dx: p.dx, dz: p.dz, road, s: this.at }];
    this.signals = [];
    this.limit = Infinity;
    this.route = route;
    this.connect(p, d, road, next, true);
    this.road = next;
    this.extend();
  }

  sample(offset, out) {
    const s = this.at + offset,
      points = this.samples;
    out.grade = null;
    if (s >= this.limit) {
      const last = points.at(-1);
      out.road = this.road;
      out.edge = this.road.edge;
      out.uTurn = false;
      out.x = last.x;
      out.z = last.z;
      out.dx = last.dx;
      out.dz = last.dz;
      return;
    }
    let i = 1;
    while (points[i].s < s) i++;
    const a = points[i - 1],
      b = points[i],
      t = (s - a.s) / (b.s - a.s);
    out.x = a.x + t * (b.x - a.x);
    out.z = a.z + t * (b.z - a.z);
    const dx = a.dx + t * (b.dx - a.dx),
      dz = a.dz + t * (b.dz - a.dz);
    const length = Math.hypot(dx, dz);
    out.dx = length ? dx / length : b.dx;
    out.dz = length ? dz / length : b.dz;
    const r = b.road;
    out.road = r;
    out.edge = r.edge;
    out.uTurn = (a.uTurn || t > 0) && b.uTurn;
    if (r.edge.structure) {
      const progress = (out.x - r.start.x) * r.dx + (out.z - r.start.z) * r.dz;
      out.grade = structureGrade(r.edge, r.length, progress / r.length, r.approach);
    }
  }

  stopDistance(time, ignoreNode) {
    for (const { s, road } of this.signals) {
      if (road.to === ignoreNode) continue;
      if (signalState(road.to, road.dx, road.dz, time) !== 'green') return Math.max(0, s - this.at);
    }
    return Infinity;
  }

  advance(distance) {
    this.at = Math.min(this.limit, this.at + distance);
    while (this.signals.length && this.signals[0].s < this.at - 1e-8) this.signals.shift();
    while (this.samples.length > 1 && this.samples[1].s <= this.at) this.samples.shift();
    this.extend();
  }
}

// Three discs cover the toy body. Four more reserve its upcoming path,
// allowing a car to yield before it blocks another car's exit.
function preview(driver, distance) {
  const { path, proposed: points } = driver;
  const center = points[1];
  path.sample(distance, center);
  for (let i = 0; i < points.length; i++) {
    if (i === 1) continue;
    const p = points[i];
    if (i <= 2) {
      p.x = center.x + (i - 1) * 0.36 * center.dx;
      p.z = center.z + (i - 1) * 0.36 * center.dz;
      p.grade = center.grade;
    } else {
      path.sample(distance + (i - 2) * 0.36, p);
      p.x += 0.36 * p.dx;
      p.z += 0.36 * p.dz;
    }
  }
}

// Test the four axes of the two oriented body rectangles. This allows
// bumper contact on straights and accounts for swinging corners in bends.
function bodiesOverlap(a, p, b, q, alignment, margin = -EPS) {
  const dx = q.x - p.x + b.offset * q.dx - a.offset * p.dx;
  const dz = q.z - p.z + b.offset * q.dz - a.offset * p.dz;
  const cross = Math.abs(p.dx * q.dz - p.dz * q.dx);
  const width = HALF_WIDTH * (1 + alignment);
  return Math.abs(dx * p.dx + dz * p.dz) < a.half + b.half * alignment + HALF_WIDTH * cross + margin &&
    Math.abs(dx * q.dx + dz * q.dz) < b.half + a.half * alignment + HALF_WIDTH * cross + margin &&
    Math.abs(dx * p.dz - dz * p.dx) < width + b.half * cross + margin &&
    Math.abs(dx * q.dz - dz * q.dx) < width + a.half * cross + margin;
}

export function touching(a, b) {
  const p = a.occupied[1], q = b.occupied[1];
  return bodiesOverlap(a, p, b, q, Math.abs(p.dx * q.dx + p.dz * q.dz), 0.008);
}

const onLane = driver => driver.pose.ferry == null && driver.pose.parking == null;

function blocker(driver, traffic) {
  const candidate = driver.proposed;
  for (const other of traffic) {
    if (other === driver || (!onLane(other) && !other.ramp)) continue;
    if (other.pass?.bypass && reservedByPass(other.pass, candidate[1])) return other;
    const dx = other.occupied[1].x - candidate[1].x,
      dz = other.occupied[1].z - candidate[1].z;
    if (dx * dx + dz * dz > 20) continue;
    // Reserve a crossing path only for conflicting directions. Manual
    // placement can still bring two bumpers into exact contact.
    const p0 = candidate[1], q0 = other.occupied[1];
    // The turn from an outer lane crosses the entrance at this dead end.
    if (other.ramp && p0.uTurn === other.ramp) return other;
    const alignment = p0.dx * q0.dx + p0.dz * q0.dz;
    // At a U-turn the leading vehicle can face sideways while still
    // sharing its approach lane. Give it space to complete its turn.
    const turning = p0.edge === q0.edge && (p0.uTurn || q0.uTurn);
    // A selected pair can use the space normally reserved ahead of a
    // junction. The actual body rectangles remain solid at all times.
    if (alignment > 0.6 || turning || driver.clearPast === other || (driver.accident && driver.accident === other.accident)) {
      if (Math.abs((p0.grade?.height ?? 0) - (q0.grade?.height ?? 0)) < 1 &&
          bodiesOverlap(driver, p0, other, q0, Math.abs(alignment))) return other;
      continue;
    }
    for (let i = 0; i < candidate.length; i++) {
      const p = candidate[i];
      for (let j = 0; j < other.reserved; j++) {
        const q = other.occupied[j],
          x = p.x - q.x,
          z = p.z - q.z;
        if (x * x + z * z < 0.74 ** 2 && Math.abs((p.grade?.height ?? 0) - (q.grade?.height ?? 0)) < 1)
          return other;
      }
    }
  }
  return null;
}

function accept(driver) {
  const { pose, proposed } = driver;
  const p = proposed[1];
  pose.x = p.x;
  pose.z = p.z;
  pose.yaw = Math.atan2(p.dx, p.dz);
  if (p.grade || pose.height != null) {
    pose.height = p.grade?.height ?? 0;
    pose.pitch = -Math.atan(p.grade?.slope ?? 0);
    pose.hidden = p.grade?.hidden ?? false;
  }
  driver.proposed = driver.occupied;
  driver.occupied = proposed;
  driver.reserved = proposed.length;
  driver.wait = 0;
}

// A small standstill gap grows with speed. Adapt gradually when the car
// in front slows down, but keep physical constraints as hard limits.
function speedFor(driver, traffic, time) {
  const p = driver.occupied[1];
  const urgent = driver.pose.chasing || driver.path.getaway;
  const passing = driver.pass?.leaders.length;
  let desired = driver.cruise * (driver.path.getaway ? 0.86 + 0.14 * Math.sin(time * 3.7 + driver.pose.id)
    : 1 + 0.045 * Math.sin(time * 0.9 + driver.pose.id));
  if (passing) desired = driver.cruise;
  if (!urgent && !passing) {
    // Ease off before a tight bend. Use the existing 1.08-unit preview,
    // including the turn around a dead end, rather than snapping at entry.
    const next = driver.occupied[5];
    const alignment = Math.max(0, p.dx * next.dx + p.dz * next.dz);
    desired = Math.min(desired, 1.45 + 1.65 * alignment);
    // Roll the last few centimetres into a service stop. Only Services
    // decides when the truck is close enough to hold and start work.
    const route = driver.path.route;
    if (driver.stopRadius && route?.edge === p.edge) {
      const d = (route.at.x - p.x) * p.road.dx + (route.at.z - p.z) * p.road.dz;
      if (d >= driver.stopRadius)
        desired = Math.min(desired, Math.sqrt(2 * BRAKE * (d - driver.stopRadius) + 0.004));
    }
  }
  if (driver.brakingLimit != null) desired = Math.min(desired, driver.brakingLimit);
  let limit = driver.yieldTo ? yieldSpeed(driver) : Infinity;
  for (const other of traffic) {
    if (other === driver || (!onLane(other) && !other.ramp)) continue;
    if (driver.pass?.leaders.includes(other)) continue;
    const q = other.occupied[1];
    const dx = q.x - p.x,
      dz = q.z - p.z,
      ahead = dx * p.dx + dz * p.dz;
    // A swerving getaway still needs its own lane to merge back into.
    // Keep a following patrol clear of the swinging rear bumper.
    if ((other.pass?.lane === p.road && driver.yieldTo !== other) ||
        (driver.pose.chasing && other.path.getaway && p.road === q.road && !p.uTurn && !q.uTurn)) {
      const room = dx * p.road.dx + dz * p.road.dz;
      if (room > 0) limit = Math.min(limit, Math.max(0, (room - 1.4) / TICK));
    }
    if (ahead <= 0 || ahead >= 4.2 || Math.abs(dx * p.dz - dz * p.dx) > 0.5) continue;
    const heading = q.dx * p.dx + q.dz * p.dz;
    // Let a leader finish turning out of our lane before we accelerate.
    // Its forward progress along our direction falls as it rotates.
    if (heading <= 0.92 && (heading <= 0 || (q.road !== p.road && q.road.from !== p.road.to))) continue;
    if (Math.abs((p.grade?.height ?? 0) - (q.grade?.height ?? 0)) >= 1) continue;
    const gap = Math.max(0, ahead - driver.front - other.rear - EPS);
    limit = Math.min(limit, gap / TICK);
    if (driver.bumpTarget === other) {
      // Only a staged rear-end incident can roll all the way up to the
      // other bumper. Finish at walking pace and never overlap the bodies.
      limit = Math.min(limit, other.speed + Math.max(0.32, 1.5 * gap));
      continue;
    }
    if (other.pose.breakdown || other.pose.curbStop || other.ramp === true) {
      const room = Math.max(0, ahead - queueGap);
      desired = Math.min(desired, 2 * room);
      limit = Math.min(limit, room / TICK);
      continue;
    }
    // A postal van or refuse truck is about to pull over. Open the gap
    // while it is still rolling so the follower can swing out once stopped.
    if ((other.pose.variant === 14 || other.pose.variant === 15) && other.stopRadius &&
        other.path.route?.edge === q.edge && p.road === q.road) {
      const at = other.path.route.at;
      const left = (at.x - q.x) * q.dx + (at.z - q.z) * q.dz;
      if (left > 0 && left < 8) {
        desired = Math.min(desired, other.speed + 1.8 * (ahead - queueGap));
        continue;
      }
    }
    // Hang back just enough to swing out past slower traffic.
    if (!driver.pass && urgent && p.road === q.road &&
        !other.path.getaway && !other.pose.chasing && !p.uTurn && !q.uTurn && ahead < 2.45)
      limit = Math.min(limit, Math.max(0, other.speed + 3 * (ahead - 2.47)));
    const clearance = urgent ? 0 : STOP_GAP + 0.16 * other.speed;
    desired = Math.min(desired, other.speed * heading + 1.65 * (gap - clearance));
    if (!urgent) limit = Math.min(limit, Math.max(0, (gap - STOP_GAP) / TICK));
  }
  const acceleration = urgent ? (passing ? 9 : 8) : Math.min(2.8, 1.65 + driver.speed * 1.5);
  const speed = Math.max(desired, driver.speed - (urgent ? 10 : 3.4) * TICK);
  return Math.max(0, Math.min(limit, speed, driver.speed + acceleration * TICK));
}

const discs = () => Array.from({ length: 7 }, () => ({}));

export class Traffic {
  constructor(graph, cars = []) {
    this.roads = lanes(graph);
    this.curbStops = new Set();
    this.rail = new RailTraffic(graph);
    this.shuttles = new FerryTraffic(graph, this.roads);
    this.ferries = this.shuttles.poses;
    this.garages = new ParkingTraffic(graph, this.roads);
    this.parking = this.garages.poses;
    this.dispatch = new Dispatch(graph, this.roads, this.shuttles.ships, this.garages.lots);
    this.revision = 0;
    this.drivers = [];
    this.cars = [];
    this.elapsed = 0;
    this.ticks = 0;
    for (const car of cars) this.add(car);
  }

  get time() { return this.ticks * TICK; }

  syncRails(town) {
    this.rail.sync(town);
  }

  syncSignals(nodes) {
    const active = new Set(nodes.filter(n => n.signal).map(n => n.id));
    for (const road of this.roads) road.to.signal = active.has(road.to.id);
  }

  startBreakdown(random = Math.random) {
    if (this.broken || this.accident || this.workZone) return null;
    const ready = this.drivers.filter(d => canBreakDown(d, this));
    if (!ready.length) return null;
    const driver = ready[Math.floor(random() * ready.length)];
    const { road } = driver.occupied[1];
    this.broken = driver;
    driver.speed = driver.wait = 0;
    driver.pose.breakdown = { age: 0, look: driver.pose.id, inner: road.lane < road.count - 1 };
    return driver.pose;
  }

  endBreakdown(pose) {
    if (this.broken && this.broken.pose === pose) {
      delete pose.breakdown;
      this.broken = null;
    }
  }

  // Car edits keep every other driver's exact position, speed and planned turns.
  add({ id, variant, x, z, deck }, depot) {
    if (![id, x, z].every(Number.isFinite) || this.cars.some((c) => c.id === id)) return false;
    const [rear, front] = bumpers(variant);
    // Multiplicative hashing spreads consecutive IDs across the speed range
    // and preserves each driver's pace across saves and road edits.
    const pace = (Math.imul(id, 2654435761) >>> 0) / 2 ** 32;
    const driver = {
      pose: { id, variant, x, z },
      rear, front, half: (rear + front) / 2, offset: (front - rear) / 2,
      holdTicks: 0,
      cruise: cruiseSpeed(variant) * (0.9 + 0.2 * pace),
      proposed: discs(),
      occupied: discs(),
    };
    driver.normalCruise = driver.cruise;
    if (!this.place(driver, deck, depot)) return false;
    // Loading a town restores moving traffic. A player dropping a new
    // car into an active street sees it start from rest at their fingers.
    if (this.ticks && !depot) driver.speed = 0;
    this.revision++;
    this.drivers.push(driver);
    this.cars.push(driver.pose);
    return true;
  }

  // Reuse lane selection and reservations without respawning other cars.
  relocate({ id, x, z, deck }) {
    const driver = this.drivers.find(d => d.pose.id === id);
    if (!driver || !onLane(driver) || !Number.isFinite(x + z)) return false;
    const before = { x: driver.pose.x, z: driver.pose.z };
    Object.assign(driver.pose, { x, z });
    if (this.place(driver, deck)) {
      this.endBreakdown(driver.pose);
      this.curbStops.delete(driver);
      delete driver.pose.curbStop;
      driver.holdTicks = 0;
      if (this.ticks) driver.speed = 0;
      return true;
    }
    Object.assign(driver.pose, before);
    return false;
  }

  remove(id) {
    const index = this.cars.findIndex((c) => c.id === id);
    if (index < 0) return false;
    this.drivers[index].accident?.cancel();
    this.curbStops.delete(this.drivers[index]);
    this.endBreakdown(this.cars[index]);
    this.shuttles.remove(this.drivers[index]);
    this.garages.remove(this.drivers[index]);
    this.drivers[index].pass = null;
    this.drivers.splice(index, 1);
    this.cars.splice(index, 1);
    this.revision++;
    return true;
  }

  // Check that at least one lane at the stockpile leads to the site.
  // The route table also includes ferries and respects one-way streets.
  connects(entrance, destination) {
    const plan = this.dispatch.plan(destination);
    if (!plan) return false;
    return this.roads.some(r => r.edge.a === entrance.edge.a && r.edge.b === entrance.edge.b &&
      (plan.steps.has(r) || (r.edge === plan.edge &&
        (destination.x - entrance.at.x) * r.dx + (destination.z - entrance.at.z) * r.dz > 0)));
  }

  travelDistance(id, point) {
    const driver = this.drivers.find(d => d.pose.id === id);
    return driver && onLane(driver) ? travelDistance(driver.path, this.dispatch.plan(point)) : Infinity;
  }

  target(id, point, stopRadius = 0) {
    const driver = this.drivers.find(d => d.pose.id === id);
    if (!driver) return false;
    const plan = this.dispatch.plan(point);
    // Keep an existing order during a transfer, even if its route table
    // has been evicted from the shared destination cache.
    if (point != null && !onLane(driver)) {
      const current = driver.path.route;
      return !!plan && plan.edge === current?.edge && dist(plan.at, current.at) < EPS;
    }
    const reachable = Number.isFinite(travelDistance(driver.path, plan));
    driver.stopRadius = reachable ? stopRadius : 0;
    driver.path.setRoute(reachable ? plan : null);
    return point == null || reachable;
  }

  // Swing back behind a passing getaway, or double back to a side street
  // we just drove past. A car still approaching in our lane is no reason to turn.
  turnAfter(car, target) {
    const driver = this.drivers.find(d => d.pose === car);
    const suspect = this.drivers.find(d => d.pose === target);
    if (!driver || !suspect || car.breakdown || driver.pass || driver.holdTicks || !onLane(driver) || !onLane(suspect)) return false;
    const p = driver.occupied[1], q = suspect.occupied[1];
    const road = p.road;
    if (p.edge.structure || q.edge.structure || p.uTurn || q.uTurn || driver.path.samples[1]?.uTurn ||
        road.port != null || road.departure != null || road.dx * p.dx + road.dz * p.dz < 0.9999 ||
        (q.x - p.x) * p.dx + (q.z - p.z) * p.dz > -1.15) return false;
    const at = (p.x - road.start.x) * road.dx + (p.z - road.start.z) * road.dz;
    // Choose the closest return lane even when the getaway is weaving or
    // passing across the centre line. One-way streets have no such exit.
    const same = p.edge === q.edge;
    if (same && p.dx * q.dx + p.dz * q.dz > -0.5) return false;
    const offset = (q.x - road.from.x) * road.dz - (q.z - road.from.z) * road.dx;
    const lane = same ? Math.max(0, Math.min(road.count - 1, Math.floor(offset / LANE_WIDTH))) : 0;
    const next = road.to.exits.find(r => r.edge === p.edge && r.lane === lane);
    if (!next || next.port != null || next.departure != null) return false;
    const span = road.side + next.side;
    if (this.workZone && dist(p, this.workZone) < span + 2.5) return false;
    const clearance = node => node.degree === 1 ? 1.15 : node.clearance;
    if (at < clearance(road.from) || road.length - at < clearance(road.to) + span / 2 ||
        this.rail.crossings.some(gate => dist(gate, p) < 2.3 + span)) return false;
    const plan = same ? null : this.dispatch.plan(target);
    if (!same) {
      const backwards = at + span * 1.6 + (plan?.steps.get(next)?.cost ?? Infinity);
      const forwards = road.length - at + (plan?.steps.get(road)?.cost ?? Infinity);
      if (backwards >= forwards) return false;
    }
    // Only keep the swept half-circle clear, including vehicles about to
    // enter it. A parked car further along the street need not block us.
    const duration = span * 1.6 / 2.6;
    for (const other of this.drivers) {
      if (other === driver || other === suspect || !onLane(other)) continue;
      const r = other.occupied[1];
      if (Math.abs(r.grade?.height ?? 0) >= 1) continue;
      const x = r.x - p.x, z = r.z - p.z;
      const ahead = x * p.dx + z * p.dz, side = x * p.dz - z * p.dx;
      const travel = duration * other.speed;
      const end = ahead + travel * (r.dx * p.dx + r.dz * p.dz);
      const across = side + travel * (r.dx * p.dz - r.dz * p.dx);
      if (Math.max(ahead, end) > -1.32 && Math.min(ahead, end) < span / 2 + 1.32 &&
          Math.max(side, across) > -0.8 && Math.min(side, across) < span + 0.8) return false;
    }
    driver.path.reverseAt(p, road, next, plan);
    driver.speed = Math.min(2.6, driver.speed);
    return true;
  }

  // Service stops use simulation time and preserve both pose and planned turns.
  hold(id, seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return false;
    const driver = this.drivers.find((d) => d.pose.id === id);
    // A drive-by pickup must not stop a vehicle in the oncoming lane.
    if (!driver || !onLane(driver) || driver.pass?.bypass) return false;
    driver.holdTicks = Math.max(driver.holdTicks, Math.ceil(seconds / TICK));
    driver.speed = driver.wait = 0;
    return true;
  }

  place(driver, deck, depot) {
    const { pose } = driver;
    const candidates = [];
    const nearby = this.drivers.filter(d => d !== driver && onLane(d) && dist(d.pose, pose) < 5);
    let best = Infinity;
    for (const road of this.roads) {
      const edge = depot?.near.edge;
      if (edge && (road.edge.a !== edge.a || road.edge.b !== edge.b)) continue;
      // Prefer the lane next to the station or the material pile.
      const origin = depot?.item ?? pose;
      const t = (origin.x - road.start.x) * road.dx + (origin.z - road.start.z) * road.dz;
      const margin = Math.min(bend(road.side), road.length / 2);
      const start = road.from.degree === 1 ? 0 : margin;
      const end = road.to.degree === 1 ? road.length : road.length - margin;
      // Avoid building and sorting fallback positions for distant lanes.
      // Score drops on the full painted lane, even where a ferry ramp
      // reserves its last car length for boarding or unloading.
      const closest = Math.min(end + (road.port ?? 0), Math.max(start - (road.departure ?? 0), t));
      const distance = dist(origin, along(road.start, road, closest));
      if (distance > best + 3.3) continue;
      best = Math.min(distance, best);
      const seen = new Set();
      const length = driver.front + driver.rear;
      const shifts = [0, -length, length, -2 * length, 2 * length];
      // When a drop barely clips a bumper, offer that exact contact point
      // before considering a more distant lane or moving a full car length.
      for (const other of nearby) {
        const q = other.occupied[1];
        if (q.dx * road.dx + q.dz * road.dz < 1 - EPS) continue;
        const dx = q.x - road.start.x, dz = q.z - road.start.z;
        if (Math.abs(dx * road.dz - dz * road.dx) > EPS) continue;
        const offset = dx * road.dx + dz * road.dz - t;
        shifts.push(offset - driver.front - other.rear, offset + driver.rear + other.front);
      }
      for (const shift of shifts) {
        const at = Math.min(end, Math.max(start, t + shift));
        if (seen.has(at)) continue;
        seen.add(at);
        const gap = shift === 0 ? distance : dist(origin, along(road.start, road, at));
        // At a grade-separated crossing, a perpendicular lane can be
        // closer to the pointer than either lane on the selected deck.
        const level = road.edge.structure ?? 'ground';
        const cost = gap + (deck && deck !== level ? 3.3 : 0);
        candidates.push({ road, at, gap: cost });
      }
    }
    candidates.sort((a, b) => a.gap - b.gap);
    for (const { road, at, gap } of candidates) {
      if (gap > candidates[0].gap + 3.3) break;
      if (this.enter(driver, road, at)) return true;
    }
    return false;
  }

  enter(driver, road, at) {
    const previous = driver.path;
    driver.path = new Path(road, at, (driver.pose.id + 1) * 2654435761, previous?.route,
      driver.pose.variant === GETAWAY ? (previous?.getaway ?? {}) : null);
    if (!this.resume(driver)) {
      driver.path = previous;
      return false;
    }
    driver.spawn = road;
    return true;
  }

  // Reclaim the exact gap left by a car turning off a street, without
  // rerolling its route or changing its original one-way spawn.
  resume(driver) {
    preview(driver, 0);
    const stopped = (this.broken ?? this.workZone)?.occupied[1], p = driver.proposed[1];
    const behind = stopped && (stopped.x - p.x) * stopped.dx + (stopped.z - p.z) * stopped.dz;
    if ((driver !== this.broken && stopped && stopped.road === p.road &&
         behind > (this.workZone ? -1.6 : 0) && behind < queueGap) ||
        this.rail.blocked(p) || blocker(driver, this.drivers)) return false;
    driver.accident?.cancel();
    driver.clearPast = null;
    driver.pass = null;
    accept(driver);
    driver.speed = driver.cruise;
    return true;
  }

  update(dtSeconds) {
    if (!(dtSeconds > 0) || !Number.isFinite(dtSeconds)) return;
    this.elapsed += Math.min(dtSeconds, 0.25);
    while (this.elapsed >= TICK) {
      this.elapsed -= TICK;
      this.ticks++;
      this.accident?.step(TICK);
      this.rail.step(TICK, this.cars, this.time);
      for (const driver of this.drivers) driver.reserved = 3;
      this.shuttles.step(TICK, this);
      this.garages.step(TICK, this);
      for (const driver of this.drivers) {
        if (!onLane(driver) || driver.pose.breakdown) continue;
        if (driver.clearPast && (dist(driver.pose, driver.clearPast.pose) > 2.5 || !this.drivers.includes(driver.clearPast)))
          driver.clearPast = null;
        driver.cruise = driver.pose.chasing ? 5.55 : driver.normalCruise;
        if (driver.holdTicks > 0) {
          driver.holdTicks--;
          continue;
        }
        // A one-way sink has no legal continuation. Pause, then enter again
        // upstream only when there is enough room for both body and route.
        if (driver.path.at >= driver.path.limit) {
          driver.speed = 0;
          // Wait for a route to a door instead of respawning upstream.
          if (driver.path.getaway) {
            driver.pose.atExit = true;
            continue;
          }
          if (driver.path.road.port != null) continue;
          driver.wait += TICK;
          if (driver.wait >= 0.65 && !this.enter(driver, sourceFor(driver.spawn), 0)) driver.wait = 0.4;
          continue;
        }
        if (driver.pass && driver.path.at >= driver.pass.end) {
          driver.pass = null;
          driver.checkAt = this.ticks + 9;
        }
        const obstacle = this.broken ?? this.workZone;
        if (!driver.pass && obstacle) passBreakdown(driver, obstacle, this);
        if (!driver.pass && this.curbStops.size) for (const parked of this.curbStops) {
          if (!parked.pose.curbStop.leaving) passBreakdown(driver, parked, this);
          if (driver.pass) break;
        }
        if (!driver.pass && (driver.path.getaway || driver.pose.chasing) &&
            (!this.workZone || dist(driver.pose, this.workZone) > 10)) manoeuvre(driver, this);
        const stop = Math.min(workZoneStop(driver, this.workZone), driver.path.stopDistance(this.time, driver.runRed), this.rail.stopDistance(driver.occupied[1]),
          driver.path.limit - driver.path.at);
        const speed = Math.min(speedFor(driver, this.drivers, this.time), Math.sqrt(2 * BRAKE * stop));
        const step = Math.min(speed * TICK, stop);
        if (step < 1e-10) {
          driver.speed = driver.wait = 0;
          continue;
        }
        preview(driver, step);
        // A turning vehicle may reach the side of a gate before it aligns
        // with the road. Only a vehicle already inside may clear the rails.
        if (this.rail.blocked(driver.proposed[1]) && !this.rail.blocked(driver.occupied[1])) {
          driver.speed = driver.wait = 0;
          continue;
        }
        const ahead = blocker(driver, this.drivers);
        if (!ahead) {
          accept(driver);
          // A car creeping up to a queue cannot reserve a full crossing
          // through the back of a vehicle still turning out of its lane.
          if (speed < 0.25) driver.reserved = 3;
          driver.path.advance(step);
          driver.speed = speed;
        } else {
          driver.speed = 0;
          // A queue at a service stop is not a blocked junction.
          driver.wait = ahead.holdTicks > 0 || ahead.path.stopDistance(this.time, ahead.runRed) < 1 ||
            ahead.speed === 0 && ahead.wait === 0 ? 0 : driver.wait + TICK;
          // As in the original, recover from pathological user-drawn junctions.
          if (!driver.accident && driver.wait > (driver.pose.chasing || driver.path.getaway ? 7 : 5)) {
            this.place(driver);
            driver.wait = 0;
          }
        }
      }
    }
  }
}
