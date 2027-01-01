import { ferryBlocks } from './ferry.js';
import { railBlocks } from './rail.js';
import { waterBlocks } from './water.js';
import { fenceBlocks } from './fences.js';
import { blocked, distance, radius, roadWidth, streetOverlaps } from './map.js';
import { seasonAt, SEASON_SECONDS } from './seasons.js';

const maxSpots = 16;

// Pick the centres of long stretches first. On a freehand curve, skip
// neighbouring samples so a dense stroke doesn't create a heap per vertex.
export function streetEvents(town) {
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  const roads = town.edges.filter(edge => !edge.structure).map(edge => {
    const a = nodes.get(edge.a), b = nodes.get(edge.b);
    return { a, b, length: distance(a, b), half: roadWidth(edge) / 2 };
  });
  const spots = [], jobs = [];
  let breakdown = false;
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
      // Either direction and all lanes can serve this cross-section. The
      // stranded car is parked on the shoulder but reached from the road.
      const near = car => {
        if (car.height) return false;
        const u = car.x - x, v = car.z - z;
        return Math.abs(u * dx + v * dz) < 0.6 && Math.abs(u * dz - v * dx) <= half;
      };
      for (const variant of [6, 7]) {
        jobs.push({ id: key + ':' + variant, variant, x, z, yaw, near, delay, amount: 0 });
      }
      if (!breakdown) {
        const offset = half + radius('stop');
        for (const side of [-1, 1]) {
          const p = { type: 'stop', x: x - dz * side * offset, z: z + dx * side * offset };
          if (blocked(p, town.items) || streetOverlaps(town, p) || fenceBlocks(town, p) || waterBlocks(town, p) ||
              railBlocks(town, p) || ferryBlocks(town, p)) continue;
          jobs.push({ id: key + ':8', variant: 8, x: p.x, z: p.z, at: { x, z }, yaw, near, amount: 0, next: 24 });
          breakdown = true;
          break;
        }
      }
      spots.push({ x, z });
      if (spots.length === maxSpots) return jobs;
    }
  }
  return jobs;
}

// Only autumn and winter create piles. Collected piles stay
// gone until delivery and cooldown, even across a change of season.
export function accumulate(job, dt, elapsed) {
  if (job.variant === 8) {
    if (elapsed >= job.next) {
      job.amount = 1;
      job.next = elapsed + 90;
    } else if (elapsed >= job.next - 45) job.amount = 0;
    return;
  }
  const phase = elapsed % SEASON_SECONDS;
  const season = seasonAt(elapsed);
  const variant = season === 'winter' ? 7 : season === 'autumn' ? 6 : null;
  if (job.variant !== variant || phase < job.delay) job.amount = 0;
  else job.amount = Math.min(1, job.amount + dt / 10, (SEASON_SECONDS - phase) / 4);
}
