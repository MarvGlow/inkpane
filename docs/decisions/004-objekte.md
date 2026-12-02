# 004 – Formen und Objekte im Datenmodell

Datum: 02.12.2026 · Status: angenommen (Formen umgesetzt in 0.10.0, Lasso-Auswahl in 0.11.0, Standardobjekte in 0.12.0; Bilder folgen)

## Kontext

Bisher kennt eine Seite nur **Striche** (Stift, Textmarker): ein Linienzug mit Druckwerten, der
geglättet gezeichnet wird. SPEC 3.12 bringt Formen (Linie, Pfeil, Rechteck, Ellipse, Dreieck,
optional gefüllt), eine Lasso-Auswahl und Standardobjekte (Notizzettel, Sprechblase …). Später
sollen Bilder aus der Zwischenablage dazukommen, optional auch getippter Text. Zu klären war, wie
diese Elemente im Datenmodell, beim Zeichnen, im Präsentationsfenster und in der gespeicherten
Kopie vorkommen, ohne alles, was für Striche schon funktioniert, doppelt zu bauen.

## Entscheidungen

1. **Formen sind Striche mit einer Formangabe.** Ein Strich bekommt das optionale Feld
   `shape: { kind, fill }`. Die Geometrie steckt wie immer in `points` (Ecken bzw. Stützpunkte
   der Ellipse, geschlossene Formen enden am Anfangspunkt), Druck 0,5, keine
   Druckempfindlichkeit. Formen werden **ohne Glättung** mit gleichbleibender Breite gezeichnet;
   eine Füllung ist die Fläche in der Strichfarbe mit 25 % Deckkraft.
   Damit funktionieren Zeichenebenen, Radierer (ganz und teilweise), Rückgängig, Seiten
   duplizieren/kopieren, Präsentationsfenster, Miniaturen, dunkle Seiten und Zwischenspeichern
   ohne Sonderwege.
   Verworfen: eigene Formobjekte mit Parametern (Mittelpunkt, Radien …) – sie bräuchten in jedem
   dieser Teile einen zweiten Weg. Die Parameter lassen sich bei Bedarf aus den Punkten
   zurückgewinnen.
2. **Teilradieren macht aus einer Form gewöhnliche Striche** (ohne Füllung). Ihre Ecken bleiben
   scharf, weil die Teilstücke aus den Eckpunkten bestehen. Eine halb radierte Fläche ließe sich
   nicht sinnvoll füllen.
3. **Im PDF ist eine Form eine Ink-Anmerkung mit eigenem Erscheinungsbild** wie jeder Strich
   (siehe 003). Die Füllung kommt mit einem Grafikzustand `/GS1` (ca = 0,25) in dasselbe
   Erscheinungsbild. Verworfen: `/Square`, `/Circle`, `/Line`, `/Polygon` – andere Programme
   zeichnen sie teils nach eigenen Regeln neu (Ecken, Pfeilspitzen), und gedrehte Rechtecke
   oder Ellipsen gibt es dort nicht.
4. **Datenformat Version 2.** Die eingebetteten bzw. zwischengespeicherten Strichdaten tragen bei
   Formen `shape`. Geschrieben wird immer Version 2, gelesen werden 1 und 2. Ältere
   Inkpane-Versionen lesen Version 2 nicht (sie zeigen die Kopie dann wie ein fremdes PDF mit
   Anmerkungen); da Inkpane sich selbst aktualisiert, ist das hinnehmbar.
5. **Formerkennung beim Stillhalten** (0,5 s, Stift bleibt innerhalb von 3 px): erkannt werden
   gerade Linie, Ellipse/Kreis, Rechteck (auch gedreht) und Dreieck; kleine Striche (unter
   ca. 6–8 mm) bleiben Schrift. Fast waagerechte bzw. senkrechte Linien und Rechtecke werden
   ausgerichtet, fast runde Ellipsen werden Kreise. In den Einstellungen abschaltbar.
6. **Objekte und Bilder (spätere Etappen) werden eine zweite Elementart neben den Strichen**,
   nicht wieder Striche: Sie haben ein Rechteck (Lage, Größe), eine Art (`note`, `task`,
   `field`, `thought`, `speech`, später `image`) und teilen sich mit den Strichen die
   Zeichenreihenfolge `z`. So kann ein Objekt Striche abdecken und der Stift trotzdem darauf
   schreiben (Striche mit höherem `z`). Bilder speichern ihre Daten getrennt von der
   Elementliste (Verweis über eine ID), damit das Zwischenspeichern und das
   Präsentationsfenster große Daten nur einmal übertragen. Das Datenformat wird dafür um eine
   Liste `objects` je Seite erweitert (Version 3); Details legt die jeweilige Etappe fest.
7. **Getippter Text ist vorerst nicht vorgesehen** (Entscheidung 02.12.2026: Handschrift auf
   den Objekten reicht). Textfelder stehen als optionales Vorhaben in der ROADMAP.

## Festlegungen in Etappe 11 (0.12.0)

Ergänzt Punkt 6, ändert ihn nicht:

- `PageObject = { type: 'object', id, z, kind, x, y, w, h, color }` (PDF-Punkte der Seite, wie
  die Striche). IDs kommen aus demselben Zähler wie die Strich-IDs. Im `InkDocument` stehen
  Striche und Objekte einer Seite in **einer** nach (`z`, ID) sortierten Liste; `strokes(page)`
  bzw. `objects(page)` liefern zwischengespeicherte Teillisten.
- Datenformat Version 3: je Seite `objects: [{ kind, x, y, w, h, color, z }]` neben
  `strokes`. Beim Lesen werden beide Listen über `z` zusammengeführt und bekommen neue,
  steigende `z`. Gelesen werden die Versionen 1 bis 3.
- Im PDF ist ein Objekt eine `/Square`-Anmerkung mit eigenem Erscheinungsbild (Geometrie wie auf
  dem Bildschirm, `objectGeometry`), `/C` Rand- und `/IC` Flächenfarbe; der Kopf „Aufgabe“
  nutzt die Standardschrift Helvetica-Bold (nicht eingebettet). Die Anmerkungen stehen in
  Zeichenreihenfolge, damit Objekte auch in anderen Programmen ältere Striche abdecken.
- Der Radierer entfernt keine Objekte und lässt Striche stehen, die an der Radierstelle von
  einem Objekt darüber verdeckt sind (Abdeckung). Objekte löscht man mit dem Lasso.

## Folgen

- Neue Formen kosten fast nichts: Sie sind nur eine weitere Punktfolge.
- Die Lasso-Auswahl (Etappe 10) verschiebt und skaliert Punkte; für Formen und Striche ist das
  dieselbe Operation.
- Der Radierer trifft gefüllte Formen auch in der Fläche.
