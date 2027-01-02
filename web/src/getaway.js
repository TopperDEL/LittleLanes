import { distance, nearest, roadWidth } from './map.js';

// Runtime-only vehicle. Slots 26–29 belong to the music cars.
export const GETAWAY = 30;

// Prefer sharp turns over the straight continuation, but only choose
// exits available from this lane. Avoid a dead end if there is another way.
export function escapeTurn(road, draw) {
  const through = road.next.filter(r => r.next.length);
  const exits = through.length ? through : road.next;
  const bends = exits.filter(r => road.dx * r.dx + road.dz * r.dz < 0.75);
  if (bends.length && draw < 0.8) return bends[Math.floor(draw * bends.length / 0.8)];
  const choice = bends.length ? (draw - 0.8) / 0.2 : draw;
  return exits[Math.floor(choice * exits.length)];
}

// Sample an S-curve into the real path. The collision, rail and braking
// checks all see the same manoeuvre as the player. Return to the original
// lane before the next bend. Only use a second lane of the SAME direction.
export function swerve(path, road, end, laneWidth) {
  const start = path.samples.at(-1), length = distance(start, end);
  if (length < 4 || road.edge.structure || road.port != null || road.departure != null) return;
  // Reserve the broad weave for a clear stretch. Trying to rejoin a
  // queue halfway through a pass can lock two cars against each other.
  const change = road.count > 1 && length >= 9 && !path.getaway.drivers.some(driver => {
    const p = driver.occupied[1];
    return p.edge === road.edge && driver.pose.variant !== GETAWAY &&
      (p.x - start.x) * road.dx + (p.z - start.z) * road.dz > -12;
  });
  const amplitude = change ? (road.lane === road.count - 1 ? -laneWidth : laneWidth) : 0.095;
  const waves = Math.min(7, Math.max(1, Math.floor(length / (change ? 9 : 4))));
  const slices = waves * 16;
  for (let i = 1; i < slices; i++) {
    const t = i / slices, a = t * Math.PI * waves;
    const s = Math.sin(a), c = Math.cos(a);
    // Zero offset and tangent at either end of the run.
    const offset = amplitude * (change ? s * s : 2.5 * s ** 3 * c);
    const slope = amplitude * Math.PI * waves / length * (change ? 2 * s * c : 2.5 * s * s * (3 * c * c - s * s));
    const k = Math.hypot(1, slope);
    path.append({
      x: start.x + t * (end.x - start.x) - road.dz * offset,
      z: start.z + t * (end.z - start.z) + road.dx * offset,
    }, (road.dx - slope * road.dz) / k, (road.dz + slope * road.dx) / k, road);
  }
}

// A bank is an invitation, not a prerequisite. Small towns can get a
// getaway outside a shop, or a passing robber on an ordinary street.
export function spawnGetaway(town, traffic, id, random) {
  if (traffic.cars.length >= 32 || !traffic.roads?.length) return;
  const shops = town.items.filter(o => o.type === 'bank' || o.type === 'shop' ||
    (o.type === 'neighbourhood' && o.variant < 3));
  const banks = shops.filter(o => o.type === 'bank');
  const streets = traffic.roads.filter(r => !r.edge.structure && r.port == null);
  const patrols = traffic.cars.filter(c => c.variant === 12 && !c.hidden && c.ferry == null && c.parking == null);
  // A patrol or a residential block is enough to attract passing robbers,
  // even when the town has no shops yet.
  if (!patrols.length && !shops.length && !town.items.some(o => o.type === 'house' || o.type === 'neighbourhood')) return;
  function tryPlaces(items, at) {
    if (!items.length) return;
    const start = Math.floor(random() * items.length);
    for (let i = 0; i < Math.min(items.length, 10); i++) {
      const item = items[(start + i) % items.length];
      const origin = at(item);
      const near = nearest(town, origin, true);
      if (!near.edge || near.edge.structure || near.d > roadWidth(near.edge) / 2 + 3.2) continue;
      if (traffic.add({ id, variant: GETAWAY, ...near.at }, { item: origin, near }))
        return { car: traffic.cars.at(-1), bank: item.type === 'bank' ? item : null };
    }
  }
  // Occasionally pick the next block along a patrol route. A corner or
  // obstruction can still hide the getaway until the patrol rounds it.
  const alongPatrol = () => tryPlaces(patrols, car => ({
    x: car.x + Math.sin(car.yaw) * 5.7, z: car.z + Math.cos(car.yaw) * 5.7,
  }));
  return tryPlaces(banks, o => o) || (random() < 0.7 && alongPatrol()) ||
    tryPlaces(shops, o => o) || alongPatrol() || tryPlaces(streets, r => {
      const t = r.length * (0.25 + 0.5 * random());
      return { x: r.start.x + r.dx * t, z: r.start.z + r.dz * t };
    });
}
