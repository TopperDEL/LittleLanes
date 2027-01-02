import * as T from 'three';
import { appearance } from './appearance.js';
import { driverHead } from './breakdown-view.js';

const orange = 0xff6116, white = 0xfff9eb, navy = 0x203353, steel = 0xc3deed;
const { smoothstep, lerp } = T.MathUtils;

export function mechanic(root, batch, parts, look = appearance(15), extension = 0) {
  return uniformedWorker(root, batch, parts, look, 'mechanic', extension);
}

// Service crews share articulated parts and the existing batched paint for
// room occlusion. Their uniforms and tools identify the different jobs.
export function uniformedWorker(root, batch, parts, look, role, extension = 0) {
  const { box, round, leaves } = parts;
  const mail = role === 'mail', garage = role === 'mechanic';
  const jacket = mail ? 0xffcb17 : orange, cap = role === 'bins' ? 0x008753 : jacket;
  function bake(parent, name, draw) {
    const g = new T.Group();
    draw(g);
    const mesh = batch(g);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
  const body = bake(root, 'coveralls', g => {
    round(g, jacket, 0, 0.083, 0, 0.101, 0.202, 0.91);
    round(g, navy, 0, 0.024, 0, 0.104, 0.036);
    box(g, steel, 0, 0.024, 0.105, 0.054, 0.029, 0.016);
    if (mail) {
      box(g, 0x854227, 0, 0.113, 0.093, 0.026, 0.235, 0.019).rotation.z = -0.75;
      box(g, 0x904327, -0.105, 0.053, -0.092, 0.095, 0.13, 0.154, 0.023);
      box(g, 0xcd7747, -0.147, 0.075, -0.092, 0.022, 0.066, 0.155);
      return;
    }
    round(g, white, 0, 0.082, 0, 0.101, 0.021);
    for (const s of [-1, 1]) {
      box(g, white, s * 0.048, 0.14, 0, 0.021, 0.107, 0.176);
      box(g, navy, s * 0.088, 0.024, -0.044, 0.041, 0.072, 0.084, 0.012);
    }
  });
  const face = bake(body, 'head', g => driverHead(g, parts, { ...look, accent: cap }));
  face.position.y = 0.305;
  const arms = [], boots = [];
  for (const s of [-1, 1]) {
    const arm = bake(body, garage && s > 0 ? 'wrench' : 'glove', g => {
      round(g, jacket, 0, -0.061, 0, 0.036, 0.147, 1.16, 8);
      round(g, mail ? navy : white, 0, -0.1, 0, 0.04, 0.023, 1, 8);
      leaves(g, mail ? look.skin : navy, 0, -0.158, 0, 0.086, 0.09, 0.09, 1);
      if (!garage || s < 0) return;
      box(g, steel, 0, -0.196 - extension / 2, 0, 0.026, 0.115 + extension, 0.021);
      box(g, steel, 0, -0.245 - extension, 0, 0.073, 0.03, 0.031, 0.009);
      for (const side of [-1, 1])
        box(g, steel, side * 0.032, -0.264 - extension, 0, 0.022, 0.049, 0.031, 0.008).rotation.z = side * 0.31;
    });
    arm.position.x = s * 0.109;
    arms.push(arm);
    const boot = bake(root, 'boot', g => {
      round(g, mail ? 0x244d91 : orange, 0, -0.048, 0, 0.041, 0.121, 1.08, 8);
      if (!mail) round(g, white, 0, -0.079, 0, 0.043, 0.018, 1, 8);
      box(g, navy, 0, -0.119, 0.018, 0.092, 0.062, 0.133, 0.024);
    });
    boot.position.x = s * 0.05;
    boots.push(boot);
  }
  function pose({ stride = 0, lift = 0, bend = 0, work = 0, overhead = false, reach = -1.29, oneHand = false } = {}) {
    body.position.y = 0.15 + 0.013 * stride ** 2 - 0.027 * bend;
    body.rotation.x = 0.48 * bend + 0.04 * stride ** 2;
    face.rotation.set(-0.19 + 0.28 * bend - (overhead ? 0.62 * lift : 0), 0.11 * work, 0.073 * stride);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, swing = side * stride;
      const pitch = boots[i].rotation.x = 0.54 * swing;
      boots[i].position.y = 0.15 * Math.cos(pitch) + (swing > 0 ? 0.121 : -0.049) * Math.sin(pitch);
      const tool = i ? 0.27 * work : 0;
      arms[i].position.y = 0.147 + (overhead ? 0.025 * lift : 0);
      const raised = oneHand && !i ? 0 : lift;
      arms[i].rotation.x = lerp(-0.03 - 0.52 * swing, (overhead ? -2.95 : reach) + tool, raised);
      arms[i].rotation.z = side * (0.17 + (overhead ? 0.18 : garage ? 0 : -0.17) * raised);
    }
  }
  pose();
  return pose;
}

