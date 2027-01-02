import * as T from 'three';
import { GETAWAY } from './getaway.js';
import { getawayHead } from './chase-view.js';

const sides = [-1, 1], ink = 0x182338, navy = 0x28528c, blue = 0x2175d5, white = 0xfff9ea,
  orange = 0xff6a16, yellow = 0xe7fc35, skin = 0xf6a66f, hair = 0x693722, red = 0xf22223;
const { smoothstep, lerp } = T.MathUtils;

function vest(g, { round, box }) {
  round(g, navy, 0, 0.022, 0, 0.086, 0.064, 1.04);
  round(g, orange, 0, 0.105, 0, 0.103, 0.16, 0.84);
  // Reflective tape wraps all the way around the high-vis vest.
  for (const y of [0.056, 0.087]) round(g, white, 0, y, 0, 0.104, 0.016, 0.973);
  for (const s of sides) {
    box(g, yellow, s * 0.048, 0.15, 0, 0.046, 0.1, 0.183, 0.014);
    box(g, white, s * 0.048, 0.15, 0, 0.018, 0.1, 0.186);
  }
  box(g, navy, 0, 0.115, 0.093, 0.013, 0.145, 0.018);
}

function head(g, { leaves, box, round }) {
  leaves(g, skin, 0, 0, 0, 0.269, 0.263, 0.25, 2);
  leaves(g, hair, 0, 0.014, -0.037, 0.27, 0.24, 0.21, 1);
  for (const s of sides) {
    leaves(g, skin, s * 0.127, 0, 0, 0.047, 0.068, 0.049, 1);
    leaves(g, white, s * 0.047, 0.005, 0.108, 0.066, 0.067, 0.031, 1);
    leaves(g, ink, s * 0.045, 0.007, 0.12, 0.037, 0.046, 0.023, 1);
    leaves(g, white, s * 0.045 - 0.006, 0.016, 0.13, 0.012, 0.012, 0.009);
    box(g, hair, s * 0.026, -0.068, 0.103, 0.059, 0.012, 0.011).rotation.z = 0.34 * s;
  }
  leaves(g, 0xfa8865, 0, -0.031, 0.123, 0.054, 0.043, 0.046, 1);
  leaves(g, blue, 0, 0.088, -0.012, 0.286, 0.174, 0.262, 2);
  round(g, navy, 0, 0.071, 0, 0.141, 0.032, 0.963, 16);
  leaves(g, blue, 0, 0.078, 0.11, 0.247, 0.026, 0.158, 1);
  leaves(g, yellow, 0, 0.174, -0.012, 0.039, 0.019, 0.039, 1);
}

function arm(g, { round, leaves }) {
  round(g, blue, 0, -0.066, 0, 0.036, 0.152, 1.18, 8);
  round(g, white, 0, -0.106, 0, 0.04, 0.019, 1, 8);
  leaves(g, skin, 0, -0.164, 0, 0.081, 0.083, 0.084, 1);
}

function leg(g, { round, box }) {
  round(g, navy, 0, -0.05, 0, 0.04, 0.124, 1.13, 8);
  box(g, ink, 0, -0.119, 0.018, 0.088, 0.062, 0.133, 0.026);
}

function triangle(g, { box, group }) {
  for (const s of sides) box(g, ink, 0.097 * s, 0.016, 0, 0.037, 0.032, 0.165, 0.012);
  const frame = group(g, 0, 0.049, 0);
  frame.rotation.x = -0.23;
  box(frame, red, 0, 0, 0, 0.352, 0.048, 0.041, 0.012);
  box(frame, orange, 0, 0.027, 0, 0.272, 0.017, 0.023);
  for (const s of sides) {
    box(frame, red, s * 0.076, 0.132, 0, 0.048, 0.352, 0.041, 0.012).rotation.z = s * Math.PI / 6;
    box(frame, orange, s * 0.049, 0.12, 0, 0.018, 0.213, 0.022).rotation.z = s * Math.PI / 6;
  }
}

