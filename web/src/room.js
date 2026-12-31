import { CityAnchors } from './city-anchors.js';
import { occupied } from './map.js';

// One floor anchor defines the coordinate system for all roads, cars and props.
// Its identifier is scoped to the site and headset. Never use a previous
// session's local-floor coordinates as proof of being in the same room.
export class Room {
  constructor(session, space, world, api) {
    Object.assign(this, { session, space, world, api });
    this.cities = new CityAnchors(session, space);
    this.generation = 0;
    this.saved = api.begin();
    this.height = 0;
    this.change('new');
    // A cached pose is valid only in the same local-floor coordinate system.
    this.lastTracked = -Infinity;
    const invalidate = () => {
      this.lastTracked = -Infinity;
    };
    space.addEventListener?.('reset', invalidate);
    session.addEventListener('visibilitychange', invalidate);
    if (occupied(this.saved)) this.restore();
    session.addEventListener(
      'end',
      () => {
        this.generation++;
        space.removeEventListener?.('reset', invalidate);
        session.removeEventListener('visibilitychange', invalidate);
      },
      { once: true },
    );
  }
  get locked() {
    return !this.placement && ['search', 'missing', 'lost', 'seeking', 'holding'].includes(this.phase);
  }
  get canMove() {
    return ['missing', 'lost', 'search'].includes(this.phase);
  }
  change(phase, hint = '') {
    this.phase = phase;
    this.hint = hint;
    if (!this.placement) this.world.visible = !this.locked || phase === 'holding';
  }
  async restore() {
    const token = ++this.generation;
    this.anchor = null;
    this.lastTracked = -Infinity;
    this.change('search', 'Schau dich um. Dein Gerät sucht deine Stadt …');
    const id = this.saved?.handleId;
    this.handle = id;
    this.started = performance.now();
    try {
      if (!id || !this.session.restorePersistentAnchor) throw new Error('No persistent anchor');
      const anchor = await this.session.restorePersistentAnchor(id);
      if (token === this.generation) this.anchor = anchor;
    } catch {
      if (token === this.generation)
        this.change(
          'missing',
          id
            ? 'Ort nicht gefunden. „Laden“ erneut versuchen oder „Hierher“ wählen.'
            : 'Kein Raumanker vorhanden. Mit „Hierher“ die Stadt neu platzieren.',
        );
    }
  }
  setHeight(y) {
    this.height = y;
    this.world.position.y = y;
    this.api.setHeight(y);
  }
  // An explicit double-confirmation is required before relocating a lost save.
  relocate() {
    const wasLost = this.phase === 'lost';
    this.generation++;
    this.anchor = null;
    if (!wasLost) this.api.restore();
    this.height = wasLost ? this.height : this.saved?.height || 0;
    this.lastTracked = -Infinity;
    this.handle = null;
    this.api.setHandle(null);
    this.change('seeking');
  }
  async pin(frame) {
    const token = ++this.generation;
    this.change('pinning', 'Raumanker wird gespeichert …');
    this.started = performance.now();
    let anchor;
    try {
      const { x, z } = this.world.position,
        q = this.world.quaternion;
      const pose = new XRRigidTransform({ x, y: 0, z }, { x: q.x, y: q.y, z: q.z, w: q.w });
      anchor = await frame.createAnchor(pose, this.space);
      if (token !== this.generation) return;
      const id = await anchor.requestPersistentHandle();
      if (token !== this.generation) return;
      if (!id || !this.api.setHandle(id)) throw new Error('Not saved');
      this.anchor = anchor;
      this.handle = id;
      this.change('ready');
      this.api.notify('Stadt und Raumanker gespeichert.');
    } catch {
      if (token !== this.generation) return;
      this.change('local');
      this.api.notify('Kein Raumanker verfügbar. Beim Laden den Ort neu wählen.', 5200);
    }
  }
  beginPlacement(height) {
    // Preview in local-floor, even if the previous city is still missing.
    // Keep its anchor alive until the new position has been confirmed.
    const { position, quaternion } = this.world;
    this.placement = { position: position.clone(), quaternion: quaternion.clone() };
    this.world.position.set(this.viewer?.x ?? 0, height, this.viewer?.z ?? 0);
    this.world.rotation.set(0, this.viewerYaw ?? 0, 0);
    this.world.visible = true;
  }
  cancelPlacement() {
    if (!this.placement) return;
    this.world.position.copy(this.placement.position);
    this.world.quaternion.copy(this.placement.quaternion);
    this.placement = null;
    this.world.visible = !this.locked || this.phase === 'holding';
  }
  openCity(data, match) {
    // Do not release the current world if committing the autosave fails.
    this.api.loadCity(data);
    this.generation++;
    this.placement = null;
    this.height = data.height ?? 0;
    this.handle = match ? data.handleId : null;
    this.anchor = match?.anchor;
    this.lastTracked = -Infinity;
    if (match) this.follow(match.pose);
    else this.change('new');
  }
  follow(pose) {
    this.lastTracked = performance.now();
    this.change('ready');
    const { position, orientation: q } = pose.transform;
    this.world.position.set(position.x, position.y + this.height, position.z);
    this.world.rotation.set(0, Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)), 0);
  }
  // Bridge brief anchor gaps only while the headset still tracks the floor.
  // Never extrapolate movement, accept edits, or override headset visibility.
  update(frame, head, yaw) {
    this.viewer = head;
    this.viewerYaw = yaw;
    if (this.placement) return;
    this.cities.update(frame, head, this.anchor, this.handle);
    if (this.phase === 'seeking') {
      this.world.position.set(head.x, this.height, head.z);
      this.world.rotation.set(0, yaw, 0);
      this.change('new');
    }
    if (this.phase === 'new' && this.api.state().occupied) this.pin(frame);
    if (this.phase === 'search' && performance.now() - this.started > 15000) {
      this.generation++;
      this.anchor = null;
      this.change('missing', 'Raumanker nicht gefunden. „Laden“ wiederholen oder „Hierher“ wählen.');
    }
    if (this.phase === 'pinning' && performance.now() - this.started > 15000) {
      this.generation++;
      this.change('local');
      this.api.notify('Speichern des Raumankers hat zu lange gedauert.', 5000);
    }
    if (!this.anchor) return;
    let pose;
    try {
      pose = frame.getPose(this.anchor.anchorSpace, this.space);
    } catch {
      /* Untracked */
    }
    if (!pose || pose.emulatedPosition) {
      if (this.phase === 'ready' || this.phase === 'holding') {
        if (this.phase === 'ready') this.api.cancel();
        const viewer = this.session.visibilityState === 'visible' && frame.getViewerPose?.(this.space);
        if (viewer && !viewer.emulatedPosition && performance.now() - this.lastTracked < 1200) {
          this.change('holding', 'Suche Raumanker …');
        } else {
          this.change('lost', 'Raumanker verloren. Schau dich im Raum um.');
        }
      }
      return;
    }
    if (this.phase === 'search') {
      this.api.restore();
      this.height = this.saved.height || 0;
      this.api.notify('Stadt am gespeicherten Ort gefunden.');
    }
    this.follow(pose);
  }
}
