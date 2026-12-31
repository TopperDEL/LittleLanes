import * as T from 'three';
import { makeModel } from './models.js';
import { LANE_WIDTH as lane, distance, profile, roadWidth } from './map.js';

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

// Split at junctions, changes in road width, and changes of direction.
// A run always follows the permitted direction on one-way sections, even
// when drawn as many small edges with alternating endpoint order.
function streetRuns(g) {
  const nodes = new Map(g.nodes.map((n) => [n.id, { ...n, ways: [] }]));
  const edges = g.edges.map((edge) => {
    let a = nodes.get(edge.a),
      b = nodes.get(edge.b);
    const { lanes, direction } = profile(edge);
    if (direction === 'reverse') [a, b] = [b, a];
    const twoWay = direction === 'both';
    const way = { a, b, count: lanes * (twoWay ? 2 : 1), width: roadWidth(edge), twoWay };
    a.ways.push(way);
    b.ways.push(way);
    return way;
  });
  for (const n of nodes.values()) {
    const [u, v] = n.ways;
    n.through =
      n.ways.length === 2 &&
      u.count === v.count &&
      u.twoWay === v.twoWay &&
      (u.twoWay || (u.a === n) !== (v.a === n));
    n.clearance =
      n.ways.length < 2 || n.through ? 0 : Math.max(...n.ways.map((w) => (w.count * lane) / 2)) + 0.15;
  }
  const runs = [];
  function walk(start, edge) {
    if (edge.used) return;
    const points = [start],
      first = edge;
    let n = start;
    while (!edge.used) {
      edge.used = true;
      n = edge.a === n ? edge.b : edge.a;
      points.push(n);
      if (!n.through) break;
      edge = n.ways[0] === edge ? n.ways[1] : n.ways[0];
    }
    if (!first.twoWay && first.b === start) points.reverse();
    runs.push({ points, count: first.count, width: first.width, twoWay: first.twoWay });
  }
  for (const n of nodes.values()) if (!n.through) for (const edge of n.ways) walk(n, edge);
  for (const edge of edges) walk(edge.a, edge); // closed loops
  return runs;
}

// Distances along the whole bend keep dashes and arrows continuous across
// short freehand segments. Use a bounded miter to offset each lane separator.
function line(points) {
  const lengths = [0],
    angles = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    lengths.push(lengths[i - 1] + distance(a, b));
    angles.push(Math.atan2(b.z - a.z, b.x - a.x));
  }
  const loop = points[0] === points.at(-1);
  function at(s) {
    let i = 1;
    while (i < points.length - 1 && lengths[i] < s) i++;
    const a = points[i - 1],
      angle = angles[i - 1],
      d = s - lengths[i - 1];
    return { x: a.x + d * Math.cos(angle), z: a.z + d * Math.sin(angle), angle };
  }
  function offset(i, d) {
    const before = angles[i - 1] ?? (loop ? angles.at(-1) : angles[0]);
    const after = angles[i] ?? (loop ? angles[0] : angles.at(-1));
    const k = d / Math.max(1.48, 1 + Math.cos(after - before));
    return {
      x: points[i].x - k * (Math.sin(before) + Math.sin(after)),
      z: points[i].z + k * (Math.cos(before) + Math.cos(after)),
    };
  }
  return { at, offset, lengths, total: lengths.at(-1) };
}

function arrow(c, x, z, angle, count, size) {
  c.save();
  c.translate(x, z);
  c.rotate(angle);
  c.fillStyle = '#fffcde';
  for (let i = 0; i < count; i++) {
    const center = lane * (i - (count - 1) / 2);
    c.beginPath();
    c.moveTo(0.49 * size, center);
    c.lineTo(0.015 * size, center - 0.282 * size);
    c.lineTo(0.015 * size, center - 0.102 * size);
    c.lineTo(-0.45 * size, center - 0.102 * size);
    c.lineTo(-0.45 * size, center + 0.102 * size);
    c.lineTo(0.015 * size, center + 0.102 * size);
    c.lineTo(0.015 * size, center + 0.282 * size);
    c.closePath();
    c.fill();
  }
  c.restore();
}

