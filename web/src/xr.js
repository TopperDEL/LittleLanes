import { roomLight } from './light.js';
import { Room } from './room.js';
import { HandInput } from './input.js';
import { turnGesture } from './turn-gesture.js';
import { menuStand } from './menu-stand.js';
import { createOcclusion, requestAR } from './occlusion.js';
import { BuildMenu } from './menu.js';
import { makeToolbar } from './toolbar.js';
import { tutorialView } from './tutorial-view.js';
import { makePackPanel } from './pack-panel.js';
import { site } from './site.js';
import * as THREE from 'three';

// Avoid projecting almost horizontal rays to remote points. This range
// travels with the controller and never constrains the town's coordinates.
const MAX_RAY_METRES = 15;

function makePointer() {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.78,
    depthTest: false,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 6), material);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.009, 12, 8), material.clone());
  beam.renderOrder = 100;
  tip.renderOrder = 101;
  group.add(beam, tip);
  group.visible = false;
  function draw(ray, distance, active) {
    group.visible = true;
    group.position.copy(ray.origin);
    group.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, ray.direction);
    beam.scale.y = distance ?? 0.45;
    beam.position.y = beam.scale.y / 2;
    tip.visible = distance !== undefined;
    if (!tip.visible) return;
    tip.position.y = distance;
    tip.material.color.set(active ? '#ffb500' : '#22aedb');
    tip.material.opacity = 1;
  }
  return { group, draw };
}

