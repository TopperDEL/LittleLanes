import * as T from 'three';
import { distance, point, project, radius, roadWidth, validPoint } from './map.js';
import { runwayRoadOverlap } from './runway.js';

export const postRadius = 0.13;
const gap = (p, a, b) => distance(p, project(p, a, b));
const side = (a, b, p) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);

// Endpoints alone miss a crossing in the middle of two long segments.
// The distance also handles short pieces, parallel runs and round road caps.
export function segmentGap(a, b, c, d) {
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
  return Math.min(gap(a, c, d), gap(b, c, d), gap(c, a, b), gap(d, a, b));
}

export function snapFence(town, p) {
  let nearest = p, best = 0.55;
  for (const fence of town.fences ?? []) {
    for (const end of [fence, fence.end]) {
      const d = distance(p, end);
      if (d < best) {
        best = d;
        nearest = end;
      }
    }
  }
  return point(nearest.x, nearest.z);
}

export function hitFence(town, p) {
  let index = -1, best = 0.38;
  (town.fences ?? []).forEach((fence, i) => {
    const d = gap(p, fence, fence.end);
    if (d < best) {
      best = d;
      index = i;
    }
  });
  return index;
}

function touches(item, a, b) {
  return item.type === 'airfield' ? runwayRoadOverlap(item, a, b, postRadius)
    : gap(item, a, b) < radius(item.type) + postRadius;
}

export function fenceBlocks(town, item) {
  return (town.fences ?? []).some(f => touches(item, f, f.end));
}

export function roadsHitFences(graph, fences = graph.fences) {
  if (!fences?.length) return false;
  const nodes = new Map(graph.nodes.map(n => [n.id, n]));
  return graph.edges.some(edge => {
    const a = nodes.get(edge.a), b = nodes.get(edge.b);
    return fences.some(f => segmentGap(a, b, f, f.end) < roadWidth(edge) / 2 + postRadius);
  });
}

function conflict(town, a, b) {
  if (!validPoint(a) || !validPoint(b) || distance(a, b) < 0.55) return 'Wähle einen weiter entfernten Pfosten.';
  if (town.items.some(item => touches(item, a, b))) return 'Ein Spielzeug steht im Weg.';
  if (roadsHitFences(town, [{ ...a, end: b }])) return 'Lass die Straße frei.';
  for (const fence of town.fences ?? []) {
    const c = fence, d = fence.end;
    if (segmentGap(a, b, c, d) >= postRadius * 2) continue;
    // A shared post is fine. A rail that doubles back along another is not.
    const shared = [a, b].find(p => !distance(p, c) || !distance(p, d));
    if (shared) {
      const u = shared === a ? b : a, v = distance(shared, c) ? c : d;
      if (gap(u, c, d) >= postRadius * 2 && gap(v, a, b) >= postRadius * 2) continue;
    }
    return 'Hier verläuft bereits ein Zaun.';
  }
  return '';
}

export function fenceError(town, start, end) {
  return conflict(town, snapFence(town, start), snapFence(town, end));
}

export function addFence(town, start, end) {
  const a = snapFence(town, start), b = snapFence(town, end);
  const error = conflict(town, a, b);
  if (!error) (town.fences ??= []).push({ ...a, end: b });
  return error;
}

const cube = new T.BoxGeometry();
const cap = new T.CylinderGeometry(0.25, 1, 1, 4);
const oak = new T.MeshLambertMaterial({ color: 0xb36335 });
const honey = new T.MeshLambertMaterial({ color: 0xffb459 });
const ivory = new T.MeshLambertMaterial({ color: 0xffedc5 });

// The local +Z axis runs from the first post to the second. Keep both
// endpoints solid even for a free-standing rail or after erasing a neighbour.
export function fenceModel(fence) {
  const g = new T.Group(), length = distance(fence, fence.end);
  g.position.set(fence.x, 0, fence.z);
  g.rotation.y = Math.atan2(fence.end.x - fence.x, fence.end.z - fence.z);
  function piece(paint, shape, y, z, w, h, d) {
    const mesh = new T.Mesh(shape, paint);
    mesh.position.set(0, y, z);
    mesh.scale.set(w, h, d);
    g.add(mesh);
    return mesh;
  }
  for (const y of [0.252, 0.546]) piece(ivory, cube, y, length / 2, 0.091, 0.142, length);
  const sections = Math.min(64, Math.max(1, Math.ceil(length / 1.48)));
  for (let i = 0; i <= sections; i++) {
    const z = i * length / sections;
    piece(oak, cube, 0.354, z, 0.162, 0.708, 0.162);
    piece(honey, cap, 0.774, z, postRadius, 0.132, postRadius).rotation.y = Math.PI / 4;
  }
  return g;
}