function markings(c, { points, count, twoWay }) {
  const { at, offset, lengths, total } = line(points);
  const a = points[0],
    b = points.at(-1);
  let start = a.clearance,
    end = total - b.clearance;
  function crossing(s) {
    const p = at(s);
    c.save();
    c.translate(p.x, p.z);
    c.rotate(p.angle);
    c.fillStyle = '#fff9ed';
    const bars = count * 4 - 1;
    for (let i = 0; i < bars; i++) c.fillRect(-0.185, (i - (bars - 1) / 2) * 0.21 - 0.058, 0.37, 0.116);
    c.restore();
  }
  if (end - start > 3.1) {
    if (a.ways.length > 2) {
      crossing(start + 0.29);
      start += 0.65;
    }
    if (b.ways.length > 2) {
      crossing(end - 0.29);
      end -= 0.65;
    }
  }
  // An isolated short one-way link still needs a cue even if the junctions
  // consume the whole length. Reserve the middle for a compact arrow.
  if (!twoWay && end - start < 1) {
    start = Math.min(start, total * 0.24);
    end = Math.max(end, total * 0.76);
  }
  if (end <= start) return;
  for (let i = 1; i < count; i++) {
    const d = lane * (i - count / 2);
    const center = twoWay && d === 0;
    const path = [];
    function cut(s) {
      const p = at(s);
      return { x: p.x - d * Math.sin(p.angle), z: p.z + d * Math.cos(p.angle) };
    }
    path.push(start === 0 ? offset(0, d) : cut(start));
    for (let j = 1; j < points.length - 1; j++) {
      if (lengths[j] > start && lengths[j] < end) path.push(offset(j, d));
    }
    path.push(end === total ? offset(points.length - 1, d) : cut(end));
    if (center && count > 2) stroke(c, path, 0.105, '#ffdc76');
    else stroke(c, path, center ? 0.081 : 0.064, '#fff9ec', [0.45, 0.44]);
  }
  if (!twoWay) {
    const length = end - start,
      n = Math.max(1, Math.round(length / 3.95));
    for (let i = 0; i < n; i++) {
      const s = start + ((i + 0.5) * length) / n;
      const p = at(s);
      // Average the local tangent across the arrow, not the whole road.
      const prev = at(Math.max(start, s - 0.34)),
        next = at(Math.min(end, s + 0.34));
      arrow(c, p.x, p.z, Math.atan2(next.z - prev.z, next.x - prev.x), count, Math.min(1, length * 0.88));
    }
  }
}

function drawStreets(c, g) {
  const runs = streetRuns(g);
  // Paint the entire network one layer at a time so intersecting streets
  // open into one another regardless of their individual lane counts.
  for (const [extra, color] of [
    [null, '#726f65'],
    [0.44, '#e1d7c6'],
    [0.22, '#f4e7cf'],
    [0.12, '#525e6c'],
    [0.026, '#f7f3e5'],
    [-0.093, '#596472'],
  ]) {
    for (const run of runs)
      stroke(c, run.points, extra === null ? run.width : run.count * lane + extra, color);
  }
  for (const run of runs) markings(c, run);
}

// Size the GPU texture to the streets, independent of the tracking area.
// Cap both individual dimensions and the combined texel budget on Quest.
function redraw(roads, town) {
  const map = roads.material.map,
    canvas = map.image;
  const margin = 0.1 + Math.max(...town.edges.map(roadWidth)) / 2;
  const xs = town.nodes.map((n) => n.x),
    zs = town.nodes.map((n) => n.z);
  const x0 = Math.floor(Math.min(...xs) - margin),
    z0 = Math.floor(Math.min(...zs) - margin);
  const width = Math.ceil(Math.max(...xs) + margin) - x0,
    depth = Math.ceil(Math.max(...zs) + margin) - z0;
  const density = Math.min(112, 4096 / width, 4096 / depth, Math.sqrt(9e6 / (width * depth)));
  const w = Math.min(4096, Math.ceil(width * density)),
    h = Math.min(4096, Math.ceil(depth * density));
  if (canvas.width !== w || canvas.height !== h) {
    map.dispose();
    canvas.width = w;
    canvas.height = h;
  }
  const c = canvas.getContext('2d', { alpha: true });
  c.setTransform(w / width, 0, 0, h / depth, (-x0 * w) / width, (-z0 * h) / depth);
  c.clearRect(x0, z0, width, depth);
  drawStreets(c, town);
  roads.scale.set(width, 1, depth);
  roads.position.set(x0 + width / 2, 0, z0 + depth / 2);
  map.needsUpdate = true;
}

