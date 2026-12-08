# Changelog

Alle nennenswerten Änderungen an Inkpane. Format angelehnt an
[Keep a Changelog](https://keepachangelog.com/de/1.1.0/).

## [0.19.1] – 08.12.2026 – Zirkel mit Finger und Maus

### Hinzugefügt

- **Kreise mit Finger bzw. Maus:** den Griff des Zirkels um die Spitze drehen zeichnet einen
  Bogen bzw. vollen Kreis. An der Mine entscheidet die erste Bewegung: von der Spitze weg bzw.
  zu ihr hin stellt den Radius ein, seitlich zeichnet einen Bogen
- Die Spitze rastet jetzt auch auf **Gitterpunkte der Vorlage** ein (Kariert, Millimeterpapier,
  Koordinatensysteme)

### Behoben

- An der Mine sprang beim Ziehen nur der Radius vor und zurück, ein Kreis entstand nicht
- Beim Verschieben des Zirkels bewegte sich manchmal die Ansicht: Spitze und Schenkel waren bei
  kleinem Zoom nur wenige Pixel breit. Jetzt haben alle Teile einen Fangbereich von ca. 18 px

 – 08.12.2026 – Etappe 18: Zirkel

### Hinzugefügt

- **Zirkel** als drittes Hilfsmittel neben Lineal und Geodreieck (Knopf lange drücken bzw.
  Rechtsklick → „Zirkel“; Antippen blendet ein/aus). Kreisbögen und Kreise mit festem Radius
  um einen gewählten Mittelpunkt – für Konstruktionen wie mit dem Schulzirkel
- **Verschieben** mit Finger bzw. Maus (mit dem Hand-Werkzeug auch mit dem Stift); die Spitze
  rastet auf Strichenden und Ecken von Formen ein
- **Radius** an der Mine ziehen (Anzeige „r = 4,5 cm“, rastet auf halbe Millimeter) oder im
  Menü als Zahl eingeben (0,5–50 cm); wird gemerkt
- **Bogen zeichnen:** Stift bzw. Textmarker auf dem Zirkel oder an der Mine aufsetzen und um die
  Spitze herumführen – der Bogen beginnt an der Mine, liegt genau auf dem Kreis und folgt der
  Drehung (bis zum vollen Kreis); der Zirkel dreht mit, Gradanzeige des überstrichenen Winkels.
  Der Bogen ist ein gewöhnlicher Strich (speichern, radieren, Lasso, Rückgängig)
- Im Präsentationsfenster wie Lineal und Geodreieck zeigbar (Einstellung im selben Menü)

 – 08.12.2026 – Knopf „Kopieren“, Leisten neu geordnet

### Hinzugefügt

- Knopf **„Kopieren“** in der Zeichenleiste links neben „Einfügen“ (Werkzeuge „Auswahl“ und
  „Objekt“); grau, solange nichts gewählt ist

### Geändert

- **Werkzeuge gruppiert:** Ansehen | Stift, Textmarker, Form, Radierer | Objekt, Auswahl |
  Laserpointer, mit dünnen Trennern dazwischen. Auch die obere Leiste trennt Datei-Knöpfe,
  Blättern, Zoom und Präsentieren/Einstellungen sichtbar
- **Zeichenleiste zweizeilig** unter 1440 px Breite (Surface quer, hochkant, kleine Fenster):
  oben Werkzeuge und Speicherplätze, darunter die Einstellungen des Werkzeugs; Lineal und
  Rückgängig/Wiederholen bleiben rechts. Die Höhe bleibt beim Werkzeugwechsel gleich.
  Links oder rechts angeordnet steht sie in zwei Spalten
- Die obere Leiste bricht in schmalen Fenstern in eine zweite Zeile um, statt dass Knöpfe sich
  überlagern; in der installierten App (Fensterknöpfe in der Titelleiste) wird sie schon unter
  1360 px kompakt

### Behoben

- In Fenstern unter ca. 1440 px Breite liefen Lineal, Rückgängig und Wiederholen unsichtbar aus
  der Zeichenleiste heraus, und die Knöpfe des Radierers überlappten sich
- Senkrechte Zeichenleiste: Die unteren Knöpfe waren auch auf großen Bildschirmen abgeschnitten
- Installierte App bei 1280 px bzw. hochkant: Knöpfe der oberen Leiste lagen unter den
  Fensterknöpfen

## [0.18.0] – 08.12.2026 – Etappe 17: Kopieren, Einfügen, Bild aus Datei

### Hinzugefügt

- **Lasso-Auswahl kopieren, ausschneiden und einfügen** – auf einer anderen Seite oder in einem
  anderen Tab: Strg+C, Strg+X, Strg+V bzw. die neuen Knöpfe „Kopieren“ und „Ausschneiden“ in der
  Leiste der Auswahl und „Einfügen“ in der Zeichenleiste (Werkzeuge „Auswahl“ und „Objekt“).
  Eingefügt wird mittig im sichtbaren Teil der aktuellen Seite, in der Größe des Originals, und
  danach ist die Kopie gewählt. **Strg+V fügt immer das zuletzt Kopierte ein:** Wer nach dem
  Kopieren in Inkpane anderswo ein Bild kopiert, bekommt das Bild
- **Bilder einzeln kopieren:** Antippen eines Bilds mit dem Lasso wählt nur das Bild, nicht die
  Notizen darauf (eine Schlinge wählt weiterhin alles darin). Ist genau ein Bild gewählt, legt
  „Kopieren“ es in voller Auflösung in die Windows-Zwischenablage – zum Einfügen in Word,
  PowerPoint usw.; in Inkpane kommt es mit Strg+V in seiner Größe
- **Bildmenü ohne Werkzeugwechsel:** Rechtsklick (Maus) bzw. langes Drücken (Stift, Finger) auf
  ein Bild öffnet „Bild kopieren“. Außerhalb von Bildern öffnet der Rechtsklick wie bisher das
  Seitenmenü
- **Bild aus Datei:** Knopf „Bild aus Datei“ in der Leiste des Werkzeugs „Objekt“ (Dateidialog)
  und Bilddateien aus dem Explorer auf die Seite ziehen (das Bild kommt an die Stelle des
  Loslassens). PNG, JPEG, WebP und GIF (erstes Bild)

### Geändert

- Der Knopf „Bild einfügen“ heißt jetzt „Einfügen“ und fügt auch eine kopierte Auswahl ein

### Technisch

- `ink/element-clipboard.ts`: Kennung der Auswahl als HTML über das Kopieren-Ereignis (ohne
  Erlaubnis), bei einem einzelnen Bild zusätzlich PNG und eigenes Format über die Async
  Clipboard API; Wiedererkennen des kopierten Bilds am Bildpunkt-Vergleich. `app/image-menu.ts`,
  `pasteElements`/`tapSelection`/`imageAt` in `ink/selection.ts`, langes Drücken auf Bilder in
  `PenInput`, Bilder beim Ziehen in `installFileDrop`
- 267 Tests (neu: Kennung, Wahl beim Einfügen, Bildvergleich, Platzierung, Antippen von Bildern,
  Bilddateien)

## [0.17.0] – 08.12.2026 – Etappe 16: Leeres Dokument

### Hinzugefügt

- **Neues Dokument ohne PDF** (Tafelbild): Knopf „Neues Dokument“ in der Werkzeugleiste (links
  neben „PDF öffnen“) und auf der Startseite. Ein Dialog fragt nach dem Format (A4 hoch, A4 quer,
  16:9) und der Vorlage (Weiß, Kariert, Liniert, Lineaturen, Millimeterpapier,
  Koordinatensysteme); die letzte Wahl wird gemerkt. Der Tab heißt „Unbenannt 1“, „Unbenannt 2“ …
  Weitere Seiten wie gewohnt über das Seitenmenü (leere Seite, duplizieren, drehen …)
- **Speichern** eines neuen Dokuments: Beim ersten Mal fragt der Speichern-Dialog nach Ort und
  Namen (vorgeschlagen: „Unbenannt 1.pdf“ im Ordner Dokumente) und schreibt eine neue PDF – es
  gibt kein Original, also keine „_inkpane“-Kopie. Danach heißt der Tab wie die Datei, Strg+S
  speichert ohne Dialog in dieselbe Datei, und sie steht unter „Zuletzt geöffnet“. Die Datei ist
  eine normale Inkpane-PDF (Zeichnungen beim Wiederöffnen bearbeitbar)
- **Zwischenspeicher** auch für neue Dokumente: Nach einem Absturz listet die Startseite
  „Unbenannt 1“; „Öffnen“ stellt Seiten und Zeichnungen wieder her (auch das Ziel, falls schon
  einmal gespeichert wurde)

### Technisch

- Grundlage eines neuen Dokuments ist eine im Speicher erzeugte Mini-PDF (eine Seite, eigene
  /ID für den Zwischenspeicher-Schlüssel); gezeigt wird darauf eine leere Seite als Seitenfolge.
  Beim Speichern fällt die Grundlage-Seite weg. Dafür u. a. `pdf/new-document.ts`,
  `app/new-document-dialog.ts`, `DocumentSource.created`, `RecoveryEntry.created/target`
- 250 Tests (neu: Mini-PDF, Formate, Speichern ohne Grundlage-Seite, Nummerierung, Dateiname)

## [0.16.2] – 08.12.2026 – Korrekturen am Lineal

### Behoben

- Wechsel zwischen Lineal und Geodreieck bei ausgeblendetem Hilfsmittel: Beim Einblenden
  erschien noch das vorher gewählte, wenn es auf derselben Seite lag. Jetzt erscheint sofort
  das gewählte (an derselben Stelle)

### Geändert

- **Hand-Werkzeug:** Der Stift bewegt jetzt Lineal bzw. Geodreieck, wenn er darauf aufsetzt
  (bisher verschob er die Ansicht). Neben dem Hilfsmittel verschiebt er weiter die Ansicht;
  bei den Zeichenwerkzeugen zeichnet der Stift wie bisher an der Kante entlang

## [0.16.1] – 08.12.2026 – Geodreieck nach Vorlage, schmaleres Lineal

Nach der Prüfung von Etappe 15 auf dem Surface (Verschieben, Drehen, Zeichnen an der Kante,
Handballen, Präsentationsfenster: alles in Ordnung).

### Geändert

- **Geodreieck** neu gezeichnet nach dem im Unterricht verwendeten Schul-Geodreieck (Maße ab
  dem Nullpunkt aus der Vorlage übernommen): Millimeter-Skala 7–0–7 cm an der langen Kante,
  Gradstriche an den kurzen Kanten (radial zum Nullpunkt, 10°-Striche bis zum Band), gelbes
  Band mit der äußeren Winkelskala 10°–170° und der 90 im Kreis, innere Winkelskala
  (umgekehrt), Parallelen zur langen Kante im Abstand von 5 mm, Hilfsskalen 1–3 cm bei
  ±2,5 cm und gestrichelte 45°-Linien. Die Zahlen stehen wie auf dem Vorbild auf dem Kopf
  (lesbar mit der Spitze zum Betrachter)
- **Lineal** 1 cm schmaler: 17 × 2,5 cm statt 17 × 3,5 cm

## [0.16.0] – 07.12.2026 – Etappe 15: Lineal und Geodreieck

### Hinzugefügt

- **Lineal und Geodreieck:** Knopf „Lineal“ in der Zeichenleiste (rechts, vor Rückgängig)
  blendet das Hilfsmittel über der aktuellen Seite ein und aus. Langes Drücken bzw. Rechtsklick
  auf den Knopf wählt **Lineal oder Geodreieck** und ob es **im Präsentationsfenster** erscheint
  (Standard: nicht zeigen); beides wird gemerkt
- **Bedienen mit den Fingern:** ein Finger verschiebt, zwei Finger drehen (der zweite darf auch
  neben dem Hilfsmittel liegen). Beim Drehen zeigt eine Gradanzeige den Winkel; bei 0°, 45°,
  90° … rastet es leicht ein. Mit der Maus lässt es sich verschieben. Liegt der Handballen beim
  Schreiben darauf, bewegt es sich nicht
- **An der Kante zeichnen:** Stift bzw. Textmarker, die auf dem Hilfsmittel oder bis ca. 22 px
  neben einer Kante aufsetzen, zeichnen genau an der Kante entlang (gerader Strich, liegt außen
  an der Kante an, nicht über ihre Enden hinaus); weiter weg zeichnen sie frei. Beim Lineal die
  beiden langen Kanten, beim Geodreieck alle drei
- **Aussehen:** von Inkpane als Vektorgrafik gezeichnet, halbtransparent; Skala in echten
  Zentimetern der Seite (wie die Vorlagen). Lineal 17 cm mit Skala 0–16 cm; Geodreieck mit
  16 cm langer Kante, Skala 7–0–7 cm und Winkelskala 0°–180° in beide Richtungen. Bei kleinem
  Zoom entfallen Millimeter- und 1°-Striche
- Lineal und Geodreieck sind Hilfsmittel: nicht gespeichert, nicht in den Miniaturen; nach dem
  Start ausgeblendet

## [0.15.1] – 07.12.2026 – Korrekturen nach der Prüfung von Etappe 14

### Geändert

- **Seite drehen dreht alles mit** – auch Notizzettel, Aufgaben, Sprech- und Gedankenblasen und
  eingefügte Bilder (vorher blieben sie aufrecht). Bilder und die Schrift darauf passen nach dem
  Drehen zusammen, wie bei einem gedrehten Blatt Papier (siehe `docs/decisions/005-objekte-drehen.md`).
  Gedrehte Objekte lassen sich wie bisher mit dem Lasso wählen, verschieben und skalieren; die
  gespeicherte Kopie zeigt sie gedreht
- Datenformat der Inkpane-Daten: Version 5 (Objekte mit Drehung); ältere Kopien bleiben lesbar

## [0.15.0] – 07.12.2026 – Etappe 14: Seiten drehen und Radierergrößen

### Hinzugefügt

- **Seite drehen** im Seitenmenü (Miniatur: Rechtsklick bzw. langes Drücken, Knopf „Seite“):
  „Nach links drehen“ und „Nach rechts drehen“, je 90°. Striche und Formen drehen mit; Objekte
  und Bilder bleiben aufrecht, nur ihre Lage dreht sich (ragen sie danach über den Rand, werden
  sie auf die Seite geschoben). Ein Schritt für Rückgängig; Präsentationsfenster und Miniaturen
  folgen
- **Leere Seiten** wechseln beim Drehen ins andere Format (z. B. A4 quer); das Muster wird für
  das neue Format neu gezeichnet – alle Vorlagen gibt es so auch im Querformat
- In der gespeicherten **Kopie** ist die Seite gedreht (`/Rotate` bei PDF-Seiten, gedrehtes
  Format bei leeren Seiten). Die Inkpane-Daten bleiben Version 4
- **Radierer in drei Größen** (klein, mittel = bisherige Größe, groß) in der Zeichenleiste, wenn
  der Radierer gewählt ist. Gilt auch für Radierer-Ende und Seitentaste, wird gemerkt; der
  Radierkreis zeigt die gewählte Größe

## [0.14.0] – 04.12.2026 – Etappe 13: Ebenen und Koordinatensystem

### Hinzugefügt

- **Nach vorne / Nach hinten** in der Leiste der Lasso-Auswahl: Die Auswahl (Striche, Formen,
  Objekte, Bilder) kommt direkt vor das oberste bzw. hinter das unterste Element, das sie
  überschneidet – z. B. Schrift, die unter einem Notizzettel verschwunden ist, wieder nach vorne
  holen. Die Reihenfolge innerhalb der Auswahl bleibt; ein Schritt für Rückgängig.
  Präsentationsfenster, Miniaturen und die gespeicherte Kopie zeigen die neue Reihenfolge

### Geändert

- Vorlage **„Koordinaten I“** (I. Quadrant): zwei getrennte Koordinatensysteme übereinander
  statt eines mit sehr langer y-Achse. Achsen und Pfeilspitzen enden zwei Kästchen (1 cm) vor
  dem Gitterrand bzw. vor dem anderen System – Platz für „x“ und „y“. Auf sehr niedrigen Seiten
  bleibt es bei einem System. Ungespeicherte leere Seiten zeigen gleich die neue Vorlage, schon
  gespeicherte Kopien behalten die alte

## [0.13.1] – 04.12.2026 – Korrekturen nach der Prüfung von Etappe 12

### Behoben

- Knopf **„Bild einfügen“**: Beim ersten Mal kam nach der Erlaubnisabfrage die Meldung „Kein
  Zugriff“. Inkpane wartet jetzt auf die Antwort und liest die Zwischenablage dann erneut
- **Ansicht bewegte sich beim Radieren**, vor allem mit dem Radierer-Ende: Verlässt der Stift
  beim kurzen Abheben den Erkennungsbereich, hält die Handballensperre noch 0,5 s (statt
  0,15 s). Außerdem bleibt die Ansicht während Strichen, Radieren und Lasso-Gesten fest stehen

## [0.13.0] – 03.12.2026 – Etappe 12: Bilder aus der Zwischenablage

### Hinzugefügt

- **Bild einfügen** mit **Strg+V** oder dem Knopf „Bild einfügen“ in der Leiste des Werkzeugs
  „Objekt“: Das Bild aus der Zwischenablage erscheint mittig im sichtbaren Teil der aktuellen
  Seite (höchstens 70 % der Seite) und ist gleich mit dem Lasso gewählt
- Große Bilder werden auf 2048 Bildpunkte (längste Kante) verkleinert und platzsparend
  gespeichert (PNG, große Fotos als JPEG)
- Bilder mit dem Lasso **verschieben, skalieren, duplizieren, löschen**; Antippen wählt das Bild
  samt der Schrift darauf. Bilder decken Älteres ab, der Stift schreibt darauf
- Bilder erscheinen im **Präsentationsfenster**, in den Miniaturen, auf dunklen Seiten und in der
  gespeicherten Kopie **als Bild im PDF** (auch in anderen Programmen sichtbar); beim Wiederöffnen
  der Kopie bleiben sie bearbeitbar. Der Zwischenspeicher sichert auch die Bilder
- Tastenkürzel-Übersicht: Strg+V

### Geändert

- Gespeicherte Strichdaten haben das Format Version 4 (Bilder); Kopien aus älteren Versionen
  lassen sich weiter öffnen

## [0.12.0] – 02.12.2026 – Etappe 11: Standardobjekte

### Hinzugefügt

- **Werkzeug „Objekt“** (Taste O): Notizzettel, Aufgabe (mit Kopf „Aufgabe“), Schreibfeld,
  Gedankenblase und Sprechblase auf der Seite einfügen – antippen (Standardgröße) oder
  aufziehen. Danach ist wieder der Stift gewählt, man schreibt direkt darauf
- Objekte decken ältere Striche ab und lassen sich so als **Abdeckung** nutzen; der Radierer
  lässt Objekte und alles, was sie verdecken, stehen
- **Lasso:** Objekte wählen (Antippen wählt das Objekt samt der Schrift darauf), verschieben,
  vergrößern/verkleinern, duplizieren, löschen und umfärben (Gelb, Grün, Blau, Rosa, Weiß)
- Objekte erscheinen im Präsentationsfenster, in den Miniaturen, auf dunklen Seiten und in der
  gespeicherten Kopie (als Anmerkung, auch in anderen PDF-Programmen sichtbar)

### Geändert

- Gespeicherte Strichdaten haben das Format Version 3 (Objekte); Kopien aus älteren Versionen
  lassen sich weiter öffnen

## [0.11.0] – 02.12.2026 – Etappe 10: Lasso-Auswahl

### Hinzugefügt

- **Werkzeug „Auswahl“** (Taste E): Mit Stift oder Maus eine Schlinge um Striche und Formen
  ziehen oder einen Strich antippen. Die Auswahl zeigt einen Rahmen mit Eck-Anfassern und eine
  kleine Leiste
- Auswahl **verschieben** (in den Rahmen setzen und ziehen) und **vergrößern/verkleinern** (an
  einer Ecke ziehen, Strichstärken wachsen mit)
- Auswahl **duplizieren** (leicht versetzt), **umfärben** (Stift- bzw. Textmarkerfarben) und
  **löschen** (auch mit Entf bzw. Rücktaste); Esc hebt die Auswahl auf
- Jede Aktion ist ein Schritt für Rückgängig; das Präsentationsfenster zeigt Bewegungen live

## [0.10.0] – 02.12.2026 – Etappe 9: Formen und Vorlagen

### Hinzugefügt

- **Werkzeug „Form“** (Taste G): Linie, Pfeil, Rechteck, Ellipse und Dreieck auf der Seite
  aufziehen, in Farbe und Stärke des Stifts. Umschalt bzw. Seitentaste beim Aufziehen rasten ein:
  Kreis, Quadrat, gleichseitiges Dreieck, Linien in 15°-Schritten. Rechteck, Ellipse und Dreieck
  lassen sich **füllen** (Strichfarbe, 25 % deckend)
- **Formerkennung:** Stift am Ende eines Strichs kurz (0,5 s) stillhalten – aus dem Strich wird
  eine saubere Linie, ein Kreis bzw. eine Ellipse, ein Rechteck oder ein Dreieck. Fast gerade
  Linien und Rechtecke werden ausgerichtet; kleine Striche bleiben Schrift. Abschaltbar in den
  Einstellungen
- **Neue Vorlagen für leere Seiten:** Lineatur Klasse 1–2 (mit Hilfslinien) und Klasse 3–4,
  Millimeterpapier, Koordinatensystem im I. Quadranten und mit vier Quadranten (Achsen, Pfeile,
  Skalenstriche alle 1 cm)
- Entscheidungsnotiz `decisions/004-objekte.md` (Formen und Objekte im Datenmodell)

### Geändert

- Gespeicherte Strichdaten haben das Format Version 2 (Formen); Kopien aus älteren Versionen
  lassen sich weiter öffnen
- Etappe 9 ist neu gegliedert: 9 Formen und Vorlagen, 10 Lasso-Auswahl, 11 Standardobjekte,
  12 Bilder aus der Zwischenablage; Textfelder optional

## [0.9.2] – 02.12.2026

### Geändert

- Zeichenleiste links bzw. rechts: alle Symbole in einer Spalte (48 statt ca. 100 px breit),
  damit die Seite möglichst breit bleibt; passt auch quer ohne Scrollen

## [0.9.1] – 01.12.2026

### Geändert

- **Werkzeugleiste aufgeräumt:** Öffnen, Speichern und Schließen nur als Symbol, das Seitenmenü
  sitzt direkt neben der Seitenzahl. In schmalen Fenstern (Surface hochkant) wird der Zoom zu
  einem Knopf „122 %“ mit Popover und Präsentieren/Einfrieren zeigen nur ihr Symbol – nichts
  überdeckt sich mehr, auch nicht beim Präsentieren
- **B und „.“ schalten das Schwarzbild** (Presenter-Fernbedienung „Bild schwarz“), W das
  Weißbild; F friert weiter ein. In den Einstellungen lassen sich B und „.“ wieder aufs
  Einfrieren legen

### Behoben

- Karierte und linierte Seiten wirkten im Präsentationsfenster unscharf: Die Linien liegen jetzt
  auf dem Pixelraster, und im „Ausschnitt“ (sowie bei hohem Zoom in der Bedienansicht) werden
  auch leere Seiten scharf nachgezeichnet

## [0.9.0] – 01.12.2026 – Etappe 8: Bedienkomfort

### Hinzugefügt

- **Zuletzt geöffnet** in der leeren Ansicht: bis zu 10 PDFs mit Name und Datum, Kopien markiert,
  ein Tipp öffnet sie wieder, × entfernt einen Eintrag (die Datei bleibt)
- **Hinweis auf vorhandene Kopie:** Öffnet man ein Original, zu dem Inkpane schon eine Kopie mit
  Zeichnungen gespeichert hat, fragt ein Hinweis „Kopie öffnen / Original zeigen“
- **Seite kopieren und einfügen** im Seitenmenü: eine Seite oder „Seiten … bis …“, eingefügt
  davor oder dahinter, mit Zeichnungen und als ein Schritt für Rückgängig – z. B. Seite 3 hinter
  Seite 100, ohne lange zu ziehen. Gilt innerhalb eines Dokuments
- **Springen zu Seiten:** größeres, umrandetes Seitenfeld „12 / 320“ (ganzes Feld antippbar),
  Strg+G, kurz eingeblendete Seitenzahl beim Blättern und Scrollen
- **Drei Stift-Speicherplätze** in der Zeichenleiste: Antippen wählt Werkzeug, Farbe, Stärke und
  Druckstufe; langes Drücken (bzw. Rechtsklick) belegt den Platz mit der aktuellen Einstellung
- **Vorschau der Präsentation:** kleines, verschiebbares Bild in einer Ecke, das zeigt, was der
  externe Bildschirm zeigt (Einstellungen, Standard aus)
- **Schwarz- und Weißbild** im Popover der Präsentation, mit gestricheltem Rahmen und Knopf
  „Wieder zeigen“ in der Bedienansicht
- **Lage der Zeichenleiste:** oben, unten, links oder rechts (Einstellungen)
- **Seiten dunkel darstellen:** Hell / Dunkel / Wie Design für die Bedienansicht, Normal /
  Dunkel getrennt für das Präsentationsfenster; gespeichert wird immer das normale Aussehen

### Geändert

- Lokale App-Datenbank auf Version 2 (neue Bereiche für „Zuletzt geöffnet“ und Kopien). Antwortet
  sie nicht (z. B. noch ein Fenster mit älterer Version offen), öffnen PDFs trotzdem nach
  höchstens 2,5 s – nur Zwischenspeicher und Listen fehlen dann bis zum nächsten Start
- Hinweise können mehrere Knöpfe haben

## [0.8.1] – 01.12.2026

### Behoben

- Im installierten App-Fenster lagen Minimieren, Maximieren und Schließen von Windows über den
  Knöpfen rechts in der Werkzeugleiste. Die Leiste lässt dort jetzt Platz; bei schmalen
  Fenstern entfällt dafür der Schriftzug „Inkpane“ (Logo und Version bleiben)

## [0.8.0] – 01.12.2026 – Etappe 7: Feinschliff

### Hinzugefügt

- **„Öffnen mit → Inkpane“** (File Handling API): Die installierte App meldet sich in Windows für
  PDFs an. Doppelklick bzw. „Öffnen mit“ im Explorer öffnet die Datei als Tab im laufenden
  Inkpane-Fenster; Speichern legt die Kopie wie gewohnt neben das Original
- **Scharf bei hohem Zoom:** Wird eine Seite zu groß für ein Canvas (A4 ab ca. 250 %), rendert
  Inkpane kurz nach dem Scrollen bzw. Zoomen den sichtbaren Ausschnitt in voller Auflösung nach,
  statt die ganze Seite unscharf zu zeigen
- **Design** in den Einstellungen: Wie Windows (Standard), Hell oder Dunkel; die Titelleiste
  des App-Fensters passt sich an

### Geändert

- Render-Warteschlange mit eigener Spur für scharfe Ausschnitte (nach den Seiten, vor den
  Miniaturen)

## [0.7.2] – 01.12.2026

### Geändert

- Neues Symbol für die Pipette (Farbe vom Bildschirm aufnehmen)

## [0.7.1] – 01.12.2026

### Behoben

- **Radieren ruckelte** auf Seiten mit vielen Strichen: Jeder Treffer zeichnete sofort die ganze
  Seite neu, oft mehrmals pro Stiftbewegung. Jetzt wird höchstens einmal pro Bild und nur der
  radierte Bereich neu gezeichnet
- Nach „Nicht speichern“ stand das Dokument kurz noch in der Liste „Nicht gespeicherte
  Änderungen“

### Geändert

- Laserspur ohne sichtbare Einzelpunkte: geglättete, sich verjüngende Linie aus allen
  Zwischenpunkten des Stifts (auch im Präsentationsfenster)
- „Schließen“ steht zwischen „Speichern“ und „Seite“
- „Inkpane beenden“ heißt jetzt „Alle Fenster schließen“
- Neue Symbole für Einfrieren (Schneeflocke) und Einstellungen (Zahnrad)

## [0.7.0] – 01.12.2026 – Etappe 6: Extras

### Hinzugefügt

- **Laserpointer** als Werkzeug (Taste L): roter Leuchtpunkt mit kurzer Nachleuchtspur, folgt
  auch dem schwebenden Stift, im Präsentationsfenster an derselben Stelle sichtbar, wird nicht
  gespeichert
- **Präsentations-Zoom:** dritter Einpassmodus „Ausschnitt“ – das Präsentationsfenster zeigt den
  sichtbaren Bereich der Bedienansicht und folgt Zoom und Scrollen; der sichtbare Teil wird kurz
  danach in voller Bildschirmauflösung nachgerendert
- **Einstellungen** (Zahnrad, F1): Rückgängig-Schritte (10–50), Belegung der Seitentaste
  (Radierer, Laserpointer, ohne), Laserfarbe, „Mit Finger zeichnen“ (Notfall ohne Stift; zwei
  Finger zoomen und verschieben), Übersicht der Tastenkürzel
- **Tastenkürzel:** S/T/R/L/H für die Werkzeuge, F5 Präsentieren, F bzw. B/„.“ (Presenter)
  Einfrieren/Freigeben, A Einpassen wechseln, F1 Übersicht
- **Dokument schließen** (Knopf „Schließen“) und **Inkpane beenden** (Ein/Aus-Symbol): Bei
  ungespeicherten Änderungen fragt ein Dialog „Speichern / Nicht speichern / Abbrechen“ (auch
  beim × am Tab, statt der bisherigen Ja/Nein-Abfrage)

### Geändert

- Nicht gespeicherte Änderungen ohne gemerkten Speicherort (z. B. PDF per Drag & Drop aus der
  Download-Liste von Edge geöffnet) lassen sich jetzt über „Datei suchen …“ wiederherstellen;
  vorher war „Öffnen“ ausgegraut. Ist der gemerkte Speicherort ungültig, öffnet sich ebenfalls
  der Dateidialog
- In Fenstern unter ca. 1560 px Breite (Surface Pro) zeigen Öffnen, Speichern, Seite und
  Schließen nur ihr Symbol (Beschriftung als Tooltip), damit die Werkzeugleiste passt

## [0.6.4] – 01.12.2026

### Hinzugefügt

- Hinweis unter der Werkzeugleiste, wenn Inkpane nicht in Edge bzw. einem Chromium-Browser läuft
  (z. B. Firefox): Dort fehlen die ersten Millimeter jedes Stiftstrichs, Speichern neben dem
  Original und die Wahl des Beamer-Bildschirms. Lässt sich für die Sitzung ausblenden

### Klargestellt

- Die verzerrten kleinen Buchstaben (o, a, e, 2, z) kamen von **Firefox**: Er liefert die ersten
  ca. 10 px eines Stiftstrichs nicht aus. In Edge tritt das nicht auf (gemessen mit der
  Stift-Diagnose aus 0.6.2). Die Glättungsgrenze aus 0.6.1 bleibt trotzdem sinnvoll

## [0.6.3] – 01.12.2026

### Hinzugefügt

- Testschalter `?touchaction=pan` bzw. `?touchaction=auto` (neben `none`): legt `touch-action`
  der Seitenansicht und der Stifttest-Fläche fest, ohne Umschalten durch die Handballen-Sperre.
  Zum Vergleich, ob der Browser die ersten Stiftpunkte je nach `touch-action` zurückhält

## [0.6.2] – 01.12.2026

### Hinzugefügt

- Stift-Diagnose, um verzerrte kleine Buchstaben (o, a, e, 2, z) einzugrenzen:
  - Stifttest (Systemprüfung) zeigt die rohen Messpunkte (grün = Aufsetzen, rot = erste
    Bewegung) und misst je Strich: Verzögerung und Abstand bis zur ersten Bewegung, größte Lücke
    am Anfang, Abtastrate, `touch-action` beim Aufsetzen
  - Dieselbe Messung in der Seitenansicht mit `?pendebug=1` in der Adresse
  - Testschalter `?touchaction=none`: Seitenansicht blockiert das Scrollen immer (Vergleich,
    ob die Handballen-Sperre zu spät greift)

## [0.6.1] – 01.12.2026

### Behoben

- Kleine Schleifen (o, a, e) konnten zu einem gebogenen Strich verzerrt werden, wenn der Stift
  nur wenige Messpunkte lieferte (die im Alltag beobachtete Verzerrung kam jedoch von Firefox,
  siehe 0.6.4): Die Glättung verschiebt Punkte jetzt höchstens
  um 0,15 mm – genug gegen Zittern, ohne kleine Buchstaben zu verformen. Kein zusätzlicher
  Rechenaufwand beim Zeichnen
- Langes Drücken mit dem Stift öffnete das Seitenmenü nicht (Windows meldet es nicht
  zuverlässig als Rechtsklick): eigene Erkennung für Miniaturen und den Knopf „Seite“

### Hinzugefügt

- Rechtsklick mit der Maus auf eine Seite öffnet das Seitenmenü

## [0.6.0] – 01.12.2026 – Etappe 5: Seiten

### Hinzugefügt

- Knopf „Seite“ in der Werkzeugleiste und Seitenmenü an jeder Miniatur (Rechtsklick, mit Stift
  oder Finger lange drücken): Seite duplizieren (samt Zeichnungen, direkt dahinter), leere
  Seite dahinter einfügen – weiß, kariert (5 mm) oder liniert (8 mm), im Format der Seite –,
  Seite nach vorne/hinten verschieben, Seite löschen
- Seiten verschieben durch Ziehen der Miniaturen (Stift und Maus direkt, Finger nach kurzem
  Halten), mit Einfügemarke; am Rand scrollt die Seitenleiste mit
- Miniaturen zeigen die Zeichnungen der Seite
- Seitenänderungen lassen sich rückgängig machen und wiederholen (Knöpfe, Strg+Z/Strg+Y); nach
  dem Löschen bietet ein Hinweis „Rückgängig“ an
- Die gespeicherte Kopie übernimmt die Seitenfolge; gelöschte Seiten sind darin wirklich
  entfernt, leere Seiten und Muster sind normale PDF-Inhalte
- Das Präsentationsfenster zeigt duplizierte und leere Seiten und folgt Seitenänderungen
- Versionsnummer in der Kopfzeile neben „Inkpane“ (aus `package.json`), damit sofort sichtbar ist,
  welche Version läuft

### Geändert

- Seitenänderungen zählen wie Zeichnungen als „nicht gespeichert“ (Punkt am Tab, Nachfrage beim
  Schließen) und werden lokal zwischengespeichert und wiederhergestellt; Texte sprechen jetzt
  von „Änderungen“

## [0.5.1] – 01.12.2026

### Behoben

- Gespeicherte Striche zeigen in Edge kein kleines schwarzes Kommentar-Symbol mehr: Die
  Anmerkungen bekommen keinen Kommentartext (`/Contents`) mehr. Bereits gespeicherte Kopien
  werden beim nächsten Speichern in Inkpane bereinigt

## [0.5.0] – 01.12.2026 – Etappe 4: Speichern

### Hinzugefügt

- Knopf „Speichern“ und Strg+S: Zeichnungen werden als Kopie `<Original>_inkpane.pdf`
  gespeichert; das Original bleibt unverändert. Beim ersten Speichern öffnet sich der
  Speichern-Dialog im Ordner des Originals mit diesem Namen, danach speichert Strg+S ohne Dialog
- Die Kopie enthält echte PDF-Anmerkungen: Striche und Textmarker sehen in Edge, Acrobat und
  anderen Programmen aus wie in Inkpane (auch auf gedrehten Seiten) und werden mitgedruckt
- Die Strichdaten sind in der Kopie eingebettet: Öffnet man sie wieder in Inkpane, lassen sich
  die Zeichnungen weiter bearbeiten; Speichern aktualisiert dann die Kopie selbst
- Automatisches Zwischenspeichern: Nicht gespeicherte Zeichnungen überstehen einen Absturz und
  werden beim nächsten Öffnen der Datei wiederhergestellt (mit „Verwerfen“); die leere Ansicht
  listet sie auf
- Ein Punkt am Tab zeigt nicht gespeicherte Zeichnungen
- Entscheidungsnotiz 003 (Speichern), Tests für Datenformat, Anmerkungen und Wiederöffnen

### Geändert

- Schließen von Tab und Fenster fragt nur noch bei nicht gespeicherten Zeichnungen nach
- Hinweise unten können einen Knopf tragen (z. B. „Verwerfen“)

## [0.4.0] – 01.12.2026 – Etappe 3: Präsentieren

### Hinzugefügt

- Knopf „Präsentieren“: öffnet ein Präsentationsfenster auf dem externen Bildschirm
  (Bildschirmwahl über die Window Management API, Edge fragt beim ersten Mal); mit nur einem
  Bildschirm als normales Fenster
- Vollbild im Präsentationsfenster: direkt, sofern Edge es erlaubt, sonst genügt ein Tippen bzw.
  Klick im Präsentationsfenster oder F11; ein kurzer Hinweis erscheint nur außerhalb des Vollbilds
- Das Präsentationsfenster zeigt nur die aktuelle Seite – ohne Bedienelemente, Tabs, Miniaturen
  und Mauszeiger – eingepasst unter Erhalt des Seitenverhältnisses, in voller Auflösung des
  Bildschirms; Nachbarseiten werden vorab gerendert, beim Blättern blitzt nichts auf
- Einstellungen (Knopf neben „Präsentieren“): „Ganze Seite“ oder „Breite“ (Ansicht folgt dem
  Scrollen in der Bedienansicht), Farbe der freien Ränder (Schwarz, Dunkelgrau, Weiß); werden
  gemerkt
- Zeichnungen erscheinen live im Präsentationsfenster, auch der Strich, der gerade entsteht,
  sowie Radieren und Rückgängig
- „Einfrieren“/„Freigeben“: Das Präsentationsfenster hält Seite und Zeichnungen fest, während in
  der Bedienansicht frei geblättert, gezeichnet und der Tab gewechselt wird; eingefroren zeigt
  die Bedienansicht einen farbigen Rahmen und welche Seite die Präsentation zeigt
- Blättertasten (z. B. einer Presenter-Fernbedienung), die im Präsentationsfenster ankommen,
  werden an die Bedienansicht weitergereicht
- Auslieferung über GitHub Pages: Workflow baut, prüft und veröffentlicht bei jedem Push auf
  `main` (Entscheidung 002)
- Tests für Einpassen, Scrollstand, Bildschirmwahl und Einstellungen

## [0.3.0] – 30.11.2026 – Etappe 2: Zeichnen

### Hinzugefügt

- Zeichenleiste mit den Werkzeugen Ansehen, Stift, Textmarker und Radierer
- Glatte Striche: Linie und Druck werden geglättet, ein Strich ist eine einzige Fläche mit
  stufenlos wechselnder Breite (vorher wirkten Striche wie Ketten unterschiedlich großer Punkte);
  schon der entstehende Strich wird geglättet angezeigt
- Stift: druckempfindlich in vier Stufen (Stark 20–180 %, Mittel als Standard, Leicht, Keine), Schwarz,
  Blau, Rot, Grün und eine frei
  wählbare Farbe, drei Schnellwahl-Stärken; zweites Tippen öffnet eine feine Auswahl
  (Stift 0,5–12 pt, Textmarker 4–30 pt)
- Textmarker: Gelb, Grün, Pink, Blau, Orange; halbtransparent, Text bleibt lesbar,
  Überlappungen dunkeln nicht nach
- Radierer mit zwei Modi: ganze Striche oder teilweise (Strich wird zerteilt); ein Kreis zeigt
  Lage und Wirkradius; Radierer-Ende und Seitentaste des Stifts radieren direkt
- Hand-Werkzeug verschiebt den Ausschnitt mit Stift und Maus
- Pipetten-Knopf neben der eigenen Farbe: Farbe von einer beliebigen Stelle des Bildschirms
  übernehmen (EyeDropper-API); auch die Pipette im Farbdialog wird jetzt übernommen
- Handballen-Sperre endet ca. 0,5 s nach der letzten Stiftbewegung (vorher erst, wenn der Stift
  den Erkennungsbereich verließ); Finger scrollen und zoomen kurz nach dem Zeichnen wieder
- Der Stift bricht eine laufende Zoom-Geste nicht mehr ab (Ruckeln beim Zoomen kurz nach dem
  Zeichnen) und stoppt das Nachschwingen des Finger-Scrollens
- Zoomen während eines Strichs versetzt den Strich nicht mehr und lässt ihn nicht kurz
  verschwinden
- Zeichen-Canvas entstehen nur auf Seiten mit Zeichnungen (spart viel Grafikspeicher und
  vermeidet Ruckeln direkt nach dem Zoomen)
- Handballenerkennung: Solange der Stift in der Nähe ist, scrollen und zoomen Finger nicht
- Rückgängig/Wiederholen je Dokument (20 Schritte) über Knöpfe, Strg+Z, Strg+Y, Strg+Umschalt+Z
- Zeichnungen bleiben beim Zoomen scharf (Vektoren in PDF-Koordinaten)
- Gewähltes Werkzeug, Farben und Stärken werden gemerkt
- Stifttest in der Systemprüfung: Druck, Neigung, Tasten, Abtastrate, Tastatur-/Fokus-Protokoll
- Rückfrage beim Schließen eines Tabs bzw. Fensters mit Zeichnungen (Speichern folgt)
- Tests für Strichmodell, Radierer, Verlauf, Werkzeugeinstellungen und Stifttasten

### Geändert

- Die Maus zeichnet mit den Zeichenwerkzeugen; zum reinen Ansehen gibt es das Hand-Werkzeug
- Spezifikation 0.2: Teilradieren, feine Stärken und die auf dem Surface geprüften
  Stifttasten (obere Taste und Haptik nicht nutzbar) dokumentiert; Stiftlatenz geprüft,
  Entscheidung 001 bestätigt

## [0.2.0] – 30.11.2026 – Etappe 1: Anzeigen

### Hinzugefügt

- PDFs öffnen über Dateidialog, Drag & Drop (mehrere Dateien) und Strg+O; Nicht-PDFs und
  passwortgeschützte PDFs werden mit Hinweis abgelehnt; dieselbe Datei öffnet keinen zweiten Tab
- Fortlaufende Seitenansicht mit flüssigem Scrollen; gerendert werden nur sichtbare Seiten,
  scharf in der Pixeldichte des Bildschirms; gerenderte Seiten werden zwischengespeichert
- Zoom per Zwei-Finger-Geste, Strg+Mausrad, Strg +/−/0 und Knöpfen; „Breite einpassen“ und
  „Ganze Seite“; Klick auf die Prozentanzeige setzt auf 100 %
- Seitenübersicht mit Miniaturen (ein-/ausklappbar), Klick springt zur Seite
- Tabs für mehrere Dokumente mit eigener Scrollposition und eigenem Zoom; Schließen per ×
  oder mittlerer Maustaste; Strg+Bild ↑/↓ wechselt den Tab
- Blättern mit Bild ↑/↓, Pfeil links/rechts, Pos1/Ende und über die Seitenzahl
- PDF.js-Worker, CMaps, Standardschriften, WASM-Decoder und Farbprofil werden mitgeliefert
  und offline gecacht (`scripts/copy-pdfjs-assets.mjs`)
- `scripts/make-test-pdf.mjs` erzeugt Test-PDFs (320 Seiten gemischt, 4:3-Folien)
- Tests für Layout, Zoom, Cache, Render-Warteschlange, Tabs und Dateierkennung

### Geändert

- Leere Ansicht mit großem Knopf „PDF öffnen“ und Hinweis auf Drag & Drop
- Browser-Zoom der ganzen App (Strg+Rad, Strg +/−, Zwei-Finger) ist abgeschaltet;
  stattdessen zoomt die Seitenansicht

## [0.1.0] – 30.11.2026 – Etappe 0: Gerüst

### Hinzugefügt

- Projektgerüst mit Vite, TypeScript (strikt), ESLint und Vitest
- Installierbare PWA: Web-App-Manifest, App-Icons (erzeugt mit `npm run icons`)
- Service Worker (Workbox) cacht die komplette App vorab; kein Netzwerkzugriff zur Laufzeit
- Updates werden nur angezeigt und auf Knopfdruck eingespielt, nie automatisch
- Bedienansicht als Platzhalter mit Offline-Status in der Statusleiste
- Systemprüfung: zeigt, welche benötigten Browser-APIs verfügbar sind
- Helles und dunkles Design über die Systemeinstellung
- Dokumentation: `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, dieses Changelog
