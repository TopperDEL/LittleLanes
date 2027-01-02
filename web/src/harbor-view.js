import { heightAt } from './terrain.js';
import * as T from 'three';
import { distance, point } from './map.js';
import { ferryHousePose, ferryHousePosition, ferryRoutes, terminal } from './ferry.js';

const cream = 0xfff8e6, red = 0xea3830, gold = 0xffbc28,
  ink = 0x1f314c, glass = 0x22698e, steel = 0x94afc1,
  blue = 0x2068ae, sky = 0x92d6f1, teal = 0x149a97, orange = 0xf67822;
const sides = [-1, 1];

// Both boats fit the same navigable rectangle. The ferry has no raised
// bow or stern: a road can approach either end or either side of the deck.
function hull(g, paint, { box, round }) {
  box(g, ink, 0, 0.075, 0, 0.953, 0.15, 1.524, 0.073);
  box(g, paint, 0, 0.119, 0, 1.007, 0.076, 1.575, 0.038);
  box(g, cream, 0, 0.161, 0, 1.034, 0.034, 1.591);
  for (const s of sides) {
    for (const z of [-0.495, 0, 0.495]) {
      round(g, ink, s * 0.506, 0.108, z, 0.079, 0.025, 1, 10).rotation.z = Math.PI / 2;
    }
  }
}

function ferry(g, parts) {
  const { box, leaves } = parts;
  hull(g, blue, parts);
  box(g, 0x52667c, 0, 0.1655, 0, 0.797, 0.029, 1.598);
  for (const s of sides) {
    box(g, gold, s * 0.381, 0.181, 0, 0.038, 0.006, 1.588);
    // Elevated wheelhouse leaves space below for tall service vehicles.
    box(g, blue, s * 0.476, 0.676, -0.626, 0.063, 1.002, 0.119);
    box(g, cream, s * 0.476, 0.557, -0.626, 0.069, 0.128, 0.124);
    box(g, red, s * 0.476, 0.727, -0.626, 0.069, 0.208, 0.124);
    box(g, gold, s * 0.457, 0.192, 0.652, 0.091, 0.027, 0.169);
    for (let i = -2; i <= 2; i++) {
      box(g, gold, i * 0.14, 0.182, s * 0.735, 0.069, 0.006, 0.076).rotation.y = 0.36;
    }
  }
  box(g, cream, 0, 1.186, -0.611, 1.019, 0.087, 0.347, 0.034);
  box(g, glass, 0, 1.302, -0.611, 0.921, 0.177, 0.306, 0.042);
  for (const x of [-0.269, 0, 0.269]) box(g, cream, x, 1.309, -0.611, 0.037, 0.165, 0.32);
  box(g, blue, 0, 1.419, -0.611, 1.007, 0.078, 0.356, 0.039);
  for (const s of sides) leaves(g, s > 0 ? 0x41e49b : red, s * 0.427, 1.465, -0.611, 0.114, 0.096, 0.115);
}

// Only the menu miniature has a permanent car. The sailing ferry carries
// an actual vehicle from the lane simulation, including its own paint.
function sampleCar(g, { box, round }) {
  box(g, red, 0, 0.397, 0.062, 0.525, 0.224, 1.043, 0.069);
  box(g, glass, 0, 0.553, 0.01, 0.471, 0.244, 0.578, 0.063);
  box(g, red, 0, 0.676, 0.01, 0.449, 0.062, 0.491, 0.029);
  for (const s of sides) {
    for (const z of [-0.266, 0.384]) {
      round(g, ink, s * 0.247, 0.296, z, 0.116, 0.084, 1, 10).rotation.z = Math.PI / 2;
      round(g, steel, s * 0.289, 0.296, z, 0.061, 0.021, 1, 8).rotation.z = Math.PI / 2;
    }
    box(g, cream, s * 0.144, 0.396, 0.587, 0.118, 0.073, 0.026);
  }
}

