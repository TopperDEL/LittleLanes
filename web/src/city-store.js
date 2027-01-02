import { site } from './site.js';
import { validTerrain } from './terrain.js';
import { validMeadows } from './meadow.js';
import { isParkingLot, validParking } from './parking.js';
import { validNotes } from './music.js';
import { ferryConflict } from './ferry.js';
import { validFreight } from './freight.js';
import { validRails } from './rail.js';
import { MAX_RUNWAY, MIN_RUNWAY } from './runway.js';
import { distance, structureConflict } from './map.js';
import { isAnimal } from './wildlife.js';
import { garlands } from './garlands.js';
import { cablePairs, cableConflict } from './cable.js';
import { validWater } from './water.js';
import { variants } from './packs.js';
import { buildJob, isServiceCar } from './services.js';
import { MAX_SIZE, MIN_SIZE } from './scale.js';

// One atomic write per named snapshot. Never touch the rolling autosave.
const prefix = site.cities;
const toys = Object.values(variants).flat();
const graphemes = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('de', { granularity: 'grapheme' }) : null;

function clean(name) {
  return typeof name === 'string' ? name.normalize('NFC').trim().replace(/\s+/gu, ' ') : '';
}

export function sameName(a, b) {
  return clean(a).toLocaleLowerCase('de') === clean(b).toLocaleLowerCase('de');
}

export function nameCharacters(value) {
  return graphemes ? Array.from(graphemes.segment(value), part => part.segment) : Array.from(value);
}

function checkName(name) {
  if (typeof name !== 'string' || !name || /[\p{Cc}\p{Bidi_Control}]/u.test(name)) throw new Error('Bitte gib einen Stadtnamen ein.');
  if (nameCharacters(name).length > 24)
    throw new Error('Bitte wähle einen Namen mit höchstens 24 Zeichen.');
}

function point(p) {
  // Reject implausible coordinates before road tiling or vehicle simulation.
  return [p?.x, p?.z].every(n => Number.isFinite(n) && Math.abs(n) < 1e6);
}

// A station's fleet is transient. Only player-placed cars belong in the layout.
export function playableTown(town) {
  let serial = town.serial;
  const items = town.items
    .filter(o => o.type !== 'stop')
    .map(o => isAnimal(o) && o.id == null ? { ...o, id: serial++ } : o);
  const cars = town.cars.filter(c => !isServiceCar(c.variant));
  const layout = { ...town, cars, items, serial };
  // The rolling autosave can be opened without the named-city checks below.
  if (!validMeadows(layout)) delete layout.meadows;
  return layout;
}

// Check foreign keys and toy identifiers before handing off to the renderer.
function valid(town) {
  if (!town || ![town.edges, town.nodes, town.cars, town.items].every(Array.isArray)) return false;
  const { serial, nodes, edges, cars, items, size, offset, height, handleId, fences = [] } = town;
  if (!Number.isSafeInteger(serial) || serial < 1 || nodes.length > 1000 || edges.length > 500 ||
      cars.length > 32 || items.length > 200) return false;
  if (!Array.isArray(fences) || fences.length > 200 ||
      !fences.every(f => point(f) && point(f.end) && distance(f, f.end) > 0)) return false;
  if (size != null && (!Number.isFinite(size) || size < MIN_SIZE || size > MAX_SIZE)) return false;
  if (offset != null && !point(offset)) return false;
  if (height != null && !Number.isFinite(height)) return false;
  if (handleId != null && typeof handleId !== 'string') return false;
  if (town.evening != null && typeof town.evening !== 'boolean') return false;
  const ids = new Set();
  function unique(id) {
    if (!Number.isSafeInteger(id) || id < 1 || id >= serial || ids.has(id)) return false;
    ids.add(id);
    return true;
  }
  if (!nodes.every(n => point(n) && unique(n.id) &&
      (n.signal === undefined || typeof n.signal === 'boolean'))) return false;
  if (!edges.every(e => e && ids.has(e.a) && ids.has(e.b) && e.a !== e.b &&
      (e.structure === undefined || e.structure === 'bridge' || e.structure === 'tunnel'))) return false;
  if (structureConflict(town) || !validWater(town) || !validTerrain(town) || !validMeadows(town)) return false;
  if (!validRails(town) || town.rails?.some(line => !unique(line.id))) return false;
  const known = (type, variant) => (type === 'airfield' && variant === 1) ||
    (type === 'stop' && Number.isInteger(variant) && variant >= 0 && variant <= buildJob) ||
    toys.some(([t, v]) => t === type && v === variant);
  if (!cars.every(c => point(c) && unique(c.id) && known('car', c.variant))) return false;
  for (const [pair, ends] of garlands(items)) {
    if (!unique(pair) || ends.length !== 2) return false;
  }
  for (const [pair, ends] of cablePairs(items)) {
    if (!unique(pair) || ends.length < 2) return false;
  }
  const plotsValid = items.every(item => {
    if (!point(item) || ['car', 'fence', 'water', 'terrain', 'meadow'].includes(item.type) ||
        !known(item.type, item.variant)) return false;
    if (item.type === 'harbor' && item.variant < 2) return false;
    if (item.type === 'music' && item.variant !== 5) return false;
    if (item.type === 'dig') {
      if (item.variant === 1) return false;
      const { progress = 0, transferred = 0 } = item;
      if (!Number.isInteger(progress) || progress < 0 || progress > 3 ||
          !Number.isInteger(transferred) || transferred < 0 || transferred > progress ||
          (item.variant !== 0 && item.transferred !== undefined) ||
          (item.variant > 2 && item.progress !== undefined)) return false;
    }
    if (item.type === 'rail' && item.variant !== 2 && item.variant !== 5) return false;
    if (item.type === 'airfield' && item.length != null &&
        (!Number.isFinite(item.length) || item.length < MIN_RUNWAY || item.length > MAX_RUNWAY)) return false;
    if (item.yaw != null && !Number.isFinite(item.yaw)) return false;
    if (item.frontage != null && (!point(item.frontage) || !Number.isFinite(item.yaw))) return false;
    if (item.plot != null && !point(item.plot)) return false;
    const site = item.type === 'depot' && item.variant === buildJob;
    if (site && !point(item.supply)) return false;
    if (site && item.level != null && ![0, 1, 2, 3].includes(item.level)) return false;
    if (item.type === 'alpine') return (item.variant === 3 || item.pair === undefined) && unique(item.id);
    if (['balloon', 'dig', 'music', 'winter'].includes(item.type) ||
        isParkingLot(item)) return unique(item.id);
    if (isAnimal(item)) return item.id === undefined || unique(item.id);
    return !(item.type === 'depot' || item.type === 'airfield' || item.type === 'stop') || unique(item.id);
  });
  if (!plotsValid || !validParking(town) || cableConflict(town)) return false;
  if (ferryConflict(town) || !validFreight(town)) return false;
  if (!validNotes(town) || town.notes?.some(note => !unique(note.id))) return false;
  return !town.ferries?.some(route => !unique(route.id)) && !town.freighters?.some(route => !unique(route.id));
}

