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

  // Keep the lower edge 15.5 cm from the palm centre on the thumb side.
  const position = centre.addScaledVector(up, 0.22).addScaledVector(normal, -0.16);
  const rotation = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(right, up, normal));
  return { position, rotation };
}
