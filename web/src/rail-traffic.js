import { clamp, distance, project } from './map.js';
import { railCrossings } from './rail.js';

const spacing = 1.35, tail = 2 * spacing, buffer = 0.75;
const home = buffer + tail, brake = 3.2;
const stopLine = 1.65 + 0.57; // Longest road vehicle's front overhang.
const epsilon = 1e-7;

function route(points, stations, crossings, split) {
  const segments = [];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], span = distance(a, b);
    if (!span) continue;
    segments.push({ a, b, span, start: length });
    length += span;
  }
  const end = length - buffer;
  const stops = [];
  for (const station of stations) {
    let best = 3.5, at;
    for (const { a, b, start } of segments) {
      const p = project(station, a, b), gap = distance(station, p);
      if (gap < best) {
        best = gap;
        // Put the middle carriage alongside the platform in both directions.
        at = start + distance(a, p) + spacing;
      }
    }
    if (at > home + 0.75 && at < end - 0.75) stops.push(at);
  }
  const gates = [];
  for (const crossing of crossings) {
    const { dx, dz, rx, rz, half, branch, id } = crossing;
    if (branch ? split == null : split != null && crossing.distance > split) continue;
    const at = crossing.distance + (branch ? split : 0);
    // Offset from the crossing to the nearest and furthest positions of the
    // locomotive while any carriage, including its corners, uses the road.
    const reach = 0.61 + (half + 0.22) / Math.abs(dx * rz - dz * rx);
    gates.push({ id, low: at - reach, high: at + reach + tail });
  }
  return { segments, end, stops, gates };
}

function sample(path, s, out) {
  const segments = path.segments;
  let low = 0, high = segments.length;
  while (low + 1 < high) {
    const mid = (low + high) >> 1;
    if (segments[mid].start <= s) low = mid;
    else high = mid;
  }
  const { a, b, start, span } = segments[low];
  const t = clamp((s - start) / span, 0, 1);
  out.x = a.x + (b.x - a.x) * t;
  out.z = a.z + (b.z - a.z) * t;
}

function position(train) {
  const path = train.paths[train.path];
  const front = {}, rear = {};
  for (let i = 0; i < train.cars.length; i++) {
    const car = train.cars[i], s = train.at - spacing * i;
    // The line between the wheelsets keeps the nose turning smoothly over
    // joins in a drawn curve. Backing up never flips the locomotive.
    sample(path, s, car);
    sample(path, s + 0.52, front);
    sample(path, s - 0.52, rear);
    const yaw = Math.atan2(front.x - rear.x, front.z - rear.z);
    const delta = yaw - (car.yaw ?? yaw);
    car.yaw = (car.yaw ?? yaw) + Math.atan2(Math.sin(delta), Math.cos(delta));
  }
}

function advance(train, dt, barriers) {
  if (train.wait > 0) {
    train.wait = Math.max(0, train.wait - dt);
    return;
  }
  const path = train.paths[train.path], dir = train.direction;
  const terminus = dir > 0 ? path.end : home;
  let target = terminus;
  for (const station of path.stops) {
    if ((station - train.at) * dir > epsilon && (target - station) * dir > 0) target = station;
  }
  let remaining = (target - train.at) * dir;
  for (const gate of path.gates) {
    const approach = dir > 0 ? gate.low - train.at : train.at - gate.high;
    if (approach >= -epsilon && barriers.get(gate.id) < 1)
      remaining = Math.min(remaining, Math.max(0, approach));
  }
  train.speed = Math.min(train.variant === 1 ? 3.1 : 2.45, train.speed + dt * 2.5,
    Math.sqrt(2 * brake * remaining));
  train.at += dir * Math.min(remaining, dt * train.speed);
  if (Math.abs(target - train.at) < epsilon) {
    train.speed = 0;
    train.wait = 1.8;
    if (target === terminus) {
      train.direction *= -1;
      // The switch is ahead of the entire train only at the home buffer.
      if (target === home) train.path = (train.path + 1) % train.paths.length;
    }
  }
  position(train);
}

