# Little Lanes

[In der Quest 3 öffnen](https://topperdel.github.io/MagicCARpet/)

Little Lanes bringt die vernetzten Straßen, Wegepunkte, Spuren und den Spielzeugverkehr aus MagicCARpet in den Quest-Browser. Das Spiel läuft ausschließlich in einer WebXR-Sitzung mit Passthrough. Andere Geräte zeigen die Anleitung und den Link. Einbahnstraßen und Straßen mit Gegenverkehr haben eine bis drei Spuren je Richtung. Die native StereoKit-Version liegt weiterhin im Hauptverzeichnis.

[Ideen für spätere Erweiterungen](IDEEN.md)

## Im Zimmer umhergehen

Blendet die Quest beim Verlassen des stationären Bereichs auch die Werkzeugleiste aus, stelle die Grenze **bei laufendem Spiel** um. Öffne mit der rechten Meta-Taste den Navigator und wähle oben in der Statusleiste **Grenze → Zu Roomscale wechseln**. Zeichne den freien, sicheren Bereich im Zimmer ein. Die Quest kann für die Startumgebung und für Apps verschiedene Grenzen verwenden. [Anleitung von Meta](https://www.meta.com/help/quest/463504908043519/)

Das Spiel verändert die Systemgrenze nicht. Die Karte wächst mit den Straßen. Es gibt keinen festen Rand um den Startpunkt. Der Zielstrahl reicht vom aktuellen Standort bis zu 15 m, damit ein fast waagerechter Strahl keinen weit entfernten Punkt erzeugt. Die Stadt kann bis zu 500 Straßenabschnitte, 200 Gebäude oder Bäume und 32 Fahrzeuge enthalten.

## Die erste Straße

1. Im normalen Browserprofil der Quest die HTTPS-Seite öffnen. **In XR starten** wählen und den Zugriff auf Mixed Reality erlauben. Die Spielfläche beginnt leer. Bei bereits gespeichertem Ort kurz im Raum umsehen.
2. Mit dem Controller oder dem Handstrahl auf den Boden zielen. Mit dem Auslöser oder einem Pinch zwei Punkte setzen oder gedrückt halten und ziehen. Kreuzungen verbinden sich. **Zurück** verwirft auch einen begonnenen Abschnitt.
3. **Autos** wählen, bei Bedarf das Modell wechseln und auf die Straße zeigen. Ein weiteres Drücken setzt das Auto ein. Häuser und Bäume auf freien Flächen platzieren. **Beispiel** zweimal wählen, um eine fertige Stadt zu laden. Dieser Schritt ersetzt die aktuelle Stadt und lässt sich rückgängig machen.
4. Über **Höhe** die ganze Stadt auf eine andere Ebene bringen. Hand oder Controller neben die gewünschte Höhe halten und dort erneut auslösen. **Boden** setzt die Ebene zurück. **Belag aus** lässt die Autos etwa über einen bedruckten Spielteppich fahren.
5. Mit **Beenden** zurück zur Startseite. Halte deine Laufwege frei. Das Spiel warnt dich nicht vor Möbeln, Wänden oder Stufen.

## Wenn echte Dinge die Stadt verdecken

Stelle einen offenen Papptunnel über eine Straße und schau von oben auf die Autos. Mit einer aktuellen Tiefenkarte der Quest verschwinden die Autos unter dem Dach und tauchen auf der anderen Seite wieder auf. Hebst du den Tunnel an, siehst du die Straße wieder. Die Autos fahren auf ihren gewohnten Wegen weiter. Die Verdeckung verändert weder die Verkehrsregeln noch den Verlauf der Straßen.

Tippe unten rechts in der Werkzeugleiste auf **Verdeckung**, um die Einstellung zu wechseln. Sie gilt für die ganze Stadt. Werkzeugleiste und Zielstrahl bleiben sichtbar.

| Einstellung | Wann sie hilft |
| --- | --- |
| Normal | Voreinstellung. Gleicht kleine Messfehler am Boden oder auf dem Tisch aus (etwa 2 cm). |
| Teppich | Wenn die Straße auf einem unebenen Teppich flackert, vergrößert sich die Toleranz auf etwa 4 cm. |
| Aus | Zeigt die Stadt vollständig, auch hinter echten Gegenständen. |
| Fein | Für flache Gegenstände auf ebenem Untergrund. Die Toleranz beträgt etwa 7 mm. |

Die Werte sind Toleranzen für die Darstellung. Sehr dünne, glänzende oder durchsichtige Dinge und schnelle Bewegungen können Lücken an den Kanten hinterlassen. Stelle über **Höhe** zuerst die richtige Spielfläche ein. Eine falsche Höhe kann die Straße im Untergrund verschwinden lassen.

Tippe auf **ⓘ** neben **Verdeckung**, um die Diagnose einzublenden. Sie ersetzt vorübergehend die Größen- und Höhenanzeige. Mit **×** schließt du sie wieder. Die Einstellung und eine angefangene Straße bleiben erhalten.

- **Tiefenbilder aktiv** zeigt die Art der Messwerte (linear oder projiziert), das vom Browser gewählte GPU-Format (`unsigned-short` oder `float32`) und die Auflösung, sofern verfügbar.
- **Ohne Tiefe** bedeutet, dass die Sitzung keinen nutzbaren Tiefenzugriff hat. **WebXR ohne depth-sensing** heißt, dass WebXR die Funktion für diese Sitzung nicht meldet. Der genaue Grund ist dann unbekannt. Hat der Browser die Tiefenanfrage mit einem Fehler abgelehnt oder ein unbekanntes Format geliefert, zeigt die Diagnose das an.
- **Warte …** bedeutet, dass der Zugriff eingerichtet ist, aber gerade keine nutzbaren Bilder vorliegen. Die Verdeckung setzt mit neuen Messwerten automatisch wieder ein.

Du kannst auch ohne Tiefenbilder weiterspielen. Die App verarbeitet sie nur für die aktuelle Darstellung und speichert oder überträgt sie nicht.

## Maßstab auf dem Spielteppich

Die Tasten **−** und **+** verändern die Größe der gesamten Stadt in Schritten von fünf Prozentpunkten. Die Mitte der vorhandenen Stadt bleibt dabei am selben Ort. Der Raumanker und die eingestellte Boden- oder Tischhöhe bleiben erhalten. **Zurück** nimmt auch eine Größenänderung zurück.

Neue Städte starten mit 35 %. Gespeicherte Städte aus früheren Versionen öffnen sich in der ursprünglichen Größe von 100 %. Beim nächsten Öffnen gilt der zuletzt gespeicherte Maßstab. Die Zentimeteranzeige zeigt die Breite der eingestellten Straße einschließlich Rand. Eine Straße mit je einer Spur pro Richtung ist bei 20 % etwa 5,5 cm breit, bei 35 % etwa 9,5 cm und bei 100 % etwa 27,3 cm.

Am besten zuerst den Maßstab wählen und dann die aufgedruckten Straßen nachzeichnen. Über **Belag aus** lässt sich der Asphalt ausblenden.

## Hand, Fahrspuren und Richtung

Die gelbe Markierung bei **Hand wechseln** zeigt die aktive Hand. Zum Wechseln mit einer der beiden Hände die Taste auswählen. Während eines Strichs bleibt die beginnende Hand zuständig.

- **Straße** wählen. Über die Spurentaste eine, zwei oder drei Spuren je Richtung einstellen. Bei Gegenverkehr ergeben sich so insgesamt zwei, vier oder sechs Spuren.
- Die Richtungstaste schaltet zwischen Gegenverkehr, Einbahn in Zeichenrichtung und Einbahn entgegen der Zeichenrichtung um. Die Pfeile auf dem Asphalt zeigen, wie die Autos fahren. Endet die Einbahn ohne Ausfahrt, startet das Auto nach einer kurzen Pause an einem zulässigen Einfahrpunkt neu.
- Für bestehende Straßen **Straße ändern** wählen und auf den Abschnitt zeigen. Der markierte Abschnitt lässt sich mit denselben Tasten sofort ändern. Die Änderung endet an Kreuzungen oder am Ende des gezeichneten Strichs. In älteren Spielständen ohne gespeicherten Strich bearbeitet man jeweils das angetippte Teilstück.
- **Zurück** und **Vor** nehmen Änderungen zurück oder wenden sie erneut an. Wenn breitere Straßen mit Gebäuden oder Bäumen kollidieren würden, überspringt das Spiel die zu breite Einstellung.

## Wie die Stadt an ihrem Platz bleibt

Die Straßen liegen in einem lokalen Koordinatensystem. Bei 100 % entspricht ein Meter acht Spieleinheiten. Der erste Aufbau orientiert sich am Standort und an der Blickrichtung beim Start. Nach der ersten Änderung legt Little Lanes einen Bodenanker an und speichert dessen dauerhafte Kennung zusammen mit Straßennetz, Fahrzeugen, Objekten und zusätzlicher Höhe im lokalen Browserspeicher. Es gibt einen automatisch gespeicherten Spielstand. Die App sendet keine Raumdaten an einen Server.

Beim nächsten Start im selben Profil auf derselben Quest unter derselben Webadresse sucht WebXR den Anker. Nur eine verfügbare, getrackte Pose lässt die Stadt erscheinen. Die Quest kann die Position beim Wiederfinden korrigieren. Bei einer kurzen Lücke im Ankertracking bleibt die Stadt bis zu 1,2 Sekunden sichtbar, solange die Quest den Bodenbezug noch verfolgt. Bearbeiten ist in dieser Pause gesperrt. Dauert die Unterbrechung länger, blendet das Spiel die Stadt aus. **Laden** ruft den Stand vom Sitzungsbeginn ab. Falls der Ort fehlt, zuerst im Raum umsehen und die Suche mit **Laden** wiederholen. **Hierher** zweimal drücken verlegt die Stadt bewusst an den aktuellen Standort und richtet sie nach der Blickrichtung aus.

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

- Eine Kurve zeichnen, einen Abzweig setzen und nur die Kurve bis zur Kreuzung auf Einbahn umstellen. Beide Pfeilrichtungen und die Spurenzahl mit tatsächlichem Verkehr vergleichen.
- Die aktive Hand kurz aus dem Sichtfeld nehmen. Mit der anderen Hand darf keine Straße entstehen, bis die Hand bewusst gewechselt wird.
- Bei 35 % und 100 % einen Karton zwischen Brille und Stadt bewegen. Prüfen, ob beide Augen die passende Kante sehen und ob Autos, Straße, Schatten und Bäume dahinter verschwinden. Vor dem Karton müssen die Autos sichtbar bleiben. Auch mit verdeckter Stadt müssen Menü und Zielstrahl bedienbar sein.
- Auf dem Boden und auf einer über **Höhe** gewählten Tischplatte alle vier Stufen durchschalten. **Aus** muss die vollständige Stadt zeigen. Ein Wechsel darf keine angefangene Straße löschen.
- Die Diagnose über **ⓘ** öffnen und beide Zeilen prüfen. Auch bei **Ohne Tiefe** muss sie sich öffnen lassen. Nach **×** müssen die Tasten für den Maßstab wieder funktionieren.
- Die Sitzung unterbrechen, wieder aufnehmen und neu starten. Ohne Tiefenfreigabe und bei vorübergehend fehlenden Messwerten darf kein altes Tiefenbild die Stadt verdecken.

Die Tests unter `test/` verwenden simulierte WebXR-Schnittstellen. Messungen am physischen Gerät stehen aus.
