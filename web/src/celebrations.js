import * as T from 'three';
import { distance, nearest, onRoad, point, project, radius } from './map.js';
import { heightAt } from './terrain.js';
import { waterGap } from './water.js';
import { railSegments, RAIL_WIDTH } from './rail.js';

function heart(g, { box, leaves }) {
  const red = 0xff225b;
  box(g, red, 0, -0.05, 0, 0.358, 0.358, 0.123, 0.047).rotation.z = Math.PI / 4;
  for (const s of [-1, 1]) leaves(g, red, s * 0.126, 0.086, 0, 0.343, 0.342, 0.186, 1);
  leaves(g, 0xffdae4, -0.153, 0.149, 0.082, 0.089, 0.057, 0.038);
}

// Three cheering figures share a single instance at each decorated ride.
function crowd(g, { box, group, leaves, round }) {
  const ink = 0x252e4d;
  for (const i of [0, 1, 2]) {
    const coat = [0x0fbba9, 0xffb523, 0xed426b][i], skin = [0xa85c39, 0xffcd95, 0xdf875c][i];
    const person = group(g, (i - 1) * 0.55, 0, i === 1 ? 0.17 : 0);
    person.scale.setScalar([0.89, 1.08, 0.82][i]);
    person.rotation.y = (1 - i) * 0.37;
    round(person, coat, 0, 0.247, 0, 0.13, 0.222, 0.8, 8);
    leaves(person, skin, 0, 0.46, 0, 0.303, 0.318, 0.292, 1);
    round(person, coat, 0, 0.586, 0, 0.158, 0.107, 0.71, 8);
    box(person, coat, 0, 0.55, 0.113, 0.19, 0.026, 0.141);
    for (const s of [-1, 1]) {
      box(person, ink, s * 0.064, 0.081, 0, 0.08, 0.162, 0.109);
      leaves(person, ink, s * 0.054, 0.468, 0.131, 0.042, 0.055, 0.035);
      round(person, coat, s * 0.165, 0.347, 0, 0.048, 0.198, 0.9, 6).rotation.z = -s * 0.653;
      leaves(person, skin, s * 0.228, 0.433, 0, 0.105, 0.119, 0.113);
    }
  }
}

function visitors(town, previous, time) {
  const groups = [];
  let rails;
  for (const ride of town.items) {
    if (ride.type !== 'ride') continue;
    const nearby = type => town.items.some(o => o.type === type && distance(ride, o) <= 6);
    if (!nearby('stall') || !nearby('fairLight')) continue;
    rails ??= railSegments(town);
    // Look for a free spot facing the ride, starting at its entrance.
    for (let i = 0; i < 24; i++) {
      const yaw = (ride.yaw ?? 0) + i * Math.PI / 6;
      const r = i < 12 ? 2.13 : 3.04;
      const p = point(ride.x + r * Math.sin(yaw), ride.z + r * Math.cos(yaw));
      if (town.items.some(o => o !== ride && distance(o, p) < radius(o) + 0.75) ||
          groups.some(q => distance(q, p) < 1.65) || onRoad(nearest(town, p, true), 0.75) ||
          rails.some(({ a, b }) => distance(p, project(p, a, b)) < RAIL_WIDTH / 2 + 0.75) ||
          town.water?.some(shape => waterGap(shape, p) < 0.75)) continue;
      const start = previous.find(group => group.x === p.x && group.z === p.z)?.start ?? time;
      groups.push({ ...p, yaw: yaw + Math.PI, y: heightAt(town, p), start });
      break;
    }
  }
  return groups;
}

// All reactions are local to the running scene. Neither feeding nor
// attracting a crowd changes the animal's saved plot or adds a city item.
export function celebrations(world, batch, parts) {
  const pose = new T.Object3D(), models = new Map();
  let guests, hearts, groups = [], town;
  function instances(previous, name, model, count) {
    if (previous?.instanceMatrix.count === count) return previous;
    previous?.removeFromParent();
    previous?.dispose();
    if (!count) return;
    if (!models.has(name)) {
      const g = new T.Group();
      model(g, parts);
      models.set(name, batch(g));
    }
    const { geometry, material } = models.get(name);
    const mesh = new T.InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    world.add(mesh);
    return mesh;
  }
  function sync(next, time) {
    town = next;
    groups = visitors(town, groups, time);
    const animals = town.items.some(o => o.type === 'feeder') ? town.items.filter(o => o.type === 'animal').length : 0;
    guests = instances(guests, 'fair-visitors', crowd, groups.length);
    hearts = instances(hearts, 'happy-hearts', heart, animals + groups.length);
  }
  function rise(x, y, z, t) {
    pose.position.set(x + 0.122 * Math.sin(t * 5), y + 0.78 * t, z);
    pose.rotation.set(-1.06, 0, 0.17 * Math.sin(6 * t));
    pose.scale.setScalar(Math.min(1, t * 7, (1 - t) * 4) * (1 + 0.09 * Math.sin(t * 13)));
    pose.updateMatrix();
    hearts.setMatrixAt(hearts.count++, pose.matrix);
  }
  function step(time, wildlife, liftedId) {
    if (!hearts) return;
    hearts.count = 0;
    for (const [id, actor] of wildlife.actors) {
      if (!actor.heart || id === liftedId) continue;
      const p = actor.pose;
      rise(p.x, heightAt(town, p) + (actor.home.variant === 1 ? 1.68 : 1.3), p.z, 1 - actor.heart);
    }
    groups.forEach(({ x, y, z, yaw, start }, i) => {
      const phase = (time - start + 0.12) % 3.6;
      const t = Math.min(1, phase / 0.64);
      pose.position.set(x, y + 0.81 * t * (1 - t), z);
      pose.rotation.set(0, yaw, 0.094 * Math.sin(t * 2 * Math.PI), 'YXZ');
      pose.scale.setScalar(1);
      pose.updateMatrix();
      guests.setMatrixAt(i, pose.matrix);
      if (phase < 1.8) rise(x, y + 0.96, z, phase / 1.8);
    });
    if (guests) guests.instanceMatrix.needsUpdate = true;
    if (hearts.count) hearts.instanceMatrix.needsUpdate = true;
  }
  return { sync, step };
}
