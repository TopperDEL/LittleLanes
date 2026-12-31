const gold = 0xffc12e, brass = 0xda761e, ink = 0x223653, silver = 0xe7efff, ivory = 0xfff9dd;
const colors = [0xff4a44, 0xffb32a, 0x32bc68, 0x17a3e6, 0x8866e3];

// Fit the instrument to a standard road car, including the lift clearance.
export function instrument(g, variant, { box, round, leaves }) {
  const z = -0.06;
  box(g, ink, 0, 0.565, z, 0.465, 0.058, 0.555, 0.023);
  if (variant === 0) {
    round(g, brass, 0, 0.621, z, 0.211, 0.04);
    round(g, gold, 0, 0.701, z, 0.226, 0.133, 0.65);
    round(g, gold, 0, 0.809, z, 0.147, 0.101, 0.84);
    leaves(g, gold, 0, 0.856, z, 0.248, 0.138, 0.248, 1);
    round(g, brass, 0, 0.928, z, 0.039, 0.075, 1, 8);
  } else if (variant === 1) {
    for (const x of [-0.12, 0.12]) box(g, ivory, x, 0.615, z, 0.055, 0.047, 0.535);
    colors.forEach((c, i) => box(g, c, 0, 0.673, (i - 2) * 0.115 + z, 0.515 - i * 0.055, 0.079, 0.098, 0.016));
  } else if (variant === 2) {
    for (let i = 0; i < 5; i++) {
      const h = 0.345 - i * 0.047, x = (i - 2) * 0.096;
      round(g, silver, x, 0.59 + h / 2, z - 0.13, 0.044, h, 1, 8);
      round(g, ink, x, 0.59 + h, z - 0.13, 0.031, 0.006, 1, 8);
      box(g, ivory, x, 0.62, z + 0.11, 0.083, 0.065, 0.254);
      if (i !== 2 && i !== 4) box(g, ink, x + 0.045, 0.67, z + 0.057, 0.04, 0.05, 0.124);
    }
  } else {
    round(g, 0xdd3036, 0, 0.7, z, 0.194, 0.203);
    for (const y of [0.61, 0.803]) round(g, gold, 0, y, z, 0.21, 0.034);
    round(g, ivory, 0, 0.829, z, 0.188, 0.019);
    for (const s of [-1, 1]) {
      box(g, 0x764331, 0, 0.852 + s * 0.01, z, 0.024, 0.022, 0.418).rotation.y = s * 0.81;
      leaves(g, gold, s * 0.15, 0.852 + s * 0.01, z + 0.147, 0.079, 0.079, 0.079, 1);
    }
  }
}

const frequencies = [523.25, 587.33, 659.25, 783.99, 880];
const voices = [
  [[1, 1, 0.89], [2, 0.28, 0.52], [3.02, 0.1, 0.22]],
  [[1, 1, 0.32], [4, 0.21, 0.094]],
  [[0.5, 0.65, 0.55], [1, 0.55, 0.47], [1.5, 0.24, 0.36]],
  [[1, 1, 0.23], [1.47, 0.28, 0.085]],
];

// The caller owns the audio context and enables it on a user gesture.
// Reserve headroom for chords and bound the work of a dense stream of cars.
export function score() {
  let context, output, last = -Infinity, chord = 0;
  return (audio, pad, car) => {
    if (!audio || audio.state !== 'running') return;
    if (context !== audio) {
      context = audio;
      output = audio.createGain();
      output.gain.value = 0.064;
      output.connect(audio.destination);
      last = -Infinity;
    }
    const now = audio.currentTime;
    if (now - last >= 0.065) { chord = 0; last = now; }
    if (++chord > 4) return;
    const voice = pad === 6 ? 3 : car >= 26 && car <= 29 ? car - 26 : 1;
    const base = pad === 6 ? 104 : frequencies[pad] ?? 523.25;
    for (const [ratio, amplitude, duration] of voices[voice]) {
      const osc = audio.createOscillator(), envelope = audio.createGain();
      const f = base * ratio * (voice === 3 && pad !== 6 ? 0.5 : 1);
      osc.frequency.setValueAtTime(f, now);
      if (voice === 3) osc.frequency.exponentialRampToValueAtTime(f * 0.36, now + 0.072);
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.linearRampToValueAtTime(amplitude, now + (voice === 2 ? 0.042 : 0.006));
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(envelope);
      envelope.connect(output);
      osc.start(now);
      osc.stop(now + duration + 0.01);
    }
  };
}
