import { Group, Vector3 } from 'three';
import { helicopter, hiker, gondola } from './alpine-models.js';
import { clamp, distance } from './map.js';

const pad = 0.1, summit = 2.55, hover = 5, cable = 2.3;
const winch = new Vector3(0.38, 0.25, 0);
const hand = new Vector3(0.26, 0.697, 0.04);
const sling = 0.43;
const touchdown = pad + hand.y + sling - winch.y;
const angle = delta => Math.atan2(Math.sin(delta), Math.cos(delta));
function ease(t) {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
}

function park(base) {
  const { item, craft, rope } = base;
  craft.position.set(item.x, pad, item.z);
  craft.rotation.set(0, item.yaw ?? 0, 0, 'YXZ');
  rope.visible = false;
  base.flight = null;
  base.wait = 0.2;
}

function waitOnSummit(peak) {
  const { item, walker } = peak;
  walker.position.set(item.x, summit, item.z);
  walker.rotation.y = item.yaw ?? 0;
  walker.scale.setScalar(1);
  walker.visible = true;
  peak.busy = false;
  peak.rest = 0;
}

function dispatch(base, peak) {
  const home = base.item, target = peak.item;
  const yaw = Math.atan2(target.x - home.x, target.z - home.z);
  // The hiker faces back toward the pad. Align the winch precisely above
  // the raised hand before paying out any line.
  const x = target.x - (winch.x + hand.x) * Math.cos(yaw) - hand.z * Math.sin(yaw);
  const z = target.z + (winch.x + hand.x) * Math.sin(yaw) - hand.z * Math.cos(yaw);
  base.flight = { peak, x, z, yaw, travel: Math.max(2, distance(home, { x, z }) / 3), time: 0 };
  peak.busy = true;
}

function rescue(base, dt) {
  const { item, craft, rope, flight } = base;
  const { peak, travel, yaw } = flight;
  const { walker } = peak;
  flight.time += dt;
  const time = flight.time - 0.8; // Bring the rotors up to speed before lift-off.
  // Fly out, lower the line, attach, hoist and turn. Carry the hiker
  // underneath on the way home and land them before lowering the skids.
  const overPeak = time - 2.6 - travel;
  const homeward = overPeak - 6.4;
  const overPad = homeward - travel;
  const up = ease(time / 2.6), out = ease((time - 2.6) / travel);
  const lower = ease(overPeak / 2), lift = ease((overPeak - 2.4) / 2.3);
  const turn = ease((overPeak - 4.7) / 1.7), back = ease(homeward / travel);
  const down = ease(overPad / 2.5), retract = ease((overPad - 2.5) / 0.75);
  const land = ease((overPad - 3.25) / 1.3);
  const away = out - back;
  const homeYaw = item.yaw ?? 0;
  const heading = homeYaw + angle(yaw - homeYaw) * up + Math.PI * turn +
    angle(homeYaw - yaw - Math.PI) * down;
  const height = pad + (hover - pad) * up - (hover - touchdown) * down - (touchdown - pad) * land;
  const cruise = Math.sin(Math.PI * away);
  craft.position.set(item.x + (flight.x - item.x) * away, height + 0.42 * cruise ** 2,
    item.z + (flight.z - item.z) * away);
  craft.rotation.set(0.13 * cruise * Math.cos(Math.PI * away) * (1 - 2 * turn), heading,
    -0.07 * cruise, 'YXZ');

  const facing = peak.item.yaw ?? 0;
  walker.rotation.y = facing + angle(yaw + Math.PI - facing) * out + Math.PI * turn +
    angle(homeYaw - yaw - Math.PI) * down;
  rope.position.copy(winch).applyQuaternion(craft.quaternion).add(craft.position);
  if (lift > 0) {
    walker.position.copy(hand).applyQuaternion(walker.quaternion).negate().add(rope.position);
    walker.position.y = summit + (Math.max(pad, rope.position.y - hand.y - sling) - summit) * lift;
  }
  const length = lower * (1 - retract) * (rope.position.y - walker.position.y - hand.y);
  rope.visible = length > 0.001;
  if (rope.visible) rope.scale.y = length;
  if (overPad > 3.25) walker.scale.setScalar(1 - ease((overPad - 3.25) / 1.3));
  if (overPad >= 4.55) {
    walker.visible = false;
    peak.busy = false;
    peak.rest = 3;
    base.previous = peak.item.id;
    park(base);
    base.wait = 4;
  }
}

function shuttle(lift, dt) {
  const { a, b, car } = lift;
  const span = distance(a, b), inset = Math.min(0.5 / span, 0.25);
  const run = Math.max(2, span / 1.5), leg = run + 0.9;
  lift.time = (lift.time + dt) % (2 * leg);
  const t = ease((lift.time % leg) / run);
  const progress = lift.time < leg ? t : 1 - t;
  const at = inset + (1 - 2 * inset) * progress;
  car.position.set(a.x + at * (b.x - a.x), cable, a.z + at * (b.z - a.z));
  car.rotation.set(-0.06 * Math.sin(2 * Math.PI * progress),
    Math.atan2(b.x - a.x, b.z - a.z), 0, 'YXZ');
}

