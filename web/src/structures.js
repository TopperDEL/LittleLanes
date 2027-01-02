import * as T from 'three';
import { structureJoins } from './road-joins.js';
import { distance, roadWidth, profile, LANE_WIDTH, MIN_STRUCTURE, RAMP_LENGTH } from './map.js';
export { MIN_STRUCTURE, RAMP_LENGTH };

export const STRUCTURE_HEIGHT = 1.7;
const portalStart = 2.5;
export const ASPHALT = 0x596472;
const colors = {
  white: 0xfff9ec, cream: 0xeadfc9, yellow: 0xffdc76,
  deep: 0x273953, steel: 0x30749a, blue: 0x26a6be, gold: 0xffad29,
  stone: 0x9caab9, slate: 0x667991, black: 0x171d31,
};
const sides = [-1, 1];

const freeEnd = { inset: 0, extent: RAMP_LENGTH };

// A placement preview only needs the selected approach.
export function gradeAt(town, { edge, a, b, at }) {
  const length = distance(a, b);
  const join = edge.structure && structureJoins(town, edge).get(edge);
  return structureGrade(edge, length, distance(a, at) / length, join);
}

// The cubic meets both flat roads tangentially. Use the same function for
// the deck vertices and the cars. Slope is rise per horizontal model unit.
export function structureGrade(edge, length, t, join) {
  const tunnel = edge.structure === 'tunnel';
  if (!tunnel && edge.structure !== 'bridge') return { height: 0, slope: 0, hidden: false };
  const { inset, extent } = (t < 0.5 ? join?.start : join?.end) ?? freeEnd;
  const run = extent - inset;
  const d = Math.max(0, length * Math.min(t, 1 - t) - inset);
  const u = Math.min(1, d / run);
  const rise = tunnel ? -STRUCTURE_HEIGHT : STRUCTURE_HEIGHT;
  return {
    height: u === 0 ? 0 : rise * u * u * (3 - 2 * u),
    slope: u === 0 || u === 1 ? 0 : (t < 0.5 ? 1 : -1) * rise * 6 * u * (1 - u) / run,
    hidden: tunnel && u * RAMP_LENGTH >= portalStart + 0.9,
  };
}

// Map the canonical model (including paint, parapets and portal) into
// the same two approach intervals used by structureGrade.
export function rampPosition(s, length, join) {
  if (!join) return s;
  const { start, end } = join;
  if (s <= RAMP_LENGTH) return start.inset + s / RAMP_LENGTH * (start.extent - start.inset);
  if (s >= length - RAMP_LENGTH)
    return length - end.inset - (length - s) / RAMP_LENGTH * (end.extent - end.inset);
  const t = (s - RAMP_LENGTH) / (length - 2 * RAMP_LENGTH);
  return start.extent + t * (length - start.extent - end.extent);
}

