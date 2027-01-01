import { distance, nearest, onRoad, point, project, radius } from './map.js';
import { waterGap } from './water.js';
import { railSegments, RAIL_WIDTH } from './rail.js';
import { heightAt } from './terrain.js';
import { buildJob } from './service-fleet.js';

export const CARGO_REACH = 5;

export function openSites(town) {
  return town.items.filter(o => o.type === 'depot' && o.variant === buildJob && o.supply && !(o.level >= 3));
}

// Roll once at placement. The pile belongs to this project, so moving a
// road, reloading or pausing a pack cannot move the goalposts.
export function supplyLocation(town, site, random = Math.random) {
  const phase = random() * Math.PI * 2;
  const rails = railSegments(town);
  const projects = openSites(town);
  let best, score = Infinity;
  for (let i = 0; i < 48; i++) {
    // Spiral out in crowded towns while keeping the route small enough
    // to see both ends on a tabletop.
    const angle = phase + i * 2.4, r = 12 + random() * 4 + Math.floor(i / 16) * 4;
    const p = point(site.x + Math.cos(angle) * r, site.z + Math.sin(angle) * r);
    const road = nearest(town, p);
    const water = Math.min(...(town.water ?? []).map(shape => waterGap(shape, p)));
    let cost = 0;
    if (water < 1.25) cost += 20;
    if (town.items.some(o => distance(o, p) < radius(o) + 1.25) ||
        projects.some(o => distance(o.supply, p) < CARGO_REACH * 2)) cost += 8;
    if (onRoad(road, 1.25) || rails.some(({ a, b }) => distance(p, project(p, a, b)) < RAIL_WIDTH / 2 + 1.15))
      cost += 6;
    if (heightAt(town, p) > 0.1) cost += 4;
    // Leave room for the player to choose and build a connection.
    if (onRoad(road, 3.2)) cost++;
    if (cost < score) {
      best = p;
      score = cost;
      if (!score) break;
    }
  }
  return best;
}
