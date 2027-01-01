import { SUMMER_TIME } from './seasons.js';
import { sizeOf } from './scale.js';
import { heightAt } from './terrain.js';
import { Neighbourhood, successDuration } from './needs.js';
import { nearest, radius, roadWidth } from './map.js';
import { accumulate, streetEvents, StreetTracks } from './street-events.js';

// Save format: stop i uses vehicle 11+i. Some vehicles share a depot.
const iceCream = ['Eiswagen', 'Eistheke', 'Eiswunsch', 'Eis verteilt!', 9];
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
  // Saved vehicle IDs 21 and 22 are now the same ice cream van.
  iceCream, iceCream, iceCream,
  ['Baufahrzeug', 'Baustelle', 'Baustoffe', 'Material geliefert!'],
];
export const buildJob = 12;
export const isBuilder = v => v >= 23 && v <= 25;
const onLane = car => !car.hidden && car.ferry == null && car.parking == null;
function serves(variant, job) {
  if (job === buildJob) return isBuilder(variant);
  if (job === 9) return variant >= 20 && variant <= 22;
  return variant === firstServiceCar + job || (variant === 2 && job === 5) || (variant === 3 && job === 1);
}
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
  const near = (car) => {
    if (!onLane(car) || Math.abs(car.height ?? 0) > 0.15) return false;
    const dx = car.x - at.x, dz = car.z - at.z;
    return Math.abs(dx * x + dz * z) < 0.85 && Math.abs(dx * z - dz * x) <= half;
  };
  near.at = at;
  return near;
}

// Requests live only in the running simulation. The only permanent change
// is a delivered floor on a construction site.
export class Services {
  constructor(announce, saveConstruction = () => {}, { roadCrew = true, spontaneous = true, random = Math.random } = {}) {
    this.roadCrew = roadCrew;
    this.spontaneous = spontaneous;
    this.random = random;
    this.saveConstruction = saveConstruction;
    this.announce = announce;
    this.setPackFilter();
    this.clear();
  }

  // Apply on the next sync, including after loading a city. Base vehicles
  // (bus, police) must not spawn requests from a disabled service pack.
  setPackFilter(enabled = () => true) {
    this.seasonsEnabled = enabled('winter');
    this.available = services.map((_, variant) => {
      if (variant === buildJob) return enabled('construction');
      if (variant >= 9) return enabled('ice-cream');
      if (variant >= 6) return enabled('road-crew');
      return enabled('city-services');
    });
  }

  // Only the calendar pauses when the pack is off. Construction, breakdowns
  // and trips to the depot still run on the full simulation clock.
  seasonTime(elapsed = this.elapsed) {
    return this.seasonsEnabled ? elapsed - this.summerSeconds : SUMMER_TIME;
  }

  clear() {
    this.cancelTrips();
    this.elapsed = this.summerSeconds = this.retry = 0;
    this.streetEvents = [];
    this.tracks = new StreetTracks();
    this.stops = new Map();
    this.depots = [];
    this.sites = new Map();
    this.buildAfter = new Map();
    this.returns = new Map();
    this.neighbourhood = new Neighbourhood(this.random);
    this.completed = 0;
  }

  cancelTrips() {
    if (!this.traffic) return;
    for (const job of this.stops.values()) {
      if (job.driver != null) this.traffic.target(job.driver, null);
      job.driver = null;
    }
    for (const id of this.returns.keys()) this.traffic.target(id, null);
    this.traffic = null;
  }

