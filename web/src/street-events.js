import { distance, roadWidth } from './map.js';
import { queueGap } from './breakdown-traffic.js';
import { seasonAt, SEASON_SECONDS, snowCover } from './seasons.js';

// These waypoints guide dispatch and score pickups. They do not limit
// street coverage or determine which parts of each lane are cleaned.
const maxSpots = 16;

// Pick the centres of long stretches first. On a freehand curve, skip
// neighbouring samples so a dense stroke doesn't create a stop per vertex.
export function streetEvents(town, seasonsEnabled = true) {
  if (!seasonsEnabled) return [];
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  const roads = town.edges.filter(edge => !edge.structure).map(edge => {
    const a = nodes.get(edge.a), b = nodes.get(edge.b);
    return { a, b, length: distance(a, b), half: roadWidth(edge) / 2 };
  });
  const spots = [], jobs = [];
  for (const { a, b, length, half } of roads.sort((u, v) => v.length - u.length)) {
    if (!length) continue;
    const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
    const yaw = Math.atan2(dx, dz);
    const count = Math.min(maxSpots, Math.max(1, Math.floor(length / 8)));
    for (let i = 0; i < count; i++) {
      const along = length * ((i + 0.5) / count);
      const x = a.x + dx * along, z = a.z + dz * along;
      if (spots.some(p => distance(p, { x, z }) < 5)) continue;
      const key = 'street:' + a.id + ':' + b.id + ':' + i;
      const delay = spots.length % 8;
      // Either direction and all lanes can serve this cross-section.
      const near = car => {
        if (car.height) return false;
        const u = car.x - x, v = car.z - z;
        return Math.abs(u * dx + v * dz) < 0.6 && Math.abs(u * dz - v * dx) <= half;
      };
      for (const variant of [6, 7]) {
        jobs.push({ id: key + ':' + variant, variant, x, z, yaw, near, delay, amount: 0 });
      }
      spots.push({ x, z });
      if (spots.length === maxSpots) return jobs;
    }
  }
  return jobs;
}

// Throttle dispatch independently of the continuous road surface. Keep
// collected loads until delivery, even across a change of season.
export function accumulate(job, dt, elapsed) {
  const phase = elapsed % SEASON_SECONDS;
  const season = seasonAt(elapsed);
  const variant = season === 'winter' ? 7 : season === 'autumn' ? 6 : null;
  if (job.variant !== variant || phase < job.delay) job.amount = 0;
  else job.amount = Math.min(1, job.amount + dt / 10, (SEASON_SECONDS - phase) / 4);
}

// A tow call belongs to one real vehicle. Route to the centre line of its
// actual street, even if a different road is closer to its outside lane.
export function towCall(traffic, vehicle) {
  const { road } = traffic.drivers.find(d => d.pose === vehicle).occupied[1];
  const { dx, dz, side } = road;
  const at = { x: vehicle.x + dz * side, z: vehicle.z - dx * side };
  const scene = vehicle.breakdown;
  scene.remaining = 45;
  function near(car) {
    if (car.breakdown || car.hidden || car.ferry != null || car.parking != null) return false;
    const driver = traffic.drivers.find(d => d.pose === car);
    if (!driver || driver.pass || driver.occupied[1].edge !== road.edge) return false;
    const along = (car.x - at.x) * dx + (car.z - at.z) * dz;
    // From behind, stop before the triangle and the pull-out point.
    return Math.abs(along) < 0.85 || (driver.occupied[1].road === road && along >= -(queueGap + 0.45) && along < 0);
  }
  function update(dt) {
    scene.age += dt;
    scene.remaining -= dt;
    return scene.remaining > 0 && vehicle.breakdown === scene && traffic.cars.includes(vehicle);
  }
  function help() {
    // Even an immediate response leaves time to put out and retrieve the triangle.
    scene.remaining = Math.min(scene.remaining, Math.max(3, 7.5 - scene.age));
    return scene.remaining;
  }
  function end() {
    if (vehicle.breakdown === scene) traffic.endBreakdown(vehicle);
  }
  return { id: 'breakdown', variant: 8, vehicle, at, near, update, help, end, amount: 1 };
}

// Retain only the part of a crew's actual path that can still be seen.
// These samples belong to the simulation, so previews and edits can rebuild
// the road texture without erasing a trail or borrowing another town's.
export const refillSeconds = 12;
export class StreetTracks {
  constructor() {
    this.samples = [];
    this.last = new WeakMap();
  }

  update(elapsed, cars) {
    const season = seasonAt(elapsed);
    const vehicle = season === 'autumn' ? 17 : season === 'winter' ? 18 : null;
    const start = Math.floor(elapsed / SEASON_SECONDS) * SEASON_SECONDS;
    // During thaw keep the final winter tracks until the snow is gone.
    if (season === 'spring' && snowCover(elapsed) && this.start === start - SEASON_SECONDS) return;
    if (this.start !== start) {
      this.start = start;
      this.samples = [];
      this.last = new WeakMap();
    }
    if (!vehicle) return;
    while (this.samples.length && elapsed - this.samples[0].time >= refillSeconds) this.samples.shift();
    for (const car of cars) {
      if (car.variant !== vehicle || car.breakdown || car.hidden || car.ferry != null || car.parking != null) continue;
      const { x, z, height = 0 } = car, prev = this.last.get(car);
      // The simulation advances at most 0.1 s at a time. Stamp overlapping
      // discs without connecting teleports, ferries or trips through tunnels.
      if (prev && Math.hypot(x - prev.x, z - prev.z) < 0.1) continue;
      const sample = { x, z, height, time: elapsed, size: this.size };
      this.last.set(car, sample);
      this.samples.push(sample);
    }
  }
}
