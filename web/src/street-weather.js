import * as T from 'three';
import { makeModel } from './models.js';

// No special weather plots. Leaves drift down onto the asphalt and snow
// builds up in patches. All particles share one instanced draw call.
export function streetWeather(world, batch) {
  const count = 18, capacity = 16 * count;
  const colors = [0xffcb39, 0xcb5825, 0xf59623, 0xf45c20, 0xb69b28, 0xffe083].map(n => new T.Color(n));
  const white = new T.Color(0xf6fdff);
  const scatter = new T.InstancedMesh(new T.IcosahedronGeometry(0.5, 0), new T.MeshLambertMaterial(), capacity);
  scatter.frustumCulled = false;
  scatter.name = 'street-weather';
  scatter.count = 0;
  scatter.visible = false;
  const stranded = batch(makeModel('stop', 8).getObjectByName('load'));
  stranded.name = 'breakdown';
  stranded.visible = false;
  world.add(scatter, stranded);
  const pose = new T.Object3D();

  function step(stops) {
    let n = 0;
    stranded.visible = false;
    if (stops) for (const job of stops.values()) {
      if (!(job.amount > 0) || job.car != null) continue;
      const { x, z, yaw, amount, variant } = job;
      if (variant === 8) {
        stranded.visible = true;
        stranded.position.set(x, -0.07, z);
        stranded.rotation.y = yaw - Math.PI / 2;
        continue;
      }
      const snow = variant === 7, sin = Math.sin(yaw), cos = Math.cos(yaw);
      for (let i = 0; i < count && n < capacity; i++) {
        const amountHere = Math.min(1, amount * count - i);
        if (amountHere <= 0) break;
        const angle = 2.4 * i + x + z;
        const air = (1 - amountHere) ** 2;
        const across = Math.sin(angle) * (0.25 + 0.17 * (i % 3)) + air * 0.23;
        const along = Math.cos(angle) * (0.6 + 0.19 * (i % 5));
        pose.position.set(x + across * cos + along * sin, 0.057 + air * 0.85, z - across * sin + along * cos);
        pose.rotation.set(air, angle + air * 3, 0.09 + air);
        if (snow) pose.scale.set(0.45, 0.09, 0.61);
        else pose.scale.set(0.16, 0.055, 0.31);
        pose.scale.multiplyScalar(Math.min(1, amountHere * 4));
        pose.updateMatrix();
        scatter.setMatrixAt(n, pose.matrix);
        scatter.setColorAt(n++, snow ? white : colors[i % colors.length]);
      }
    }
    scatter.count = n;
    scatter.visible = n > 0;
    if (n) scatter.instanceMatrix.needsUpdate = scatter.instanceColor.needsUpdate = true;
  }
  return { step, material: scatter.material };
}
