import * as T from 'three';
import { garlands } from './garlands.js';

// Use one translucent mesh for the pools of warm light. Cost is independent
// of the number of real lights supported by a headset.
function pools(items, material) {
  const pos = [], color = [], faces = [];
  function pool(x, z, radius) {
    const center = pos.length / 3;
    pos.push(x, 0.017, z);
    color.push(1, 0.55, 0.12, 0.66);
    const n = 16;
    for (let ring = 0; ring < 2; ring++) {
      const r = radius * (ring ? 1 : 0.44);
      for (let i = 0; i < n; i++) {
        const a = i * Math.PI * 2 / n;
        pos.push(x + Math.sin(a) * r, 0.017, z + Math.cos(a) * r);
        color.push(1, 0.41, 0.08, ring ? 0 : 0.29);
        const k = center + 1 + i, j = center + 1 + (i + 1) % n;
        if (!ring) faces.push(center, k, j);
        else faces.push(k, k + n, j, j, k + n, j + n);
      }
    }
  }
  for (const item of items) {
    if (item.type === 'nightMarket') pool(item.x, item.z, 2.45);
    if (item.type === 'lightPost' || item.type === 'fairLight') pool(item.x, item.z, 1.65);
  }
  for (const [a, b] of garlands(items).values()) {
    if (b) pool((a.x + b.x) / 2, (a.z + b.z) / 2, 1.6);
  }
  if (!pos.length) return;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(color, 4));
  geometry.setIndex(faces);
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'pools';
  mesh.renderOrder = 2;
  return mesh;
}

export function eveningLight(world, sun, roadPaint, batch) {
  const lamps = new T.MeshBasicMaterial({ vertexColors: true });
  const windows = new T.MeshLambertMaterial({ vertexColors: true });
  const reflection = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
  const skyLight = world.children.find(o => o.isHemisphereLight);
  const day = {
    sun: sun.color.clone(), power: sun.intensity, sky: skyLight?.color.clone(),
    ground: skyLight?.groundColor.clone(), ambient: skyLight?.intensity,
  };
  const lighting = new T.Group();
  world.add(lighting);
  let evening = false;

  function setEvening(active) {
    evening = !!active;
    sun.color.copy(day.sun);
    sun.intensity = day.power * (evening ? 0.56 : 1);
    if (evening) sun.color.setHex(0xffac82);
    if (skyLight) {
      skyLight.color.copy(day.sky);
      skyLight.groundColor.copy(day.ground);
      skyLight.intensity = day.ambient * (evening ? 0.64 : 1);
      if (evening) {
        skyLight.color.setHex(0x99acff);
        skyLight.groundColor.setHex(0xb68bcd);
      }
    }
    roadPaint.color.setHex(evening ? 0xb5bde6 : 0xffffff);
    lamps.color.setScalar(evening ? 1.65 : 0.88);
    windows.emissive.setHex(evening ? 0xffc460 : 0);
    reflection.visible = evening;
  }

  // Extract tagged parts from the static toy batch. Keep their transformed
  // positions and their original paints, including on rotated buildings.
  function rebuild(root, items) {
    for (const mesh of lighting.children) mesh.geometry.dispose();
    lighting.clear();
    const bulbs = [], panes = [];
    root.traverse(o => {
      if (o.userData.lit) bulbs.push(o);
      if (o.userData.window) panes.push(o);
    });
    function collect(parts, name, material) {
      if (!parts.length) return;
      const group = new T.Group();
      for (const part of parts) group.attach(part);
      const mesh = batch(group);
      mesh.name = name;
      mesh.material = material;
      mesh.castShadow = mesh.receiveShadow = material === windows;
      lighting.add(mesh);
    }
    collect(bulbs, 'lanterns', lamps);
    collect(panes, 'windows', windows);
    const glow = pools(items, reflection);
    if (glow) lighting.add(glow);
  }
  return { setEvening, rebuild, materials: [lamps, windows, reflection] };
}
