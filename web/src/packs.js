import { services, firstServiceCar } from './services.js';

const base = {
  car: [
    ['car', 0, 'Flitzer'],
    ['car', 1, 'Sportler'],
    ['car', 2, 'Bus'],
    ['car', 3, 'Polizei'],
    ['car', 4, 'Mini'],
  ],
  house: [
    ['house', 0, 'Rot'],
    ['house', 1, 'Blau'],
    ['house', 2, 'Gelb'],
    ['house', 3, 'Grün'],
    ['shop', 0, 'Eisdiele'],
    ['barn', 0, 'Hof'],
    ['windmill', 0, 'Mühle'],
  ],
  tree: [
    ['tree', 0, 'Eiche'],
    ['tree', 1, 'Tanne'],
    ['tree', 2, 'Linde'],
    ['tree', 3, 'Herbst'],
    ['tree', 4, 'Fichte'],
  ],
};

// Saved towns identify toys by type and variant. Never repurpose those pairs.
// Each tab is one short row of physical buttons, including in the open playtest.
function pack(id, title, type, names, first = 0) {
  return { id, title, toys: names.map((name, i) => [type, first + i, name]) };
}

function fleet(id, title, first) {
  const group = services.slice(first, first + 3);
  return {
    id, title,
    toys: [
      ...group.map(([name], i) => ['car', firstServiceCar + first + i, name]),
      ...(first === 6 ? [] : group.map(([, , target], i) => ['stop', first + i, target])),
      ['depot', first, group[0][1]],
    ],
  };
}

const farm = pack('farm-animals', 'Hoftiere', 'animal', ['Kuh', 'Pferd', 'Schaf', 'Schwein', 'Hund', 'Kaninchen']);
farm.toys.push(['fence', 0, 'Zaun']);

export const packs = {
  car: [
    { id: 'base', title: 'Garage', toys: base.car },
    pack('city-cars', 'Stadtflitzer', 'car', ['Retro', 'Cabrio', 'Kombi', 'Taxi', 'Lieferwagen', 'Pick-up'], 5),
    pack('city-services', 'Stadtdienst', 'car', services.slice(0, 6).map(s => s[0]), firstServiceCar),
    fleet('road-crew', 'Straßenpflege', 6),
    fleet('ice-cream', 'Eisrunde', 9),
    {
      id: 'construction', title: 'Baustelle',
      toys: [
        ['car', 23, 'Kipper'], ['car', 24, 'Mischer'], ['car', 25, 'Bagger'],
        ['stop', 12, 'Baustoffe'], ['depot', 12, 'Bauplatz'],
        ['construction', 0, 'Drehkran'], ['construction', 1, 'Bauwagen'],
      ],
    },
    { id: 'railway', title: 'Eisenbahn', toys: [
      ['rail', 4, 'Gleis'], ['rail', 0, 'Personenzug'], ['rail', 1, 'Güterzug'],
      ['rail', 2, 'Bahnhof'], ['rail', 3, 'Weiche'],
    ] },
    pack('parking', 'Parkhaus', 'parking', ['Parkhaus', 'Ladesäule', 'Parkuhr']),
    pack('music-road', 'Musikautos', 'car', ['Glocke', 'Xylofon', 'Orgel', 'Trommel'], 26),
  ],
  house: [
    { id: 'base', title: 'Dorf', toys: base.house },
    pack('neighbourhood', 'Lieblingshäuser', 'neighbourhood', ['Bäckerei', 'Kino', 'Buchladen', 'Stadthaus', 'Villa']),
    {
      id: 'aviation', title: 'Fliegerei',
      toys: [
        ['airfield', 0, 'Landebahn'],
        ['airport', 0, 'Tower'], ['airport', 1, 'Hangar'],
        ['airport', 2, 'Terminal'], ['airport', 3, 'Windsack'],
      ],
    },
    pack('city-services', 'Stationen', 'depot', services.slice(0, 6).map(s => s[1])),
    {
      id: 'fairground', title: 'Jahrmarkt',
      toys: [
        ['ride', 0, 'Riesenrad'], ['ride', 1, 'Karussell'], ['ride', 2, 'Tassenfahrt'],
        ['stall', 0, 'Popcorn'], ['stall', 1, 'Ballons'], ['stall', 2, 'Zuckerwatte'], ['stall', 3, 'Ringwerfen'],
      ],
    },
    {
      id: 'night-market', title: 'Nachtmarkt',
      toys: [
        ['nightMarket', 0, 'Lampions'], ['nightMarket', 1, 'Laterne'],
        ['nightMarket', 2, 'Imbiss'], ['nightMarket', 3, 'Blumenmarkt'],
        ['nightMarket', 4, 'Leuchtreklame'], ['lightPost', 0, 'Lichterkette'],
      ],
    },
    pack('harbor', 'Hafen', 'harbor', ['Autofähre', 'Frachter', 'Hafenkran', 'Leuchtturm']),
    pack('balloon-post', 'Ballonpost', 'balloon', ['Postballon', 'Karoballon', 'Honigbiene', 'Landematte', 'Windfahne']),
    pack('music-road', 'Musikstraße', 'music', ['Do', 'Re', 'Mi', 'Sol', 'La', 'Glockenturm', 'Trommel']),
  ],
  tree: [
    { id: 'base', title: 'Bäume', toys: base.tree },
    farm,
    pack('city-services', 'Einsatzziele', 'stop', services.slice(0, 6).map(s => s[2])),
    pack('park', 'Stadtpark', 'park', ['Ententeich', 'Brunnen', 'Parkbank', 'Picknick', 'Schaukel', 'Rutsche', 'Kletterburg']),
    pack('woodland', 'Waldgeflüster', 'woodland', [
      'Fuchs', 'Reh', 'Igel', 'Eichhörnchen', 'Eule', 'Specht', 'Pilze', 'Baumstumpf',
    ]),
    { id: 'mountain-rescue', title: 'Bergrettung', toys: [
      ['alpine', 0, 'Heliport'], ['alpine', 1, 'Gipfel'], ['alpine', 2, 'Berghütte'], ['alpine', 3, 'Seilbahn'],
      ['terrain', 0, 'Anheben'], ['terrain', 1, 'Absenken'],
    ] },
    pack('water', 'Gewässer', 'water', ['Fluss', 'See']),
    pack('dinosaurs', 'Dinos', 'dig', ['Sandfeld', 'Pinsel', 'Museum', 'Triceratops', 'Stegosaurus', 'T-Rex']),
    pack('winter', 'Winter', 'winter', ['Rodelberg', 'Winterhütte', 'Schneemann', 'Festbaum']),
  ],
};

export const variants = {};
for (const [tool, tabs] of Object.entries(packs)) {
  const toys = (variants[tool] = []);
  for (const tab of tabs) {
    tab.start = toys.length;
    toys.push(...tab.toys);
  }
}
