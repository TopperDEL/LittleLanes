import { distance } from './map.js';
import { needPlaces } from './need-places.js';

export const successDuration = 1.3;
const kinds = [0, 1, 2, 3, 4, 5, 9];
const collection = 3, post = 4;
const delivery = k => k === collection || k === post;

// Each service visits the homes in order. Keep the queue across scenery
// edits and put new households at the end of the current round.
class Round {
  queue = [];
  sync(homes) {
    const added = new Set(homes.keys());
    this.queue = this.queue.filter(id => added.delete(id));
    this.queue.push(...added);
  }

  take(homes) {
    const id = this.queue.shift();
    this.queue.push(id);
    return homes.get(id);
  }
}

export class Neighbourhood {
  constructor(random) {
    this.random = random;
    this.places = [];
    this.rounds = new Map([[collection, new Round()], [post, new Round()]]);
    this.parcels = new Map();
    this.resetDraw(kinds);
  }

  resetDraw(choices) {
    this.kinds = choices;
    this.delay = 3;
    this.preferFleet = true;
    this.bag = [];
    this.last = undefined;
    this.nextRound = collection;
    this.houseTurn = false;
  }

  sync(town, available) {
    const next = available ? kinds.filter(k => available[k]) : kinds;
    // A changed selection starts a fresh draw. Ordinary edits (including
    // adding a responding vehicle) keep the active bag and timer.
    if (next.length !== this.kinds.length || next.some((k, i) => k !== this.kinds[i])) this.resetDraw(next);
    this.places = next.length ? needPlaces(town) : [];
    this.homes = new Map(this.places.filter(p => p.house).map(p => [p.id, p]));
    for (const round of this.rounds.values()) round.sync(this.homes);
    for (const id of this.parcels.keys()) if (!this.homes.has(id)) this.parcels.delete(id);
    for (const id of this.homes.keys())
      if (!this.parcels.has(id)) this.parcels.set(id, this.parcels.size % 2 === 1);
  }

  step(dt, stops, cars, serves) {
    if (!this.places.length || (this.delay -= dt) > 0) return;
    this.delay = 1;
    const active = [...stops.values()].filter(job => job.need);
    const residents = active.filter(job => !job.site);
    if (residents.length >= Math.min(3, Math.ceil(this.places.length / 3))) return;
    const near = (p, q) => distance(p, q) < 3 || distance(p.at, q.at) < 2;
    const waiting = this.kinds.filter(k => !residents.some(job => job.variant === k));
    const rounds = this.homes.size ? waiting.filter(delivery) : [];
    const due = rounds.includes(this.nextRound) ? this.nextRound : rounds[0];
    const address = k => this.homes.get(this.rounds.get(k).queue[0]);
    // While a home is busy, keep its place in the round and let other
    // streets make requests. A permanent building project has its own
    // marker and must never prevent collection for a whole neighbourhood.
    const reserved = this.houseTurn && due != null ? address(due) : null;
    const blocked = reserved && residents.some(q => near(reserved, q));
    const free = this.places.filter(p => !active.some(q => near(p, q)) && !(blocked && near(p, reserved)));
    const possible = waiting.filter(k => {
      if (!delivery(k)) return free.some(p => p.kinds.includes(k));
      const home = address(k);
      return !blocked && home && !residents.some(q => near(home, q));
    });
    if (!possible.length) return;
    const pick = list => list[Math.floor(this.random() * list.length)];
    let available = this.bag.filter(k => possible.includes(k));
    if (!available.length) {
      this.bag = [...this.kinds];
      available = possible;
    }
    const staffed = k => cars.some(c => serves(c.variant, k));
    const matches = this.preferFleet ? available.filter(staffed) : [];
    this.preferFleet = !this.preferFleet;
    // Reserve every other draw for the next round, so another random wish
    // cannot keep taking the same house as soon as the last one expires.
    const variant = reserved && !blocked ? due : pick(matches.length ? matches : available);
    this.bag = this.bag.filter(k => k !== variant);
    this.houseTurn = !delivery(variant);
    let place;
    if (delivery(variant)) {
      place = this.rounds.get(variant).take(this.homes);
      this.nextRound = variant === post ? collection : post;
      if (variant === post) {
        const parcel = this.parcels.get(place.id);
        this.parcels.set(place.id, !parcel);
        place = { ...place, parcel };
      }
    } else {
      const sites = free.filter(p => p.kinds.includes(variant));
      const different = sites.filter(p => p.id !== this.last);
      const options = different.length ? different : sites;
      const roofs = options.filter(p => !p.curb);
      place = pick(roofs.length && this.random() < 0.8 ? roofs : options);
    }
    this.last = place.id;
    this.delay = 7 + this.random() * 4;
    return { place, variant };
  }
}