function freighter(g, parts) {
  const { box, round } = parts;
  hull(g, red, parts);
  box(g, blue, 0, 0.246, 0, 0.952, 0.157, 1.54, 0.073);
  box(g, ink, 0, 0.317, 0.212, 0.831, 0.026, 0.967);
  box(g, cream, 0, 0.502, -0.509, 0.757, 0.403, 0.422, 0.027);
  box(g, glass, 0, 0.707, -0.509, 0.796, 0.183, 0.452, 0.032);
  box(g, cream, 0, 0.825, -0.509, 0.873, 0.076, 0.508, 0.035);
  for (const s of sides) {
    box(g, cream, s * 0.163, 0.697, -0.509, 0.037, 0.204, 0.463);
    round(g, red, s * 0.206, 0.951, -0.575, 0.079, 0.202, 1, 8);
    round(g, ink, s * 0.206, 1.057, -0.575, 0.082, 0.059, 1, 8);
    round(g, gold, s * 0.324, 0.351, 0.683, 0.047, 0.112, 1, 7);
    for (const z of [-0.561, -0.148, 0.265, 0.566]) {
      round(g, cream, s * 0.475, 0.237, z, 0.048, 0.023, 1, 8).rotation.z = Math.PI / 2;
    }
  }
}

function containers(g, { box }) {
  const paints = [teal, gold, red, orange];
  let i = 0;
  for (const x of [-0.198, 0.198]) {
    for (const z of [-0.026, 0.423]) {
      const color = paints[i++];
      box(g, color, x, 0.482, z, 0.363, 0.301, 0.421);
      for (let j = -1; j <= 1; j++) box(g, color, x, 0.636, z + j * 0.109, 0.351, 0.023, 0.048);
      for (const side of sides) box(g, cream, x + side * 0.111, 0.48, z, 0.029, 0.302, 0.427);
    }
  }
}

function craneBase(g, { box, round }) {
  box(g, steel, 0, 0.067, 0, 1.704, 0.134, 1.742, 0.034);
  for (const s of sides) {
    box(g, ink, s * 0.56, 0.208, 0, 0.27, 0.156, 1.459);
    for (const z of [-0.43, 0.43]) {
      box(g, teal, s * 0.439, 0.523, z, 0.212, 0.589, 0.216).rotation.z = s * 0.424;
      box(g, gold, s * 0.537, 0.311, z, 0.255, 0.091, 0.25);
    }
  }
  box(g, teal, 0, 0.816, 0, 1.069, 0.163, 1.184, 0.036);
  round(g, ink, 0, 0.941, 0, 0.489, 0.121);
}

// The turntable rotates around the plot centre, with a second pivot for
// the chain and block. The projecting jib points along local +Z.
function craneHead(g, { box, round }) {
  round(g, gold, 0, 1.042, 0, 0.526, 0.121);
  box(g, orange, 0, 1.199, -0.154, 0.779, 0.238, 1.068);
  box(g, ink, 0, 1.362, -0.56, 0.82, 0.321, 0.446, 0.04);
  box(g, glass, -0.279, 1.527, 0.224, 0.406, 0.469, 0.476, 0.042);
  box(g, cream, -0.279, 1.779, 0.224, 0.463, 0.081, 0.529);
  box(g, gold, -0.279, 1.396, 0.224, 0.427, 0.191, 0.494);
  for (const s of sides) {
    box(g, gold, s * 0.127, 1.879, -0.094, 0.094, 1.347, 0.121).rotation.x = 0.388;
    box(g, ink, s * 0.128, 1.986, -0.192, 0.037, 1.327, 0.043).rotation.x = 0.621;
  }
  box(g, gold, 0, 2.371, -0.213, 0.338, 0.157, 0.427);
  box(g, orange, 0, 2.624, -0.212, 0.296, 0.082, 0.427);
  box(g, ink, 0, 2.382, -0.52, 0.528, 0.452, 0.346, 0.034);
}

