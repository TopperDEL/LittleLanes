import { clamp, distance, nearest, profile, project, roadWidth, validPoint } from './map.js';
import { across, along } from './lane-change.js';

const radius = 2.45, apron = 1.65;
const ground = 0.035, levels = [ground, 1.17], stallZ = -1.17;
const stallX = [-1.26, -0.42, 0.42, 1.26], rampStart = 1.28, rampEnd = -0.46;
export const parkingLayout = { ground, levels, stallZ, stallX, rampStart, rampEnd, apron };
export const isParkingLot = item => item?.type === 'parking' && (item.variant === 0 || item.variant === 3);

// A constant grade with a short, progressively rounded shoulder at each end.
// The asphalt mesh and the two axles sample this same profile.
export function rampHeight(z) {
  const length = rampStart - rampEnd, shoulder = 0.29;
  const t = clamp(rampStart - z, 0, length);
  const rise = t < shoulder ? t * t / (2 * shoulder) :
    t > length - shoulder ? length - shoulder - (length - t) ** 2 / (2 * shoulder) : t - shoulder / 2;
  return ground + (levels[1] - ground) * rise / (length - shoulder);
}

function site(at, edge, yaw, variant) {
  const d = radius + roadWidth(edge) / 2;
  return { type: 'parking', variant, yaw,
    x: at.x - d * Math.sin(yaw), z: at.z - d * Math.cos(yaw) };
}

// End lots in older saves attach to a node. Side lots store the point on
// the centreline, so splitting a street need not change its parking spaces.
function cap(town, node, variant) {
  const edges = town.edges.filter(e => e.a === node || e.b === node);
  const edge = edges[0];
  if (edges.length !== 1 || edge.structure || profile(edge).direction !== 'both' ||
      town.ferries?.some(f => f.a === node || f.b === node)) return null;
  const end = town.nodes.find(n => n.id === node);
  const next = town.nodes.find(n => n.id === (edge.a === node ? edge.b : edge.a));
  if (!end || !next || !(distance(end, next) > 0.001)) return null;
  return { ...site(end, edge, Math.atan2(next.x - end.x, next.z - end.z), variant), node };
}

function roadside({ a, b, edge, at }, variant, towardX, towardZ) {
  // +Z is the front of the lot. Choose the perpendicular facing the street
  // regardless of the order in which the player drew its two endpoints.
  const x = b.z - a.z, z = a.x - b.x;
  const side = x * towardX + z * towardZ < 0 ? -1 : 1;
  return { ...site(at, edge, Math.atan2(side * x || 0, side * z || 0), variant), curb: at };
}

export function parkingAt(town, item) {
  if (typeof item === 'number') return cap(town, item, 0);
  if (!isParkingLot(item)) return null;
  if (!item.curb) return cap(town, item.node, item.variant);
  const hit = nearest(town, item.curb, true);
  if (!hit.edge || hit.edge.structure || hit.d > 1e-6) return null;
  return roadside(hit, item.variant, Math.sin(item.yaw), Math.cos(item.yaw));
}

export function planParking(town, p, variant = 0) {
  if (town.items.length >= 200) return 'Für die Parkplätze brauchst du einen freien Platz.';
  if (variant !== 0 && variant !== 3) return 'Unbekannter Parkplatz.';
  let best, closest = Infinity;
  if (p && validPoint(p)) {
    const nodes = new Map(town.nodes.map(n => [n.id, n]));
    const degree = new Map();
    for (const { a, b } of town.edges) for (const id of [a, b]) degree.set(id, (degree.get(id) ?? 0) + 1);
    for (const n of town.nodes) {
      const d = distance(n, p);
      if (d > 2 * radius + roadWidth({ lanes: 3 }) / 2) continue;
      if (town.items.some(o => isParkingLot(o) && o.node === n.id)) continue;
      const lot = cap(town, n.id, variant);
      if (!lot) continue;
      const gap = Math.min(d, distance(lot, p));
      if (gap < closest && (d < distance(n, lot) - radius + 0.8 || distance(lot, p) < radius)) {
        best = lot;
        closest = gap;
      }
    }
    for (const edge of town.edges) {
      if (edge.structure) continue;
      const a = nodes.get(edge.a), b = nodes.get(edge.b), at = project(p, a, b);
      const half = roadWidth(edge) / 2;
      if (distance(p, at) > half + radius * 2) continue;
      // Leave space on either side of the driveway to turn in. A series
      // of short freehand segments can still carry a lot on the bend.
      const length = distance(a, b), near = Math.min(length / 2, 2.7);
      const d = distance(a, at);
      if (length < 0.001) continue;
      if (d < 1e-6 || d > length - 1e-6) {
        const beyond = ((p.x - at.x) * (b.x - a.x) + (p.z - at.z) * (b.z - a.z)) / length;
        if (Math.abs(beyond) > 0.1 || distance(p, at) < half)
          continue;
      }
      const margin = id => degree.get(id) === 2 ? 0.00001 : near;
      const t = clamp(d, margin(edge.a), length - margin(edge.b)) / length;
      at.x = a.x + (b.x - a.x) * t;
      at.z = a.z + (b.z - a.z) * t;
      const lot = roadside({ a, b, edge, at }, variant, at.x - p.x, at.z - p.z);
      const gap = Math.min(distance(at, p), distance(lot, p));
      if (gap >= closest) continue;
      best = lot;
      closest = gap;
    }
  }
  if (!best) return 'Setze die Parkplätze an den Rand einer Straße oder an ein freies Straßenende.';
  if (town.items.some(o => isParkingLot(o) && distance(o, best) < 3.6))
    return 'Lass etwas mehr Platz zur nächsten Parkfläche.';
  return { ...best, id: town.serial };
}

