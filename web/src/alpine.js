import { BoxGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, Object3D, Vector3 } from 'three';
import { cablePairs, CABLE_HEIGHT } from './cable.js';
import { heightAt } from './terrain.js';
import { helicopter, hiker, gondola } from './alpine-models.js';
import { clamp, distance } from './map.js';

const pad = 0.1, summit = 2.55;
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
  craft.position.set(item.x, item.elevation + pad, item.z);
  craft.rotation.set(0, item.yaw ?? 0, 0, 'YXZ');
  rope.visible = false;
  base.flight = null;
  base.wait = 0.2;
}

function waitOnSummit(peak) {
  const { item, walker } = peak;
  walker.position.set(item.x, summit + item.elevation, item.z);
  walker.rotation.y = item.yaw ?? 0;
  walker.scale.setScalar(1);
  walker.visible = true;
  peak.busy = false;
  peak.rest = 0;
}

function dispatch(base, peak, hover) {
  const home = base.item, target = peak.item;
  const yaw = Math.atan2(target.x - home.x, target.z - home.z);
  // The hiker faces back toward the pad. Align the winch precisely above
  // the raised hand before paying out any line.
  const x = target.x - (winch.x + hand.x) * Math.cos(yaw) - hand.z * Math.sin(yaw);
  const z = target.z + (winch.x + hand.x) * Math.sin(yaw) - hand.z * Math.cos(yaw);
  base.flight = { peak, x, z, yaw, hover, travel: Math.max(2, distance(home, { x, z }) / 3), time: 0 };
  peak.busy = true;
}

function rescue(base, dt) {
  const { item, craft, rope, flight } = base;
  const { peak, travel, yaw, hover } = flight;
  const { walker } = peak;
  flight.time += dt;
  const time = flight.time - 0.8; // Bring the rotors up to speed before lift-off.
  // Fly out, lower the line, attach, hoist and turn. Carry the hiker
  // underneath on the way home and land them before lowering the skids.
  const climb = Math.max(2.6, hover / 2.8), descent = Math.max(2.5, hover / 2.8);
  const overPeak = time - climb - travel;
  const homeward = overPeak - 6.4;
  const overPad = homeward - travel;
  const up = ease(time / climb), out = ease((time - climb) / travel);
  const lower = ease(overPeak / 2), lift = ease((overPeak - 2.4) / 2.3);
  const turn = ease((overPeak - 4.7) / 1.7), back = ease(homeward / travel);
  const down = ease(overPad / descent), retract = ease((overPad - descent) / 0.75);
  const land = ease((overPad - descent - 0.75) / 1.3);
  const away = out - back;
  const homeYaw = item.yaw ?? 0;
  const heading = homeYaw + angle(yaw - homeYaw) * up + Math.PI * turn +
    angle(homeYaw - yaw - Math.PI) * down;
  const deck = item.elevation + pad;
  const height = deck + (hover - deck) * up - (hover - item.elevation - touchdown) * down - (touchdown - pad) * land;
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
    const start = summit + peak.item.elevation;
    walker.position.y = start + (Math.max(deck, rope.position.y - hand.y - sling) - start) * lift;
  }
  const length = lower * (1 - retract) * (rope.position.y - walker.position.y - hand.y);
  rope.visible = length > 0.001;
  if (rope.visible) rope.scale.y = length;
  if (land > 0) walker.scale.setScalar(1 - land);
  if (land === 1) {
    walker.visible = false;
    peak.busy = false;
    peak.rest = 3;
    base.previous = peak.item.id;
    park(base);
    base.wait = 4;
  }
}

// A single cabin traverses the whole route at constant scale, stopping
// only at the two termini. Measure by cable length, including the climb.
function itinerary(town, posts) {
  const first = posts[0], last = posts.at(-1);
  if (first.x > last.x || (first.x === last.x && first.z > last.z)) posts.reverse();
  const points = posts.map(p => ({ x: p.x, z: p.z, y: CABLE_HEIGHT + heightAt(town, p) }));
  const edges = [];
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const span = Math.hypot(distance(a, b), b.y - a.y);
    edges.push({ a, b, span, start: length, yaw: Math.atan2(b.x - a.x, b.z - a.z) });
    length += span;
  }
  return { length, edges };
}

function shuttle(lift, dt) {
  const { car, length, edges } = lift;
  const run = Math.max(2, length / 1.5), leg = run + 0.9;
  lift.time = (lift.time + dt) % (2 * leg);
  const t = ease((lift.time % leg) / run);
  const progress = lift.time < leg ? t : 1 - t;
  const at = 0.5 + (length - 1) * progress;
  let i = 0;
  while (i + 1 < edges.length && edges[i + 1].start < at) i++;
  const { a, b, span, start, yaw } = edges[i];
  const d = at - start, u = d / span;
  car.position.set(a.x + u * (b.x - a.x), a.y + u * (b.y - a.y), a.z + u * (b.z - a.z));
  const lead = angle((edges[i - 1]?.yaw ?? yaw) - yaw) * ease(1 - d / 0.89);
  const trail = angle((edges[i + 1]?.yaw ?? yaw) - yaw) * ease(1 - (span - d) / 0.89);
  car.rotation.set(-0.06 * Math.sin(2 * Math.PI * progress), yaw + (lead + trail) * 0.5, 0, 'YXZ');
}

