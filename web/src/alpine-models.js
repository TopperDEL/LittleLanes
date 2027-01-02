import { appearance, addHair, addGlasses } from './appearance.js';
import * as T from 'three';

// Rettung am Berg. All cabins face +Z. Static scenery uses the shared toy
// paints and shapes; moving parts have local pivots for the rescue animation.
const snow = 0xfffcf4, cream = 0xffe6b3,
  red = 0xe43433, amber = 0xffbc22, orange = 0xff6825,
  ink = 0x243450, glass = 0x236285, sky = 0x75ceed,
  steel = 0x8cabc1, teal = 0x188581, wood = 0x945031;
const sides = [-1, 1];

function rescueBase(g, { round, box, group }) {
  // Keep the entire rotor disc clear. Low-profile deck paint leaves the
  // skids on the same plane as the centre of the landing marking.
  round(g, steel, 0, 0.032, 0, 1.557, 0.064, 0.991, 24);
  round(g, 0x41546b, 0, 0.079, 0, 1.076, 0.034, 1, 24);
  round(g, amber, 0, 0.096, 0, 0.893, 0.003, 1, 24);
  round(g, 0x41546b, 0, 0.098, 0, 0.814, 0.002, 1, 24);
  for (const s of sides) box(g, snow, s * 0.245, 0.0995, 0, 0.145, 0.001, 0.935);
  box(g, snow, 0, 0.0995, 0, 0.345, 0.001, 0.156);
  for (const angle of [-2.26, -1.32, -0.55, 0.55, 1.32, 2.26]) {
    const x = 1.187 * Math.sin(angle), z = 1.187 * Math.cos(angle);
    round(g, ink, x, 0.094, z, 0.083, 0.06, 1, 8);
    round(g, 0xffec72, x, 0.139, z, 0.058, 0.035, 0.8, 8).userData.lit = true;
  }
  const station = group(g, 0, 0.064, -1.254);
  box(station, snow, 0, 0.294, 0, 1.24, 0.588, 0.431);
  box(station, red, 0, 0.584, 0, 1.31, 0.1, 0.493, 0.032);
  box(station, ink, 0, 0.656, 0, 1.134, 0.054, 0.352);
  for (const s of sides) {
    box(station, glass, s * 0.406, 0.333, 0.221, 0.33, 0.246, 0.028).userData.window = true;
    box(station, glass, s * 0.623, 0.333, 0, 0.022, 0.246, 0.316).userData.window = true;
    box(station, red, s * 0.407, 0.111, 0.221, 0.425, 0.052, 0.03);
  }
  box(station, red, 0, 0.273, 0.226, 0.395, 0.546, 0.058);
  box(station, snow, 0, 0.32, 0.259, 0.272, 0.088, 0.021);
  box(station, snow, 0, 0.32, 0.259, 0.088, 0.272, 0.023);
  round(station, amber, 0, 0.742, 0, 0.085, 0.126, 0.76, 8).userData.lit = true;
  // Striped windsock on the outer edge, well clear of take-off.
  round(g, ink, 1.28, 0.114, -0.37, 0.119, 0.104, 0.815, 8);
  round(g, snow, 1.28, 0.641, -0.37, 0.036, 1.01, 1, 6);
  const sock = group(g, 1.28, 1.118, -0.37);
  sock.rotation.x = Math.PI / 2 + 0.24;
  for (let i = 0; i < 5; i++) {
    const r = 0.136 - i * 0.015;
    round(sock, i % 2 ? snow : orange, 0, 0.066 + i * 0.132, 0, r, 0.132, (r - 0.015) / r, 8);
  }
}

