import { CityStore, sameName } from './city-store.js';
import { typeCityName } from './city-keyboard.js';
import { usageLabel } from './usage.js';

const pageSize = 4;
const previousId = 'previous-session-copy';

// Named saves are snapshots. The player can keep building after opening
// one without changing either its contents or its original anchor.
export class CityLibrary {
  constructor(api, room, store = new CityStore()) {
    Object.assign(this, { api, room, store });
    this.lastName = '';
  }

  close() {
    if (this.view === 'placing') {
      this.api.cancel();
      this.room.cancelPlacement();
    }
    this.room.cities?.clear();
    this.view = null;
    this.layout = this.selected = this.keyboard = this.original = null;
    this.entries = [];
    this.error = '';
  }

  start(action) {
    this.close();
    if (action === 'nameCity') {
      this.view = 'name';
      this.keyboard = { name: this.lastName, error: '', shift: !this.lastName, numbers: false };
      return;
    }
    this.view = 'list';
    this.page = 0;
    this.onlyHere = false;
    try {
      this.entries = this.store.list();
    } catch (error) {
      this.error = error.message;
    }
    if (this.previous) this.entries.unshift(this.previous.entry);
    this.room.cities.setEntries(this.entries);
  }

  here(entry) {
    return !!entry && this.room.cities.here(entry.handleId);
  }

  rows() {
    const rows = this.onlyHere ? this.entries.filter(e => this.here(e)) : this.entries;
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    this.page = Math.min(this.page, pages - 1);
    return { pages, rows: rows.slice(this.page * pageSize, (this.page + 1) * pageSize) };
  }

  // Include status changes in the canvas cache without refreshing it each frame.
  get paintKey() {
    const key = [this.view, this.error, this.page, this.onlyHere, this.selected?.id, this.keyboard];
    if (this.view === 'list') {
      const { pages, rows } = this.rows();
      key.push(pages, rows.map(e => [e.id, this.here(e)]));
    } else if (this.view === 'detail') key.push(this.room.cities.here(this.layout.handleId));
    else if (this.view === 'placing') key.push(this.layout.height);
    return JSON.stringify(key);
  }

  save(overwrite) {
    const { name } = this.keyboard;
    if (this.room.locked) throw new Error('Ort verloren. Bitte versuche es erneut.');
    if (!overwrite) {
      const existing = this.store.list().find(city => sameName(city.name, name));
      if (existing) {
        this.selected = existing;
        this.view = 'overwrite';
        return;
      }
    }
    const entry = this.store.save(name, this.api.snapshot(), overwrite);
    this.lastName = entry.name;
    this.api.notify('„' + entry.name + '“ gespeichert.');
    return 'close';
  }

  open(match) {
    const active = this.api.state().occupied ? this.api.snapshot() : this.room.saved;
    const old = active && (active.items.length || active.edges.length) ? structuredClone(active) : null;
    this.room.openCity(this.layout, match);
    // Keep an extra way back for this session, including changes made
    // since the initial autosave. Store no additional persistent copies.
    this.previous = old ? {
      entry: { id: previousId, name: 'Vor dem Laden', handleId: old.handleId, temporary: true },
      data: old,
    } : null;
    this.lastName = this.selected.temporary ? '' : this.selected.name;
    this.view = 'loaded';
    this.api.notify('„' + this.selected.name + '“ geladen.');
    return 'close';
  }

  place(hit) {
    if (this.view !== 'placing' || !hit) return;
    this.api.moveSample(hit);
    try {
      return this.open(null);
    } catch (error) {
      this.error = error.message;
    }
  }

  choose(action) {
    this.error = '';
    if (action === 'back') {
      if (this.view === 'overwrite') this.view = 'name';
      else if (this.view === 'remove') this.view = 'detail';
      else if (this.view === 'detail') this.view = 'list';
      else if (this.view === 'placing') {
        this.api.cancel();
        this.room.cancelPlacement();
        this.layout = this.original;
        this.view = 'detail';
      } else return 'town';
      return;
    }
    try {
      if (this.view === 'name') {
        if (action === 'saveName') return this.save();
        typeCityName(this.keyboard, action);
      } else if (this.view === 'overwrite') {
        if (action === 'replaceCity') return this.save(this.selected);
      } else if (this.view === 'remove' && action === 'confirmRemove') {
        this.store.remove(this.selected);
        if (sameName(this.lastName, this.selected.name)) this.lastName = '';
        this.start('cities');
      } else if (this.view === 'list') {
        if (action === 'filter') {
          this.onlyHere = !this.onlyHere;
          this.page = 0;
        } else if (action === 'prev') this.page = Math.max(0, this.page - 1);
        else if (action === 'next') this.page = Math.min(this.rows().pages - 1, this.page + 1);
        else if (action.startsWith('city:')) {
          const entry = this.rows().rows.find(row => row.id === action.slice(5));
          if (!entry) return;
          const layout = entry.temporary ? structuredClone(this.previous.data) : this.store.read(entry.id);
          this.stats = usageLabel(layout);
          this.selected = entry;
          this.layout = layout;
          this.view = 'detail';
        }
      } else if (this.view === 'detail') {
        if (action === 'removeCity' && !this.selected.temporary) {
          this.view = 'remove';
          return;
        }
        if (action === 'original') {
          const match = this.room.cities.located(this.layout.handleId);
          if (!match) throw new Error('Ort nicht erkannt. Du kannst neu platzieren.');
          return this.open(match);
        }
        if (action === 'elsewhere') {
          this.original = this.layout;
          this.layout = { ...this.layout, handleId: null, height: 0 };
          this.room.beginPlacement(0);
          try {
            this.api.previewCity(this.layout);
            this.view = 'placing';
          } catch (error) {
            this.api.cancel();
            this.room.cancelPlacement();
            this.layout = this.original;
            throw error;
          }
        }
      } else if (this.view === 'placing' && action === 'switchHeight') {
        this.layout.height = this.layout.height ? 0 : this.original.height;
        this.room.world.position.y = this.layout.height;
      }
    } catch (error) {
      if (this.view === 'name' || this.view === 'overwrite') {
        this.view = 'name';
        this.keyboard.error = error.message;
      } else {
        if (this.view === 'remove') this.view = 'detail';
        this.error = error.message;
      }
    }
  }
}
