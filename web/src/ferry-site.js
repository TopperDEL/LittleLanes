import { clamp, distance, point, project, roadWidth, validPoint } from './map.js';
import { RIVER_WIDTH, WATER_BANK, waterCrosses, waterGap } from './water.js';
import { lakeClear, lakeRoute, pierFits, riverRoute } from './ferry.js';

const reach = 4, setback = 1.6, approach = 3.8;
const clearance = roadWidth() / 2 + WATER_BANK;

// Trace the actual closing edge too. The winding tells us which side is
// dry even when the pointer is over the lake rather than over land.
function winding(points) {
  let area = 0, prev = points.at(-1);
  for (const p of points) {
    area += prev.x * p.z - p.x * prev.z;
    prev = p;
  }
  return Math.sign(area);
}

function nearby(sites, shape, p, first) {
  const { points, kind } = shape, lake = kind === 'lake';
  const width = lake ? 0 : RIVER_WIDTH / 2;
  const outward = lake && winding(points);
  for (let i = lake ? 0 : 1; i < points.length; i++) {
    const a = points.at(i - 1), b = points[i];
    const at = project(p, a, b), d = distance(p, at);
    if (d > reach + width) continue;
    const length = distance(a, b), dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
    const side = q => Math.sign((q.x - at.x) * dz - (q.z - at.z) * dx);
    const sign = outward || side(p) || (first && -side(first.shore)) || 1;
    const x = sign * dz, z = -sign * dx;
    function offer(base, nx = x, nz = z) {
      const offset = s => point(base.x + nx * s, base.z + nz * s);
      const gap = distance(offset(width), p);
      if (gap <= reach) sites.push({ shape, gap, shore: offset(width + setback),
        connector: offset(width + setback + approach), berth: offset(lake ? -1.15 : 0.16) });
    }

    // Forgive a slightly diagonal tap when crossing a straight river.
    // A longer drag still follows the course around every bend.
    if (!lake && first && side(first.shore) === -sign) {
      const across = project(first.shore, a, b);
      if (distance(at, across) < 1.6 && distance(first.berth, across) < 0.4) {
        offer(across);
        continue;
      }
    }
    const along = distance(a, at);
    if (!lake && Math.abs((p.x - at.x) * dx + (p.z - at.z) * dz) > 0.1) {
      // Round river caps, including the outside of a sharp bend.
      offer(at, (p.x - at.x) / d, (p.z - at.z) / d);
    }
    // Keep a transverse crossing's hull clear of the end cap.
    const room = lake ? 0 : Math.min(0.55, length / 2);
    function alongBank(s) { offer(point(a.x + dx * s, a.z + dz * s)); }
    const nearest = clamp(along, room, length - room);
    alongBank(nearest);
    // Inside a bend the other bank can cut across the approach. Also
    // try a little further along this bank, clear of the shared vertex.
    const inset = Math.min(length / 2, width + setback + 0.2);
    const t = clamp(along, inset, length - inset);
    if (t !== nearest) alongBank(t);
  }
}

// Preview only. Street construction and checks against other traffic
// belong to the pair of landings, not to an individual tap.
export function ferrySite(town, p, first = null) {
  if (!town.water?.length) return 'Zeichne zuerst einen Fluss oder See.';
  if (!p || !validPoint(p)) return 'Wähle eine Stelle am Ufer.';
  const sites = [];
  for (const shape of town.water) {
    if (!first || shape === first.shape) nearby(sites, shape, p, first);
  }
  sites.sort((a, b) => a.gap - b.gap);
  for (const { shore, connector, berth, shape } of sites) {
    if (waterCrosses(town, shore, connector, clearance)) continue;
    const lake = shape.kind === 'lake';
    if (lake && !lakeClear(shape, berth)) continue;
    // The route planner projects the ramp onto the nearest reach of the
    // river. A different, closer reach would send it around the wrong bend.
    if (!lake && waterGap(shape, shore) < setback - 1e-6) continue;
    if (!first) return { shore, connector, berth, shape };
    if (distance(shore, first.shore) < roadWidth()) return 'Wähle einen weiter entfernten Anleger.';
    const route = (lake ? lakeRoute : riverRoute)(shape, first.shore, shore);
    if (!route) return 'Wähle ein Ufer mit durchgehendem Wasserweg.';
    if (!pierFits(first.shore, first.connector, route[0]) || !pierFits(shore, connector, route.at(-1))) continue;
    return { shore, connector, berth: route.at(-1), shape };
  }
  if (sites.length) return 'Wähle ein Ufer mit Platz für die Zufahrt.';
  return first ? 'Wähle das Ufer desselben Flusses oder Sees.' : 'Ziele näher ans Ufer.';
}