// Read targetRaySpace for both Touch controllers and hand pinches. Using the
// event frame gives the pose at select time, even between animation frames.
function playSession({ renderer, scene, world, content, camera, api, setDirection }, session, depth) {
  const xr = renderer.xr;
  const space = xr.getReferenceSpace();
  const updateLight = roomLight(session, space, content, setDirection);
  const desktop = camera.clone(false);
  const oldColor = renderer.getClearColor(new THREE.Color());
  const oldAlpha = renderer.getClearAlpha();
  renderer.setClearColor(0x000000, 0);
  camera.near = 0.025;
  camera.far = 30;
  api.cancel();

  const room = new Room(session, space, world, api);
  const toolbar = makeToolbar();
  const input = new HandInput();
  const menu = new BuildMenu(api, room, depth, () => session.end(), input);
  let tutorial;
  const panel = site.packTest ? makePackPanel(api, menu) : null;
  if (panel) toolbar.mesh.add(panel.mesh);
  const pointer = makePointer();
  const stand = menuStand(toolbar.mesh);
  const { pose: seat } = stand;
  const overlays = [stand.root, stand.ring, pointer.group];
  scene.add(...overlays);
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0));
  const point = new THREE.Vector3();
  const hover = new Set();
  const head = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const facing = new THREE.Vector3(0, 0, -1);
  let drag,
    feedback,
    initialized = false;
  let lastFrame = 0;

  function cancel() {
    seat.cancel();
    drag = feedback = null;
    if (menu.page !== 'tutorial') menu.close();
    tutorial?.reset();
    api.cancel();
  }
  function setHeight(height) {
    cancel();
    room.setHeight(height);
    plane.constant = -height;
  }
  function track(viewer, now) {
    stand.root.visible = !!viewer;
    if (!viewer) {
      seat.cancel();
      return;
    }
    const { position, orientation } = viewer.transform;
    head.copy(position);
    forward.set(0, 0, -1).applyQuaternion(orientation);
    // Keep the last clear heading while looking straight down at the table.
    if (Math.hypot(forward.x, forward.z) > 0.06) facing.copy(forward);
    if (!initialized) {
      world.position.set(position.x, 0, position.z);
      world.rotation.y = Math.atan2(-forward.x, -forward.z);
      initialized = true;
    }
    stand.update(head, forward, Math.min((now - lastFrame) / 1000, 0.1));
    lastFrame = now;
  }

  function gripPoint(frame, source) {
    if (source.hand) {
      const joint = source.hand.get('index-finger-tip');
      const p = joint && frame.getJointPose?.(joint, space)?.transform.position;
      if (p) return new THREE.Vector3().copy(p);
    }
    const p = source.gripSpace && frame.getPose(source.gripSpace, space)?.transform.position;
    if (p) return new THREE.Vector3().copy(p);
  }

  function aim(frame, source, draw = false) {
    if (!initialized || session.visibilityState !== 'visible') return;
    const pose = frame.getPose(source.targetRaySpace, space);
    if (!pose) return;
    const ray = raycaster.ray;
    input.aim(ray, source, pose, performance.now());
    if (drag?.turn && source === drag.inputSource) {
      // The physical hand controls yaw. Keep the beam attached to the
      // initial hit even when the real ray swings past the table or menu.
      if (draw) {
        content.localToWorld(point.copy(drag.anchor));
        const length = ray.origin.distanceTo(point);
        ray.direction.subVectors(point, ray.origin).normalize();
        pointer.draw(ray, length, true);
      }
      return drag.origin;
    }
    if (seat.grab) {
      seat.drag(ray, head, seat.grab.direct ? gripPoint(frame, source) : null);
      if (draw && seat.grab && !seat.grab.direct) pointer.draw(ray, seat.grab.distance, true);
      return { ui: true, action: 'stand' };
    }
    const distanceToGrip = !drag && stand.root.visible && stand.hit(raycaster);
    if (distanceToGrip) {
      if (draw) pointer.draw(ray, distanceToGrip, true);
      return { ui: true, action: 'stand', distance: distanceToGrip };
    }
    if (seat.placing) {
      const target = seat.target(ray, head);
      if (draw) pointer.draw(ray, target?.distanceTo(ray.origin), true);
      return { ui: true, target };
    }
    const hit = !drag && stand.root.visible && (panel?.hit(raycaster) ?? toolbar.hit(raycaster));
    if (hit) {
      const action = hit.action;
      if (action !== undefined) {
        if (draw) pointer.draw(ray, hit.distance, true);
        return { ui: true, action };
      }
    }
    if (source !== input.source) return;
    // Keep a short beam visible even if the ray misses the play area.
    // A hit on a slope is closer than its projection onto the room floor.
    const building = (!menu.modal || menu.placing) && !room.locked;
    const edit = building && !menu.placing && api.moveHit(raycaster);
    if (edit?.miss) return;
    const slope = building && !menu.placing && !edit && api.terrainHit(raycaster);
    if (edit) point.copy(edit.point);
    else if (slope) point.copy(slope);
    else if (!building || !ray.intersectPlane(plane, point)) {
      if (draw) pointer.draw(ray);
      return;
    }
    const distance = point.distanceTo(ray.origin);
    if (distance > MAX_RAY_METRES) {
      if (draw) pointer.draw(ray);
      return { tooFar: true };
    }
    if (menu.placing) world.worldToLocal(point);
    else content.worldToLocal(point);
    if (draw) pointer.draw(ray, distance, !!drag);
    if (edit) return { x: point.x, z: point.z, y: point.y, pick: edit.pick };
    return { x: point.x, z: point.z };
  }

  // Measure the physical grip or pinching fingers, not the pointing ray.
  function measure(frame, source) {
    const joint = (name) => {
      const jointSpace = source.hand?.get(name);
      return jointSpace && frame.getJointPose?.(jointSpace, space)?.transform.position.y;
    };
    const finger = joint('index-finger-tip'),
      thumb = joint('thumb-tip');
    const height =
      finger != null && thumb != null
        ? (finger + thumb) / 2
        : source.gripSpace && frame.getPose(source.gripSpace, space)?.transform.position.y;
    if (Number.isFinite(height)) setHeight(Math.max(0, height));
    else
      feedback = {
        text: 'Hand oder Controller kurz ruhig halten und erneut versuchen.',
        until: performance.now() + 2500,
      };
  }

  function outOfReach() {
    feedback = {
      text: 'Das Ziel ist über 15 m entfernt. Wähle einen näheren Punkt.',
      until: performance.now() + 3000,
    };
  }
  // The event and the visible pointer must agree, even if the other
  // hand pinches over an unrelated menu button between frames.
  function trackedSources(frame) {
    return Array.from(session.inputSources).filter(source => frame.getPose(source.targetRaySpace, space));
  }
  function start({ frame, inputSource }) {
    if (drag || seat.grab || !initialized || !stand.root.visible || session.visibilityState !== 'visible') return;
    if (input.pick(trackedSources(frame)) !== inputSource) return;
    const hit = aim(frame, inputSource);
    const grip = gripPoint(frame, inputSource);
    const near = stand.near(grip);
    if (near || hit?.action === 'stand') {
      seat.begin(inputSource, raycaster.ray, hit?.distance, near ? grip : null);
      return;
    }
    if (seat.placing) {
      if (hit?.target) {
        seat.position.copy(hit.target);
        seat.placed = true;
        seat.cancel();
      }
      return;
    }
    if (hit?.ui) {
      if (hit.action?.startsWith('packs:')) {
        feedback = null;
        return panel.choose(hit.action);
      }
      if (hit.action) {
        const description = menu.choose(hit.action);
        feedback =
          hit.action.startsWith('depth:') && description
            ? { text: description, until: performance.now() + 3000 }
            : null;
      }
      return;
    }
    feedback = null;
    if (menu.placing && !room.locked) {
      if (hit && !hit.tooFar) menu.place(hit);
      return;
    }
    if (menu.page === 'height' && !room.locked) return measure(frame, inputSource);
    if (menu.modal || room.locked) return;
    if (hit?.tooFar) return outOfReach();
    if (!hit) {
      feedback = { text: 'Ziele auf die Spielfläche in deiner Nähe.', until: performance.now() + 2300 };
      return;
    }
    if (menu.page === 'models') menu.close();
    drag = { inputSource, origin: hit };
    if (api.down(hit)) {
      drag.anchor = point.clone();
      drag.turn = turnGesture(frame, inputSource, space, facing, performance.now());
    }
  }
  function move(hit, release, frame) {
    if (hit?.tooFar) {
      cancel();
      return outOfReach();
    }
    if (!hit || hit.ui) return cancel();
    const { origin } = drag;
    if (drag.turn) {
      const offset = drag.turn(frame, performance.now(), release);
      if (offset !== undefined) api.turn(offset);
      if (release) {
        api.up(origin);
        drag = null;
      }
      return;
    }
    // At small scales the tap tolerance must still cover a little physical
    // pinch jitter, regardless of how many road units that represents.
    const movement = Math.hypot(hit.x - origin.x, hit.z - origin.z) * content.scale.x;
    // Keep fine adjustments possible at the rim of the rotation handle.
    const threshold = origin.pick?.turn ? 0.0025 : origin.pick ? 0.006 : Math.max(0.018, 0.25 * content.scale.x);
    if (movement > threshold) drag.moved = true;
    if (release) {
      api.up(drag.moved ? hit : origin);
      drag = null;
    } else if (drag.moved) api.move(hit);
  }
  function end({ frame, inputSource }) {
    if (seat.grab?.source !== inputSource && drag?.inputSource !== inputSource) return;
    // A disconnected controller can still have a pose in the release
    // event, before the next animation frame has cancelled its gesture.
    if (!Array.from(session.inputSources).includes(inputSource)) return cancel();
    if (seat.grab?.source === inputSource) {
      if (aim(frame, inputSource)) seat.release();
      else seat.cancel();
      return;
    }
    move(aim(frame, inputSource), true, frame);
  }
  const events = new AbortController();
  const options = { signal: events.signal };
  session.addEventListener('selectstart', start, options);
  session.addEventListener('selectend', end, options);
  let wasHidden = false;
  session.addEventListener(
    'visibilitychange',
    () => {
      cancel();
      if (session.visibilityState === 'hidden') wasHidden = true;
      if (wasHidden && session.visibilityState === 'visible') {
        wasHidden = false;
        feedback = {
          text: 'Prüfe die Grenzen deines Spielbereichs in den XR-Einstellungen.',
          until: performance.now() + 5200,
        };
      }
    },
    options,
  );
  space.addEventListener(
    'reset',
    ({ transform }) => {
      cancel();
      seat.reset(transform);
      if (!transform || !initialized || room.anchor || room.locked) return;
      // WebXR reports the new origin in the previous coordinate system.
      // Convert back so the roads stay put when the headset recenters.
      const height = world.position.y;
      world.applyMatrix4(new THREE.Matrix4().fromArray(transform.matrix).invert());
      if (height === 0) world.position.y = 0;
      plane.constant = -world.position.y;
    },
    options,
  );
  session.addEventListener(
    'end',
    () => {
      events.abort();
      cancel();
      scene.remove(...overlays);
      tutorial?.dispose();
      panel?.dispose();
      stand.dispose();
      toolbar.dispose();
      pointer.group.traverse((child) => {
        child.geometry?.dispose();
        child.material?.dispose();
      });
      renderer.setClearColor(oldColor, oldAlpha);
      camera.copy(desktop, false);
      world.position.set(0, 0, 0);
      world.quaternion.identity();
    },
    { once: true },
  );

  return function update() {
    const frame = xr.getFrame();
    if (!frame) return;
    const now = performance.now();
    const viewer = frame.getViewerPose(space);
    track(viewer, now);
    if (initialized) {
      room.update(frame, head, Math.atan2(-forward.x, -forward.z));
      plane.constant = -world.position.y;
    }
    depth.update(viewer, world.position.y, menu.diagnostics, menu.range);
    if (room.locked && drag) cancel();
    menu.sync();
    hover.clear();
    pointer.group.visible = false;
    const tracked =
      viewer && session.visibilityState === 'visible'
        ? trackedSources(frame)
        : [];
    if (seat.grab && !tracked.includes(seat.grab.source)) seat.cancel();
    const active = input.pick(tracked, drag?.inputSource ?? seat.grab?.source);
    const hit = active && aim(frame, active, true);
    stand.paint(hit?.action === 'stand', hit?.target);
    if (menu.placing && hit && !hit.ui && !hit.tooFar) api.moveSample(hit);
    if (drag) move(hit, false, frame);
    if (hit?.action) hover.add(hit.action);
    api.hover(drag || menu.modal || hit?.ui || hit?.tooFar ? null : (hit ?? null));
    if (feedback && now >= feedback.until) feedback = null;
    const state = api.state();
    state.locked = room.locked;
    state.canMove = room.canMove;

    state.light = viewer ? updateLight(frame, now) : 'Standard';
    state.depth = depth;
    state.height = room.height;
    state.tutorial = menu.tutorialCue(state, active);
    const hint = menu.modal ? feedback?.text : room.hint || feedback?.text || state.message;
    if (toolbar.mesh.visible) {
      toolbar.paint(state, menu, hover, hint);
      panel?.paint(state, hit?.action);
    }
    const cue = menu.page === 'tutorial' ? { action: 'tutorial:start' } : state.tutorial;
    if (cue && !tutorial) tutorial = tutorialView(scene, toolbar, content);
    if (tutorial) {
      const busy = !viewer || session.visibilityState !== 'visible' || drag || seat.grab || seat.placing || room.locked;
      const side = active?.handedness;
      tutorial.update(cue, now, head, facing, side === 'left' || side === 'right' ? side : input.preferred, busy);
    }
  };
}

export function setupXR(context) {
  const { renderer, button, api } = context;
  const startDepth = createOcclusion(renderer, context.materials);
  button.hidden = false;
  let update;
  renderer.xr.enabled = true;
  // Three defaults to maximum peripheral resolution reduction. Roads often
  // sit below the centre of view, especially when looking across a table.
  renderer.xr.setFoveation(0.2);
  renderer.xr.setReferenceSpaceType('local-floor');
  button.disabled = false;
  button.addEventListener('click', async () => {
    button.disabled = true;
    let session;
    try {
      const request = await requestAR(navigator.xr);
      session = request.session;
      if (session.environmentBlendMode !== 'alpha-blend') {
        throw new Error('Passthrough unavailable');
      }
      await renderer.xr.setSession(session);
      update = playSession(context, session, startDepth(session, request.depthError));
      session.addEventListener(
        'end',
        () => {
          update = null;
          button.disabled = false;
        },
        { once: true },
      );
    } catch (error) {
      if (session) await session.end().catch(() => {});
      button.disabled = false;
      api.notify('Passthrough konnte nicht starten. Prüfe die XR-Berechtigung in deinem Browser.');
      console.warn('WebXR', error);
    }
  });

  return () => update?.();
}
