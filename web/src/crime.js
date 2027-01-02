import { distance, point, project, radius } from './map.js';
import { Burglary } from './burglar.js';
import { footways, thiefPath } from './thief-path.js';
import { spawnGetaway } from './getaway.js';

const screens = new Set(['house', 'shop', 'neighbourhood', 'bank', 'barn', 'windmill', 'depot', 'tree',
  'stall', 'ride', 'airport', 'parking', 'construction']);
const visible = actor => !actor.hidden && actor.ferry == null && actor.parking == null && actor.phase !== 'inside';

// A patrol sees ahead and out of both side windows. Nearby movement can
// also catch its attention in the mirrors. Buildings, trees and hills mask
// the view, as do tunnels and crossings on different levels.
export function canSee(town, patrol, target) {
  if (!visible(patrol) || !visible(target) || Math.abs((patrol.height ?? 0) - (target.height ?? 0)) > 0.6) return false;
  const d = distance(patrol, target);
  if (d > 7.5) return false;
  const ahead = (target.x - patrol.x) * Math.sin(patrol.yaw) + (target.z - patrol.z) * Math.cos(patrol.yaw);
  if (ahead < -2.35) return false;
  const blocked = (o, r) => distance(o, project(o, patrol, target)) < r;
  return !town.items.some(o => screens.has(o.type) && blocked(o, radius(o) * 0.79)) &&
    !town.terrain?.some(h => blocked(h, h.r));
}

class Robbery {
  constructor(town, traffic, { car, bank }, random) {
    this.car = car;
    this.time = 0;
    this.limit = 22 + random() * 12;
    this.start = 0.5;
    this.car.scale = 0;
    // At a bank, a second robber runs from the vault to the waiting driver.
    if (bank) {
      const yaw = bank.yaw ?? 0;
      const front = r => point(bank.x + r * Math.sin(yaw), bank.z + r * Math.cos(yaw));
      if (distance(front(1.6), car) < distance(bank, car) && footways(town).clear(front(0.73), car, bank)) {
        this.door = front(0.73);
        this.bank = bank;
        this.start = 0.4 + distance(this.door, car) / 2.45;
        this.thief = { ...this.door, yaw: Math.atan2(car.x - this.door.x, car.z - this.door.z),
          time: 0, distance: 0, scale: 0, full: true, phase: 'back', moving: true };
      }
    }
    traffic.hold(car.id, this.start);
  }

  valid(town) {
    if (!this.thief) return true;
    const bank = town.items.find(o => o.type === 'bank' && !distance(o, this.bank) && o.yaw === this.bank.yaw);
    return bank && footways(town).clear(this.door, this.car, bank);
  }

  step(dt) {
    this.time += dt;
    const c = this.car;
    c.scale = Math.min(1, this.time * 4);
    if (this.thief) {
      const t = Math.min(1, this.time / this.start);
      const runner = this.thief;
      runner.x = this.door.x + (c.x - this.door.x) * t;
      runner.z = this.door.z + (c.z - this.door.z) * t;
      runner.time = this.time;
      runner.distance = distance(runner, this.door);
      runner.scale = Math.min(1, 7 * t, 5 * (1 - t));
      if (t === 1) this.thief = null;
    }
    if (c.atExit || c.ferry != null || c.parking != null || this.time >= this.limit) return 'escape';
  }
}

// Scenes exist only while this town is running. One timer alternates the
// two stories, and one real police van can take a call away from dispatch.
export class Crime {
  constructor(random) {
    this.random = random;
    this.next = 'foot';
    this.delay = 20;
    this.initial = true;
    this.id = -1000000;
  }

  sync(town, traffic, enabled) {
    const scene = this.scene;
    if (scene && (!enabled || !scene.valid(town) ||
        (scene.car && (traffic !== this.traffic || !traffic?.cars.includes(scene.car))))) this.stop();
    if (this.patrol && !traffic?.cars.includes(this.patrol)) this.release();
    this.town = town;
    this.traffic = traffic;
    this.enabled = enabled;
    this.scan = 0;
  }

  release() {
    if (!this.patrol) return;
    this.traffic.target(this.patrol.id, null);
    delete this.patrol.chasing;
    this.scene.release?.();
    this.patrol = null;
  }

