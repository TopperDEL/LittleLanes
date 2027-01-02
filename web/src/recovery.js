import { clamp, distance, project, roadWidth } from './map.js';

const ease = t => (t = clamp(t, 0, 1)) * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const turn = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export function assist(traffic, tow, vehicle, duration) {
  const { x, z, yaw } = vehicle;
  tow.assistance = { age: 0, duration, x, z, yaw };
  traffic.hold(tow.id, duration);
}

export function dispatchTow(traffic, routes, at) {
  // A parked truck is not on its old lane. Try the nearest available
  // workshop first, checking reachability from the actual driveway.
  const trucks = traffic.cars.filter(c => c.variant === 19 && routes.workshops.available(c));
  trucks.sort((a, b) => distance(a, at) - distance(b, at));
  for (const tow of trucks) {
    if (!routes.workshops.launch(tow, at, traffic)) continue;
    tow.onDuty = true;
    return tow;
  }
}

function casualty(driver) {
  const { road } = driver.occupied[1], { x, z, yaw } = driver.pose;
  const at = project(driver.pose, road.from, road.to);
  const offset = roadWidth(road.edge) / 2 + 0.39;
  const shoulder = { x: at.x - road.dz * offset, z: at.z + road.dx * offset };
  return { driver, at, x, z, yaw, shoulder };
}

// Pull to the shoulder so that the truck can actually get through the
// queue. Each car stays visible and keeps its identity until repaired.
function makeRoom(target, age) {
  const car = target.driver.pose;
  if (age <= 6 || (car.parking != null && !car.roadside)) return;
  const t = ease((age - 6) / 1.65);
  target.shifted = target.driver.path;
  car.x = lerp(target.x, target.shoulder.x, t);
  car.z = lerp(target.z, target.shoulder.z, t);
  car.yaw = target.yaw;
  if (t === 1) {
    car.parking = 'roadside';
    car.roadside = true;
  }
}

// The winch draws one actual car onto the extended bed. The bed follows
// the chassis on hills and ferry crossings, never leaving a duplicate.
function carry(tow, car, from, t) {
  const pitch = tow.pitch ?? 0, yaw = tow.yaw;
  const along = -0.37 * Math.cos(pitch) + 0.39 * Math.sin(pitch);
  const rise = 0.39 * Math.cos(pitch) + 0.37 * Math.sin(pitch);
  car.x = lerp(from.x, tow.x + Math.sin(yaw) * along, t);
  car.z = lerp(from.z, tow.z + Math.cos(yaw) * along, t);
  car.height = t * (rise + (tow.height ?? 0)) + 0.45 * Math.sin(t * Math.PI);
  car.pitch = pitch * t - 0.23 * Math.sin(t * Math.PI);
  car.yaw = turn(from.yaw, yaw, t);
  car.scale = lerp(1, 0.8, t) * (tow.scale ?? 1);
  car.hidden = !!tow.hidden;
}

// Hold a scene only when a workshop can actually recover the cars. A
// missing route, deleted workshop or cancelled incident must free the lane.
export class Recovery {
  start(scene, traffic) {
    this.scene = scene;
    this.queue = [casualty(scene.second), casualty(scene.first)];
    this.wait = this.retry = 0;
    this.traffic = traffic;
    scene.recovering = true;
  }

  clear(routes) {
    if (!this.scene) return;
    const { traffic, scene, tow } = this;
    this.scene = null;
    if (tow) {
      delete tow.loaded;
      delete tow.assistance;
      if (traffic.cars.includes(tow)) {
        traffic.target(tow.id, null);
        routes.workshops.park(tow, traffic);
      }
    }
    if (traffic.accident === scene) scene.cancel();
    for (const { driver, x, z, yaw, shifted } of this.queue) {
      const car = driver.pose;
      if (!traffic.cars.includes(car) || (car.parking == null && driver.path !== shifted)) continue;
      delete car.parking;
      delete car.roadside;
      delete car.scale;
      Object.assign(car, { x, z, yaw, height: 0, pitch: 0, hidden: false });
      if (!traffic.resume(driver)) traffic.place(driver);
      driver.speed = 0;
    }
    this.tow = this.loading = null;
  }

  step(dt, routes, traffic) {
    const scene = traffic.accident;
    if (this.scene && (scene !== this.scene || (this.tow && !traffic.cars.includes(this.tow)))) {
      this.clear(routes);
      return;
    }
    if (!scene?.stopped) return;
    if (!this.scene) {
      const at = casualty(scene.second).at;
      if (!traffic.cars.some(c => c.variant === 19 && routes.fleet.home(c.id) &&
          traffic.connects(routes.fleet.home(c.id).near, at))) return;
      this.start(scene, traffic);
    }
    this.wait += dt;
    if (this.wait > (this.loading ? 100 : this.tow ? 80 : 15)) return this.clear(routes);
    for (const target of this.queue) makeRoom(target, scene.age);

    const target = this.queue[0], car = target.driver.pose;
    if (!this.tow) {
      if ((this.retry -= dt) > 0) return;
      this.retry = 0.5;
      this.tow = dispatchTow(traffic, routes, target.at);
      if (!this.tow) return;
      this.wait = 0;
    }
    const tow = this.tow, depot = routes.fleet.home(tow.id);
    if (!depot) return this.clear(routes);
    if (!this.loading) {
      if (tow.parking != null || tow.ferry != null || tow.hidden || (tow.height ?? 0) > 0.2) return;
      const driver = traffic.drivers.find(d => d.pose === tow);
      const reach = Math.hypot(driver.occupied[1].road.side, 0.94);
      if (driver.pass || distance(tow, target.at) > reach) return;
      traffic.target(tow.id, null);
      if (!car.roadside) {
        traffic.hold(tow.id, 0.08);
        return;
      }
      const duration = 5.5;
      assist(traffic, tow, car, duration);
      this.loading = { age: 0, duration };
      return;
    }
    const load = this.loading;
    load.age += dt;
    if (load.age < load.duration - 1.5) return;
    if (!load.from) {
      load.from = { x: car.x, z: car.z, yaw: car.yaw };
      delete car.roadside;
      car.parking = 'tow:' + tow.id;
      tow.loaded = true;
    }
    carry(tow, car, load.from, ease(1 + (load.age - load.duration) / 1.5));
    if (load.age < load.duration) return;
    if (!load.returning) {
      delete tow.assistance;
      load.returning = true;
      this.wait = 0;
      if (!depot.near(tow) && !traffic.target(tow.id, depot.at, 0.85)) return this.clear(routes);
    }
    if (!depot.near(tow)) return;
    traffic.hold(tow.id, 0.1);
    if (!routes.workshops.deliver(tow, car, traffic)) return;
    scene.repaired ??= new Set();
    scene.repaired.add(car);
    target.driver.accident = target.driver.brakingLimit = null;
    delete tow.loaded;
    traffic.target(tow.id, null);
    routes.workshops.park(tow, traffic);
    this.tow = this.loading = null;
    this.wait = 0;
    this.queue.shift();
    routes.completed++;
    if (!this.queue.length) this.clear(routes);
  }
}