// The exposed rock is the year-round base. Snow settles on the upper
// facets in the same shader as the surrounding terrain.
let crags;
function mountainRock() {
  const mesh = new T.Group(), faces = new Map(), n = 14;
  function triangle(c, a, b, d) {
    if (!faces.has(c)) faces.set(c, []);
    faces.get(c).push(...a, ...b, ...d);
  }
  function ring(radius, y, roughness, tilt, rotate = 0) {
    return Array.from({ length: n }, (_, i) => {
      const a = i * 2 * Math.PI / n + rotate;
      const r = radius * (1 + roughness * Math.sin(i * 2.71));
      return [r * Math.sin(a), y + tilt * (0.6 * Math.sin(i * 2.57) + 0.4 * Math.cos(i * 4.7)),
        r * Math.cos(a)];
    });
  }
  const rings = [ring(1.276, 0.043, 0.106, 0), ring(1.029, 0.766, 0.171, 0.394, 0.125),
    ring(0.758, 1.639, 0.248, 0.569), ring(0.514, 2.375, 0.15, 0.126, 0.151),
    ring(0.418, 2.55, 0.046, 0)];
  const colors = [[0x576b81, 0x7d8f9b, 0x889c9e], [0x788da6, 0x9caec6, 0x657d98],
    [0x8292a5, 0xafb3b0, 0x9ca5af], [0xb6aba0, 0x8798a0, 0x9fa7a7]];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (let layer = 0; layer < rings.length - 1; layer++) {
      const low = rings[layer], high = rings[layer + 1], paints = colors[layer];
      triangle(paints[(i * 2 + layer) % 3], low[i], low[j], high[i]);
      triangle(paints[(i + 1) % 3], high[i], low[j], high[j]);
    }
    triangle(0xbdad95, rings.at(-1)[i], rings.at(-1)[j], [0, 2.55, 0]);
  }
  for (const [color, vertices] of faces) {
    const shape = new T.BufferGeometry();
    shape.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    shape.computeVertexNormals();
    mesh.add(new T.Mesh(shape, new T.MeshLambertMaterial({ color })));
  }
  return mesh;
}

function mountain(g, { round, leaves, box, group }) {
  round(g, 0x7fba58, 0, 0.063, 0, 1.454, 0.126, 0.961, 13);
  crags ??= mountainRock();
  g.add(crags.clone());
  for (const [x, z, scale] of [[-0.557, 0.99, 1], [0.463, 1.106, 0.705], [1.052, -0.537, 0.815]]) {
    const fir = group(g, x, 0.107, z);
    fir.scale.setScalar(scale);
    round(fir, wood, 0, 0.176, 0, 0.057, 0.352, 1, 6);
    round(fir, 0x137661, 0, 0.452, 0, 0.265, 0.542, 0.06, 7);
    round(fir, 0x23a477, 0, 0.69, 0, 0.215, 0.493, 0.02, 7);
    round(fir, 0x62bd70, 0, 0.826, 0, 0.137, 0.264, 0.06, 7);
  }
  leaves(g, 0xb8c4ce, 0.016, 0.188, 1.23, 0.44, 0.34, 0.373);
  // A little waymarker beside the rescue spot keeps the flat centre free.
  box(g, wood, -0.387, 2.624, -0.121, 0.047, 0.468, 0.048);
  box(g, red, -0.544, 2.776, -0.125, 0.337, 0.161, 0.049);
  box(g, snow, -0.544, 2.776, -0.123, 0.339, 0.049, 0.055);
}

