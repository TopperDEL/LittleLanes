import { clamp, distance } from './map.js';
import { ferryRoutes } from './ferry.js';

const deck = 0.18 - 0.014; // The car renderer already adds road clearance.
const ease = t => t * t * (3 - 2 * t);
const turn = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

// Only the innermost pair connects to the ramp. Other lanes retain their
// normal return path. End the incoming driver's path before it plans a U-turn.
function port(roads, id, berth) {
  const entry = roads.find(r => r.to.id === id && r.lane === 0);
  const exit = roads.find(r => r.from.id === id && r.lane === 0);
  if (!entry || !exit) return null;
  // Stop one car length before the pier. Even an angled ramp then has
  // room to merge back into the exit lane beside a waiting queue.
  const trim = Math.min(1.2, entry.length * .45);
  entry.length -= trim;
  exit.length -= trim;
  entry.end.x -= trim * entry.dx;
  entry.end.z -= trim * entry.dz;
  exit.start.x += trim * exit.dx;
  exit.start.z += trim * exit.dz;
  entry.next = [];
  entry.port = trim;
  exit.departure = trim;
  const shore = entry.to, length = distance(shore, berth);
  const dx = (berth.x - shore.x) / length, dz = (berth.z - shore.z) / length;
  return { entry, exit, trim, shore, length, dx, dz, duration: (length + trim) / 2.2 };
}

function sample(ship, s) {
  const part = ship.parts.find(p => s <= p.end) ?? ship.parts.at(-1);
  const t = clamp((s - part.start) / (part.end - part.start), 0, 1);
  return { x: part.a.x + t * (part.b.x - part.a.x), z: part.a.z + t * (part.b.z - part.a.z) };
}

// The double-ended ferry keeps its orientation on the return trip. A car
// faces its destination. Bow and stern follow the tangent across bends.
function sail(ship, progress) {
  const { boat, side, length, driver } = ship;
  const s = (side ? 1 - progress : progress) * length;
  const bow = sample(ship, s + 0.65), stern = sample(ship, s - 0.65);
  Object.assign(boat, sample(ship, s));
  boat.yaw = Math.atan2(bow.x - stern.x, bow.z - stern.z);
  if (driver) {
    Object.assign(driver.pose, { x: boat.x, z: boat.z, height: deck, pitch: 0,
      yaw: boat.yaw + (side ? Math.PI : 0) });
  }
}

function passenger(ship, driver) {
  ship.driver = driver;
  ship.boat.carId = driver?.pose.id ?? null;
  if (driver) {
    driver.pose.ferry = ship.boat.id;
    driver.speed = 0;
  }
}

// Keep the lane reservation while the vehicle crosses the ramp. At the
// road end use the lane tangent, then steer toward the centre of the deck.
function ramp(ship, t, loading) {
  const { driver, boat, side } = ship;
  const { entry, exit, trim, shore, length, dx, dz } = ship.ports[side];
  const road = loading ? entry : exit;
  const start = loading ? road.end : road.start;
  const yaw = Math.atan2(road.dx, road.dz);
  const departure = loading ? side : 1 - side;
  const target = boat.yaw + (departure ? Math.PI : 0);
  const across = Math.atan2(dx, dz) + (loading ? 0 : Math.PI);
  const travel = (loading ? t : 1 - t) * (length + trim);
  const s = travel - trim;
  const approach = Math.min(trim, .4);
  const merge = ease(clamp((s + approach) / (approach + 1.25), 0, 1));
  const align = ease(Math.max(0, 1 + s - length));
  const along = loading ? travel : -travel;
  const pose = driver.pose;
  pose.x = (1 - merge) * (start.x + along * road.dx) + merge * (shore.x + s * dx);
  pose.z = (1 - merge) * (start.z + along * road.dz) + merge * (shore.z + s * dz);
  const climb = clamp(s / (length - .65), 0, 1);
  pose.height = deck * climb;
  pose.pitch = (loading ? -1 : 1) * 0.065 * Math.sin(Math.PI * climb);
  pose.yaw = yaw + turn(across - yaw) * merge + turn(target - across) * align;
}

