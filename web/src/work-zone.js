import { clamp, distance } from './map.js';
import { along, across, crossesTracks } from './lane-change.js';
import { queueGap } from './breakdown-traffic.js';

// A temporary closure occupies one lane on a normal stretch of road. It
// shares the breakdown queue and merge reservations, but never appears in
// cars, consumes a parking space or becomes a target for a tow truck.
export function workZoneFor(traffic, place) {
  if (!traffic?.roads || traffic.workZone || traffic.accident || traffic.broken) return;
  let zone, best = Infinity;
  for (const road of traffic.roads) {
    if (road.edge.structure || road.port != null || road.departure != null) continue;
    const margin = Math.max(4.25, road.from.clearance + 2.7, road.to.clearance + 2.95);
    if (road.length < 2 * margin) continue;
    const position = clamp(along(road.start, place.at, road), margin, road.length - margin);
    const { dx, dz } = road;
    const p = { x: road.start.x + dx * position, z: road.start.z + dz * position, dx, dz, road, edge: road.edge };
    const gap = distance(p, place);
    if (gap >= best || Math.abs(across(road.from, place.at, road)) > 0.01 ||
        along(road.from, place.at, road) < 0 || along(road.from, place.at, road) > road.length ||
        crossesTracks(traffic, p, road, 2.7)) continue;
    if (traffic.garages?.lots.some(l => l.item.curb && distance(l.item.curb, p) < 5)) continue;
    if (traffic.drivers.some(d => {
      if (d.pose.ferry != null || d.pose.parking != null) return false;
      const q = d.occupied[1], ahead = along(q, p, road);
      if (d.pass && distance(q, p) < 10) return true;
      return Math.abs(across(p, q, road)) < 0.68 && ahead > -1.6 && ahead < queueGap + 0.3 + d.speed ** 2 / 5;
    })) continue;
    best = gap;
    const at = { x: p.x + dz * road.side, z: p.z - dx * road.side };
    zone = { occupied: [null, p], at, yaw: Math.atan2(dx, dz), x: p.x, z: p.z };
  }
  return zone;
}

export function atWorkZone(zone, car, traffic) {
  const driver = traffic.drivers.find(d => d.pose === car);
  if (!driver || driver.pass || car.hidden || car.ferry != null || car.parking != null) return false;
  const p = driver.occupied[1], q = zone.occupied[1];
  if (p.edge !== q.edge) return false;
  const ahead = along(p, q, q);
  return p.road === q.road ? ahead > 0 && ahead <= queueGap + 0.45 : Math.abs(ahead) < 0.85;
}

export function workZoneStop(driver, zone) {
  if (!zone || driver.pass?.leaders.includes(zone)) return Infinity;
  const p = driver.occupied[1], q = zone.occupied[1];
  if (p.road !== q.road) return Infinity;
  const ahead = along(p, q, q);
  return ahead > 0 ? Math.max(0, ahead - queueGap) : Infinity;
}