export function addParking(town, p, variant = 0) {
  const plan = planParking(town, p, variant);
  if (typeof plan === 'string') return plan;
  town.items.push(plan);
  town.serial++;
  return '';
}

export function validParking(town) {
  const ids = new Set(), ends = new Set();
  for (const item of town.items) {
    if (item.type !== 'parking') continue;
    if (item.variant === 1 || item.variant === 2) {
      if (item.node !== undefined || item.curb !== undefined) return false;
      continue;
    }
    const { id, node, yaw, curb } = item;
    if (!isParkingLot(item) || !Number.isSafeInteger(id) || id < 1 || id >= town.serial || ids.has(id) ||
        !Number.isFinite(yaw) || !validPoint(item)) return false;
    if (curb !== undefined) {
      if (node !== undefined || !curb || !validPoint(curb)) return false;
    } else {
      if (!Number.isSafeInteger(node) || ends.has(node)) return false;
      ends.add(node);
    }
    const expected = parkingAt(town, item);
    if (!expected || distance(expected, item) > 1e-6 || Math.abs(expected.yaw - yaw) > 1e-6) return false;
    ids.add(id);
  }
  return true;
}

const ease = t => t * t * (3 - 2 * t);

function move(lot, x, z, yaw, height, pitch = 0) {
  const { item, sin, cos } = lot;
  Object.assign(lot.driver.pose, {
    x: item.x + x * cos + z * sin, z: item.z - x * sin + z * cos, yaw: item.yaw + yaw,
    height: height - 0.014, pitch, hidden: false,
  });
}

function intoBay(lot, t) {
  const x = stallX[lot.index], z = apron + (stallZ - apron) * t;
  const raised = lot.item.variant === 0 && x > 0;
  const front = raised ? rampHeight(z - 0.34) : ground;
  const back = raised ? rampHeight(z + 0.34) : ground;
  move(lot, x, z, Math.PI, (front + back) / 2, Math.atan2(back - front, 0.68));
}

const apronHeight = z => ground + (0.014 - ground) * clamp((z - apron) / (radius - apron), 0, 1);

// The first and last control arms align with the driving lanes. At a curb
// the same arc is travelled in reverse when backing into a gap in traffic.
function curve(lot, t, x0, z0, x1, z1, x2, z2, x3, z3) {
  const u = 1 - t;
  const axis = (a, b, c, d) => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
  const tangent = (a, b, c, d) => u * u * (b - a) + 2 * u * t * (c - b) + t * t * (d - c);
  const x = axis(x0, x1, x2, x3), z = axis(z0, z1, z2, z3);
  const yaw = Math.atan2(tangent(x0, x1, x2, x3), tangent(z0, z1, z2, z3));
  move(lot, x, z, yaw, apronHeight(z));
}

function driveway(lot, t) {
  const x = stallX[lot.index], z = lot.reach;
  if (lot.item.curb) {
    const p = lot.driver.occupied[1];
    const start = (p.x - lot.item.x) * lot.cos - (p.z - lot.item.z) * lot.sin;
    const depth = (p.x - lot.item.x) * lot.sin + (p.z - lot.item.z) * lot.cos;
    curve(lot, t, start, depth, start + (p.dx * lot.cos - p.dz * lot.sin) * 0.75,
      depth + (p.dx * lot.sin + p.dz * lot.cos) * 0.75, x, apron + 0.82, x, apron);
  } else {
    const start = lot.entry.side;
    curve(lot, t, start, z, start, z - 0.9, x, apron + 0.75, x, apron);
  }
}

