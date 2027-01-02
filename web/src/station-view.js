import * as T from 'three';
import { clamp } from './map.js';
import { appearance, addHair, addGlasses } from './appearance.js';
import { heightAt } from './terrain.js';

const cream = 0xfff3d9, red = 0xe83930, gold = 0xffbc22, ink = 0x202c44,
  navy = 0x2d5076, glass = 0x237799, steel = 0xc3d4de, teal = 0x109687, orange = 0xf5772e;
const sides = [-1, 1], doorZ = -0.377, platform = 0.108, bed = 0.288;
const ease = t => T.MathUtils.smoothstep(t, 0, 1);
const lerp = T.MathUtils.lerp;
const turn = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

// Two bays in front of the warehouse, one for each wagon. Only the tower
// is static. Its jib telescopes to reach the train even on curved rails.
export function freightStation(g, { box, round, leaves }) {
  box(g, steel, 0, 0.06, 0, 1.99, 0.12, 1.538, 0.041);
  box(g, teal, 0, 0.522, -0.696, 1.853, 0.818, 0.086);
  box(g, teal, 0, 0.771, -0.565, 1.853, 0.328, 0.346);
  box(g, teal, 0, 0.399, -0.565, 0.419, 0.565, 0.346);
  box(g, navy, 0, 0.962, -0.565, 1.959, 0.106, 0.504, 0.042);
  for (const s of sides) {
    const x = s * 0.523;
    box(g, teal, s * 0.891, 0.421, -0.565, 0.09, 0.613, 0.346);
    box(g, cream, x, 0.731, -0.389, 0.704, 0.322, 0.058);
    box(g, ink, x, 0.377, -0.639, 0.66, 0.535, 0.031);
    for (const side of sides) box(g, cream, x + side * 0.319, 0.362, -0.393, 0.067, 0.48, 0.059);
    for (let i = 0; i < 3; i++) {
      const px = x + s * (i === 0 ? 0.133 : -0.133), py = i === 2 ? 0.403 : 0.216;
      box(g, i === 1 ? teal : orange, px, py, -0.477, 0.253, 0.184, 0.248);
      box(g, cream, px, py, -0.477, 0.053, 0.189, 0.254);
    }
    box(g, glass, x, 0.77, -0.356, 0.596, 0.149, 0.039).userData.window = true;
    box(g, cream, x, 0.77, -0.33, 0.044, 0.15, 0.024);
    for (let i = 0; i < 2; i++) box(g, navy, x, 0.54 + i * 0.067, -0.331, 0.586, 0.052, 0.031);
    for (const z of [-0.623, -0.279, 0.062, 0.405]) {
      box(g, cream, s * 0.906, 0.123, z, 0.048, 0.01, 0.21);
    }
    box(g, gold, x, 0.111, 0.762, 0.915, 0.139, 0.045);
    for (let i = -2; i <= 2; i++)
      box(g, ink, x + i * 0.176, 0.111, 0.786, 0.074, 0.127, 0.022).rotation.z = 0.49;
    box(g, gold, s * 0.106, 1.008, -0.201, 0.077, 1.774, 0.202);
    for (let i = 0; i < 5; i++)
      box(g, orange, 0, 0.286 + i * 0.28, -0.201 + s * 0.065, 0.041, 0.361, 0.045)
        .rotation.z = s * (i % 2 ? 0.609 : -0.609);
  }
  box(g, navy, 0, 0.227, -0.201, 0.381, 0.202, 0.344, 0.027);
  box(g, gold, 0, 1.663, -0.201, 0.509, 0.38, 0.439, 0.039);
  box(g, glass, 0, 1.69, -0.201, 0.523, 0.216, 0.451, 0.031).userData.window = true;
  box(g, cream, 0, 1.852, -0.201, 0.561, 0.074, 0.493, 0.034);
  round(g, ink, 0, 1.941, -0.201, 0.192, 0.163);
  leaves(g, red, 0, 2.091, -0.201, 0.176, 0.215, 0.176);
}