function hut(g, { box, round, leaves }) {
  const tiles = 0x77352d, timber = 0xb96832;
  round(g, 0x8bc65d, 0, 0.042, 0, 1.218, 0.084, 0.982, 12);
  box(g, 0x7d8e9f, 0, 0.179, 0, 1.598, 0.192, 1.199);
  box(g, timber, 0, 0.628, 0, 1.544, 0.735, 1.162);
  // Triangular gable along +Z and deep terracotta eaves.
  const gable = round(g, wood, 0, 1.166, 0, 0.896, 1.161, 1, 3);
  gable.scale.z = 0.382;
  gable.rotation.x = -Math.PI / 2;
  box(g, 0xe57348, 0, 1.698, 0, 0.142, 0.096, 1.474);
  for (const s of sides) {
    box(g, tiles, s * 0.458, 1.279, 0, 1.134, 0.124, 1.456).rotation.z = -s * 0.616;
    box(g, 0xc6533f, s * 0.501, 1.365, 0, 1.15, 0.109, 1.49, 0.042).rotation.z = -s * 0.616;
    box(g, wood, s * 0.736, 0.602, 0, 0.124, 0.802, 1.252);
    box(g, cream, s * 0.465, 0.681, 0.59, 0.391, 0.381, 0.055);
    box(g, glass, s * 0.465, 0.681, 0.625, 0.316, 0.299, 0.039).userData.window = true;
    box(g, cream, s * 0.465, 0.681, 0.65, 0.036, 0.3, 0.021);
    box(g, teal, s * 0.465, 0.465, 0.675, 0.458, 0.121, 0.174);
    for (let i = -1; i <= 1; i++) {
      leaves(g, i ? red : amber, s * 0.465 + i * 0.123, 0.548, 0.717, 0.118, 0.132, 0.119);
    }
    box(g, glass, s * 0.807, 0.655, -0.08, 0.029, 0.301, 0.49).userData.window = true;
    box(g, cream, s * 0.83, 0.655, -0.08, 0.031, 0.316, 0.04);
  }
  box(g, wood, 0, 0.515, 0.602, 0.362, 0.704, 0.078);
  box(g, teal, 0, 0.51, 0.659, 0.283, 0.621, 0.061);
  leaves(g, amber, 0.082, 0.476, 0.696, 0.078, 0.078, 0.071);
  box(g, 0xb4a897, 0, 0.154, 0.808, 0.507, 0.14, 0.319);
  box(g, cream, 0, 1.197, 0.598, 0.251, 0.251, 0.061).rotation.z = Math.PI / 4;
  box(g, glass, 0, 1.197, 0.633, 0.176, 0.176, 0.055).rotation.z = Math.PI / 4;
  box(g, 0xc6533f, 0.48, 1.571, -0.302, 0.221, 0.516, 0.227);
  box(g, tiles, 0.48, 1.848, -0.302, 0.296, 0.088, 0.301);
  box(g, ink, 0.48, 1.894, -0.302, 0.159, 0.027, 0.159);
}

function pylon(g, { box, round }) {
  // The travelling cabin passes beside the cantilever, on its centreline.
  round(g, steel, 0, 0.066, 0, 0.571, 0.132, 0.94, 10);
  box(g, ink, -0.407, 0.211, 0, 0.228, 0.173, 0.377);
  box(g, teal, -0.454, 1.342, 0, 0.161, 2.186, 0.187);
  for (const y of [0.417, 0.57, 2.291]) box(g, amber, -0.454, y, 0, 0.17, 0.069, 0.19);
  box(g, teal, -0.189, 2.414, 0, 0.707, 0.122, 0.321);
  box(g, steel, -0.189, 2.496, 0, 0.708, 0.058, 0.328);
  box(g, ink, -0.332, 2.184, 0, 0.061, 0.479, 0.084).rotation.z = -0.628;
  for (const s of sides) {
    round(g, ink, 0, 2.367, s * 0.129, 0.088, 0.164, 1, 8).rotation.z = Math.PI / 2;
    round(g, amber, 0, 2.367, s * 0.129, 0.054, 0.176, 1, 8).rotation.z = Math.PI / 2;
  }
}

const scenery = [rescueBase, mountain, hut, pylon];

export function alpine(g, variant, parts) {
  const build = scenery[variant];
  if (!build) throw new RangeError('Unknown alpine toy: ' + variant);
  build(g, parts);
}

