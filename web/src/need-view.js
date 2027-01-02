import { appearance, addHair, addGlasses } from './appearance.js';
import { workZone } from './work-zone-view.js';
import { delivery } from './house-service.js';
import { successDuration } from './needs.js';
import * as T from 'three';
import { stop } from './depots.js';
import { supplies } from './build-site.js';

const ink = 0x203654, paper = 0xfffcf0, gold = 0xffc42c, blue = 0x155fce, mint = 0x00a28d;
const sides = [-1, 1];
const kinds = { 0: 'fire', 1: 'police', 2: 'aid', 3: 'bins', 4: 'mail', 5: 'bus', 9: 'ice', 12: 'bricks' };

// Chunky raised pictograms. Baked vertex colours stay readable in evening mode.
function bubble(g, kind, { box, round, leaves }) {
  const disc = (color, radius, z, y = 0, x = 0) => {
    round(g, color, x, y, z, radius, 0.043, 1, 24).rotation.x = Math.PI / 2;
  };
  function line(color, x1, y1, x2, y2, width, z) {
    box(g, color, (x1 + x2) / 2, (y1 + y2) / 2, z, Math.hypot(x1 - x2, y1 - y2) + width * 0.4,
      width, 0.056, 0.027).rotation.z = Math.atan2(y2 - y1, x2 - x1);
  }
  disc(ink, 0.685, 0);
  disc(kind === 'done' ? 0x099775 : paper, 0.617, 0.032);
  if (kind === 'done') {
    line(paper, -0.365, -0.018, -0.101, -0.269, 0.166, 0.091);
    line(paper, -0.12, -0.267, 0.352, 0.259, 0.166, 0.094);
    return;
  }
  for (const [x, y, r] of [[-0.234, -0.764, 0.119], [-0.104, -0.945, 0.079]]) {
    disc(ink, r, 0, y, x);
    disc(paper, r * 0.68, 0.037, y, x);
  }
  switch (kind) {
    case 'fire': {
      const red = 0xee3824;
      leaves(g, red, 0, -0.113, 0.092, 0.753, 0.668, 0.099, 1);
      round(g, red, -0.089, 0.219, 0.093, 0.227, 0.6, 0.014, 8).rotation.z = 0.34;
      round(g, red, 0.205, 0.095, 0.095, 0.161, 0.441, 0.014, 8).rotation.z = -0.392;
      leaves(g, gold, 0, -0.213, 0.351, 0.42, 0.376, 0.09, 1);
      round(g, gold, 0.008, -0.052, 0.343, 0.16, 0.457, 0.011, 8).rotation.z = -0.27;
      break;
    }
    case 'police':
      box(g, blue, 0, 0.104, 0.097, 0.748, 0.555, 0.085, 0.042);
      for (const s of sides)
        box(g, blue, 0.133 * s, -0.241, 0.091, 0.456, 0.219, 0.072).rotation.z = s * 0.557;
      for (const angle of [0, Math.PI / 4])
        box(g, gold, 0, 0.056, angle ? 0.158 : 0.154, 0.39, 0.39, 0.044).rotation.z = angle;
      disc(blue, 0.095, 0.19, 0.056);
      break;
    case 'aid':
      for (const side of sides)
        box(g, mint, 0, 0, 0.093, side < 0 ? 0.86 : 0.306, side < 0 ? 0.306 : 0.86, 0.073, 0.034);
      break;
    case 'bins':
      box(g, ink, 0, -0.068, 0.095, 0.565, 0.619, 0.068, 0.029);
      for (const s of sides) {
        disc(ink, 0.067, 0.087, -0.384, 0.182 * s);
        box(g, 0x82e0aa, 0.099 * s, -0.087, 0.153, 0.068, 0.352, 0.063);
      }
      box(g, 0x1b9965, 0, 0.337, 0.133, 0.302, 0.184, 0.068);
      box(g, 0x1b9965, 0, 0.259, 0.17, 0.736, 0.138, 0.066, 0.025);
      break;
    case 'mail':
      box(g, gold, 0, 0, 0.123, 0.916, 0.619, 0.096, 0.045);
      for (const s of sides) line(ink, 0, -0.075, 0.407 * s, 0.229, 0.087, 0.196);
      break;
    case 'bus':
      for (const s of sides) box(g, ink, 0.225 * s, -0.322, 0.099, 0.133, 0.205, 0.092, 0.034);
      box(g, gold, 0, 0.038, 0.139, 0.687, 0.718, 0.104, 0.048);
      box(g, ink, 0, 0.073, 0.203, 0.555, 0.304, 0.044, 0.018);
      box(g, ink, 0, 0.311, 0.203, 0.312, 0.062, 0.034);
      for (const s of sides) disc(ink, 0.062, 0.203, -0.197, 0.218 * s);
      break;
    case 'ice':
      round(g, 0xbf6326, 0, -0.221, 0.106, 0.219, 0.516, 0.088, 10).rotation.z = Math.PI;
      disc(0xf5548b, 0.281, 0.322, 0.19);
      disc(0xffacd0, 0.074, 0.372, 0.286, -0.094);
      break;
    case 'bricks':
      for (let i = 0; i < 3; i++)
        for (const s of sides)
          box(g, i === 1 ? 0xe57529 : 0xc34628, 0.194 * s + (i === 1 ? 0.087 : -0.052),
            (i - 1) * 0.244, 0.099, 0.351, 0.204, 0.087, 0.023);
      break;
  }
}

