import { Matrix4, Quaternion, Vector3 } from 'three';

export class HandInput {
  constructor() {
    this.bound = null;
    this.source = null;
    this.direction = new Vector3();
    this.origin = new Vector3();
    this.sampleTime = -Infinity;
  }

  pick(sources, tracked, owner, palm) {
    if (!owner && palm) {
      this.bound = palm.handedness === 'left' ? 'right' : 'left';
      if (this.source?.handedness !== this.bound) this.source = null;
    }
    if (!owner && sources.length && sources.every((s) => !s.hand) && !tracked.includes(this.source))
      this.bound = null;
    const sideOf = (source) => (source.handedness === 'left' ? 'left' : 'right');
    if (!this.bound && tracked.length) {
      this.bound = tracked.some((s) => sideOf(s) === 'right') ? 'right' : sideOf(tracked[0]);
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

// The index and little finger swap sides between hands. A positive dot
// product means that the palm (rather than the knuckles) faces the viewer.
export function palmMenuPose(frame, space, source, head, holding) {
  const joint = (name) => {
    const ref = source.hand.get(name);
    return ref && frame.getJointPose(ref, space)?.transform.position;
  };
  const wrist = joint('wrist');
  const index = joint('index-finger-phalanx-proximal');
  const pinky = joint('pinky-finger-phalanx-proximal');
  if (!wrist || !index || !pinky) return;
  // Define a rigid frame from the palm. Finger flexion and head motion
  // must not rotate the menu or change its offset from the hand.
  const knuckles = new Vector3().lerpVectors(index, pinky, 0.5);
  const right = new Vector3().subVectors(knuckles, wrist).normalize();
  // With the thumb up, left fingers point right and right fingers point left.
  // Use the stable index side of the palm rather than the movable thumb tip.
  if (source.handedness === 'right') right.negate();
  const up = new Vector3().subVectors(index, pinky);
  const normal = new Vector3().crossVectors(right, up);
  if (normal.lengthSq() < 0.0001) return;
  normal.normalize();
  up.crossVectors(normal, right);
  const centre = knuckles.lerp(wrist, 0.25);

  // The head only gates opening and closing. Keep a side view open
  // until the palm turns away, then require a deliberate turn to reopen.
  const view = new Vector3().subVectors(head, centre);
  if (view.length() < 0.18 || view.length() > 0.95) return;
  if (normal.dot(view.normalize()) < (holding ? -0.15 : 0.75)) return;

  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right, up, normal));
  return { centre, rotation };
}

// Filter the centre and rotation before applying the long offset. Otherwise
// even small orientation noise sweeps the buttons across a stationary ray.
export class PalmMenuTracker {
  centre = new Vector3();
  position = new Vector3();
  rotation = new Quaternion();
  holder = null;

  reset() {
    this.holder = null;
    this.jump = null;
  }

  update(frame, space, sources, head, now) {
    let source, pose;
    if (this.holder) {
      source = sources.find((s) => s.hand && s.handedness === this.holder.handedness);
      if (source) pose = palmMenuPose(frame, space, source, head, true);
      // The pointing hand often crosses the palm during a pinch. Keep the
      // last good transform through short gaps, even if the ray changes.
      if (!pose && now - this.seen < 200) return this.holder;
      if (!pose) this.reset();
    }
    if (!this.holder) {
      for (source of sources) {
        if (!source.hand) continue;
        pose = palmMenuPose(frame, space, source, head, false);
        if (pose) break;
      }
      if (!pose) return null;
      this.centre.copy(pose.centre);
      this.rotation.copy(pose.rotation);
    } else {
      const distance = this.centre.distanceTo(pose.centre);
      const angle = this.rotation.angleTo(pose.rotation);
      // Require a second consistent sample after an implausible jump.
      if (distance > 0.08 || angle > 0.5) {
        if (
          !this.jump ||
          this.jump.centre.distanceTo(pose.centre) > 0.04 ||
          this.jump.rotation.angleTo(pose.rotation) > 0.25
        ) {
          this.jump = pose;
          return this.holder;
        }
      }
      this.jump = null;
      const dt = Math.min(50, now - this.seen);
      if (distance > 0.005) this.centre.lerp(pose.centre, 1 - Math.exp(-dt / (distance > 0.025 ? 18 : 48)));
      if (angle > 0.052) this.rotation.slerp(pose.rotation, 1 - Math.exp(-dt / (angle > 0.18 ? 20 : 60)));
    }
    this.seen = now;
    this.holder = source;
    const sign = source.handedness === 'left' ? 1 : -1;
    this.position
      .set(sign * 0.05, 0.22, -0.16)
      .applyQuaternion(this.rotation)
      .add(this.centre);
    return source;
  }
}
