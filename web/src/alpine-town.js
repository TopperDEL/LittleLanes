import { blank, point } from './map.js';
import { addTerrain, addSummit } from './terrain.js';
import { addCablePath } from './cable.js';
import { addRail, addTrain } from './rail.js';
import { addWater } from './water.js';
import { addFence } from './fences.js';

// Follow the passenger train past the village, take the cable car from
// the station meadow and watch the rescue from beside the mountain hut.
export function alpineTown() {
  const town = { ...blank(), size: 35 };
  function put(type, variant, x, z, yaw = 0) {
    const item = { type, variant, x, z, yaw };
    if (type === 'alpine' || type === 'animal') item.id = town.serial++;
    town.items.push(item);
    return item;
  }

  const peak = put('alpine', 1, 5.94, -8.67, -0.21);
  addSummit(town, peak);
  addTerrain(town, 0, [peak]);
  addTerrain(town, 0, [point(-2.01, -8.34), point(0.65, -7.64)]);
  addTerrain(town, 0, [point(0.65, -7.64)]);
  addTerrain(town, 0, [point(9.73, -7.48), point(11.57, -6.62)], 3.64);
  addTerrain(town, 0, [point(4.22, -6.55)]);
  addTerrain(town, 0, [point(0.82, -4.75)], 2.75);
  put('alpine', 2, 0.62, -7.47, 0.38);
  put('alpine', 0, 9.29, 4.18, -0.64);
  addWater(town, 'lake', [
    point(-14.63, -8.63), point(-12.72, -10.19), point(-9.45, -10.46), point(-7.65, -9.19),
    point(-7.02, -7.1), point(-8.04, -5.23), point(-10.49, -4.46), point(-11.49, -5.75),
    point(-13.67, -6.49),
  ]);

  const loop = [
    point(-13.76, -0.76), point(-8.13, -2.05), point(0, -0.86), point(9.88, -1.32),
    point(14.55, 1.28), point(14.04, 8.04), point(8.81, 11.46),
    point(-9.75, 11.46), point(-14.49, 8.04),
  ];
  addRail(town, 4, [...loop, loop[0]]);
  addTrain(town, point(3, -1), 0);
  addTrain(town, point(-6.8, 11.46), 1);
  // Passengers ride from the village to the lift. The two freight yards
  // face the long sides of the loop, with space for their loading cranes.
  put('rail', 2, -6.82, 9.5);
  put('rail', 2, -4.32, 0.48, 3);
  put('rail', 5, -12.18, 3.79, -1.65);
  put('rail', 5, 12.32, 4.77, 1.49);
  addCablePath(town, [point(-10.81, 5.43), point(-6.96, 0.21), point(0.82, -3.43), point(4.22, -6.55)]);

  // The grazing area sits entirely inside the railway loop.
  const pen = [point(-2.81, 2.33), point(4.56, 2.33), point(4.56, 6.37), point(-2.81, 6.37)];
  pen.forEach((start, i) => addFence(town, start, pen[(i + 1) % pen.length]));
  put('animal', 2, -1.36, 4.77, -0.1);
  put('animal', 0, 0.73, 3.74, 0.77);
  put('animal', 2, 3.09, 4.85, -0.82);
  put('house', 0, -3.58, 8.97, 0.09);
  put('house', 2, -0.63, 8.56, -0.38);
  put('barn', 0, 3.11, 8.68, 0.39);
  put('house', 1, 6.29, 8.36, -0.31);

  const firs = [
    [-16.41, -11.81], [-14.04, -12.02], [-12.29, -11.64], [-10.49, -12.46], [-8.71, -11.97],
    [-6.18, -12.29], [-6.12, -10.94], [-16.14, -8.69], [-15.95, -6.67], [-14.29, -5.24],
    [-12.09, -4.13], [-8.71, -3.49], [-6.61, -4.8], [-5.66, -3.36], [-3.23, -3.63],
    [-2.27, -13.27], [1.71, -12.83], [9.07, -12.53], [11.63, -12.04], [13.61, -10.82],
    [15.77, -11.79], [15.14, -9.67], [16.17, -8.13], [15.81, -6.32], [16.42, -4.38],
    [14.94, -3.25], [13.64, -1.78], [11.81, -2.64], [8.14, -3.15], [7.06, -2.68],
    [-16.17, -3.17], [-15.71, -0.54], [-16.45, 1.24], [-15.84, 3.86], [-16.2, 6.31],
    [-16.34, 9.05], [-14.64, 10.96], [-13.12, 12.63], [-11.16, 12.96], [-9.48, 13.11],
    [-12.22, 1.37], [-10.37, 0.71], [-8.97, 0.59], [-11.26, 7.59], [-9.3, 8.17],
    [-6.67, 5.46], [-5.32, 4.81], [-4.3, 3.67], [-4.46, 6.3], [6, 2.06], [6.54, 4.72],
    [10.21, 1.09], [11.91, 2.24], [11.32, 7.28], [9.37, 8.53],
    [16.12, 1.73], [15.98, 3.62], [16.52, 5.28], [16.17, 7.76], [14.96, 9.58],
    [14.21, 11.57], [12.17, 11.77], [11.04, 13.24], [8.43, 13.03], [6.21, 13.19],
  ];
  firs.forEach(([x, z], i) => put('tree', i % 3 ? 4 : 1, x, z));
  return town;
}