const cab = 0.34;
const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// Work in the truck's frame, where +Z is the nose. Stop by the nearest
// bumper or wheel, leaving the triangle and the other driver to the left.
function approach(car, job) {
  const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
  const dx = job.x - car.x, dz = job.z - car.z, scale = car.scale ?? 1;
  const x = (dx * c - dz * s) / scale, z = (dz * c + dx * s) / scale;
  const yaw = (job.yaw ?? car.yaw) - car.yaw;
  const right = Math.cos(yaw), forward = Math.sin(yaw);
  const across = z * forward - x * right, along = -z * right - x * forward;
  const bumper = Math.abs(along) > Math.abs(across) * 1.65;
  const tight = !bumper && Math.abs(x) < 1 && Math.abs(z) < 1.28 && Math.abs(right) > 0.95;
  const clearance = tight ? Math.abs(x) / 2 : 0.535;
  const side = bumper ? 0.14 : Math.sign(across) * clearance;
  let end = (along > 0 ? 1 : -1) * (bumper ? 0.815 : 0.26);
  if (!bumper && Math.abs(z + end * right - side * forward - cab) < 0.22) end *= -1;
  const wheelX = x + side * right + end * forward, wheelZ = z + end * right - side * forward;
  const face = yaw + (bumper ? Math.atan2(-side, -end) : -Math.sign(side) * Math.PI / 2);
  const door = wheelX < 0 ? -1 : 1, step = door * clearance;
  const walk = Math.atan2(wheelX - step, wheelZ - cab);
  const steps = Math.max(1, Math.round(Math.hypot(wheelX - step, wheelZ - cab) / 0.26));
  return { wheelX, wheelZ, face, door, step, walk, steps, size: tight ? 0.66 : 1 };
}

export function mechanicView(world, batch, parts) {
  const frame = parts.group(world, 0, 0, 0), driver = parts.group(frame, 0, 0, 0);
  driver.name = 'mechanic';
  driver.visible = false;
  let previous, pose;
  function show(cars, liftedCar) {
    const truck = cars.find(c => c.assistance && c.variant === 19 && !c.hidden && c.id !== liftedCar && c.scale !== 0);
    const job = truck?.assistance;
    driver.visible = !!job && job.age > 0 && job.age < job.duration;
    if (!driver.visible) return;
    const look = appearance(truck.id + 96);
    if (previous !== look) {
      driver.traverse(o => o.geometry?.dispose());
      driver.clear();
      pose = mechanic(driver, batch, parts, look);
      previous = look;
    }
    frame.position.set(truck.x, 0.014 + (truck.height ?? 0), truck.z);
    frame.rotation.set(truck.pitch ?? 0, truck.yaw, 0, 'YXZ');
    frame.scale.setScalar(truck.scale ?? 1);
    const { wheelX, wheelZ, face, door, step, walk, steps, size } = approach(truck, job);
    const t = job.age / job.duration;
    const out = smoothstep(t, 0, 0.09) - smoothstep(t, 0.91, 1);
    const travel = smoothstep(t, 0.13, 0.34) - smoothstep(t, 0.66, 0.87);
    // Stay beside the cab until the mechanic has cleared the bumper.
    const across = Math.abs(wheelX) < Math.abs(step) ? travel ** 2 : travel;
    driver.position.set(lerp(lerp(door * 0.16, step, out), wheelX, across),
      0.17 * (1 - out), lerp(cab, wheelZ, travel));
    driver.scale.setScalar(lerp(0.5, size, out));
    // Turn in place at the door and the wheel. The return walk uses the
    // opposite heading, including when the truck arrived from the far lane.
    const exit = door * Math.PI / 2, back = walk + Math.PI;
    driver.rotation.y = exit + turn(exit, walk) * smoothstep(t, 0.085, 0.135) +
      turn(walk, face) * smoothstep(t, 0.335, 0.403) + turn(face, back) * smoothstep(t, 0.597, 0.665) +
      turn(back, -exit) * smoothstep(t, 0.865, 0.915);
    const bend = smoothstep(t, 0.39, 0.45) - smoothstep(t, 0.55, 0.61);
    pose({
      stride: Math.sin(Math.PI * (out * 2 + travel * steps)),
      bend, lift: bend, work: bend * Math.sin((t - 0.5) * 24 * Math.PI),
    });
  }
  return { show, materials: [] };
}
