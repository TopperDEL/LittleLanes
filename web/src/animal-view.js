import * as T from 'three';
import { makeModel } from './models.js';
import { heightAt } from './terrain.js';
import { animateAnimal } from './animal-motion.js';

// Vertices are already in the toy's resting pose after batch(). Record the
// nearest named joint in that same traversal order. The unnamed body is rigid.
export function animalRig(model, batch) {
  const { geometry } = batch(model);
  const part = new Uint8Array(geometry.attributes.position.count);
  const joints = {}, bones = [];
  let at = 0;
  function bind(node, parent) {
    if (node.name) {
      const rest = node.matrixWorld.clone();
      const joint = { parent, rest, inverse: rest.clone().invert(), matrix: new T.Matrix4(),
        rotation: new T.Euler(0, 0, 0, 'YXZ'), pivot: node.position.clone(), lift: 0, toe: 0, heel: 0 };
      joint.index = bones.push(joint);
      joints[node.name] = parent = joint;
    }
    if (node.isMesh) {
      const count = node.geometry.index?.count ?? node.geometry.attributes.position.count;
      if (parent) part.fill(parent.index, at, at + count);
      at += count;
    }
    for (const child of node.children) bind(child, parent);
  }
  bind(model);
  geometry.setAttribute('animalPart', new T.BufferAttribute(part, 1));
  // Measure each sole once. A T-Rex rolls over a much longer toe than a lamb.
  const { position } = geometry.attributes;
  for (let i = 0; i < part.length; i++) {
    if (!part[i] || position.getY(i) > 1e-5) continue;
    const leg = bones[part[i] - 1];
    const z = position.getZ(i) / model.scale.z - leg.pivot.z;
    leg.toe = Math.max(leg.toe, z);
    leg.heel = Math.max(leg.heel, -z);
  }

  function pose(actor, data, offset) {
    animateAnimal(actor, joints);
    for (const { parent, rest, inverse, rotation, lift, matrix, index } of bones) {
      // Rotate in the joint's local frame, including tilted heads and the
      // woodpecker facing its tree. An ear also inherits the neck movement.
      matrix.makeRotationFromEuler(rotation).setPosition(0, lift, 0);
      matrix.premultiply(rest).multiply(inverse);
      if (parent) matrix.premultiply(parent.matrix);
      matrix.toArray(data, offset + index * 16);
    }
  }
  return { geometry, joints, count: bones.length + 1, pose };
}

// One row of joint matrices per animal keeps the herd at one draw per
// species even with moving legs. Shadows use exactly the same poses.
function skin(material, poses) {
  material.onBeforeCompile = shader => {
    shader.uniforms.animalPoses = poses;
    shader.vertexShader = shader.vertexShader.replace('void main() {', `
      attribute float animalPart;
      attribute float animalRow;
      uniform highp sampler2D animalPoses;
      void main() {
        ivec2 at = ivec2(int(animalPart) * 4, int(animalRow));
        mat4 pose = mat4(texelFetch(animalPoses, at, 0),
                         texelFetch(animalPoses, at + ivec2(1, 0), 0),
                         texelFetch(animalPoses, at + ivec2(2, 0), 0),
                         texelFetch(animalPoses, at + ivec2(3, 0), 0));
      `).replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        objectNormal = mat3(pose) * objectNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed = (pose * vec4(transformed, 1.0)).xyz;`);
  };
  return material;
}

export function animalView(world, batch, wildlife) {
  const herd = new T.Group(), rigs = new Map(), poses = { value: null };
  const paint = skin(new T.MeshLambertMaterial({ vertexColors: true }), poses);
  const depth = skin(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), poses);
  const body = new T.Object3D();
  world.add(herd);
  function rebuild() {
    for (const mesh of herd.children) mesh.dispose();
    herd.clear();
    const groups = new Map();
    let width = 0;
    for (const [id, { home: { type, variant } }] of wildlife.actors) {
      const key = type + '/' + variant;
      if (!rigs.has(key)) rigs.set(key, animalRig(makeModel(type, variant), batch));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(id);
      width = Math.max(width, rigs.get(key).count * 4);
    }
    const height = wildlife.actors.size;
    const image = poses.value?.image;
    if (image?.width !== width || image.height !== height) {
      poses.value?.dispose();
      poses.value = null;
      if (!height) return;
      const data = new Float32Array(width * height * 4);
      const identity = new T.Matrix4();
      for (let i = 0; i < height; i++) identity.toArray(data, i * width * 4);
      poses.value = new T.DataTexture(data, width, height, T.RGBAFormat, T.FloatType);
    }
    let row = 0;
    for (const [key, ids] of groups) {
      const { geometry } = rigs.get(key);
      let rows = geometry.attributes.animalRow;
      if (!rows || rows.count < ids.length) {
        if (rows) geometry.dispose();
        rows = new T.InstancedBufferAttribute(new Float32Array(ids.length), 1);
        geometry.setAttribute('animalRow', rows);
      }
      for (let i = 0; i < ids.length; i++) rows.setX(i, row++);
      rows.needsUpdate = true;
      const mesh = new T.InstancedMesh(geometry, paint, ids.length);
      mesh.name = key;
      mesh.userData.ids = ids;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.customDepthMaterial = depth;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      herd.add(mesh);
    }
  }

  function show(town, liftedId) {
    if (!poses.value) return;
    const { data, width } = poses.value.image;
    for (const mesh of herd.children) {
      const rig = rigs.get(mesh.name), rows = rig.geometry.attributes.animalRow;
      const ids = mesh.userData.ids;
      for (let i = 0; i < ids.length; i++) {
        const actor = wildlife.actors.get(ids[i]), p = actor.pose;
        body.position.set(p.x, p.y + heightAt(town, p), p.z);
        body.rotation.set(p.pitch, p.yaw, p.roll, 'YXZ');
        body.scale.setScalar(ids[i] === liftedId ? 0 : 1);
        body.updateMatrix();
        mesh.setMatrixAt(i, body.matrix);
        rig.pose(actor, data, rows.getX(i) * width * 4);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    poses.value.needsUpdate = true;
  }
  return { rebuild, show, paint };
}