// A single edge is built along local +Z, then rotated into the road graph.
// Group triangles by paint so even six-lane roads need few temporary meshes.
export function structureModel(edge, a, b, { join, capStart = false, capEnd = false, preview = false } = {}) {
  const length = distance(a, b), width = roadWidth(edge), half = width / 2;
  const root = new T.Group();
  if (!Number.isFinite(length) || length < MIN_STRUCTURE - 1e-6) return root;
  root.position.set(a.x, 0, a.z);
  root.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
  const bridge = edge.structure === 'bridge';
  if (!bridge && edge.structure !== 'tunnel') return root;
  const faces = new Map();
  function triangle(c, p, q, r) {
    if (!faces.has(c)) faces.set(c, []);
    faces.get(c).push(...p, ...q, ...r);
  }
  function quad(c, p, q, r, s) {
    triangle(c, p, q, r);
    triangle(c, p, r, s);
  }

  // Extrude a counterclockwise quadrilateral with matching end sections.
  function solid(c, start, end, closeStart = true, closeEnd = true) {
    if (closeEnd) quad(c, ...end);
    if (closeStart) quad(c, ...start.slice().reverse());
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(c, start[i], start[j], end[j], end[i]);
    }
  }
  function section(x, z, w, low, high) {
    const l = x - w / 2, r = x + w / 2;
    return [[l, low, z], [r, low, z], [r, high, z], [l, high, z]];
  }
  function box(c, x, y, z, w, h, d) {
    const end = s => section(x, s, w, y - h / 2, y + h / 2);
    solid(c, end(z - d / 2), end(z + d / 2));
  }
  const grade = s => structureGrade(edge, length, s / length).height;
  const ramp = Array.from({ length: 17 }, (_, i) => RAMP_LENGTH * i / 16);
  const farRamp = ramp.map(d => length - d).reverse();
  const runs = bridge ? [[...ramp, ...farRamp]] : [ramp, farRamp];

  // Lay paint on the exact same facets as the road, including dash ends.
  function pave(steps) {
    const start = steps[0], end = steps.at(-1);
    const { lanes, direction } = profile(edge);
    const twoWay = direction === 'both', count = lanes * (twoWay ? 2 : 1);
    const pitch = (end - start) / Math.min(128, Math.round((end - start) / 0.96));
    for (let i = 1; i < steps.length; i++) {
      const s = steps[i - 1], e = steps[i], y0 = grade(s), y1 = grade(e);
      const top = (x, z) => [x, y0 + (y1 - y0) * (z - s) / (e - s) + 0.009, z];
      function stripe(c, x, w, from = s, to = e) {
        const l = x - w / 2, r = x + w / 2;
        quad(c, top(l, from), top(l, to), top(r, to), top(r, from));
      }
      const slab = (c, x, w, low, high) => {
        const face = (z, y) => section(x, z, w, low(y), high(y));
        solid(c, face(s, y0), face(e, y1), s === start || s === length - RAMP_LENGTH, e === end || e === RAMP_LENGTH);
      };
      slab(ASPHALT, 0, width - 0.255, y => y - 0.13, y => y);
      for (const sign of sides) {
        const x = sign * (half - 0.07);
        slab(colors.cream, x, bridge ? 0.14 : 0.122, y => y - 0.13, y => y + 0.055);
        stripe(colors.white, sign * (half - 0.244), 0.038);
        if (!bridge) slab(colors.slate, x, 0.13, y => y + 0.04, () => 0.12);
        else if (e <= RAMP_LENGTH || s >= length - RAMP_LENGTH)
          slab(colors.steel, x, 0.12, () => 0, y => y + 0.013);
      }
      for (let j = 1; j < count; j++) {
        const x = (j - count / 2) * LANE_WIDTH;
        if (twoWay && x === 0 && lanes > 1) stripe(colors.yellow, x, 0.085);
        else {
          for (let z = start + pitch * (Math.floor((s - start) / pitch) + 0.23); z < e; z += pitch) {
            const from = Math.max(s, z), to = Math.min(e, z + pitch * 0.54);
            if (from < to) stripe(colors.white, x, 0.069, from, to);
          }
        }
      }
    }
    if (twoWay) return;
    const sign = direction === 'forward' ? 1 : -1;
    const arrows = bridge ? Math.min(32, Math.max(3, Math.round(length / 4))) : 1;
    for (let i = 0; i < arrows; i++) {
      const z = start + (i + 0.5) * (end - start) / arrows;
      for (let lane = 0; lane < count; lane++) {
        const x = (lane - (count - 1) / 2) * LANE_WIDTH;
        const v = (u, d) => [x + sign * u, grade(z + sign * d) + 0.025, z + sign * d];
        triangle(colors.white, v(-0.232, 0), v(0, 0.422), v(0.232, 0));
        quad(colors.white, v(-0.081, -0.381), v(-0.081, 0), v(0.081, 0), v(0.081, -0.381));
      }
    }
  }

  // Only free ends need additional turning space. A full disc would float
  // above the descending tunnel road and hide its entrance.
  function cap(end) {
    const z = end ? length : 0, sign = end ? 1 : -1;
    const point = (i, radius, y) => {
      const angle = Math.PI * i / 20;
      return [sign * radius * Math.cos(angle), y, z + sign * radius * Math.sin(angle)];
    };
    for (let i = 0; i < 20; i++) {
      const p = (r, h) => point(i, r, h), q = (r, h) => point(i + 1, r, h);
      triangle(ASPHALT, [0, 0, z], q(half, 0), p(half, 0));
      quad(colors.cream, p(half, 0.007), p(half - 0.14, 0.007), q(half - 0.14, 0.007), q(half, 0.007));
      quad(colors.cream, p(half, 0.007), q(half, 0.007), q(half, -0.13), p(half, -0.13));
    }
  }

  function girders() {
    const span = length - 2 * RAMP_LENGTH;
    const segments = Math.min(96, Math.max(6, Math.ceil(span / 1.1)));
    for (const sign of sides) {
      const x = sign * (half - 0.077);
      const steel = (c, w, h, s, e, y, v) =>
        solid(c, section(x, s, w, y, y + h), section(x, e, w, v, v + h), s === 0, e === length);
      // Open centre span. All support walls terminate before the crossing.
      const rail = [...ramp, ...farRamp];
      for (let i = 1; i < rail.length; i++) {
        const s = rail[i - 1], e = rail[i];
        steel(colors.blue, 0.136, 0.085, s, e, grade(s) + 0.252, grade(e) + 0.252);
      }
      for (const end of [0, length]) {
        for (let d = 0.32; d < RAMP_LENGTH; d += 0.86) {
          const z = Math.abs(end - d);
          box(colors.deep, x, grade(z) + 0.151, z, 0.09, 0.246, 0.088);
          box(colors.gold, x, grade(z) + 0.35, z, 0.14, 0.053, 0.146);
        }
        for (const d of [1.73, 2.71, 3.69]) {
          const z = Math.abs(end - d), height = grade(z) - 0.16;
          box(colors.blue, x, height / 2, z, 0.14, height, 0.117);
          box(colors.deep, x, 0.064, z, 0.144, 0.128, 0.293);
        }
      }
      const arch = t => STRUCTURE_HEIGHT + 0.229 + Math.min(1.48, span * 0.193) * (4 * t * (1 - t));
      for (let i = 0; i <= segments; i++) {
        const t = i / segments, z = RAMP_LENGTH + t * span;
        const y = arch(t);
        if (i < segments)
          steel(colors.steel, 0.14, 0.166, z, z + span / segments, y, arch((i + 1) / segments));
        const post = i === 0 || i === segments;
        box(post ? colors.deep : colors.cream, x, (y + STRUCTURE_HEIGHT) / 2, z,
          post ? 0.14 : 0.073, y - STRUCTURE_HEIGHT, post ? 0.19 : 0.077);
        box(colors.gold, x, y + 0.083, z, 0.154, 0.087, 0.091);
      }
    }
  }

  function portal(far) {
    const z = d => far ? length - d : d;
    const mid = (portalStart + RAMP_LENGTH) / 2, depth = RAMP_LENGTH - portalStart;
    const top = 0.19, floor = -STRUCTURE_HEIGHT;
    const arch = (i, outer, d) => {
      const angle = Math.PI * i / 12;
      return [(half - (outer ? 0 : 0.16)) * Math.cos(angle),
        top + (outer ? 0.715 : 0.516) * Math.sin(angle), z(d)];
    };
    for (const sign of sides) {
      const x = sign * (half - 0.08);
      box(colors.stone, x, (top + floor) / 2, z(mid), 0.16, top - floor, depth);
      box(colors.cream, x, 0.145, z(portalStart), 0.16, 0.097, 0.196);
      // Amber reflectors and hazard stripes on both portal cheeks.
      for (let i = 0; i < 7; i++)
        box(i % 2 ? colors.deep : colors.gold, x, -0.014 - 0.146 * i, z(portalStart - 0.033),
          0.146, 0.146, 0.072);
      for (let i = 1; i < 5; i++)
        box(colors.gold, x, 0.148, z(i * 0.496), 0.097, 0.064, 0.211);
    }
    for (let i = 0; i < 12; i++) {
      const slice = d => [arch(i, false, d), arch(i, true, d), arch(i + 1, true, d), arch(i + 1, false, d)];
      const front = slice(portalStart), back = slice(RAMP_LENGTH);
      solid(i % 2 ? colors.stone : colors.cream, far ? back : front, far ? front : back);
      if (i === 2 || i === 9) {
        const [x, y] = arch(i + 0.5, false, 0);
        box(colors.yellow, x, y - 0.039, z(portalStart + 0.116), 0.129, 0.115, 0.186);
      }
    }
    box(colors.gold, 0, top + 0.625, z(portalStart), 0.247, 0.248, 0.15);
    // Darkness starts behind the portal. No underground geometry is
    // drawn through the open space reserved for the crossing road.
    box(colors.black, 0, (top + floor) / 2, z(RAMP_LENGTH - 0.04), width - 0.26, top - floor, 0.07);
    for (let i = 0; i < 12; i++) {
      const center = [0, top, z(RAMP_LENGTH - 0.04)];
      const p = arch(i, false, RAMP_LENGTH - 0.04), q = arch(i + 1, false, RAMP_LENGTH - 0.04);
      triangle(colors.black, center, far ? p : q, far ? q : p);
      triangle(colors.black, center, far ? q : p, far ? p : q);
    }
  }

  for (const run of runs) pave(run);
  if (capStart) cap(false);
  if (capEnd) cap(true);
  if (bridge) girders();
  else {
    portal(false);
    portal(true);
  }
  if (join) {
    for (const vertices of faces.values()) for (let i = 2; i < vertices.length; i += 3)
      vertices[i] = rampPosition(vertices[i], length, join);
    // Back the antialiased edge of the road texture with a narrow strip
    // just below street level. No see-through seam or coplanar surface.
    for (const [inset, sign] of [[join.start.inset, 1], [join.end.inset, -1]]) {
      if (!inset) continue;
      // The ground texture only gets its flat approach when the player
      // confirms. Temporarily extend this backing to the junction instead.
      const z = sign > 0 ? inset : length - inset, lip = z - sign * (preview ? inset : 0.075);
      const x = sign * half;
      quad(ASPHALT, [-x, -0.008, lip], [-x, 0, z], [x, 0, z], [x, -0.008, lip]);
    }
  }
  for (const [color, vertices] of faces) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();
    root.add(new T.Mesh(geometry, new T.MeshLambertMaterial({ color })));
  }
  return root;
}
