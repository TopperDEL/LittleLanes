import { GETAWAY } from './getaway.js';
import { along, across, crossesTracks } from './lane-change.js';
import { isServiceCar } from './service-fleet.js';
import { HALF_WIDTH, signalState, touching } from './traffic.js';

function eligible(d, traffic) {
  const { pose: car, holdTicks, pass, yieldTo, ramp } = d;
  if (d.clearPast || car.variant === GETAWAY || isServiceCar(car.variant) || holdTicks || pass || yieldTo?.pass || ramp ||
      car.ferry != null || car.parking != null || car.hidden || car.scale < 1 || car.breakdown) return false;
  const p = d.occupied[1], r = p.road;
  return !p.uTurn && !p.edge.structure && r.port == null && r.departure == null &&
    p.dx * r.dx + p.dz * r.dz > 0.99999 && Math.abs(across(r.start, p, r)) < 0.001 &&
    !crossesTracks(traffic, p, r, 4);
}

function rearEnd(first, second) {
  const p = first.occupied[1], q = second.occupied[1], r = p.road;
  const gap = along(q, p, r) - first.rear - second.front;
  if (gap < 0.22 || gap > 2.85 || second.speed < 0.5) return;
  const room = along(p, r.end, r);
  const braking = first.speed ** 2 / 6;
  // Brake into the very start of the actual turn, while the rear bumper
  // is still in the following lane. Never nudge a car into a red light.
  const path = first.path;
  const curve = path.samples.findIndex((s, i) => i && s.road === r && s.turn && !s.uTurn);
  if (curve > 0 && !r.to.signal && r.to.degree >= 3) {
    const distance = path.samples[curve - 1].s - path.at + 0.06;
    if (distance >= braking && distance < 1.9) return { kind: 'turn', distance };
  }
  if (room > r.to.clearance + braking + 0.9) return { kind: 'braking', distance: braking };
}

function straightThrough(driver) {
  const r = driver.occupied[1].road;
  const exit = driver.path.samples.find((s, i) => i && s.road !== r)?.road;
  return exit && !exit.edge.structure && exit.length > 3 && exit.side === r.side &&
    r.dx * exit.dx + r.dz * exit.dz > 0.999999;
}

function redLight(first, second, time) {
  const p = first.occupied[1], q = second.occupied[1], node = p.road.to;
  if (!node.signal || q.road.to !== node || Math.abs(p.dx * q.dx + p.dz * q.dz) > 0.001 ||
      signalState(node, p.dx, p.dz, time) !== 'green' ||
      signalState(node, q.dx, q.dz, time) !== 'red' ||
      signalState(node, q.dx, q.dz, time + 3.5) !== 'red' ||
      !straightThrough(first) || !straightThrough(second)) return;
  const line = second.path.signals[0];
  if (line?.road.to !== node || line.s > second.path.at + 0.7) return;
  // The paths cross at right angles. The second car rolls past its own
  // stop line, aiming its nose at the side of the car with right of way.
  const distance = along(p, q, p);
  const room = along(q, p, q) - second.front - HALF_WIDTH;
  if (distance < Math.max(0.35, first.speed ** 2 / 6) || distance > 2.55 ||
      room < second.speed ** 2 / 6 + 0.18 || room > 2.6) return;
  return { kind: 'red', distance, node, room };
}

// Pick two real road users with intersecting routes. No teleport, replacement
// cars or changes to the saved town. Only this pair can touch bumpers.
export function startAccident(traffic, random = Math.random) {
  if (traffic.broken || traffic.workZone || traffic.accident || !traffic.drivers) return false;
  const cars = traffic.drivers.filter(d => eligible(d, traffic));
  const options = { braking: [], turn: [], red: [] };
  for (const first of cars) {
    if (first.speed < 0.6) continue;
    const p = first.occupied[1];
    for (const second of cars) {
      if (first === second) continue;
      const q = second.occupied[1];
      const plan = p.road === q.road ? rearEnd(first, second) : redLight(first, second, traffic.time);
      if (!plan) continue;
      // Do not try to drive through an intervening vehicle.
      if (traffic.drivers.some(d => {
        if (d === first || d === second || d.pose.parking != null || d.pose.ferry != null) return false;
        const x = d.occupied[1];
        return (x.road === q.road && along(q, x, q) > 0 && along(q, x, q) < along(q, p, q)) ||
          (x.road === p.road && along(p, x, p) > 0 && along(p, x, p) < plan.distance + 1.5);
      })) continue;
      options[plan.kind].push({ first, second, ...plan });
    }
  }
  const choices = options.red.length ? options.red : options.turn.length ? options.turn : options.braking;
  if (!choices.length) return false;
  const scene = choices[Math.floor(random() * choices.length)];
  const { first, second, distance, node, room } = scene;
  const stop = first.path.at + distance, hit = node && second.path.at + room;
  let elapsed = 0;
  traffic.accident = first.accident = second.accident = scene;
  if (node) second.runRed = node;
  else second.bumpTarget = first;

  scene.cancel = () => {
    // A live edit can cancel a stop with the two cars still touching.
    // The car with right of way must be able to clear the other nose.
    if (!scene.recovering && node && along(first.pose, second.pose, first.occupied[1]) > -1.5) first.clearPast = second;
    first.brakingLimit = second.brakingLimit = second.runRed = second.bumpTarget = null;
    traffic.accident = first.accident = second.accident = null;
  };
  scene.step = dt => {
    elapsed += dt;
    if (scene.age != null) {
      scene.age += dt;
      if (scene.recovering || scene.age < 7) return;
      scene.stopped = false;
      first.brakingLimit = null;
      if (scene.age > 7.85) second.brakingLimit = null;
      if (scene.age > 9) scene.cancel();
      return;
    }
    if (touching(first, second)) {
      scene.stopped = true;
      scene.age = 0;
      second.bumpTarget = second.runRed = null;
      first.speed = second.speed = first.brakingLimit = second.brakingLimit = 0;
      return;
    }
    if (elapsed > 6 || (node && signalState(node, second.occupied[1].dx, second.occupied[1].dz, traffic.time) !== 'red'))
      return scene.cancel();
    const remaining = stop - first.path.at;
    first.brakingLimit = Math.sqrt(6 * Math.max(0, remaining));
    if (node) {
      const room = hit - second.path.at;
      second.brakingLimit = remaining > 0.21
        ? Math.min(1, Math.sqrt(5 * Math.max(0, room - 0.14)))
        : Math.min(1, Math.max(0.32, room * 2));
    }
  };
  scene.step(0);
  return true;
}
