import { addPath, blank, point } from './map.js';
import { addWater } from './water.js';
import { addRail } from './rail.js';
import { addFerry } from './ferry.js';
import { addFreighter } from './freight.js';
import { addFence } from './fences.js';

// A second tour keeps the moving parts visible without crowding the town square.
export function harborTown() {
  const town = { ...blank(), size: 35 };
  function put(type, variant, x, z, yaw = 0, props) {
    const item = { type, variant, x, z, yaw, ...props };
    if (type === 'dig' || type === 'balloon') item.id = town.serial++;
    town.items.push(item);
  }
  addWater(town, 'lake', [
    point(-5, 0), point(-4.84, -1.42), point(-3.55, -2.25), point(-2.87, -4.13),
    point(-1.32, -4.96), point(0.35, -4.8), point(1.85, -3.4), point(3.82, -2.87),
    point(4.86, -1.56), point(5, 0), point(4.64, 1.65), point(3.04, 2.74),
    point(2.57, 4.13), point(0.83, 4.78), point(-0.49, 4.56), point(-1.54, 3.38),
    point(-3.57, 3.08), point(-4.65, 1.83),
  ]);
  addWater(town, 'river', [
    point(-7.3, -9.5), point(-5.4, -10.2), point(-3.3, -10.1), point(-0.2, -8.7),
    point(2.4, -8.9), point(5.1, -10.4), point(8.7, -10.4),
  ]);
  addFreighter(town, point(-7.3, -9.5), point(8.7, -10.4));
  put('harbor', 2, -7.7, -12.35, 0.1);
  put('harbor', 2, 9.4, -7.4, -2.91);
  put('harbor', 3, 5.2, -4.7, -0.5);

  addPath(town, [point(-16, 0), point(-7, 0)]);
  addPath(town, [point(7, 0), point(14.8, 0)]);
  addFerry(town, point(-7, 0), point(7, 0));
  town.cars.push(
    { id: town.serial++, variant: 0, x: -9.65, z: 0.42 },
    { id: town.serial++, variant: 8, x: 13.7, z: -0.42 },
  );
  addRail(town, 1, [point(-11.6, -12.9), point(-11.6, 12.9)]);
  addRail(town, 4, [point(-11.6, 5.9), point(-16.1, 12.1)]);
  put('rail', 5, -13.55, -4.8, Math.PI / 2);
  put('rail', 5, -9.65, 9.6, -Math.PI / 2);
  put('balloon', 2, -14.65, -10.94, 0.3);
  put('balloon', 0, 13.9, 9.95, -0.6);
  put('balloon', 3, -6.95, 9.18);
  put('balloon', 3, 13.45, -9.61);
  put('balloon', 4, 0.5, -12.35);

  // The museum displays a complete skeleton. Fossils beside it show the
  // same fragments that the brush reveals during a player-led excavation.
  put('dig', 2, 9.1, 5.18, -0.63, { progress: 3 });
  put('dig', 0, 9.4, 9.14, 0.4, { progress: 2 });
  const pasture = [point(-5.1, 6.32), point(6.28, 6.32), point(6.28, 12.8), point(-5.1, 12.8)];
  pasture.forEach((start, i) => addFence(town, start, pasture[(i + 1) % pasture.length]));
  put('dig', 3, -2.94, 8.6, 0.58);
  put('dig', 4, 0.43, 10.77, -0.72);
  put('dig', 5, 3.84, 8.4, -0.46);
  put('house', 0, -7.1, 3.76, 2.26);
  put('house', 2, 12.62, 4.86, -2.53);
  put('windmill', 0, 14.93, -4.5, -0.39);
  put('neighbourhood', 4, -7.45, -4.96, 0.42);
  put('shop', 0, -15.48, 3.88, 1.97);
  const trees = [
    [-16.41, -7.63], [-14.45, -7.64], [-13.48, -2.54], [-15.57, -2.72],
    [-13.67, 5.12], [-16.22, 6.48], [-15.05, 7.72], [-9.55, 11.92],
    [-8.04, 12.15], [-9.48, 5.32], [-8.05, 6.13], [-5.62, -6.54],
    [-4.3, -6.29], [-4.8, -4.7], [-8.8, -3.09], [-3.08, -12.46],
    [3.8, -12.3], [3.23, -6.5], [6.8, -12.28], [7.54, -3.23],
    [9.5, -3.92], [10.45, -2.66], [12.93, -6.61], [15.55, -7.82],
    [15.86, -10.62], [16.12, -12.21], [11.64, -11.85], [4.67, 4.51],
    [6.48, 3.28], [6.28, 4.59], [8.52, 11.71], [10.14, 12.17],
    [12.26, 7.21], [15.54, 6.03], [15.54, 7.55], [15.95, 11.75],
    [-3.88, 11.88], [5.06, 11.62],
  ];
  trees.forEach(([x, z], i) => put('tree', (i * 3) % 5, x, z));
  return town;
}
