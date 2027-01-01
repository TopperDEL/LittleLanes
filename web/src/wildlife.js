import { ferryRoutes } from './ferry.js';
import { railSegments, RAIL_WIDTH } from './rail.js';
import { clamp, distance, point, project, radius, roadWidth } from './map.js';
import { postRadius, segmentGap } from './fences.js';
import { runwayRoadOverlap } from './runway.js';
import { waterCrosses, waterGap } from './water.js';

export const isAnimal = item => item.type === 'animal' || (item.type === 'woodland' && item.variant < 6) ||
  (item.type === 'dig' && item.variant >= 3);
const range = 3.2;
const body = radius('animal'), reach = body + radius('feeder') + 0.02;

// Each animal has its own sequence so an edit doesn't redirect the herd.
function random(actor) {
  actor.seed = (Math.imul(actor.seed, 1664525) + 1013904223) >>> 0;
  return actor.seed / 2 ** 32;
}

function create(item) {
  const { x, z, variant, id } = item;
  const woodland = item.type === 'woodland';
  const actor = {
    home: item, seed: Math.imul(id + 1, 2654435761),
    pose: { x, z, yaw: item.yaw ?? 0, y: 0, roll: 0 },
    perched: woodland && variant >= 4,
    hops: woodland ? variant === 3 : item.type === 'animal' && variant === 5,
    speed: item.type === 'dig' ? [0.53, 0.39, 0.77][variant - 3] :
      (woodland ? [0.71, 0.81, 0.46, 1.04] : [0.55, 0.84, 0.64, 0.75, 1.05, 0.9])[variant] ?? 0.7,
  };
  actor.wait = random(actor) * 1.6;
  actor.phase = random(actor) * Math.PI * 2;
  return actor;
}

function barriers(town) {
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  const limits = town.edges.map(e => ({
    a: nodes.get(e.a), b: nodes.get(e.b), clearance: roadWidth(e) / 2 + body - 0.13,
  }));
  for (const f of town.fences ?? []) limits.push({ a: f, b: f.end, clearance: body + postRadius });
  // A zero-length barrier is a circle. Check the whole stride against
  // each painted footprint so a walker cannot cut through a hillside.
  for (const hill of town.terrain ?? []) limits.push({ a: hill, b: hill, clearance: body + hill.r });
  for (const { a, b } of railSegments(town)) limits.push({ a, b, clearance: body + RAIL_WIDTH / 2 });
  for (const { from, to, points } of ferryRoutes(town)) {
    limits.push({ a: from, b: points[0], clearance: body + 0.6 },
      { a: to, b: points.at(-1), clearance: body + 0.6 });
  }
  return limits;
}

// Check the whole stride before leaving the resting spot. Every interpolated
// pose lies on this segment, even when a frame is skipped.
function clear(actor, from, to, target, size = body) {
  if (waterCrosses(actor, from, to, size)) return false;
  for (const { a, b, clearance } of actor.limits) {
    if (segmentGap(from, to, a, b) < clearance - body + size) return false;
  }
  for (const item of actor.props) {
    if (item === target) continue;
    if (item.type === 'airfield' ? runwayRoadOverlap(item, from, to, size)
      : distance(item, project(item, from, to)) < size + radius(item)) return false;
  }
  return true;
}

function walk(actor, end, yaw, food) {
  const p = actor.pose;
  if (distance(end, actor.home) > range || !clear(actor, p, end, food)) return false;
  if (actor.nearby.some(q => distance(q, project(q, p, end)) < body * 2)) return false;
  const length = distance(p, end);
  actor.walk = { start: point(p.x, p.z), end, yaw, food, t: 0, duration: Math.max(0.1, length / actor.speed),
    strides: Math.max(1, Math.round(length / (actor.hops ? 0.54 : 0.68))) };
  return true;
}

function plan(actor) {
  const p = actor.pose;
  if (actor.feeders?.length && !actor.cooldown) {
    actor.feeders.sort((a, b) => distance(a, p) - distance(b, p));
    for (const food of actor.feeders) {
      // Stop short of the trough, but check all the way to it. A fence
      // between the animal's nose and the apples still blocks a meal.
      if (!clear(actor, p, food, food, 0.12)) continue;
      const yaw = Math.atan2(food.x - p.x, food.z - p.z);
      const end = point(food.x - Math.sin(yaw) * reach, food.z - Math.cos(yaw) * reach);
      if (walk(actor, end, yaw, food)) return;
    }
  }
  for (let i = 0; i < 10; i++) {
    const yaw = p.yaw + (random(actor) - 0.5) * (i < 3 ? 2.8 : Math.PI * 2);
    const length = (0.46 + random(actor) * 1.85) * (i < 6 ? 1 : 0.46);
    const end = point(p.x + Math.sin(yaw) * length, p.z + Math.cos(yaw) * length);
    if (walk(actor, end, yaw)) return;
  }
  actor.wait = 0.4 + random(actor);
}