function jib(g, { box, round }) {
  box(g, gold, 0, 2.371, 0.577, 0.339, 0.157, 1.161);
  box(g, orange, 0, 2.624, 0.577, 0.298, 0.082, 1.161);
  for (let i = 0; i < 5; i++) {
    box(g, gold, 0, 2.518, 0.126 + i * 0.221, 0.16, 0.303, 0.047).rotation.x = i % 2 ? -0.847 : 0.847;
  }
  round(g, ink, 0, 2.309, 1.072, 0.108, 0.346, 1, 8).rotation.z = Math.PI / 2;
}

function hook(g, { box, round }) {
  box(g, gold, 0, 0, 0, 0.209, 0.178, 0.179);
  box(g, ink, 0, 0, 0, 0.079, 0.187, 0.188).rotation.z = 0.36;
  round(g, ink, 0, -0.131, 0, 0.026, 0.122, 1, 6);
  box(g, red, 0.038, -0.189, 0, 0.127, 0.044, 0.065);
  box(g, red, 0.106, -0.147, 0, 0.045, 0.093, 0.065).rotation.z = -0.208;
}

function lighthouse(g, { box, round, leaves, group }) {
  round(g, 0x68af64, 0, 0.076, 0, 1.187, 0.152, 0.941, 12);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    leaves(g, i % 2 ? 0x99a9b5 : 0x788897, 0.945 * Math.sin(a), 0.19, 0.945 * Math.cos(a),
      0.439, 0.429, 0.517);
  }
  round(g, ink, 0, 0.239, 0, 0.738, 0.231);
  for (let i = 0; i < 4; i++) {
    const r = 0.646 - 0.063 * i;
    round(g, i % 2 ? red : cream, 0, 0.542 + 0.398 * i, 0, r, 0.398, (r - 0.063) / r);
  }
  box(g, teal, 0, 0.564, 0.608, 0.298, 0.469, 0.084);
  leaves(g, gold, 0.079, 0.524, 0.663, 0.064, 0.066, 0.064);
  for (let i = 0; i < 3; i++) {
    const window = group(g, 0, 0.944 + i * 0.389, 0);
    window.rotation.y = [0.5236, -0.5236, 0][i];
    round(window, ink, 0, 0, 0.541 - i * 0.062, 0.105, 0.076, 1, 10).rotation.x = Math.PI / 2;
    round(window, sky, 0, 0, 0.574 - i * 0.062, 0.072, 0.039, 1, 10).rotation.x = Math.PI / 2;
  }
  round(g, ink, 0, 1.974, 0, 0.609, 0.113);
  round(g, cream, 0, 2.052, 0, 0.584, 0.051);
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    const post = group(g, 0.535 * Math.sin(a), 2.19, 0.535 * Math.cos(a));
    post.rotation.y = a;
    box(post, ink, 0, 0, 0, 0.034, 0.247, 0.034);
    box(post, ink, 0, 0.111, -0.024, 0.347, 0.038, 0.046);
  }
  round(g, glass, 0, 2.325, 0, 0.352, 0.533, 1, 8);
  round(g, 0xffd662, 0, 2.351, 0, 0.36, 0.329, 1, 8);
  for (const s of sides) for (const z of sides)
    box(g, ink, s * 0.254, 2.349, z * 0.254, 0.057, 0.526, 0.057);
  round(g, red, 0, 2.736, 0, 0.487, 0.362, 0.104, 8);
  leaves(g, gold, 0, 2.937, 0, 0.154, 0.161, 0.154);
}

export function harborBadge(g, variant, parts) {
  if (variant === 0) {
    ferry(g, parts);
    sampleCar(g, parts);
  } else if (variant === 1) {
    freighter(g, parts);
    containers(g, parts);
  } else if (variant === 2) {
    craneBase(g, parts);
    craneHead(g, parts);
    jib(g, parts);
    parts.box(g, ink, 0, 1.989, 1.072, 0.033, 0.612, 0.033);
    hook(parts.group(g, 0, 1.642, 1.072), parts);
  } else if (variant === 3) lighthouse(g, parts);
  else throw new RangeError('Unknown harbor toy: ' + variant);
}

