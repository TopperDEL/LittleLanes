import { drawCityKeyboard } from './city-keyboard.js';

const gold = '#ffcf38', blue = '#dcecfb', grey = '#ebf0f3', mint = '#b7eccf';
const date = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });

export function drawCities(ui, library) {
  const { panel, button, label, icon, text } = ui;
  const { view, selected, error, keyboard } = library;
  if (view === 'name') return drawCityKeyboard(ui, keyboard);
  if (view === 'placing') {
    panel(289, 164, 1222, 340);
    text(error || 'Ziele auf die Fläche und bestätige den Ort.', 900, 242, 1130, 42);
    label('back', 'Abbrechen', 320, 319, 542, grey);
    const y = library.original.height;
    if (y > 0) {
      const current = library.layout.height ? 'Zum Boden' : 'Auf ' + Math.round(y * 100) + ' cm';
      label('switchHeight', current, 884, 319, 596, blue);
    } else text('Auf dem Boden', 1182, 372, 570, 40);
    return;
  }
  panel(230, 4, 1340, 710);
  button('back', 262, 25, 119, 106, grey);
  icon('back', 321, 78, 60);
  button('close', 1419, 25, 119, 106, grey);
  icon('close', 1478, 78, 60);
  if (view === 'list') {
    const { rows, pages } = library.rows();
    if (error && rows.length) text(error, 900, 78, 960, 39, '#a13328');
    else text('Städte laden', 900, 78, 960, 56);
    if (!rows.length) {
      const help = library.onlyHere ? 'Kein bekannter Ort in der Nähe.' : 'Noch keine benannte Stadt.';
      text(error || help, 900, 275, 1170, 47);
      text(library.onlyHere ? 'Über „Alle Städte“ kannst du jede Stadt platzieren.'
        : 'Wähle in „Meine Stadt“ zuerst „Speichern als …“.', 900, 370, 1180, 39);
    }
    rows.forEach((entry, i) => {
      const found = library.here(entry);
      const y = 142 + i * 107;
      button('city:' + entry.id, 261, y, 1278, 105, found ? mint : grey);
      text(entry.name, 638, y + 53, 684, 43);
      text(entry.temporary ? 'Sitzung' : date.format(entry.updated), 1095, y + 53, 180, 33);
      text(found ? 'Hier erkannt' : 'Platzieren', 1345, y + 53, 245, 35, found ? '#12614a' : '#475e78');
      text('›', 1495, y + 50, 34, 48);
    });
    label('filter', library.onlyHere ? 'Alle Städte' : 'Nur hier erkannte', 263, 577, 553, blue);
    label('prev', '‹', 898, 577, 168, grey, library.page > 0);
    text((library.page + 1) + ' / ' + pages, 1218, 630, 260, 39);
    label('next', '›', 1368, 577, 168, grey, library.page + 1 < pages);
    return;
  }
  text(selected.name, 900, 78, 980, 54);
  if (view === 'remove') {
    text('Diese Kopie endgültig löschen?', 900, 213, 1220, 50);
    text('Dein laufendes Spiel bleibt erhalten.', 900, 291, 1210, 42);
    label('back', 'Behalten', 268, 562, 620, gold);
    label('confirmRemove', 'Kopie löschen', 914, 562, 620, '#ffe0d3');
    return;
  }
  if (view === 'overwrite') {
    text('Diese Stadt gibt es schon.', 900, 213, 1220, 50);
    text('Den bisher gespeicherten Stand ersetzen?', 900, 291, 1210, 42);
    label('back', 'Name ändern', 268, 382, 620, gold);
    label('replaceCity', 'Ersetzen', 914, 382, 620, '#ffe0d3');
    return;
  }
  const found = library.room.cities.here(library.layout.handleId);
  text(library.stats, 900, 179, 1210, 40);
  text(error || (found ? 'Der gespeicherte Ort ist in der Nähe.' : 'Du kannst die Stadt hier neu platzieren.'),
    900, 254, 1210, 43, error ? '#a13328' : '#185847');
  text('Laden ersetzt den automatischen Spielstand.', 900, 323, 1170, 37);
  text('Benannte Städte bleiben erhalten.', 900, 376, 1170, 37);
  if (!selected.temporary) label('removeCity', 'Kopie löschen …', 639, 427, 522, grey);
  label('original', 'Am alten Ort laden', 268, 562, 620, mint, found);
  label('elsewhere', 'Neu platzieren', 914, 562, 620, gold);
}
