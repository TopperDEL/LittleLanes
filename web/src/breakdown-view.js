import * as T from 'three';
import { addGlasses, addHair, appearance } from './appearance.js';
import { lensPositions } from './indicators.js';
import { GETAWAY } from './getaway.js';
import { getawayHead } from './chase-view.js';

const sides = [-1, 1], ink = 0x182338, navy = 0x28528c, white = 0xfff9ea,
  orange = 0xff6a16, yellow = 0xe7fc35, red = 0xf22223;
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

export function driverHead(g, parts, look) {
  const { leaves, box, round } = parts;
  const { skin } = look;
  leaves(g, skin, 0, 0, 0, 0.269, 0.263, 0.25, 2);
  addHair(g, parts, look, 0, 0, 0, 0.269, 0.263, 0.25, true);
  addGlasses(g, parts, look, 0, 0.005, 0.124, 0.269);
  for (const s of sides) {
    leaves(g, skin, s * 0.127, 0, 0, 0.047, 0.068, 0.049, 1);
    leaves(g, white, s * 0.047, 0.005, 0.108, 0.066, 0.067, 0.031, 1);
    leaves(g, ink, s * 0.045, 0.007, 0.12, 0.037, 0.046, 0.023, 1);
    leaves(g, white, s * 0.045 - 0.006, 0.016, 0.13, 0.012, 0.012, 0.009);
    box(g, ink, s * 0.026, -0.068, 0.103, 0.059, 0.012, 0.011).rotation.z = 0.34 * s;
  }
  leaves(g, look.nose, 0, -0.031, 0.123, 0.054, 0.043, 0.046, 1);
  leaves(g, look.accent, 0, 0.088, -0.012, 0.286, 0.174, 0.262, 2);
  round(g, navy, 0, 0.071, 0, 0.141, 0.032, 0.963, 16);
  leaves(g, look.accent, 0, 0.078, 0.11, 0.247, 0.026, 0.158, 1);
  leaves(g, yellow, 0, 0.174, -0.012, 0.039, 0.019, 0.039, 1);
}

