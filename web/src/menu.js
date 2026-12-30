import { variants } from './ui.js';

export const confirmations = {
  sample: ['Deine Stadt durch die Beispielstadt ersetzen?', 'Ersetzen'],
  restore: ['Den Stand vom Spielstart laden?', 'Laden'],
  empty: ['Alle Straßen und Spielzeuge entfernen?', 'Stadt leeren'],
  relocate: ['Die Stadt hier neu platzieren?', 'Hierher'],
  exit: ['Das Spiel verlassen?', 'Beenden'],
};

// Even if the bound controller is lost, the other hand can reach the switch.
// It must never select a tool, edit the town or confirm a destructive action.
export const eitherHand = (action) => ['settings', 'hand', 'back', 'close'].includes(action);

export class BuildMenu {
  constructor(api, room, input, depth, exit) {
    Object.assign(this, { api, room, input, depth, exit });
    this.locked = room.locked;
    this.close();
  }

  close() {
    this.page = 'build';
    this.pending = null;
    this.diagnostics = false;
  }

  get modal() {
    return !['build', 'models', 'road'].includes(this.page);
  }

  // A location can be recovered or lost while a dialog is open.
  sync() {
    if (this.room.locked !== this.locked) {
      this.locked = this.room.locked;
      if (!['settings', 'depth'].includes(this.page)) this.close();
    }
    if (this.pending === 'relocate' && !this.room.canMove) this.close();
  }

  choose(action) {
    const { api, room, input, depth } = this;
    if (action === 'close') return this.close();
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
    if (action === 'hand') return input.swap(performance.now());
    if (action === 'info') {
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
      } else if (!room.locked && (confirmed === 'sample' || confirmed === 'empty')) {
        api.reset(confirmed);
      }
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
    } else if (action.startsWith('model:') && this.page === 'models') {
      api.choose(Number(action.slice(6)));
      this.close();
    }
  }
}
