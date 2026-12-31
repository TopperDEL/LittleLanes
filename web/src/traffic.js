// Fixed-step traffic simulation on a directed lane graph.
// Distances here are in tabletop units. A car facing +Z has its right side at -X.
import { distance as dist, LANE_WIDTH, profile } from './map.js';

const TICK = 1 / 60;
const along = (p, edge, t) => ({ x: p.x + edge.dx * t, z: p.z + edge.dz * t });
// Trim outer lanes earlier so a right turn clears the inside of a wide junction.
const bend = (side) => 1.25 + Math.max(0, Math.abs(side) - LANE_WIDTH / 2);

function lanes({ nodes, edges }) {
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
    const oneWay = direction !== 'both';
    const addDirection = (from, to) => {
      const length = dist(from, to);
      const dx = (to.x - from.x) / length,
        dz = (to.z - from.z) / length;
      for (let lane = 0; lane < count; lane++) {
        const side = LANE_WIDTH * (oneWay ? lane - (count - 1) / 2 : lane + 0.5);
        const offset = (p) => ({ x: p.x - dz * side, z: p.z + dx * side });
        const road = { from, to, length, dx, dz, side, lane, count, start: offset(from), end: offset(to) };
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
  constructor(road, t, seed) {
    this.road = road;
    this.seed = seed;
    this.samples = [{ ...along(road.start, road, t), s: 0, dx: road.dx, dz: road.dz }];
    this.at = 0;
    this.limit = Infinity;
    this.extend();
  }

  append(p, dx, dz) {
    const last = this.samples.at(-1);
    const length = dist(p, last);
    if (length > 1e-6) this.samples.push({ ...p, dx, dz, s: last.s + length });
  }

  extend() {
    while (this.limit === Infinity && this.samples.at(-1).s < this.at + 2.5) {
      // A local PRNG keeps the same scene reproducible across refresh rates.
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
      const r = this.road;
      if (!r.next.length) {
        this.append(r.end, r.dx, r.dz);
        this.limit = this.samples.at(-1).s;
        return;
      }
      const next = r.next[Math.floor((this.seed / 2 ** 32) * r.next.length)];
      const reverse = next.to === r.from;
      const radius = Math.max(bend(r.side), bend(next.side));
      const trim = reverse ? 0 : Math.min(radius, dist(this.samples.at(-1), r.end));
      const a = along(r.end, r, -trim);
      const d = along(next.start, next, reverse ? 0 : Math.min(radius, next.length * 0.48));
      this.append(a, r.dx, r.dz);
      // Cubic fillets meet both lanes tangentially. U-turns stay on the
      // rounded asphalt cap, even when the whole street is one short edge.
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
        );
      }
      this.road = next;
    }
  }

  sample(offset, out) {
    const s = this.at + offset,
      points = this.samples;
    if (s >= this.limit) {
      const last = points.at(-1);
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
  }

  advance(distance) {
    this.at = Math.min(this.limit, this.at + distance);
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
    } else {
      path.sample(distance + (i - 2) * 0.36, p);
      p.x += 0.36 * p.dx;
      p.z += 0.36 * p.dz;
    }
  }
}