function roadside(g, variant, kit, seed) {
  // The models from old saves can briefly reappear as sidewalk vignettes.
  if (variant !== 9) {
    if (variant === 12) supplies(g, variant, kit);
    else stop(g, variant, kit, seed);
    g.scale.setScalar(0.73);
    return;
  }
  const { box, round, leaves } = kit;
  const look = appearance(seed);
  for (const s of sides) {
    box(g, ink, s * 0.083, 0.099, 0, 0.106, 0.197, 0.142);
    box(g, paper, s * 0.083, 0.047, 0.031, 0.128, 0.094, 0.205);
    const y = s < 0 ? 0.3 : 0.474;
    round(g, look.shirt, s * 0.213, y, 0, 0.068, 0.249).rotation.z = -0.7;
    leaves(g, look.skin, s * 0.305, 2 * y - 0.383, 0, 0.139, 0.16, 0.146, 1);
  }
  round(g, look.shirt, 0, 0.313, 0, 0.178, 0.338, 0.8);
  leaves(g, look.skin, 0, 0.628, 0, 0.443, 0.46, 0.43, 1);
  for (const s of sides) leaves(g, ink, s * 0.08, 0.629, 0.19, 0.053, 0.061, 0.044);
  round(g, look.accent, 0, 0.271, 0, 0.174, 0.06, 0.98);
  const cap = look.index % 3 === 0;
  addHair(g, kit, look, 0, 0.628, 0, 0.443, 0.46, 0.43, cap);
  addGlasses(g, kit, look, 0, 0.629, 0.218, 0.443);
  if (cap) {
    round(g, look.accent, 0, 0.797, 0, 0.228, 0.18, 0.656);
    round(g, look.accent, 0, 0.719, 0.139, 0.209, 0.041);
  }
}

// Face each eye even in a rotated XR space. Only the marker turns, the
// figures and objects at the kerb always face their own stretch of road.
const translation = new T.Vector3(), rotation = new T.Quaternion(), scale = new T.Vector3();
function faceViewer(renderer, scene, camera) {
  translation.setFromMatrixPosition(this.matrixWorld);
  scale.setFromMatrixScale(this.matrixWorld);
  rotation.setFromRotationMatrix(camera.matrixWorld);
  this.matrixWorld.compose(translation, rotation, scale);
}

