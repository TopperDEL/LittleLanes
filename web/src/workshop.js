import { clamp, distance } from './map.js';
import { along } from './lane-change.js';
import { queueGap } from './breakdown-traffic.js';
import { isServiceCar } from './service-fleet.js';

export const refuseLayout = { ground: 0.08, towX: -0.52, towZ: 0.18 };
export const workshopLayout = {
  ground: 0.08, liftX: 0.60, liftZ: 0.15, towX: -0.63, towZ: 0.2, maxLift: 0.75,
};
const { ground, liftX, liftZ, maxLift } = workshopLayout;
const travel = 1.65, raise = 1.8, work = 4;
const ease = t => t * t * (3 - 2 * t);

function spot(depot, x, z, angle = 0) {
  const { item } = depot, yaw = item.yaw ?? 0;
  return { x: item.x + x * Math.cos(yaw) + z * Math.sin(yaw),
    z: item.z - x * Math.sin(yaw) + z * Math.cos(yaw), yaw: yaw + angle,
    height: (depot.y ?? 0) + ground - 0.014, pitch: 0, hidden: false };
}

function entrance(traffic, depot) {
  const { edge } = depot.near;
  let best, closest = Infinity;
  for (const lane of traffic.roads) {
    if (lane.edge.a !== edge.a || lane.edge.b !== edge.b) continue;
    const at = along(lane.start, depot.at, lane);
    const gap = distance(depot.item, { x: lane.start.x + lane.dx * at, z: lane.start.z + lane.dz * at });
    if (gap < closest) {
      closest = gap;
      best = lane;
    }
  }
  return best;
}

// Both lanes stay straight through the door. The tow truck faces the road
// and backs into its bay, customers drive in forwards and reverse out.
function drive(bay, driver, road, t) {
  const truck = driver === bay.tow, sign = truck ? 1 : -1;
  const { towX, towZ } = bay.layout;
  const x = truck ? towX : liftX, z = truck ? towZ : liftZ, angle = truck ? 0 : Math.PI;
  const pose = driver.pose;
  if (t <= 0.3) {
    Object.assign(pose, spot(bay.depot, x, z + (0.9 - z) * t / 0.3, angle));
    return;
  }
  const a = spot(bay.depot, x, 0.9, angle), b = spot(bay.depot, x, 1.44);
  const c = { x: road.x - sign * 0.6 * Math.sin(road.yaw), z: road.z - sign * 0.6 * Math.cos(road.yaw) };
  const v = (t - 0.3) / 0.7, u = 1 - v;
  const point = k => a[k] * u ** 3 + 3 * b[k] * u * u * v + 3 * c[k] * u * v * v + road[k] * v ** 3;
  const tangent = k => sign * (u * u * (b[k] - a[k]) + 2 * u * v * (c[k] - b[k]) + v * v * (road[k] - c[k]));
  pose.x = point('x');
  pose.z = point('z');
  pose.yaw = Math.atan2(tangent('x'), tangent('z'));
  pose.height = a.height + ((road.height ?? 0) - a.height) * ease(v);
  pose.pitch = 0;
  pose.hidden = false;
}

// A long setback or a stop on the far lane needs a longer turn. Measure
// the curve once and traverse it by distance, easing into and out of it.
function driveway(bay, out, road, driver = bay.tow) {
  const lengths = [0];
  let previous;
  for (let i = 0; i <= 24; i++) {
    drive(bay, driver, road, i / 24);
    if (i) lengths.push(lengths[i - 1] + distance(previous, driver.pose));
    previous = { x: driver.pose.x, z: driver.pose.z };
  }
  drive(bay, driver, road, out ? 0 : 1);
  const duration = Math.max(travel, lengths[24] / (0.78 * driver.cruise));
  return { out, road, age: 0, duration, lengths };
}

function driveProgress(trip) {
  const v = trip.age / trip.duration, t = trip.out ? v : 1 - v;
  const eased = t < 0.15 ? t * t / 0.3 : t > 0.85 ? 0.85 - (1 - t) ** 2 / 0.3 : t - 0.075;
  const d = trip.lengths[24] * eased / 0.85;
  let i = 0;
  while (i < 23 && trip.lengths[i + 1] < d) i++;
  return (i + (d - trip.lengths[i]) / (trip.lengths[i + 1] - trip.lengths[i] || 1)) / 24;
}

function stop(bay, driver, reserve) {
  driver.speed = driver.holdTicks = 0;
  driver.pose.parking = 'workshop:' + bay.depot.item.id;
  driver.ramp = reserve;
}

function release(driver) {
  delete driver.pose.lift;
  delete driver.pose.parking;
  delete driver.parkingSignal;
  driver.ramp = false;
  driver.speed = 0;
}

