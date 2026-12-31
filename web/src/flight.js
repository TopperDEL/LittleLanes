// Airfield-local model units. Mirror the outbound route in Z and time to
// approach from behind the strip, rolling to a stop where the next lap starts.
const surface = 0.06;
const groundRoll = 2;
const straight = 9;
const radius = 3.2;
const wait = 1.5;
const ease = (t) => t ** 3 * (10 + t * (-15 + 6 * t));
const slope = (t) => 30 * t ** 2 * (1 - t) ** 2;
// Match the speed at the apex of a turn to that of the straight sections.
const turn = 2 * radius * slope(0.5);

// Nose is +Z. Apply the angles in YXZ order, keeping yaw continuous across laps.
export function flightPose(seconds, variant) {
  const period = variant === 1 ? 18 : 24;
  const lap = Math.floor(seconds / period);
  const elapsed = Math.max(0, seconds - lap * period - wait);
  const duration = period - wait;
  const returning = elapsed > duration / 2;
  const time = Math.min(elapsed, duration - elapsed);

  // Integrate a half-cosine speed ramp. Average speed during the roll is
  // half cruise speed, so allow one extra roll length per half of a lap.
  const speed = (2 * (2 * straight + turn + groundRoll)) / duration;
  const u = (time * speed) / (2 * groundRoll);
  const distance =
    u < 1 ? groundRoll * (u - Math.sin(Math.PI * u) / Math.PI) : time * speed - groundRoll;
  let x = 0, z = distance, y = surface;
  let yaw = 0, pitch = 0, roll = 0;

  if (distance > groundRoll) {
    const climb = Math.min(1, (distance - groundRoll) / (straight - groundRoll));
    const height = variant === 1 ? 4.1 : 3.55;
    pitch = -Math.atan((height * slope(climb)) / (straight - groundRoll));
    // Pivot clear of the wheels while the aircraft pitches up or down.
    y += height * ease(climb) + 0.5 * Math.sin(-pitch);
  }
  if (distance > straight && distance < straight + turn) {
    const t = (distance - straight) / turn;
    x = 2 * radius * ease(t);
    z = straight + (turn / Math.PI) * Math.sin(Math.PI * t);
    // Heading follows the tangent. The wings bank into the bend, then level out.
    yaw = Math.atan2(2 * radius * slope(t), turn * Math.cos(Math.PI * t));
    roll = -(variant === 1 ? 0.58 : 0.39) * Math.sin(Math.PI * t) ** 2;
  } else if (distance >= straight + turn) {
    x = 2 * radius;
    z = 2 * straight + turn - distance;
    yaw = Math.PI;
  }
  return {
    x,
    y,
    z: returning ? -z : z,
    yaw: lap * 2 * Math.PI + (returning ? 2 * Math.PI - yaw : yaw),
    pitch: returning ? -pitch : pitch,
    roll,
  };
}
