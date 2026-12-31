import * as T from 'three';
import { AirTraffic } from './air-traffic.js';
import { makeModel } from './models.js';

// Town units are scaled into the actual room. On the non-XR turntable
// the whole board is visible, so keep more of the flight in frame.
export function skyTraffic(world, batch) {
  const schedule = new AirTraffic();
  const models = [0, 1].map(i => batch(makeModel('aircraft', i)));
  const sky = new T.Group();
  world.add(sky);
  function step(dt) {
    schedule.advance(dt);
    while (sky.children.length > schedule.planes.length) sky.remove(sky.children.at(-1));
    schedule.planes.forEach((f, index) => {
      const p = schedule.pose(f);
      let origin = sky.children[index];
      if (!origin) {
        origin = new T.Group();
        const mesh = models[0].clone();
        mesh.name = 'aircraft';
        origin.add(mesh);
        sky.add(origin);
      }
      origin.position.set(p.origin?.x ?? 0, 0, p.origin?.z ?? 0);
      origin.rotation.y = p.origin?.yaw ?? 0;
      const plane = origin.children[0];
      plane.geometry = models[p.variant].geometry;
      plane.visible = p.scale > 0.001;
      plane.scale.setScalar(p.scale);
      plane.position.set(p.x, p.y, p.z);
      plane.rotation.set(p.pitch, p.yaw, p.roll, 'YXZ');
    });
  }
  function sync(items) {
    schedule.sync(items, Math.min(0.21, world.scale.x));
    step(0);
  }
  return { sync, step };
}
