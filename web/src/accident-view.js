import * as T from 'three';

// Fold back the panel facing the impact, with a raised lip at the crease.
// The motor pool shares its geometry, so only deform private copies.
function dent(mesh, x, z) {
  const clean = mesh.geometry;
  const bent = mesh.geometry = clean.clone();
  const { position: p, color } = bent.attributes;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), y = p.getY(i), v = p.getZ(i);
    const depth = u * x + v * z, side = u * z - v * x;
    const edge = T.MathUtils.smoothstep(depth, x ? 0.18 : 0.31, x ? 0.26 : 0.52);
    const panel = T.MathUtils.smoothstep(y, 0.08, 0.14) * (1 - T.MathUtils.smoothstep(y, 0.34, 0.49));
    const crease = edge * panel * (1 - T.MathUtils.smoothstep(Math.abs(side - 0.085), 0.08, x ? 0.63 : 0.39));
    if (!crease) continue;
    const push = crease * (x ? 0.085 : 0.117);
    p.setXYZ(i, u - x * push, y + crease * (y - 0.18) * 0.51, v - z * push);
    const shade = 1 - crease * 0.55;
    color.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade, color.getZ(i) * shade);
  }
  bent.computeVertexNormals();
  return () => {
    mesh.geometry = clean;
    bent.dispose();
  };
}

// A small comic burst at the point where the second car's nose touched.
function sparks(batch, { box }) {
  const g = new T.Group();
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5;
    const ray = new T.Group();
    ray.rotation.y = angle;
    ray.rotation.order = 'YXZ';
    ray.rotation.x = i % 2 ? -0.75 : -0.22;
    g.add(ray);
    box(ray, 0xff7b14, 0, 0, 0.39, 0.072, 0.072, 0.294, 0.028);
    box(ray, 0xffeb39, 0, 0, 0.33, 0.086, 0.086, 0.245, 0.035);
  }
  return batch(g);
}

export function accidentView(world, batch, parts) {
  let active, flash;
  const fixes = new Map();
  return (scene, vehicles, liftedCar) => {
    const hit = scene?.stopped ? scene : null;
    if (active && active !== hit) {
      for (const fix of fixes.values()) fix();
      fixes.clear();
      flash.visible = false;
      active = null;
    }
    if (!hit) return;
    const { first, second, age } = hit;
    const a = first.pose, b = second.pose;
    if (!active) {
      active = hit;
      const side = Math.sign(Math.sin(a.yaw - b.yaw));
      fixes.set(a, hit.kind === 'red' ? dent(vehicles.get(a), side, 0) : dent(vehicles.get(a), 0, -1));
      fixes.set(b, dent(vehicles.get(b), 0, 1));
      if (!flash) {
        flash = sparks(batch, parts);
        flash.name = 'fender-bender';
        flash.castShadow = false;
        world.add(flash);
      }
    }
    if (hit.repaired) for (const car of hit.repaired) {
      fixes.get(car)?.();
      fixes.delete(car);
    }
    flash.visible = age < 0.7 && a.id !== liftedCar && b.id !== liftedCar;
    if (flash.visible) {
      flash.position.set(b.x + second.front * Math.sin(b.yaw), 0.42 + 0.54 * age, b.z + second.front * Math.cos(b.yaw));
      flash.scale.setScalar((0.24 + 0.84 * Math.sin(Math.PI * age / 0.7)) * (1 - T.MathUtils.smoothstep(age, 0.45, 0.7)));
    }
  };
}
