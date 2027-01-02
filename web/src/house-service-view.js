import * as T from 'three';
import { appearance } from './appearance.js';
import { uniformedWorker } from './mechanic-view.js';
import { delivery } from './house-service.js';
import { distance } from './map.js';

const ink = 0x203654, paper = 0xfffcf0, gold = 0xffc42c, red = 0xe93725, green = 0x159862;
const { smoothstep, lerp } = T.MathUtils;
const { PI, cos, sin, atan2 } = Math;
const turn = (a, b, t) => a + atan2(sin(b - a), cos(b - a)) * t;
const heading = (a, b) => atan2(b.x - a.x, b.z - a.z);
const offset = (a, yaw, x, z, y = 0) => ({
  x: a.x + x * cos(yaw) + z * sin(yaw), z: a.z - x * sin(yaw) + z * cos(yaw), y,
});
const mix = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });
const step = (a, b, t) => Math.sin(PI * Math.round(distance(a, b) / 0.21) * t);

function letterbox(g, { box, round }) {
  round(g, ink, 0, 0.141, 0, 0.039, 0.282);
  round(g, ink, 0, 0.013, 0, 0.083, 0.026);
  box(g, gold, 0, 0.283, 0, 0.139, 0.198, 0.295, 0.027);
  box(g, ink, -0.07, 0.314, 0, 0.013, 0.041, 0.242);
  box(g, paper, -0.07, 0.24, 0, 0.014, 0.039, 0.107);
  box(g, ink, 0, 0.389, 0, 0.172, 0.035, 0.319, 0.016);
}

function flag(g, { box }) {
  box(g, red, 0, 0.103, 0, 0.023, 0.222, 0.017);
  box(g, red, 0.042, 0.191, 0, 0.105, 0.074, 0.019);
}

function envelope(g, { box }) {
  box(g, paper, 0, 0, 0, 0.207, 0.133, 0.018, 0.008);
  box(g, red, 0.069, 0.036, 0.01, 0.04, 0.039, 0.006);
  for (const s of [-1, 1]) {
    box(g, ink, 0.046 * s, 0.016, -0.01, 0.117, 0.011, 0.006).rotation.z = 0.578 * s;
    box(g, ink, 0, -0.026 + 0.009 * s, 0.01, 0.095, 0.008, 0.006);
  }
}

function parcel(g, { box }) {
  box(g, 0xc97434, 0, 0, 0, 0.249, 0.169, 0.165, 0.013);
  box(g, 0xffcd80, 0, 0, 0, 0.049, 0.172, 0.168);
  box(g, paper, 0.069, 0.086, 0, 0.067, 0.005, 0.093);
  for (const s of [-1, 1]) box(g, red, 0.069, 0.09, 0.013 * s, 0.046, 0.006, 0.009);
}

function bin(g, { box, round }) {
  box(g, 0x205851, 0, 0.173, 0, 0.24, 0.287, 0.206, 0.019);
  box(g, ink, 0, 0.316, 0, 0.259, 0.019, 0.222);
  box(g, ink, 0, 0.277, -0.134, 0.249, 0.023, 0.029);
  for (const s of [-1, 1]) {
    box(g, green, 0.074 * s, 0.181, 0.103, 0.023, 0.198, 0.016);
    box(g, ink, 0.101 * s, 0.277, -0.109, 0.021, 0.025, 0.057);
    round(g, ink, 0.12 * s, 0.047, -0.068, 0.047, 0.034).rotation.z = PI / 2;
    round(g, 0xb9cddd, 0.138 * s, 0.047, -0.068, 0.021, 0.007).rotation.z = PI / 2;
  }
}

function lid(g, { box }) {
  box(g, 0x4ab459, 0, 0, 0.116, 0.277, 0.03, 0.237, 0.012);
  box(g, green, 0, 0.021, 0.161, 0.099, 0.024, 0.048, 0.008);
}

function bag(g, { leaves, round }) {
  leaves(g, 0x374963, 0, 0, 0, 0.188, 0.168, 0.176, 1);
  round(g, ink, 0, 0.084, 0, 0.023, 0.052, 1.78, 8);
}

function lifter(g, { box }) {
  for (const s of [-1, 1]) {
    box(g, ink, s * 0.146, 0, -0.5, 0.034, 0.052, 1);
    box(g, 0xc3deed, s * 0.146, 0, -0.81, 0.039, 0.057, 0.38);
  }
  box(g, ink, 0, 0, -0.964, 0.322, 0.027, 0.072);
}

