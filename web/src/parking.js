import { blocked, clamp, distance, profile, roadWidth, streetOverlaps, validPoint } from './map.js';
import { cableBlocks } from './cable.js';
import { fenceBlocks } from './fences.js';
import { ferryBlocks } from './ferry.js';
import { railBlocks } from './rail.js';
import { waterBlocks, waterCrosses } from './water.js';

const radius = 2.45;
const ground = 0.035, levels = [1.32, 2.64], liftZ = 0.4, stallZ = -1.06;
export const parkingLayout = { ground, levels, liftZ, stallZ };
const ease = t => t * t * (3 - 2 * t);

// Attach to the painted cap, so widening a road or resizing the world can
// recompute the same site from its stable node rather than a saved offset.
export function parkingAt(town, node) {
  const edges = town.edges.filter(e => e.a === node || e.b === node);
  const edge = edges[0];
  if (edges.length !== 1 || edge.structure || profile(edge).direction !== 'both' ||
      town.ferries?.some(f => f.a === node || f.b === node)) return null;
  const end = town.nodes.find(n => n.id === node);
  const next = town.nodes.find(n => n.id === (edge.a === node ? edge.b : edge.a));
  if (!end || !next || !(distance(end, next) > 0.001)) return null;
  const yaw = Math.atan2(next.x - end.x, next.z - end.z);
  const d = radius + roadWidth(edge) / 2;
  return { type: 'parking', variant: 0, node, yaw,
    x: end.x - d * Math.sin(yaw), z: end.z - d * Math.cos(yaw) };
}

function clear(town, site) {
  const road = town.nodes.find(n => n.id === site.node);
  return !waterBlocks(town, site) && !waterCrosses(town, site, road, 0.93) &&
    !blocked(site, town.items.filter(o => o !== site)) && !streetOverlaps(town, site) &&
    !fenceBlocks(town, site) && !railBlocks(town, site) && !cableBlocks(town, site) && !ferryBlocks(town, site);
}

export function planParking(town, p) {
  if (town.items.length >= 200) return 'Für das Parkhaus brauchst du einen freien Platz.';
  let best, closest = Infinity;
  if (p && validPoint(p)) for (const n of town.nodes) {
    const d = distance(n, p);
    if (d > 2 * radius + roadWidth({ lanes: 3 }) / 2) continue;
    const site = parkingAt(town, n.id);
    if (!site) continue;
    const gap = Math.min(d, distance(site, p));
    if (gap < closest && (d < distance(n, site) - radius + 0.8 || distance(site, p) < radius)) {
      best = site;
      closest = gap;
    }
  }
  if (!best) return 'Wähle ein freies Straßenende mit Verkehr in beide Richtungen.';
  if (!clear(town, best)) return 'Halte den Platz hinter dem Straßenende und die Zufahrt frei.';
  return { ...best, id: town.serial };
}

export function addParking(town, p) {
  const plan = planParking(town, p);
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
      if (item.node !== undefined) return false;
      continue;
    }
    const { id, node, yaw } = item;
    if (item.variant !== 0 || !Number.isSafeInteger(id) || id < 1 || id >= town.serial || ids.has(id) ||
        !Number.isSafeInteger(node) || ends.has(node) || !Number.isFinite(yaw) || !validPoint(item)) return false;
    const expected = parkingAt(town, node);
    if (!expected || distance(expected, item) > 1e-6 ||
        Math.abs(expected.yaw - yaw) > 1e-6 || !clear(town, item)) return false;
    ids.add(id);
    ends.add(node);
  }
  return true;
}

function move(lot, driver, x, z, yaw, height) {
  const { item, sin, cos } = lot;
  Object.assign(driver.pose, {
    x: item.x + x * cos + z * sin, z: item.z - x * sin + z * cos, yaw: item.yaw + yaw,
    height: height - 0.014, pitch: 0, hidden: false,
  });
}

// +Z faces the street. Stay on the correct side through the gate, then
// steer to the centre of the lift. Exiting cars use the ungated lane.
function driveway(lot, progress, entering) {
  const z = lot.reach + (liftZ - lot.reach) * progress;
  const t = clamp((z - liftZ) / 1.05, 0, 1);
  const offset = (entering ? 1 : -1) * lot.entry.side;
  const yaw = Math.atan(offset * 6 * t * (1 - t) / 1.05) + (entering ? Math.PI : 0);
  move(lot, lot.driver, offset * ease(t), z, yaw, ground + (0.014 - ground) * t);
}

function phase(lot, name, duration) {
  lot.phase = name;
  lot.elapsed = 0;
  lot.duration = duration;
}

function reset(lot) {
  lot.driver = null;
  const { lift, turn, gate } = lot.pose;
  lot.start = { lift, turn, gate };
  phase(lot, 'reset', Math.max(0.45, lift));
}

function turning(lot, drivers) {
  return lot.entry.count > 1 && drivers.some(d => d.occupied[1].uTurn === lot.entry.to);
}

