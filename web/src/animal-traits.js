// One entry per moving toy, in pack order. Stride is the distance of a
// complete gait cycle. Muzzle offsets are forward and up while eating,
// before scaling the model.
const species = {
  animal: [
    { size: 0.65, speed: 0.55, stride: 0.46, dip: 0.52, muzzle: [0.71, 0.42] }, // cow
    { size: 0.65, speed: 0.84, stride: 0.60, dip: 0.82, muzzle: [0.81, 0.34] }, // pony
    { size: 0.60, speed: 0.64, stride: 0.39, dip: 0.35, muzzle: [0.57, 0.35] }, // lamb
    { size: 0.58, speed: 0.75, stride: 0.33, dip: 0.28, muzzle: [0.63, 0.30] }, // piglet
    { size: 0.54, speed: 1.05, stride: 0.38, dip: 0.55, muzzle: [0.65, 0.37], trot: true }, // dog
    { size: 0.45, speed: 0.90, stride: 0.43, dip: 0.46, muzzle: [0.39, 0.39], hop: 0.105 }, // rabbit
  ],
  woodland: [
    { size: 0.53, speed: 0.71, stride: 0.45, trot: true }, // fox
    { size: 0.62, speed: 0.81, stride: 0.60 }, // fawn
    { size: 0.48, speed: 0.46, stride: 0.21 }, // hedgehog
    { size: 0.46, speed: 1.04, stride: 0.49, hop: 0.128 }, // squirrel
    { size: 0.55, perched: true }, // owl
    { size: 0.62, perched: true }, // woodpecker
  ],
  dig: [
    null, null, null,
    { size: 0.75, speed: 0.53, stride: 0.46 },
    { size: 0.75, speed: 0.39, stride: 0.42 },
    { size: 0.75, speed: 0.77, stride: 0.60 },
  ],
};

export function animalTraits(type, variant = 0) {
  return species[type]?.[variant];
}
