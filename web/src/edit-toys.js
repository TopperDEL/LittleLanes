import { alignCable, cablePairs } from './cable.js';
import { fitsGarland } from './garlands.js';
import { distance, nearest, onRoad, profile, roadWidth } from './map.js';
import { planNote } from './music.js';
import { snapBuilding } from './frontage.js';
import { isParkingLot, planParking } from './parking.js';
import { rotatable } from './placement.js';
import { runwayLength } from './runway.js';
import { gradeAt } from './structures.js';
import { addSummit, heightAt } from './terrain.js';

export const canTurn = toy => rotatable([toy.type, toy.variant]);
const bearing = (o, p) => Math.atan2(p.x - o.x, p.z - o.z);

// Keep the grab offset, including a pinch on the eaves or edge of the
// knob. Derive yaw from the initial bearing so wrapping through ±π is safe.
export function transformToy({ toy, origin, turn }, p) {
  if (!turn) return { ...toy, x: toy.x + p.x - origin.x, z: toy.z + p.z - origin.z };
  if (distance(p, toy) < 0.35) return { ...toy, yaw: toy.yaw ?? 0 };
  const angle = (toy.yaw ?? 0) + bearing(toy, p) - bearing(toy, origin);
  return { ...toy, yaw: Math.atan2(Math.sin(angle), Math.cos(angle)) };
}

export function previewSize(town, item) {
  if (item.type === 'airfield') return { x: 1, z: runwayLength(item) / 8 };
  if (item.type === 'music' && item.variant !== 5) {
    const { edge } = nearest(town, item);
    if (edge) return { x: roadWidth(edge) / roadWidth(), z: 1 };
  }
  return { x: 1, z: 1 };
}

function carDrop(town, toy) {
  const hit = nearest(town, toy);
  if (!onRoad(hit, 0.31)) return 'Setze das Auto auf eine Straße.';
  const { a, b, edge, at } = hit;
  const dx = b.x - a.x, dz = b.z - a.z;
  const { direction } = profile(edge);
  const reverse = direction === 'reverse' ||
    (direction === 'both' && dx * (toy.z - at.z) - dz * (toy.x - at.x) < 0);
  const grade = gradeAt(town, hit);
  return { yaw: Math.atan2(dx, dz) + (reverse ? Math.PI : 0), y: Math.max(0, grade.height),
    deck: edge.structure ?? 'ground' };
}

// Work from the full saved layout, even when some packs are hidden.
// Only the final release creates a history snapshot. Live poses, grip
// offsets and preview heights never become fields in a saved town.
export function moveToy(town, grip, p, preview = false) {
  const { list, index } = grip, original = town[list][index];
  let toy = transformToy(grip, p), placement, error, lines;
  const garage = isParkingLot(toy);
  if (grip.turn) delete toy.frontage;
  else if (list === 'items') snapBuilding(town, toy);
  if (garage) {
    const items = town.items.filter(o => o !== original);
    delete toy.curb;
    delete toy.node;
    placement = planParking({ ...town, items }, toy, original.variant);
  } else if (list === 'notes') {
    placement = planNote({ ...town, notes: town.notes.filter(o => o !== original) }, toy, original.variant);
  } else if (list === 'cars') placement = carDrop(town, toy);
  if (typeof placement === 'string') error = placement;
  else if (placement) Object.assign(toy, placement, { id: original.id });
  if (list === 'items') toy.y = toy.type === 'airfield' ? 0 : heightAt(town, toy);

  let posts;
  if (toy.type === 'lightPost') {
    const other = town.items.find(o => o.type === 'lightPost' && o.pair === toy.pair && o !== original);
    if (!other || !fitsGarland(toy, other)) error = 'Halte die Pfosten der Lichterkette in Reichweite.';
    if (other) lines = [[{ ...other, y: heightAt(town, other) }, toy]];
  } else if (toy.type === 'alpine' && toy.variant === 3) {
    posts = cablePairs(town.items).get(toy.pair).map(o => o === original ? toy : { ...o });
    error = alignCable({ items: posts }, toy.pair);
    lines = [posts.map(o => ({ x: o.x, z: o.z, y: heightAt(town, o) }))];
  }
  if (error || preview) return { toy, error, lines };
  const delta = (toy.yaw ?? 0) - (grip.toy.yaw ?? 0);
  if (distance(toy, grip.toy) < 1e-6 && Math.cos(delta) > 1 - 1e-12) return { toy };
  const next = structuredClone(town);
  const item = next[list][index];
  item.x = toy.x;
  item.z = toy.z;
  if (list === 'cars') item.deck = toy.deck;
  else if (toy.yaw != null) item.yaw = toy.yaw;
  if (garage) {
    delete item.curb;
    delete item.node;
    if (toy.curb) item.curb = toy.curb;
    else item.node = toy.node;
  }
  if (toy.frontage) item.frontage = toy.frontage;
  else delete item.frontage;
  if (posts) {
    const line = cablePairs(next.items).get(toy.pair);
    line.forEach((post, i) => { post.yaw = posts[i].yaw; });
  }
  if (toy.type === 'alpine' && toy.variant === 1 && !grip.turn) {
    error = addSummit(next, item);
    if (error) return { error };
  }
  return { toy, next, resetCars: garage, car: list === 'cars' ? item : null };
}
