import { fleet } from './freight.js';
import { point } from './map.js';

// Watch the same loading states as the platform and harbour animations.
// The first observation after an edit establishes the baseline. Nothing
// in this observer is part of a save or of a vehicle's route.
export class CargoDeliveries {
  trains = new WeakMap();
  laden = new Set();

  constructor(town) {
    if (town.freighters?.length) this.ships = fleet(town);
  }

  step(traffic) {
    const deliveries = [];
    for (const train of traffic.rail?.trains ?? []) {
      if (train.variant !== 1) continue;
      const previous = this.trains.get(train);
      if (previous !== undefined && train.deliveries > previous)
        deliveries.push({ ...train.lastDelivery, mode: 'rail' });
      this.trains.set(train, train.deliveries);
    }

    if (!this.ships || !Number.isFinite(traffic.time)) return deliveries;
    if (this.traffic !== traffic || traffic.time < this.time) this.laden.clear();
    this.traffic = traffic;
    this.time = traffic.time;
    for (const ship of this.ships(traffic.time)) {
      if (ship.loaded) this.laden.add(ship);
      else if (this.laden.delete(ship)) {
        // The first crane dispatches cargo. A lone crane at the other
        // end loads the return leg. A destination needs no crane.
        const [start, end] = ship.docks;
        const from = start ?? end;
        const to = start ? end ?? ship.edges.at(-1).b : ship.edges[0].a;
        deliveries.push({ from: point(from.x, from.z), to: point(to.x, to.z), mode: 'ship' });
      }
    }
    return deliveries;
  }
}
