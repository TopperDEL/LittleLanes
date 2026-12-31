// Recognition is only a hint. A persistent handle alone says nothing about
// the current room, and a nearby anchor can also be across a doorway.
const range = 8;
const maxPending = 2;
const maxWaitMs = 5000;
const checksPerFrame = 4;

function nearbyPose(frame, space, head, anchor) {
  try {
    const pose = frame.getPose(anchor.anchorSpace, space);
    if (!pose || pose.emulatedPosition) return;
    const p = pose.transform.position;
    if (Math.hypot(p.x - head.x, p.y - head.y, p.z - head.z) <= range) return pose;
  } catch {
    // Runtime tracking may disappear between frames.
  }
}

export class CityAnchors {
  constructor(session, space) {
    this.session = session;
    this.space = space;
    this.matches = new Map();
    this.clear();
    const invalidate = () => this.matches.clear();
    session.addEventListener?.('visibilitychange', invalidate);
    space.addEventListener?.('reset', invalidate);
    session.addEventListener?.('end', () => {
      this.ended = true;
      this.clear();
      session.removeEventListener?.('visibilitychange', invalidate);
      space.removeEventListener?.('reset', invalidate);
    }, { once: true });
  }

  clear() {
    // Drop references only. The room may still be using the same XRAnchor.
    this.matches.clear();
    this.handles = new Map();
    this.queue = [];
    this.cursor = 0;
    this.pending = new Set();
  }

  setEntries(entries) {
    this.clear();
    if (this.ended) return;
    for (const { handleId } of entries) {
      if (typeof handleId !== 'string' || !handleId || this.handles.has(handleId)) continue;
      this.handles.set(handleId, {});
      this.queue.push(handleId);
    }
  }

  here(handleId) {
    return this.matches.has(handleId);
  }

  located(handleId) {
    return this.matches.get(handleId);
  }

  async probe(handle, record) {
    record.requested = true;
    record.started = performance.now();
    this.pending.add(record);
    try {
      const anchor = await this.session.restorePersistentAnchor(handle);
      if (this.pending.has(record)) record.anchor = anchor;
    } catch {
      // Unavailable handles remain selectable for manual placement.
    } finally {
      this.pending.delete(record);
    }
  }

  update(frame, head, currentAnchor, currentHandleId) {
    if (!this.queue.length) return false;
    let viewer;
    try {
      if (this.session.visibilityState === 'visible' && (!frame.session || frame.session === this.session))
        viewer = frame.getViewerPose(this.space);
    } catch {
      // An expired XRFrame cannot establish that the city is nearby.
    }
    if (!viewer || viewer.emulatedPosition || !head) {
      const changed = this.matches.size > 0;
      this.matches.clear();
      return changed;
    }

    // A runtime may leave a lookup unresolved when tracking is lost. Give
    // other records a turn and discard any eventual late response.
    const now = performance.now();
    for (const record of this.pending) {
      if (now - record.started > maxWaitMs) this.pending.delete(record);
    }
    let changed = false;
    const active = currentAnchor && this.handles.has(currentHandleId) ? currentHandleId : null;
    // Recheck every highlighted handle on this frame. Probe other handles
    // round-robin so browsing many saves does not stall the XR render loop.
    for (const [id, match] of this.matches) {
      const anchor = id === active ? currentAnchor : this.handles.get(id).anchor;
      const pose = anchor && nearbyPose(frame, this.space, head, anchor);
      if (pose) {
        match.anchor = anchor;
        match.pose = pose;
      } else {
        this.matches.delete(id);
        changed = true;
      }
    }
    if (active && !this.matches.has(active)) {
      const pose = nearbyPose(frame, this.space, head, currentAnchor);
      if (pose) {
        this.matches.set(active, { anchor: currentAnchor, pose });
        changed = true;
      }
    }
    const checks = Math.min(checksPerFrame, this.queue.length);
    for (let i = 0; i < checks; i++) {
      const id = this.queue[this.cursor];
      this.cursor = (this.cursor + 1) % this.queue.length;
      if (id === active || this.matches.has(id)) continue;
      const record = this.handles.get(id);
      const pose = record.anchor && nearbyPose(frame, this.space, head, record.anchor);
      if (pose) {
        this.matches.set(id, { anchor: record.anchor, pose });
        changed = true;
      } else if (!record.requested && this.pending.size < maxPending && this.session.restorePersistentAnchor) {
        this.probe(id, record);
      }
    }
    return changed;
  }
}
