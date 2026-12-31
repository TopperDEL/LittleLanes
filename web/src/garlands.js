import { distance } from './map.js';

// The two ends use ordinary plots, so roads can pass under the wire. The
// pair ID keeps the link stable when the layout is resized or reordered.
export function fitsGarland(a, b) {
  const span = distance(a, b);
  return span >= 2 && span <= 12;
}

export function addGarland(town, a, b) {
  if (!fitsGarland(a, b) || town.items.length > 198) return false;
  const pair = town.serial++;
  for (const { x, z } of [a, b]) town.items.push({ type: 'lightPost', variant: 0, pair, x, z });
  return true;
}

export function removeToy(town, index) {
  const item = town.items[index];
  if (item.type === 'lightPost' || (item.type === 'alpine' && item.variant === 3)) {
    town.items = town.items.filter(other => other.type !== item.type || other.pair !== item.pair);
  } else town.items.splice(index, 1);
}

export function garlands(items) {
  const byId = new Map();
  for (const item of items) {
    if (item?.type !== 'lightPost') continue;
    if (!byId.has(item.pair)) byId.set(item.pair, []);
    byId.get(item.pair).push(item);
  }
  return byId;
}
