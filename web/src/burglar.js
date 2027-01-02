import { clamp, distance, point } from './map.js';
import { footways, thiefPathValid } from './thief-path.js';

function face(actor, to, dt) {
  const turn = Math.atan2(to.x - actor.x, to.z - actor.z) - actor.yaw;
  actor.yaw += clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -9 * dt, 9 * dt);
}

function run(actor, to, step) {
  const gap = distance(actor, to);
  const t = gap ? Math.min(1, step / gap) : 1;
  actor.distance += Math.min(gap, step);
  actor.x += (to.x - actor.x) * t;
  actor.z += (to.z - actor.z) * t;
  actor.moving = gap > 0;
  return t === 1;
}

export class Burglary {
  constructor(town, route, random) {
    this.route = route;
    this.random = random;
    this.clear = footways(town).clear;
    this.index = 0;
    this.wait = 0.65;
    const [start, next] = route.points;
    this.thief = {
      x: start.x, z: start.z, yaw: Math.atan2(next.x - start.x, next.z - start.z),
      time: 0, distance: 0, moving: false, scale: 0, full: false, phase: 'out',
    };
  }

  valid(town) {
    if (!thiefPathValid(town, this.route)) return false;
    this.clear = footways(town).clear;
    if (!this.officer) return true;
    const path = [this.officer, ...this.trail, this.atDoor ? this.route.points.at(-2) : this.thief];
    return path.every((p, i) => !i || this.clear(path[i - 1], p));
  }

  get atDoor() {
    return this.index >= this.route.points.length - (this.thief.full ? 1 : 2);
  }

  // The stolen goods appear only after a few seconds inside. Keep the
  // outbound path intact so the burglar can retrace every turn on the run.
  step(dt) {
    const t = this.thief, { points } = this.route;
    t.time += dt;
    t.moving = false;
    t.scale = Math.min(1, t.time * 4);
    if ((this.wait -= dt) > 0) return;
    if (t.phase === 'inside') {
      t.full = true;
      t.yaw += Math.PI;
    }
    t.phase = t.full ? 'back' : 'out';
    const index = this.index + (t.full ? -1 : 1), to = points[index];
    face(t, to, dt);
    const pace = t.chased ? 2.45 : t.full ? 1.95 : 1.57;
    const ease = Math.min(1, 0.4 - 4 * this.wait, 0.48 + 1.8 * distance(t, to));
    if (!run(t, to, pace * dt * ease)) return;
    this.index = index;
    if (index === 0) return 'escape';
    if (index === points.length - 1) {
      t.phase = 'inside';
      this.wait = 2.8 + this.random() * 1.4;
    } else {
      this.trail?.push(to);
      if (to.hide && !t.chased) {
        t.phase = 'hide';
        this.wait = (t.full ? 0.35 : 0.85) + this.random() * 0.7;
      }
    }
    t.moving = false;
  }

  dismount(car) {
    if (this.atDoor || Math.abs(car.height ?? 0) > 0.1 || !this.clear(car, this.thief)) return false;
    this.officer = { x: car.x, z: car.z, yaw: car.yaw, moving: false, scale: 0, distance: 0, time: 0 };
    this.trail = [point(this.thief.x, this.thief.z)];
    if (this.thief.phase === 'hide') this.wait = Math.min(0.25, this.wait);
    return true;
  }

  // Follow the burglar's turns rather than taking shortcuts through houses
  // and fences. Wait on the doorstep while the burglar is out of sight.
  follow(dt) {
    const cop = this.officer, t = this.thief;
    cop.time += dt;
    cop.scale = Math.min(1, cop.time * 5);
    cop.moving = false;
    const porch = this.route.points.at(-2);
    const to = this.trail[0] ?? (this.atDoor ? porch : t);
    if (distance(cop, to) > 0.01) face(cop, to, dt);
    // Stand back from the door so both figures are visible on the way out.
    if (!this.atDoor && distance(cop, t) < 0.7 && this.clear(cop, t)) return true;
    const advance = this.atDoor ? Math.min(2.98 * dt, distance(cop, porch) - 1.24) : 2.98 * dt;
    if (advance > 0 && run(cop, to, advance)) this.trail.shift();
    return false;
  }

  release() {
    this.officer = this.trail = null;
    this.thief.chased = false;
  }
}
