# Little Lanes

[In der Quest 3 öffnen](https://topperdel.github.io/MagicCARpet/)

Little Lanes bringt die vernetzten Straßen, Wegepunkte, Spuren und den Spielzeugverkehr aus MagicCARpet in den Quest-Browser. Das Spiel läuft ausschließlich in einer WebXR-Sitzung mit Passthrough. Andere Geräte zeigen die Anleitung und den Link. Für den Browserprototyp bleiben die Straßen zweispurig mit Gegenverkehr. Die native StereoKit-Version liegt weiterhin im Hauptverzeichnis.

## Die erste Straße

1. Im normalen Browserprofil der Quest die HTTPS-Seite öffnen. **In XR starten** wählen und den Zugriff auf Mixed Reality erlauben. Die Spielfläche beginnt leer. Bei bereits gespeichertem Ort kurz im Raum umsehen.
2. Mit dem Controller oder dem Handstrahl auf den Boden zielen. Mit dem Auslöser oder einem Pinch zwei Punkte setzen oder gedrückt halten und ziehen. Kreuzungen verbinden sich. **Zurück** verwirft auch einen begonnenen Abschnitt.
3. **Autos** wählen, bei Bedarf das Modell wechseln und auf die Straße zeigen. Ein weiteres Drücken setzt das Auto ein. Häuser und Bäume auf freien Flächen platzieren. **Beispiel** zweimal wählen, um eine fertige Stadt zu laden. Dieser Schritt ersetzt die aktuelle Stadt und lässt sich rückgängig machen.
4. Über **Höhe** die ganze Stadt auf eine andere Ebene bringen. Hand oder Controller neben die gewünschte Höhe halten und dort erneut auslösen. **Boden** setzt die Ebene zurück. **Belag aus** lässt die Autos etwa über einen bedruckten Spielteppich fahren.
5. Mit **Beenden** zurück zur Startseite. Die Brille braucht eine freie Spielfläche. Das Spiel erkennt keine Möbel, Wände oder Stufen.

## Wie die Stadt an ihrem Platz bleibt

Die Stadt belegt bis zu 8 × 5,5 m. Ein Meter entspricht acht Spieleinheiten. Der erste Aufbau orientiert sich am Standort und an der Blickrichtung beim Start. Nach der ersten Änderung legt Little Lanes einen Bodenanker an und speichert dessen dauerhafte Kennung zusammen mit Straßennetz, Fahrzeugen, Objekten und zusätzlicher Höhe im lokalen Browserspeicher. Es gibt einen automatisch gespeicherten Spielstand. Die App sendet keine Raumdaten an einen Server.

Beim nächsten Start im selben Profil auf derselben Quest unter derselben Webadresse sucht WebXR den Anker. Nur eine verfügbare, getrackte Pose lässt die Stadt erscheinen. Die Quest kann die Position beim Wiederfinden korrigieren. Bei kurzzeitigem Trackingverlust wartet das Spiel mit ausgeblendeter Stadt. **Laden** ruft den Stand vom Sitzungsbeginn ab. Falls der Ort fehlt, zuerst im Raum umsehen und die Suche mit **Laden** wiederholen. **Hierher** zweimal drücken verlegt die Stadt bewusst an den aktuellen Standort und richtet sie nach der Blickrichtung aus.

Die Ortung hängt vom Headset und den Berechtigungen ab. Ohne dauerhafte Anker bleibt der Stadtplan lokal nutzbar und muss nach einem Neustart neu platziert werden. Das Löschen der Websitedaten oder ein Wechsel von Domain, Profil oder Gerät kann den Zugriff auf den Spielstand unterbrechen. Es gibt keine Synchronisierung zwischen Geräten.

[Meta-Dokumentation zu persistenten Ankern](https://developers.meta.com/vr/documentation/web/webxr-mixed-reality/) und [WebXR Anchors Module](https://immersive-web.github.io/anchors/).

## Entwicklung

Im Verzeichnis `web` mit Node 22 oder neuer ausführen.

```sh
npm ci
npm test
npm run build
```

Der Build erzeugt `dist/index.html` mit allen Skripten, Schriften, Bildern und Lizenztexten. Über HTTPS bereitstellen. Auf GitHub Pages liegen nur diese Datei und eine leere `.nojekyll` im Branch `gh-pages`. Eine Änderung am Quellcode veröffentlicht keinen neuen Build.

## Auf einer echten Quest prüfen

- Einen Weg an zwei unverrückbaren Bodenmerkmalen entlang zeichnen, einen Baum daneben setzen und die Bestätigung des Raumankers abwarten.
- Die Sitzung beenden, den Tab neu laden und von einer anderen Stelle mit geänderter Blickrichtung starten. Beide Wegenden und die Ausrichtung des Baums vergleichen.
- Die eingestellte Höhe nach einem Neustart prüfen. Den Anker ein zweites Mal nach Neuzentrierung und kurzem Absetzen der Brille testen.
- Mit Handtracking und mit Controllern einen Weg ziehen, ein Auto platzieren und den Belag ausblenden. Bei fehlender Ortung prüfen, ob der Spielstand erhalten bleibt.

Die Tests unter `test/` verwenden simulierte WebXR-Schnittstellen. Messungen am physischen Gerät stehen aus.
