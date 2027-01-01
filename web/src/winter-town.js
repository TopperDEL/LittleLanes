import { addMeadow } from './meadow.js';
import { addPath, blank, point } from './map.js';
import { planNote } from './music.js';
import { addParking } from './parking.js';

// The plough can return to the depot on the short spur before spring.
// The musical cars keep playing on the separate loop.
export function winterTown() {
  const town = { ...blank(), size: 35, notes: [] };
  function put(type, variant, x, z, yaw = 0) {
    const item = { type, variant, x, z, yaw };
    if (type === 'winter' || type === 'music' || type === 'depot') item.id = town.serial++;
    town.items.push(item);
  }
  function drive(variant, x, z) {
    town.cars.push({ id: town.serial++, variant, x, z });
  }
  addPath(town, [point(-14, -7), point(10, -7)]);
  addParking(town, point(10, -7));
  drive(1, 6, -6.58);
  drive(8, -5, -6.58);
  put('parking', 1, 8.6, -10.35, -0.25);
  put('parking', 2, 8.6, -4.5, Math.PI);

  const loop = [];
  function corner(x, z, quarter) {
    for (let i = 0; i <= 8; i++) {
      const a = (quarter + i / 8) * Math.PI / 2;
      loop.push(point(x + 2.8 * Math.cos(a), z + 2.8 * Math.sin(a)));
    }
  }
  corner(-11.2, 0.8, 2);
  corner(11.2, 0.8, 3);
  corner(11.2, 8.7, 0);
  corner(-11.2, 8.7, 1);
  addPath(town, [...loop, loop[0]]);
  // The return phrase has the same rhythm but ends on the tonic.
  function phrase(z, sign, notes) {
    notes.forEach((v, i) => {
      const x = sign * [-9, -6.75, -4.5, 0, 2.25, 4.5, 9][i];
      const note = planNote(town, point(x, z), v);
      if (typeof note !== 'string') {
        town.notes.push(note);
        town.serial++;
      }
    });
  }
  phrase(-2, 1, [0, 1, 2, 6, 2, 3, 4]);
  phrase(11.5, -1, [4, 3, 2, 6, 2, 1, 0]);
  drive(26, -9.75, -1.58);
  drive(27, 8, 11.08);
  drive(28, -11.2, 11.08);
  drive(29, 9.8, -1.58);
  put('depot', 6, -2.46, -9.55);
  addMeadow(town, [point(-9.2, 6), point(-4.4, 4), point(1.6, 5.6), point(9.8, 4.3)]);
  put('winter', 0, -2.6, 4.6, -0.35);
  put('winter', 1, -8.48, 4.96, 0.51);
  put('winter', 2, -6.8, 8.5);
  put('winter', 3, 1.57, 6.7);
  put('winter', 1, 8.9, 2.04, -0.48);
  put('winter', 2, 10.77, 5.77);
  put('music', 5, 4.5, 0.85, -0.35);
  put('music', 5, 6.85, 8.65, -0.42);
  put('winter', 1, 3.75, -11.37, -0.2);
  put('winter', 3, -12.91, -10.94);
  put('house', 0, -8.86, -11.65, 0.25);
  put('neighbourhood', 0, -4.68, -11.08);
  put('house', 1, -0.42, -11.92, -0.31);
  const trees = [
    [-16.1, -10.9], [-15.6, -12.7], [-11.2, -12.94], [-6.91, -9.67],
    [-8.95, 0.68], [1.73, -10.18], [6.8, -12.6], [10.8, -12.08], [12.5, -11.73],
    [15.63, -12.13], [-15.96, -3.64], [-13.48, -4.2], [-10.59, -4.55],
    [-8.64, -4.66], [-3.02, -4.45], [3.77, -4.49], [13.35, -3.05],
    [-16.34, 3.22], [-16.35, 4.89], [-15.51, 10.83], [-14.14, 12.62],
    [16.13, 1.34], [16.27, 6.38], [15.82, 10.53], [14.32, 12.52],
    [-11.59, 2.6], [-10.98, 7.43], [-9.09, 8.94], [-5.62, 1.42],
    [0.61, 1.41], [1.62, 2.8], [5.99, 4.15], [8.52, 5.34], [10.26, 8.85],
  ];
  trees.forEach(([x, z], i) => put('tree', i % 2 ? 4 : 1, x, z));
  return town;
}