  stop() {
    this.release();
    if (this.scene?.car) this.traffic.remove(this.scene.car.id);
    this.scene = null;
    this.outcome = null;
    this.delay = 48 + this.random() * 34;
  }

  start() {
    for (const kind of [this.next, this.next === 'foot' ? 'car' : 'foot']) {
      if (kind === 'foot') {
        const route = thiefPath(this.town, this.random, this.inBounds);
        if (!route) continue;
        this.scene = new Burglary(this.town, route, this.random);
        this.next = 'car';
      } else {
        const spawn = spawnGetaway(this.town, this.traffic, this.id, this.random);
        if (!spawn) continue;
        this.id--;
        this.scene = new Robbery(this.town, this.traffic, spawn, this.random);
        this.next = 'foot';
      }
      this.scan = this.replan = 0;
      return;
    }
    this.delay = 8;
  }

  // Let a pursuit pre-empt a routine call. The unserved request stays in
  // the normal queue and can be picked up again or by another patrol.
  enlist(car, services) {
    this.patrol = car;
    this.traffic.target(car.id, null);
    services.returns.delete(car.id);
    for (const job of services.stops.values()) if (job.driver === car.id) job.driver = null;
    car.chasing = true;
    if (!this.scene.car) this.scene.thief.chased = true;
    this.lost = this.pursuing = this.replan = 0;
  }

  pursue(dt, services) {
    const s = this.scene, target = s.car ?? s.thief;
    if (target.scale < 0.9) return;
    const traffic = this.traffic;
    this.scan -= dt;
    this.replan -= dt;
    if (this.patrol) {
      this.pursuing += dt;
      this.lost += dt;
    }
    if (this.scan <= 0 && !s.officer) {
      this.scan = 0.15;
      let cop = this.patrol;
      if (!cop) {
        for (const car of traffic.cars) {
          if (car.variant !== 12 || !services.fleet.home(car.id) || !canSee(this.town, car, target)) continue;
          if (s.car && !Number.isFinite(traffic.travelDistance(car.id, target))) continue;
          if (!cop || distance(car, target) < distance(cop, target)) cop = car;
        }
        if (cop) this.enlist(cop, services);
      }
      if (!cop) return;
      if (canSee(this.town, cop, target)) {
        this.lost = 0;
        if (!s.car && distance(cop, target) < 5 && s.dismount(cop)) {
          traffic.target(cop.id, null);
        } else if (this.replan <= 0) {
          // Replan at junctions towards the last sighting, never towards
          // an invisible suspect on the other side of a building.
          this.replan = 0.45;
          traffic.target(cop.id, target);
        }
      } else if (this.lost > 5) this.release();
    }
    if (!this.patrol) return;
    if (s.officer) {
      traffic.hold(this.patrol.id, 0.15);
      return s.follow(dt);
    }
    if (s.car && distance(this.patrol, target) < 5.2 && canSee(this.town, this.patrol, target)) {
      const alignment = Math.cos(this.patrol.yaw - target.yaw);
      if (alignment < -0.85) traffic.turnAfter(this.patrol, target);
      // Passing on the opposite side of the road isn't a capture.
      return this.pursuing >= 4 && alignment > 0.55 && distance(this.patrol, target) < 1.65;
    }
  }

  step(dt, services) {
    if (!this.enabled || !this.traffic || !(dt > 0)) return;
    if (!this.scene) {
      if ((this.delay -= dt) > 0) return;
      if (this.initial) {
        this.initial = false;
        this.delay = 16 * this.random();
        if (this.delay > 0) return;
      }
      this.start();
      return;
    }
    const s = this.scene;
    if (this.outcome) {
      this.fade -= dt;
      if (this.fade <= 0) return this.stop();
      for (const actor of [s.thief, s.officer, s.car]) {
        if (!actor) continue;
        actor.moving = false;
        actor.scale = Math.min(1, this.fade * 3);
      }
      return;
    }
    this.outcome = s.step(dt);
    if (!this.outcome && this.pursue(dt, services)) this.outcome = 'caught';
    if (!this.outcome) return;
    const caught = this.outcome === 'caught';
    this.fade = caught ? 1.65 : 0.38;
    if (s.thief) s.thief.phase = this.outcome;
    if (s.car) this.traffic.hold(s.car.id, this.fade);
    if (this.patrol && caught) this.traffic.hold(this.patrol.id, this.fade);
  }
}