export function timberLoad(g, { round, box }) {
  for (const [x, y] of [[-0.207, 0.107], [0, 0.107], [0.207, 0.107], [-0.104, 0.286], [0.104, 0.286]]) {
    round(g, 0x9c5030, x, y, 0, 0.107, 1.127, 1, 8).rotation.x = Math.PI / 2;
    round(g, 0xf3c077, x, y, 0, 0.084, 1.135, 1, 8).rotation.x = Math.PI / 2;
  }
  for (const s of sides) box(g, ink, 0, 0.384, s * 0.289, 0.292, 0.031, 0.061);
}

function crateLoad(g, { box }) {
  for (const s of sides) {
    box(g, s < 0 ? orange : teal, 0, 0.189, s * 0.273, 0.654, 0.377, 0.522, 0.024);
    for (const x of [-0.224, 0.224]) box(g, cream, x, 0.187, s * 0.273, 0.052, 0.39, 0.535);
    box(g, gold, 0, 0.385, s * 0.273, 0.195, 0.019, 0.209);
  }
}

function boom(g, { box }) {
  box(g, gold, 0, 0, 0.389, 0.118, 0.157, 1.406);
  box(g, navy, 0, 0, -0.235, 0.218, 0.219, 0.201);
  for (const s of sides) box(g, cream, s * 0.064, 0, 0.457, 0.018, 0.049, 0.954);
  box(g, red, 0, 0, 1, 0.155, 0.164, 0.09);
}

function sling(g, { round }) {
  round(g, ink, 0, -0.5, 0, 0.017, 1, 1, 6);
}

function grab(g, { box }) {
  box(g, ink, 0, 0.018, 0, 0.362, 0.054, 0.728);
  box(g, gold, 0, 0.075, 0, 0.249, 0.088, 0.374);
  for (const s of sides) box(g, orange, 0, -0.019, s * 0.281, 0.438, 0.067, 0.079);
}

// A single instance tint keeps the face and both hands the same colour.
const white = 0xffffff;
function traveller(g, { leaves }) {
  leaves(g, white, 0, 0.322, 0.012, 0.218, 0.205, 0.201, 1);
  for (const s of sides) {
    leaves(g, ink, s * 0.038, 0.319, 0.097, 0.029, 0.041, 0.033);
    leaves(g, white, s * 0.111, 0.131, 0.011, 0.069, 0.073, 0.076);
  }
}

function jacket(g, { box, round }) {
  box(g, white, 0, 0.189, 0, 0.165, 0.17, 0.128, 0.031);
  for (const s of sides)
    round(g, white, s * 0.097, 0.194, 0, 0.036, 0.103, 1, 6).rotation.z = 0.202 * s;
}

function luggage(g, { box }) {
  box(g, white, 0, 0.197, -0.081, 0.13, 0.133, 0.068);
  box(g, white, 0, 0.234, 0.013, 0.178, 0.035, 0.134);
}

function hairstyle(g, parts, style) {
  addHair(g, parts, { style, hair: white, accent: cream }, 0, 0.322, 0.012, 0.218, 0.205, 0.201);
}

function spectacles(g, parts) {
  addGlasses(g, parts, { glasses: true }, 0, 0.319, 0.115, 0.218);
}

function leg(g, { box }) {
  box(g, navy, 0, -0.052, 0, 0.063, 0.109, 0.071);
  box(g, ink, 0, -0.108, 0.015, 0.068, 0.047, 0.112);
}

function seated(g, { leaves }) {
  for (const s of sides) {
    leaves(g, white, s * 0.361, 0.59, 0, 0.043, 0.121, 0.127, 1);
    for (const side of sides)
      leaves(g, ink, s * 0.381, 0.591, side * 0.023, 0.008, 0.022, 0.016);
  }
}

function seatedJacket(g, { box }) {
  for (const s of sides) box(g, white, s * 0.365, 0.524, 0, 0.038, 0.041, 0.134);
}

