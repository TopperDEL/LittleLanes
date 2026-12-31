import { roomLight } from './light.js';
import { Room } from './room.js';
import { HandInput, PalmMenuTracker } from './input.js';
import { createOcclusion, requestAR } from './occlusion.js';
import { BuildMenu } from './menu.js';
import { makeToolbar } from './toolbar.js';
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
  const menu = new BuildMenu(api, room, depth, () => session.end());
  const pointer = makePointer();
  const overlays = [toolbar.mesh, pointer.group];
  scene.add(...overlays);
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0));
  const point = new THREE.Vector3();
  const hover = new Set();
  const origin = new THREE.Vector3();
  const head = new THREE.Vector3();
  const forward = new THREE.Vector3();
  let drag,
    feedback,
    initialized = false;
  let following = false,
    lastFrame = 0;

  function cancel() {
    palmMenu.reset();
    drag = feedback = null;
    menu.close();
    api.cancel();
  }
  function setHeight(height) {
    cancel();
    room.setHeight(height);
    plane.constant = -height;
  }
  const palmMenu = new PalmMenuTracker();
  let holder,
    handMode = false;
  function followHead(viewer, now, sources, frameForHands) {
    if (!viewer) {
      toolbar.mesh.visible = false;
      palmMenu.reset();
      holder = null;
      return;
    }
    const { position, orientation } = viewer.transform;
    head.copy(position);
    forward.set(0, 0, -1).applyQuaternion(orientation);
    const yaw = Math.atan2(-forward.x, -forward.z);
    const panel = toolbar.mesh;
    const dt = Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;
    if (!initialized) {
      world.position.set(position.x, 0, position.z);
      world.rotation.y = yaw;
      origin.copy(head);
      panel.rotation.y = yaw;
      initialized = true;
    }
    // Keep the last input mode across brief tracking gaps.
    if (sources.length) handMode = sources.some((s) => s.hand);
    if (handMode) {
      panel.visible = false;
      if (drag) {
        palmMenu.reset();
        holder = null;
        return;
      }
      holder = palmMenu.update(frameForHands, space, sources, head, now);
      if (holder) {
        panel.scale.setScalar(0.26);
        panel.position.copy(palmMenu.position);
        panel.quaternion.copy(palmMenu.rotation);
        panel.updateMatrixWorld(true);
        panel.visible = true;
      }
      return;
    }
    palmMenu.reset();
    holder = null;
    if (!panel.visible || panel.scale.x !== 1) {
      panel.scale.setScalar(1);
      panel.rotation.set(0, yaw, 0);
      origin.copy(head);
      panel.visible = true;
      panel.position.copy(head);
      panel.translateZ(-1.38);
      panel.position.y += 0.035;
      panel.updateMatrixWorld(true);
    }
    // Dead zones keep the controls stationary during small movements.
    // Turning or walking shifts only the toolbar, never the town.
    const delta = THREE.MathUtils.euclideanModulo(yaw - panel.rotation.y + Math.PI, 2 * Math.PI) - Math.PI;
    const angle = Math.abs(delta),
      distance = origin.distanceTo(head);
    if (angle > 0.55 || distance > 0.31) following = true;
    if (angle < 0.02 && distance < 0.02) following = false;
    if (!following || drag || (hover.size && angle < 1 && distance < 0.65)) return;
    const weight = 1 - Math.exp(-5 * dt);
    origin.lerp(head, weight);
    panel.rotation.y += delta * weight;
    panel.position.copy(origin);
    panel.translateZ(-1.38);
    panel.position.y += 0.035;
    panel.updateMatrixWorld(true);
  }

  function aim(frame, source, draw = false) {
    if (!initialized || session.visibilityState !== 'visible') return;
    const pose = frame.getPose(source.targetRaySpace, space);
    if (!pose) return;
    const ray = raycaster.ray;
    input.aim(ray, source, pose, performance.now());
    const hit = toolbar.mesh.visible && toolbar.hit(raycaster);
    if (hit) {
      const action = hit.action;
      if (action !== undefined) {
        if (draw) pointer.draw(ray, hit.distance, true);
        return { ui: true, action };
      }
    }
    if (source !== input.source) return;
    // Keep a short beam visible even if the ray misses the play area.
    if ((menu.modal && menu.page !== 'place') || room.locked || !ray.intersectPlane(plane, point)) {
      if (draw) pointer.draw(ray);
      return;
    }
    const distance = point.distanceTo(ray.origin);
    if (distance > MAX_RAY_METRES) {
      if (draw) pointer.draw(ray);
      return { tooFar: true };
    }
    if (menu.page === 'place') world.worldToLocal(point);
    else content.worldToLocal(point);
    if (draw) pointer.draw(ray, distance, !!drag);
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
  function start({ frame, inputSource }) {
    if (drag || !initialized || session.visibilityState !== 'visible') return;
    if (inputSource !== input.source) return;
    const hit = aim(frame, inputSource);
    if (hit?.ui) {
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
    if (menu.page === 'place' && !room.locked) {
      if (hit && !hit.tooFar && api.placeSample()) menu.close();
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
    api.down(hit);
  }
  function move(hit, release) {
    if (hit?.tooFar) {
      cancel();
      return outOfReach();
    }
    if (!hit || hit.ui) return cancel();
    const { origin } = drag;
    // At small scales the tap tolerance must still cover a little physical
    // pinch jitter, regardless of how many road units that represents.
    const movement = Math.hypot(hit.x - origin.x, hit.z - origin.z) * content.scale.x;
    if (movement > Math.max(0.018, 0.25 * content.scale.x)) drag.moved = true;
    if (release) {
      api.up(drag.moved ? hit : origin);
      drag = null;
    } else if (drag.moved) api.move(hit);
  }
  function end({ frame, inputSource }) {
    if (drag?.inputSource === inputSource) move(aim(frame, inputSource), true);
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
    const sources = Array.from(session.inputSources);
    followHead(viewer, now, sources, frame);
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
        ? sources.filter((source) => frame.getPose(source.targetRaySpace, space))
        : [];
    const active = input.pick(sources, tracked, drag?.inputSource, holder);
    const hit = active && aim(frame, active, true);
    if (menu.page === 'place' && hit && !hit.ui && !hit.tooFar) api.moveSample(hit);
    if (drag) move(hit, false);
    if (hit?.action) hover.add(hit.action);
    api.hover(drag || menu.modal || hit?.ui || hit?.tooFar ? null : (hit ?? null));
    if (feedback && now >= feedback.until) feedback = null;
    const state = api.state();
    state.locked = room.locked;
    state.canMove = room.canMove;

    state.light = viewer ? updateLight(frame, now) : 'Standard';
    state.depth = depth;
    state.height = room.height;
    const missing = holder && !active ? 'Zeige mit der anderen Hand auf das Menü.' : '';
    const hint = menu.modal ? feedback?.text : room.hint || feedback?.text || missing || state.message;
    if (toolbar.mesh.visible) toolbar.paint(state, menu, hover, hint);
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