function metadata({ id, name, updated, layout }) {
  return { id, name, updated, handleId: layout.handleId ?? null };
}

function decode(raw, id) {
  try {
    const record = JSON.parse(raw);
    if (!record || record.id !== id || record.name !== clean(record.name) ||
        !Number.isSafeInteger(record.updated) || !Number.isFinite(new Date(record.updated).getTime())) return null;
    checkName(record.name);
    return valid(record.layout) ? record : null;
  } catch {
    // One damaged snapshot must not prevent opening the others.
    return null;
  }
}

export class CityStore {
  constructor(storage) {
    this.storage = storage;
  }

  list() {
    try {
      const storage = this.storage ?? globalThis.localStorage;
      const cities = [];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (!key?.startsWith(prefix)) continue;
        const record = decode(storage.getItem(key), key.slice(prefix.length));
        if (record) cities.push(metadata(record));
      }
      return cities.sort((a, b) => b.updated - a.updated || a.name.localeCompare(b.name, 'de'));
    } catch {
      throw new Error('Kein Zugriff auf den Browserspeicher.');
    }
  }

  read(id) {
    let raw;
    try {
      raw = (this.storage ?? globalThis.localStorage).getItem(prefix + id);
    } catch {
      throw new Error('Kein Zugriff auf den Browserspeicher.');
    }
    const record = decode(raw, id);
    if (!record) throw new Error('Stadt fehlt oder ist beschädigt.');
    return playableTown(record.layout);
  }

  remove(entry) {
    const latest = this.list().find(city => city.id === entry.id);
    if (!latest || latest.updated !== entry.updated || latest.name !== entry.name)
      throw new Error('Stadt geändert. Bitte öffne die Liste erneut.');
    // Other snapshots and the active city can still share this anchor.
    try {
      (this.storage ?? globalThis.localStorage).removeItem(prefix + entry.id);
    } catch {
      throw new Error('Löschen im Browser nicht möglich.');
    }
  }

  save(name, layout, overwrite) {
    name = clean(name);
    checkName(name);
    if (!valid(layout)) throw new Error('Ungültiger Spielstand. Die Stadt wurde nicht gespeichert.');
    const existing = this.list().find(city => sameName(city.name, name));
    if (overwrite) {
      if (!existing || existing.id !== overwrite.id || existing.updated !== overwrite.updated ||
          existing.name !== overwrite.name) throw new Error('Stadt geändert. Bitte öffne die Liste erneut.');
    } else if (existing) {
      throw new Error('Name schon vergeben. Bitte wähle einen anderen.');
    }
    const id = existing?.id ?? crypto.randomUUID();
    const updated = Math.max(Date.now(), (existing?.updated ?? 0) + 1);
    const record = { id, name, updated, layout };
    try {
      (this.storage ?? globalThis.localStorage).setItem(prefix + id, JSON.stringify(record));
    } catch (error) {
      if (error?.name === 'QuotaExceededError') throw new Error('Browserspeicher voll. Stadt nicht gespeichert.');
      throw new Error('Speichern im Browser nicht möglich.');
    }
    return metadata(record);
  }
}
