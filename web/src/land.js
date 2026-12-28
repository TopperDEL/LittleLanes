import * as T from 'three';
import { makeModel } from './models.js';

// All static toy parts share a single draw call. Bake transforms, normals and
// paint instead of keeping a mesh and a scene graph node for every window.
const paint = new T.MeshLambertMaterial({ vertexColors: true });
export function batch(root) {
  root.updateMatrixWorld(true);
  let count = 0;
  root.traverse((o) => {
    if (o.isMesh) count += o.geometry.index?.count ?? o.geometry.attributes.position.count;
  });
  const pos = new Float32Array(count * 3),
    color = new Float32Array(count * 3),
    normal = new Float32Array(count * 3);
  const v = new T.Vector3(),
    matrix = new T.Matrix3();
  let at = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const { index, attributes } = o.geometry;
    matrix.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < (index?.count ?? attributes.position.count); i++) {
      const n = index ? index.getX(i) : i;
      v.fromBufferAttribute(attributes.position, n).applyMatrix4(o.matrixWorld).toArray(pos, at);
      v.fromBufferAttribute(attributes.normal, n).applyNormalMatrix(matrix).toArray(normal, at);
      o.material.color.toArray(color, at);
      at += 3;
    }
  });
  const geometry = new T.BufferGeometry();
  for (const [key, data] of Object.entries({ position: pos, normal, color }))
    geometry.setAttribute(key, new T.BufferAttribute(data, 3));
  const result = new T.Mesh(geometry, paint);
  result.castShadow = result.receiveShadow = true;
  return result;
}

function stroke(c, points, width, color, dash = []) {
  c.beginPath();
  for (const p of points) c.lineTo(p.x, p.z);
  c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = color;
  c.lineWidth = width;
  c.setLineDash(dash);
  c.stroke();
}
function oval(c, x, z, w, h, color, angle = 0) {
  c.beginPath();
  c.ellipse(x, z, w, h, angle, 0, Math.PI * 2);
  c.fillStyle = color;
  c.fill();
}
function drawStreets(c, g) {
  // Trace uninterrupted runs for a consistent dash pattern on freehand bends.
  const dict = new Map(g.nodes.map((n) => [n.id, { ...n, ways: [] }]));
  for (const { a, b } of g.edges) {
    dict.get(a).ways.push(dict.get(b));
    dict.get(b).ways.push(dict.get(a));
  }
  const used = new Set(),
    paths = [];
  const key = (a, b) => (a.id < b.id ? a.id + '-' + b.id : b.id + '-' + a.id);
  const nodes = [...dict.values()].sort((a, b) => (a.ways.length === 2) - (b.ways.length === 2));
  for (const start of nodes)
    for (const to of start.ways) {
      const path = [start];
      let a = start,
        b = to;
      while (b && !used.has(key(a, b))) {
        used.add(key(a, b));
        path.push(b);
        if (b.ways.length !== 2) break;
        [a, b] = [b, b.ways.find((n) => n !== a)];
      }
      if (path.length > 1) paths.push(path);
    }
  for (const [width, col] of [
    [2.18, '#726f65'],
    [2.12, '#d3cabc'],
    [1.91, '#f4e7cf'],
    [1.8, '#525e6c'],
    [1.69, '#f7f3e5'],
    [1.62, '#596472'],
  ])
    for (const path of paths) stroke(c, path, width, col);
  for (const path of paths) stroke(c, path, 0.073, '#fff9ec', [0.45, 0.44]);
  for (const n of nodes) {
    if (n.ways.length < 3) continue;
    oval(c, n.x, n.z, 0.8, 0.8, '#596472');
    for (const other of n.ways) {
      if (Math.hypot(n.x - other.x, n.z - other.z) < 3) continue;
      c.save();
      c.translate(n.x, n.z);
      c.rotate(Math.atan2(other.z - n.z, other.x - n.x));
      c.fillStyle = '#596472';
      c.fillRect(0.75, -0.16, 0.85, 0.32);
      c.fillStyle = '#fff9ed';
      for (let i = -3; i <= 3; i++) c.fillRect(1.12, i * 0.208 - 0.057, 0.37, 0.114);
      c.restore();
    }
  }
}

const width = 64,
  depth = 44,
  density = 48;

export function landscape(world) {
  // 8 m x 5.5 m at 0.125 m per unit. Transparent texels leave the camera
  // image untouched. The only other surface is a shadow catcher.
  const canvas = document.createElement('canvas');
  canvas.width = width * density;
  canvas.height = depth * density;
  const c = canvas.getContext('2d', { alpha: true });
  c.scale(density, density);
  c.translate(width / 2, depth / 2);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 2;
  const floor = new T.PlaneGeometry(width, depth).rotateX(-Math.PI / 2);
  const roads = new T.Mesh(
    floor,
    new T.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      alphaTest: 0.01,
      toneMapped: false,
    }),
  );
  const shadows = new T.Mesh(
    floor,
    new T.ShadowMaterial({
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );
  shadows.receiveShadow = true;
  // Render the shadows over both the paint and the physical carpet, below
  // the transparent drawing guides. Neither surface writes to the depth buffer.
  roads.renderOrder = -2;
  shadows.renderOrder = -1;
  roads.visible = shadows.visible = false;
  world.add(roads, shadows);

  const animated = new T.Group();
  world.add(animated);
  const mill = makeModel('windmill');
  const blades = mill.getObjectByName('sails');
  const pivot = blades.position.clone();
  mill.remove(blades);
  blades.position.set(0, 0, 0);
  const rotor = batch(blades);

  let staticMesh,
    streetKey,
    toyKey,
    hasRoads = false,
    roadsVisible = true;
  function setRoadsVisible(visible) {
    roadsVisible = visible;
    roads.visible = hasRoads && roadsVisible;
  }

  function rebuild(town) {
    // Don't upload a new road texture for a toy edit, or re-bake all the
    // houses and trees when only a road changes. Undo uses cloned snapshots.
    const network = JSON.stringify([town.nodes, town.edges]);
    if (network !== streetKey) {
      streetKey = network;
      hasRoads = town.edges.length > 0;
      if (hasRoads) {
        c.clearRect(-width / 2, -depth / 2, width, depth);
        drawStreets(c, town);
        map.needsUpdate = true;
      }
      setRoadsVisible(roadsVisible);
    }
    shadows.visible = town.items.length > 0 || town.cars.length > 0 || hasRoads;
    const items = JSON.stringify(town.items);
    if (items === toyKey) return;
    toyKey = items;
    if (staticMesh) {
      world.remove(staticMesh);
      staticMesh.geometry.dispose();
      staticMesh = null;
    }
    animated.clear();
    if (!town.items.length) return;
    const group = new T.Group();
    for (const item of town.items) {
      const isMill = item.type === 'windmill';
      const o = isMill ? mill.clone() : makeModel(item.type, item.variant);
      o.position.set(item.x, 0, item.z);
      o.rotation.y = item.yaw ?? 0;
      if (isMill) {
        const sails = rotor.clone();
        sails.position.copy(pivot).applyQuaternion(o.quaternion).add(o.position);
        sails.rotation.order = 'YXZ';
        sails.rotation.y = o.rotation.y;
        animated.add(sails);
      }
      group.add(o);
    }
    staticMesh = batch(group);
    world.add(staticMesh);
  }

  function step(dt) {
    for (const sails of animated.children) sails.rotation.z -= dt * 0.53;
  }
  return { rebuild, step, setRoadsVisible };
}