function idle(bay) {
  const { tow, depot } = bay;
  stop(bay, tow, false);
  Object.assign(tow.pose, spot(depot, bay.layout.towX, bay.layout.towZ));
  delete tow.pose.onDuty;
  delete tow.parkingSignal;
  bay.trip = null;
}

function service(bay, driver, delivered) {
  const { x, z, height, yaw, scale } = driver.pose;
  bay.customer = { driver, delivered, ...driveway(bay, false, { x, z, height, yaw, scale }, driver) };
  stop(bay, driver, !delivered);
  if (!delivered) driver.parkingSignal = bay.turn;
}

function customerStep(bay, dt, traffic) {
  const visit = bay.customer;
  const { driver, delivered } = visit, { pose } = driver;
  if (!traffic.drivers.includes(driver)) {
    release(driver);
    bay.customer = null;
    return;
  }
  if (visit.leaving) {
    visit.age = Math.min(visit.duration, visit.age + dt);
    drive(bay, driver, visit.road, driveProgress(visit));
    if (visit.age === visit.duration) {
      release(driver);
      bay.customer = null;
      bay.next = 45;
    }
    return;
  }
  visit.age += dt;
  if (visit.age < visit.duration) {
    const t = driveProgress(visit);
    drive(bay, driver, visit.road, t);
    if (delivered && visit.road.scale != null) pose.scale = 1 + (visit.road.scale - 1) * t;
    return;
  }
  if (delivered) delete pose.scale;
  driver.ramp = false;
  delete driver.parkingSignal;
  const t = visit.age - visit.duration;
  const progress = clamp((t - raise) / work, 0, 1);
  const height = maxLift * ease(clamp(Math.min(t, 2 * raise + work - t) / raise, 0, 1));
  Object.assign(pose, spot(bay.depot, liftX, liftZ, Math.PI));
  pose.lift ??= { id: bay.depot.item.id };
  pose.lift.height = height;
  pose.lift.progress = progress;
  pose.height += height;
  if (t < 2 * raise + work || visit.age < visit.retry) return;
  visit.retry = visit.age + 0.15;

  // A towed car no longer belongs on the road where its accident happened.
  // Routine visits, on the other hand, keep their exact previous route.
  const lane = bay.lane, origin = spot(bay.depot, liftX, liftZ);
  if (delivered ? !traffic.enter(driver, lane, clamp(along(lane.start, origin, lane) - 1.15, 0, lane.length))
    : !traffic.resume(driver)) return;
  const { x, z, yaw } = pose;
  Object.assign(visit, driveway(bay, true, { x, z, yaw, height: pose.height }, driver));
  visit.leaving = true;
  delete pose.lift;
  stop(bay, driver, true);
  driver.parkingSignal = -bay.turn;
}

function routine(bay, traffic) {
  const door = spot(bay.depot, liftX, liftZ);
  for (const driver of traffic.drivers) {
    const { pose, path } = driver;
    if (pose.parking != null || pose.ferry != null || pose.hidden || pose.breakdown || pose.chasing ||
        isServiceCar(pose.variant) || path.getaway || path.route || driver.pass || driver.yieldTo?.pass ||
        driver.holdTicks || driver.accident || driver.speed < 0.35) continue;
    const p = driver.occupied[1], lane = bay.lane;
    if (p.road !== lane || p.uTurn || p.dx * lane.dx + p.dz * lane.dz < 0.998) continue;
    const gap = along(p, door, lane);
    if (gap < 0.4 || gap > 1.55) continue;
    service(bay, driver, false);
    return;
  }
}

function cancel(bay, traffic) {
  for (const driver of [bay.tow, bay.customer?.driver]) {
    if (!driver) continue;
    if (driver === bay.tow) delete driver.pose.onDuty;
    if (driver.pose.parking !== 'workshop:' + bay.depot.item.id) continue;
    release(driver);
    const delivered = driver === bay.customer?.driver && bay.customer.delivered;
    if (delivered) delete driver.pose.scale;
    if (traffic?.drivers.includes(driver)) {
      if (delivered || !traffic.resume(driver)) traffic.place(driver);
      driver.speed = 0;
    }
  }
}

export class Workshops {
  bays = new Map();

  clear() {
    for (const bay of this.bays.values()) cancel(bay, this.traffic);
    this.bays.clear();
    this.traffic = null;
  }