  sync(town, cars) {
    // A changed street can make a previously valid turn impossible. Match
    // requests to the new scenery, then plan again from the current poses.
    this.cancelTrips();
    this.retry = 0;
    const old = this.stops;
    this.stops = new Map();
    this.depots = [];
    this.sites = new Map();
    for (const item of town.items) {
      if (item.type !== 'depot' || !this.available[item.variant]) continue;
      const near = access(town, item);
      if (item.variant === buildJob) this.sites.set(item.id, item);
      if (near) this.depots.push({ variant: item.variant, near, at: near.at, item, y: heightAt(town, item) });
    }
    for (const id of this.buildAfter.keys()) if (!this.sites.has(id)) this.buildAfter.delete(id);
    for (const [id, trip] of this.returns) {
      const { item } = trip.depot;
      const depot = this.depots.find(d => d.variant === item.variant && d.item.x === item.x && d.item.z === item.z);
      const cancelled = !this.seasonsEnabled && (trip.variant === 6 || trip.variant === 7);
      if (cancelled || !depot || !cars.some(c => c.id === id)) this.returns.delete(id);
      else Object.assign(trip, { depot, replan: true });
    }
    this.tracks.size = sizeOf(town);
    if (!this.seasonsEnabled) this.tracks.update(SUMMER_TIME, []);
    this.streetEvents = this.roadCrew && this.available[6] ? streetEvents(town, this.seasonsEnabled) : [];
    for (const job of this.streetEvents) {
      const previous = old.get(job.id);
      job.cooldown = previous?.cooldown ?? 0;
      job.amount = previous?.amount ?? 0;
      if (previous?.next != null) job.next = previous.next;
      job.car = previous?.car ?? null;
      if (job.car != null && !cars.some(c => c.id === job.car && serves(c.variant, job.variant))) {
        job.car = null;
        job.cooldown = 5;
      }
      this.stops.set(job.id, job);
    }
    if (this.spontaneous) {
      this.neighbourhood.sync(town, this.streetEvents, this.available);
      for (const place of this.neighbourhood.places) {
        const job = old.get(place.id);
        if (job && this.available[job.variant]) this.stops.set(place.id, Object.assign(job, place));
      }
    }
    for (const depot of this.depots) {
      if (depot.variant !== buildJob) continue;
      const job = old.get('build:' + depot.item.id);
      if (job && (job.served || !(depot.item.level >= 3))) {
        Object.assign(job, { site: depot.item, near: depot.near, at: depot.at, y: depot.y + 1 + (depot.item.level ?? 0) * 0.8 });
        this.stops.set(job.id, job);
      }
    }
  }

  request(place, variant) {
    if (!this.available[variant]) return;
    const job = { ...place, variant, need: true, age: 0, lifetime: place.site ? Infinity : 34, served: false, servedFor: 0 };
    this.stops.set(job.id, job);
    this.retry = 0;
    return job;
  }

  // At most one truck per request and one request per truck. Work always
  // takes precedence over an optional trip home.
  assign(job, traffic, busy) {
    let best = Infinity, driver;
    for (const car of traffic.cars) {
      if (busy.has(car.id) || !serves(car.variant, job.variant)) continue;
      const cost = job.near(car) ? 0 : traffic.travelDistance(car.id, job.at ?? job);
      if (cost < best) {
        best = cost;
        driver = car.id;
      }
    }
    if (driver == null || (best > 0 && !traffic.target(driver, job.at ?? job))) return;
    this.returns.delete(driver);
    busy.add(driver);
    job.driver = driver;
    if (job.need && !job.site) job.lifetime = 90;
  }

  returnHome(car, variant, traffic) {
    const base = stationFor(variant);
    let best = Infinity, depot;
    for (const d of this.depots) {
      if (d.variant !== base) continue;
      const cost = traffic.travelDistance(car.id, d.at);
      if (cost < best) {
        best = cost;
        depot = d;
      }
    }
    if (!depot || !traffic.target(car.id, depot.at)) return;
    this.returns.set(car.id, { depot, variant, until: this.elapsed + 75, departed: !depot.near(car) });
  }

  stepReturns(traffic) {
    for (const [id, trip] of this.returns) {
      const car = traffic.cars.find(c => c.id === id);
      const { depot } = trip;
      const arrived = car && trip.departed && depot.near(car);
      if (car && !arrived && this.elapsed < trip.until) {
        if (!depot.near(car)) trip.departed = true;
        if (!trip.replan || !onLane(car)) continue;
        trip.replan = false;
        if (traffic.target(id, depot.at)) continue;
      }
      this.returns.delete(id);
      traffic.target(id, null);
      if (!arrived) continue;
      traffic.hold(id, 0.7);
      if (depot.variant === 6) {
        this.completed++;
        this.announce('Betriebshof erreicht!');
      }
    }
  }

