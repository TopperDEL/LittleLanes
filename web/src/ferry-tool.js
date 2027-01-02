import { addPath, distance, point, project, prune, reservedEnd, roadWidth } from './map.js';
import { addFerry, pierAt, pierFits } from './ferry.js';
import { ferrySite } from './ferry-site.js';
import { layoutError } from './connections.js';

// An existing, inward-facing approach can serve as one (or both) of the
// terminals. Otherwise the ferry supplies a short ordinary two-way road.
function landing(town, p, first) {
  const site = ferrySite(town, p, first);
  if (typeof site === 'string') return site;
  const node = pierAt(town, p) ?? pierAt(town, site.shore);
  if (node) {
    const edge = town.edges.find(e => e.a === node.id || e.b === node.id);
    const next = town.nodes.find(n => n.id === (edge.a === node.id ? edge.b : edge.a));
    if (pierFits(node, next, site.berth)) {
      if (reservedEnd(town, node)) return 'Dieser Anschluss ist bereits belegt.';
      return { ...site, shore: node, connector: next, existing: true, half: roadWidth(edge) / 2 };
    }
  }
  return site;
}

function crossing(town, first, second) {
  // insertPath splits by replacement. Trial road arrays and the new ferry
  // are private until the complete pair, including its waterway, is valid.
  const next = { ...town, edges: town.edges.slice(), nodes: town.nodes.slice(), ferries: town.ferries?.slice() ?? [] };
  const approaches = [];
  for (const site of [first, second]) {
    if (site.existing) continue;
    const stroke = next.serial;
    const error = addPath(next, [site.connector, site.shore]);
    if (error) return { error };
    if (next.edges.length > 500) return { error: 'Für die Zufahrten fehlen freie Straßenabschnitte.' };
    if (!next.edges.some(e => e.stroke === stroke)) return { error: 'Wähle ein freies Stück Ufer.' };
    approaches.push(stroke);
  }
  const problem = addFerry(next, first.shore, second.shore) || layoutError(next);
  if (problem) return { error: problem };
  const route = next.ferries.at(-1);
  if (approaches.length) route.approaches = approaches;
  return { next, points: route.points };
}

export class FerryTool {
  get pending() { return !!this.first; }
  clear() { this.first = this.last = null; }

  // The first tap pins a full preview, without reserving any nodes or IDs.
  // A drag is the same operation with its start pinned only temporarily.
  preview(town, p, start) {
    if (!p) return { first: this.first };
    const previous = this.last;
    if (previous?.town === town && previous.start === start && distance(p, previous.p) < 0.025)
      return previous.plan;
    const first = this.first ?? landing(town, start ?? p);
    let plan;
    if (typeof first === 'string') plan = { error: first };
    else if (!this.pending && (!start || distance(start, p) < 0.36)) plan = { first };
    else {
      const second = landing(town, p, first);
      if (typeof second === 'string') plan = { first, error: second };
      else if (distance(first.shore, second.shore) < 1.5)
        plan = { first, error: 'Wähle ein zweites Ufer mit etwas Abstand.' };
      else plan = { first, second, ...crossing(town, first, second) };
    }
    this.last = { town, start, p: point(p.x, p.z), plan };
    return plan;
  }

  finish(town, start, end) {
    const plan = this.preview(town, end, start);
    this.clear();
    if (plan.next) return { next: structuredClone(plan.next) };
    this.first = plan.first;
    return { error: plan.error };
  }
}

// A road that the player connected or used remains part of their network.
export function removeFerry(town, index) {
  const [route] = town.ferries.splice(index, 1);
  if (!Array.isArray(route.approaches)) return;
  const isolated = town.edges.filter(e => route.approaches.includes(e.stroke) &&
    (e.b === route.a || e.b === route.b) &&
    !town.edges.some(o => o !== e && (o.a === e.a || o.b === e.a)));
  for (const edge of isolated) {
    const a = town.nodes.find(n => n.id === edge.a), b = town.nodes.find(n => n.id === edge.b);
    if (town.cars.some(c => distance(c, project(c, a, b)) <= roadWidth(edge) / 2)) continue;
    const trial = { ...town, edges: town.edges.filter(e => e !== edge) };
    prune(trial);
    if (!layoutError(trial)) Object.assign(town, trial);
  }
}
