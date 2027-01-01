import * as T from 'three';
import { seasonAt, seasonProgress, snowCover } from './seasons.js';
import { heightAt } from './terrain.js';

const bark = 0x743f32;
const evergreen = v => v === 1 || v === 4;
const centre = v => v === 2 ? 1.33 : 1.13;
const colours = hex => hex.map(c => new T.Color(c));
const green = colours([0x8dd942, 0, 0x54c765, 0xbcdc44]);
const amber = colours([0xff9623, 0, 0xffcb37, 0xee5322]);
const litter = colours([0xffc333, 0xe94e24, 0xec8221, 0xd25229]);
const ease = t => T.MathUtils.smoothstep(t, 0, 1);

function crown(g, { leaves }, main = 0xdedbd8, light = 0xffffff) {
  leaves(g, main, 0, 0, 0, 1.14, 1.16, 1.1, 1).rotation.y = 0.4;
  leaves(g, light, -0.27, 0.14, 0.12, 0.7, 0.83, 0.84, 1);
  leaves(g, main, 0.31, -0.18, 0.06, 0.62, 0.68, 0.68, 1);
}

const tiers = Array.from({ length: 3 }, (_, i) => ({
  y: 0.82 + i * 0.36, r: 0.585 - i * 0.105, yaw: 0.3 * i,
}));

function snowCap(g, { round }) {
  round(g, 0xf6fdff, 0, 0, 0, 1, 1, 0.04, 8);
}

// Keep a recognisable, season-independent silhouette in the tray and placement ghost.
export function tree(g, variant, kit) {
  const v = variant % 5;
  kit.round(g, bark, 0, 0.44, 0, 0.117, 0.88, 0.7, 7);
  if (evergreen(v)) {
    const shades = v === 1 ? [0x137856, 0x15935b, 0x39ac59] : [0x186c61, 0x188467, 0x33a578];
    tiers.forEach(({ y, r, yaw }, i) => {
      kit.round(g, shades[i], 0, y, 0, r, 0.87, 0.04, 8).rotation.y = yaw;
    });
    return;
  }
  const palette = v === 3 ? [0xf8a827, 0xffd341] : v === 2 ? [0x35a452, 0x65c44a] : [0x77bd35, 0x9bd941];
  crown(kit.group(g, 0, centre(v), 0), kit, ...palette);
}

// Both the woody skeleton and the spring buds use the very same branch tips.
const tips = Array.from({ length: 6 }, (_, i) => ({
  a: i * 2.4, r: i === 5 ? 0 : 0.43 - i * 0.032, h: 0.98 + i * 0.108,
}));

function branches(g, { round, group }) {
  round(g, bark, 0, 0.76, 0, 0.117, 1.52, 0.17, 7);
  for (const { a, r, h } of tips) {
    if (!r) continue;
    const b = group(g, 0, h - 0.42, 0);
    b.rotation.y = a;
    round(b, bark, 0, 0.21, r / 2, 0.059, Math.hypot(0.42, r), 0.32, 6).rotation.x = Math.atan2(r, 0.42);
    round(b, bark, 0, 0.31, r * 0.53, 0.031, 0.23, 0.46, 5).rotation.z = 0.57;
  }
}

function blossom(g, { leaves }) {
  for (let i = 0; i < 5; i++) {
    const a = i * 2 * Math.PI / 5;
    leaves(g, i % 2 ? 0xff9fc2 : 0xffdfdf, 0.078 * Math.cos(a), 0, 0.078 * Math.sin(a), 0.136, 0.11, 0.136);
  }
  leaves(g, 0xffbb33, 0, 0.048, 0, 0.118, 0.097, 0.118);
}

function leaf(g, { leaves }) {
  leaves(g, 0xffffff, 0, 0, 0, 0.134, 0.046, 0.232);
}

