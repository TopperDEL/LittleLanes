import * as T from 'three';

// Rear and front lens centres on the chassis, clear of brushes and tools.
const lenses = {
  5: [0.49, 0.49, 0.255], 17: [0.55, 0.27, 0.255], 18: [0.55, 0.4, 0.255],
  23: [0.51, 0.54, 0.255], 24: [0.51, 0.54, 0.255], 25: [0.32, 0.5, 0.193],
};
const standard = [0.55, 0.55, 0.255];
export const lensPositions = variant => lenses[variant] ?? standard;

export function indicatorSide({ path, speed }) {
  const end = path.at + Math.max(2.2, speed * 1.35);
  // Sample zero is behind us. Rerouting replaces the future samples.
  for (let i = 1; i < path.samples.length; i++) {
    const p = path.samples[i];
    if (p.s > end) break;
    if (p.turn) return p.turn;
  }
  return 0;
}

export function indicators(world) {
  const light = new T.MeshBasicMaterial({ color: 0xffb414, toneMapped: false });
  const glow = new T.MeshBasicMaterial({
    color: 0xff7600, opacity: 0.22, transparent: true, depthWrite: false, toneMapped: false,
  });
  const lens = new T.InstancedMesh(new T.IcosahedronGeometry(0.067, 1), light, 128);
  const halo = new T.InstancedMesh(new T.IcosahedronGeometry(0.132, 1), glow, 128);
  lens.name = 'indicators';
  lens.visible = halo.visible = lens.frustumCulled = halo.frustumCulled = false;
  world.add(lens, halo);
  const matrix = new T.Matrix4(), local = new T.Matrix4(), base = new T.Object3D();
  function show(traffic, liftedCar) {
    let count = 0;
    for (const driver of traffic.drivers) {
      const car = driver.pose;
      if (car.breakdown || car.hidden || car.id === liftedCar || car.ferry != null || (car.parking != null && !driver.parkingSignal && !car.roadside)) continue;
      const age = car.curbStop?.age ?? car.assistance?.age ?? (driver.accident?.stopped ? driver.accident.age : null);
      const side = age == null ? driver.parkingSignal || indicatorSide(driver) : 0;
      if (!side && age == null) continue;
      if ((age ?? traffic.time + Math.abs(car.id) * 0.17) % 0.8 >= 0.4) continue;
      base.position.set(car.x, 0.014 + (car.height ?? 0), car.z);
      base.rotation.set(car.pitch ?? 0, car.yaw, 0, 'YXZ');
      base.scale.setScalar(car.scale ?? 1);
      base.updateMatrix();
      const [rear, front, y] = lensPositions(car.variant);
      for (let i = 0; i < (side ? 2 : 4) && count < lens.instanceMatrix.count; i++) {
        const x = (side || (i < 2 ? -1 : 1)) * 0.215;
        matrix.multiplyMatrices(base.matrix, local.makeTranslation(x, y, i % 2 ? front : -rear));
        lens.setMatrixAt(count, matrix);
        halo.setMatrixAt(count++, matrix);
      }
    }
    lens.count = halo.count = count;
    lens.visible = halo.visible = count > 0;
    if (count) lens.instanceMatrix.needsUpdate = halo.instanceMatrix.needsUpdate = true;
  }
  return { show, materials: [light, glow] };
}
