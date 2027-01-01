import * as T from 'three';
import { radius } from './map.js';

// Keep the pinch target slightly larger than the visible grip.
export const POINT_HIT = 0.7, KNOB_HIT = 0.72;
const ringRadius = toy => Math.max(0.82, radius(toy) + 0.19);
export function knobAt(toy) {
  const d = ringRadius(toy) + 0.62, yaw = toy.yaw ?? 0;
  return { x: toy.x + Math.sin(yaw) * d, y: (toy.y ?? 0) + 0.28, z: toy.z + Math.cos(yaw) * d };
}

const markerLimit = 96;
const ink = 0x203654, gold = 0xffcf38, green = 0x16b887, red = 0xfc5445;
const colors = { road: 0x375681, rail: 0xad4531, river: 0x047da7, lake: 0x047da7, fence: 0x886231, runway: 0x715ba0 };
const overlay = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false };

// The domed knob and shallower waypoints share one draw. Keep the arrow
// upright in eye space as the knob orbits the selected toy.
function grips() {
  const sphere = new T.SphereGeometry(1, 24, 12);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(sphere.index);
  geometry.setAttribute('position', sphere.attributes.position);
  for (const key of ['marker', 'tint'])
    geometry.setAttribute(key, new T.InstancedBufferAttribute(new Float32Array((markerLimit + 2) * 4), 4).setUsage(T.DynamicDrawUsage));
  const material = new T.ShaderMaterial({
    ...overlay,
    uniforms: { ink: { value: new T.Color(ink) }, paper: { value: new T.Color(0xfff9ec) } },
    vertexShader: `
      attribute vec4 marker, tint;
      varying vec3 normalView;
      varying vec4 fill;
      void main() {
        fill = tint;
        normalView = position;
        vec4 center = modelViewMatrix * vec4(marker.xyz, 1.0);
        vec3 shape = vec3(1.0, 1.0, tint.w > 1.5 ? 1.0 : 0.24);
        center.xyz += position * shape * marker.w * length(modelViewMatrix[0].xyz);
        gl_Position = projectionMatrix * center;
      }
    `,
    fragmentShader: `
      uniform vec3 ink, paper;
      varying vec3 normalView;
      varying vec4 fill;
      float stroke(vec2 p, vec2 a, vec2 b) {
        vec2 v = b - a;
        return length(p - a - v * clamp(dot(p - a, v) / dot(v, v), 0.0, 1.0));
      }
      void main() {
        vec3 n = normalize(normalView);
        vec2 p = n.xy;
        float r = length(p), aa = max(0.001, 0.55 * fwidth(r));
        vec3 face = fill.rgb * (0.78 + 0.28 * dot(n, vec3(-0.3, 0.6, 0.75)));
        if (fill.w > 1.5) {
          face *= 0.89 + 0.28 * p.y;
          face += 0.43 * pow(max(0.0, dot(n, vec3(-0.31, 0.43, 0.847))), 52.0);
        }
        face = mix(face, paper, smoothstep(0.73 - aa, 0.73 + aa, r));
        face = mix(face, ink, smoothstep(0.89 - aa, 0.89 + aa, r));
        float glyph;
        if (fill.w > 1.5) {
          float arc = p.x > 0.0 && p.y > 0.0
            ? min(length(p - vec2(0.0, 0.43)), length(p - vec2(0.43, 0.0)))
            : abs(r - 0.43);
          vec2 head = vec2(0.43, 0.16);
          glyph = min(arc, min(stroke(p, head, vec2(0.23, -0.02)), stroke(p, head, vec2(0.61, -0.04))));
        } else {
          vec2 q = abs(p);
          glyph = length(vec2(q.x - 0.18, min(q.y, abs(q.y - 0.34))));
        }
        vec3 color = mix(fill.w < 0.5 ? paper : ink, face, smoothstep(0.095 - aa, 0.095 + aa, glyph));
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'edit-grips';
  mesh.renderOrder = 20;
  mesh.frustumCulled = false;
  return mesh;
}

export function editGuide(world) {
  const root = new T.Group(), dots = grips(), paint = new T.Color();
  root.name = 'edit-guide';
  root.visible = false;
  world.add(root);
  root.add(dots);
  const { marker, tint } = dots.geometry.attributes;
  const ring = new T.Group();
  ring.name = 'edit-ring';
  root.add(ring);
  function band(width, color, order) {
    const mesh = new T.Mesh(new T.RingGeometry(1 - width, 1 + width, 64),
      new T.MeshBasicMaterial({ ...overlay, depthTest: true, color, side: T.DoubleSide, forceSinglePass: true }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.renderOrder = order;
    ring.add(mesh);
    return mesh;
  }
  band(0.066, ink, 18);
  const rim = band(0.034, gold, 19);

  // Pool the preview segments. Only grow the transform buffer on demand.
  const strip = new T.PlaneGeometry(1, 0.19).rotateX(-Math.PI / 2);
  const pathPaint = new T.MeshBasicMaterial({ ...overlay, side: T.DoubleSide, forceSinglePass: true });
  const pose = new T.Object3D();
  pose.rotation.order = 'YZX';
  let path;
  function preview(lines, invalid) {
    let count = 0;
    for (const points of lines) count += Math.max(0, points.length - 1);
    if (path) path.visible = !!count;
    if (!count) return;
    if (!path || path.instanceMatrix.count < count) {
      if (path) { root.remove(path); path.dispose(); }
      path = new T.InstancedMesh(strip, pathPaint, Math.max(64, T.MathUtils.ceilPowerOfTwo(count)));
      path.name = 'edit-path';
      path.instanceMatrix.setUsage(T.DynamicDrawUsage);
      path.renderOrder = 16;
      path.frustumCulled = false;
      root.add(path);
    }
    pathPaint.color.setHex(invalid ? red : gold);
    path.count = 0;
    for (const points of lines) for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const dx = b.x - a.x, dz = b.z - a.z, dy = (b.y ?? 0) - (a.y ?? 0);
      pose.position.set((a.x + b.x) / 2, ((a.y ?? 0) + (b.y ?? 0)) / 2 + 0.085, (a.z + b.z) / 2);
      pose.rotation.y = Math.atan2(-dz, dx);
      pose.rotation.z = Math.atan2(dy, Math.hypot(dx, dz));
      pose.scale.x = Math.hypot(dx, dy, dz) + 0.14;
      pose.updateMatrix();
      path.setMatrixAt(path.count++, pose.matrix);
    }
    upload(path.instanceMatrix, path.count);
  }

  function upload(attribute, count) {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, count * attribute.itemSize);
    attribute.needsUpdate = true;
  }
  let n;
  function add(p, size, color, state) {
    marker.setXYZW(n, p.x, p.y ?? 0.095, p.z, size);
    paint.setHex(color);
    tint.setXYZW(n++, paint.r, paint.g, paint.b, state);
  }
  function crowded(p) {
    for (let i = 0; i < n; i++)
      if ((marker.getX(i) - p.x) ** 2 + (marker.getZ(i) - p.z) ** 2 < 0.78 ** 2) return true;
    return false;
  }
  function show({ cursor, handles = [], active, toy, rotate, turning, moving, invalid, lines = [] }) {
    preview(lines, invalid);
    n = 0;
    // Keep dense curves readable. Reserve the last slots for the active
    // waypoint and twist knob, even when many paths share a crossing.
    if (cursor && !moving && !turning) for (const p of handles) {
      if (n >= markerLimit) break;
      if ((cursor.x - p.x) ** 2 + (cursor.z - p.z) ** 2 > 4.5 ** 2) continue;
      if (active && (active.x - p.x) ** 2 + (active.z - p.z) ** 2 < 0.9 ** 2) continue;
      if (!crowded(p)) add(p, 0.38, colors[p.kind] ?? colors.road, 0);
    }
    const color = invalid ? red : moving ? green : gold;
    if (active) add(active, 0.52, color, 1);
    ring.visible = !!toy;
    if (toy) {
      ring.position.set(toy.x, (toy.y ?? 0) + 0.085, toy.z);
      ring.scale.setScalar(ringRadius(toy));
      rim.material.color.setHex(color);
      if (rotate) add(knobAt(toy), turning ? 0.62 : 0.5, invalid ? red : gold, 2);
    }
    dots.visible = n > 0;
    dots.geometry.instanceCount = n;
    if (n) {
      upload(marker, n);
      upload(tint, n);
    }
    root.visible = dots.visible || ring.visible || !!path?.visible;
  }
  return { show, hide() { root.visible = false; } };
}
