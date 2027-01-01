const tau = 2 * Math.PI;
const { sin, cos, abs, max, min } = Math;

function step(leg, phase, p, swing, rise) {
  // The foot sweeps backwards in contact with the ground, then lifts for
  // the return stroke. Compensate for the shorter reach of an angled leg.
  const angle = swing * p.weight * sin(phase);
  leg.rotation.x = angle;
  const sole = angle > 0 ? leg.toe : leg.heel;
  leg.lift = p.weight * 0.105 * max(0, -cos(phase)) ** 2 + sole * abs(sin(angle))
    - (1 - cos(angle)) * leg.pivot.y - rise - p.roll * leg.pivot.x;
}

function walk(actor, joints, beat) {
  const { home: { type, variant }, pose: p } = actor;
  const dinosaur = type === 'dig', rex = dinosaur && variant === 5;
  const { trot, size } = actor.traits;
  const rise = p.y / size;
  const swing = trot ? 0.51 : dinosaur ? 0.36 : 0.41;
  step(joints.hindL, beat, p, swing, rise);
  step(joints.hindR, beat + Math.PI, p, swing, rise);
  if (rex) {
    joints.armL.rotation.x = -0.22 * p.weight * sin(beat);
    joints.armR.rotation.x = -joints.armL.rotation.x;
  } else {
    // At a walk the front leg follows its hind leg a quarter cycle later.
    // Trotting foxes and dogs move their diagonal pairs together.
    const front = beat - (trot ? Math.PI : Math.PI / 2);
    step(joints.foreL, front, p, swing, rise);
    step(joints.foreR, front + Math.PI, p, swing, rise);
  }
}

function bound(actor, joints) {
  const { cycle, weight, pitch } = actor.pose;
  const squirrel = actor.home.type === 'woodland';
  const tuck = weight * (0.46 - 0.98 * cycle);
  joints.hindL.rotation.x = joints.hindR.rotation.x = tuck;
  // The squirrel clasps an acorn between its paws throughout the leap.
  joints.foreL.rotation.x = joints.foreR.rotation.x = squirrel ? -pitch : -0.42 * weight + tuck;
}

// A rig is reused per species. Set every animated channel on each visit,
// including at rest, so one animal's gait cannot bleed into the next.
export function animateAnimal(actor, joints) {
  const { phase: t, pose: p, home: { type, variant } } = actor;
  if (actor.traits.perched) {
    if (joints.peck) {
      // Short bursts followed by a pause, with the feet and trunk fixed.
      const burst = max(0, sin(t * 1.86)) ** 0.5;
      joints.peck.rotation.x = burst * (0.23 * cos(t * 26) - 0.12);
    } else {
      const glance = Math.tanh(2.6 * sin(t * 1.23));
      joints.head.rotation.set(0.06 * sin(t * 2.4), 0.85 * glance, 0.11 * sin(t * 1.7));
    }
    return;
  }
  const beat = tau * p.cycle;
  const dog = type === 'animal' && variant === 4;
  if (actor.traits.hop) bound(actor, joints);
  else walk(actor, joints, beat);

  const still = 1 - p.weight;
  const chew = actor.heart ? min(1, actor.heart * 5, (1 - actor.heart) * 5) : 0;
  const sniff = still * max(0, sin(t * 1.74)) ** 4;
  const nod = actor.traits.hop ? -p.pitch * 0.65 : 0.055 * p.weight * sin(2 * beat - 0.7);
  const lean = chew ? chew * (actor.traits.dip + 0.07 * sin(t * 14)) : 0;
  joints.head.rotation.set(
    lean + nod + (1 - chew) * (0.025 * sin(t * 3.2) + 0.15 * sniff),
    0.38 * p.turn + still * (1 - chew) * 0.26 * sin(t * 1.45) * cos(t * 0.65),
    0.06 * still * sin(t * 1.9) - 0.5 * p.roll,
  );
  if (joints.earL) {
    const flick = 0.26 * max(0, sin(t * 2.3)) ** 16;
    const flap = actor.traits.hop ? -0.46 * p.weight : (dog ? 0.27 : 0.07) * p.weight * sin(2 * beat);
    joints.earL.rotation.set(flap, 0, flick + 0.04 * sin(t * 3));
    joints.earR.rotation.set(flap, 0, -0.21 * max(0, cos(t * 2.3)) ** 14);
  }
  if (joints.tail) {
    const wave = dog ? 0.65 * sin(12 * t) : 0.22 * sin(3.1 * t) + 0.12 * p.weight * sin(beat);
    if (type === 'animal' && (variant < 2 || dog)) joints.tail.rotation.z = wave;
    else if (actor.traits.hop) joints.tail.rotation.set(0.09 * sin(4 * t) - p.pitch, 0, 0.5 * wave);
    else joints.tail.rotation.y = wave - 0.23 * p.turn;
  }
}
