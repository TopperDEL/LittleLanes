import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const clamp = T.MathUtils.clamp;
const floor = new T.Plane(new T.Vector3(0, 1, 0), 0);
const up = new T.Vector3(0, 1, 0);

// All distances here are in room metres, independent of the city's scale,
// table height, tracking anchor or temporary tour.
export class StandPose {
  position = new T.Vector3();
  height = 1.24;
  yaw = 0;
  tilt = 0;
  ready = false;
  placing = false;
  grab = null;

  update(head, forward, dt) {
    if (!this.ready) {
      this.ready = true;
      this.height = clamp(head.y - 0.21, 0.78, 1.56);
      this.yaw = Math.atan2(-forward.x, -forward.z);
      this.position.set(-0.49, 0, -1.55).applyAxisAngle(up, this.yaw);
      this.position.x += head.x;
      this.position.z += head.z;
      dt = Infinity;
    }
    const dx = head.x - this.position.x, dz = head.z - this.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.15) return;
    const turn = Math.atan2(dx, dz) - this.yaw;
    const angle = Math.atan2(Math.sin(turn), Math.cos(turn));
    // Ignore a little sway. Only the sign swivels, never the base.
    const blend = this.placed || this.grab ? 1 : 1 - Math.exp(-8 * dt);
    this.placed = false;
    if (Math.abs(angle) > 0.055) this.yaw += angle * blend;
    const pitch = clamp(Math.atan2(this.height - head.y, distance), -0.46, 0.25);
    if (Math.abs(pitch - this.tilt) > 0.025) this.tilt += (pitch - this.tilt) * blend;
  }

  reset(transform) {
    this.cancel();
    if (!transform) this.ready = false;
    else if (this.ready) {
      this.position.applyMatrix4(new T.Matrix4().fromArray(transform.matrix).invert());
      this.position.y = 0;
    }
  }

  begin(source, ray, distance, grip) {
    if (this.placing) return this.cancel();
    const start = grip?.clone() ?? ray.at(distance, new T.Vector3());
    this.grab = { source, distance, direct: !!grip, start, base: this.position.clone(), moved: false };
  }

  drag(ray, head, grip) {
    const g = this.grab;
    if (!g) return;
    if (g.direct && !grip) return this.cancel();
    const at = g.direct ? grip : ray.at(g.distance, new T.Vector3());
    const dx = at.x - g.start.x, dz = at.z - g.start.z;
    if (!g.moved && Math.hypot(dx, dz) < 0.04) return;
    g.moved = true;
    const x = g.base.x + dx, z = g.base.z + dz;
    if (Math.hypot(x - head.x, z - head.z) >= 0.46) this.position.set(x, 0, z);
  }

  release() {
    // A quick click offers precise relocation even across the room.
    this.placed = !!this.grab?.moved;
    this.placing = !!this.grab && !this.grab.moved;
    this.grab = null;
  }

  target(ray, head) {
    const at = ray.intersectPlane(floor, new T.Vector3());
    if (at && at.distanceTo(ray.origin) <= 15 && Math.hypot(at.x - head.x, at.z - head.z) >= 0.65)
      return at;
  }

  cancel() {
    if (this.grab) this.position.copy(this.grab.base);
    this.grab = null;
    this.placing = false;
  }
}

export function menuStand(panel) {
  const pose = new StandPose(), root = new T.Group(), sign = new T.Group();
  root.name = 'menu-stand';
  root.visible = false;
  root.add(sign);
  sign.add(panel);
  const materials = new Set(), geometries = new Set();
  function piece(geometry, color, y, z = 0) {
    const material = new T.MeshBasicMaterial({ color, toneMapped: false });
    materials.add(material);
    geometries.add(geometry);
    const part = new T.Mesh(geometry, material);
    part.position.set(0, y, z);
    root.add(part);
    return part;
  }
  const navy = 0x203654, yellow = 0xffcf38;
  const disc = (r, h, color, y) => piece(new T.CylinderGeometry(r, r + 0.008, h, 32), color, y);
  disc(0.224, 0.037, navy, 0.019);
  disc(0.206, 0.02, yellow, 0.047);
  disc(0.105, 0.049, navy, 0.081);
  const mast = disc(0.028, 1, navy, 0);
  mast.position.z = -0.045;
  const grip = piece(new RoundedBoxGeometry(0.54, 0.102, 0.076, 3, 0.038), navy, 0);
  const bar = piece(new RoundedBoxGeometry(0.524, 0.086, 0.068, 3, 0.033), yellow, 0, 0.012);
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  const label = piece(new T.PlaneGeometry(0.49, 0.071), 0xffffff, 0, 0.048);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  label.material.map = texture;
  label.material.transparent = true;
  label.material.depthWrite = false;
  const ring = piece(new T.RingGeometry(0.18, 0.23, 36), yellow, 0.014);
  root.remove(ring);
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  let previous;
  function paint(over, target) {
    ring.visible = !!target;
    if (target) ring.position.set(target.x, 0.014, target.z);
    const text = pose.grab ? 'Loslassen zum Abstellen' : pose.placing ? 'Auf Boden tippen  ·  ×' : '✥   Menü verschieben';
    bar.material.color.setHex(over || pose.grab || pose.placing ? 0x7eefcf : yellow);
    if (previous === text) return;
    previous = text;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#203654';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 64px nunito, sans-serif';
    ctx.fillText(text, 384, 58, 700);
    texture.needsUpdate = true;
  }
  function update(head, forward, dt) {
    pose.update(head, forward, dt);
    root.position.copy(pose.position);
    root.rotation.y = pose.yaw;
    sign.position.y = pose.height;
    sign.rotation.x = pose.tilt;
    mast.scale.y = pose.height;
    mast.position.y = pose.height / 2;
    grip.position.y = bar.position.y = label.position.y = pose.height - 0.339;
    root.visible = panel.visible = true;
    root.updateMatrixWorld(true);
  }
  function near(point) {
    if (!point) return false;
    const at = root.worldToLocal(point.clone());
    return Math.hypot(Math.max(0, Math.abs(at.x) - 0.23), at.y - grip.position.y, at.z) < 0.092;
  }
  function hit(raycaster) {
    return raycaster.intersectObject(grip, false)[0]?.distance;
  }
  function dispose() {
    for (const resource of [...materials, ...geometries, texture]) resource.dispose();
  }
  return { pose, root, ring, hit, near, update, paint, dispose };
}