  sync(traffic, fleet) {
    if (traffic !== this.traffic) this.clear();
    this.traffic = traffic;
    if (!traffic?.drivers) return;
    for (const [tow, bay] of this.bays) {
      if (traffic.drivers.includes(bay.tow) && fleet.home(tow.id)) continue;
      cancel(bay, traffic);
      this.bays.delete(tow);
    }
    for (const tow of traffic.drivers) {
      const refuse = tow.pose.variant === 14;
      if (!refuse && tow.pose.variant !== 19) continue;
      const depot = fleet.home(tow.pose.id);
      if (!depot?.near) continue;
      const lane = entrance(traffic, depot);
      if (!lane) continue;
      const bay = this.bays.get(tow.pose) ?? { tow, refuse, next: refuse ? 1 : 34,
        layout: refuse ? refuseLayout : workshopLayout };
      const yaw = depot.item.yaw ?? 0;
      const turn = lane.dx * Math.cos(yaw) - lane.dz * Math.sin(yaw) < 0 ? -1 : 1;
      Object.assign(bay, { depot, lane, turn });
      if (!tow.pose.onDuty && !bay.trip) idle(bay);
      this.bays.set(tow.pose, bay);
    }
  }

  available(tow) {
    const bay = this.bays.get(tow);
    return !!bay && !bay.trip && !tow.onDuty && tow.parking != null;
  }

  launch(tow, target, traffic) {
    if (!this.available(tow) || (!target && tow.variant !== 14)) return false;
    const bay = this.bays.get(tow), { lane, depot, tow: driver } = bay;
    const start = spot(depot, bay.layout.towX, bay.layout.towZ);
    const exit = along(lane.start, start, lane);
    let at = exit + 1.1;
    // A breakdown just outside the workshop can occupy the normal merge
    // point. Pull out a little earlier to stop behind the warning triangle.
    const stopped = traffic.broken?.occupied[1];
    if (stopped?.road === lane) {
      const room = along(lane.start, stopped, lane) - queueGap - 0.1;
      if (room >= exit - 1.5) at = Math.min(at, room);
    }
    at = clamp(at, 0, lane.length);
    // The front sweeps across the gap behind the merge point. Reserve
    // that space as well as the final position of the truck.
    for (const other of traffic.drivers) {
      if (other === driver || (other.pose.parking != null && !other.ramp) || other.pose.ferry != null) continue;
      const p = other.occupied[1], behind = at - along(lane.start, p, lane);
      if (p.road === lane && behind > 0 && behind < queueGap) return false;
    }
    if (!traffic.enter(driver, lane, at)) return false;
    delete tow.parking;
    if (target && !traffic.target(tow.id, target, bay.refuse ? 0.3 : 0.85)) {
      idle(bay);
      return false;
    }
    const { x, z, yaw, height } = tow;
    bay.trip = driveway(bay, true, { x, z, yaw, height });
    tow.onDuty = true;
    stop(bay, driver, true);
    driver.parkingSignal = -bay.turn;
    return true;
  }

  park(tow, traffic) {
    const bay = this.bays.get(tow);
    if (!bay) return false;
    if (this.available(tow) || bay.trip?.out === false) return true;
    traffic.target(tow.id, null);
    delete tow.onDuty;
    if (bay.refuse) bay.next = 4;
    if (bay.trip) {
      // A call cancelled during the pull-out retraces the same short arc.
      bay.trip.out = false;
      bay.trip.age = bay.trip.duration - bay.trip.age;
      bay.tow.parkingSignal = bay.turn;
      return true;
    }
    if (distance(tow, bay.depot.item) > 6) {
      idle(bay);
      return true;
    }
    const { x, z, yaw, height } = tow;
    bay.trip = driveway(bay, false, { x, z, yaw, height });
    stop(bay, bay.tow, true);
    bay.tow.parkingSignal = bay.turn;
    return true;
  }

  deliver(tow, car, traffic) {
    const bay = this.bays.get(tow), driver = traffic.drivers.find(d => d.pose === car);
    if (!bay || !driver || bay.customer) return false;
    service(bay, driver, true);
    return true;
  }

  step(dt, traffic) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    for (const bay of this.bays.values()) {
      const { tow, trip } = bay;
      if (!traffic.drivers.includes(tow)) {
        cancel(bay, traffic);
        this.bays.delete(tow.pose);
        continue;
      }
      if (trip) {
        trip.age = Math.min(trip.duration, trip.age + dt);
        drive(bay, tow, trip.road, driveProgress(trip));
        if (trip.age === trip.duration) {
          if (trip.out) {
            release(tow);
            bay.trip = null;
          } else idle(bay);
        }
      }
      // Refuse trucks leave their own yard to make the rounds even if
      // the first house has not put its bins out yet.
      if (bay.refuse) {
        if (this.available(tow.pose) && (bay.next -= dt) <= 0) {
          this.launch(tow.pose, null, traffic);
          bay.next = 0.5;
        }
        continue;
      }
      if (bay.customer) customerStep(bay, dt, traffic);
      else if ((bay.next -= dt) <= 0 && this.available(tow.pose) && !traffic.accident && !traffic.broken)
        routine(bay, traffic);
    }
  }
}