export function helicopter({ box, round, group, leaves }) {
  const g = new T.Group();
  // Skids and their raked supports.
  for (const s of sides) {
    box(g, ink, s * 0.239, 0.026, 0.057, 0.057, 0.052, 0.829);
    box(g, ink, s * 0.239, 0.057, 0.512, 0.057, 0.049, 0.143).rotation.x = -0.479;
    for (const z of [-0.217, 0.288]) {
      box(g, steel, s * 0.188, 0.139, z, 0.046, 0.249, 0.054).rotation.z = s * 0.45;
    }
  }
  // An egg-shaped canopy, two side windows and the rescue emblem.
  box(g, red, 0, 0.425, 0.046, 0.579, 0.428, 0.769, 0.192);
  leaves(g, red, 0, 0.391, 0.303, 0.607, 0.364, 0.748, 1);
  leaves(g, glass, 0, 0.473, 0.337, 0.609, 0.426, 0.653, 1);
  // Narrow windscreen divider that follows the curved nose.
  let y = 0.473, z = 0.666;
  for (let i = 1; i <= 4; i++) {
    const ny = 0.473 + 0.218 * Math.sin(i * 0.389), nz = 0.337 + 0.332 * Math.cos(i * 0.389);
    const bar = box(g, snow, 0, (y + ny) / 2, (z + nz) / 2, 0.027, 0.024, Math.hypot(ny - y, nz - z) + 0.01);
    bar.rotation.x = Math.atan2(y - ny, nz - z);
    y = ny;
    z = nz;
  }
  leaves(g, 0xfff09a, 0, 0.354, 0.662, 0.138, 0.103, 0.073);
  for (const s of sides) {
    box(g, snow, s * 0.279, 0.354, 0.036, 0.032, 0.059, 0.531);
    box(g, glass, s * 0.289, 0.501, 0.072, 0.032, 0.171, 0.22, 0.016);
    box(g, snow, s * 0.282, 0.498, -0.178, 0.037, 0.144, 0.052);
    box(g, snow, s * 0.282, 0.498, -0.178, 0.038, 0.052, 0.144);
    round(g, ink, s * 0.133, 0.62, -0.219, 0.054, 0.209, 1, 8).rotation.x = Math.PI / 2;
  }
  box(g, amber, 0, 0.652, -0.012, 0.401, 0.159, 0.433, 0.074);
  round(g, ink, 0, 0.763, 0, 0.071, 0.179, 1, 8);
  // Winch outlet at (0.38, 0.25, 0).
  box(g, ink, 0.326, 0.304, 0, 0.188, 0.065, 0.074);
  round(g, amber, 0.38, 0.304, 0, 0.054, 0.135, 1, 8).rotation.x = Math.PI / 2;
  round(g, red, 0, 0.501, -0.503, 0.06, 0.677, 2.216, 8).rotation.x = Math.PI / 2 + 0.179;
  box(g, red, 0, 0.624, -0.811, 0.072, 0.321, 0.149).rotation.x = -0.247;
  box(g, amber, 0, 0.736, -0.839, 0.081, 0.059, 0.149).rotation.x = -0.247;
  box(g, snow, 0, 0.545, -0.586, 0.433, 0.043, 0.103);
  const rotor = group(g, 0, 0.855, 0);
  rotor.name = 'mainRotor';
  round(rotor, steel, 0, 0, 0, 0.097, 0.067, 1, 8);
  for (let i = 0; i < 3; i++) {
    const blade = group(rotor, 0, 0, 0);
    blade.rotation.y = i * 2 * Math.PI / 3;
    box(blade, ink, 0, 0, 0.423, 0.094, 0.026, 0.771);
    box(blade, amber, 0, 0, 0.843, 0.094, 0.027, 0.079);
  }
  const tail = group(g, 0.089, 0.619, -0.808);
  tail.name = 'tailRotor';
  round(tail, ink, -0.021, 0, 0, 0.041, 0.119, 1, 8).rotation.z = Math.PI / 2;
  box(tail, ink, 0, 0, 0, 0.029, 0.239, 0.042);
  for (const s of sides) box(tail, snow, 0, s * 0.136, 0, 0.031, 0.039, 0.042);
  return g;
}

