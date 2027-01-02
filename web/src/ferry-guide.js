import * as T from 'three';
import { ferryHousePose } from './ferry.js';
import { ferryHouse } from './harbor-view.js';
import { distance, roadWidth } from './map.js';

// Only two moving previews. Reuse the same house geometry as the
// finished piers, and the same plus markers as the road tool.
export function ferryGuide(world, batch, parts, joins) {
  const ready = new T.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.82 });
  const blocked = ready.clone();
  blocked.color.set(0xff5656);
  const houses = new Map();
  const asphalt = new T.Group();
  parts.box(asphalt, 0x465b72, 0, 0.031, -0.5, roadWidth({}), 0.035, 1);
  for (const x of [-1, 1]) parts.box(asphalt, 0xf3ddad, x, 0.052, -0.5, 0.1, 0.01, 1);
  for (const z of [-0.16, -0.5, -0.84]) parts.box(asphalt, 0xfff9df, 0, 0.052, z, 0.064, 0.01, 0.16);
  const surface = batch(asphalt);
  const docks = [0, 1].map(() => {
    const group = new T.Group();
    group.name = 'ferry-guide';
    group.visible = false;
    const road = surface.clone(), house = new T.Mesh();
    road.castShadow = house.castShadow = false;
    group.add(road, house);
    world.add(group);
    return { group, road, house };
  });
  function hide() {
    for (const { group } of docks) group.visible = false;
  }
  function show({ first, second, points, error }) {
    const ends = [];
    for (const [i, site] of [first, second].entries()) {
      const { group, road, house } = docks[i];
      group.visible = !!site;
      if (!site) continue;
      const { shore, connector, half = roadWidth({}) / 2 } = site;
      const berth = points?.at(i ? -1 : 0) ?? site.berth;
      if (!houses.has(half)) houses.set(half, batch(ferryHouse(parts, half)).geometry);
      house.geometry = houses.get(half);
      road.material = house.material = i && error ? blocked : ready;
      group.position.set(shore.x, 0, shore.z);
      const pose = ferryHousePose(shore, berth, half, connector);
      house.rotation.y = pose.yaw;
      house.position.set(pose.x, 0, pose.z);
      road.visible = !site.existing;
      if (road.visible) {
        road.rotation.y = Math.atan2(shore.x - connector.x, shore.z - connector.z);
        road.scale.z = distance(shore, connector);
        ends.push(connector);
      }
    }
    joins.show('road', ends);
  }
  return { show, hide, materials: [ready, blocked] };
}