// The preview and finished piers share a shore origin, with +Z along the approach.
export function ferryHouse({ group, box, round, leaves }, half) {
  const root = new T.Group();
  const at = ferryHousePosition(point(0, 0), point(0, 1), half);
  const hut = group(root, at.x, 0, at.z);
  hut.rotation.y = -Math.PI / 2;
  box(hut, ink, 0, 0.049, 0, 0.942, 0.098, 0.864, 0.025);
  box(hut, teal, 0, 0.266, 0, 0.821, 0.35, 0.716);
  box(hut, cream, 0, 0.453, 0, 0.881, 0.056, 0.756);
  box(hut, glass, 0, 0.619, 0, 0.794, 0.288, 0.69);
  for (const s of sides) {
    for (const t of sides) box(hut, cream, s * 0.39, 0.432, t * 0.337, 0.062, 0.692, 0.061);
    box(hut, cream, s * 0.39, 0.62, 0, 0.045, 0.284, 0.04);
    // A banded life ring is visible from the street and from the ferry.
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      box(hut, i % 3 ? red : cream, s * (i % 3 ? 0.426 : 0.43), 0.262 + 0.113 * Math.cos(a),
        0.113 * Math.sin(a), 0.058, 0.061, 0.077).rotation.x = a;
    }
  }
  box(hut, cream, 0, 0.416, -0.371, 0.373, 0.646, 0.048);
  box(hut, blue, 0, 0.402, -0.398, 0.298, 0.607, 0.032);
  round(hut, cream, 0, 0.543, -0.417, 0.107, 0.026).rotation.x = Math.PI / 2;
  round(hut, sky, 0, 0.543, -0.433, 0.076, 0.019).rotation.x = Math.PI / 2;
  leaves(hut, gold, 0.097, 0.325, -0.425, 0.061, 0.061, 0.061);
  // Ticket counter and a striped awning facing the boarding lane.
  box(hut, gold, 0, 0.453, 0.418, 0.728, 0.051, 0.16);
  for (let i = -3; i <= 3; i++) {
    const color = i % 2 ? red : cream;
    box(hut, color, i * 0.12, 0.718, 0.427, 0.12, 0.034, 0.233).rotation.x = 0.35;
    box(hut, color, i * 0.12, 0.654, 0.527, 0.12, 0.064, 0.033);
  }
  box(hut, cream, 0, 0.781, 0, 0.936, 0.068, 0.846);
  box(hut, ink, 0, 0.823, 0, 0.953, 0.041, 0.947);
  round(hut, blue, 0, 0.953, 0, 0.678, 0.226, 0.3, 4).rotation.y = Math.PI / 4;
  round(hut, ink, 0, 1.22, 0, 0.025, 0.416, 1, 8);
  box(hut, red, 0.154, 1.293, 0, 0.301, 0.169, 0.036);
  box(hut, cream, 0.154, 1.293, 0, 0.304, 0.05, 0.04);
  leaves(hut, gold, 0, 1.43, 0, 0.095, 0.095, 0.095);
  return root;
}

