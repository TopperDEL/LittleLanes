// One floor anchor defines the coordinate system for all roads, cars and props.
// Its identifier is scoped to the site and headset. Never use a previous
// session's local-floor coordinates as proof of being in the same room.
export class Room {
  constructor(session, space, world, api) {
    Object.assign(this, { session, space, world, api });
    this.generation = 0;
    this.saved = api.begin();
    this.height = 0;
    this.change('new');
    if (this.saved?.items.length || this.saved?.edges.length) this.restore();
    session.addEventListener(
      'end',
      () => {
        this.generation++;
      },
      { once: true },
    );
  }
  get locked() {
    return ['search', 'missing', 'lost', 'seeking'].includes(this.phase);
  }
  get canMove() {
    return ['missing', 'lost', 'search'].includes(this.phase);
  }
  change(phase, hint = '') {
    this.phase = phase;
    this.hint = hint;
    this.world.visible = !this.locked;
  }
  async restore() {
    const token = ++this.generation;
    this.anchor = null;
    this.change('search', 'Schau dich um. Die Quest sucht deine Stadt …');
    const id = this.saved?.handleId;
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
      this.change('ready');
      this.api.notify('Stadt und Raumanker gespeichert.');
    } catch {
      if (token !== this.generation) return;
      this.change('local');
      this.api.notify('Kein Raumanker verfügbar. Beim Laden den Ort neu wählen.', 5200);
    }
  }
  // Called only during a live XR frame. Pose loss hides the whole layout
  // immediately, but the menu stays accessible and no save data is changed.
  update(frame, head, yaw) {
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
      if (this.phase === 'ready') {
        this.api.cancel();
        this.change('lost', 'Raumanker verloren. Schau dich im Raum um.');
      }
      return;
    }
    if (this.phase === 'search') {
      this.api.restore();
      this.height = this.saved.height || 0;
      this.api.notify('Stadt am gespeicherten Ort gefunden.');
    }
    this.change('ready');
    const { position, orientation: q } = pose.transform;
    // Keep the entire walking surface level even if the room estimate tilts.
    this.world.position.set(position.x, position.y + this.height, position.z);
    this.world.rotation.set(0, Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)), 0);
  }
}
