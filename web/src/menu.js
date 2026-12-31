import { CityLibrary } from './city-library.js';
import { packs, variants } from './packs.js';

export const confirmations = {
  sample: ['Deine Stadt durch die Beispielstadt ersetzen?', 'Platz wählen'],
  restore: ['Den Stand vom Spielstart laden?', 'Laden'],
  empty: ['Alle Straßen und Spielzeuge entfernen?', 'Stadt leeren'],
  relocate: ['Die Stadt hier neu platzieren?', 'Hierher'],
  exit: ['Das Spiel verlassen?', 'Beenden'],
};

export class BuildMenu {
  constructor(api, room, depth, exit) {
    Object.assign(this, { api, room, depth, exit });
    this.library = new CityLibrary(api, room);
    this.locked = room.locked;
    this.close();
  }

  close() {
    if (this.page === 'place' || this.page === 'trial') this.api.cancel();
    if (this.page === 'cities') this.library.close();
    this.page = 'build';
    this.tab = 0;
    this.pending = null;
    this.diagnostics = this.range = false;
  }

  get placing() {
    return this.page === 'place' || (this.page === 'cities' && this.library.view === 'placing');
  }

  get modal() {
    return !['build', 'models', 'road'].includes(this.page);
  }

  // A location can be recovered or lost while a dialog is open.
  sync() {
    if (this.room.locked !== this.locked) {
      this.locked = this.room.locked;
      if (!['settings', 'depth', 'cities', 'town'].includes(this.page)) this.close();
    }
    if (this.pending === 'relocate' && !this.room.canMove) this.close();
  }

  place(hit) {
    if (this.page === 'cities') {
      if (this.library.place(hit) === 'close') this.close();
      return;
    }
    if (this.page !== 'place' || this.room.locked) return;
    const result = this.api.placeSample();
    if (result === 'trial') this.page = 'trial';
    else if (result) this.close();
  }

  choose(action) {
    const { api, room, depth } = this;
    if (action === 'close') return this.close();
    if (this.page === 'cities') {
      const next = this.library.choose(action);
      if (next === 'close') this.close();
      if (next === 'town') {
        this.library.close();
        this.page = 'town';
      }
      return;
    }
    if (action === 'cities' || action === 'nameCity') {
      if (this.page !== 'town' && !(action === 'cities' && this.page === 'build' && room.canMove)) return;
      if (this.pending || (action === 'nameCity' && (room.locked || !api.state().occupied))) return;
      api.cancel();
      this.library.start(action);
      this.page = 'cities';
      return;
    }
    if (this.page === 'trial') {
      if (action === 'pause') api.pauseTrial();
      if (action === 'evening') api.toggleEvening();
      return;
    }
    if (this.page === 'place') {
      if (action === 'smaller' || action === 'bigger') api.scaleSample(action === 'smaller' ? -1 : 1);
      return;
    }
    if (action === 'back') {
      this.page = this.pending ? this.previous : 'settings';
      this.pending = null;
      this.diagnostics = false;
      return;
    }
    // Two select events may arrive before the next XR frame paints the dialog.
    if (this.pending && action !== 'confirm') return;
    if (['settings', 'depth', 'town', 'surface'].includes(action)) {
      this.page = action;
      return;
    }
    if (action === 'range' && this.diagnostics) {
      this.range = !this.range;
      return;
    }
    if (action === 'info') {
      this.range = false;
      this.diagnostics = !this.diagnostics;
      return;
    }
    if (action.startsWith('depth:')) return depth.select(Number(action.slice(6)));

    if (action === 'confirm') {
      const confirmed = this.pending;
      this.close();
      if (confirmed === 'exit') return this.exit();
      if (confirmed === 'relocate' && room.canMove) {
        api.cancel();
        room.relocate();
      } else if (confirmed === 'restore' && api.state().hasSave) {
        api.cancel();
        room.restore();
      } else if (!room.locked && confirmed === 'sample') {
        api.previewSample();
        this.page = 'place';
      } else if (!room.locked && confirmed === 'empty') {
        api.reset(confirmed);
      }
      return;
    }
    if (['tour', 'harborTour', 'winterTour'].includes(action) && this.page === 'town' && !room.locked) {
      api.previewSample(action === 'harborTour' ? 'harbor' : action === 'winterTour' ? 'winter' : true);
      this.page = 'place';
      return;
    }
    if (Object.hasOwn(confirmations, action)) {
      this.previous = this.page;
      this.page = 'confirm';
      this.pending = action;
      return;
    }
    if (room.locked) return;
    const { tool } = api.state();
    if (action.startsWith('mode:') && this.page === 'road' && tool === 'road') {
      api.roadMode(action.slice(5));
      return this.close();
    }
    switch (action) {
      case 'pause':
        return api.pause();
      case 'undo':
      case 'redo':
        this.close();
        return action === 'undo' ? api.undo() : api.redo();
      case 'height':
        this.page = 'height';
        return;
      case 'floor':
        api.cancel();
        return room.setHeight(0);
      case 'evening':
        if (this.page === 'surface') api.toggleEvening();
        return;
      case 'sound':
        return api.toggleSound();
      case 'asphalt':
        return api.toggleRoads();
      case 'smaller':
        return api.resize(-1);
      case 'bigger':
        return api.resize(1);
      case 'lanes':
        return api.lanes();
      case 'direction':
        return api.direction();
      case 'road':
        if (tool !== 'road') {
          api.setTool('road');
          this.close();
        } else {
          // Opening the options must not discard the first point of a road.
          this.page = this.page === 'road' ? 'build' : 'road';
        }
        return;
      case 'edit':
        this.close();
        if (tool !== 'edit') api.setTool('edit');
        return;
      case 'erase':
        this.close();
        return api.setTool(tool === 'erase' ? 'road' : 'erase');
    }
    if (Object.hasOwn(variants, action)) {
      this.page = tool === action && this.page === 'models' ? 'build' : 'models';
      if (tool !== action) api.setTool(action);
      const selected = api.state().choices[action];
      this.tab = packs[action].findLastIndex((tab) => tab.start <= selected);
    } else if (action.startsWith('tab:') && this.page === 'models') {
      const index = Number(action.slice(4));
      if (packs[tool]?.[index]) this.tab = index;
    } else if (action.startsWith('model:') && this.page === 'models') {
      const index = Number(action.slice(6));
      const tab = packs[tool][this.tab];
      if (!tab.toys[index - tab.start]) return;
      api.choose(index);
      this.close();
    }
  }
}
