import { CityLibrary } from './city-library.js';
import { HandInput } from './input.js';
import { Tutorial } from './tutorial.js';
import { packs, variants, wayEnabled } from './packs.js';

export function tabEnabled(tab, disabledPacks) {
  return !!tab && (tab.id === 'base' || !disabledPacks?.includes(tab.id));
}

// Keep the original indices in every XR action. A pinch can arrive between
// changing the filter and repainting the buttons, even while the tray is open.
function tabIndex(tool, choice) {
  return packs[tool]?.findIndex(tab => choice >= tab.start && choice < tab.start + tab.toys.length);
}

export function availableChoice(tool, choice, disabledPacks) {
  const tabs = packs[tool];
  if (!tabs) return;
  if (Number.isInteger(choice) && tabEnabled(tabs[tabIndex(tool, choice)], disabledPacks)) return choice;
  return tabs.find(tab => tabEnabled(tab, disabledPacks))?.start;
}

export const confirmations = {
  sample: ['Deine Stadt durch die Beispielstadt ersetzen?', 'Platz wählen'],
  restore: ['Den Stand vom Spielstart laden?', 'Laden'],
  empty: ['Alle Straßen und Spielzeuge entfernen?', 'Stadt leeren'],
  relocate: ['Die Stadt hier neu platzieren?', 'Hierher'],
  exit: ['Das Spiel verlassen?', 'Beenden'],
};

export class BuildMenu {
  constructor(api, room, depth, exit, input = new HandInput()) {
    Object.assign(this, { api, room, depth, exit, input });
    this.library = new CityLibrary(api, room);
    this.locked = room.locked;
    this.close();
    // A town waiting for its anchor is also empty in memory. Only the
    // initial new-room phase is an invitation to start building.
    if (room.phase === 'new' && !room.locked && api.state().occupied === false) this.page = 'tutorial';
  }

