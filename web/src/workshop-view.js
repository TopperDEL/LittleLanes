import * as T from 'three';
import { workshopLayout } from './workshop.js';
import { liftPlatform } from './road-stops.js';
import { mechanic } from './mechanic-view.js';
import { appearance } from './appearance.js';

const { smoothstep, lerp } = T.MathUtils;

// Step out of the side door, round the guide post and work between the
// tracks. Turn to face the return walk before the platform descends.
function service(worker, p) {
  const u = Math.min(p, 1 - p);
  const aisle = smoothstep(u, 0, 0.19), across = smoothstep(u, 0.16, 0.28);
  const lift = smoothstep(u, 0.26, 0.325);
  const turn = smoothstep(u, 0.152, 0.208), face = smoothstep(u, 0.234, 0.295);
  const { person, pose, wrench } = worker;
  person.position.set(-0.134 + 0.45 * across, workshopLayout.ground, -0.83 + 1.28 * aisle);
  person.rotation.y = Math.PI / 2 * (p < 0.5 ? turn - face : turn + face - 2);
  pose({
    stride: Math.sin(Math.PI * (6 * aisle + 2 * across)) * (p < 0.5 ? 1 : -1),
    lift: 0.465 + lift * 0.535,
    overhead: true,
    work: lift * Math.sin(22 * Math.PI * p),
  });
  // Carry the long spanner close in the narrow aisle. Lift it over the
  // shoulder on the return turn so it clears the parked tow truck.
  const carry = p < 0.5 ? 0 : smoothstep(u, 0.1, 0.16) - smoothstep(u, 0.23, 0.278);
  wrench.rotation.z = lerp(0.055, wrench.rotation.z, lift);
  wrench.rotation.x = lerp(wrench.rotation.x, -Math.PI, carry);
}

export function workshopView(world, batch, parts) {
  const { liftX, liftZ, ground } = workshopLayout;
  const model = new T.Group();
  liftPlatform(model, parts);
  const baked = batch(model);
  // One overlay for the whole town, including lowered, unoccupied lifts.
  const platforms = new T.InstancedMesh(baked.geometry, baked.material, 200);
  platforms.name = 'workshop-lifts';
  platforms.frustumCulled = false;
  platforms.castShadow = platforms.receiveShadow = true;
  platforms.instanceMatrix.setUsage(T.DynamicDrawUsage);
  platforms.count = 0;
  world.add(platforms);

  const building = new T.Object3D(), matrix = new T.Matrix4();
  const lifts = new Map(), crew = new Map();
  function show(cars = [], depots = []) {
    lifts.clear();
    for (const car of cars) if (car.lift) lifts.set(car.lift.id, car.lift);
    for (const worker of crew.values()) worker.present = false;
    platforms.count = 0;
    for (const depot of depots) {
      if (depot.variant !== 6) continue;
      const { item } = depot;
      const lift = lifts.get(item.id);
      building.position.set(item.x, depot.y ?? 0, item.z);
      building.rotation.y = item.yaw ?? 0;
      building.updateMatrix();
      matrix.makeTranslation(liftX, ground + (lift?.height ?? 0), liftZ).premultiply(building.matrix);
      platforms.setMatrixAt(platforms.count++, matrix);

      const working = lift?.progress > 0 && lift.progress < 1;
      let worker = crew.get(item.id);
      if (!worker && working) {
        const root = parts.group(world, 0, 0, 0);
        root.name = 'workshop-mechanic';
        const person = parts.group(root, 0, 0, 0);
        const pose = mechanic(person, batch, parts, appearance(item.id * 31 + 87), 0.25);
        worker = { root, person, pose, wrench: person.getObjectByName('wrench') };
        crew.set(item.id, worker);
      }
      if (!worker) continue;
      worker.present = true;
      worker.root.visible = working;
      if (working) {
        worker.root.position.copy(building.position);
        worker.root.quaternion.copy(building.quaternion);
        service(worker, lift.progress);
      }
    }
    if (platforms.count) platforms.instanceMatrix.needsUpdate = true;
    for (const [id, worker] of crew) {
      if (worker.present) continue;
      worker.root.removeFromParent();
      worker.root.traverse(o => o.geometry?.dispose());
      crew.delete(id);
    }
  }
  return { show, materials: [baked.material] };
}
