import { animalTraits } from './animal-traits.js';
import { ferryRoutes } from './ferry.js';
import { railSegments, RAIL_WIDTH } from './rail.js';
import { clamp, distance, point, project, radius, roadWidth } from './map.js';
import { postRadius, segmentGap } from './fences.js';
import { runwayRoadOverlap } from './runway.js';
import { waterCrosses, waterGap } from './water.js';

export const isAnimal = item => !!animalTraits(item.type, item.variant);
const range = 3.2;
const ease = t => t * t * (3 - 2 * t);
const body = radius('animal'), reach = body + radius('feeder') + 0.02;

// Each animal has its own sequence so an edit doesn't redirect the herd.
function random(actor) {
  actor.seed = (Math.imul(actor.seed, 1664525) + 1013904223) >>> 0;
  return actor.seed / 2 ** 32;
}

function restingPose({ x, z, yaw = 0 }) {
  return { x, z, yaw, y: 0, roll: 0, pitch: 0, cycle: 0, weight: 0, turn: 0 };
}

function create(item) {
  const { type, variant, id } = item;
  const actor = {
    home: item, seed: Math.imul(id + 1, 2654435761),
    pose: restingPose(item), traits: animalTraits(type, variant),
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
  const turn = Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw));
  const pivot = Math.abs(turn) / 2.9;
  const cycles = length / actor.traits.stride;
  // Turn in place first, keeping the entire walk on the checked segment.
  actor.walk = { start: point(p.x, p.z), end, food, yaw: p.yaw, turn, pivot, elapsed: -pivot,
    duration: Math.max(0.2, length / actor.traits.speed), cycles: actor.traits.hop ? Math.max(1, Math.round(cycles)) : cycles };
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
  actor.phase += dt;
  if (actor.traits.perched) return;
  if (actor.cooldown) actor.cooldown = Math.max(0, actor.cooldown - dt);
  if (actor.heart) {
    actor.heart = Math.max(0, actor.heart - dt / 2.4);
    if (!actor.heart) actor.meal = null;
  }
  if (!actor.walk) {
    const settle = Math.exp(-14 * dt);
    p.y *= settle;
    p.roll *= settle;
    p.pitch *= settle;
    p.weight *= settle;
    p.turn *= settle;
    actor.wait -= dt;
    if (actor.wait <= 0) plan(actor);
    return;
  }
  const { walk } = actor;
  walk.elapsed += dt;
  if (walk.elapsed < 0) {
    const t = 1 + walk.elapsed / walk.pivot;
    p.yaw = walk.yaw + walk.turn * ease(t);
    p.turn = clamp(walk.turn, -1, 1) * Math.sin(Math.PI * t);
    p.weight = actor.traits.hop ? 0 : Math.abs(p.turn) * 0.62;
    p.cycle = t * walk.pivot * 1.8;
    p.roll = -0.035 * p.turn;
    return;
  }
  p.yaw = walk.yaw + walk.turn;
  p.turn = 0;
  const time = Math.min(1, walk.elapsed / walk.duration);
  let t = ease(time);
  if (actor.traits.hop) {
    // Settle between bounds. Feet gather just before take-off and reach
    // forward for landing, with no horizontal drift while on the ground.
    const beat = time * walk.cycles, hop = Math.floor(beat);
    const flight = clamp((beat - hop - 0.1) / 0.8, 0, 1);
    t = (hop + ease(flight)) / walk.cycles;
    p.cycle = flight;
    p.weight = 4 * flight * (1 - flight);
    p.y = actor.traits.hop * p.weight;
    p.pitch = 0.33 * (2 * flight - 1) * p.weight;
    p.roll = 0;
  } else {
    p.cycle = walk.cycles * t;
    p.weight = Math.min(1, 8 * time * (1 - time));
    const step = p.cycle * Math.PI * 2;
    p.y = 0.009 * p.weight * Math.sin(step) ** 2;
    p.roll = 0.033 * p.weight * Math.sin(step);
  }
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
  if (time === 1) {
    actor.walk = null;
    if (walk.food) {
      actor.meal = walk.food;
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
          if (old.heart) {
            actor.meal = actor.feeders.find(q => !distance(q, old.meal));
            if (actor.meal) actor.heart = old.heart;
          }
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
        Object.assign(actor.pose, restingPose(actor.home));
        actor.walk = null;
        actor.heart = 0;
        actor.meal = null;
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
