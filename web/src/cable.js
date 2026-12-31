import { distance, project, radius, roadWidth, validPoint } from './map.js';
import { fenceBlocks, segmentGap } from './fences.js';
import { garlands } from './garlands.js';
import { runwayRoadOverlap } from './runway.js';

export const MIN_CABLE = 4, MAX_CABLE = 22;
const clearance = radius('alpine', 3);

export function cablePairs(items) {
  const pairs = new Map();
  for (const item of items) {
    if (item?.type !== 'alpine' || item.variant !== 3) continue;
    if (!pairs.has(item.pair)) pairs.set(item.pair, []);
    pairs.get(item.pair).push(item);
  }
  return pairs;
}

function touches(item, a, b) {
  if (item === a || item === b) return false;
  return item.type === 'airfield' ? runwayRoadOverlap(item, a, b, clearance)
    : distance(item, project(item, a, b)) < radius(item) + clearance;
}

export function cableBlocks(town, item) {
  for (const [a, b] of cablePairs(town.items).values()) {
    if (b && touches(item, a, b)) return true;
  }
  return false;
}

// The gondola needs the full path between the pylons. Low fences and
// street traffic fit beneath it, but elevated decks and wires do not.
function obstruction(town, candidate) {
  const pairs = cablePairs(town.items);
  if (!pairs.size) return '';
  const lights = garlands(town.items);
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  for (const [pair, ends] of pairs) {
    // Pointer previews run every frame. Adding a line can only change
    // collisions involving that line, whereas a resize must check all.
    if (candidate !== undefined && pair !== candidate) continue;
    if (ends.length !== 2 || !ends.every(validPoint)) return 'Die Seilbahn braucht zwei Masten.';
    const [a, b] = ends, length = distance(a, b);
    if (length < MIN_CABLE - 1e-6) return 'Stelle die Masten weiter auseinander.';
    if (length > MAX_CABLE + 1e-6) return 'Stelle die Masten näher zusammen.';
    if (fenceBlocks(town, a) || fenceBlocks(town, b)) return 'Ein Mast steht auf dem Zaun.';
    for (const item of town.items) if (touches(item, a, b))
      return item.type === 'airfield' ? 'Halte die Flugbahn frei.' : 'Ein Spielzeug steht der Seilbahn im Weg.';
    for (const edge of town.edges) {
      const start = nodes.get(edge.a), end = nodes.get(edge.b);
      const gap = roadWidth(edge) / 2 + clearance;
      if (edge.structure === 'bridge' && segmentGap(a, b, start, end) < gap)
        return 'Die Seilbahn braucht Abstand zur Brücke.';
      for (const p of ends) {
        if (distance(p, project(p, start, end)) < gap - 0.13)
          return 'Stelle die Masten neben die Straße.';
      }
    }
    for (const [other, [c, d]] of pairs) {
      if (pair !== other && c && d && segmentGap(a, b, c, d) < 2 * clearance)
        return 'Zwei Seilbahnen dürfen sich nicht kreuzen.';
    }
    for (const [c, d] of lights.values()) {
      if (c && d && segmentGap(a, b, c, d) < clearance)
        return 'Die Seilbahn kreuzt eine Lichterkette.';
    }
  }
  return '';
}

export function cableConflict(town) {
  return !!obstruction(town);
}

export function addCable(town, a, b) {
  if (town.items.length > 198) return 'Für die Masten brauchst du zwei freie Plätze.';
  if (!a || !b || !validPoint(a) || !validPoint(b)) return 'Wähle zwei Punkte auf der Spielfläche.';
  const pair = town.serial;
  const ends = [a, b].map(({ x, z }, i) => {
    const other = i ? a : b;
    return { type: 'alpine', variant: 3, x, z, yaw: Math.atan2(other.x - x, other.z - z), pair, id: pair + i + 1 };
  });
  const error = obstruction({ ...town, items: [...town.items, ...ends] }, pair);
  if (error) return error;
  town.items.push(...ends);
  town.serial += 3;
  return '';
}