function change(ship, phase, seconds) {
  ship.phase = phase;
  ship.duration = seconds;
  ship.time = 0;
}

function waiting(drivers, port) {
  return drivers.find(d => d.path.road === port.entry && d.path.at >= d.path.limit &&
    !d.holdTicks && d.pose.ferry == null);
}

// On wider streets outer lanes turn back across the ramp. Let a turn in
// progress finish, then reserve the ramp until the car is fully clear.
function turning(drivers, dock) {
  return dock.entry.count > 1 && drivers.some(d => d.occupied[1].uTurn === dock.entry.to);
}

function transfer(ship, dt, traffic) {
  const { side, driver } = ship;
  const dock = ship.ports[side];
  ship.time += dt;
  const t = ease(Math.min(1, ship.time / ship.duration));
  if (ship.phase === 'docked') {
    if (t < 1) return;
    const next = waiting(traffic.drivers, dock);
    if (next) {
      if (turning(traffic.drivers, dock)) return;
      passenger(ship, next);
      next.ramp = dock.entry.to;
      change(ship, 'loading', dock.duration);
    } else if (waiting(traffic.drivers, ship.ports[1 - side])) {
      change(ship, 'sailing', ship.crossing);
    }
  } else if (ship.phase === 'loading') {
    ramp(ship, t, true);
    if (t < 1) return;
    driver.ramp = false;
    change(ship, 'sailing', ship.crossing);
  } else if (ship.phase === 'sailing') {
    sail(ship, t);
    if (t < 1) return;
    ship.side = 1 - side;
    change(ship, driver ? 'arrived' : 'docked', 0.4);
  } else if (ship.phase === 'arrived') {
    if (t < 1 || turning(traffic.drivers, dock)) return;
    // Reserve the actual outgoing lane before the car leaves the deck.
    // If blocked, stay moored and retry without removing or respawning it.
    if (!traffic.enter(driver, dock.exit, 0)) {
      change(ship, 'arrived', 0.2);
      return;
    }
    driver.speed = 0;
    driver.ramp = dock.entry.to;
    ramp(ship, 0, false);
    change(ship, 'unloading', dock.duration);
  } else {
    ramp(ship, t, false);
    if (t < 1) return;
    delete driver.pose.ferry;
    driver.ramp = false;
    passenger(ship, null);
    change(ship, 'docked', 0.4);
  }
}

export class FerryTraffic {
  constructor(town, roads) {
    this.ships = [];
    this.poses = [];
    if (!town.ferries?.length) return;
    for (const { id, a, b, points } of ferryRoutes(town)) {
      const parts = [];
      let length = 0;
      for (let i = 1; i < points.length; i++) {
        const start = length;
        length += distance(points[i - 1], points[i]);
        if (length > start) parts.push({ a: points[i - 1], b: points[i], start, end: length });
      }
      if (!parts.length) continue;
      const ports = [port(roads, a, points[0]), port(roads, b, points.at(-1))];
      if (ports.includes(null)) continue;
      const boat = { id, carId: null };
      const ship = { boat, ports, parts, length, side: 0, crossing: 1.2 + length / 1.7 };
      sail(ship, 0);
      change(ship, 'docked', 0.4);
      this.ships.push(ship);
      this.poses.push(boat);
    }
  }

  remove(driver) {
    const ship = this.ships.find(s => s.driver === driver);
    if (!ship) return;
    delete driver.pose.ferry;
    driver.ramp = false;
    passenger(ship, null);
    if (ship.phase !== 'sailing') change(ship, 'docked', 0.4);
  }

  step(dt, traffic) {
    for (const ship of this.ships) transfer(ship, dt, traffic);
  }
}