export function seasonalTrees(world, batch, parts) {
  const layers = new Map(), pose = new T.Object3D(), tint = new T.Color();
  // Some layers first appear minutes into a tour. Keep the paint local so
  // they cannot inherit the XR camera's depth uniforms in the desktop tour.
  const paint = new T.MeshLambertMaterial({ vertexColors: true });
  let trees = [], firs = [], wood, key, time = 0, previous;

  // Only the small instance buffers change each season, never the static town.
  function layer(name, model, size) {
    let mesh = layers.get(name);
    if (size && (!mesh || mesh.instanceMatrix.count < size)) {
      let source = mesh;
      if (mesh) {
        mesh.removeFromParent();
        mesh.dispose();
      } else {
        const g = new T.Group();
        model(g, parts);
        source = batch(g);
      }
      mesh = new T.InstancedMesh(source.geometry, paint, size);
      mesh.name = 'tree-' + name;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = model !== leaf;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      world.add(mesh);
      layers.set(name, mesh);
    }
    if (mesh) mesh.count = 0;
    return mesh;
  }

  function put(mesh, x, y, z, yaw, scale, color, tilt = 0, height = scale) {
    pose.position.set(x, y, z);
    pose.rotation.set(tilt, yaw, 0, 'YXZ');
    pose.scale.set(scale, height, scale);
    pose.updateMatrix();
    if (color) mesh.setColorAt(mesh.count, color);
    mesh.setMatrixAt(mesh.count++, pose.matrix);
  }

  function step(elapsed) {
    time = elapsed;
    const season = seasonAt(time), p = seasonProgress(time);
    const autumn = season === 'autumn', spring = season === 'spring';
    // The full summer crown and the snow-covered winter forest stand still.
    const snow = snowCover(time);
    const frame = season === 'summer' || (season === 'winter' && snow === 1) ? season : time;
    if (frame === previous) return;
    previous = frame;
    const caps = layer('snow', snowCap, snow ? firs.length * tiers.length : 0);
    // Each cap grows down from the tip of its own tier.
    if (snow) for (const o of firs) for (const tier of tiers) {
      const top = o.y + tier.y + 0.435 + 0.05 * snow, height = 0.79 * snow;
      put(caps, o.x, top - height / 2, o.z, o.yaw + tier.yaw, tier.r * (0.04 + 0.88 * snow), null, 0, height);
    }
    const crowns = layer('crowns', crown, season === 'winter' ? 0 : trees.length);
    const buds = layer('blossoms', blossom, spring ? trees.length * tips.length : 0);
    const count = Math.min(11, Math.floor(600 / Math.max(1, trees.length)));
    const leaves = layer('leaves', leaf, autumn ? trees.length * count : 0);
    if (season !== 'winter') for (const { x, y, z, yaw, v, seed } of trees) {
      const t = p - seed * 0.1, h = centre(v);
      const size = autumn ? 1 - ease((t - 0.25) / 0.58) : spring ? ease((t - 0.13) / 0.68) : 1;
      tint.copy(green[v]);
      if (autumn) tint.lerp(amber[v], ease(t / 0.36));
      if (size > 0) put(crowns, x, y + h, z, yaw, size, tint);
      if (spring) {
        const bloom = ease(t / 0.22) * (1 - ease((t - 0.41) / 0.25));
        if (bloom > 0) for (const tip of tips) {
          const a = yaw + tip.a;
          put(buds, x + Math.sin(a) * tip.r, y + tip.h * h / 1.13, z + Math.cos(a) * tip.r, a, bloom, null, 0.63);
        }
      }
      if (!autumn) continue;
      // Stagger the release across the canopy. Each leaf spirals down,
      // rests at the foot of its tree and disappears before the first snow.
      for (let i = 0; i < count; i++) {
        const start = 0.78 * (i + seed) / count, fall = (t - start) / 0.104;
        if (fall < 0) continue;
        const u = Math.min(1, fall), a = yaw + i * 2.4 + seed * 6 + Math.sin(8 * u) * 0.46;
        const r = 0.43 * (1 - ease((start - 0.25) / 0.58)) * (1 - u) + (0.32 + i % 4 * 0.114) * u;
        const altitude = (h + 0.13 * Math.cos(i)) * (1 - u) + 0.026 * u;
        put(leaves, x + r * Math.sin(a), y + altitude, z + r * Math.cos(a), a + u * 5,
          ease(fall * 6) * ease((1 - p) / 0.12), litter[i % litter.length], (1 - u) * Math.sin(13 * u));
      }
    }
    for (const mesh of layers.values()) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  function sync(town) {
    const items = town.items.filter(o => o.type === 'tree').map(o => ({ ...o, y: heightAt(town, o) }));
    const next = JSON.stringify(items);
    if (next === key) return;
    key = next;
    if (wood) {
      wood.removeFromParent();
      wood.geometry.dispose();
    }
    const root = new T.Group();
    trees = [];
    firs = [];
    for (const { x, y, z, yaw = 0, variant: v = 0 } of items) {
      const g = parts.group(root, x, y, z);
      g.rotation.y = yaw;
      if (evergreen(v)) {
        tree(g, v, parts);
        firs.push({ x, y, z, yaw });
      } else {
        branches(g, parts);
        g.scale.y = centre(v) / 1.13;
        trees.push({ x, y, z, yaw, v, seed: Math.abs(Math.sin(x * 13 + z * 7)) });
      }
    }
    wood = items.length ? batch(root) : null;
    if (wood) {
      wood.name = 'tree-wood';
      wood.material = paint;
      world.add(wood);
    }
    previous = undefined;
    step(time);
  }
  return { sync, step, materials: [paint] };
}
