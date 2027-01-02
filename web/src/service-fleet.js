// Request i uses vehicle 11+i. Some vehicles share a depot.
const iceCream = ['Eiswagen', 'Eistheke', 'Eiswunsch', 9];
export const services = [
  ['Feuerwehr', 'Feuerwache', 'Lagerfeuer'],
  ['Polizeibus', 'Polizeiwache', 'Absperrung'],
  ['Rettung', 'Klinik', 'Erste Hilfe'],
  ['Müllauto', 'Recyclinghof', 'Tonnen'],
  ['Postauto', 'Postamt', 'Briefkasten'],
  ['Linienbus', 'Busbahnhof', 'Haltestelle'],
  ['Kehrmaschine', 'Betriebshof', 'Herbstlaub', 6],
  ['Räumwagen', 'Betriebshof', 'Schnee', 6],
  ['Abschlepper', 'Betriebshof', 'Pannenauto', 6],
  // The ice cream vehicle models occupy slots 20 to 22.
  iceCream, iceCream, iceCream,
  ['Baufahrzeug', 'Baustelle', 'Baustoffe'],
];
export const buildJob = 12;
export const isBuilder = v => v >= 23 && v <= 25;
export const stationFor = i => services[i][3] ?? i;
export const firstServiceCar = 11;

export function depotForCar(variant) {
  if (variant === 2) return 5;
  if (variant === 3) return 1;
  if (!Number.isInteger(variant) || variant < firstServiceCar || variant > 25) return undefined;
  return isBuilder(variant) ? buildJob : stationFor(variant - firstServiceCar);
}
export const isServiceCar = variant => depotForCar(variant) !== undefined;

function vehicles(item, season) {
  if (item.variant === 6) {
    if (season === 'autumn') return [17, 19];
    if (season === 'winter') return [18, 19];
    return [19];
  }
  if (item.variant === buildJob) return item.level >= 3 ? [] : [23];
  return [firstServiceCar + item.variant];
}

// A vehicle belongs to a particular building, never to the saved car
// list. Negative IDs cannot collide with the editor's positive serials.
export class ServiceFleet {
  nextId = -1;
  slots = new Map();
  homes = new Map();
  next = Infinity;

  home(id) { return this.homes.get(id); }
  wakeAt(time) { this.next = Math.min(this.next, time); }
  due(traffic, season, time) {
    return this.traffic !== traffic || this.season !== season || time >= this.next ||
      (this.retiring != null && !this.retiring.breakdown);
  }

  sync(depots, season, traffic, time, buildAfter) {
    this.traffic = traffic;
    this.season = season;
    this.next = Infinity;
    this.retiring = null;
    const previous = this.slots;
    this.slots = new Map();
    this.homes.clear();
    if (!traffic?.add) return;
    const stopped = season && traffic.cars.find(c => c.breakdown);
    for (const depot of depots) {
      const { item } = depot;
      if (item.variant === buildJob && !depot.pickup) continue;
      if (item.variant === buildJob && buildAfter.get(item.id) > time) {
        this.wakeAt(buildAfter.get(item.id));
        continue;
      }
      // Keep the driver and its route on unrelated edits. Relocating
      // the station restarts it at the new entrance, even on an island.
      const slot = v => [item.id, item.x, item.z, v, depot.pickup?.item.x, depot.pickup?.item.z, item.level].join(':');
      const wanted = vehicles(item, season);
      // A seasonal crew finishes its breakdown before retiring. The
      // station must still exist at the same spot and the pack be active.
      if (item.variant === 6 && (stopped?.variant === 17 || stopped?.variant === 18) &&
          !wanted.includes(stopped.variant) && previous.get(slot(stopped.variant))?.id === stopped.id) {
        this.retiring = stopped;
        wanted.push(stopped.variant);
      }
      for (const variant of wanted) {
        const key = slot(variant);
        const id = previous.get(key)?.id ?? this.nextId--;
        this.slots.set(key, { id, variant });
        this.homes.set(id, depot);
      }
    }
    const running = new Map();
    for (const car of [...traffic.cars]) {
      if (!isServiceCar(car.variant)) continue;
      if (!this.homes.has(car.id)) traffic.remove(car.id);
      else running.set(car.id, car.variant);
    }
    for (const { id, variant } of this.slots.values()) {
      if (running.get(id) === variant) continue;
      if (running.has(id)) traffic.remove(id);
      const depot = this.homes.get(id);
      const origin = depot.pickup ?? depot;
      // A busy exit waits for a gap instead of moving a car to a
      // neighbouring road, which might be on a different network.
      if (traffic.cars.length >= 32 || !traffic.add({ id, variant, ...origin.at }, origin)) {
        this.wakeAt(time + 1);
      }
    }
  }
}