  serve(job, car, traffic) {
    traffic.target(car.id, null);
    job.driver = null;
    job.served = true;
    traffic.hold(car.id, 1.25);
    this.completed++;
    if (job.site) {
      const site = job.site;
      site.level = (site.level ?? 0) + 1;
      this.buildAfter.set(site.id, this.elapsed + 6);
      this.saveConstruction();
      this.announce(['Erdgeschoss gebaut!', 'Obergeschoss gebaut!', 'Das Haus ist fertig!'][site.level - 1]);
    } else {
      this.announce(services[job.variant][3]);
      this.returnHome(car, job.variant, traffic);
    }
  }

  step(dt, traffic) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    this.traffic = traffic;
    this.elapsed += dt;
    if (!this.seasonsEnabled) this.summerSeconds += dt;
    const seasonTime = this.seasonTime();
    if (this.seasonsEnabled) this.tracks.update(seasonTime, this.roadCrew && this.available[6] ? traffic.cars : []);
    this.stepReturns(traffic);
    const next = this.neighbourhood.step(dt, this.stops, traffic.cars, serves);
    if (next) this.request(next.place, next.variant);
    for (const { variant, item, near, at, y } of this.depots) {
      if (variant !== buildJob || item.level >= 3 || this.buildAfter.get(item.id) > this.elapsed) continue;
      const id = 'build:' + item.id;
      if (!this.stops.has(id)) this.request({ ...item, id, near, at, site: item, y: y + 1 + (item.level ?? 0) * 0.8 }, buildJob);
    }

    this.retry -= dt;
    const busy = this.retry <= 0 ? new Set(this.returns.keys()) : null;
    if (busy) for (const job of this.stops.values()) if (job.driver != null) busy.add(job.driver);
    for (const job of this.stops.values()) {
      if (job.need) {
        if (job.served) {
          if ((job.servedFor += dt) >= successDuration) this.stops.delete(job.id);
          continue;
        }
        job.age += dt;
        job.remaining = job.lifetime - job.age;
        if (job.remaining <= 0) {
          if (job.driver != null) traffic.target(job.driver, null);
          this.stops.delete(job.id);
          continue;
        }
        if (job.driver == null && busy) {
          for (const [id, trip] of this.returns) if (trip.depot.variant === job.variant) busy.delete(id);
          this.assign(job, traffic, busy);
        }
        const car = job.driver == null ? null : traffic.cars.find(c => c.id === job.driver);
        if (car && job.near(car)) this.serve(job, car, traffic);
        continue;
      }

      // Street maintenance can clear several stretches in a single sweep home.
      if (job.car != null) {
        if (!this.returns.has(job.car)) {
          job.car = null;
          job.cooldown = 5;
        }
        continue;
      }
      if (job.cooldown > 0) {
        job.cooldown -= dt;
        continue;
      }
      accumulate(job, dt, job.variant === 8 ? this.elapsed : seasonTime);
      if (!job.amount) {
        if (job.driver != null) traffic.target(job.driver, null);
        job.driver = null;
        continue;
      }
      if (job.driver == null && busy) this.assign(job, traffic, busy);
      const car = traffic.cars.find(c => onLane(c) && serves(c.variant, job.variant) && job.near(c));
      if (!car) continue;
      if (job.driver != null) traffic.target(job.driver, null);
      job.driver = null;
      job.car = car.id;
      job.amount = 0;
      if (this.returns.has(car.id)) continue;
      // A closer job can lie on the planned route. Release the old
      // assignment before setting a new goal for this same vehicle.
      const other = this.streetEvents.find(j => j.driver === car.id);
      if (other) {
        other.driver = null;
        traffic.target(car.id, null);
      }
      if (job.variant === 8) traffic.hold(car.id, 1.25);
      this.announce(services[job.variant][3]);
      this.returnHome(car, job.variant, traffic);
      if (!this.returns.has(car.id)) this.completed++;
    }
    if (this.retry <= 0) this.retry = 0.75;
  }
}
