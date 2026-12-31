import { nameCharacters } from './city-store.js';

const letters = ['qwertzuiopüß', 'asdfghjklöä', 'yxcvbnm'];
const symbols = ['1234567890', ".,-+'!?", '()&'];
const limit = 24;
const grey = '#ebf0f3', blue = '#dcecfb', gold = '#ffcf38';

function shifted(key, shift) {
  // Keep the ß key a single character even with uppercase enabled.
  return shift && key !== 'ß' ? key.toUpperCase() : key;
}

// The same actions work with either hand or a controller. The first
// letter starts uppercase; shift applies only to the next letter.
export function typeCityName(state, action) {
  const name = nameCharacters(state.name);
  const shift = state.shift ?? !name.length;
  if (action === 'eraseChar') {
    name.pop();
    state.name = name.join('');
    state.shift = !name.length;
  } else if (action === 'shift') {
    state.shift = !shift;
  } else if (action === 'numbers') {
    state.numbers = !state.numbers;
  } else if (action.startsWith('key:')) {
    const key = action.slice(4);
    if (key.length !== 1 || !(letters.join('') + symbols.join('') + ' ').includes(key)) return false;
    if (key === ' ' && (!name.length || state.name.endsWith(' '))) return true;
    if (name.length >= limit) {
      state.error = 'Maximal 24 Zeichen';
      return true;
    }
    state.name += shifted(key, shift);
    state.shift = key === ' ';
  } else return false;
  state.error = '';
  return true;
}

// Keep vertical targets at least as large as other dialog actions. These
// are raised toolbar buttons, so input still works outside a DOM overlay.
export function drawCityKeyboard({ panel, label, button, text }, { name, error, shift, numbers }) {
  const count = nameCharacters(name).length;
  const upper = shift ?? !count;
  panel(100, 4, 1600, 710);
  label('back', 'Abbrechen', 132, 23, 300, blue);
  if (error) text(error, 900, 73, 890, 38, '#a13328');
  else text('Stadt speichern', 900, 73, 890, 47);
  text(count + ' / ' + limit, 1518, 77, 260, 37, '#465974');
  text(name ? name + '▏' : 'Name der Stadt', 900, 158, 1430, 53, name ? '#203654' : '#596777');

  function row(keys, x, y, width = 128) {
    for (const key of keys) {
      button('key:' + key, x, y, width, 106, grey);
      text(shifted(key, upper), x + width / 2, y + 53, width - 32, 48);
      x += width;
    }
  }
  const [first, second, third] = numbers ? symbols : letters;
  row(first, 132, 208, 1536 / first.length);
  row(second, 900 - 64 * second.length, 321);
  if (numbers) row(third, 132, 434, 384);
  else {
    label('shift', upper ? 'ABC' : 'abc', 132, 434, 256, upper ? gold : blue);
    row(third, 388, 434);
  }
  label('eraseChar', 'Zeichen löschen', 1284, 434, 384, blue, count > 0);
  label('numbers', numbers ? 'ABC' : '123', 132, 561, 320, blue);
  label('key: ', 'Leerzeichen', 452, 561, 768, grey);
  label('saveName', 'Speichern', 1220, 561, 448, gold, !!name.trim());
}