export function landscape(world, sun) {
  const map = new T.CanvasTexture(document.createElement('canvas'));
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  map.minFilter = T.LinearMipmapLinearFilter;
  const floor = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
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
  const sunlight = sun.position.clone().sub(sun.target.position).normalize();
  const normalBias = sun.shadow.normalBias;

  function resizeShadows() {
    // The light and target inherit the room transform, but Three's shadow
    // camera and its normal offset use metres. Recompute from local lengths
    // each time so repeated changes of scale do not accumulate drift.
    const radius = Math.hypot(shadows.scale.x / 2, shadows.scale.z / 2, 3.4);
    sun.target.position.copy(shadows.position);
    sun.position.copy(shadows.position).addScaledVector(sunlight, 2 * radius);
    const r = radius * world.scale.x;
    const { camera } = sun.shadow;
    Object.assign(camera, { left: -r, right: r, top: r, bottom: -r, near: r, far: 3 * r });
    camera.updateProjectionMatrix();
    sun.shadow.normalBias = normalBias * world.scale.x;
    sun.shadow.needsUpdate = true;
  }

  function fitShadows(town) {
    // Roads include every driveable point. Include freestanding toys too,
    // leaving room for the widest lane and the shadow of a windmill.
    const points = [...town.nodes, ...town.items];
    shadows.visible = points.length > 0;
    if (!points.length) points.push({ x: 0, z: 0 });
    const xs = points.map((p) => p.x),
      zs = points.map((p) => p.z);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs);
    const z0 = Math.min(...zs),
      z1 = Math.max(...zs);
    shadows.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    shadows.scale.set(x1 - x0 + 9, 1, z1 - z0 + 9);
    resizeShadows();
  }
  const selection = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshBasicMaterial({
      transparent: true,
      color: 0x00e4ed,
      opacity: 0.43,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  selection.visible = false;
  // Render the shadows over both the paint and the physical carpet, below
  // the transparent drawing guides. Neither surface writes to the depth buffer.
  roads.renderOrder = -3;
  selection.renderOrder = -2;
  shadows.renderOrder = -1;
  roads.visible = shadows.visible = false;
  world.add(roads, shadows, selection);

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
  let network,
    selected = null,
    selectionKey;
  function highlight(edge) {
    selected = edge;
    const sections = edge ? (Array.isArray(edge) ? edge : [edge]) : [];
    const keyOf = (e) => (e.a < e.b ? e.a + '-' + e.b : e.b + '-' + e.a);
    const keys = new Set(sections.map(keyOf)),
      key = Array.from(keys).join('/');
    if (key !== selectionKey) {
      selectionKey = key;
      const edges = network?.edges.filter((e) => keys.has(keyOf(e))) ?? [];
      const vertices = [],
        indices = [];
      // A single ribbon follows the bend, with shared vertices between
      // segments. Changing selection never re-uploads the asphalt texture.
      if (edges.length)
        for (const { points, width } of streetRuns({ nodes: network.nodes, edges })) {
          const { offset } = line(points);
          for (let i = 0; i < points.length; i++) {
            const base = vertices.length / 3;
            const left = offset(i, -width / 2),
              right = offset(i, width / 2);
            vertices.push(left.x, 0.01, left.z, right.x, 0.01, right.z);
            if (i < points.length - 1) indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
          }
        }
      selection.geometry.dispose();
      selection.geometry = new T.BufferGeometry();
      selection.geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
      selection.geometry.setIndex(indices);
    }
    selection.visible = roads.visible && selection.geometry.index.count > 0;
  }
  function setRoadsVisible(visible) {
    roadsVisible = visible;
    roads.visible = hasRoads && roadsVisible;
    highlight(selected);
  }

  function rebuild(town) {
    // Don't upload a new road texture for a toy edit, or re-bake all the
    // houses and trees when only a road changes. Undo uses cloned snapshots.
    const key = JSON.stringify([town.nodes, town.edges]);
    if (key !== streetKey) {
      streetKey = key;
      network = town;
      selectionKey = undefined;
      hasRoads = town.edges.length > 0;
      if (hasRoads) redraw(roads, town);
      else map.dispose();
      setRoadsVisible(roadsVisible);
    }
    fitShadows(town);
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
  const materials = [paint, roads.material, selection.material, shadows.material];
  return { rebuild, step, setRoadsVisible, highlight, resizeShadows, materials };
}
