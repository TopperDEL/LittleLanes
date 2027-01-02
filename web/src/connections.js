import { addPath, addSpan, distance, reservedEnd, roadEnds, roadStroke, snap, SNAP_RADIUS, RELEASE_DISTANCE } from './map.js';
import { canDrawTrack, trackEnds, trackSnap } from './rail.js';
import { addWater, riverEnds, riverSnap } from './water.js';
import { validNotes } from './music.js';
import { validParking } from './parking.js';
import { ferryConflict } from './ferry.js';
import { validFreight } from './freight.js';
import { validTerrain } from './terrain.js';
import { validMeadows } from './meadow.js';

// Decoration can overlap. Functional links must survive a road split,
// a river merge, an erase or a resize, both in preview and on release.
export function layoutError(town) {
  if (ferryConflict(town) || !validFreight(town))
    return 'Halte den Schiffsweg und beide Anleger frei. Entferne bei Bedarf zuerst das Schiff.';
  if (!validTerrain(town)) return 'Prüfe die Größe deiner Berge.';
  if (!validMeadows(town)) return 'Prüfe die Größe deiner Wiesen.';
  if (!validParking(town)) return 'Halte die Zufahrt frei oder entferne zuerst den Parkplatz oder das Parkhaus.';
  if (!validNotes(town)) return 'Entferne zuerst die betroffenen Klangplatten.';
  return '';
}

export function roadEdit(next, path, mode, drawing) {
  const end = path.at(-1);
  if (path.length < 2 || (path.length === 2 && distance(path[0], end) < RELEASE_DISTANCE))
    return 'Wähle einen etwas weiter entfernten Endpunkt.';
  if (reservedEnd(next, path[0]) || reservedEnd(next, end)) return 'Dieses Ende ist bereits ein Anleger oder eine Einfahrt.';
  const stroke = next.serial;
  const error = mode === 'plain' ? addPath(next, path, drawing)
    : addSpan(next, path[0], end, { ...drawing, structure: mode });
  if (error) return error;
  if (!next.edges.some(e => e.stroke === stroke)) return 'Hier liegt bereits eine Straße. Wähle einen anderen Endpunkt.';
  if (next.edges.length > 500) return '500 Straßenabschnitte erreicht. Entferne zuerst eine Straße.';
  return layoutError(next);
}

const tips = { road: roadEnds, rail: trackEnds, river: riverEnds };

// Use the same geometry for the marker, the first tap and the final pick.
// The caller replaces the town on every edit, including undo and resize.
export function connections(town, kind, mode = 'plain', drawing) {
  const ends = tips[kind](town);
  function target(p, start) {
    const q = kind === 'road' ? snap(town, p, start, ends) :
      kind === 'rail' ? trackSnap(town, p, start) : riverSnap(town, p, start);
    if (kind === 'road' && reservedEnd(town, q)) return null;
    // A prior tap can already be the actual endpoint object.
    return p !== q || ends.includes(q) ? q : null;
  }

  function possible(samples, p) {
    const path = [...samples, p];
    if (kind === 'rail') return canDrawTrack(town, path);
    const copy = { ...town };
    if (kind === 'river') return !addWater(copy, 'river', path) && !layoutError(copy);
    copy.nodes = town.nodes.slice();
    copy.edges = town.edges.slice();
    return !roadEdit(copy, roadStroke(town, path, ends), mode, drawing);
  }

  // Do the full trial edit once per stroke and snapped point, even when
  // a slightly trembling hand hovers there for hundreds of frames.
  const trials = new Map();
  let last = [];
  function markers(p, samples = []) {
    if (samples.length !== last.length || samples.some((q, i) => q.x !== last[i].x || q.z !== last[i].z)) {
      last = samples.slice();
      trials.clear();
    }
    const start = samples.length ? target(samples[0]) : null;
    const origin = start ?? samples[0];
    function valid(q, cursor = q) {
      if (!origin) return true;
      if (distance(origin, q) < RELEASE_DISTANCE) return false;
      const key = q.x + '/' + q.z;
      if (!trials.has(key)) {
        if (trials.size >= 32) trials.clear();
        trials.set(key, possible(samples, cursor));
      }
      return trials.get(key);
    }
    // Discover the cap before snapping. Do not scatter handles across
    // unrelated streets or advertise a join that the drawing tool rejects.
    let active = target(p, origin);
    if (active && !valid(active, p)) active = null;
    const nearby = ends.filter(q => distance(p, q) <= SNAP_RADIUS * 2.5 &&
      (!active || distance(active, q) > SNAP_RADIUS) && valid(q));
    return { nearby, active, start };
  }
  return { target, markers, ends };
}
