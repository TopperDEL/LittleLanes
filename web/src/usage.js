import { distance } from './map.js';
import { metres } from './scale.js';

// Count each built centreline once, independently of lanes and direction.
export function usage(town) {
  const nodes = new Map(town.nodes.map((n) => [n.id, n]));
  const length = town.edges.reduce((sum, e) => sum + distance(nodes.get(e.a), nodes.get(e.b)), 0);
  return { road: length * metres(town), objects: town.items.length, cars: town.cars.length };
}

export function usageLabel(town, moving = town.cars.length) {
  const { road, objects, cars } = usage(town);
  return [
    road.toFixed(2).replace('.', ',') + ' m Straße',
    objects + (objects === 1 ? ' Objekt' : ' Objekte'),
    moving < cars ? moving + ' von ' + cars + ' unterwegs' : cars + (cars === 1 ? ' Auto' : ' Autos'),
  ].join('   ·   ');
}