function move(actor, dt) {
  const p = actor.pose;
  if (actor.perched) {
    // Keep the trunk planted. A quick woodpecker twitch contrasts with the owl's slow glance.
    actor.phase += dt;
    const t = actor.phase;
    p.yaw = (actor.home.yaw ?? 0) + (actor.home.variant === 4
      ? 0.34 * Math.sin(t * 1.32) : 0.05 * Math.sin(t * 14) * Math.max(0, Math.sin(t * 1.7)));
    return;
  }
  if (actor.cooldown) actor.cooldown = Math.max(0, actor.cooldown - dt);
  if (actor.heart) actor.heart = Math.max(0, actor.heart - dt / 2.4);
  if (!actor.walk) {
    p.y *= Math.exp(-14 * dt);
    p.roll *= Math.exp(-14 * dt);
    actor.wait -= dt;
    if (actor.wait <= 0) plan(actor);
    return;
  }
  const { walk } = actor;
  const angle = walk.yaw - p.yaw;
  const turn = Math.atan2(Math.sin(angle), Math.cos(angle));
  p.yaw += clamp(turn, -dt * 2.7, dt * 2.7);
  if (Math.abs(turn) > 0.06) return;
  walk.t = Math.min(1, walk.t + dt / walk.duration);
  const t = walk.t ** 2 * (3 - 2 * walk.t);
  const x = walk.start.x + (walk.end.x - walk.start.x) * t;
  const z = walk.start.z + (walk.end.z - walk.start.z) * t;
  // Another walker may have moved into the path since it was planned.
  if (actor.nearby.some(q => (q.x - x) ** 2 + (q.z - z) ** 2 < (body * 2) ** 2)) {
    actor.walk = null;
    actor.wait = 0.2 + random(actor);
    return;
  }
  p.x = x;
  p.z = z;
  const phase = walk.strides * t * Math.PI;
  p.y = actor.hops ? 0.131 * Math.abs(Math.sin(phase)) : 0.036 * Math.abs(Math.sin(2 * phase));
  p.roll = (actor.hops ? 0.024 : 0.047) * Math.sin(2 * phase);
  if (walk.t === 1) {
    actor.walk = null;
    if (walk.food) {
      actor.heart = 1;
      actor.wait = 2.4;
      actor.cooldown = 9 + random(actor) * 5;
    } else actor.wait = 0.45 + random(actor) * 2.35;
  }
}

export class Wildlife {
  constructor() {
    this.poses = new Map();
    this.actors = new Map();
  }

  sync(town) {
    const limits = barriers(town), props = town.items.filter(i => !isAnimal(i));
    const feeders = props.filter(o => o.type === 'feeder');
    const previous = this.actors;
    this.actors = new Map();
    this.poses.clear();
    for (const item of town.items) {
      if (!isAnimal(item)) continue;
      const old = previous.get(item.id);
      const actor = create(item);
      if (item.type === 'animal') actor.feeders = feeders.filter(o => distance(item, o) <= range + reach);
      const sight = actor.feeders?.length ? range + reach : range;
      actor.water = town.water?.filter(shape => waterGap(shape, item) <= sight + body);
      actor.limits = limits.filter(l => distance(item, project(item, l.a, l.b)) < sight + l.clearance);
      actor.props = props.filter(p => p.type === 'airfield' || distance(item, p) < sight + body + radius(p));
      // Recheck the route from the saved position after edits. Closing a pen
      // around the original plot must not leave the animal on the wrong side.
      if (old && old.home.type === item.type && old.home.variant === item.variant &&
          !distance(old.home, item) && old.home.yaw === item.yaw && clear(actor, item, old.pose)) {
        actor.pose = old.pose;
        actor.seed = old.seed;
        actor.wait = old.wait;
        actor.phase = old.phase;
        if (actor.feeders?.length) {
          actor.cooldown = old.cooldown;
          actor.heart = old.heart;
        }
        // A newly placed feeder can interrupt a stroll. A removed or
        // moved feeder cancels the trip even when its old spot is clear.
        if (actor.feeders?.length && !old.feeders.length) actor.wait = 0.15;
        else if (old.walk?.food) {
          const food = actor.feeders.find(q => !distance(q, old.walk.food));
          if (food && clear(actor, old.pose, food, food, 0.12) && clear(actor, old.pose, old.walk.end, food))
            actor.walk = { ...old.walk, food };
        } else if (old.walk && clear(actor, old.pose, old.walk.end)) actor.walk = old.walk;
      }
      this.actors.set(item.id, actor);
      this.poses.set(item.id, actor.pose);
    }
    const actors = [...this.actors.values()];
    for (const actor of actors) {
      actor.nearby = actors.filter(other => other !== actor &&
        distance(other.home, actor.home) < 2 * (range + body)).map(other => other.pose);
    }
    // A newly placed animal can occupy another animal's live position.
    // Yield to the new plot, following any chain of occupied home positions.
    const pending = actors.slice();
    while (pending.length) {
      const current = pending.pop();
      for (const actor of actors) {
        if (actor === current || !distance(actor.pose, actor.home) ||
            distance(actor.pose, current.pose) >= body * 2) continue;
        Object.assign(actor.pose, point(actor.home.x, actor.home.z), { y: 0, roll: 0 });
        actor.walk = null;
        actor.heart = 0;
        pending.push(actor);
      }
    }
  }

  step(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    let remaining = Math.min(dt, 0.25);
    while (remaining > 0) {
      const slice = Math.min(remaining, 1 / 30);
      for (const actor of this.actors.values()) move(actor, slice);
      remaining -= slice;
    }
  }
}
