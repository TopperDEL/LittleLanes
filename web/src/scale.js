import { parkingAt } from './parking.js';
import { roadWidth, project, radius } from './map.js';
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
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const items = town.items.map((item) => {
    if (item.type === 'parking' && item.variant === 0)
      return { ...item, ...parkingAt({ ...town, nodes }, item.node) };
    // Keep each runway centre and both cable pylons anchored to the room.
    // The caller checks runwayConflict and cableConflict before applying.
    if (item.type === 'airfield' || (item.type === 'alpine' && item.variant === 3)) return convert(item);
    // Remember the original plot in anchor-relative metres so narrowing
    // a road lets its neighbours return without accumulating displacement.
    const plot = item.plot ?? { x: item.x * metres(town), z: item.z * metres(town) };
    const unit = metres({ size });
    const p = { ...item, plot, x: plot.x / unit, z: plot.z / unit };
    // Resolve against each verge, including different widths at junctions.
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const edge of town.edges) {
        const a = byId.get(edge.a),
          b = byId.get(edge.b);
        const q = project(p, a, b);
        const dx = p.x - q.x,
          dz = p.z - q.z;
        const d = Math.hypot(dx, dz);
        const min = radius(item) + roadWidth(edge) / 2 - 0.13;
        if (d >= min || !d) continue;
        p.x = q.x + (dx * (min + 1e-6)) / d;
        p.z = q.z + (dz * (min + 1e-6)) / d;
        moved = true;
      }
      if (!moved) break;
    }
    return p;
  });
  const live = new Map(liveCars.map((car) => [car.id, car]));
  const cars = town.cars.map(car => {
    const pose = live.get(car.id);
    // A car on a crossing retains its last land-based spawn.
    if (!pose || pose.ferry != null || pose.parking != null) return convert(car);
    const current = convert({ ...car, ...pose });
    if (car.deck) current.deck = pose.height > 0 ? 'bridge' : pose.height < 0 ? 'tunnel' : 'ground';
    return current;
  });
  const next = { ...town, size, nodes, items, cars };
  if (town.terrain) next.terrain = town.terrain.map(h => ({ ...convert(h), r: h.r * ratio }));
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
    for (const shape of layout.water ?? []) {
      const bank = shape.kind === 'river' ? RIVER_WIDTH / 2 : 0;
      for (const p of shape.points) include(p, bank);
    }
    offset[axis] = low === Infinity ? target[axis] : target[axis] - metres(layout) * (high + low) / 2;
  }
  return offset;
}
