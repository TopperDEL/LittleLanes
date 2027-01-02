import { Group, InstancedMesh, DynamicDrawUsage } from 'three';

// Fairground visitors and sled riders have fixed outfits until the next
// scene edit. Share one batched model across all copies of each look.
export function figureBatches(world, batch, name, build) {
  const layers = new Map();
  function sync(actors, season) {
    const counts = new Map();
    for (const actor of actors) {
      actor.slot = counts.get(actor.look) ?? 0;
      counts.set(actor.look, actor.slot + 1);
    }
    for (const [look, mesh] of layers) {
      if (mesh.count === counts.get(look) && mesh.userData.season === season) continue;
      mesh.removeFromParent();
      mesh.dispose();
      mesh.geometry.dispose();
      layers.delete(look);
    }
    for (const [look, count] of counts) {
      if (layers.has(look)) continue;
      const group = new Group();
      build(group, look, season);
      const { geometry, material } = batch(group);
      const mesh = new InstancedMesh(geometry, material, count);
      mesh.name = name;
      mesh.userData.season = season;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      layers.set(look, mesh);
      world.add(mesh);
    }
  }

  function put(actor, matrix) {
    const mesh = layers.get(actor.look);
    mesh.setMatrixAt(actor.slot, matrix);
    if (!actor.slot) mesh.instanceMatrix.needsUpdate = true;
  }
  return { sync, put };
}