function within(gate, p) {
  if (Math.abs(p.grade?.height ?? p.height ?? 0) > 1) return false;
  const x = p.x - gate.x, z = p.z - gate.z;
  return Math.abs(x * gate.dx + z * gate.dz) < stopLine - epsilon &&
    Math.abs(x * gate.dz - z * gate.dx) <= gate.half + 0.1;
}

export class RailTraffic {
  constructor(town) {
    this.time = 0;
    this.trains = [];
    this.closed = new Set();
    this.barriers = new Map();
    this.sync(town);
  }

  sync(town) {
    const previous = new Map(this.trains.map(t => [t.id, t]));
    this.trains = [];
    this.crossings = town.rails?.length ? railCrossings(town) : [];
    this.barriers = new Map(this.crossings.map(c => [c.id, this.barriers.get(c.id) ?? 0]));
    this.closed.clear();
    if (!town.rails?.length) return;
    const stations = (town.items ?? []).filter(i => i.type === 'rail' && i.variant === 2);
    for (const { id, variant, points, branch } of town.rails) {
      const crossings = this.crossings.filter(c => c.railId === id);
      const paths = [route(points, stations, crossings)];
      if (branch?.length) {
        const index = points.findIndex(p => distance(p, branch[0]) < epsilon);
        if (index > 0 && index < paths[0].segments.length) {
          const split = paths[0].segments[index].start;
          paths.push(route([...points.slice(0, index), ...branch], stations, crossings, split));
        }
      }
      const key = JSON.stringify([points, branch, variant]);
      const old = previous.get(id);
      const train = old?.key === key ? old : {
        id, variant, key, cars: [{}, {}, {}], at: home, speed: 0, direction: 1, path: 0, wait: 1,
      };
      train.paths = paths;
      position(train);
      this.trains.push(train);
    }
    this.step(0, [], this.time);
  }

  // The warning light switches on before the arms descend. Vehicles that
  // have already passed the stop line can leave before the train is released.
  step(dt, cars = [], time = this.time + dt) {
    this.time = time;
    if (!this.trains.length) return;
    this.closed.clear();
    for (const train of this.trains) {
      for (const { id, low, high } of train.paths[train.path].gates) {
        const approach = train.direction > 0 ? low - train.at : train.at - high;
        if ((train.at >= low && train.at <= high) ||
            (!train.wait && approach >= 0 && approach < 3.7)) this.closed.add(id);
      }
    }
    for (const crossing of this.crossings) {
      const id = crossing.id;
      const clear = this.closed.has(id) && !cars.some(car => within(crossing, car));
      const arm = clamp(this.barriers.get(id) + (clear ? dt : -dt) / 0.8, 0, 1);
      this.barriers.set(id, arm);
      if (arm > 0) this.closed.add(id);
    }
    if (dt) for (const train of this.trains) advance(train, dt, this.barriers);
  }

  gate(id) {
    const t = this.barriers.get(id) ?? 0;
    return t * t * (3 - 2 * t);
  }

  blocked(p) {
    return this.closed.size > 0 && this.crossings.some(c => this.closed.has(c.id) && within(c, p));
  }

  stopDistance(p) {
    let result = Infinity;
    if (!this.closed.size || Math.abs(p.grade?.height ?? 0) > 1) return result;
    for (const c of this.crossings) {
      if (!this.closed.has(c.id)) continue;
      const dx = c.x - p.x, dz = c.z - p.z, heading = p.dx * c.dx + p.dz * c.dz;
      if (Math.abs(heading) < 0.4 || Math.abs(dx * c.dz - dz * c.dx) > c.half + 0.1) continue;
      const remaining = (dx * c.dx + dz * c.dz) * Math.sign(heading) - stopLine;
      if (remaining >= -epsilon) result = Math.min(result, Math.max(0, remaining) / Math.abs(heading));
    }
    return result;
  }
}
