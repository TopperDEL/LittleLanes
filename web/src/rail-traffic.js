import { clamp, distance, point, project } from './map.js';
import { CARGO_REACH, openSites } from './logistics.js';
import { railCrossings, railTrains } from './rail.js';
import { runningLines } from './rail-network.js';
import { closest, roundTrip } from './rail-stroke.js';

const spacing = 1.35, buffer = 0.75, brake = 3.2;
const wrap = (s, length) => s - Math.floor(s / length) * length;
const stopLine = 1.65 + 0.57; // Longest road vehicle's front overhang.
const epsilon = 1e-7;

const tail = spacing * 2;
const dwell = [3, 4];
const platform = o => [o.variant, o.x, o.z].join('/');

function along(segments, p) {
  let gap = Infinity, at;
  for (const { a, b, start } of segments) {
    const q = project(p, a, b), d = distance(p, q);
    if (d < gap) {
      at = start + distance(a, q);
      gap = d;
    }
  }
  return { gap, at };
}

function route(points, stations, crossings, loop = false) {
  const home = buffer + tail;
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
  for (const { station, foot } of stations) {
    const hit = along(segments, foot);
    if (hit.gap > epsilon) continue;
    // Put the middle carriage alongside the platform in both directions.
    const centre = hit.at + tail / 2;
    const at = loop ? wrap(centre, length) : clamp(centre, home, end);
    stops.push({ station, at, id: platform(station) });
  }
  const gates = [];
  for (const crossing of crossings) {
    const { dx, dz, rx, rz, half, id } = crossing;
    const { gap, at } = along(segments, crossing);
    if (gap > epsilon) continue;
    // train.at always marks the car furthest along the path, even when
    // that car is the last coach. Include the entire train in both directions.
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
  const path = train.paths[train.path], dir = train.direction;
  // The locomotive changes ends at a buffer. Keep the centre at the same
  // point on the track so the platform, gate and carriage positions agree.
  const engine = dir > 0 ? train.at : train.at - train.tail;
  const front = {}, rear = {};
  for (let i = 0; i < train.cars.length; i++) {
    const car = train.cars[i], s = engine - dir * spacing * i;
    // The line between the wheelsets keeps the nose turning smoothly over
    // joins in a drawn curve, including on the return journey.
    sample(path, s, car);
    sample(path, s + dir * 0.52, front);
    sample(path, s - dir * 0.52, rear);
    const yaw = Math.atan2(front.x - rear.x, front.z - rear.z);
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

// On a two-station line the first pickup otherwise fixes the direction
// forever. A construction order identifies the loading end of the line.
// Count each platform only once even when several branches run past it.
function pickups(paths, sites) {
  if (!sites.length) return [];
  const stations = new Map();
  for (const path of paths) for (const { id, station } of path.stops) {
    if (station.variant === 5) stations.set(id, station);
  }
  if (stations.size !== 2) return [];
  const [a, b] = stations.values(), orders = [];
  // Only the pickup needs to be in reach. A truck can cover the last
  // stretch between the second platform and the construction site.
  for (const site of sites) {
    const da = distance(site.supply, a), db = distance(site.supply, b);
    if (Math.min(da, db) <= CARGO_REACH) orders.push({ site, id: platform(da <= db ? a : b) });
  }
  return orders;
}

function serves(train, stop) {
  if (train.variant === 0) return stop.station.variant === 2;
  if (stop.station.variant !== 5) return false;
  if (train.loaded) return train.cargoFrom.id !== stop.id;
  const pickup = train.pickups.find(order => !(order.site.level >= 3));
  return !pickup || pickup.id === stop.id;
}

function arrive(train, stop) {
  train.wait = dwell[train.variant];
  train.visit = { station: stop.station, progress: 0, loading: !train.loaded };
}

function advance(train, dt, barriers, ahead) {
  if (train.wait > 0) {
    train.wait = Math.max(0, train.wait - dt);
    const visit = train.visit;
    if (visit) {
      visit.progress = 1 - train.wait / dwell[train.variant];
      if (!train.wait) {
        if (train.variant === 0) train.passengers = 3;
        else {
          train.loaded = visit.loading;
          const at = point(visit.station.x, visit.station.z);
          if (train.loaded) train.cargoFrom = { id: platform(visit.station), at };
          else {
            train.lastDelivery = { from: train.cargoFrom.at, to: at };
            train.cargoFrom = null;
            train.deliveries++;
          }
        }
        train.visit = null;
      }
    }
    return;
  }
  const path = train.paths[train.path], dir = train.direction;
  const end = path.loop ? Infinity : dir > 0 ? path.end - train.at : train.at - path.home;
  let target = end, stop;
  for (const candidate of path.stops) {
    if (!serves(train, candidate)) continue;
    const gap = path.loop ? wrap(candidate.at - train.at, path.length) : (candidate.at - train.at) * dir;
    if (gap > epsilon && gap <= target) {
      stop = candidate;
      target = gap;
    }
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
    if (stop) arrive(train, stop);
    else train.wait = 1.8;
    if (target === end) {
      train.direction *= -1;
      train.path = dir > 0 ? path.atEnd : path.atHome;
      const next = train.paths[train.path];
      train.at = dir > 0 ? next.end : next.home;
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

// A saved drop fraction belongs to the original stroke. Locate that
// physical point on the new itinerary, whichever direction it runs.
function departure(rail, paths) {
  if (rail.start == null) return { path: 0, at: paths[0].home };
  const points = rail.onSpur ? [
    ...rail.points.slice(0, rail.points.findIndex(p => distance(p, rail.branch[0]) < epsilon)), ...rail.branch,
  ] : rail.points;
  const original = route(points, [], []), drop = {};
  sample(original, rail.start * original.length, drop);
  let best = { gap: Infinity };
  for (const [path, { segments }] of paths.entries()) {
    const hit = along(segments, drop);
    if (hit.gap < best.gap) best = { gap: hit.gap, path, at: hit.at + tail / 2 };
  }
  return best;
}

// Cycling through incident routes at each terminal traverses the whole
// shuttle tree in both directions. A circuit has no reversing points.
function linkBuffers(paths) {
  // Multiple excursions around a mesh can also end at the same
  // junction. Alternate them only at their shared departure point.
  const commonHome = paths.every(path => path.segments[0].a === paths[0].segments[0].a);
  const terminals = new Map();
  for (const [i, path] of paths.entries()) {
    const { segments } = path;
    path.atHome = path.atEnd = i;
    for (const [node, side] of [[segments[0].a, 'atHome'], [segments.at(-1).b, 'atEnd']]) {
      if (side === 'atEnd' && commonHome) continue;
      const prev = terminals.get(node);
      if (prev?.side === side) {
        path[side] = paths[prev.i][side];
        paths[prev.i][side] = i;
      }
      terminals.set(node, { i, side });
    }
  }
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
    if (!town.rails?.some(r => railTrains(r).length)) return this.step(0);
    const stations = [];
    for (const station of town.items ?? []) {
      if (station.type !== 'rail' || ![2, 5].includes(station.variant)) continue;
      const hit = closest(town, station);
      if (hit.d < 3.5) stations.push({ station, foot: hit.at });
    }
    const lines = runningLines(town), plans = new Map(), sites = town.items ? openSites(town) : [];
    for (const rail of town.rails) {
      const types = railTrains(rail);
      if (!types.length) continue;
      const { id } = rail, routes = lines.get(rail);
      if (!plans.has(routes)) {
        const paths = routes.map(points => route(points, stations, this.crossings,
          routes.length === 1 && roundTrip(points))).filter(path => path.length > path.home + buffer);
        linkBuffers(paths);
        plans.set(routes, { paths, pickups: pickups(paths, sites), key: JSON.stringify(routes) });
      }
      const { paths, pickups: orders, key: geometry } = plans.get(routes);
      if (!paths.length) continue;
      const key = JSON.stringify([types, rail.start, rail.onSpur]) + geometry;
      const { path, at } = departure(rail, paths);
      const { length, home, end, loop } = paths[path];
      for (const [i, variant] of types.entries()) {
        const runId = i ? id + ':' + i : id;
        const old = previous.get(runId);
        // A train dropped at a buffer should already face the line.
        // Start a sibling towards it from the more distant buffer.
        const first = types.length === 2 && !i;
        const nearHome = at < (home + end) / 2;
        const towardHome = !loop && (types.length === 1 ? at >= end : first ? nearHome : !nearHome);
        const start = first ? (towardHome ? end : home) : at;
        const train = old?.key === key ? old : {
          id: runId, railId: id, variant, key, cars: [{}, {}, {}],
          at: loop ? wrap(at + (types.length - 1 - i) * length / 2, length) :
            clamp(start, home, end),
          speed: 0, direction: towardHome ? -1 : 1, path, wait: 1,
          cruise: variant ? 3.1 : 2.45, tail, passengers: 0, loaded: false, deliveries: 0,
        };
        train.paths = paths;
        train.pickups = orders;
        const active = paths[train.path];
        if (train.visit) {
          const stop = active.stops.find(s => s.id === platform(train.visit.station));
          if (stop && serves(train, stop)) train.visit.station = stop.station;
          else { train.visit = null; train.wait = 0; }
        } else if (old !== train) {
          const stop = active.stops.find(s => Math.abs(s.at - train.at) < epsilon && serves(train, s));
          if (stop) arrive(train, stop);
        }
        position(train);
        this.trains.push(train);
        // Reserve an occupied crossing before road vehicles are spawned.
        for (const gate of active.gates) if (overRoad(train, gate)) this.barriers.set(gate.id, 1);
      }
      // Only a continuous circuit queues trains. Shuttles run independently
      // and can pass each other, including on a single-track branch.
      if (loop && types.length === 2) {
        this.trains.at(-2).ahead = this.trains.length - 1;
        this.trains.at(-1).ahead = this.trains.length - 2;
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
    if (!this.trains.length) {
      for (const c of this.crossings) this.barriers.set(c.id, 0);
      return;
    }
    for (const train of this.trains) {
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
    if (dt > 0) for (const train of this.trains) advance(train, dt, this.barriers, this.trains[train.ahead]);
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
