// +Z follows traffic. Leave the edges of the lane clear for passing cars.
export function workZone(g, { box, round, leaves, group }) {
  const white = 0xfffcf1, red = 0xe82c25, amber = 0xffbd18, orange = 0xff581c,
    steel = 0x9babb4, rubber = 0x232e41;
  for (const s of [-1, 1]) {
    const x = s * 0.229;
    // Weighted barricade feet, uprights and two-sided warning lamps.
    box(g, rubber, x, 0.032, -0.625, 0.113, 0.064, 0.302, 0.02);
    box(g, steel, x, 0.255, -0.625, 0.047, 0.425, 0.048);
    round(g, orange, x, 0.491, -0.625, 0.078, 0.068, 1, 12).rotation.x = Math.PI / 2;
    round(g, amber, x, 0.491, -0.625, 0.058, 0.084, 1, 12).rotation.x = Math.PI / 2;
    // Rubber bases and retroreflective bands on the far cones.
    box(g, rubber, x, 0.019, 0.651, 0.212, 0.038, 0.212);
    round(g, orange, x, 0.165, 0.651, 0.093, 0.254, 0.18, 8);
    round(g, white, x, 0.166, 0.651, 0.067, 0.066, 0.69, 8);
  }
  for (const [y, h] of [[0.145, 0.065], [0.334, 0.153]]) {
    box(g, white, 0, y, -0.625, 0.642, h, 0.057);
    for (let i = -1; i <= 1; i++)
      box(g, red, i * 0.18, y, -0.625, 0.09, h + 0.004, 0.061);
  }

  // Broken asphalt surrounds a pneumatic drill with twin hand grips.
  box(g, 0x302a31, 0, 0.009, 0.03, 0.453, 0.018, 0.753).rotation.y = -0.11;
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    leaves(g, i % 2 ? 0x797985 : 0x404a5a, Math.sin(a) * 0.216, 0.07,
      0.03 + Math.cos(a) * 0.369, 0.213, i % 2 ? 0.163 : 0.119, 0.262).rotation.y = i;
  }
  const drill = group(g, 0, 0.019, 0.034);
  drill.rotation.set(0.17, 0.52, -0.116);
  round(drill, steel, 0, 0.12, 0, 0.022, 0.209, 1, 7);
  round(drill, rubber, 0, 0.23, 0, 0.056, 0.111, 1.26, 8);
  box(drill, amber, 0, 0.379, 0, 0.172, 0.245, 0.156, 0.035);
  for (const y of [0.307, 0.35]) box(drill, rubber, 0, y, 0, 0.109, 0.016, 0.159);
  box(drill, steel, 0, 0.505, 0, 0.265, 0.04, 0.045);
  for (const s of [-1, 1])
    round(drill, rubber, s * 0.149, 0.505, 0, 0.032, 0.142, 1, 8).rotation.z = Math.PI / 2;
}
