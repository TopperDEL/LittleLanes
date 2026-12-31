import { flightDuration, flightPose, transferDuration, transferPose } from './flight.js';
import { runwayLength, JET_RUNWAY } from './runway.js';

const jets = strip => runwayLength(strip) >= JET_RUNWAY;
// One aircraft reserves both ends of a trip. A second aircraft must never
// depart from or land on either runway until the transfer has completed.
export class AirTraffic {
  constructor(random = Math.random) {
    this.random = random;
    this.planes = [];
    this.strips = [];
  }

  sync(items, unit) {
    this.unit = unit;
    this.strips = items.filter(o => o.type === 'airfield');
    const current = old => this.strips.find(s => s.id === old.id && s.x === old.x && s.z === old.z &&
      s.yaw === old.yaw && runwayLength(s) === runwayLength(old));
    this.planes = this.planes.filter(f => current(f.from) && (!f.to || current(f.to)));
    const count = Math.min(6, Math.ceil(this.strips.length / 2));
    this.planes.length = Math.min(this.planes.length, count);
    while (this.planes.length < count) {
      const free = this.free();
      const from = free.find(s => !jets(s)) ?? free[0];
      if (!from) break;
      const plane = { from, variant: +jets(from), time: 0 };
      this.planes.push(plane);
      this.schedule(plane, true);
    }
  }

  free() {
    return this.strips.filter(s => !this.planes.some(f => f.from.id === s.id || f.to?.id === s.id));
  }

  schedule(f, first = false) {
    const free = this.free();
    const destinations = free.filter(s => !f.variant || jets(s));
    const direct = destinations.length && (first || f.external || this.random() < 0.53);
    f.to = direct ? destinations[Math.floor(this.random() * destinations.length)] : null;
    f.external = !f.to;
    if (f.to) {
      f.duration = 1.5 + transferDuration(f.variant, f.from, f.to, this.unit);
    } else {
      // When a long and a short strip share the room, alternate a jet
      // service to the outside with a small plane that can use either.
      f.incoming = +!!(jets(f.from) && (!f.variant || !free.some(s => !jets(s))));
      f.duration = (flightDuration(f.variant) + flightDuration(f.incoming)) / 2;
    }
  }

  advance(dt) {
    for (const f of this.planes) {
      f.time += dt;
      while (f.time >= f.duration) {
        f.time -= f.duration;
        if (f.to) f.from = f.to;
        else f.variant = f.incoming;
        f.to = null;
        this.schedule(f);
      }
    }
  }

  pose(f) {
    if (f.to) {
      const t = Math.max(0, f.time - 1.5) / (f.duration - 1.5);
      return { variant: f.variant, ...transferPose(t, f.variant, f.from, f.to, this.unit) };
    }
    const half = flightDuration(f.variant) / 2;
    const variant = f.time < half ? f.variant : f.incoming;
    const time = f.time < half ? f.time : f.time - half + flightDuration(variant) / 2;
    return { variant, origin: f.from, ...flightPose(time, variant, runwayLength(f.from), this.unit) };
  }
}