// Share the cabin's vertex-colour paint so the wires respect XR occlusion.
// All sloping spans together cost one draw, including multi-tower routes.
function wires(scene, lifts, material, previous) {
  const spans = Array.from(lifts.values()).flatMap(lift => lift.edges);
  let mesh = previous;
  if (mesh && (!spans.length || spans.length > mesh.instanceMatrix.count)) {
    scene.remove(mesh);
    mesh.geometry.dispose();
    mesh.dispose();
    mesh = undefined;
  }
  if (!spans.length) return;
  if (!mesh) {
    const box = new BoxGeometry(), paint = new Color(0x334363);
    const colors = new Float32Array(box.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) paint.toArray(colors, i);
    box.setAttribute('color', new Float32BufferAttribute(colors, 3));
    mesh = new InstancedMesh(box, material, spans.length);
    mesh.name = 'cables';
    mesh.castShadow = true;
    scene.add(mesh);
  }
  const pose = new Object3D();
  mesh.count = spans.length;
  for (const [i, { a, b, span, yaw }] of spans.entries()) {
    pose.position.set((b.x + a.x) / 2, (b.y + a.y) / 2, (b.z + a.z) / 2);
    pose.rotation.set(Math.atan2(a.y - b.y, distance(a, b)), yaw, 0, 'YXZ');
    pose.scale.set(0.044, 0.044, span);
    pose.updateMatrix();
    mesh.setMatrixAt(i, pose.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export function alpineLife(world, batch, parts) {
  const bases = new Map(), peaks = new Map(), lifts = new Map();
  const scene = new Group();
  scene.name = 'alpineLife';
  world.add(scene);
  let aircraft, line, cabin, cables, hover;
  const passengers = new Map();
  function passenger(look) {
    if (!passengers.has(look)) passengers.set(look, batch(hiker(parts, look)));
    return passengers.get(look);
  }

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
    const pads = new Map(), rocks = new Map(), pairs = cablePairs(town.items);
    // Keep the hoisted passenger above all visible peaks and lift cables.
    hover = 5;
    for (const hill of town.terrain ?? []) hover = Math.max(hover, hill.h + 2.35);
    for (const item of town.items) {
      if (item.type !== 'alpine') continue;
      if (item.variant === 0) pads.set(item.id, { ...item, elevation: heightAt(town, item) });
      if (item.variant === 1) {
        const elevation = heightAt(town, item);
        rocks.set(item.id, { ...item, elevation });
        hover = Math.max(hover, elevation + 5);
      }
      if (item.variant === 3) hover = Math.max(hover, heightAt(town, item) + CABLE_HEIGHT + 1.67);
    }
    const changed = (a, b) => !b || a.x !== b.x || a.z !== b.z || a.yaw !== b.yaw || a.elevation !== b.elevation;
    for (const [id, base] of bases) {
      const peak = base.flight?.peak;
      if (changed(base.item, pads.get(id))) {
        if (peak) waitOnSummit(peak);
        scene.remove(base.craft, base.rope);
        bases.delete(id);
      } else if (peak && changed(peak.item, rocks.get(peak.item.id))) park(base);
      else if (peak && base.flight.hover < hover) {
        waitOnSummit(peak);
        park(base);
      }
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
      const look = id % 16;
      const walker = passenger(look).clone();
      walker.name = 'hiker';
      walker.userData.id = id;
      scene.add(walker);
      const peak = { item: { ...item }, walker, look };
      waitOnSummit(peak);
      peaks.set(id, peak);
    }
    for (const [id, lift] of lifts) {
      if (pairs.get(id)?.length >= 2) continue;
      scene.remove(lift.car);
      lifts.delete(id);
    }
    for (const [id, posts] of pairs) {
      if (posts.length < 2) continue;
      if (!lifts.has(id)) {
        cabin ??= batch(gondola(parts));
        const car = cabin.clone();
        car.name = 'gondola';
        car.userData.pair = id;
        scene.add(car);
        lifts.set(id, { car, time: 0 });
      }
      const lift = lifts.get(id);
      Object.assign(lift, itinerary(town, posts));
      shuttle(lift, 0);
    }
    cables = wires(scene, lifts, cabin?.material, cables);
  }

  function step(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    for (const lift of lifts.values()) shuttle(lift, dt);
    for (const peak of peaks.values()) {
      if (peak.rest <= 0) continue;
      peak.rest -= dt;
      if (peak.rest <= 0) {
        // The last hiker has landed. The next one gets a new identity.
        peak.look = (peak.look + 5) % 16;
        peak.walker.geometry = passenger(peak.look).geometry;
        waitOnSummit(peak);
      }
    }
    for (const base of bases.values()) {
      let active = dt;
      if (!base.flight && (base.wait -= dt) <= 0) {
        active = -base.wait;
        let eligible = [...peaks.values()].filter(p => !p.busy && p.rest <= 0);
        if (eligible.length > 1) eligible = eligible.filter(p => p.item.id !== base.previous);
        if (eligible.length) dispatch(base, eligible[Math.floor(Math.random() * eligible.length)], hover);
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
