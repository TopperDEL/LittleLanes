import { Vector3 } from 'three';

const preferenceKey = 'littlelanes-preferred-hand';

export class HandInput {
  constructor(storage) {
    this.preferred = 'right';
    try {
      this.storage = storage ?? globalThis.localStorage;
      if (this.storage?.getItem(preferenceKey) === 'left') this.preferred = 'left';
    } catch { /* Storage may be disabled in an XR browser. */ }
    this.source = null;
    this.direction = new Vector3();
    this.origin = new Vector3();
    this.sampleTime = -Infinity;
  }

  prefer(side) {
    if (side !== 'left' && side !== 'right') return;
    this.preferred = side;
    try {
      this.storage?.setItem(preferenceKey, side);
    } catch { /* Keep the preference for this session. */ }
  }

  select(source) {
    if (source !== this.source) this.sampleTime = -Infinity;
    this.source = source;
    return source;
  }

  pick(tracked, owner) {
    if (owner) return this.select(tracked.includes(owner) ? owner : null);
    // A sole hand or controller can always play. Restore the preferred
    // pointer when it returns, without stealing an ongoing pinch.
    const active = tracked.includes(this.source) ? this.source : null;
    if (active?.handedness === this.preferred) return active;
    return this.select(tracked.find(s => s.handedness === this.preferred) ?? active ?? tracked[0] ?? null);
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