export function alpineLife(world, batch, parts) {
  const bases = new Map(), peaks = new Map(), lifts = new Map();
  const scene = new Group();
  scene.name = 'alpineLife';
  world.add(scene);
  let aircraft, line, passenger, cabin;

  // Make each moving part once. All bases, peaks and pylons share these
  // geometries and the terrain's paint, including the two spinning rotors.
  function makeBase(item) {
    if (!aircraft) {
      const model = helicopter(parts);
      const rotors = ['mainRotor', 'tailRotor'].map(name => {
        const rotor = model.getObjectByName(name);
        rotor.removeFromParent();
        const pivot = rotor.position.clone();
        rotor.position.set(0, 0, 0);
        const motor = batch(rotor);
        motor.position.copy(pivot);
        motor.name = name;
        return motor;
      });
      aircraft = batch(model);
      aircraft.add(...rotors);
      aircraft.name = 'helicopter';
      const rope = new Group();
      parts.round(rope, 0xffb21a, 0, -0.5, 0, 0.017, 1, 1, 7);
      line = batch(rope);
      line.name = 'rescueRope';
    }
    const craft = aircraft.clone(), rope = line.clone();
    craft.userData.id = item.id;
    scene.add(craft, rope);
    const base = { item: { ...item }, craft, rope, spin: 0 };
    park(base);
    return base;
  }

  function sync(town) {
    const pads = new Map(), rocks = new Map(), pairs = new Map();
    for (const item of town.items) {
      if (item.type !== 'alpine') continue;
      if (item.variant === 0) pads.set(item.id, item);
      if (item.variant === 1) rocks.set(item.id, item);
      if (item.variant === 3 && item.pair != null) {
        if (!pairs.has(item.pair)) pairs.set(item.pair, []);
        pairs.get(item.pair).push(item);
      }
    }
    const changed = (a, b) => !b || a.x !== b.x || a.z !== b.z || a.yaw !== b.yaw;
    for (const [id, base] of bases) {
      const peak = base.flight?.peak;
      if (changed(base.item, pads.get(id))) {
        if (peak) waitOnSummit(peak);
        scene.remove(base.craft, base.rope);
        bases.delete(id);
      } else if (peak && changed(peak.item, rocks.get(peak.item.id))) park(base);
    }
    for (const [id, peak] of peaks) {
      if (changed(peak.item, rocks.get(id))) {
        scene.remove(peak.walker);
        peaks.delete(id);
      }
    }
    for (const [id, item] of pads) if (!bases.has(id)) bases.set(id, makeBase(item));
    for (const [id, item] of rocks) {
      if (peaks.has(id)) continue;
      passenger ??= batch(hiker(parts));
      const walker = passenger.clone();
      walker.name = 'hiker';
      walker.userData.id = id;
      scene.add(walker);
      const peak = { item: { ...item }, walker };
      waitOnSummit(peak);
      peaks.set(id, peak);
    }
    for (const [id, lift] of lifts) {
      if (pairs.get(id)?.length === 2) continue;
      scene.remove(lift.car);
      lifts.delete(id);
    }
    for (const [id, posts] of pairs) {
      if (posts.length !== 2) continue;
      const [a, b] = posts.sort((p, q) => p.x - q.x || p.z - q.z);
      if (!lifts.has(id)) {
        cabin ??= batch(gondola(parts));
        const car = cabin.clone();
        car.name = 'gondola';
        car.userData.pair = id;
        scene.add(car);
        lifts.set(id, { car, time: 0 });
      }
      const lift = lifts.get(id);
      Object.assign(lift, { a, b });
      shuttle(lift, 0);
    }
  }

  function step(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    for (const lift of lifts.values()) shuttle(lift, dt);
    for (const peak of peaks.values()) {
      if (peak.rest <= 0) continue;
      peak.rest -= dt;
      if (peak.rest <= 0) waitOnSummit(peak);
    }
    for (const base of bases.values()) {
      let active = dt;
      if (!base.flight && (base.wait -= dt) <= 0) {
        active = -base.wait;
        let eligible = [...peaks.values()].filter(p => !p.busy && p.rest <= 0);
        if (eligible.length > 1) eligible = eligible.filter(p => p.item.id !== base.previous);
        if (eligible.length) dispatch(base, eligible[Math.floor(Math.random() * eligible.length)]);
        else base.wait = 0.5;
      }
      if (base.flight) rescue(base, active);
      base.spin = clamp(base.spin + (base.flight ? active / 0.8 : -dt), 0, 1);
      const [main, tail] = base.craft.children;
      main.rotation.y += base.spin * dt * 25;
      tail.rotation.x += base.spin * dt * 39;
    }
  }
  return { sync, step };
}
