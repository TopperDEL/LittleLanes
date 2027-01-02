import * as T from 'three';
import { distance, radius } from './map.js';
import { heightAt } from './terrain.js';
import { hitNote } from './music.js';
import { pickToy } from './placement.js';
import { isAnimal } from './wildlife.js';
import { batch } from './land.js';
import { isParkingLot } from './parking.js';
import { parkingModel } from './parking-view.js';
import { makeModel, parts } from './models.js';
import { editGuide, knobAt, KNOB_HIT, POINT_HIT } from './edit-guide.js';
import { canTurn, moveToy, previewSize } from './edit-toys.js';
import { waypoints, moveWaypoint } from './waypoints.js';

const labels = {
  road: 'Straßenpunkt', rail: 'Gleispunkt', river: 'Flusspunkt', lake: 'Uferpunkt',
  fence: 'Zaunpfosten', runway: 'Bahnende',
};
const freeCar = car => !car.hidden && car.parking == null && car.ferry == null;
const neutral = 'Spielzeug oder Punkt greifen und verschieben.';

// Each grip is a transaction. The saved town stays untouched while aiming,
// even when tracking is lost, the menu opens or the hand returns to start.
export function moveMode(world, material) {
  const guide = editGuide(world), models = new Map();
  const raycaster = new T.Raycaster(), ray = raycaster.ray;
  const inverse = new T.Matrix4(), point = new T.Vector3(), plane = new T.Plane(new T.Vector3(0, 1, 0));
  let town, visible, land, traffic, handles, slots, selected, pinned, grip, ghost, lifted, tip;

  function sync(layout, view, landscape, simulation) {
    town = layout;
    visible = view;
    land = landscape;
    traffic = simulation;
    handles = waypoints(town, visible);
    slots = [];
    for (const list of ['items', 'notes', 'cars']) {
      const live = list === 'cars';
      for (const source of visible[list] ?? []) {
        const pose = live && traffic.cars.find(c => c.id === source.id);
        if (live && !pose) continue;
        const toy = { ...source, type: live ? 'car' : source.type };
        toy.y = list === 'items' && toy.type !== 'airfield' ? heightAt(visible, toy) : 0;
        slots.push({ list, index: town[list].indexOf(source), toy, pose });
      }
    }
    selected = null;
    pinned = false;
    tip = neutral;
    guide.hide();
  }

  function updatePose(slot) {
    const { toy } = slot;
    const pose = isAnimal(toy) ? land.animals.get(toy.id) : slot.pose;
    if (!pose) return toy;
    if (slot.list === 'cars' && !freeCar(pose)) return;
    toy.x = pose.x;
    toy.z = pose.z;
    toy.yaw = pose.yaw;
    toy.y = slot.list === 'cars' ? pose.height ?? 0 : heightAt(visible, toy) + (pose.y ?? 0);
    return toy;
  }

  // The town is batched for rendering. Use one lazy, reusable picking
  // mesh per toy type so roof and side hits work from across the room.
  function model(toy) {
    const season = toy.type === 'winter' ? land.season : '';
    const key = toy.type + '/' + toy.variant + '/' + season + (toy.curb ? '/curb' : '');
    if (!models.has(key)) {
      const original = isParkingLot(toy) ? parkingModel(parts, toy.variant, !!toy.curb) : makeModel(toy.type, toy.variant, season);
      if (toy.type === 'airfield') original.remove(original.getObjectByName('plane'));
      models.set(key, batch(original));
    }
    const mesh = models.get(key), scale = previewSize(visible, toy);
    mesh.scale.set(scale.x, 1, scale.z);
    mesh.position.set(toy.x, toy.y, toy.z);
    mesh.rotation.y = toy.yaw ?? 0;
    mesh.updateMatrixWorld(true);
    return mesh;
  }

  function hit({ ray: incoming }) {
    world.updateWorldMatrix(true, false);
    ray.copy(incoming).applyMatrix4(inverse.copy(world.matrixWorld).invert());
    const result = pick => ({ point: world.localToWorld(point.clone()), pick });
    if (grip) {
      // Continue on the horizontal plane through the actual grab point.
      // Projecting a grabbed roof onto the floor would shift it sideways.
      plane.constant = -grip.height;
      return ray.intersectPlane(plane, point) ? result() : { miss: true };
    }
    const focus = selected && updatePose(selected);
    if (focus && canTurn(focus)) {
      const knob = knobAt(focus);
      point.set(knob.x, knob.y, knob.z);
      if (ray.distanceSqToPoint(point) <= KNOB_HIT ** 2) {
        plane.constant = -knob.y;
        if (ray.intersectPlane(plane, point)) return result({ ...selected, turn: true });
      }
    }
    let handle, closest = POINT_HIT ** 2;
    for (const h of handles) {
      point.set(h.x, h.y ?? 0.095, h.z);
      const gap = ray.distanceSqToPoint(point);
      if (gap < closest) {
        closest = gap;
        handle = h;
      }
    }
    let best, slot;
    for (const candidate of slots) {
      const toy = updatePose(candidate);
      if (!toy) continue;
      point.set(toy.x, toy.y + 1.5, toy.z);
      const extent = toy.type === 'airfield' ? (toy.length ?? 8) / 2 : radius(toy);
      if (ray.distanceSqToPoint(point) > (extent + 3) ** 2) continue;
      const surface = raycaster.intersectObject(model(toy), false)[0];
      if (surface && (!best || surface.distance <= best.distance)) {
        best = surface;
        slot = candidate;
      }
    }
    // The painted disc is always reachable. Its extra hit margin must
    // not swallow a car or a roof that overlaps the edge of the disc.
    if (handle && (!slot || closest <= 0.38 ** 2)) {
      plane.constant = -(handle.y ?? 0.095);
      if (ray.intersectPlane(plane, point)) return result({ handle });
    }
    if (slot) {
      point.copy(best.point);
      return result(slot);
    }
  }

  // Aiming at the footprint also works for small toys, open framework
  // and models whose animated parts are elsewhere at the moment.
  function pick(p) {
    if (p.pick) return p.pick;
    if (selected && canTurn(selected.toy) && distance(knobAt(selected.toy), p) <= KNOB_HIT)
      return { ...selected, turn: true };
    let handle, gap = POINT_HIT;
    for (const h of handles) {
      const d = distance(p, h);
      if (d < gap) { gap = d; handle = h; }
    }
    if (handle) return { handle };
    const car = slots.find(s => s.list === 'cars' && freeCar(s.pose) && distance(p, s.pose) <= 0.64);
    if (car) return car;
    const item = pickToy(visible.items, land.animals, p);
    if (item >= 0) return slots[item];
    const note = hitNote(visible, p);
    if (note >= 0) return slots.find(s => s.list === 'notes' && s.index === note);
  }

  function hover(p) {
    if (!p) return guide.hide();
    const target = pick(p);
    // A tap pins the knob while the pointer crosses a neighbouring toy
    // or a road on the way to it. A new pinch always grabs its own hit.
    const previous = selected && updatePose(selected);
    if (!previous || distance(previous, p) > radius(previous) + 2.2) {
      selected = null;
      pinned = false;
    }
    if (!pinned && target?.toy && !target.turn) selected = target;
    const toy = selected && updatePose(selected);
    const rotate = selected && canTurn(toy);
    tip = target?.turn ? 'Gelben Knopf greifen und im Kreis ziehen.' :
      target?.handle ? labels[target.handle.kind] + ' greifen und ziehen.' :
      rotate ? 'Objekt ziehen oder am gelben Knopf drehen.' : neutral;
    guide.show({ cursor: p, handles, active: target?.handle, toy: selected && toy, rotate, turning: target?.turn });
  }

  function down(p) {
    const target = pick(p);
    pinned = false;
    if (!target) {
      selected = null;
      guide.hide();
      return false;
    }
    const toy = target.toy && { ...updatePose(target) };
    grip = { ...target, origin: p, toy, height: p.y ?? toy?.y ?? 0 };
    selected = target.toy ? slots.find(s => s.toy === target.toy) : null;
    tip = target.turn ? 'Im Kreis ziehen und zum Drehen loslassen.' : 'Zum Absetzen loslassen.';
    return true;
  }

  function showToy(toy, invalid) {
    if (!ghost) {
      // Only unbatch on the first actual movement. Keep the rest of the
      // town and its traffic in place throughout the grip.
      if (isAnimal(toy)) land.showAnimals(toy.id);
      else if (grip.list !== 'cars') {
        const list = grip.list, source = town[list][grip.index];
        land.rebuild({ ...visible, [list]: visible[list].filter(o => o !== source) }, traffic.time);
        lifted = true;
      }
      ghost = model(toy).clone();
      ghost.material = material;
      ghost.castShadow = false;
      world.add(ghost);
    }
    if (isParkingLot(toy)) ghost.geometry = model(toy).geometry;
    const scale = previewSize(visible, toy);
    ghost.scale.set(scale.x, 1, scale.z);
    ghost.position.set(toy.x, toy.y + 0.065, toy.z);
    ghost.rotation.y = toy.yaw ?? 0;
    material.color.setHex(invalid ? 0xff5050 : 0xffffff);
  }

  function waypoint(p) {
    const { handle, origin } = grip;
    return { kind: handle.kind, x: handle.x + p.x - origin.x, z: handle.z + p.z - origin.z };
  }

  function move(p) {
    const active = grip.handle && waypoint(p);
    const { toy, error, lines } = active ? moveWaypoint(town, grip.handle, active, true) : moveToy(town, grip, p, true);
    if (toy) showToy(toy, error);
    tip = error || (grip.turn ? 'Ausrichtung ' + (Math.round(toy.yaw * 180 / Math.PI) + 360) % 360 + '°' :
      'Zum Absetzen loslassen.');
    guide.show({ active, toy, moving: true, rotate: toy && canTurn(toy), turning: grip.turn, invalid: !!error, lines });
  }

  function clear(restore) {
    if (ghost) world.remove(ghost);
    if (restore && ghost && grip.toy && isAnimal(grip.toy)) land.showAnimals();
    if (restore && lifted) land.rebuild(visible, traffic.time);
    material.color.setHex(0xffffff);
    lifted = false;
    grip = ghost = null;
    tip = neutral;
    guide.hide();
  }

  function release(p, commit) {
    const { origin, handle, list, index } = grip;
    let result, committed = false;
    if (distance(p, origin) > 0.001) {
      if (handle) {
        result = moveWaypoint(town, handle, waypoint(p));
        result.resetCars = handle.kind === 'road' || (!!town.ferries?.length && ['river', 'lake'].includes(handle.kind));
      } else result = moveToy(town, grip, p);
      if (result.next) committed = commit(result);
    }
    clear(!committed);
    if (list) selected = slots.find(s => s.list === list && s.index === index);
    if (selected) {
      const toy = updatePose(selected);
      pinned = toy && canTurn(toy);
      if (toy) guide.show({ toy, rotate: canTurn(toy) });
    }
    return result?.error;
  }

  function cancel() {
    clear(true);
    selected = null;
    pinned = false;
  }

  function close() {
    cancel();
    for (const mesh of models.values()) mesh.geometry.dispose();
    models.clear();
    handles = slots = town = visible = traffic = land = null;
  }

  return { sync, hover, down, move, release, hit, cancel, close,
    get tip() { return tip; },
    get liftedCar() { return ghost && grip?.list === 'cars' ? grip.toy.id : null; },
  };
}
