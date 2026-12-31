import { Vector3 } from 'three';

export class HandInput {
  constructor() {
    this.bound = null;
    this.source = null;
    this.direction = new Vector3();
    this.origin = new Vector3();
    this.sampleTime = -Infinity;
  }

  select(source) {
    if (source !== this.source) this.sampleTime = -Infinity;
    this.source = source;
    if (source) this.bound = source.handedness;
    return source;
  }

  pick(tracked, owner) {
    if (owner) return this.select(tracked.includes(owner) ? owner : null);
    if (tracked.includes(this.source)) return this.source;
    return this.select(tracked.find(s => s.handedness === (this.bound || 'right')) ?? tracked[0] ?? null);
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