function offset(p, x, z) {
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  return { x: p.x + cos * x + sin * z, z: p.z - sin * x + cos * z };
}

export function stationView(world, batch, parts, railTop) {
  const root = new T.Group(), pose = new T.Object3D(), layers = new Map();
  root.name = 'station-life';
  world.add(root);
  const tint = new T.Color(), manifests = new WeakMap(), queues = new WeakMap();
  let stations = [];

  // Pool by model, not by station. The busiest moment is the overlap
  // between passengers getting off and the next group still waiting.
  function place(build, x, y, z, yaw, sx = 1, sy = 1, sz = 1, tilt = 0, style = 0, colour) {
    const name = build === traveller ? 'traveller-' + style : build === hairstyle ? 'hair-' + style : build.name;
    let mesh = layers.get(name);
    if (!mesh || mesh.count === mesh.instanceMatrix.count) {
      let model = mesh;
      if (!model) {
        const g = new T.Group();
        build(g, parts, style);
        model = batch(g);
      }
      const next = new T.InstancedMesh(model.geometry, model.material, mesh ? mesh.count * 2 : 8);
      next.name = name;
      next.castShadow = next.receiveShadow = true;
      next.frustumCulled = false;
      next.instanceMatrix.setUsage(T.DynamicDrawUsage);
      next.count = mesh?.count ?? 0;
      if (colour != null) {
        const colours = new Float32Array(next.instanceMatrix.count * 3);
        next.instanceColor = new T.InstancedBufferAttribute(colours, 3).setUsage(T.DynamicDrawUsage);
      }
      if (mesh) {
        next.instanceMatrix.array.set(mesh.instanceMatrix.array);
        if (mesh.instanceColor) next.instanceColor.array.set(mesh.instanceColor.array);
        root.remove(mesh);
        mesh.dispose();
      }
      layers.set(name, next);
      root.add(next);
      mesh = next;
    }
    pose.position.set(x, y, z);
    pose.rotation.set(tilt, yaw, 0, 'YXZ');
    pose.scale.set(sx, sy, sz);
    pose.updateMatrix();
    if (colour != null) mesh.setColorAt(mesh.count, tint.setHex(colour));
    mesh.setMatrixAt(mesh.count++, pose.matrix);
  }

  function tintPart(model, x, y, z, yaw, colour, style = 0) {
    place(model, x, y, z, yaw, 1, 1, 1, 0, style, colour);
  }

  function walk(i, from, to, t, y, yaw, time, look) {
    const walking = t > 0 && t < 1;
    const phase = i * 2.26 + time * (walking ? 15 : 2);
    const x = lerp(from.x, to.x, t), z = lerp(from.z, to.z, t);
    if (walking) yaw = Math.atan2(to.x - from.x, to.z - from.z);
    else yaw += Math.sin(phase) * 0.22;
    const stride = walking ? Math.sin(phase) * 0.69 : 0;
    const lift = y + Math.abs(stride) * 0.028;
    tintPart(traveller, x, lift, z, yaw, look.skin, i);
    tintPart(jacket, x, lift, z, yaw, look.shirt);
    tintPart(luggage, x, lift, z, yaw, look.accent);
    tintPart(hairstyle, x, lift, z, yaw, look.hair, look.style);
    if (look.glasses) place(spectacles, x, lift, z, yaw);
    for (const s of sides) {
      place(leg, x + Math.cos(yaw) * s * 0.042, y + 0.131, z - Math.sin(yaw) * s * 0.042,
        yaw, 1, 1, 1, stride * s);
    }
  }

  function windowSeat(seat, yaw, look) {
    tintPart(seated, seat.x, railTop, seat.z, yaw, look.skin);
    tintPart(seatedJacket, seat.x, railTop, seat.z, yaw, look.shirt);
    // Reuse the platform hair and glasses on both sides of the coach.
    // The shallow window relief is scaled to the seated head dimensions.
    const sx = 0.127 / 0.218, sy = 0.121 / 0.205, sz = 0.043 / 0.201;
    const y = railTop + 0.59 - 0.322 * sy, side = 0.361 - 0.012 * sz;
    for (const s of sides) {
      const x = seat.x + s * side * Math.cos(yaw), z = seat.z - s * side * Math.sin(yaw);
      const facing = yaw + s * Math.PI / 2;
      place(hairstyle, x, y, z, facing, sx, sy, sz, 0, look.style, look.hair);
      if (look.glasses) place(spectacles, x, y, z, facing, sx, sy, sz);
    }
  }

  // Remember both groups throughout a visit. The passengers in the windows
  // are the ones who just boarded, and get off in those same clothes.
  function passengers(train, stop, time, platforms) {
    let trip = manifests.get(train), cohort;
    if (stop) {
      cohort = platforms.get(stop.key);
      if (!cohort) {
        cohort = { seed: stop.seed, lastVisit: -Infinity };
        platforms.set(stop.key, cohort);
      }
      if (train) {
        if (trip?.visit !== train.visit) {
          trip = { visit: train.visit, arriving: trip?.departing ?? 0, departing: cohort.seed };
          manifests.set(train, trip);
          cohort.seed = (cohort.seed + 23) & 255;
        }
        cohort.lastVisit = time;
      }
    }
    const cars = train?.cars, count = train?.passengers ?? 0;
    const progress = stop && train ? train.visit.progress : 0;
    for (let i = 0; i < 3; i++) {
      const car = cars?.[1 + i % (cars.length - 1)];
      const alight = count ? clamp((progress - 0.04 - i * 0.066) / 0.313, 0, 1) : 0;
      const start = count ? 0.51 : 0.08;
      const board = clamp((progress - start - i * 0.073) / (0.811 - start), 0, 1);
      const waiting = appearance((train ? trip?.departing ?? 0 : cohort.seed) + i);
      const arriving = appearance((trip?.arriving ?? 0) + i);
      if (car && ((i < count && !alight) || board === 1)) {
        const seat = offset(car, 0, 0.377 - 0.251 * Math.floor(i / (cars.length - 1)));
        windowSeat(seat, car.yaw, !stop || board === 1 ? waiting : arriving);
      }
      if (!stop || board === 1) continue;
      const { queue, entrance, yaw, y } = stop;
      if (!train) {
        // After departure the next travellers file out of the ticket office.
        const arrive = clamp((time - cohort.lastVisit - 0.48 - i * 0.56) / 0.76, 0, 1);
        if (arrive) walk(i, entrance, queue[i], arrive, y + platform, yaw, time, waiting);
        continue;
      }
      if (!board) walk(i, queue[i], queue[i], 0, y + platform, yaw, time, waiting);
      if (!car || (!board && (!alight || alight === 1 || i >= count))) continue;
      const side = (stop.x - car.x) * Math.cos(car.yaw) - (stop.z - car.z) * Math.sin(car.yaw);
      const door = offset(car, side < 0 ? -0.251 : 0.251, doorZ);
      const t = board || 1 - alight;
      const level = lerp(y + platform, railTop + bed, ease((t - 0.54) / 0.41));
      if (board) walk(i, queue[i], door, t, level, yaw, time, waiting);
      else walk(i, door, entrance, alight, level, yaw, time, arriving);
    }
  }

  const loads = [timberLoad, crateLoad];

  function crane(stop, train) {
    const { pivot, y, yaw } = stop;
    const roof = y + 1.979;
    let angle = yaw, length = 0.831, lift = y + 1.36, facing = yaw;
    if (train) {
      const { cars, visit } = train;
      const phase = visit.progress * (cars.length - 1);
      const index = Math.min(Math.floor(phase), cars.length - 2);
      for (let i = 0; i < cars.length - 1; i++) {
        const car = cars[i + 1];
        if (i !== index) {
          if ((i < index) === visit.loading) place(loads[i], car.x, railTop + bed, car.z, car.yaw);
          continue;
        }
        // Unloading reverses the complete cycle, including the empty hook
        // returning home. The stack clears the wagon stakes before it swings.
        const t = visit.loading ? phase - i : 1 - (phase - i);
        const bay = stop.bays[i], swing = ease((t - 0.336) / 0.328);
        const reach = ease(t / 0.12) * ease((1 - t) / 0.12);
        const from = Math.atan2(bay.x - pivot.x, bay.z - pivot.z);
        const to = Math.atan2(car.x - pivot.x, car.z - pivot.z);
        const path = turn(from, to, swing);
        angle = turn(yaw, path, reach);
        const radius = lerp(Math.hypot(bay.x - pivot.x, bay.z - pivot.z),
          Math.hypot(car.x - pivot.x, car.z - pivot.z), swing);
        length = lerp(length, radius, reach);
        facing = turn(yaw, car.yaw, swing * reach);
        const deck = lerp(y + 0.12, railTop + bed, swing);
        const up = ease((t - 0.212) / 0.124) * ease((0.788 - t) / 0.124);
        const bottom = lerp(deck, y + 0.96, up);
        const grip = ease((t - 0.12) / 0.092) * ease((0.88 - t) / 0.092);
        lift = lerp(lift, bottom + 0.405, grip);
        if (t > 0) {
          const size = ease(t / 0.121);
          const x = pivot.x + Math.sin(path) * radius;
          const z = pivot.z + Math.cos(path) * radius;
          place(loads[i], x, bottom, z, turn(yaw, car.yaw, swing), size, size, size);
        }
      }
    }
    const x = pivot.x + Math.sin(angle) * length, z = pivot.z + Math.cos(angle) * length;
    place(boom, pivot.x, roof, pivot.z, angle, 1, 1, length);
    place(sling, x, roof, z, angle, 1, roof - lift, 1);
    place(grab, x, lift, z, facing);
  }

  function step(rail) {
    for (const mesh of layers.values()) mesh.count = 0;
    const time = rail?.time ?? 0;
    const session = rail ?? root;
    if (!queues.has(session)) queues.set(session, new Map());
    const platforms = queues.get(session);
    for (const stop of stations) stop.train = null;
    for (const train of rail?.trains ?? []) {
      const item = train.visit?.station;
      const stop = item && stations.find(s => s.variant === item.variant && s.x === item.x && s.z === item.z);
      if (stop && !stop.train && train.cars.length > 1) {
        stop.train = train;
      } else if (train.variant === 0 && train.passengers) passengers(train, null, time);
      else if (train.variant === 1 && train.loaded) {
        for (let i = 1; i < train.cars.length; i++) {
          const car = train.cars[i];
          place(loads[i - 1], car.x, railTop + bed, car.z, car.yaw);
        }
      }
    }
    for (const stop of stations) {
      if (stop.variant === 2) passengers(stop.train, stop, time, platforms);
      else crane(stop, stop.train);
    }
    for (const mesh of layers.values()) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
      if (mesh.visible && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  function sync(town) {
    queues.delete(root);
    stations = (town.items ?? []).filter(i => i.type === 'rail' && (i.variant === 2 || i.variant === 5))
      .map((item, index) => {
        const s = { ...item, yaw: item.yaw ?? 0, y: heightAt(town, item) };
        if (s.variant === 2) {
          s.key = s.x + '/' + s.z;
          s.seed = index * 3;
          s.queue = [-0.625, 0, 0.625].map(x => offset(s, x, 0.711));
          s.entrance = offset(s, 0, 0.452);
        } else {
          s.pivot = offset(s, 0, -0.201);
          s.bays = sides.map(side => offset(s, side * 0.506, 0.236));
        }
        return s;
      });
    if (!stations.length && !town.rails?.length) {
      for (const mesh of layers.values()) {
        mesh.dispose();
        mesh.geometry.dispose();
      }
      layers.clear();
      root.clear();
    }
    step();
  }

  return { sync, step };
}