// Coordinates on the actual garden path, including the offset villa door.
function entrance(job) {
  const { house, ground = 0 } = job, yaw = house.yaw ?? job.yaw ?? 0;
  const cottage = house.type === 'house', villa = !cottage && house.variant === 4;
  const door = villa ? -0.701 : 0;
  const at = (x, z, y) => offset(house, yaw, door + x, z, ground + y);
  return {
    yaw, gate: at(0, 1.17, 0.029), path: at(0, 0.9, 0.108),
    box: at(0.332, 0.719, 0.08), slot: at(0.332, 0.719, 0.394),
    doorstep: at(0, cottage ? 0.547 : villa ? 0.586 : 0.665, cottage ? 0.287 : 0.23),
  };
}

// The same two legs of the trip are used on the way back. Turn at the
// door and at the gate before walking in the opposite direction.
function walk(car, home, t, gateTime, pulling = false) {
  const { gate, yaw } = home, back = t > 0.5;
  const side = Math.sign((gate.x - car.x) * cos(car.yaw) - (gate.z - car.z) * sin(car.yaw)) || 1;
  const cab = offset(car, car.yaw, side * 0.15, 0.32, 0.173);
  const outside = offset(car, car.yaw, side * 0.466, 0.32, 0.014);
  const u = Math.min(t, 1 - t) / gateTime;
  const exit = smoothstep(u, 0, 0.31), cross = smoothstep(u, 0.43, 0.89);
  const direction = back ? PI : 0;
  let face = turn(car.yaw + side * PI / 2, heading(outside, gate), smoothstep(u, 0.28, 0.46));
  face = turn(face, back && pulling ? yaw : yaw + PI, smoothstep(u, 0.82, 1));
  return {
    at: mix(mix(cab, outside, exit), gate, cross), yaw: face + direction, side,
    size: lerp(0.5, 1, exit), stride: step(cab, outside, exit) + step(outside, gate, cross),
  };
}

function post(scene, job, home, car, t) {
  const { box, flag, parcel, letter } = scene;
  const delivered = t >= 0.55;
  box.position.copy(home.box);
  box.rotation.y = home.yaw;
  flag.rotation.z = -PI / 2 * smoothstep(t, 0.52, 0.59);
  parcel.visible = !!job.parcel && (delivered || scene.actor.visible);
  letter.visible = !job.parcel && scene.actor.visible && !delivered;
  if (parcel.visible) {
    parcel.position.copy(home.doorstep);
    parcel.rotation.y = home.yaw + PI;
    parcel.scale.setScalar(1);
  }
  if (!car) return;
  const worker = walk(car, home, t, 0.259);
  const advance = smoothstep(Math.min(t, 1 - t), 0.259, 0.373);
  const stop = job.parcel ? offset(home.doorstep, home.yaw, 0, 0.292, home.path.y)
    : offset(home.path, home.yaw, 0.048, -0.072, home.path.y);
  worker.at = mix(worker.at, stop, advance);
  worker.stride += step(home.gate, stop, advance);
  const face = home.yaw + (job.parcel ? PI : PI / 2);
  worker.yaw = turn(worker.yaw, face, smoothstep(Math.min(t, 1 - t), 0.364, 0.423));
  const reach = smoothstep(t, 0.416, 0.522), release = smoothstep(t, 0.524, 0.596);
  scene.animate(worker, {
    lift: 1 - release, bend: (reach - release) * (job.parcel ? 0.61 : 0.14),
    reach: -1.3 + reach * (job.parcel ? 0.08 : -0.26), oneHand: !job.parcel,
  });
  if (delivered) return;
  const item = job.parcel ? parcel : letter;
  const held = offset(worker.at, worker.yaw, job.parcel ? 0 : 0.11, 0.19, worker.at.y + 0.255);
  item.position.copy(mix(held, job.parcel ? home.doorstep : home.slot, reach));
  item.rotation.set(job.parcel ? 0 : PI / 2 * smoothstep(t, 0.41, 0.477), worker.yaw, 0, 'YXZ');
  item.scale.setScalar(worker.size);
}

