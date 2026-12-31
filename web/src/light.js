import { Quaternion, Vector3 } from 'three';

// Feed the existing shadow-casting light. A second directional light would
// brighten the toys without moving their existing shadows.
export function roomLight(session, space, content, setDirection) {
  let probe,
    ended = false,
    status = 'Standard';
  const desired = new Vector3();
  const inverse = new Quaternion();
  let lastSample = -Infinity,
    lastUpdate = -Infinity;

  async function start() {
    if (
      !session.requestLightProbe ||
      (session.enabledFeatures && !session.enabledFeatures.includes('light-estimation'))
    )
      return;
    try {
      const result = await session.requestLightProbe();
      if (!ended) probe = result;
    } catch {
      // Optional. A denied or unsupported probe must never prevent play.
    }
  }
  session.addEventListener(
    'end',
    () => {
      ended = true;
      probe = null;
      setDirection(null, 1);
    },
    { once: true },
  );
  start();

  function sample(frame) {
    const estimate = frame.getLightEstimate(probe);
    const intensity = estimate?.primaryLightIntensity;
    const direction = estimate?.primaryLightDirection;
    if (!direction || !intensity || !(Math.max(intensity.x, intensity.y, intensity.z) > 0)) return false;
    const pose = frame.getPose(probe.probeSpace, space);
    if (!pose) return false;
    desired.copy(direction).applyQuaternion(pose.transform.orientation).normalize();
    if (!Number.isFinite(desired.lengthSq()) || !(desired.y > 0)) return false;
    // Keep grazing light inside the shadow receiver's margin.
    desired.y = Math.max(desired.y, 0.6);
    content.getWorldQuaternion(inverse).invert();
    desired.normalize().applyQuaternion(inverse);
    return true;
  }

  return function update(frame, now) {
    if (!probe || ended) return 'Standard';
    const dt = Math.min(100, now - lastUpdate);
    lastUpdate = now;
    let valid = false;
    try {
      valid = sample(frame);
    } catch {
      // A frame can lack a tracked probe pose.
    }
    const weight = 1 - Math.exp(-dt / 350);
    if (valid) {
      lastSample = now;
      status = 'Raumlicht';
      setDirection(desired, weight);
    } else if (now - lastSample > 1500) {
      status = 'Standard';
      setDirection(null, weight);
    }
    return status;
  };
}
