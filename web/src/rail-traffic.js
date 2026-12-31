import { clamp, distance, project } from './map.js';
import { railCrossings, railTrains } from './rail.js';
import { roundTrip } from './rail-stroke.js';

const spacing = 1.35, buffer = 0.75, brake = 3.2;
const wrap = (s, length) => s - Math.floor(s / length) * length;
const stopLine = 1.65 + 0.57; // Longest road vehicle's front overhang.
const epsilon = 1e-7;

function route(points, stations, crossings, tail, split) {
  const loop = roundTrip(points), home = buffer + tail;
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
        at = start + distance(a, p) + tail / 2;
      }
    }
    if (loop && at != null) stops.push(wrap(at, length));
    else if (at > home + 0.75 && at < end - 0.75) stops.push(at);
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
  return { segments, length, loop, home, end, stops, gates };
}

function sample(path, s, out) {
  if (path.loop) s = wrap(s, path.length);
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
    // Coupled sets have an engine at either end. Neither turns in place
    // when the shuttle changes direction.
    const reverse = train.coupled && i >= train.cars.length / 2;
    const yaw = Math.atan2(front.x - rear.x, front.z - rear.z) + (reverse ? Math.PI : 0);
    const delta = yaw - (car.yaw ?? yaw);
    car.yaw = (car.yaw ?? yaw) + Math.atan2(Math.sin(delta), Math.cos(delta));
  }
}

function gateDistance(train, gate) {
  const path = train.paths[train.path];
  if (path.loop) {
    const gap = wrap(gate.low - train.at, path.length);
    return gap >= path.length - epsilon ? 0 : gap;
  }
  return train.direction > 0 ? gate.low - train.at : train.at - gate.high;
}

function overRoad(train, gate) {
  const path = train.paths[train.path];
  const offset = path.loop ? wrap(train.at - gate.low, path.length) : train.at - gate.low;
  return offset > epsilon && offset < gate.high - gate.low - epsilon;
}

