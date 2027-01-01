import { distance, roadWidth } from './map.js';
import { variants } from './packs.js';
import { heightAt } from './terrain.js';

const titles = ['Die erste Straße', 'Dein erstes Auto', 'Ein Haus bauen', 'Das Haus versetzen'];
const building = type => ['house', 'shop', 'barn', 'windmill', 'neighbourhood'].includes(type);

// Follow a real section of the player's stroke. A freehand stroke can have
// many small segments and need not be near the example shown by the hand.
function street(town, stroke) {
  const nodes = new Map(town.nodes.map(n => [n.id, n]));
  let best;
  for (const edge of town.edges) {
    if (edge.structure) continue;
    const a = nodes.get(edge.a), b = nodes.get(edge.b), length = distance(a, b);
    const score = (edge.stroke === stroke ? 1 : 0) + length / (length + 1);
    if (!best || score > best.score) best = { a, b, score, width: roadWidth(edge) };
  }
  return best;
}

function advance(page, before, town, tool) {
  if (page.done) return page;
  const stroke = town.edges.find(e => !e.structure && e.stroke === before.serial)?.stroke;
  if (page.step === 1) return stroke == null ? page : { step: 2, stroke };
  if (!town.edges.some(e => !e.structure)) return { step: 1 };
  if (stroke != null) page = { ...page, stroke };
  if (page.step === 2) return town.cars.length > before.cars.length ? { ...page, step: 3 } : page;
  if (!town.cars.length) return { ...page, step: 2 };
  if (town.items.length > before.items.length && building(town.items.at(-1).type))
    return { ...page, step: 4, home: town.items.length - 1 };
  if (page.step !== 4) return page;
  const home = town.items[page.home];
  if (!home || !building(home.type)) return { ...page, step: 3 };
  if (tool === 'move' && town.size === before.size && town.items.length === before.items.length &&
      town.items.some((item, i) => building(item.type) && distance(item, before.items[i]) > 0.001))
    return { ...page, done: true };
  return page;
}

// Nothing is placed by the tutorial. Every committed edit already owns a
// new items array. Remember its lesson so Undo/Redo also rewind the guide,
// without recording any tutorial data in autosaves or named cities.
export class Tutorial {
  constructor(town) {
    this.page = { step: 1 };
    this.town = town;
    this.history = new WeakMap([[town.items, this.page]]);
  }

  cue(town, state, menu, source) {
    if (town.items !== this.town.items) {
      this.page = this.history.get(town.items) ?? advance(this.page, this.town, town, state.tool);
      this.history.set(town.items, this.page);
      this.town = town;
      this.street = street(town, this.page.stroke);
    }
    const { step, done, home } = this.page;
    const cue = { step, total: titles.length, title: titles[step - 1], done: !!done };
    const button = (action, instruction) => ({ ...cue, action, instruction });
    const demo = (gesture, instruction, extra) => ({ ...cue, gesture, instruction, ...extra });
    const { tool, roadMode, choices, roadOrigin } = state;
    const trigger = source?.targetRayMode === 'tracked-pointer' && !source.hand;
    if (done) return { ...button('tutorial:stop', 'Mit dem gelben Knopf drehst du das Haus. Viel Spaß beim Weiterbauen!'),
      title: 'Geschafft!' };
    if (step === 1) {
      if (menu.page === 'road') return button('mode:plain', 'Tippe oben auf „Straße“.');
      if (tool !== 'road' || roadMode !== 'plain') return button('road', 'Tippe auf „Wege“ und wähle „Straße“.');
      if (roadOrigin) return demo('endpoint', 'Der Anfang steht. Tippe jetzt auf den Endpunkt deiner Straße.', { roadOrigin });
      const surface = state.height ? 'die Spielfläche' : 'den Boden';
      return demo('road', trigger
        ? 'Ziele auf ' + surface + '. Halte den Auslöser, ziehe eine Straße und lass los.'
        : 'Ziele auf ' + surface + '. Halte den Pinch, ziehe eine Straße und lass los.');
    }
    if (step === 4) {
      const item = town.items[home];
      if (tool !== 'move') return button('move', 'Tippe auf „Bearbeiten“, um dein Haus zu verschieben.');
      return demo('move', trigger ? 'Ziele aufs Haus. Auslöser halten, verschieben und loslassen.' :
        'Ziele aufs Haus. Mit Pinch greifen, verschieben und loslassen.',
        { home: item, height: heightAt(town, item) });
    }
    const car = step === 2, category = car ? 'car' : 'house';
    const choose = car ? 'Tippe auf „Verkehr“. Dort findest du die Autos.' : 'Tippe auf „Stadt“. Dort findest du die Häuser.';
    if (tool !== category) return button(category, choose);
    if (menu.page === 'models') {
      if (menu.tab !== 0) return button('tab:0', car ? 'Wähle die „Garage“.' : 'Wähle „Dorf“.');
      return button('model:0', car ? 'Tippe auf den Flitzer oder ein anderes Auto.' : 'Tippe auf das rote Haus oder ein anderes Haus.');
    }
    const type = variants[category][choices[category]][0];
    if (car ? type !== 'car' : !building(type)) return button(category, choose);
    const tap = trigger ? 'Drücke kurz den Auslöser.' : 'Tippe Daumen und Zeigefinger zusammen.';
    return demo(category, (car ? 'Ziele auf deine Straße. ' : 'Ziele neben die Straße. ') + tap,
      { street: this.street });
  }
}