// A berth may meet the end of a ferry on a lake or its side on a river.
// Stop the ramp just under that edge, leaving the sailing lane unobstructed.
function pier(g, shore, berth, next, parts, port) {
  const { box, round, group } = parts;
  const d = distance(shore, berth), leg = distance(berth, next);
  if (!d || !leg) return;
  const dx = (berth.x - shore.x) / d, dz = (berth.z - shore.z) / d;
  const sx = (next.x - berth.x) / leg, sz = (next.z - berth.z) / leg;
  const edge = Math.min(0.8 / Math.abs(dx * sx + dz * sz), 0.52 / Math.abs(dx * sz - dz * sx));
  const run = Math.max(0.33, d - edge + 0.049);
  const dock = group(g, shore.x, 0, shore.z);
  dock.rotation.y = Math.atan2(dx, dz);
  const house = ferryHouse(parts, port?.half);
  const pose = ferryHousePose(shore, berth, port?.half, port?.next);
  house.position.set(shore.x + pose.x, 0, shore.z + pose.z);
  house.rotation.y = pose.yaw;
  g.add(house);
  const ramp = group(dock, 0, 0.017, 0);
  ramp.rotation.x = -Math.atan2(0.149, run);
  const length = Math.hypot(run, 0.149);
  box(ramp, 0x8e573d, 0, -0.035, length / 2, 1.343, 0.068, length);
  box(ramp, 0x70849a, 0, 0, length / 2, 1.008, 0.02, length);
  const count = Math.ceil(length / 0.245);
  for (const s of sides) {
    const x = s * 0.579;
    box(ramp, gold, s * 0.469, 0.014, length / 2, 0.049, 0.012, length);
    for (let i = 0; i < count; i++) {
      box(ramp, i % 2 ? 0xbf7a43 : 0xe59a57, x, 0.008, (i + 0.5) * length / count,
        0.182, 0.032, length / count * 0.954);
    }
    for (const z of [0.46 * run, run - 0.121]) {
      const h = 0.017 + z / run * 0.149;
      round(dock, ink, x, h / 2 + 0.056, z, 0.074, h + 0.112, 1, 8);
      round(dock, gold, x, h + 0.126, z, 0.099, 0.044, 1, 8);
    }
  }
  for (let i = -2; i <= 2; i++)
    box(ramp, cream, i * 0.195, 0.015, length - 0.115, 0.092, 0.014, 0.157);
}

function chain(g, { round }) {
  round(g, ink, 0, -0.5, 0, 0.02, 1, 1, 6);
}

function beacon(g, { round }) {
  round(g, cream, 0, 0, 0, 0.366, 0.331, 1, 8);
}

const ease = t => {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
};