function advance(train, dt, barriers, ahead) {
  if (train.wait > 0) {
    train.wait = Math.max(0, train.wait - dt);
    return;
  }
  const path = train.paths[train.path], dir = train.direction;
  const end = path.loop ? Infinity : dir > 0 ? path.end - train.at : train.at - path.home;
  let target = end;
  for (const station of path.stops) {
    const gap = path.loop ? wrap(station - train.at, path.length) : (station - train.at) * dir;
    if (gap > epsilon && gap < target) target = gap;
  }
  let remaining = target;
  for (const gate of path.gates) {
    const approach = gateDistance(train, gate);
    if (approach >= -epsilon && barriers.get(gate.id) < 1)
      remaining = Math.min(remaining, Math.max(0, approach));
  }
  // On a circuit each engine runs at its own speed. Follow the last
  // coach ahead even when a station or a closed gate backs up the line.
  if (ahead) {
    const gap = wrap(ahead.at - train.at, path.length) - ahead.tail - 1.5;
    remaining = Math.min(remaining, Math.max(0, gap));
  }
  train.speed = Math.min(train.cruise, train.speed + dt * 2.5, Math.sqrt(2 * brake * remaining));
  const step = Math.min(remaining, dt * train.speed);
  train.at += dir * step;
  if (path.loop) train.at = wrap(train.at, path.length);
  if (target - step < epsilon) {
    train.speed = 0;
    train.wait = 1.8;
    if (target === end) {
      train.direction *= -1;
      // The switch is ahead of the entire train only at the home buffer.
      if (dir < 0) train.path = (train.path + 1) % train.paths.length;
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
    const previous = new Map(this.runs?.map(t => [t.id, t]));
    this.trains = [];
    this.runs = [];
    this.crossings = town.rails?.length ? railCrossings(town) : [];
    this.barriers = new Map(this.crossings.map(c => [c.id, this.barriers.get(c.id) ?? 0]));
    this.closed.clear();
    if (!town.rails?.length) return;
    const stations = (town.items ?? []).filter(i => i.type === 'rail' && i.variant === 2);
    for (const rail of town.rails) {
      const types = railTrains(rail);
      if (!types.length) continue;
      const { id, points, branch } = rail;
      const crossings = this.crossings.filter(c => c.railId === id);
      const loop = roundTrip(points);
      const fork = branch ? points.findIndex(p => distance(p, branch[0]) < epsilon) : -1;
      const trunk = fork < 0 ? Infinity : points.slice(1, fork + 1)
        .reduce((sum, p, i) => sum + distance(points[i], p), 0);
      // A single open line has no passing siding. Couple the two sets for
      // push-pull operation, shortening each by one wagon at a close switch.
      const coupled = !loop && types.length === 2;
      const size = coupled && (trunk < 8.15 || crossings.length) ? 2 : 3;
      const count = coupled ? size * 2 : size, tail = spacing * (count - 1);
      const paths = [route(points, stations, crossings, tail)];
      if (fork > 0) paths.push(route([...points.slice(0, fork), ...branch], stations, crossings, tail, trunk));
      const key = JSON.stringify([points, branch, types, size, rail.start, rail.onSpur]);
      const runs = [];
      for (let i = 0; i < (coupled ? 1 : types.length); i++) {
        const runId = i ? id + ':' + i : id;
        const old = previous.get(runId);
        const path = rail.onSpur && paths.length > 1 ? 1 : 0;
        const { length, home, end } = paths[path];
        const start = rail.start == null ? home : length * rail.start + tail / 2;
        const train = old?.key === key ? old : {
          id: runId, railId: id, variant: types[i], key, cars: Array.from({ length: count }, () => ({})),
          at: loop ? wrap(start + (types.length - 1 - i) * length / 2, length) : clamp(start, home, end),
          speed: 0, direction: 1, path, wait: 1,
          cruise: !coupled && types[i] === 1 ? 3.1 : 2.45, tail, coupled,
        };
        train.paths = paths;
        position(train);
        runs.push(train);
        this.runs.push(train);
        if (coupled) {
          for (const [j, variant] of types.entries()) {
            const cars = train.cars.slice(j * size, (j + 1) * size);
            this.trains.push({ id: j ? id + ':' + j : id, railId: id, variant, cars: j ? cars.reverse() : cars });
          }
        } else this.trains.push(train);
        // A loop may start over a road. Reserve that crossing before road
        // vehicles are spawned, never lowering an arm through a moving car.
        for (const gate of paths[train.path].gates)
          if (overRoad(train, gate)) this.barriers.set(gate.id, 1);
      }
      if (runs.length === 2) {
        runs[0].ahead = this.runs.length - 1;
        runs[1].ahead = this.runs.length - 2;
      }
    }
    this.step(0, [], this.time);
  }

  // The warning light switches on before the arms descend. Vehicles that
  // have already passed the stop line can leave before the train is released.
  step(dt, cars = [], time = this.time + dt) {
    if (!(dt >= 0) || !Number.isFinite(dt)) return;
    this.time = time;
    this.closed.clear();
    if (!this.runs.length) {
      for (const c of this.crossings) this.barriers.set(c.id, 0);
      return;
    }
    for (const train of this.runs) {
      for (const gate of train.paths[train.path].gates) {
        const approach = gateDistance(train, gate);
        if (overRoad(train, gate) || (!train.wait && approach >= -epsilon && approach < 3.7))
          this.closed.add(gate.id);
      }
    }
    for (const crossing of this.crossings) {
      const id = crossing.id;
      const clear = this.closed.has(id) && !cars.some(car => within(crossing, car));
      const arm = clamp(this.barriers.get(id) + (clear ? dt : -dt) / 0.8, 0, 1);
      this.barriers.set(id, arm);
      if (arm > 0) this.closed.add(id);
    }
    if (dt > 0) for (const train of this.runs) advance(train, dt, this.barriers, this.runs[train.ahead]);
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