// The driver and triangle follow the original car's axes. Its nose is +Z,
// the safe side is -X. Both walk and flash are driven by simulation time.
function roadside(root, batch, parts) {
  function bake(draw) {
    const g = new T.Group();
    draw(g, parts);
    return batch(g);
  }
  const driver = parts.group(root, 0, 0, 0), sign = bake(triangle);
  driver.name = 'driver';
  sign.name = 'warning-triangle';
  root.add(sign);
  const body = bake(vest), face = bake(head), sleeve = bake(arm), boot = bake(leg);
  driver.add(body);
  face.position.y = 0.306;
  body.add(face);
  const arms = [sleeve, sleeve.clone()], legs = [boot, boot.clone()];
  for (let i = 0; i < 2; i++) {
    arms[i].position.set(sides[i] * 0.108, 0.143, 0);
    legs[i].position.set(sides[i] * 0.049, 0.15, 0);
    body.add(arms[i]);
    driver.add(legs[i]);
  }

  const regular = face.geometry;
  let masked;
  return ({ age, inner, remaining }, variant) => {
    if (variant === GETAWAY) masked ??= bake(getawayHead).geometry.scale(0.75, 0.75, 0.75);
    face.geometry = variant === GETAWAY ? masked : regular;
    // Retrace the steps to pick the triangle back up before driving off.
    const t = Math.min(age, (remaining ?? Infinity) * 2.1);
    const exit = smoothstep(t, 0.25, 0.95), walk = smoothstep(t, 0.85, 2.67);
    const place = smoothstep(t, 2.6, 3.2), back = smoothstep(t, 3.36, 4.2);
    const bend = place - smoothstep(t, 3.2, 3.62);
    const free = smoothstep(t, 3.22, 3.68);
    const swing = Math.sin(Math.PI * (exit * 2 + walk * 5 + back * 2));
    const shoulder = inner ? -0.42 : -0.503;
    const across = smoothstep(t, 2.02, 2.67) - back;
    // On a multi-lane road sidestep through the gap between vehicles.
    const turn = inner ? 1 : smoothstep(t, 0.72, 1.14);
    const yaw = -Math.PI / 2 * (1 + turn) - 0.79 * back;
    const x = lerp(lerp(-0.175, shoulder, exit), -0.15, across) + 0.03 * back;
    const z = 0.064 - walk + back * 0.204;
    driver.visible = sign.visible = exit > 0;
    driver.position.set(x, 0.102 * (1 - exit), z);
    driver.scale.setScalar(lerp(0.52, inner ? 0.74 : 1, exit));
    driver.rotation.y = yaw;
    body.position.y = 0.15 + 0.014 * swing ** 2 - 0.028 * bend;
    body.rotation.x = 0.49 * bend + 0.036 * swing ** 2;
    face.rotation.set(-0.25 + 0.31 * bend, 0.52 * back * Math.sin(age * 2.6), swing * 0.075);
    for (let i = 0; i < 2; i++) {
      const stride = sides[i] * swing;
      legs[i].rotation.x = 0.52 * stride;
      const tilt = legs[i].rotation.x;
      legs[i].position.y = 0.15 * Math.cos(tilt) + (stride > 0 ? 0.123 : -0.0485) * Math.sin(tilt);
      arms[i].rotation.x = lerp(-1.41 + 0.27 * bend, -0.13 - 0.6 * stride, free);
      arms[i].rotation.z = sides[i] * 0.13 * free;
    }
    // Unfold only once clear of the bumper. The feet stay planted on
    // the asphalt after release, even while the driver steps aside.
    const unfold = smoothstep(t, 1.94, 2.64);
    const reach = 0.184 * driver.scale.x;
    const grip = driver.position.y + (body.position.y + 0.024) * driver.scale.x;
    sign.scale.setScalar(lerp(inner ? 0.56 : 0.9, 1, unfold) * exit);
    // Tilt the point away from the face, then let the stand rock
    // onto both feet once the driver lets go.
    const tip = 0.49 * (1 - free);
    sign.rotation.set(tip, lerp(yaw, -Math.PI, place), 0, 'YXZ');
    const base = 0.0825 * Math.sin(tip) * sign.scale.x;
    sign.position.set(lerp(x + reach * Math.sin(yaw), -0.15, place), lerp(grip, base, place),
      lerp(z + reach * Math.cos(yaw), -1.12, place));
    return driver.visible;
  };
}

// Small amber lenses and soft halos, in two draw calls for all four corners.
function hazards(root, light, glow) {
  const lamps = new T.InstancedMesh(new T.IcosahedronGeometry(0.066, 1), light, 4);
  const halos = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1), glow, 16);
  lamps.name = 'hazards';
  root.add(lamps, halos);
  let last;
  return (variant, age) => {
    if (variant !== last) {
      // Place lenses on the chassis, clear of brushes and moving tools.
      const [rear, front, y = 0.255] = {
        5: [0.49, 0.49], 17: [0.55, 0.27], 18: [0.55, 0.4],
        23: [0.51, 0.54], 24: [0.51, 0.54], 25: [0.32, 0.5, 0.193],
      }[variant] ?? [0.55, 0.55];
      const pose = new T.Matrix4();
      let i = 0;
      for (const z of [-rear, front]) for (const side of sides) {
        lamps.setMatrixAt(i, pose.makeTranslation(side * 0.215, y, z));
        for (let j = 0; j < 4; j++) {
          const r = 0.082 + j * 0.034;
          halos.setMatrixAt(i * 4 + j, pose.makeScale(r, r, r).setPosition(side * 0.215, y, z));
        }
        i++;
      }
      for (const mesh of [lamps, halos]) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
      last = variant;
    }
    lamps.visible = halos.visible = age % 0.8 < 0.4;
  };
}

export function breakdownView(world, batch, parts) {
  const light = new T.MeshBasicMaterial({ color: 0xffb414, toneMapped: false });
  const glow = new T.MeshBasicMaterial({
    color: 0xff7600, opacity: 0.15, transparent: true, depthWrite: false, toneMapped: false,
  });
  const root = new T.Group();
  root.name = 'breakdown';
  root.visible = false;
  world.add(root);
  let showDriver, flash;
  function show(cars, liftedCar) {
    const car = cars.find(c => c.breakdown && !c.hidden && c.id !== liftedCar);
    root.visible = !!car;
    if (!car) return;
    showDriver ??= roadside(root, batch, parts);
    flash ??= hazards(root, light, glow);
    root.position.set(car.x, 0.014 + (car.height ?? 0), car.z);
    root.rotation.set(car.pitch ?? 0, car.yaw, 0, 'YXZ');
    root.scale.setScalar(car.scale ?? 1);
    flash(car.variant, car.breakdown.age);
    if (showDriver(car.breakdown, car.variant)) return car;
  }
  return { show, materials: [light, glow] };
}
