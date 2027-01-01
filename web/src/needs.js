import { distance } from './map.js';
import { needPlaces } from './need-places.js';

export const successDuration = 1.3;
const kinds = [0, 1, 2, 3, 4, 5, 9];

// Draw without replacement. A neighbourhood gets a mix of wishes even if
// only one kind of vehicle happens to be available (or none at all).
export class Neighbourhood {
  constructor(random) {
    this.random = random;
    this.places = [];
    this.resetDraw(kinds);
  }

  resetDraw(choices) {
    this.kinds = choices;
    this.delay = 3;
    this.preferFleet = true;
    this.bag = [];
    this.last = undefined;
  }

  sync(town, streetEvents, available) {
    const next = available ? kinds.filter(k => available[k]) : kinds;
    // A changed selection starts a fresh draw. Ordinary edits (including
    // adding a responding vehicle) keep the active bag and timer.
    if (next.length !== this.kinds.length || next.some((k, i) => k !== this.kinds[i])) this.resetDraw(next);
    this.places = next.length ? needPlaces(town, streetEvents) : [];
  }

  step(dt, stops, cars, serves) {
    if (!this.places.length || (this.delay -= dt) > 0) return;
    this.delay = 1;
    const active = [...stops.values()].filter(job => job.need);
    const residents = active.filter(job => !job.site);
    if (residents.length >= Math.min(3, Math.ceil(this.places.length / 3))) return;
    const free = this.places.filter(p => !active.some(q => distance(p, q) < 3 || distance(p.at, q.at) < 2));
    const possible = this.kinds.filter(k => !residents.some(job => job.variant === k) && free.some(p => p.kinds.includes(k)));
    if (!possible.length) return;
    const pick = list => list[Math.floor(this.random() * list.length)];
    let available = this.bag.filter(k => possible.includes(k));
    if (!available.length) {
      this.bag = [...this.kinds];
      available = possible;
    }
    // Give a newly started fleet something to do early on. Every other
    // draw stays completely independent of what the player has built.
    const matches = this.preferFleet ? available.filter(k => cars.some(c => serves(c.variant, k))) : [];
    this.preferFleet = !this.preferFleet;
    const variant = pick(matches.length ? matches : available);
    this.bag.splice(this.bag.indexOf(variant), 1);
    const sites = free.filter(p => p.kinds.includes(variant));
    const different = sites.filter(p => p.id !== this.last);
    const options = different.length ? different : sites;
    const roofs = options.filter(p => !p.curb);
    const place = pick(roofs.length && this.random() < 0.8 ? roofs : options);
    this.last = place.id;
    this.delay = 7 + this.random() * 4;
    return { place, variant };
  }
}
