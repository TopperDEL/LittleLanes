import { distance, nearest, onRoad, validPoint } from './map.js';

const ahead = (r, from, to) => (to.x - from.x) * r.dx + (to.z - from.z) * r.dz;

// Reverse Dijkstra. One destination serves every candidate vehicle, including
// the ones looking at an already planned turn. A step starts at the END of a
// lane, so a car that passed a stop must find a legal way back to it.
function directions(incoming, edge, at) {
  const steps = new Map(), queue = [];
  function offer(next, remaining) {
    for (const { road, extra } of incoming.get(next)) {
      const cost = remaining + extra;
      if (cost >= (steps.get(road)?.cost ?? Infinity)) continue;
      const step = { road, next, cost };
      steps.set(road, step);
      let i = queue.length;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (queue[parent].cost <= cost) break;
        queue[i] = queue[parent];
        i = parent;
      }
      queue[i] = step;
    }
  }
  for (const road of incoming.keys()) {
    if (road.edge !== edge) continue;
    const t = ahead(road, road.start, at);
    // On ferry approaches some of the painted lane belongs to the ramp.
    if (t > -0.85 && t < road.length + 0.85) offer(road, Math.max(0, t));
  }
  while (queue.length) {
    const step = queue[0], last = queue.pop();
    if (queue.length) {
      let i = 0;
      while (2 * i + 1 < queue.length) {
        let child = 2 * i + 1;
        if (child + 1 < queue.length && queue[child + 1].cost < queue[child].cost) child++;
        if (queue[child].cost >= last.cost) break;
        queue[i] = queue[child];
        i = child;
      }
      queue[i] = last;
    }
    if (steps.get(step.road) === step) offer(step.road, step.cost + step.road.length);
  }
  return { edge, at, steps };
}

export class Dispatch {
  constructor(graph, roads, ships, lots) {
    this.graph = graph;
    this.plans = new Map();
    this.incoming = new Map(roads.map(r => [r, []]));
    const link = (road, next, extra = 0) => this.incoming.get(next).push({ road, extra });
    for (const road of roads) for (const next of road.next) link(road, next);
    // These are mandatory transfers. The ferry or garage, not the route
    // planner, moves the vehicle between lanes.
    for (const { ports: [a, b], length } of ships) {
      const trip = length + a.length + a.trim + b.length + b.trim;
      link(a.entry, b.exit, trip);
      link(b.entry, a.exit, trip);
    }
    for (const lot of lots) if (!lot.item.curb) link(lot.entry, lot.exit, 2 * lot.reach);
  }

  plan(point) {
    if (!point || !validPoint(point)) return null;
    const key = point.x + ':' + point.z;
    if (this.plans.has(key)) return this.plans.get(key);
    const hit = nearest(this.graph, point, true);
    const plan = onRoad(hit, 3.2) ? directions(this.incoming, hit.edge, hit.at) : null;
    // Rebuilt with Traffic whenever lane topology changes. Bound the number
    // of old destinations retained as new requests appear across the town.
    if (this.plans.size >= 24) this.plans.delete(this.plans.keys().next().value);
    this.plans.set(key, plan);
    return plan;
  }
}

// Count the part of the current path that cannot change (including any turn
// already underway), then use the route table from the first free decision.
export function travelDistance(path, plan) {
  if (!plan) return Infinity;
  const { samples, at } = path;
  let end = samples[0];
  for (let i = 1; i < samples.length; i++) {
    if (end.choice && end.s >= at) break;
    const prev = end;
    end = samples[i];
    const r = end.road;
    if (r.edge !== plan.edge) continue;
    const before = ahead(r, prev, plan.at), after = ahead(r, end, plan.at);
    if (before >= 0 && after <= 0 && before > after) {
      const s = prev.s + (end.s - prev.s) * before / (before - after);
      if (s >= at - 1e-6) return Math.max(0, s - at);
    }
  }
  const r = end.choice?.road ?? path.road;
  const rest = distance(end, r.end);
  if (r.edge === plan.edge) {
    const direct = ahead(r, end, plan.at);
    if (direct >= 0 && direct < rest + 0.85) return end.s - at + direct;
  }
  return end.s - at + rest + (plan.steps.get(r)?.cost ?? Infinity);
}