function choose(lot, traffic) {
  // Retrieve the oldest due vehicle first, even with a full entrance queue.
  const due = lot.slots.reduce((first, slot, i) => slot && slot.until <= lot.time &&
    (first < 0 || slot.until < lot.slots[first].until) ? i : first, -1);
  if (due >= 0) {
    lot.index = due;
    lot.driver = lot.slots[due].driver;
    phase(lot, 'fetch', levels[due]);
    return;
  }
  const empty = lot.slots.indexOf(null);
  if (empty < 0 || turning(lot, traffic.drivers)) return;
  const driver = traffic.drivers.find(d => d.path.road === lot.entry && d.path.at >= d.path.limit &&
    !d.holdTicks && d.pose.parking == null);
  if (!driver) return;
  lot.index = empty;
  lot.driver = driver;
  driver.speed = 0;
  driver.pose.parking = lot.item.id;
  driver.ramp = lot.entry.to;
  phase(lot, 'open', 0.45);
}

function step(lot, dt, traffic) {
  lot.time += dt;
  if (lot.phase === 'idle') return choose(lot, traffic);
  lot.elapsed += dt;
  const { driver, pose, index } = lot, level = levels[index];
  const t = ease(Math.min(1, lot.elapsed / lot.duration));
  switch (lot.phase) {
    case 'open':
      pose.gate = t;
      if (t === 1) phase(lot, 'enter', lot.reach / 1.95);
      break;
    case 'enter':
      driveway(lot, t, true);
      if (t === 1) {
        driver.ramp = false;
        phase(lot, 'raise', level + 0.6);
      }
      break;
    case 'raise':
      pose.gate = 1 - ease(Math.min(1, lot.elapsed / 0.45));
      pose.lift = ground + (level - ground) * t;
      pose.turn = -Math.PI * t;
      move(lot, driver, 0, liftZ, Math.PI + pose.turn, pose.lift);
      if (t === 1) phase(lot, 'park', 1.2);
      break;
    case 'park':
      move(lot, driver, 0, liftZ + (stallZ - liftZ) * t, 0, level);
      if (t === 1) {
        lot.slots[index] = { driver, until: lot.time + 14 };
        pose.slots[index] = driver.pose.id;
        reset(lot);
      }
      break;
    case 'reset':
      pose.lift = ground + (lot.start.lift - ground) * (1 - t);
      pose.turn = lot.start.turn * (1 - t);
      pose.gate = lot.start.gate * (1 - t);
      if (t === 1) lot.phase = 'idle';
      break;
    case 'fetch':
      pose.lift = ground + (level - ground) * t;
      if (t === 1) phase(lot, 'retrieve', 1.2);
      break;
    case 'retrieve':
      move(lot, driver, 0, stallZ + (liftZ - stallZ) * t, 0, level);
      if (t === 1) {
        pose.slots[index] = lot.slots[index] = null;
        phase(lot, 'lower', level);
      }
      break;
    case 'lower':
      pose.lift = ground + (level - ground) * (1 - t);
      move(lot, driver, 0, liftZ, 0, pose.lift);
      if (t === 1) phase(lot, 'wait', 0.2);
      break;
    case 'wait':
      if (t < 1 || turning(lot, traffic.drivers)) break;
      // Reserve the first outgoing lane before rolling off the platform.
      if (!traffic.enter(driver, lot.exit, 0)) {
        lot.elapsed = 0;
        break;
      }
      driver.speed = 0;
      driver.ramp = lot.entry.to;
      driveway(lot, 1, false);
      phase(lot, 'leave', lot.reach / 1.95);
      break;
    case 'leave':
      driveway(lot, 1 - t, false);
      if (t === 1) {
        delete driver.pose.parking;
        driver.ramp = false;
        lot.driver = null;
        lot.phase = 'idle';
      }
      break;
  }
}

export class ParkingTraffic {
  constructor(town, roads) {
    this.lots = [];
    this.poses = [];
    for (const item of town.items ?? []) {
      if (item.type !== 'parking' || item.variant !== 0) continue;
      const entry = roads.find(r => r.to.id === item.node && r.lane === 0);
      const exit = roads.find(r => r.from.id === item.node && r.lane === 0);
      if (!entry || !exit || entry.port != null) continue;
      entry.next = [];
      entry.port = 0;
      const pose = { id: item.id, lift: ground, turn: 0, gate: 0, slots: [null, null] };
      this.lots.push({ item, entry, exit, pose, sin: Math.sin(item.yaw), cos: Math.cos(item.yaw),
        phase: 'idle', reach: distance(item, entry.to), slots: [null, null], time: 0 });
      this.poses.push(pose);
    }
  }

  remove(driver) {
    for (const lot of this.lots) {
      if (lot.item.id !== driver.pose.parking) continue;
      for (const [i, slot] of lot.slots.entries()) {
        if (slot?.driver === driver) lot.slots[i] = lot.pose.slots[i] = null;
      }
      if (lot.driver === driver) reset(lot);
      delete driver.pose.parking;
      driver.ramp = false;
    }
  }

  step(dt, traffic) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    for (const lot of this.lots) step(lot, dt, traffic);
  }
}
