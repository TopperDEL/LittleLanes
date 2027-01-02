import { along } from './lane-change.js';

const pullTime = 0.82;
const ease = t => t * t * (3 - 2 * t);

export const delivery = job => (job.variant === 3 || job.variant === 4) && !!job.house;

// Hold the actual route while the crew is out. Keep the driver's original
// lane reserved for departure. Other cars can pass using the same clearance
// and oncoming-traffic check as for a breakdown.
export function pullOver(job, car, traffic) {
  const driver = traffic.drivers.find(d => d.pose === car);
  if (!driver || car.breakdown || driver.pass || driver.accident || car.curbStop) return;
  const p = driver.occupied[1], lane = p.road;
  if (p.uTurn || p.edge.structure || along(p, job.at, lane) > 0.32) return;
  if (!traffic.hold(car.id, pullTime)) return;
  traffic.target(car.id, null);
  const { x, z, yaw } = car;
  const stop = { age: 0 };
  car.curbStop = stop;
  job.stop = { driver, x, z, yaw, phase: stop };
  traffic.curbStops.add(driver);
}

export function leaveCurb(job, traffic) {
  const { driver, x, z, yaw, phase: stop } = job.stop;
  const car = driver.pose;
  if (car.curbStop === stop) {
    Object.assign(car, { x, z, yaw });
    delete car.curbStop;
    driver.holdTicks = 0;
  }
  traffic.curbStops.delete(driver);
  delete job.stop;
  delete job.visit;
}

export function stopStep(job, dt, traffic) {
  const { driver, x, z, yaw, phase: stop } = job.stop;
  const car = driver.pose;
  if (!traffic.cars.includes(car) || car.curbStop !== stop) {
    leaveCurb(job, traffic);
    job.driver = null;
    return false;
  }
  // Release only after the visitor and any overtaking car have returned.
  traffic.hold(car.id, 0.12);
  stop.age += dt;
  const duration = job.variant === 3 ? 8 : 5.5;
  if (stop.age >= pullTime && stop.age < pullTime + duration) {
    job.visit ??= { car, duration };
    job.visit.age = stop.age - pullTime;
  } else delete job.visit;
  if (stop.age >= pullTime + duration) {
    stop.leaving = true;
    if (driver.yieldTo?.pass) return false;
    stop.departure = (stop.departure ?? 0) + dt;
    if (stop.departure >= pullTime) {
      leaveCurb(job, traffic);
      return true;
    }
  }
  const t = stop.leaving ? 1 - stop.departure / pullTime : Math.min(1, stop.age / pullTime);
  // Only the outside lane borders the curb. Never swing into a parallel
  // lane on a multi-lane road just to get closer to the front door.
  const lane = driver.occupied[1].road;
  const shift = lane.lane === lane.count - 1 ? 0.26 : 0;
  car.x = x - Math.cos(yaw) * shift * ease(t);
  car.z = z + Math.sin(yaw) * shift * ease(t);
  car.yaw = yaw + (stop.leaving ? 1 : -1) * shift * Math.sin(Math.PI * t);
  return false;
}
