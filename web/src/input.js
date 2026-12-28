import { Vector3 } from 'three';

const KEY = 'littlelanes-hand';
const DEFAULT_HAND = 'right';

// The preference belongs to the player, independently of any saved city.
// Temporarily losing a controller should never overwrite this choice.
export class HandInput {
  constructor() {
    this.preferred = DEFAULT_HAND;
    try {
      if (JSON.parse(localStorage.getItem(KEY)) === 'left') this.preferred = 'left';
    } catch {
      /* Storage is optional in private browsing. */
    }
    this.bound = null;
    this.source = null;
    this.lastSwap = -Infinity;
    this.direction = new Vector3();
    this.origin = new Vector3();
    this.sampleTime = -Infinity;
  }

  get side() {
    return this.bound ?? this.preferred;
  }

  swap(now) {
    // Two simultaneous pinches must not switch twice.
    if (now - this.lastSwap < 350) return;
    this.lastSwap = now;
    this.bound = this.preferred = this.side === 'right' ? 'left' : 'right';
    this.source = null;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.preferred));
    } catch {
      /* The preference still applies for this session. */
    }
    return this.preferred;
  }

  // Bind once per session, including when a hand disappears entirely from
  // inputSources. Only an explicit switch can change sides. During a stroke,
  // even a new source for the same hand must not take over.
  pick(sources, tracked, owner) {
    const sideOf = (source) => (source.handedness === 'left' ? 'left' : 'right');
    if (!this.bound && tracked.length) {
      this.bound = sources.some((s) => sideOf(s) === this.preferred) ? this.preferred : sideOf(tracked[0]);
    }
    let source = owner || this.source;
    if (!tracked.includes(source))
      source = owner ? null : (tracked.find((s) => sideOf(s) === this.bound) ?? null);
    if (source !== this.source) this.sampleTime = -Infinity;
    this.source = source;
    return source;
  }

  // Filter slight hand tremor but snap on quick retargeting. The event frame
  // uses the same filter as the cursor, so a pinch hits the displayed point.
  aim(ray, source, pose, now) {
    ray.origin.copy(pose.transform.position);
    ray.direction.set(0, 0, -1).applyQuaternion(pose.transform.orientation);
    if (!source.hand || source !== this.source) return;
    const dt = now - this.sampleTime;
    this.sampleTime = now;
    if (
      dt < 100 &&
      this.origin.distanceToSquared(ray.origin) < 0.01 &&
      this.direction.dot(ray.direction) > 0.99
    ) {
      const weight = 1 - Math.exp(-dt / 27);
      this.origin.lerp(ray.origin, weight);
      this.direction.lerp(ray.direction, weight).normalize();
      ray.origin.copy(this.origin);
      ray.direction.copy(this.direction);
    } else {
      this.origin.copy(ray.origin);
      this.direction.copy(ray.direction);
    }
  }
}
