// One entry per expansion, in the order of the build menu. A single
// expansion can own multiple tabs, e.g. Notruf and Alltag.
export const packGuide = {
  'city-cars': {
    title: 'Stadtflitzer',
    content: 'Retro-Kleinwagen, Cabrio, Kombi, Taxi, Lieferwagen und Pick-up.',
    how: 'Zeichne eine Straße mit Abzweig. Setze ein Taxi und einen Lieferwagen darauf. Beide fahren selbstständig und wählen an der Kreuzung ihren Weg.',
  },
  railway: {
    title: 'Eisenbahn',
    content: 'Personenzug, Güterzug, Bahnhof und Güterbahnhof mit Kran. Weichen und Schranken entstehen automatisch.',
    how: 'Zeichne unter Wege → Gleis eine Strecke. Setze beide Züge darauf. Am Bahnhof steigen Fahrgäste ein und aus. Der Güterzug liefert Holz und Kisten zwischen zwei Güterbahnhöfen.',
  },
  parking: {
    title: 'Parkhaus',
    content: 'Parkhaus mit Schranke, Drehaufzug und zwei Etagen. Ladesäule und Parkuhr schmücken die Zufahrt.',
    how: 'Baue das Parkhaus an ein freies Straßenende mit Gegenverkehr. Setze ein Auto auf die Straße. Der Aufzug bringt es zum Stellplatz und später wieder hinunter.',
  },
  harbor: {
    title: 'Hafen',
    content: 'Autofähre, Frachter, Hafenkran und Leuchtturm.',
    how: 'Zeichne unter Wege → See das Ufer. Verbinde zwei Straßen mit Gegenverkehr per Fähre. Für den Frachter tippe zwei Punkte im See an. Ein Kran am Ziel verlädt Container.',
  },
  aviation: {
    title: 'Fliegerei',
    content: 'Landebahn, Doppeldecker, Jet, Tower, Hangar, Terminal und Windsack.',
    how: 'Ziehe eine kurze und eine lange Landebahn. Die Anzeige zeigt, ab wann Jets starten können. Flugzeuge wechseln die Bahn oder fliegen aus dem Raum und zurück.',
  },
  'city-services': {
    title: 'Stadtdienst',
    content: 'Notruf und Alltag mit Feuerwehr, Polizeibus, Rettung, Müllauto, Postauto, Linienbus und sechs Stationen.',
    how: 'Baue Häuser an eine Straße. Siehst du eine Flamme? Setze die Feuerwehr auf die Straße. Sie fährt zum Brand und danach zur Wache, falls du eine gebaut hast.',
  },
  'ice-cream': {
    title: 'Eisrunde',
    content: 'Ein Eiswagen für alle Eiswünsche und eine Eistheke für die Rückfahrt.',
    how: 'Zeichne eine Straße und warte auf eine Eistüte in einer Sprechblase. Setze den Eiswagen auf die Straße. Er fährt zu den Wartenden und hält zum Verteilen.',
  },
  'road-crew': {
    title: 'Straßenpflege',
    content: 'Kehrmaschine, Räumwagen, Abschlepper und Betriebshof. Sie kümmern sich um Herbstlaub, Schnee und Pannen.',
    how: 'Bei Pannen hilft der Abschlepper. Mit „Jahreszeiten“ räumen Kehrmaschine und Räumwagen Laub und Schnee weg. In etwa 12 Spielsekunden füllen sich die Spuren wieder.',
  },
  construction: {
    title: 'Baustelle',
    content: 'Bauplatz, Kipper, Mischer, Bagger, Drehkran und Bauwagen.',
    how: 'Setze den Bauplatz an eine Straße und den Kipper auf die Fahrbahn. Er bringt das Material für Erdgeschoss, Obergeschoss und Dach. Nach drei Lieferungen steht das Haus.',
  },
  neighbourhood: {
    title: 'Lieblingshäuser',
    content: 'Bäckerei, Kino, Buchladen, Stadthaus mit Balkonen und Villa mit Pool.',
    how: 'Baue eine Ladenzeile an einer Kurve. Die Eingänge zeigen zur nahen Straße. Halte den Pinch und bewege die Hand vor oder zurück, um ein Haus selbst auszurichten.',
  },
  park: {
    title: 'Stadtpark',
    content: 'Ententeich, Brunnen, Parkbank, Picknickdecke, Schaukel, Rutsche und Kletterburg.',
    how: 'Stelle eine Schaukel zwischen die Rutsche und die Kletterburg. Die Sitze schwingen von selbst. Pausiere das Spiel, um die Bewegung anzuhalten.',
  },
  'night-market': {
    title: 'Nachtmarkt',
    content: 'Lampions, Laterne, Imbiss, Blumenmarkt, Leuchtreklame und Lichterkette.',
    how: 'Wähle die Lichterkette und setze zwei Pfosten vor die Stände. Schalte unter Zahnrad → Spielfläche das Abendlicht ein. Auf dem Boden erscheint der Lichtschein.',
  },
  'farm-animals': {
    title: 'Hoftiere',
    content: 'Kuh, Pferd, Schaf, Schwein, Hund und Kaninchen sowie ein Zaun zum Zeichnen.',
    how: 'Ziehe einen Zaun um eine große Wiese. Lass das letzte Ende am ersten Pfosten einrasten. Setze ein Pferd hinein. Es läuft umher und bleibt im Gehege.',
  },
  woodland: {
    title: 'Waldgeflüster',
    content: 'Fuchs, Reh, Igel, Eichhörnchen, Eule, Specht, Pilze und Baumstumpf.',
    how: 'Setze ein Reh und ein Eichhörnchen auf eine Lichtung. Das Reh läuft, das Eichhörnchen hüpft. Stelle einen Specht dazu und beobachte, wie er am Stamm pickt.',
  },
  'mountain-rescue': {
    title: 'Bergrettung',
    content: 'Gipfel, Heliport mit Hubschrauber, Berghütte, Seilbahn und zwei Pinsel zum Anheben und Absenken des Geländes.',
    how: 'Setze einen Gipfel. Baue im Tal den Heliport. Der Hubschrauber holt die Person vom Berg. Ziehe die Seilbahn zur Hütte und verlängere sie am Endmast.',
  },
  winter: {
    title: 'Jahreszeiten',
    content: 'Alle 45 Spielsekunden wechselt die Jahreszeit. Schalte das Pack unter Zahnrad → Spielfläche aus, dann bleibt es Sommer.',
    how: 'Setze Hütte, Schneemann und Festbaum und schau, wie sie sich verändern. Die Rodelbahn läuft das ganze Jahr. Jede Schneeladung des Räumwagens bringt eine schnelle Runde.',
  },
  fairground: {
    title: 'Jahrmarkt',
    content: 'Riesenrad, Karussell, Tassenfahrt und vier Stände für Popcorn, Ballons, Zuckerwatte und Ringwerfen.',
    how: 'Stelle die drei Fahrgeschäfte nebeneinander. Sie drehen sich von selbst. Beobachte die Gondeln am Riesenrad. Sie bleiben beim Fahren aufrecht.',
  },
  dinosaurs: {
    title: 'Dinos',
    content: 'Sandfeld, Pinsel, Fossilien und Museum. Triceratops, Stegosaurus und T-Rex laufen frei umher.',
    how: 'Setze ein Sandfeld und ein Museum. Tippe mit dem Pinsel dreimal auf das Sandfeld. Mit jedem Fund wächst im Museum das T-Rex-Skelett.',
  },
  'balloon-post': {
    title: 'Ballonpost',
    content: 'Postballon, Karoballon, Honigbiene, Landematte und Windfahne.',
    how: 'Setze einen Ballon und zwei Landematten. Er fliegt sie abwechselnd an und wirft Päckchen am Fallschirm ab. Eine Windfahne verändert die Flugbahn.',
  },
  'music-road': {
    title: 'Musikstraße',
    content: 'Fünf Töne, Trommelfeld, Glockenturm und vier Musikautos mit Glocke, Xylofon, Orgel oder Trommel.',
    how: 'Lege Do, Re und Mi auf die Straße und stelle den Glockenturm daneben. Jedes Auto spielt die Töne. Die Glocke schwingt mit. Vergleiche die Klänge der Musikautos.',
  },
};
