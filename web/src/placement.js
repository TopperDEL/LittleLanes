import * as T from 'three';
import { distance, hitToy, radius } from './map.js';

// Only placeable toys have an independent yaw. Tracks, roads, vehicles,
// multi-point tools and the dig brush all have their own gestures.
export function rotatable(choice) {
  if (!choice) return false;
  const [type, variant] = choice;
  switch (type) {
    case 'car': case 'water': case 'terrain': case 'meadow':
    case 'airfield': case 'fence': case 'lightPost': return false;
    case 'alpine': return variant !== 3;
    case 'harbor': return variant >= 2;
    case 'parking': return variant === 1 || variant === 2;
    case 'dig': return variant !== 1;
    case 'music': return variant === 5;
    case 'rail': return variant === 2 || variant === 5;
    default: return true;
  }
}

// When footprints intersect, aim at the toy's centre. Identical centres
// are removed last-built first so the older building can be uncovered.
export function pickToy(items, animals, p) {
  let nearest = Infinity, index = -1;
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i], pose = animals.get(item.id);
    const at = pose ? { ...item, ...pose } : item;
    if (!hitToy(at, p)) continue;
    const d = distance(at, p);
    if (d < nearest) {
      nearest = d;
      index = i;
    }
  }
  return index;
}

// A small arrow on the rim makes the front of a turning building legible,
// even when its roof or another toy hides the door.
export function turnGuide(world) {
  const root = new T.Group();
  root.name = 'turn-guide';
  root.visible = false;
  const ink = 0x203654, gold = 0xffcf38;
  function layer(color, width, scale, order) {
    const paint = new T.MeshBasicMaterial({ color, transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide });
    const rim = new T.Mesh(new T.RingGeometry(1 - width, 1 + width, 64), paint);
    rim.rotation.x = -Math.PI / 2;
    const triangle = new T.BufferGeometry();
    triangle.setAttribute('position', new T.Float32BufferAttribute([-0.18, 0, -0.12, 0.18, 0, -0.12, 0, 0, 0.23], 3));
    const front = new T.Mesh(triangle, paint);
    front.position.z = 1.08;
    front.scale.setScalar(scale);
    rim.renderOrder = front.renderOrder = order;
    root.add(rim, front);
  }
  layer(ink, 0.049, 1.35, 18);
  layer(gold, 0.022, 1, 19);
  world.add(root);
  return {
    show(ghost, type, variant) {
      root.position.copy(ghost.position);
      root.rotation.y = ghost.rotation.y;
      root.scale.setScalar(Math.max(0.85, radius(type, variant) + 0.13));
      root.visible = true;
    },
    hide() { root.visible = false; },
  };
}
