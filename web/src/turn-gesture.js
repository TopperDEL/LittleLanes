// Distances are measured in metres in the XR reference space, independently
// of the size and tilt of the model or the distance to the chosen object.
const deadZone = 0.015, reach = 0.135;
const idle = () => undefined;

function physicalPoint(frame, source, space) {
  // Lock the tracker for this entire gesture. Substituting a fingertip for
  // a temporarily hidden wrist would turn the object by almost half a turn.
  for (const name of ['wrist', 'index-finger-metacarpal', 'index-finger-tip']) {
    const joint = source.hand?.get(name);
    if (!joint) continue;
    const read = f => f.getJointPose?.(joint, space)?.transform.position;
    if (read(frame)) return read;
  }
  const grip = source.gripSpace ?? (source.targetRayMode === 'tracked-pointer' && source.targetRaySpace);
  if (!grip) return idle;
  return f => {
    const pose = f.getPose(grip, space);
    if (!pose?.emulatedPosition) return pose?.transform.position;
  };
}

// Return changed yaw offsets relative to the pose at selectstart. Ignore
// jitter, side steps and hand height. Never integrate drift between frames.
export function turnGesture(frame, source, space, forward, now) {
  const read = physicalPoint(frame, source, space);
  const start = read(frame);
  const length = Math.hypot(forward.x, forward.z);
  if (!start || length < 1e-5) return idle;
  const x = forward.x / length, z = forward.z / length;
  const origin = start.x * x + start.z * z;
  let previous = now, filtered = 0, angle = 0;
  return (frame, time, release = false) => {
    const p = read(frame);
    if (!p) return;
    const depth = p.x * x + p.z * z - origin;
    if (!Number.isFinite(depth)) return;
    const dt = Math.max(0, time - previous);
    previous = time;
    // Follow deliberate movements immediately. Smooth small position
    // changes and take the final sample even on a very short pinch.
    const weight = release || Math.abs(depth - filtered) > 0.036 ? 1 : 1 - Math.exp(-dt / 32);
    filtered += (depth - filtered) * weight;
    const amount = Math.max(0, (Math.abs(filtered) - deadZone) / (reach - deadZone));
    const next = Math.sign(filtered) * Math.min(1, amount) * Math.PI;
    if (next === angle || (!release && next && Math.abs(next - angle) < 0.018)) return;
    angle = next;
    return angle;
  };
}