export function needView(world, batch, parts) {
  const paperPaint = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const toyPaint = new T.MeshLambertMaterial({ vertexColors: true });
  // At most three neighbourhood requests can expire together. Register the
  // separate fade materials up front so XR room occlusion still applies.
  const fades = Array.from({ length: 3 }, () =>
    [paperPaint, toyPaint].map(paint => Object.assign(paint.clone(), { transparent: true })));
  const templates = new Map(), active = new Map(), residents = new WeakMap();
  let nextResident = 56;
  function figure(job) {
    // A repeat request at the same address may be from another person.
    // Preserve the actor when a preview temporarily hides the streets.
    if (!residents.has(job)) residents.set(job, nextResident++);
    const group = new T.Group();
    roadside(group, job.variant, parts, residents.get(job));
    return batch(group).geometry;
  }
  function geometry(kind, curbVariant) {
    const key = curbVariant == null ? kind : 'prop-' + kind;
    if (!templates.has(key)) {
      const group = new T.Group();
      if (curbVariant == null) bubble(group, kind, parts);
      else if (curbVariant === 1) workZone(group, parts);
      else roadside(group, curbVariant, parts);
      templates.set(key, batch(group).geometry);
    }
    return templates.get(key);
  }

  function create(job, kind) {
    const sign = new T.Mesh(geometry(kind), paperPaint);
    sign.name = 'need-' + kind;
    sign.onBeforeRender = faceViewer;
    world.add(sign);
    let prop;
    const customer = job.curb && (kind === 'bus' || kind === 'ice');
    if (job.curb) {
      prop = new T.Mesh(customer ? figure(job) : geometry(kind, job.variant), toyPaint);
      prop.name = kind === 'police' ? 'roadworks' : 'curb-' + kind;
      prop.castShadow = prop.receiveShadow = true;
      world.add(prop);
    }
    return { sign, prop, customer, kind, age: 0, reward: null };
  }

  function remove(entry, key) {
    entry.sign.removeFromParent();
    entry.prop?.removeFromParent();
    if (entry.customer) entry.prop.geometry.dispose();
    active.delete(key);
  }

  function step(dt, stops) {
    const delta = Number.isFinite(dt) && dt > 0 ? dt : 0;
    for (const [key, entry] of active) {
      const job = stops?.get(key);
      if (job?.need !== true || delivery(job) || kinds[job.variant] !== entry.kind || !!job.curb !== !!entry.prop ||
          (entry.reward != null && !job.served)) remove(entry, key);
    }
    if (!stops) return;
    let fading = 0;
    for (const [key, job] of stops) {
      const kind = kinds[job.variant];
      if (job.need !== true || !kind || delivery(job)) continue;
      let entry = active.get(key);
      if (!entry) {
        entry = create(job, kind);
        active.set(key, entry);
      }
      const { sign, prop } = entry;
      entry.age = job.age ?? entry.age + delta;
      const wave = 0.066 * Math.sin(entry.age * 3.2 + job.x + job.z);
      let rise = wave, size = 1 + 0.12 * Math.sin(Math.min(1, entry.age / 0.45) * Math.PI);
      if (job.served) {
        if (entry.reward == null) {
          entry.reward = 0;
          sign.name = 'need-done';
          sign.geometry = geometry('done');
        }
        entry.reward = job.servedFor ?? entry.reward + delta;
        const t = Math.min(1, entry.reward / successDuration);
        rise = 0.55 * t;
        size = Math.min(1, (1 - t) * 3.5) * (1 + 0.22 * Math.sin(Math.min(1, t * 3) * Math.PI));
      }
      const fade = !job.served && job.remaining < 1 ? fades[fading++] : null;
      const alpha = fade ? T.MathUtils.smoothstep(job.remaining, 0, 1) : 1;
      sign.material = fade?.[0] ?? paperPaint;
      sign.material.opacity = alpha;
      const site = job.zone ?? job;
      sign.position.set(site.x, (job.y ?? 0) + (prop ? 2.47 : 1.3) + rise, site.z);
      sign.visible = size > 0.001 && alpha > 0;
      sign.scale.setScalar(size);
      if (prop) {
        prop.material = fade?.[1] ?? toyPaint;
        prop.material.opacity = alpha;
        prop.castShadow = alpha > 0.5;
        prop.visible = !job.served && alpha > 0 && (kind !== 'police' || !!job.zone);
        prop.position.set(site.x, job.y ?? 0, site.z);
        prop.rotation.y = site.yaw ?? 0;
      }
    }
  }

  return { step, materials: [paperPaint, toyPaint, ...fades.flat()] };
}