// A road-end departure needs a three-point turn. Reverse out with steering
// lock, then pull forward along the outbound lane, clear of the waiting line.
function leaveEnd(lot, t) {
  const x = stallX[lot.index], end = -lot.exit.side, side = Math.sign(x);
  const outer = Math.abs(x) > 1, start = outer ? 0.26 : 0;
  const lane = side * lot.entry.side, z = apron + (outer ? 0.44 : 0), radius = 0.32;
  if (t < start) {
    // Draw the outer bays back into the narrower two-lane throat.
    curve(lot, 1 - ease(t / start), lane, z, lane, z - 0.21, x, apron + 0.21, x, apron);
    return;
  }
  const u = (t - start) / (1 - start);
  if (u <= 0.35) {
    const angle = ease(u / 0.35) * Math.PI / 2;
    const at = z + radius * Math.sin(angle);
    move(lot, lane + side * radius * (1 - Math.cos(angle)), at, Math.PI + side * angle, apronHeight(at));
  } else {
    curve(lot, ease((u - 0.35) / 0.65), lane + side * radius, z + radius,
      (lane + end) / 2, z + radius, end, z + radius + 0.06, end, lot.reach);
  }
}

function phase(lot, name, duration) {
  lot.phase = name;
  lot.elapsed = 0;
  lot.duration = duration;
}

function idle(lot) {
  lot.driver = null;
  lot.pose.reserved = null;
  lot.phase = 'idle';
}

function turning(lot, drivers) {
  return !lot.item.curb && lot.entry.count > 1 && drivers.some(d => d.occupied[1].uTurn === lot.entry.to);
}

function clearTurn(lot, driver, drivers) {
  return !drivers.some(other => {
    if (other === driver || other.pose.ferry != null || (other.pose.parking != null && !other.ramp)) return false;
    const p = driver.occupied[1], q = other.occupied[1];
    const ahead = along(p, q, lot.entry);
    return ahead > 0 && ahead < 2.85 && Math.abs(across(p, q, lot.entry)) < 0.66;
  });
}

function choose(lot, traffic) {
  const due = lot.slots.reduce((first, slot, i) => slot && slot.until <= lot.time &&
    (first < 0 || slot.until < lot.slots[first].until) ? i : first, -1);
  if (due >= 0) {
    const slot = lot.slots[due];
    lot.index = due;
    lot.driver = slot.driver;
    lot.pose.slots[due] = lot.slots[due] = null;
    phase(lot, 'reverse', 2.4);
    return;
  }
  if (!lot.slots.includes(null) || turning(lot, traffic.drivers)) return;
  for (const driver of traffic.drivers) {
    const { pose, path } = driver;
    if (pose.parking != null || pose.ferry != null || pose.breakdown || driver.holdTicks || driver.accident) continue;
    if (lot.item.curb) {
      // Keep through traffic and dispatched vehicles on their route. Only
      // an uncommitted car in the adjacent lane can make the near-side turn.
      const p = driver.occupied[1];
      if (!lot.approach.has(p.road) || p.uTurn || driver.pass || path.route || path.getaway || pose.chasing ||
          driver.yieldTo?.pass || driver.parkedUntil > traffic.time || p.dx * lot.entry.dx + p.dz * lot.entry.dz < 0.95)
        continue;
      const at = along(lot.entry.start, p, lot.entry);
      lot.index = lot.turns.findIndex((mark, i) => !lot.slots[i] && Math.abs(mark - at) < 0.04);
      if (lot.index < 0 || !clearTurn(lot, driver, traffic.drivers)) continue;
    } else {
      if (path.road !== lot.entry || path.at < path.limit) continue;
      lot.index = [2, 1, 3, 0].find(i => !lot.slots[i]);
    }
    lot.driver = driver;
    lot.pose.reserved = lot.index;
    driver.speed = 0;
    pose.parking = lot.item.id;
    driver.ramp = lot.item.curb ? true : lot.entry.to;
    if (lot.item.curb) driver.parkingSignal = lot.direction;
    phase(lot, 'enter', lot.item.curb ? 1.55 : lot.reach / 1.95);
    return;
  }
}