  close() {
    if (this.page === 'place' || this.page === 'trial') this.api.cancel();
    if (this.page === 'cities') {
      if (this.library.view === 'loaded') this.tutorial = null;
      this.library.close();
    }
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

  tutorialCue(state, source) {
    if (this.tutorial && !this.modal && !this.room.locked)
      return this.tutorial.cue(this.api.snapshot(), state, this, source);
  }

  openPack(id) {
    if (this.room.locked || this.modal) return false;
    const { tool, choices, disabledPacks } = this.api.state();
    for (const [category, tabs] of Object.entries(packs)) {
      const first = tabs.find(tab => tab.id === id);
      if (!tabEnabled(first, disabledPacks)) continue;
      // Stadtdienst and Musikstraße each span two separate tabs.
      const selected = choices[category];
      const index = tabs[tabIndex(category, selected)]?.id === id ? selected : first.start;
      if (tool !== category) this.api.setTool(category);
      if (selected !== index) this.api.choose(index);
      this.page = 'models';
      this.tab = tabIndex(category, index);
      return true;
    }
    return false;
  }

  // A location can be recovered or lost while a dialog is open.
  sync() {
    if (this.room.locked !== this.locked) {
      this.locked = this.room.locked;
      if (!['settings', 'depth', 'cities', 'town'].includes(this.page)) this.close();
    }
    if (this.pending === 'relocate' && !this.room.canMove) this.close();
    if (this.page === 'models') {
      const { tool, choices, disabledPacks } = this.api.state();
      const index = availableChoice(tool, choices[tool], disabledPacks);
      if (index === undefined) {
        this.close();
        if (packs[tool]) this.api.setTool('road');
        return;
      }
      if (index !== choices[tool]) this.api.choose(index);
      if (!tabEnabled(packs[tool][this.tab], disabledPacks)) this.tab = tabIndex(tool, index);
    }
  }

  place(hit) {
    if (this.page === 'cities') {
      if (this.library.place(hit) === 'close') this.close();
      return;
    }
    if (this.page !== 'place' || this.room.locked) return;
    const result = this.api.placeSample();
    if (result === 'trial') this.page = 'trial';
    else if (result) {
      this.tutorial = null;
      this.close();
    }
  }

  choose(action) {
    const { api, room, depth } = this;
    if (this.page === 'tutorial') {
      if (action === 'tutorial:skip' || action === 'close') this.close();
      if (action === 'tutorial:start' && !room.locked) {
        this.close();
        api.setTool('road');
        this.tutorial = new Tutorial(api.snapshot());
      }
      return;
    }
    if (action.startsWith('tutorial:')) {
      if (room.locked) return;
      if (action === 'tutorial:offer' && this.page === 'settings') {
        this.tutorial = null;
        this.page = 'tutorial';
      } else if (action === 'tutorial:stop' && this.tutorial && !this.modal) {
        if (this.tutorial.page.done && api.state().tool === 'move') api.setTool('road');
        this.tutorial = null;
      }
      return;
    }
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
    if (['settings', 'depth', 'town', 'surface', 'tours'].includes(action)) {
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
    if (action.startsWith('hand:')) {
      if (this.page === 'settings') this.input.prefer(action.slice(5));
      return;
    }

    if (action === 'confirm') {
      const confirmed = this.pending;
      this.close();
      if (confirmed === 'exit') return this.exit();
      if (confirmed === 'relocate' && room.canMove) {
        api.cancel();
        room.relocate();
      } else if (confirmed === 'restore' && api.state().hasSave) {
        this.tutorial = null;
        api.cancel();
        room.restore();
      } else if (!room.locked && confirmed === 'sample') {
        api.previewSample();
        this.page = 'place';
      } else if (!room.locked && confirmed === 'empty') {
        this.tutorial = null;
        api.reset(confirmed);
        if (!api.state().occupied) this.page = 'tutorial';
      }
      return;
    }
    if (['tour', 'harborTour', 'winterTour', 'alpineTour'].includes(action) && this.page === 'tours' && !room.locked) {
      api.previewSample(action === 'tour' ? true : action.slice(0, -4));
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
    const { tool, choices, disabledPacks } = api.state();
    if (action.startsWith('mode:') && this.page === 'road' && tool === 'road') {
      const mode = action.slice(5);
      if (!wayEnabled(mode, disabledPacks)) return;
      api.roadMode(mode);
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
      case 'seasons':
        if (this.page === 'surface') {
          const disabled = disabledPacks ?? [];
          api.setPacks(disabled.includes('winter') ? disabled.filter(id => id !== 'winter') : [...disabled, 'winter']);
        }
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
        // Opening Wege must not discard the first point of a path.
        if (tool !== 'road') api.setTool('road');
        this.page = this.page === 'road' ? 'build' : 'road';
        return;
      case 'edit':
        this.close();
        if (tool !== 'edit') api.setTool('edit');
        return;
      case 'move':
      case 'finishMove':
        // A duplicate pinch before the next repaint cannot toggle twice.
        if (this.modal || action !== (tool === 'move' ? 'finishMove' : 'move')) return;
        if (action === 'finishMove' && this.tutorial?.page.done) this.tutorial = null;
        this.close();
        return api.setTool(action === 'move' ? 'move' : 'road');
      case 'erase':
        this.close();
        return api.setTool(tool === 'erase' ? 'road' : 'erase');
    }
    if (Object.hasOwn(variants, action)) {
      const selected = availableChoice(action, choices[action], disabledPacks);
      if (selected === undefined) return;
      this.page = tool === action && this.page === 'models' ? 'build' : 'models';
      if (tool !== action) api.setTool(action);
      if (selected !== choices[action]) api.choose(selected);
      this.tab = tabIndex(action, selected);
    } else if (action.startsWith('tab:') && this.page === 'models') {
      const index = Number(action.slice(4));
      if (tabEnabled(packs[tool]?.[index], disabledPacks)) this.tab = index;
    } else if (action.startsWith('model:') && this.page === 'models') {
      const index = Number(action.slice(6));
      const tab = packs[tool]?.[this.tab];
      if (!tabEnabled(tab, disabledPacks) || !tab.toys[index - tab.start]) return;
      api.choose(index);
      this.close();
    }
  }
}
