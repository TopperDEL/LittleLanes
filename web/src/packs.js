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

function team(title, first) {
  const toys = services.slice(first, first + 3).flatMap(([car, station], i) => [
    ['car', firstServiceCar + first + i, car], ['depot', first + i, station],
  ]);
  return { id: 'city-services', title, toys };
}

export const categories = {
  car: 'Verkehr', service: 'Dienste', house: 'Stadt', tree: 'Natur', play: 'Freizeit',
};

const farm = pack('farm-animals', 'Hoftiere', 'animal', ['Kuh', 'Pferd', 'Schaf', 'Schwein', 'Hund', 'Kaninchen']);
farm.toys.push(['fence', 0, 'Zaun']);

export const packs = {
  car: [
    { id: 'base', title: 'Garage', toys: base.car },
    pack('city-cars', 'Stadtflitzer', 'car', ['Retro', 'Cabrio', 'Kombi', 'Taxi', 'Lieferwagen', 'Pick-up'], 5),
    { id: 'railway', title: 'Eisenbahn', toys: [
      ['rail', 4, 'Gleis'], ['rail', 0, 'Personenzug'], ['rail', 1, 'Güterzug'],
      ['rail', 2, 'Bahnhof'], ['rail', 3, 'Weiche'],
    ] },
    pack('parking', 'Parkhaus', 'parking', ['Parkhaus', 'Ladesäule', 'Parkuhr']),
    pack('harbor', 'Hafen', 'harbor', ['Autofähre', 'Frachter', 'Hafenkran', 'Leuchtturm']),
    {
      id: 'aviation', title: 'Fliegerei',
      toys: [
        ['airfield', 0, 'Landebahn'],
        ['airport', 0, 'Tower'], ['airport', 1, 'Hangar'],
        ['airport', 2, 'Terminal'], ['airport', 3, 'Windsack'],
      ],
    },
  ],
  service: [
    team('Notruf', 0),
    team('Alltag', 3),
    { id: 'ice-cream', title: 'Eisrunde', toys: [['car', 20, 'Eiswagen'], ['depot', 9, 'Eistheke']] },
    { id: 'road-crew', title: 'Straßenpflege', toys: [
      ...services.slice(6, 9).map(([name], i) => ['car', firstServiceCar + 6 + i, name]),
      ['depot', 6, 'Betriebshof'],
    ] },
    {
      id: 'construction', title: 'Baustelle',
      toys: [
        ['car', 23, 'Kipper'], ['car', 24, 'Mischer'], ['car', 25, 'Bagger'],
        ['depot', 12, 'Bauplatz'],
        ['construction', 0, 'Drehkran'], ['construction', 1, 'Bauwagen'],
      ],
    },
  ],
  house: [
    { id: 'base', title: 'Dorf', toys: base.house },
    pack('neighbourhood', 'Lieblingshäuser', 'neighbourhood', ['Bäckerei', 'Kino', 'Buchladen', 'Stadthaus', 'Villa']),
    pack('park', 'Stadtpark', 'park', ['Ententeich', 'Brunnen', 'Parkbank', 'Picknick', 'Schaukel', 'Rutsche', 'Kletterburg']),
    {
      id: 'night-market', title: 'Nachtmarkt',
      toys: [
        ['nightMarket', 0, 'Lampions'], ['nightMarket', 1, 'Laterne'],
        ['nightMarket', 2, 'Imbiss'], ['nightMarket', 3, 'Blumenmarkt'],
        ['nightMarket', 4, 'Leuchtreklame'], ['lightPost', 0, 'Lichterkette'],
      ],
    },
  ],
  tree: [
    { id: 'base', title: 'Bäume', toys: base.tree },
    farm,
    pack('woodland', 'Waldgeflüster', 'woodland', [
      'Fuchs', 'Reh', 'Igel', 'Eichhörnchen', 'Eule', 'Specht', 'Pilze', 'Baumstumpf',
    ]),
    { id: 'mountain-rescue', title: 'Bergrettung', toys: [
      ['alpine', 0, 'Heliport'], ['alpine', 1, 'Gipfel'], ['alpine', 2, 'Berghütte'], ['alpine', 3, 'Seilbahn'],
      ['terrain', 0, 'Anheben'], ['terrain', 1, 'Absenken'],
    ] },
    pack('water', 'Gewässer', 'water', ['Fluss', 'See']),
    pack('winter', 'Winter', 'winter', ['Rodelberg', 'Winterhütte', 'Schneemann', 'Festbaum']),
  ],
  play: [
    {
      id: 'fairground', title: 'Jahrmarkt',
      toys: [
        ['ride', 0, 'Riesenrad'], ['ride', 1, 'Karussell'], ['ride', 2, 'Tassenfahrt'],
        ['stall', 0, 'Popcorn'], ['stall', 1, 'Ballons'], ['stall', 2, 'Zuckerwatte'], ['stall', 3, 'Ringwerfen'],
      ],
    },
    pack('dinosaurs', 'Dinos', 'dig', ['Sandfeld', 'Pinsel', 'Museum', 'Triceratops', 'Stegosaurus', 'T-Rex']),
    pack('balloon-post', 'Ballonpost', 'balloon', ['Postballon', 'Karoballon', 'Honigbiene', 'Landematte', 'Windfahne']),
    pack('music-road', 'Musikstraße', 'music', ['Do', 'Re', 'Mi', 'Sol', 'La', 'Glockenturm', 'Trommel']),
    pack('music-road', 'Musikautos', 'car', ['Glocke', 'Xylofon', 'Orgel', 'Trommel'], 26),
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

export function defaultChoices() {
  return Object.fromEntries(Object.keys(packs).map(tool => [tool, 0]));
}
