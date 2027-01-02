import { followFrontage } from './frontage.js';
import { isParkingLot, parkingAt } from './parking.js';
import { roadWidth } from './map.js';
import { runwayEnds } from './runway.js';
import { RIVER_WIDTH } from './water.js';

// Percent of the original 12.5 cm per model unit. Older saved layouts must
// never change size relative to the room without an explicit user action.
export const DEFAULT_SIZE = 35;
export const MIN_SIZE = 20;
export const MAX_SIZE = 100;
export const sizeOf = (town) => town.size ?? MAX_SIZE;
export const metres = (town) => (0.125 * sizeOf(town)) / 100;
export function scaleControls(town, style) {
  const size = sizeOf(town);
  return {
    size,
    smaller: size > MIN_SIZE,
    bigger: size < MAX_SIZE,
    widthCm: Math.round(1000 * roadWidth(style) * metres(town)) / 10,
  };
}

export function applyScale(content, town) {
  content.position.set(town.offset?.x ?? 0, 0, town.offset?.z ?? 0);
  content.scale.setScalar(metres(town));
  content.updateMatrixWorld(true);
}

// Keep model-space lane widths and vehicle physics consistent. Convert all
// positions to the new units, leaving the room transform and offset intact.
export function resized(town, step, liveCars = []) {
  const size = Math.max(MIN_SIZE, Math.min(MAX_SIZE, sizeOf(town) + 5 * step));
  if (size === sizeOf(town)) return town;
  const ratio = sizeOf(town) / size;
  const convert = (p) => ({ ...p, x: p.x * ratio, z: p.z * ratio });
  const nodes = town.nodes.map(convert);
  // Scale the anchor along with the street, then restore the setback in
  // model units. Free-standing scenery keeps its position in the room.
  const streets = { ...town, nodes };
  const items = town.items.map(item => {
    const next = convert(item);
    if (item.supply) next.supply = convert(item.supply);
    if (isParkingLot(item)) {
      if (item.curb) next.curb = convert(item.curb);
      Object.assign(next, parkingAt(streets, next));
    } else if (item.frontage) {
      next.frontage = convert(item.frontage);
      followFrontage(streets, next);
    }
    return next;
  });
  const live = new Map(liveCars.map((car) => [car.id, car]));
  const cars = town.cars.map(car => {
    const pose = live.get(car.id);
    // A car on a crossing retains its last land-based spawn.
    if (!pose || pose.ferry != null || pose.parking != null) return convert(car);
    const current = convert({ ...car, ...pose });
    delete current.breakdown;
    if (car.deck) current.deck = pose.height > 0 ? 'bridge' : pose.height < 0 ? 'tunnel' : 'ground';
    return current;
  });
  const next = { ...town, size, nodes, items, cars };
  if (town.terrain) next.terrain = town.terrain.map(h => ({ ...convert(h), r: h.r * ratio }));
  if (town.meadows) next.meadows = town.meadows.map(stroke => ({
    ...stroke, points: stroke.points.map(convert), r: stroke.r * ratio,
  }));
  if (town.notes) next.notes = town.notes.map(convert);
  if (town.fences) next.fences = town.fences.map(f => ({ ...convert(f), end: convert(f.end) }));
  if (town.rails) next.rails = town.rails.map(rail => ({
    ...rail, points: rail.points.map(convert), ...(rail.branch && { branch: rail.branch.map(convert) }),
  }));
  for (const key of ['water', 'ferries', 'freighters']) {
    if (town[key]) next[key] = town[key].map(shape => ({ ...shape, points: shape.points.map(convert) }));
  }
  return next;
}

// Anchor-local metres. Centre the whole asymmetric layout on the pointer,
// including the outlying plots and the road leading out of town.
export function sampleOffset(layout, target) {
  const points = [...layout.nodes, ...layout.items];
  for (const fence of layout.fences ?? []) points.push(fence, fence.end);
  for (const item of layout.items) if (item.type === 'airfield') points.push(...runwayEnds(item));
  for (const rail of layout.rails ?? []) points.push(...rail.points, ...(rail.branch ?? []));
  const offset = {};
  for (const axis of ['x', 'z']) {
    let low = Infinity, high = -Infinity;
    function include(p, margin = 0) {
      low = Math.min(low, p[axis] - margin);
      high = Math.max(high, p[axis] + margin);
    }
    for (const p of points) include(p);
    for (const hill of layout.terrain ?? []) include(hill, hill.r);
    for (const stroke of layout.meadows ?? []) for (const p of stroke.points) include(p, stroke.r);
    for (const shape of layout.water ?? []) {
      const bank = shape.kind === 'river' ? RIVER_WIDTH / 2 : 0;
      for (const p of shape.points) include(p, bank);
    }
    offset[axis] = low === Infinity ? target[axis] : target[axis] - metres(layout) * (high + low) / 2;
  }
  return offset;
}
