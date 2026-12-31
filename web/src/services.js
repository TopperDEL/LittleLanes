import { nearest, radius, roadWidth } from './map.js';
import { accumulate, streetEvents } from './street-events.js';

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
  ['Baufahrzeug', 'Baustelle', 'Baustoffe', 'Material aufgeladen!'],
];
export const buildJob = 12;
export const isBuilder = v => v >= 23 && v <= 25;
const onLane = car => car.ferry == null && car.parking == null;
const serves = (variant, job) => job === buildJob ? isBuilder(variant) : variant === firstServiceCar + job;
export const stationFor = i => services[i][4] ?? i;
export const firstServiceCar = 11;

// A stop works in either direction. On a multi-lane road watch a narrow
// cross-section at the closest point, not the entire area around the toy.
export function access(town, item) {
  const { at, d, edge, a, b } = nearest(town, item, true);
  if (!edge) return null;
  const half = roadWidth(edge) / 2;
  if (d > half + radius(item.type) + 1.8) return null;
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const x = (b.x - a.x) / length, z = (b.z - a.z) / length;
  return (car) => {
    if (!onLane(car) || Math.abs(car.height ?? 0) > 0.15) return false;
    const dx = car.x - at.x, dz = car.z - at.z;
    return Math.abs(dx * x + dz * z) < 0.85 && Math.abs(dx * z - dz * x) <= half;
  };
}

// A job belongs to one vehicle until it reaches its own base. Editing
// scenery keeps trips in progress. No transient state is written to a save.
export class Services {
  constructor(announce, saveConstruction = () => {}, { roadCrew = true } = {}) {
    this.roadCrew = roadCrew;
    this.saveConstruction = saveConstruction;
    this.announce = announce;
    this.clear();
  }

  clear() {
    this.elapsed = 0;
    this.streetEvents = [];
    this.stops = new Map();
    this.depots = [];
    this.sites = new Map();
    this.completed = 0;
  }

  sync(town, cars) {
    const old = this.stops;
    this.stops = new Map();
    this.depots = [];
    this.sites = new Map();
    for (const item of town.items) {
      if (item.type === 'depot') {
        const near = access(town, item);
        if (item.variant === buildJob) this.sites.set(item.id, item);
        if (near) this.depots.push({ variant: item.variant, near, item });
      }
      if (item.type !== 'stop' || (item.variant >= 6 && item.variant <= 8)) continue;
      const previous = old.get(item.id);
      const job = previous?.variant === item.variant ? previous : { variant: item.variant, cooldown: 0 };
      job.near = access(town, item);
      if (!cars.some(c => c.id === job.car && serves(c.variant, item.variant))) job.car = null;
      this.stops.set(item.id, job);
    }
    this.streetEvents = this.roadCrew ? streetEvents(town) : [];
    for (const job of this.streetEvents) {
      const previous = old.get(job.id);
      job.cooldown = previous?.cooldown ?? 0;
      job.amount = previous?.amount ?? 0;
      if (previous?.next != null) job.next = previous.next;
      job.car = previous?.car ?? null;
      job.departed = previous?.departed;
      if (job.car != null && !cars.some(c => c.id === job.car && serves(c.variant, job.variant))) {
        job.car = null;
        job.cooldown = 5;
      }
      this.stops.set(job.id, job);
    }
  }

  step(dt, traffic) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    this.elapsed += dt;
    for (const job of this.stops.values()) {
      if (job.cooldown > 0) {
        job.cooldown -= dt;
        continue;
      }
      if (job.amount != null && job.car == null) {
        accumulate(job, dt, this.elapsed);
        if (!job.amount) continue;
      }
      const [, station, , response] = services[job.variant];
      const depot = stationFor(job.variant);
      const available = d => d.variant === depot && (depot !== buildJob || !(d.item.level >= 3));
      if (job.car != null) {
        const car = traffic.cars.find(c => c.id === job.car);
        if (!car || !this.depots.some(available)) {
          // A removed depot must not strand the load indefinitely.
          job.car = null;
          job.cooldown = 5;
          continue;
        }
        // Opposite sides of one road can share the same access point.
        if (!onLane(car) || (!job.departed && job.near?.(car))) continue;
        job.departed = true;
        const arrival = this.depots.find(d => available(d) && d.near(car));
        if (!arrival) continue;
        this.completed++;
        traffic.hold(job.car, 0.7);
        // Several stops on one trip count as one return to the depot.
        for (const load of this.stops.values()) {
          if (load.car === car.id && (load.departed || load.amount != null)) {
            load.car = null;
            load.cooldown = 5;
          }
        }
        if (depot === buildJob) {
          const site = arrival.item;
          site.level = (site.level ?? 0) + 1;
          this.saveConstruction();
          this.announce(['Erdgeschoss gebaut!', 'Obergeschoss gebaut!', 'Das Haus ist fertig!'][site.level - 1]);
        } else this.announce(station + ' erreicht! Touren: ' + this.completed);
      } else if (job.near) {
        if (depot === buildJob && !this.depots.some(available)) continue;
        const car = traffic.cars.find(c => onLane(c) && serves(c.variant, job.variant) && job.near(c));
        if (!car) continue;
        const cleaning = job.amount != null && job.variant !== 8;
        const alreadyLoaded = cleaning && this.streetEvents.some(other => other.car === car.id);
        if (job.amount != null) job.amount = 0;
        job.car = car.id;
        job.departed = false;
        if (!cleaning) traffic.hold(car.id, 1.25);
        if (alreadyLoaded) continue;
        const destination = this.depots.some(available)
          ? ' Nächstes Ziel: ' + station + '.'
          : ' Baue noch die Station „' + station + '“ am Straßenrand.';
        this.announce(response + destination);
      }
    }
  }
}