export function harborView(world, batch, parts) {
  const root = new T.Group(), pose = new T.Object3D();
  root.name = 'harbor';
  world.add(root);
  const light = new T.MeshBasicMaterial({ color: gold, toneMapped: false });
  const pools = new Map(), assigned = new Set();
  let cranes = [], towers = [], fixed, key;

  function layer(build, size) {
    let mesh = pools.get(build);
    if (size && (!mesh || mesh.instanceMatrix.count < size)) {
      let model = mesh;
      if (mesh) {
        root.remove(mesh);
        mesh.dispose();
      } else {
        const g = new T.Group();
        build(g, parts);
        model = batch(g);
      }
      mesh = new T.InstancedMesh(model.geometry, build === beacon ? light : model.material, size);
      mesh.name = build.name;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = build !== beacon;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      root.add(mesh);
      pools.set(build, mesh);
    }
    if (mesh) {
      mesh.count = 0;
      mesh.visible = size > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
    return mesh;
  }

  function place(mesh, x, y, z, yaw, sx = 1, sy = 1, sz = 1) {
    pose.position.set(x, y, z);
    pose.rotation.y = yaw;
    pose.scale.set(sx, sy, sz);
    pose.updateMatrix();
    mesh.setMatrixAt(mesh.count++, pose.matrix);
  }

  function step(ferries = [], freighters = [], time = 0) {
    const boats = layer(ferry, ferries.length), ships = layer(freighter, freighters.length);
    const loads = layer(containers, freighters.length);
    const heads = layer(craneHead, cranes.length), arms = layer(jib, cranes.length);
    const hooks = layer(hook, cranes.length), ropes = layer(chain, cranes.length);
    const lamps = layer(beacon, towers.length);
    const pulse = Math.max(0, Math.cos(time * 2.26)) ** 9;
    light.color.setRGB(1, 0.47 + pulse * 0.49, 0.043 + pulse * 0.69);
    for (const tower of towers) place(lamps, tower.x, tower.elevation + 2.351, tower.z, tower.yaw ?? 0);
    for (const boat of ferries) place(boats, boat.x, 0, boat.z, boat.yaw);
    for (const ship of freighters) place(ships, ship.x, 0, ship.z, ship.yaw);

    // Play the same motion in reverse for loading. Lift the actual stack
    // above the deck before retracting the jib toward the warehouse.
    assigned.clear();
    for (const { crane, elevation } of cranes) {
      const ship = freighters.find(s => s.crane === crane);
      const home = crane.yaw ?? 0;
      let yaw = home, reach = 1.072, lift = elevation + 1.642;
      if (ship) {
        assigned.add(ship);
        const t = ship.loading ?? 1;
        const unloading = t < 0.5 ? ship.loaded : !ship.loaded;
        const u = unloading ? t : 1 - t;
        const swing = ease(u / 0.18) * ease((0.635 - u) / 0.209);
        const x = ship.x + Math.sin(ship.yaw) * 0.199, z = ship.z + Math.cos(ship.yaw) * 0.199;
        const angle = Math.atan2(x - crane.x, z - crane.z) - home;
        yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * swing;
        reach += (Math.hypot(x - crane.x, z - crane.z) - reach) * swing;
        lift -= (elevation + 0.778) * ease((u - 0.153) / 0.125) * ease((0.437 - u) / 0.141);
        if (u > 0.296 && u < 0.635) {
          const size = ease((0.635 - u) / 0.134);
          const cx = crane.x + Math.sin(yaw) * reach - Math.sin(ship.yaw) * 0.199 * size;
          const cz = crane.z + Math.cos(yaw) * reach - Math.cos(ship.yaw) * 0.199 * size;
          place(loads, cx, lift - 0.21 - 0.654 * size, cz, ship.yaw, size, size, size);
        } else if (u <= 0.296) place(loads, ship.x, 0, ship.z, ship.yaw);
      }
      const x = crane.x + Math.sin(yaw) * reach, z = crane.z + Math.cos(yaw) * reach;
      place(heads, crane.x, elevation, crane.z, yaw);
      place(arms, crane.x, elevation, crane.z, yaw, 1, 1, reach / 1.072);
      place(ropes, x, elevation + 2.309, z, yaw, 1, elevation + 2.309 - lift);
      place(hooks, x, lift, z, yaw);
    }
    for (const ship of freighters) {
      if (ship.loaded && !assigned.has(ship))
        place(loads, ship.x, 0, ship.z, ship.yaw);
    }
  }

  function sync(town) {
    const items = town.items.filter(o => o.type === 'harbor');
    // Keep the original crane reference used by the ship's assignment.
    cranes = items.filter(o => o.variant === 2).map(crane => ({ crane, elevation: heightAt(town, crane) }));
    towers = items.filter(o => o.variant === 3).map(o => ({ ...o, elevation: heightAt(town, o) }));
    // Include both road widths and approach directions in the dock cache.
    const routes = ferryRoutes(town).map(route => ({
      ...route, start: terminal(town, route.from), end: terminal(town, route.to),
    }));
    const next = JSON.stringify([cranes, routes]);
    if (key !== next) {
      key = next;
      if (fixed) {
        root.remove(fixed);
        fixed.geometry.dispose();
        fixed = null;
      }
      const group = new T.Group();
      for (const { crane, elevation } of cranes) {
        const base = parts.group(group, crane.x, elevation, crane.z);
        base.rotation.y = crane.yaw ?? 0;
        craneBase(base, parts);
      }
      for (const { points, from, to, start, end } of routes) {
        pier(group, from, points[0], points[1], parts, start);
        pier(group, to, points.at(-1), points.at(-2), parts, end);
      }
      if (group.children.length) {
        fixed = batch(group);
        fixed.name = 'docks';
        root.add(fixed);
      }
    }
    step();
  }
  return { sync, step, materials: [light] };
}
