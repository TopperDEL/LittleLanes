// Port of the native DrivingPath and TrafficSimulation for a two-way road graph.
// Distances here are in tabletop units. A car facing +Z has its right side at -X.
const LANE = 0.42,
  TICK = 1 / 60;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const along = (p, edge, t) => ({ x: p.x + edge.dx * t, z: p.z + edge.dz * t });

function lanes({ nodes, edges }) {
  const points = new Map(nodes.map((n) => [n.id, { ...n, exits: [] }]));
  const roads = [];
  for (const { a, b } of edges) {
    const start = points.get(a),
      end = points.get(b);
    if (!start || !end || !(dist(start, end) > 0.001)) continue;
    for (const [from, to] of [
      [start, end],
      [end, start],
    ]) {
      const length = dist(from, to);
      const dx = (to.x - from.x) / length,
        dz = (to.z - from.z) / length;
      const offset = (p) => ({ x: p.x - dz * LANE, z: p.z + dx * LANE });
      const road = { from, to, length, dx, dz, start: offset(from), end: offset(to) };
      from.exits.push(road);
      roads.push(road);
    }
  }
  for (const r of roads) {
    r.next = r.to.exits.filter((next) => next.to !== r.from);
    if (!r.next.length) r.next = r.to.exits; // turn around at a dead end
  }
  return roads;
}

// Keep a short, arc-length parameterized path ahead of each car. Unlike a
// pre-planned trip, the route continues indefinitely on loops and tiny islands.
class Path {
  constructor(road, t, seed) {
    this.road = road;
    this.seed = seed;
    this.samples = [{ ...along(road.start, road, t), s: 0, dx: road.dx, dz: road.dz }];
    this.at = 0;
    this.extend();
  }

  append(p, dx, dz) {
    const last = this.samples.at(-1);
    const length = dist(p, last);
    if (length > 1e-6) this.samples.push({ ...p, dx, dz, s: last.s + length });
  }

  extend() {
    while (this.samples.at(-1).s < this.at + 2.5) {
      // A local PRNG keeps the same scene reproducible across refresh rates.
      this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
      const r = this.road;
      const next = r.next[Math.floor((this.seed / 2 ** 32) * r.next.length)];
      const reverse = next.to === r.from;
      const trim = reverse ? 0 : Math.min(1.25, dist(this.samples.at(-1), r.end));
      const a = along(r.end, r, -trim);
      const d = along(next.start, next, reverse ? 0 : Math.min(1.25, next.length * 0.48));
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
    this.at += distance;
    while (this.samples[1].s <= this.at) this.samples.shift();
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

function clear(driver, traffic) {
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
        if (x * x + z * z < 0.74 ** 2) return false;
      }
    }
  }
  return true;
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

  place(driver) {
    const { pose } = driver;
    const candidates = [];
    for (const road of this.roads) {
      const t = (pose.x - road.start.x) * road.dx + (pose.z - road.start.z) * road.dz;
      const start = road.from.exits.length === 1 ? 0 : Math.min(1.25, road.length / 2);
      const end = road.to.exits.length === 1 ? road.length : Math.max(road.length / 2, road.length - 1.25);
      const seen = new Set();
      for (const shift of [0, -1.6, 1.6, -3.2, 3.2]) {
        const at = Math.min(end, Math.max(start, t + shift));
        if (seen.has(at)) continue;
        seen.add(at);
        const gap = dist(pose, along(road.start, road, at));
        candidates.push({ road, at, gap });
      }
    }
    candidates.sort((a, b) => a.gap - b.gap);
    const previous = driver.path;
    for (const { road, at, gap } of candidates) {
      if (gap > candidates[0].gap + 3.3) break;
      driver.path = new Path(road, at, (pose.id + 1) * 2654435761);
      preview(driver, 0);
      if (clear(driver, this.drivers)) {
        accept(driver);
        driver.speed = driver.cruise;
        return true;
      }
    }
    driver.path = previous;
    return false;
  }

  update(dtSeconds) {
    if (!(dtSeconds > 0) || !Number.isFinite(dtSeconds)) return;
    this.elapsed += Math.min(dtSeconds, 0.25);
    while (this.elapsed >= TICK) {
      this.elapsed -= TICK;
      for (const driver of this.drivers) driver.reserved = 3;
      for (const driver of this.drivers) {
        const speed = speedFor(driver, this.drivers);
        const step = speed * TICK;
        preview(driver, step);
        if (clear(driver, this.drivers)) {
          accept(driver);
          driver.path.advance(step);
          driver.speed = speed;
        } else {
          driver.speed = 0;
          driver.wait += TICK;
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