function blocker(driver, traffic) {
  const candidate = driver.proposed;
  for (const other of traffic) {
    if (other === driver) continue;
    const dx = other.pose.x - candidate[1].x,
      dz = other.pose.z - candidate[1].z;
    if (dx * dx + dz * dz > 20) continue;
    for (const p of candidate) {
      for (let j = 0; j < other.reserved; j++) {
        const q = other.occupied[j],
          x = p.x - q.x,
          z = p.z - q.z;
        if (x * x + z * z < 0.74 ** 2) return other;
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
  driver.proposed = driver.occupied;
  driver.occupied = proposed;
  driver.reserved = proposed.length;
  driver.wait = 0;
}

// Match the speed of a slower car on the same lane before the hard stop.
function speedFor(driver, traffic) {
  const p = driver.occupied[1];
  let speed = Math.min(driver.cruise, driver.speed + TICK * 4);
  for (const other of traffic) {
    if (other === driver) continue;
    const q = other.occupied[1];
    const dx = q.x - p.x,
      dz = q.z - p.z,
      ahead = dx * p.dx + dz * p.dz;
    if (ahead <= 0 || ahead >= 4.2 || Math.abs(dx * p.dz - dz * p.dx) > 0.5) continue;
    if (q.dx * p.dx + q.dz * p.dz > 0.92) {
      speed = Math.min(speed, other.speed + 2 * (ahead - 3.05));
    }
  }
  return Math.max(0.02, speed);
}

const discs = () => Array.from({ length: 7 }, () => ({}));

export class Traffic {
  constructor(graph, cars = []) {
    this.roads = lanes(graph);
    this.drivers = [];
    this.cars = [];
    this.elapsed = 0;
    for (const car of cars) this.add(car);
  }

  // Car edits keep every other driver's exact position, speed and planned turns.
  add({ id, variant, x, z }) {
    if (![id, x, z].every(Number.isFinite) || this.cars.some((c) => c.id === id)) return false;
    const driver = {
      pose: { id, variant, x, z },
      holdTicks: 0,
      cruise: 1.6 + ((id * 17) % 41) / 100,
      proposed: discs(),
      occupied: discs(),
    };
    if (!this.place(driver)) return false;
    this.drivers.push(driver);
    this.cars.push(driver.pose);
    return true;
  }

  remove(id) {
    const index = this.cars.findIndex((c) => c.id === id);
    if (index < 0) return false;
    this.drivers.splice(index, 1);
    this.cars.splice(index, 1);
    return true;
  }

  // Service stops use simulation time and preserve both pose and planned turns.
  hold(id, seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return false;
    const driver = this.drivers.find((d) => d.pose.id === id);
    if (!driver) return false;
    driver.holdTicks = Math.max(driver.holdTicks, Math.ceil(seconds / TICK));
    driver.speed = driver.wait = 0;
    return true;
  }

  place(driver) {
    const { pose } = driver;
    const candidates = [];
    let best = Infinity;
    for (const road of this.roads) {
      const t = (pose.x - road.start.x) * road.dx + (pose.z - road.start.z) * road.dz;
      const margin = Math.min(bend(road.side), road.length / 2);
      const start = road.from.degree === 1 ? 0 : margin;
      const end = road.to.degree === 1 ? road.length : road.length - margin;
      // Avoid building and sorting fallback positions for distant lanes.
      const closest = Math.min(end, Math.max(start, t));
      const distance = dist(pose, along(road.start, road, closest));
      if (distance > best + 3.3) continue;
      best = Math.min(distance, best);
      const seen = new Set();
      for (const shift of [0, -1.6, 1.6, -3.2, 3.2]) {
        const at = Math.min(end, Math.max(start, t + shift));
        if (seen.has(at)) continue;
        seen.add(at);
        const gap = shift === 0 ? distance : dist(pose, along(road.start, road, at));
        candidates.push({ road, at, gap });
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
    driver.path = new Path(road, at, (driver.pose.id + 1) * 2654435761);
    preview(driver, 0);
    if (blocker(driver, this.drivers)) {
      driver.path = previous;
      return false;
    }
    accept(driver);
    driver.spawn = road;
    driver.speed = driver.cruise;
    return true;
  }

  update(dtSeconds) {
    if (!(dtSeconds > 0) || !Number.isFinite(dtSeconds)) return;
    this.elapsed += Math.min(dtSeconds, 0.25);
    while (this.elapsed >= TICK) {
      this.elapsed -= TICK;
      for (const driver of this.drivers) driver.reserved = 3;
      for (const driver of this.drivers) {
        if (driver.holdTicks > 0) {
          driver.holdTicks--;
          continue;
        }
        // A one-way sink has no legal continuation. Pause, then enter again
        // upstream only when there is enough room for both body and route.
        if (driver.path.at >= driver.path.limit) {
          driver.speed = 0;
          driver.wait += TICK;
          if (driver.wait >= 0.65 && !this.enter(driver, sourceFor(driver.spawn), 0)) driver.wait = 0.4;
          continue;
        }
        const speed = speedFor(driver, this.drivers);
        const step = speed * TICK;
        preview(driver, step);
        const ahead = blocker(driver, this.drivers);
        if (!ahead) {
          accept(driver);
          driver.path.advance(step);
          driver.speed = speed;
        } else {
          driver.speed = 0;
          // A queue at a service stop is not a blocked junction.
          driver.wait = ahead.holdTicks > 0 ? 0 : driver.wait + TICK;
          // As in the original, recover from pathological user-drawn junctions.
          if (driver.wait > 5) {
            this.place(driver);
            driver.wait = 0;
          }
        }
      }
    }
  }
}
