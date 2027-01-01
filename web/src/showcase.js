import { addMeadow } from './meadow.js';
import { addFreighter } from './freight.js';
import { addRail } from './rail.js';
import { addWater } from './water.js';
import { addCable } from './cable.js';
import { addPath, blank, point } from './map.js';
import { firstServiceCar } from './services.js';
import { isAnimal } from './wildlife.js';

// The inner lane runs clockwise past six pickup points and their depots.
// The outer lane carries the sweeper, ice cream van and ordinary traffic.
export function showcase() {
  const town = { ...blank(), size: 35 };
  const loop = [];
  function corner(x, z, quarter) {
    for (let i = 0; i <= 8; i++) {
      const a = (quarter + i / 8) * Math.PI / 2;
      loop.push(point(x + 3 * Math.cos(a), z + 3 * Math.sin(a)));
    }
  }
  corner(-5, -3.5, 2);
  corner(9, -3.5, 3);
  corner(9, 3.5, 0);
  corner(-5, 3.5, 1);
  addPath(town, [...loop, loop[0]]);

  function put(type, variant, x, z, yaw = 0) {
    const item = { type, variant, x, z, yaw };
    if (type === 'airfield' || type === 'alpine' || isAnimal(item)) item.id = town.serial++;
    town.items.push(item);
  }
  function drive(variant, x, z) {
    town.cars.push({ id: town.serial++, variant, x, z });
  }

  // Stagger the vehicles so the first jobs start a few seconds apart.
  const left = -Math.PI / 2,
    back = Math.PI;
  const routes = [
    // Depot, vehicle, direction the buildings face.
    [[0.4, -9.2], [-5, -6.08], 0],
    [[8.6, -9.2], [-0.6, -6.08], 0],
    [[14.68, 1.65], [2.7, -6.08], left],
    [[3.8, 9.2], [8.6, -6.08], back],
    [[-4.5, 9.2], [11.58, -2.8], back],
    [[-5.24, -2.8], [11.58, 3.5], -left],
  ];
  routes.forEach(([depot, vehicle, yaw], i) => {
    put('depot', i, ...depot, i === 5 ? left : yaw);
    drive(firstServiceCar + i, ...vehicle);
  });
  drive(5, -0.75, -6.92);
  drive(6, 12.42, 0.15);
  drive(8, 2.7, 6.92);
  drive(10, -8.42, -0.6);
  put('depot', 6, -2.31, -9.98);
  drive(firstServiceCar + 6, -3, 6.92);
  put('depot', 9, 9.64, 3.11, -left);
  drive(firstServiceCar + 9, 8.9, -6.92);

  // Main square. Leave a promenade between the rides and the food stalls.
  put('ride', 1, -1.65, -2.12);
  put('ride', 0, 2.35, -2.49);
  put('ride', 2, 6.4, -2.12);
  for (let i = 0; i < 4; i++) put('stall', i, -2.23 + i * 3.04, 2.56);
  put('park', 4, 9.49, -1.56);

  // The return leg of the biplane passes over the west side of the loop.
  put('airfield', 0, -14.2, 0);
  put('airport', 0, -11.18, -5.36, -0.7);
  put('airport', 2, -11.45, -8.64, -0.2);
  put('neighbourhood', 0, -7.06, -8.63, 0.46);
  put('neighbourhood', 1, 4.47, -11.23);
  put('neighbourhood', 2, 13.23, -7.64, -0.8);
  put('neighbourhood', 3, 13.23, 7.64, -2.31);
  put('neighbourhood', 4, 0, 11.39, back);
  put('construction', 0, 8.86, -12.41);

  // The lights span the bend on the way to the market.
  const pair = town.serial++;
  for (const [x, z] of [[8.97, 4.8], [11.54, 8.64]]) {
    town.items.push({ type: 'lightPost', variant: 0, x, z, yaw: 0, pair });
  }
  put('nightMarket', 0, 10.35, 11.62, 0.14);
  put('nightMarket', 2, 13.31, 11.71, -0.26);
  put('nightMarket', 3, 15.94, 10.22, -0.98);
  put('nightMarket', 1, 15.97, 7.23, left);
  put('nightMarket', 4, 7.47, 12.46, -2.52);
  put('harbor', 2, 12.65, -10.62, 1.88);

  addMeadow(town, [point(-13.8, 10.1), point(-8.1, 8.6), point(-6.5, 5.2)]);
  addMeadow(town, [point(-5.4, -2.3), point(-5.1, 3.2)]);
  // A small farm south of the airport.
  put('barn', 0, -11.67, 6.39, 0.5);
  put('animal', 0, -8.89, 6.61, 0.31);
  put('animal', 1, -11.81, 9.35, 1.17);
  put('animal', 2, -9.55, 9.12, -0.76);
  put('animal', 3, -7.46, 9.33, -0.4);
  put('animal', 4, -5.29, 1.61, 0.7);
  put('animal', 5, -5.56, -0.52, -0.8);

  // Two clearings beyond the runway approaches, one beside the farm.
  put('woodland', 1, -15.75, 10.45, 0.71);
  put('woodland', 0, -13.69, 11.1, -0.92);
  put('woodland', 2, -11.9, 12.36, -1.2);
  put('woodland', 6, -15.75, 12.64);
  put('woodland', 3, -9.62, 12.52, -0.72);
  put('woodland', 7, -13.53, -10.88);
  put('woodland', 4, -15.98, -10.2, 0.6);
  put('woodland', 5, -11.47, -11.74, -0.51);
  const trees = [
    [-10.28, -2.79], [-9.68, -1.48], [-9.56, 1.03], [-4.88, 3.72],
    [9.44, -3.91], [9.63, 0.91],
    [-9.68, -10.66], [2.28, -10.79], [6.55, -10.25],
    [10.76, -9.36], [14.45, 4.5], [10.49, 8.91],
    [7.6, 10.36], [6, 10.82], [2.06, 11.23], [-2.42, 10.69],
    [-6.19, 11.18], [-11.47, 4.04], [-13.94, 8.64], [-9.84, 10.99],
    [-16.12, 8.68], [-16.1, -12.35], [-13.12, -12.65],
  ];
  trees.forEach(([x, z], i) => put('tree', i % 5, x, z));
  // The rescue flight crosses the board, from the front to the mountains.
  put('alpine', 0, 4.2, 12.2, -0.5);
  put('alpine', 1, -5.4, -11.7, 0.28);
  put('alpine', 2, -8.45, -12.3, 0.35);
  addCable(town, point(-3.1, -13.14), point(6.8, -13.16));
  // The river flows down the eastern side of the board into a second lake.
  addWater(town, 'lake', [
    point(14.1, -11.8), point(14.62, -12.64), point(15.52, -13.1), point(16.2, -12.58),
    point(16.89, -12.31), point(17, -11.8), point(16.36, -10.71), point(15.31, -10.36),
    point(14.43, -10.95),
  ]);
  addWater(town, 'river', [
    point(15.52, -11.54), point(15.65, -9.6), point(15.98, -8.6), point(15.87, -7.57),
    point(15.15, -5.7), point(15.96, -3.76), point(15.97, -1.62),
  ]);
  addWater(town, 'lake', [
    point(14.72, -1.3), point(15.37, -2.04), point(16.23, -2.32), point(17.04, -1.3),
    point(16.82, -0.65), point(16.06, -0.16), point(15.65, -0.51), point(15.02, -0.58),
  ]);
  addRail(town, 0, [point(-16.42, -8.05), point(-16.42, 7.22)]);
  addFreighter(town, point(15.52, -11.54), point(15.97, -1.62));
  return town;
}
