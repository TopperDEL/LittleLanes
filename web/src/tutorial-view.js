import * as T from 'three';
import { tutorialHand } from './tutorial-hand.js';

const up = new T.Vector3(0, 1, 0);
const ramp = (t, a, b) => T.MathUtils.smoothstep(t, a, b);

// Close the fingers first, then move with the pinch held. Release before
// returning to the start, so the return stroke cannot look like a second road.
export function demonstration(seconds, drag) {
  const t = seconds % (drag ? 5 : 2.6);
  const close = ramp(t, 0.42, 0.84);
  const open = drag ? ramp(t, 3.14, 3.59) : ramp(t, 1.18, 1.63);
  const travel = drag ? ramp(t, 1, 2.96) : 0;
  const back = drag ? ramp(t, 3.94, 4.93) : 0;
  return { pinch: close - open, travel: travel - back, trace: travel * (1 - ramp(t, 3.64, 3.95)) };
}

// Outside the city graph and outside every raycast list. The guide can
// point at a real button or a real house, but never activate either one.
export function tutorialView(scene, toolbar, content) {
  const root = new T.Group(), hand = tutorialHand();
  root.name = 'tutorial-demo';
  root.visible = false;
  root.renderOrder = 96;
  root.add(hand.group);
  scene.add(root);
  const gold = 0xffc235, mint = 0x55ecd0, navy = 0x203654;
  const resources = new Set();
  function shape(geometry, color, order, opacity = 1) {
    const material = new T.MeshBasicMaterial({ color, transparent: true, opacity,
      depthWrite: false, depthTest: false, toneMapped: false, side: T.DoubleSide, forceSinglePass: true });
    resources.add(geometry);
    resources.add(material);
    const mesh = new T.Mesh(geometry, material);
    mesh.renderOrder = order;
    root.add(mesh);
    return mesh;
  }
  const cylinder = new T.CylinderGeometry(1, 1, 1, 8);
  const baseline = shape(cylinder, navy, 0, 0.64);
  const trail = shape(cylinder, gold, 1);
  const beam = shape(cylinder, mint, 4);
  const hoop = new T.RingGeometry(0.73, 1, 40);
  const start = shape(hoop, mint, 2), end = shape(hoop, gold, 2);
  const pulse = shape(new T.RingGeometry(0.83, 1, 40), gold, 3);
  const tip = shape(new T.SphereGeometry(0.011, 14, 10), gold, 5);
  const from = new T.Vector3(), to = new T.Vector3(), point = new T.Vector3();
  const along = new T.Vector3(), right = new T.Vector3(), centre = new T.Vector3();
  const offset = new T.Vector3(), q = new T.Quaternion();
  let key, since, origin;

  function segment(mesh, a, b, width) {
    const length = along.subVectors(b, a).length();
    mesh.visible = length > 0.0001;
    if (!mesh.visible) return;
    mesh.position.lerpVectors(a, b, 0.5);
    mesh.quaternion.setFromUnitVectors(up, along.divideScalar(length));
    mesh.scale.set(width, length, width);
  }

  // The first demo stays put when the viewer glances back at the menu.
  // Subsequent demos follow the player's actual road and house, including
  // a resized town or a town moved onto a table.
  function targets(cue, head, facing, side) {
    const { gesture, street, home, roadOrigin } = cue;
    if (cue.action) {
      const button = toolbar.target(cue.action, true);
      if (!button) return false;
      button.z += 0.015;
      from.copy(toolbar.mesh.localToWorld(button));
    } else if (gesture === 'road' || gesture === 'endpoint') {
      if (!origin || Math.hypot(head.x - origin.x, head.z - origin.z) > 1.25) {
        origin = head.clone();
        along.copy(facing).setY(0).normalize();
        right.crossVectors(along, up);
        centre.copy(head).addScaledVector(along, 1.22).addScaledVector(right, 0.22);
      }
      centre.y = content.getWorldPosition(point).y + 0.012;
      const sign = side === 'left' ? -1 : 1;
      if (roadOrigin) {
        from.set(roadOrigin.x, 0, roadOrigin.z);
        content.localToWorld(from);
        from.y += 0.012;
        to.copy(from).addScaledVector(right, sign * 0.56);
      } else {
        from.copy(centre).addScaledVector(right, -sign * 0.30);
        to.copy(centre).addScaledVector(right, sign * 0.30);
      }
    } else if (gesture === 'move') {
      from.set(home.x, cue.height + 1.35, home.z);
      content.localToWorld(from);
      right.subVectors(from, head).setY(0).normalize().cross(up);
      to.copy(from).addScaledVector(right, side === 'left' ? -0.22 : 0.22);
      to.y -= content.scale.x * 1.35;
    } else if (street) {
      const { a, b, width } = street;
      from.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
      if (gesture === 'house') {
        // Put the example house beside the lane, on the far side if possible.
        offset.set(b.z - a.z, 0, a.x - b.x).normalize();
        const viewer = content.worldToLocal(point.copy(head));
        if (viewer.sub(from).dot(offset) > 0) offset.negate();
        from.addScaledVector(offset, width / 2 + 2.2);
      }
      content.localToWorld(from);
      from.y += 0.012;
    } else return false;
    return true;
  }

  function update(cue, now, head, facing, side, busy) {
    root.visible = false;
    if (!cue || busy) return;
    const next = cue.action ?? cue.gesture;
    if (next !== key) {
      key = next;
      since = now;
      if (key === 'road') origin = null;
    }
    if (!targets(cue, head, facing, side)) return;
    root.visible = true;
    const drag = key === 'road' || key === 'move', span = drag || key === 'endpoint';
    const { pinch, travel, trace } = demonstration((now - since) / 1000, drag);
    start.visible = end.visible = baseline.visible = span;
    trail.visible = beam.visible = tip.visible = false;
    if (span) {
      start.position.copy(from);
      end.position.copy(to);
      start.rotation.x = end.rotation.x = -Math.PI / 2;
      start.scale.setScalar(0.042);
      end.scale.setScalar(0.046);
      segment(baseline, from, to, 0.005);
      if (trace) segment(trail, from, point.lerpVectors(from, to, trace), 0.003);
    }
    const at = point.copy(from);
    if (span) at.lerp(to, drag ? travel : 1);
    pulse.position.copy(at);
    pulse.material.opacity = 0.4 + 0.6 * pinch;
    pulse.material.color.setHex(cue.action ? 0x008965 : gold);
    pulse.scale.setScalar(cue.action ? 0.030 - 0.012 * pinch : 0.056 - 0.029 * pinch);
    const glove = hand.group;
    hand.pose(pinch, side);
    const sign = side === 'left' ? -1 : 1;
    if (cue.action) {
      toolbar.mesh.getWorldQuaternion(q);
      pulse.quaternion.copy(q);
      glove.quaternion.copy(q);
      offset.set(sign * 0.008, -0.020, 0).applyQuaternion(q);
      glove.position.copy(at).lerp(head, 0.026 + 0.026 * (1 - pinch)).add(offset);
      glove.scale.setScalar(1.05);
    } else {
      pulse.rotation.set(-Math.PI / 2, 0, 0);
      // A short ray connects the hand to the surface. Keep the glove on
      // the viewer's side of the target so it never sinks into the floor.
      glove.position.copy(at);
      glove.lookAt(head);
      const size = T.MathUtils.clamp(at.distanceTo(head) / 1.6, 0.55, 1.8);
      offset.set(sign * 0.12, 0.11, 0.28).multiplyScalar(size).applyQuaternion(glove.quaternion);
      glove.position.add(offset);
      glove.scale.setScalar(size);
      tip.visible = true;
      tip.position.copy(at);
      tip.material.color.setHex(pinch > 0.5 ? gold : mint);
      beam.material.color.copy(tip.material.color);
      segment(beam, glove.position, at, 0.0025 * size);
    }
  }

  function dispose() {
    root.removeFromParent();
    hand.dispose();
    for (const resource of resources) resource.dispose();
  }
  return { update, dispose, reset() { key = origin = null; } };
}
