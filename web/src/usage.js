import { distance } from './map.js';
import { metres } from './scale.js';

// Count each built centreline once, independently of lanes and direction.
export function usage(town) {
  const nodes = new Map(town.nodes.map((n) => [n.id, n]));
  const length = town.edges.reduce((sum, e) => sum + distance(nodes.get(e.a), nodes.get(e.b)), 0);
  const objects = town.items.length + (town.fences?.length ?? 0) + (town.water?.length ?? 0) +
    (town.rails?.length ?? 0) + (town.ferries?.length ?? 0) + (town.freighters?.length ?? 0) +
    (town.notes?.length ?? 0) + (town.terrain?.length ?? 0) + (town.meadows?.length ?? 0);
  return { road: length * metres(town), objects, cars: town.cars.length };
}

export function usageLabel(town, moving = town.cars.length, automatic = 0) {
  const { road, objects, cars: saved } = usage(town);
  const cars = saved + automatic;
  return [
    road.toFixed(2).replace('.', ',') + ' m Straße',
    objects + (objects === 1 ? ' Objekt' : ' Objekte'),
    moving < cars ? moving + ' von ' + cars + ' unterwegs' : cars + (cars === 1 ? ' Auto' : ' Autos'),
  ].join('   ·   ');
}
