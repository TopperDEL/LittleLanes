import { roadWidth } from './map.js';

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

// Scale the contents about the centre of the town. The XR anchor and
// vertical offset stay untouched. Store the translation in anchor metres.
export function resized(town, step) {
  const size = Math.max(MIN_SIZE, Math.min(MAX_SIZE, sizeOf(town) + 5 * step));
  if (size === sizeOf(town)) return town;
  const next = { ...town, size };
  const points = [...town.nodes, ...town.items];
  const delta = metres(town) - metres(next);
  const offset = { x: 0, z: 0 };
  if (points.length) {
    for (const axis of ['x', 'z']) {
      const values = points.map((p) => p[axis]);
      const centre = (Math.min(...values) + Math.max(...values)) / 2;
      offset[axis] = (town.offset?.[axis] ?? 0) + centre * delta;
    }
  }
  next.offset = offset;
  return next;
}
export function applyScale(content, town) {
  content.position.set(town.offset?.x ?? 0, 0, town.offset?.z ?? 0);
  content.scale.setScalar(metres(town));
  content.updateMatrixWorld(true);
}