export function hiker(parts, seed = 0) {
  const { box, round, leaves } = parts;
  const g = new T.Group(), look = appearance(seed + 128);
  const { skin, shirt, accent } = look;
  box(g, shirt, 0, 0.362, 0, 0.283, 0.283, 0.215, 0.058);
  box(g, accent, 0, 0.376, -0.126, 0.26, 0.309, 0.128, 0.036);
  box(g, ink, 0, 0.281, 0, 0.289, 0.038, 0.226);
  box(g, amber, 0, 0.382, 0.108, 0.025, 0.156, 0.016);
  for (const s of sides) {
    box(g, accent, s * 0.077, 0.154, 0, 0.119, 0.193, 0.138);
    box(g, ink, s * 0.077, 0.045, 0.027, 0.14, 0.09, 0.204, 0.021);
  }
  leaves(g, skin, 0, 0.57, 0.021, 0.36, 0.33, 0.316, 1);
  for (const s of sides) leaves(g, ink, s * 0.067, 0.571, 0.158, 0.043, 0.057, 0.041);
  addHair(g, parts, look, 0, 0.57, 0.021, 0.36, 0.33, 0.316, true);
  addGlasses(g, parts, look, 0, 0.571, 0.184, 0.36);
  round(g, accent, 0, 0.664, 0.01, 0.182, 0.069, 1, 10);
  leaves(g, accent, 0, 0.679, 0.006, 0.345, 0.161, 0.317, 1);
  box(g, amber, 0, 0.648, 0.15, 0.248, 0.033, 0.151);
  round(g, shirt, -0.172, 0.364, 0, 0.061, 0.214, 1.09, 7).rotation.z = -0.393;
  leaves(g, skin, -0.219, 0.237, 0.01, 0.126, 0.143, 0.127);
  // Waving mitten doubles as the attachment point for the hoist.
  round(g, shirt, 0.185, 0.482, 0.04, 0.06, 0.204, 1, 7).rotation.z = -0.901;
  round(g, shirt, 0.26, 0.591, 0.04, 0.061, 0.164, 1, 7);
  leaves(g, skin, 0.26, 0.697, 0.04, 0.136, 0.147, 0.135);
  return g;
}

export function gondola({ box, round }) {
  const g = new T.Group();
  box(g, ink, 0, -0.033, 0, 0.104, 0.066, 0.233);
  for (const s of sides) {
    round(g, steel, 0, -0.044, s * 0.083, 0.044, 0.143, 1, 8).rotation.z = Math.PI / 2;
    box(g, ink, s * 0.093, -0.176, 0, 0.053, 0.329, 0.068).rotation.z = s * 0.539;
  }
  box(g, snow, 0, -0.321, 0, 0.621, 0.094, 0.684, 0.045);
  box(g, glass, 0, -0.528, 0, 0.565, 0.376, 0.614, 0.082);
  box(g, red, 0, -0.792, 0, 0.608, 0.281, 0.657, 0.088);
  box(g, amber, 0, -0.681, 0, 0.611, 0.053, 0.654);
  for (const s of sides) {
    box(g, snow, 0, -0.514, s * 0.305, 0.039, 0.313, 0.036);
    box(g, snow, s * 0.281, -0.514, 0, 0.029, 0.313, 0.04);
    box(g, ink, s * 0.305, -0.803, 0, 0.021, 0.214, 0.021);
    box(g, sky, s * 0.286, -0.452, -0.128, 0.012, 0.043, 0.129);
    for (const end of sides) box(g, red, s * 0.241, -0.514, end * 0.26, 0.057, 0.323, 0.069);
    box(g, snow, 0, -0.802, s * 0.329, 0.116, 0.116, 0.023).rotation.z = Math.PI / 4;
  }
  return g;
}
