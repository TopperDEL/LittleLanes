import { distance, nearest, roadWidth } from './map.js';

// Most plots are 2.24 units deep. Align the front of the garden with
// the curb, independent of lane count and which way the road was drawn.
const buildings = new Set(['house', 'neighbourhood', 'barn', 'shop', 'bank', 'windmill', 'depot']);
const setback = 1.12 + 0.1;

function align(item, { at, a, b, edge }, side) {
  const length = distance(a, b);
  const x = (a.z - b.z) / length * side, z = (b.x - a.x) / length * side;
  const offset = roadWidth(edge) / 2 + setback;
  item.frontage = at;
  item.x = at.x + x * offset;
  item.z = at.z + z * offset;
  item.yaw = Math.atan2(-x, -z);
}

// Called for the ghost, the final drop and moves. Beyond the snap band
// the player can still build away from roads or rotate a toy by hand.
export function snapBuilding(town, item) {
  if (!buildings.has(item.type)) return item;
  delete item.frontage;
  const hit = nearest(town, item);
  const { edge, a, b, at, d } = hit;
  if (!edge || edge.structure || d > roadWidth(edge) / 2 + setback + 1.4) return item;
  const cross = (b.x - a.x) * (item.z - at.z) - (b.z - a.z) * (item.x - at.x);
  // Don't pull a house from beyond a dead end around to its side.
  if (Math.abs(cross) / distance(a, b) + 0.05 < d) return item;
  align(item, hit, cross < 0 ? -1 : 1);
  return item;
}

// A saved centreline point survives a road split. Only newly snapped
// buildings follow changes, so opening an existing layout never moves it.
export function followFrontage(town, item) {
  if (!item.frontage || !buildings.has(item.type)) return;
  const hit = nearest(town, item.frontage, true);
  if (!hit.edge || hit.edge.structure || hit.d > 1e-5) {
    delete item.frontage;
    return;
  }
  const { a, b } = hit;
  const side = (b.z - a.z) * Math.sin(item.yaw) - (b.x - a.x) * Math.cos(item.yaw);
  align(item, hit, side < 0 ? -1 : 1);
}
