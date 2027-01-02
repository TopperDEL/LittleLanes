import * as T from 'three';
import { roadEdit } from './connections.js';
import { clamp, distance, MAX_BRIDGE, MIN_STRUCTURE, point } from './map.js';
import { structureJoins } from './road-joins.js';
import { structureModel } from './structures.js';

function sameRamp(a, b) {
  if (!a || !b) return a === b;
  return Math.abs(a.inset - b.inset) < 0.025 && Math.abs(a.extent - b.extent) < 0.025;
}

// Keep a single deck in local coordinates so moving the pointer can rotate
// and stretch it without rebuilding thousands of triangles on every XR frame.
export function bridgeGuide(world, batch) {
  const ready = new T.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.83 });
  const blocked = ready.clone();
  blocked.color.set(0xff3030);
  blocked.emissive.set(0xb60909);
  let mesh, previous, shape;
  function hide() {
    if (!mesh) return;
    world.remove(mesh);
    mesh.geometry.dispose();
    mesh = previous = shape = null;
  }
  function show(town, path, drawing) {
    let a = path[0], b = path.at(-1);
    if (distance(a, b) < 1e-6) return hide();
    if (previous?.town === town && previous.drawing === drawing &&
        !distance(a, previous.a) && !distance(b, previous.b)) return;
    // addSpan tries the edit on private arrays. Use the resulting split
    // streets and real node positions for exactly the joins built on release.
    const trial = { ...town };
    const error = roadEdit(trial, path, 'bridge', drawing);
    const edge = error ? { ...drawing, structure: 'bridge' } : trial.edges.at(-1);
    const join = error ? null : structureJoins(trial, edge).get(edge);
    const cursor = { town, drawing, a, b };
    if (join) {
      a = trial.nodes.find(n => n.id === edge.a);
      b = trial.nodes.find(n => n.id === edge.b);
    }
    // Compress a complete red bridge into a short stroke instead of asking
    // the model to build two overlapping ramps. Bound long drags too.
    const length = distance(a, b), modelLength = clamp(length, MIN_STRUCTURE, MAX_BRIDGE);
    // Let slight hand tremor move the endpoint continuously, keeping the
    // same mesh while the change to the approaches is barely perceptible.
    if (!shape || shape.drawing !== drawing || Math.abs(shape.length - modelLength) > 0.2 ||
        !sameRamp(shape.join?.start, join?.start) || !sameRamp(shape.join?.end, join?.end)) {
      hide();
      const model = structureModel(edge, point(0, 0), point(0, modelLength), {
        join, capStart: !join?.start.inset, capEnd: !join?.end.inset, preview: true,
      });
      mesh = batch(model);
      mesh.name = 'bridge-guide';
      mesh.castShadow = false;
      world.add(mesh);
      shape = { drawing, length: modelLength, join };
    }
    previous = cursor;
    mesh.position.set(a.x, 0, a.z);
    mesh.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    mesh.scale.z = length / shape.length;
    mesh.material = error ? blocked : ready;
  }
  return { show, hide, materials: [ready, blocked] };
}