// Wheel the full bin from the path around the rear corner of the truck.
// Back out with the empty bin by retracing the same route, hands on the bar.
function collect(scene, home, car, t) {
  const { bin, lid, bag, arms } = scene;
  bin.position.copy(home.path);
  bin.rotation.set(0, home.yaw + PI, 0, 'YXZ');
  lid.rotation.x = 0;
  bag.visible = arms.visible = false;
  if (!car) return;
  const worker = walk(car, home, t, 0.147, true);
  const { side } = worker, u = Math.min(t, 1 - t);
  const take = smoothstep(u, 0.14, 0.17), align = smoothstep(u, 0.17, 0.228);
  const push = smoothstep(u, 0.227, 0.343), dock = smoothstep(u, 0.366, 0.427);
  const lift = smoothstep(u, 0.424, 0.489);
  const start = offset(car, car.yaw, side * 0.464, 0.511, 0.014);
  const corner = offset(car, car.yaw, side * 0.464, -0.966, 0.014);
  const rear = offset(car, car.yaw, 0, -1.05 - 0.077 * lift, 0.014);
  worker.at = mix(mix(mix(worker.at, start, align), corner, push), rear, dock);
  worker.stride += step(home.gate, start, align) + step(start, corner, push) + step(corner, rear, dock);
  worker.yaw = turn(worker.yaw, car.yaw + PI, align) +
    side * PI * smoothstep(u, 0.328, 0.425);
  const hold = take - smoothstep(u, 0.429, 0.472);
  scene.animate(worker, { lift: hold, bend: hold * 0.25, reach: -1.56 - lift * 0.89 });
  if (!take) return;
  const rolling = offset(worker.at, worker.yaw, 0, 0.27, worker.at.y);
  bin.position.copy(mix(home.path, rolling, align));
  bin.rotation.y = worker.yaw;
  // Pivot about the rim as it lifts into the actual hopper. The lid
  // swings clear and the tied bag drops into the opening just once.
  const pitch = 2.11 * lift;
  bin.rotation.x = pitch;
  const extend = smoothstep(u, 0.406, 0.426);
  if (!extend) return;
  const reach = lerp(0.27, 0.022, lift), rise = lerp(0.017, 0.162, lift);
  arms.visible = true;
  arms.position.copy(offset(car, car.yaw, 0, -0.51, 0.332));
  arms.rotation.set(atan2(rise, reach), car.yaw, 0, 'YXZ');
  arms.scale.z = extend * Math.hypot(reach, rise);
  if (!lift) return;
  const rim = offset(car, car.yaw, 0, -0.51 - reach, 0.332 + rise);
  bin.position.copy(offset(rim, car.yaw, 0, -0.335 * sin(pitch), rim.y - 0.335 * cos(pitch)));
  lid.rotation.x = -2.33 * lift;
  const drop = smoothstep(t, 0.475, 0.529);
  bag.visible = drop < 1;
  bag.position.copy(offset(rim, car.yaw, 0, 0.112 * drop, rim.y + 0.071 * sin(PI * drop)));
  bag.scale.setScalar(lift * (1 - drop));
}

export function houseServiceView(world, batch, parts) {
  const models = new Map(), active = new Map();
  function model(parent, name, draw) {
    if (!models.has(draw)) {
      const g = new T.Group();
      draw(g, parts);
      models.set(draw, batch(g));
    }
    const mesh = models.get(draw).clone();
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
  function create(mail) {
    const root = parts.group(world, 0, 0, 0);
    const actor = parts.group(root, 0, 0, 0);
    actor.name = mail ? 'postal-worker' : 'collector';
    const scene = { root, actor, mail };
    if (mail) {
      scene.box = model(root, 'letterbox', letterbox);
      scene.flag = model(scene.box, 'mail-flag', flag);
      scene.flag.position.set(0, 0.308, 0.157);
      scene.parcel = model(root, 'parcel', parcel);
      scene.letter = model(root, 'letter', envelope);
    } else {
      scene.bin = model(root, 'wheelie-bin', bin);
      scene.lid = model(scene.bin, 'bin-lid', lid);
      scene.lid.position.set(0, 0.335, -0.115);
      scene.bag = model(root, 'refuse-bag', bag);
      scene.arms = model(root, 'bin-lift', lifter);
    }
    scene.animate = (worker, motion) => {
      actor.position.copy(worker.at);
      actor.rotation.y = worker.yaw;
      actor.scale.setScalar(worker.size);
      scene.pose({ stride: worker.stride, ...motion });
    };
    return scene;
  }
  function show(cars, jobs, liftedCar) {
    for (const scene of active.values()) scene.used = false;
    for (const job of jobs ?? []) {
      if (!delivery(job) || job.need === false) continue;
      let scene = active.get(job);
      if (!scene) active.set(job, scene = create(job.variant === 4));
      scene.used = true;
      const { visit } = job;
      const car = visit && cars.includes(visit.car) && !visit.car.hidden && visit.car.id !== liftedCar ? visit.car : null;
      const t = job.served || job.stop?.phase?.leaving ? 1 : car ? visit.age / visit.duration : 0;
      scene.actor.visible = !!car && t > 0 && t < 1;
      if (car && !scene.pose)
        scene.pose = uniformedWorker(scene.actor, batch, parts, appearance(car.id), scene.mail ? 'mail' : 'bins');
      const home = entrance(job);
      if (scene.mail) post(scene, job, home, car, t);
      else collect(scene, home, car, t);
    }
    for (const [job, scene] of active) if (!scene.used) {
      scene.root.removeFromParent();
      scene.actor.traverse(o => o.geometry?.dispose());
      active.delete(job);
    }
  }
  return { show, materials: [] };
}