function step(lot, dt, traffic) {
  lot.time += dt;
  if (lot.phase === 'idle') return choose(lot, traffic);
  lot.elapsed += dt;
  const { driver, pose, index } = lot;
  const t = Math.min(1, lot.elapsed / lot.duration);
  switch (lot.phase) {
    case 'enter':
      driveway(lot, ease(t));
      if (t === 1) {
        driver.ramp = false;
        delete driver.parkingSignal;
        phase(lot, 'park', 2.1);
      }
      break;
    case 'park':
      intoBay(lot, ease(t));
      if (t === 1) {
        lot.slots[index] = { driver, until: lot.time + 14 };
        pose.slots[index] = driver.pose.id;
        idle(lot);
      }
      break;
    case 'reverse':
      intoBay(lot, 1 - ease(t));
      if (t === 1) {
        if (lot.item.curb) driver.parkingSignal = -lot.direction;
        phase(lot, 'wait', 0.15);
      }
      break;
    case 'wait':
      if (t < 1 || turning(lot, traffic.drivers)) break;
      // Back out only after reserving a gap on the road, including the
      // part of the near lane swept by the front as the wheels turn.
      if (lot.item.curb ? !clearTurn(lot, driver, traffic.drivers) || !traffic.resume(driver)
        : !traffic.enter(driver, lot.exit, 0)) {
        lot.elapsed = 0;
        break;
      }
      driver.speed = 0;
      driver.ramp = lot.item.curb ? true : lot.entry.to;
      intoBay(lot, 0);
      phase(lot, 'leave', lot.item.curb ? 1.8 : 1 + lot.reach / 1.95);
      break;
    case 'leave':
      if (lot.item.curb) driveway(lot, 1 - ease(t));
      else leaveEnd(lot, t);
      if (t === 1) {
        delete driver.pose.parking;
        delete driver.parkingSignal;
        driver.ramp = false;
        driver.parkedUntil = traffic.time + 4;
        idle(lot);
      }
      break;
  }
}

export class ParkingTraffic {
  constructor(town, roads) {
    this.lots = [];
    this.poses = [];
    for (const item of town.items ?? []) {
      if (!isParkingLot(item)) continue;
      const pose = { id: item.id, slots: stallX.map(() => null), reserved: null };
      const lot = { item, pose, sin: Math.sin(item.yaw), cos: Math.cos(item.yaw),
        phase: 'idle', slots: stallX.map(() => null), time: 0 };
      if (item.curb) {
        const { edge } = nearest(town, item.curb, true);
        let reach = Infinity;
        for (const road of roads) {
          if (road.edge !== edge) continue;
          const d = (road.start.x - item.x) * lot.sin + (road.start.z - item.z) * lot.cos;
          if (d >= reach) continue;
          reach = d;
          lot.entry = lot.exit = road;
        }
        if (!lot.entry) continue;
        const road = lot.entry;
        lot.reach = reach;
        lot.center = along(road.start, item.curb, road);
        lot.direction = Math.sign(road.dx * lot.cos - road.dz * lot.sin);
        lot.turns = stallX.map(x => lot.center + lot.direction * x - 1.35);
        // A freehand street can consist of many short pieces. The turn
        // into a bay may begin on the same lane a few pieces upstream.
        lot.approach = new Set([road]);
        for (const lane of lot.approach) {
          if (lane.from.degree !== 2 || distance(lane.from, item.curb) > 3.2) continue;
          for (const prev of lane.from.arrivals)
            if (prev.next.includes(lane) && !prev.edge.structure && prev.dx * road.dx + prev.dz * road.dz > 0.95)
              lot.approach.add(prev);
        }
      } else {
        const entry = roads.find(r => r.to.id === item.node && r.lane === 0);
        const exit = roads.find(r => r.from.id === item.node && r.lane === 0);
        if (!entry || !exit || entry.port != null) continue;
        entry.next = [];
        entry.port = 0;
        Object.assign(lot, { entry, exit, reach: distance(item, entry.to) });
      }
      this.lots.push(lot);
      this.poses.push(pose);
    }
  }

  remove(driver) {
    for (const lot of this.lots) {
      if (lot.item.id !== driver.pose.parking) continue;
      for (const [i, slot] of lot.slots.entries()) {
        if (slot?.driver === driver) lot.slots[i] = lot.pose.slots[i] = null;
      }
      if (lot.driver === driver) idle(lot);
      delete driver.pose.parking;
      delete driver.parkingSignal;
      driver.ramp = false;
    }
  }

  step(dt, traffic) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    for (const lot of this.lots) step(lot, dt, traffic);
  }
}