function arm(g, { round, leaves }, { shirt, skin }) {
  round(g, shirt, 0, -0.066, 0, 0.036, 0.152, 1.18, 8);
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

// The first walk ends at the rear bumper. After putting down the sign
// the driver turns to the shoulder, then looks back at approaching cars.
function setOut(age, inner, driver, sign) {
  const exit = smoothstep(age, 0.25, 0.95), walk = smoothstep(age, 0.85, 2.67);
  const lower = smoothstep(age, 2.6, 3.2), aside = smoothstep(age, 3.52, 4.12);
  const clear = smoothstep(age, 3.21, 3.57);
  const shoulder = inner ? -0.42 : -0.503;
  const x = lerp(lerp(-0.175, shoulder, exit), -0.15, smoothstep(age, 2.02, 2.67));
  const turn = inner ? 1 : smoothstep(age, 0.72, 1.14);
  const yaw = -Math.PI / 2 * (1 + turn) + (Math.PI - 1) * clear + 3.35 * smoothstep(age, 4.12, 4.5);
  driver.position.set(lerp(x, shoulder + 0.03, aside), 0.102 * (1 - exit), 0.064 - walk + aside * 0.204);
  driver.rotation.y = yaw;
  driver.scale.setScalar(lerp(0.52, inner ? 0.7 : 1, exit));
  const swing = Math.sin(Math.PI * (exit * 2 + walk * 5 + aside * 2));
  const bend = lower - clear;
  sign.scale.setScalar(lerp(inner ? 0.56 : 0.9, 1, smoothstep(age, 1.94, 2.64)) * exit);
  holdSign(driver, sign, lower, bend, swing);
  return { exit, swing, bend, free: clear, glance: aside };
}

// Turn on a semicircle behind the car after picking the sign up. Its
// tangent is the walking direction throughout, including the return trip.
function collect(t, inner, driver, sign) {
  const shoulder = inner ? -0.42 : -0.503;
  const approach = smoothstep(t, 0, 0.19), reach = smoothstep(t, 0.14, 0.26);
  const lift = smoothstep(t, 0.26, 0.384), turn = smoothstep(t, 0.38, 0.62);
  const walk = smoothstep(t, 0.62, 0.89), enter = smoothstep(t, 0.87, 0.96);
  const angle = Math.PI * turn, radius = inner ? 0.12 : (-0.15 - shoulder) / 2;
  const x = lerp(shoulder + 0.03, -0.15, approach) - radius * (1 - Math.cos(angle));
  const z = -0.732 - approach * 0.204 - radius * Math.sin(angle) + walk;
  const yaw = lerp(2.35, Math.PI, smoothstep(t, 0.12, 0.21)) + angle + Math.PI / 2 * smoothstep(t, 0.856, 0.96);
  driver.position.set(lerp(lerp(x, shoulder, smoothstep(t, 0.62, 0.70)), -0.175, enter), 0.102 * enter, z);
  driver.rotation.y = yaw;
  driver.scale.setScalar(lerp(inner ? 0.7 : 1, 0.52, enter));
  const swing = Math.sin(Math.PI * (approach * 2 + turn * 3 + walk * 5 + enter));
  const bend = reach - lift;
  sign.scale.setScalar(lerp(1, inner ? 0.38 : 0.79, lift) * (1 - enter));
  holdSign(driver, sign, 1 - lift, bend, swing);
  return { exit: 1 - enter, swing, bend, free: 1 - reach, glance: 1 - approach };
}

function holdSign(driver, sign, planted, bend, swing) {
  const { x, y, z } = driver.position, yaw = driver.rotation.y;
  const grip = y + (0.174 + 0.014 * swing ** 2 - 0.028 * bend) * driver.scale.x;
  const reach = 0.184 * driver.scale.x;
  // The sign remains still on its feet until the driver grasps it.
  sign.rotation.set(0.49 * (1 - planted), planted === 1 ? Math.PI : yaw, 0, 'YXZ');
  sign.position.set(lerp(x + reach * Math.sin(yaw), -0.15, planted), grip * (1 - planted),
    lerp(z + reach * Math.cos(yaw), -1.12, planted));
}

// Only the head and sleeves change between drivers. The other meshes, and
// the shared batched paint used for XR depth testing, last for the whole town.
function roadside(root, batch, parts) {
  function bake(draw, look) {
    const g = new T.Group();
    draw(g, parts, look);
    return batch(g);
  }
  const driver = parts.group(root, 0, 0, 0), sign = bake(triangle);
  driver.name = 'driver';
  sign.name = 'warning-triangle';
  root.add(sign);
  const body = bake(vest), boot = bake(leg);
  const legs = [boot, boot.clone()];
  driver.add(body, ...legs);
  for (let i = 0; i < 2; i++) legs[i].position.x = sides[i] * 0.049;

  let previous, masked, face, arms;
  function dress(look, robber) {
    if (face) {
      body.remove(face, ...arms);
      face.geometry.dispose();
      arms[0].geometry.dispose();
    }
    face = bake(robber ? getawayHead : driverHead, look);
    if (robber) face.geometry.scale(0.75, 0.75, 0.75);
    face.name = 'head';
    face.position.y = 0.306;
    const sleeve = bake(arm, look);
    arms = [sleeve, sleeve.clone()];
    for (let i = 0; i < 2; i++) arms[i].position.set(sides[i] * 0.108, 0.143, 0);
    body.add(face, ...arms);
    previous = look;
    masked = robber;
  }

  return car => {
    const { age, inner, remaining } = car.breakdown;
    const robber = car.variant === GETAWAY;
    const look = appearance(robber ? car.id : car.breakdown.look ?? car.id);
    if (look !== previous || masked !== robber) dress(look, robber);
    const { exit, swing, bend, free, glance } = remaining < 3
      ? collect(1 - remaining / 3, inner, driver, sign)
      : setOut(age, inner, driver, sign);
    driver.visible = sign.visible = exit > 0;
    body.position.y = 0.15 + 0.014 * swing ** 2 - 0.028 * bend;
    body.rotation.x = 0.49 * bend + 0.036 * swing ** 2;
    face.scale.setScalar(inner ? 0.91 : 1);
    face.rotation.set(-0.25 + 0.31 * bend, 0.52 * glance * Math.sin(age * 2.6), swing * 0.075);
    for (let i = 0; i < 2; i++) {
      const stride = sides[i] * swing;
      const tilt = legs[i].rotation.x = 0.52 * stride;
      legs[i].position.y = 0.15 * Math.cos(tilt) + (stride > 0 ? 0.123 : -0.0485) * Math.sin(tilt);
      arms[i].rotation.x = lerp(-1.41 + 0.27 * bend, -0.13 - 0.6 * stride, free);
      arms[i].rotation.z = sides[i] * 0.13 * free;
    }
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
      const [rear, front, y] = lensPositions(variant);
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
    if (showDriver(car)) return car;
  }
  return { show, materials: [light, glow] };
}
