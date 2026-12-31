import { nearest, radius, roadWidth } from './map.js';

// Save format: stop i uses vehicle 11+i. Some vehicles share a depot.
export const services = [
  ['Feuerwehr', 'Feuerwache', 'Lagerfeuer', 'Feuer gelöscht!'],
  ['Polizeibus', 'Polizeiwache', 'Absperrung', 'Straße gesichert!'],
  ['Rettung', 'Klinik', 'Erste Hilfe', 'Hilfe ist da!'],
  ['Müllauto', 'Recyclinghof', 'Tonnen', 'Tonnen geleert!'],
  ['Postauto', 'Postamt', 'Briefkasten', 'Post abgeholt!'],
  ['Linienbus', 'Busbahnhof', 'Haltestelle', 'Fahrgäste eingestiegen!'],
  ['Kehrmaschine', 'Betriebshof', 'Herbstlaub', 'Laub aufgekehrt!', 6],
  ['Räumwagen', 'Betriebshof', 'Schnee', 'Schnee geräumt!', 6],
  ['Abschlepper', 'Betriebshof', 'Pannenauto', 'Pannenauto abgeholt!', 6],
  ['Vanille', 'Eistheke', 'Vanillefans', 'Vanilleeis verteilt!', 9],
  ['Erdbeere', 'Eistheke', 'Erdbeerfans', 'Erdbeereis verteilt!', 9],
  ['Minze', 'Eistheke', 'Minzfans', 'Minzeis verteilt!', 9],
];
export const stationFor = i => services[i][4] ?? i;
export const firstServiceCar = 11;

// A stop works in either direction. On a multi-lane road watch a narrow
// cross-section at the closest point, not the entire area around the toy.
export function access(town, item) {
  const { at, d, edge, a, b } = nearest(town, item);
  if (!edge) return null;
  const half = roadWidth(edge) / 2;
  if (d > half + radius(item.type) + 1.8) return null;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const x = (b.x - a.x) / length, z = (b.z - a.z) / length;
  return (car) => {
    const dx = car.x - at.x, dz = car.z - at.z;
    return Math.abs(dx * x + dz * z) < 0.85 && Math.abs(dx * z - dz * x) <= half;
  };
}

// A job belongs to one vehicle until it reaches its own base. Editing
// scenery keeps trips in progress. No transient state is written to a save.
export class Services {
  constructor(announce) {
    this.announce = announce;
    this.clear();
  }

  clear() {
    this.stops = new Map();
    this.depots = [];
    this.completed = 0;
  }

  sync(town, cars) {
    const old = this.stops;
    this.stops = new Map();
    this.depots = [];
    for (const item of town.items) {
      if (item.type === 'depot') {
        const near = access(town, item);
        if (near) this.depots.push({ variant: item.variant, near });
      }
      if (item.type !== 'stop') continue;
      const previous = old.get(item.id);
      const job = previous?.variant === item.variant ? previous : { variant: item.variant, cooldown: 0 };
      job.near = access(town, item);
      if (!cars.some(c => c.id === job.car && c.variant === firstServiceCar + item.variant)) job.car = null;
      this.stops.set(item.id, job);
    }
  }

  step(dt, traffic) {
    if (!this.stops.size) return;
    for (const job of this.stops.values()) {
      if (job.cooldown > 0) {
        job.cooldown -= dt;
        continue;
      }
      const [, station, , response] = services[job.variant];
      const depot = stationFor(job.variant);
      if (job.car != null) {
        const car = traffic.cars.find(c => c.id === job.car);
        if (!car || !this.depots.some(d => d.variant === depot)) {
          // A removed depot must not strand the load indefinitely.
          job.car = null;
          job.cooldown = 5;
          continue;
        }
        // Opposite sides of one road can share the same access point.
        if (!job.departed && job.near?.(car)) continue;
        job.departed = true;
        if (!this.depots.some(d => d.variant === depot && d.near(car))) continue;
        this.completed++;
        traffic.hold(job.car, 0.7);
        // Several stops on one trip count as one return to the depot.
        for (const load of this.stops.values()) {
          if (load.car === car.id && load.departed) {
            load.car = null;
            load.cooldown = 5;
          }
        }
        this.announce(station + ' erreicht! Touren: ' + this.completed);
      } else if (job.near) {
        const car = traffic.cars.find(c => c.variant === job.variant + firstServiceCar && job.near(c));
        if (!car) continue;
        job.car = car.id;
        job.departed = false;
        traffic.hold(car.id, 1.25);
        const destination = this.depots.some(d => d.variant === depot)
          ? ' Nächstes Ziel: ' + station + '.'
          : ' Baue noch die Station „' + station + '“ am Straßenrand.';
        this.announce(response + destination);
      }
    }
  }
}
