# Inkpane – Architektur

Stand: Etappe 16 (Leeres Dokument), 0.17.0 · 08.12.2026

## Überblick

Inkpane ist eine Single-Page-App ohne UI-Framework (siehe `decisions/001-web-app.md`).
Vite bündelt TypeScript und CSS; `vite-plugin-pwa` (Workbox, Modus `generateSW`) erzeugt
Service Worker und Web-App-Manifest. PDFs zeigt `pdfjs-dist` (v6) an, geschrieben werden sie mit
`pdf-lib` (in einem Web Worker).

```
index.html ──► src/main.ts
                 ├─ app/shell.ts            Gerüst: Werkzeugleiste, Tab-Leiste, Arbeitsfläche, Statusleiste
                 ├─ app/workspace.ts        verbindet Tabs, Seitenansicht, Miniaturen, Tastatur
                 │    ├─ app/open-files.ts  Dateidialog (File System Access API) und Drag & Drop
                 │    ├─ app/view-controls.ts  Seiten- und Zoomsteuerung
                 │    ├─ app/ink-controls.ts   Zeichenleiste (Werkzeuge, Farben, Stärken, Rückgängig)
                 │    ├─ app/present-controls.ts  Präsentieren, Einfrieren, Einstellungen, Anzeige „eingefroren“
                 │    ├─ app/new-document-dialog.ts  Dialog „Neues Dokument“ (Format, Vorlage); Grundlage: pdf/new-document.ts
                 │    ├─ app/recovery-list.ts  leere Ansicht: nicht gespeicherte Änderungen
                 │    ├─ app/recent-list.ts    leere Ansicht: zuletzt geöffnet (save/recent.ts)
                 │    ├─ app/present-preview.ts  Vorschaubild der Präsentation (ziehbar, Ecke)
                 │    ├─ app/page-menu.ts   Seitenmenü (duplizieren, kopieren/einfügen, leere Seite, verschieben, löschen)
                 │    ├─ app/long-press.ts  langes Drücken mit Stift/Finger erkennen
                 │    ├─ app/browser-check.ts Hinweis, wenn nicht in Edge/Chromium (z. B. Firefox)
                 │    ├─ app/theme.ts       Design (Wie Windows / Hell / Dunkel), Farbe der Titelleiste
                 │    ├─ present/presenter.ts  Presenter: öffnet das Präsentationsfenster, überträgt den Stand
                 │    ├─ ink/tool-state.ts  ToolState: gewähltes Werkzeug, für alle Tabs gemeinsam
                 │    ├─ ink/ruler-state.ts RulerState: Lineal/Geodreieck/Zirkel ein/aus, Art, Radius, im Präsentationsfenster
                 │    ├─ tabs/tab-list.ts   Reihenfolge und aktiver Tab (ohne DOM)
                 │    ├─ tabs/tab-bar.ts    Tab-Leiste
                 │    └─ je Tab:
                 │         ├─ pdf/document.ts        PdfDocument: PDF.js-Dokument, Seitengrößen, Quelle/Handle
                 │         ├─ pdf/pages.ts           PageSet: Position → Herkunft, Größe, Schlüssel (Seitenfolge)
                 │         ├─ pdf/render-scheduler.ts  Render-Warteschlange (Seiten, scharfe Ausschnitte, Miniaturen)
                 │         ├─ pdf/viewer.ts          DocumentViewer: Seitenansicht, Zoom-Gesten, scharfe Ausschnitte (pdf/detail.ts)
                 │         ├─ pdf/thumbnails.ts      ThumbnailStrip: Miniaturen mit Zeichnungen, Ziehen zum Verschieben
                 │         ├─ ink/ink-document.ts    InkDocument: Seitenfolge, Striche je Seite, Rückgängig/Wiederholen
                 │         │    └─ ink/rotate.ts     Seite drehen: Striche, Formen, Objekte umrechnen
                 │         ├─ ink/ink-overlay.ts     InkOverlay: Zeichen-Canvas der sichtbaren Seiten
                 │         ├─ ink/pen-input.ts       PenInput: Pointer Events → Striche, Radierer, Handballen
                 │         │    └─ ink/lasso.ts      LassoSelection: Auswahl-Rahmen, Verschieben/Skalieren (Geometrie: ink/selection.ts)
                 │         ├─ ink/ruler-overlay.ts   RulerOverlay: Lineal/Geodreieck/Zirkel über der Seite, Finger-Gesten (ink/ruler.ts, ink/compass.ts, ink/ruler-graphic.ts)
                 │         ├─ ink/objects.ts         Standardobjekte: Modell, Platzierung, Geometrie (Bildschirm und PDF)
                 │         ├─ ink/compose.ts         Zeichnen mit Objekten: Ebenen aufteilen, Reihenfolge, Textmarker über Objekten
                 │         ├─ ink/images.ts          Eingefügte Bilder: Bilddaten je Fenster (ImageStore), Aufbereiten, Zwischenablage
                 │         ├─ ink/element-clipboard.ts  Auswahl kopieren/einfügen: Kennung in der Zwischenablage, Bildvergleich
                 │         ├─ ink/stroke-probe.ts    Stift-Diagnose (Stifttest, ?pendebug=1, ?touchaction=none|pan|auto)
                 │         └─ save/persistence.ts    DocumentPersistence: Kopie speichern, Wiederöffnen, Zwischenspeicher
                 │              └─ save/save-client.ts → save/save-worker.ts (Web Worker, pdf-lib)
                 └─ pwa/register.ts         Service-Worker-Registrierung

present.html ──► src/present/present-main.ts   Präsentationsfenster (eigenes Bundle, eigener Prozess)
                   └─ present/presentation-view.ts  eine Seite eingepasst, PDF.js, Zeichenebene
```

## Verzeichnisse

| Pfad | Inhalt |
|------|--------|
| `src/app/` | Bedienansicht, Öffnen von Dateien, Hinweise (`toast.ts`), Icons, UI-Helfer |
| `src/pdf/` | PDF.js-Anbindung, Layout, Zoom, Rendern, Seitenansicht, Miniaturen |
| `src/ink/` | Strichmodell, Zeichenebenen, Stifteingabe, Werkzeuge, Verlauf, Stifttest |
| `src/tabs/` | Geöffnete Dokumente als Tabs |
| `src/present/` | Präsentationsfenster, Fensterkommunikation, Bildschirmwahl, Einfrieren |
| `src/save/` | Speichern: Strichdaten-Format, PDF-Anmerkungen, Save-Worker (pdf-lib), App-Datenbank (IndexedDB: Zwischenspeicher, zuletzt geöffnet, Kopien) |
| `src/pwa/` | Offline-Cache, Updates |
| `src/types/` | Typen für Browser-APIs, die in `lib.dom.d.ts` fehlen (File System Access) |
| `src/styles/` | CSS (Systemschrift, helles und dunkles Design über `prefers-color-scheme`) |
| `public/icons/` | App-Icons, erzeugt mit `npm run icons` |
| `public/pdfjs/` | Kopie der PDF.js-Ressourcen (nicht im Git, siehe unten) |
| `scripts/` | Icons erzeugen, PDF.js-Ressourcen kopieren, Test-PDFs erzeugen |
| `docs/` | Spezifikation, Architektur, Roadmap, Entscheidungen |

## PDF anzeigen

### PDF.js offline

- Der Worker wird per `pdfjs-dist/build/pdf.worker.min.mjs?url` als eigene Datei gebündelt.
- CMaps, Standardschriften, WASM-Decoder (JPEG 2000, JBIG2, Farbmanagement) und das
  Farbprofil kopiert `scripts/copy-pdfjs-assets.mjs` vor `dev` und `build` nach `public/pdfjs/`
  (ohne `quickjs`: JavaScript in PDFs wird nicht ausgeführt). PDF.js lädt sie über relative URLs.
- `pdf/pdfjs.ts` wird erst beim Öffnen des ersten PDFs nachgeladen (eigener Chunk), damit die
  App schnell startet. Alle Dokumente teilen sich einen `PDFWorker`.
- Der neue Renderer-Worker von PDF.js 6 (`rendererSrc`) ist nicht aktiv; gerendert wird auf dem
  Main-Thread in normale Canvas-Elemente.

### Seitenansicht (`DocumentViewer`)

- Seitengrößen kommen aus `PdfDocument.pageSizes` (PDF-Punkte, Drehung berücksichtigt). Beim
  Öffnen gilt zunächst die Größe von Seite 1 für alle; die echten Größen werden im Hintergrund
  in Blöcken nachgeladen und lösen bei Abweichung ein neues Layout aus.
- `pdf/layout.ts` berechnet die Positionen aller Seiten (reine Funktionen, getestet). Jede Seite
  ist ein leerer, absolut positionierter Platzhalter; gesucht wird per binärer Suche.
- Nach jedem Scrollen (pro Frame gebündelt) werden die sichtbaren Seiten plus eine davor und
  zwei danach beim `RenderScheduler` angefordert. Die aktuelle Seite (größter sichtbarer
  Anteil) kommt zuerst.
- Gerendert wird in ein neues Canvas mit `Zoom × 96/72 × devicePixelRatio`
  (begrenzt auf 16 MP pro Canvas). Das alte Canvas bleibt bis zum Austausch sichtbar, es gibt
  also kein Aufblitzen.
- Ein LRU-Cache hält die gerenderten Seiten (mindestens 12); verdrängte Canvas werden sofort
  auf 0×0 gesetzt, damit der Speicher frei wird.
- Zoom-Modi: `fit-width` (breiteste Seite), `fit-page` (aktuelle Seite ganz) oder `custom`. Bei
  Größenänderung des Fensters wird ein Einpass-Modus neu berechnet.

### Zoom-Gesten

- Zwei-Finger-Zoom über **Touch Events**, nicht Pointer Events: Ein Finger scrollt nativ
  (`touch-action: pan-x pan-y`); bei zwei Fingern wird `touchmove` abgefangen.
- Strg+Mausrad (in Edge auch Touchpad-Zoom) wird nach 180 ms Ruhe übernommen.
- Während der Geste wird nur `.viewer-pages` per CSS-Transform skaliert (der `.viewer-sizer`
  hält die Scrollfläche fest). Am Ende werden Zoom und Layout neu gesetzt und die Scrollposition
  über `anchoredScroll` so gewählt, dass der Punkt unter den Fingern liegen bleibt. Danach wird
  scharf nachgerendert.

### Render-Warteschlange

`RenderScheduler` führt einen Auftrag nach dem anderen aus, mit drei Spuren: `main`
(Seitenansicht) vor `detail` (scharfe Ausschnitte bei hohem Zoom) vor `thumbs` (Miniaturen). Jede Spur wird bei jedem Aufruf komplett ersetzt;
ein laufender Auftrag, der nicht mehr gewünscht ist, wird über `AbortSignal` →
`RenderTask.cancel()` abgebrochen. Inaktive Tabs rendern nicht.

### Scharfe Ausschnitte bei hohem Zoom (Etappe 7, `pdf/detail.ts`)

Ein Seiten-Canvas ist auf 16 MP begrenzt; bei hohem Zoom (A4 ab ca. 250 % auf dem Surface)
wird das Grundbild der Seite deshalb mit verringerter Auflösung gerendert. 140 ms nach dem
letzten Scrollen bzw. Zoomen rendert `DocumentViewer.updateDetails` für jede sichtbare
PDF-Seite, die betroffen ist (`needsDetail`), nur den sichtbaren Teil plus 15 % Vorrat in
jede Richtung (`detailRegion`) in voller Pixeldichte (`renderPageRegion`, Spur `detail`). Das
Canvas `.page-detail` liegt über dem Grundbild und unter der Zeichenebene. Deckt ein
vorhandener Ausschnitt den sichtbaren Bereich noch ab, wird nichts neu gerendert. Ändert sich
die Seitengröße (Zoom), werden die Ausschnitte verworfen; während einer Zoom-Geste ruht die
Spur. Leere Seiten (kariert/liniert) bekommen seit 0.9.1 ebenfalls einen Ausschnitt
(`renderSourceRegion` zeichnet das Muster direkt); ihre Linien liegen auf dem Pixelraster
(`snapLine`, Breite in ganzen Geräte-Pixeln), sonst verteilt sich eine dünne Linie auf zwei
Pixelreihen und wirkt unscharf. Dasselbe gilt im „Ausschnitt“ des Präsentationsfensters.

### Tabs

Jeder Tab hat eigene `PdfDocument`-, `DocumentViewer`-, `ThumbnailStrip`- und
`RenderScheduler`-Instanzen. Inaktive Tabs bleiben im DOM (ausgeblendet), daher bleiben
Scrollposition und Zoom erhalten. Beim Schließen werden Canvas, Warteschlange und das
PDF.js-Dokument freigegeben.

## Seiten (Etappe 5)

### Seitenfolge (`pdf/page-source.ts`, `ink/ink-document.ts`)

- Jede angezeigte Seite hat eine **Herkunft** (`PageSource`): eine Seite des geöffneten PDFs
  (`{ kind: 'pdf', index, rotation? }`, bei Duplikaten mehrfach; `rotation` seit Etappe 14 =
  zusätzliche Drehung 90/180/270° zur Drehung im PDF) oder eine leere Seite
  (`{ kind: 'blank', width, height, background }` mit `plain` | `grid` | `lined` und seit
  Etappe 9 `school12` | `school34` | `mm` | `coord1` | `coord4`; `coord1` seit Etappe 13 mit
  zwei Systemen übereinander, gezeichnet von `coordinateAxes`). `patternLines` liefert die
  Linien mit Gewicht (`fine`, `normal`, `strong`, `axis`; Breite und Farbe in `PATTERN_STYLES`),
  Bildschirm und Save-Worker zeichnen daraus dasselbe.
- `InkDocument` hält die Seitenfolge als Liste von Einträgen `{ id, source, strokes }`. Nach außen
  werden Seiten über ihre **Position** angesprochen (wie bisher); die Striche hängen am Eintrag,
  wandern also beim Einfügen, Löschen und Verschieben mit. Verlaufsschritte merken sich die
  Kennung `id`, nicht die Position – so trifft ein späteres Rückgängig immer die richtige Seite.
- Seitenoperationen (`duplicatePage`, `insertPage`, `deletePage`, `movePage`, seit Etappe 14
  `rotatePage`) sind je ein
  Schritt im selben Verlauf wie die Striche und zählen als ungespeicherte Änderung.
  `onStructureChanged({ focus })` meldet jede Änderung der Folge (auch durch Rückgängig).
- `PageSet` (`pdf/pages.ts`) verbindet Folge und Seitengrößen des PDFs für Seitenansicht und
  Miniaturen: Position → Herkunft, Größe, Schlüssel (`pageKey`: wie `id`, aber neu nach jedem
  Drehen, damit gerenderte Bilder nicht wiederverwendet werden).
- **Drehen** (`rotatePage`): `rotateSource` dreht die Herkunft (PDF-Seite: `rotation` ± 90°,
  leere Seite: Breite und Höhe tauschen, Muster neu), `ink/rotate.ts` die Elemente (Striche und
  Formen Punkt für Punkt; Objekte und Bilder bekommen seit 0.15.1 eine eigene Drehung
  `rotation` und ihr gedrehtes Rechteck, siehe decisions/005). Der
  Schritt merkt sich alten und neuen Stand. PDF.js rendert mit `viewRotation` (Drehung im PDF
  + `rotation`).

### Darstellung

- Der Workspace reagiert auf `onStructureChanged`: Zeichenebenen freigeben
  (`InkOverlay.reset`), Seitenansicht (`pagesChanged(focus)`) und Miniaturen neu ordnen.
- Seitenansicht und Miniaturen führen ihre Platzhalter und gerenderten Bilder **je Schlüssel**:
  Eine verschobene Seite behält ihr Bild, nur Lage und Nummer ändern sich. Die Seitenansicht
  scrollt nur dann zur gemeldeten Seite, wenn sie nicht ohnehin überwiegend zu sehen ist.
- `renderSourceCanvas` rendert eine PDF-Seite mit PDF.js bzw. eine leere Seite direkt in ein
  Canvas (weiß, Muster aus `patternLines`). Dieselben Linien schreibt der Save-Worker als
  Vektorlinien in die Kopie.
- Miniaturen zeigen die Zeichnungen: Das gerenderte Seitenbild bleibt als Grundlage erhalten,
  darüber werden die Striche gezeichnet (Textmarker auf eigener Ebene, 40 % deckend,
  multiplizierend). Nach Änderungen wird 300 ms später neu zusammengesetzt.

### Bedienung

- Seitenmenü (`app/page-menu.ts`, natives Popover): über den Knopf „Seite“ (aktuelle Seite) oder
  eine Miniatur – jeweils per Antippen bzw. Rechtsklick und **langem Drücken** mit Stift oder
  Finger (eigene Erkennung, `app/long-press.ts` bzw. in `thumbnails.ts`: 450 ms ruhig halten,
  geöffnet wird beim Loslassen; Windows meldet ein Stift-Langdrücken nicht zuverlässig als
  Rechtsklick). Auf der Seite selbst öffnet nur der Rechtsklick der Maus das Menü – dort
  zeichnet der Stift, und die Seitentaste radiert. Löschen zeigt einen Hinweis mit „Rückgängig“ (nur, solange seitdem nichts anderes
  geändert wurde).
- Verschieben durch Ziehen einer Miniatur: Stift und Maus ab 8 px Bewegung; Finger erst nach
  450 ms Halten (sonst scrollt der Finger die Leiste). Während des Ziehens verhindert ein
  nicht-passiver `touchmove`-Listener das Scrollen; am Rand scrollt die Leiste mit. Eine
  Einfügemarke zeigt die Lücke, `dropTarget` rechnet die Lücke in die neue Position um.

### Präsentationsfenster

`show` überträgt neben der Position die Kennung der Seite (`pageId`), ihre Herkunft (`source`)
und die Herkunft der Nachbarseiten (`neighbours`, zum Vorausrendern). Das Präsentationsfenster
rendert nach Herkunft (Bild-Cache je Herkunft, Duplikate teilen sich ein Bild) und ordnet
Striche über `pageId` zu (`ink`/`live` tragen `pageId` statt der Position).

## Zeichnen

### Strichmodell (`ink/stroke.ts`, `ink/ink-document.ts`)

- Ein Strich hat ID, Reihenfolge `z`, Werkzeug (`pen` | `highlighter`), Farbe, Grundbreite
  (PDF-Punkte) und Punkte als flaches
  Array `x, y, Druck, …`. Koordinaten sind **PDF-Punkte relativ zur linken oberen Ecke der
  angezeigten Seite** (Drehung bereits angewandt). Damit sind Striche zoomunabhängig; für die
  PDF-Anmerkungen werden sie über den PDF.js-Viewport umgerechnet (siehe „Speichern“).
- Stiftbreite = Grundbreite × (1 + spread × (2 × Druck − 1)); Druck 0,5 (Maus) ergibt die
  Grundbreite. `spread` (Druckempfindlichkeit: 0,8 / 0,6 / 0,35 / 0) wird **am Strich**
  gespeichert, damit vorhandene Striche bei einer Änderung der Einstellung gleich bleiben.
  Der Textmarker ist nicht druckempfindlich (`spread` 0).
- `InkDocument` hält die Striche je Seite und einen `History`-Verlauf (Standard 20, 10–50).
  Die Liste je Seite ist nach (`z`, ID) sortiert. Neue Striche bekommen `z = ID` (steigend);
  Teilstücke aus dem Teilradieren erben `z` des zerteilten Strichs. So kommen radierte Striche
  und Teilstücke immer an ihre Stelle in der Zeichenreihenfolge.
- Eine Radiergeste ersetzt Striche sofort (`replaceNow`: entfernen, ggf. Teilstücke einfügen)
  und wird am Ende mit `commitChange(entfernt, hinzugefügt)` zu **einem** Schritt. Teilstücke,
  die in derselben Geste wieder wegradiert werden, zählen dabei gar nicht.
- Teilradieren (`splitStroke`): Strecken in Kreisnähe werden auf ¼ Radius unterteilt; Punkte im
  Kreis (Radius + halbe Strichbreite) fallen weg, die verbleibenden Folgen werden neue Striche;
  einzelne Restpunkte werden verworfen.

### Formen (Etappe 9, `ink/shapes.ts`, siehe `decisions/004-objekte.md`)

- Eine Form ist ein Strich mit `shape: { kind, fill }` (`line`, `arrow`, `rect`, `ellipse`,
  `triangle`). `points` enthält die Ecken bzw. 72 Stützpunkte der Ellipse, geschlossene Formen
  enden am Anfangspunkt; Druck 0,5, `spread` 0. `renderPoints` glättet Formen nicht (scharfe
  Ecken), `drawStroke` und das Erscheinungsbild im PDF zeichnen zuerst die Füllung (25 %), dann
  die Kontur. `hitsStroke` trifft gefüllte Formen auch in der Fläche; `splitStroke` macht aus
  Teilstücken gewöhnliche Striche.
- Werkzeug „Form“ (`PenInput`, Geste `shape`): Bei jeder Bewegung berechnet
  `dragShapePoints(kind, from, to, constrain)` die Punkte neu (Umschalt bzw. `buttons & 2`
  rastet ein) und die Live-Ebene zeichnet die Form; beim Loslassen wird sie übernommen, wenn
  sie mindestens 4 CSS-Pixel groß ist.
- Formerkennung: Während eines Strichs merkt sich die Geste, wo der Stift verweilt; bewegt er
  sich 500 ms nicht weiter als 3 CSS-Pixel, prüft `recognizeShape` den Strich. Offene Striche:
  gerade Linie, wenn die Abweichung von der Sehne höchstens 7 % beträgt. Geschlossene Striche
  (Enden näher als 30 % der Länge): Ellipse über Schwerpunkt und Hauptachsen (mittlere
  Abweichung ≤ 9 %), sonst Douglas-Peucker in zwei Hälften mit anschließendem Zusammenfassen
  kurzer Kanten und gerader Ecken – drei Ecken ergeben ein Dreieck, vier fast rechte Winkel ein
  Rechteck (Ausrichtung aus dem Mittel der Kantenrichtungen modulo 90°). Danach bleibt der Strich
  bis zum Loslassen unverändert.

### Lasso-Auswahl (Etappe 10, `ink/lasso.ts`, `ink/selection.ts`)

- `PenInput` leitet Gesten des Werkzeugs „lasso“ (Geste `select`) an `LassoSelection` weiter
  (`begin`/`move`/`end`/`cancel`, Koordinaten in PDF-Punkten). Radierer-Ende und Seitentaste
  wirken wie sonst auch.
- `begin`: Anfasser getroffen → skalieren, im Rahmen (± 10 CSS-Pixel) → verschieben, sonst neue
  Schlinge (SVG `.lasso-path` in der Seite, `vector-effect: non-scaling-stroke`). Beim Loslassen
  wählt `selectInLasso` die Striche mit ≥ 50 % ihrer Punkte im Vieleck; eine Schlinge unter
  4 CSS-Pixel gilt als Antippen (`strokeAt`, oberster Strich im Umkreis von 8 CSS-Pixel).
- Verschieben/Skalieren: Bei jeder Bewegung entstehen aus den Strichen vom Beginn per
  `transformStroke` Kopien **mit derselben ID und demselben `z`**, die `InkDocument.replaceNow`
  ohne Verlaufseintrag einsetzt (wie beim Radieren: nur der Bereich wird neu gezeichnet, das
  Präsentationsfenster und die Miniaturen folgen). Beim Loslassen macht `commitChange(vorher,
  nachher)` daraus einen Schritt; Abbrechen legt die Striche zurück. `cornerScale` projiziert
  den Zeiger auf die Diagonale (gleichmäßig, Anker = gegenüberliegende Ecke), `clampMove` hält
  die Auswahl teilweise auf der Seite.
- Duplizieren, Umfärben, Löschen laufen über `InkDocument.replaceStep` (ein Schritt). Kopien
  bekommen neue IDs und liegen obenauf.
- **Nach vorne / Nach hinten** (Etappe 13): `arrangeSelection` liefert Kopien mit derselben ID
  und neuem `z` (zwischen den Nachbarn in der neuen Reihenfolge, notfalls die ganze Seite neu
  durchnummeriert, `z` = Position); `replaceStep` sortiert sie über `compareStrokes` ein. `z`
  ist damit nicht mehr immer ganzzahlig – Datenformat und PDF-Ausgabe nutzen nur die
  Reihenfolge.
- Der Rahmen `.selection-frame` liegt in der Seite (Lage in Prozent, `z-index` 3, die
  Zeichenebene bleibt ohne Stapelkontext); nur Anfasser und Leiste nehmen Zeiger an, die Leiste
  hält `pointerdown` von `PenInput` fern. Nach jeder Inhaltsänderung der Seite (z. B. Rückgängig)
  gleicht die Auswahl einmal pro Frame ihre IDs und den Rahmen ab; Seitenoperationen und
  Werkzeugwechsel heben sie auf. Entf/Esc behandelt `Workspace.handleKey`.

### Standardobjekte (Etappe 11, `ink/objects.ts`, `ink/compose.ts`, siehe `decisions/004-objekte.md`)

- `PageObject` (`type: 'object'`, `kind`, Rechteck `x, y, w, h` in PDF-Punkten, Flächenfarbe)
  ist neben dem `Stroke` die zweite Elementart (`InkElement`). IDs kommen aus demselben Zähler
  (`newElementId`). `InkDocument` führt je Seite **eine** nach (`z`, ID) sortierte Liste
  (`elements(page)`); `strokes(page)` und `objects(page)` sind zwischengespeicherte Teillisten
  (Radierer, Lasso). `addStroke`, `replaceNow`, `commitChange`, `replaceStep` nehmen beide Arten.
- `objectGeometry` beschreibt jedes Objekt als Pfade (M/L/C/Z) mit Fläche und Rand plus ggf.
  Text („Aufgabe“); Canvas (`drawObject`) und PDF (`objectToAnnotation`) zeichnen daraus
  dasselbe. Die Wolke der Gedankenblase wird einmal im Einheitsquadrat berechnet und gestreckt.
  Randfarbe und Kopf ergeben sich aus der Flächenfarbe (`objectPalette`).
- **Ebenen:** `splitLayers` legt Textmarker-Striche unter dem untersten Objekt wie bisher auf die
  Textmarker-Ebene; alles ab dem untersten Objekt zeichnet `drawComposite` in Reihenfolge auf die
  Stift-Ebene (Objekte decken so ältere Striche ab). Folgen von Textmarker-Strichen dort werden
  deckend auf eine Hilfsfläche gemalt und mit 40 % `multiply` (dunkle Seiten: `screen`)
  übertragen. Ohne Objekte bleibt alles wie vorher. Auf Seiten mit Objekten liegt die Live-Ebene
  des Textmarkers obenauf, und ein fertiger Textmarker-Strich kommt auf die Stift-Ebene.
  Miniaturen und Präsentationsfenster (bekommt `InkElement[]`) nutzen dieselben Funktionen.
- Werkzeug `object` (`PenInput`, Geste `object`): Antippen bzw. Aufziehen, `placeObjectRect`
  (Standardgröße bzw. Rechteck, immer auf der Seite), Vorschau über
  `InkOverlay.previewObject` (Live-Ebene). Danach wählt `PenInput` das zuletzt benutzte
  Schreibwerkzeug.
- Radierer: Objekte werden nie radiert; Striche, die an der Radierstelle von einem Objekt mit
  höherem `z` verdeckt sind (`coveredByObject`), bleiben stehen.
- Lasso: Objekte zählen mit Ecken und Mitte für die Schlinge; Antippen trifft die Fläche,
  `strokesOnObject` nimmt die Striche darauf mit – außer bei Bildern (`tapSelection`, seit
  Etappe 17: ein Bild allein). `transformElement`, `duplicateStrokes` und
  `recolorStroke` behandeln beide Arten; Objektfarben stehen in einer eigenen Zeile.

### Eingefügte Bilder (Etappe 12, `ink/images.ts`, siehe `decisions/004-objekte.md`)

- Ein Bild ist ein `PageObject` der Art `image` mit dem Feld `image` (Kennung der Bilddaten);
  Lage und Größe wie bei den Standardobjekten, kein Rand, `color` ohne Bedeutung. Damit gelten
  Zeichenreihenfolge, Abdeckung (Radierer), Lasso, Rückgängig, Seiten duplizieren/kopieren und
  Miniaturen ohne Sonderweg.
- Die Bilddaten liegen **einmal je Fenster** im `ImageStore` (`imageStore`): Kennung → `{ type,
  width, height, blob }` plus das dekodierte `ImageBitmap`. Die Kennung sind die ersten 32
  Hex-Zeichen des SHA-256 der Daten – gleiche Bilder teilen sich einen Eintrag, auch nach dem
  Speichern und Wiederöffnen. Einträge werden nie entfernt (Rückgängig).
- **Einfügen** (`Workspace.insertImage`): Strg+V über das `paste`-Ereignis (keine Erlaubnis
  nötig) bzw. Knopf „Einfügen“ (bis 0.17: „Bild einfügen“) in der Leiste des Werkzeugs „Objekt“
  (`navigator.clipboard.read()`, Edge fragt einmal). `prepareImage` verkleinert auf höchstens
  2048 px an der längsten Kante und kodiert neu: PNG, große Bilder ohne Transparenz (> 1 MB) als
  JPEG (Qualität 0,9), wenn das kleiner ist. Erst nach dem Dekodieren kommt das Objekt ins
  Dokument (`placeImageRect`: 96 dpi, höchstens 70 % der Seite, mittig im sichtbaren Teil der
  aktuellen Seite); danach wählt das Lasso es aus.
- **Bild aus Datei** (Etappe 17): Knopf „Bild aus Datei“ (`pickImageFiles`, Dateidialog mit
  PNG, JPEG, WebP, GIF) und Ziehen aus dem Explorer (`installFileDrop` trennt Bilder von PDFs,
  `Workspace.dropImages` setzt das Bild mittig um die Stelle des Loslassens). Aufbereitung wie
  oben (`createImageBitmap` liefert bei GIF das erste Bild).
- **Zeichnen** (`drawObject` → `drawImageObject`): `drawImage` des Bitmaps; auf dunklen Seiten
  mit `DARK_PAGE_FILTER` wie die Bilder im PDF. Fehlt das Bitmap noch, steht eine helle Fläche
  da; `ImageStore.onReady` meldet fertige Bilder (das Präsentationsfenster zeichnet dann neu).

### Kopieren und Einfügen (Etappe 17, `ink/element-clipboard.ts`)

- **Speicher je Fenster:** `Workspace.clip` (`ElementClip`) hält Kopien der zuletzt kopierten
  Elemente, eine zufällige Kennung und – bei genau einem Bild – dessen Bilddaten. Er gilt für
  alle Tabs des Fensters; die Bilddaten liegen ohnehin im `ImageStore` des Fensters.
- **Kopieren** (Strg+C, Strg+X, Knöpfe der Auswahl-Leiste, „Bild kopieren“ im Bildmenü):
  `writeClipMarker` schreibt die Kennung als HTML (`<span data-inkpane-clip="…">`) über das
  Kopieren-Ereignis (`execCommand('copy')` – synchron, ohne Erlaubnis). Bei genau einem Bild
  schreibt `writeClipImage` danach über die Async Clipboard API das Bild als PNG (JPEG wird
  umgewandelt) und die Kennung im eigenen Format `web application/x-inkpane-clip`; klappt das
  nicht, bleibt die HTML-Kennung stehen. Ausschneiden = kopieren + `deleteSelected` (ein Schritt).
- **Einfügen** (`choosePaste`): Kennung im HTML bzw. eigenen Format = Kennung des Speichers →
  Inkpane-Auswahl. Sonst ein Bild: Ist genau ein Bild kopiert worden und zeigt das Bild der
  Zwischenablage dieselben Bildpunkte (`sameImagePixels`, verkleinert auf 256 px verglichen,
  Abweichung ≤ 3 je Kanal), ist es das Inkpane-Bild (das Einfügen-Ereignis sieht das eigene
  Format nicht); sonst ein neues Bild (Etappe 12). Ohne Kennung im Speicher (Neustart) gilt die
  Zwischenablage. `pasteElements` legt Kopien mit neuen IDs obenauf, mittig im sichtbaren Teil
  der aktuellen Seite, Größe wie das Original (nur verkleinert, wenn größer als die Seite);
  ein Schritt (`replaceStep`), danach gewählt.
- **Bildmenü** (`app/image-menu.ts`): Rechtsklick mit der Maus bzw. Kontextmenü eines langen
  Fingerdrucks über einem Bild (`imageAt`: oberstes Objekt an der Stelle ist ein Bild) im
  Kontextmenü-Handler der Seitenansicht; langes Drücken mit Stift bzw. zeichnendem Finger in
  `PenInput` (`ImagePress`: `LONG_PRESS_MS` ruhig auf einem Bild → Geste verwerfen, beim
  Loslassen Menü). Außerhalb von Bildern bleibt das Seitenmenü.

### Zeichenebenen (`ink/ink-overlay.ts`)

- Jede Seite im sichtbaren Bereich (gleicher Vorlauf wie beim Rendern) bekommt ein
  `.ink-layer` mit bis zu zwei Canvas: **Textmarker** unten, **Stift** oben. Die Seitenansicht
  meldet den Bereich über `onPagesShown`; Ebenen anderer Seiten werden freigegeben.
- Ein Canvas entsteht **erst, wenn es Striche seiner Art gibt** (bzw. beim ersten Strich), und
  wird freigegeben, wenn keine mehr da sind. Grund: Ein Canvas in voller Auflösung kostet auf
  dem Surface 30–60 MB; zwei leere je sichtbarer Seite mussten bei jedem Zoom neu angelegt
  werden und ließen die Ansicht direkt nach dem Zoomen ruckeln.
- Das PDF-Canvas wird vorne in den Seiten-Platzhalter eingefügt, die Zeichenebene liegt als
  letztes Kind darüber – bewusst **ohne z-index**, denn ein eigener Stapelkontext würde das
  Multiplizieren des Textmarkers mit der Seite verhindern.
- Textmarker: Striche werden deckend auf ihre eigene Ebene gemalt (Überlappungen dunkeln
  daher nicht nach); die Ebene als Ganzes ist zu 40 % deckend und `mix-blend-mode: multiply`,
  sodass Text darunter dunkel bleibt.
- **Live-Ebene:** Der entstehende Strich liegt auf einem dritten Canvas (`desynchronized: true`,
  Low-Latency-Hinweis an Chromium) und wird bei jeder Bewegung **komplett** neu gezeichnet;
  gelöscht wird nur sein umgebendes Rechteck. Beim Textmarker liegt die Live-Ebene unter dem
  Stift und sieht aus wie die Textmarker-Ebene. Am Strichende wird er einmal auf die Ebene
  seines Werkzeugs gezeichnet; die Live-Ebene bleibt 4 s für den nächsten Strich bestehen.
- **Neuzeichnen nach Änderungen** (`onPageChanged`) ist auf einen Frame gebündelt. Beim
  Radieren (`replaceNow`) meldet `InkDocument` zusätzlich den betroffenen Bereich (Rechteck der
  entfernten und neuen Teilstücke); die Ebene löscht dann nur diesen Bereich (Clip) und zeichnet
  nur die Striche, die ihn berühren. Vorher wurde bei jedem Treffer die ganze Seite neu
  gezeichnet, oft mehrmals pro Bewegung – auf vollen Seiten ruckelte das Radieren. Die Rechtecke
  der Striche (`strokeBounds`) sind zwischengespeichert.

### Glatte Darstellung (`ink/draw.ts`)

- Die gespeicherten Punkte bleiben roh. Erst beim Zeichnen werden Position (2×) und Breite
  (4×) mit einem 1-2-1-Filter geglättet (Endpunkte fest) und Lücken über 2 Geräte-Pixel mit
  Catmull-Rom-Punkten aufgefüllt (`renderPoints`).
- Die Glättung verschiebt einen Punkt höchstens um `MAX_SMOOTH_SHIFT_PT` (0,4 pt ≈ 0,15 mm).
  Das genügt gegen das Zittern des Digitizers; kleine Schleifen (o, a, e) mit wenigen
  Messpunkten schrumpfen so nicht zu einem Bogen zusammen (ohne Grenze: 6 Punkte je Umlauf ⇒
  nur noch knapp 60 % des Radius).
- Ein Strich mit wechselnder Breite ist **eine** gefüllte Fläche (`outlinePath`): Kreise an allen
  Punkten plus Trapeze entlang der äußeren Tangenten benachbarter Kreise, alle im selben
  Umlaufsinn, einmal mit `nonzero` gefüllt. Früher wurde jede Teilstrecke als eigener Strich
  mit runden Enden gezeichnet; bei Druckschwankungen sah das wie eine Perlenkette aus.
- Gleichbleibende Breite (Textmarker, Druckstufe „Keine“): ein einziger Pfad mit runden Ecken.
- Bei Zoom ändert sich die Größe der Ebene; dann wird die Seite aus den Vektoren neu gezeichnet.
  Während der Zoom-Geste skaliert die Ebene per CSS mit.

### Eingabe (`ink/pen-input.ts`)

- Pointer Events auf der Seitenansicht. **Finger** (`touch`) werden nicht angefasst: Sie
  scrollen nativ und zoomen über die Touch-Gesten der Seitenansicht. **Stift und Maus** zeichnen.
- Bei `pointerdown` wird die Seite bestimmt und Pointer Capture gesetzt. Lage und Skalierung
  der Seite (`getBoundingClientRect`, inklusive CSS-Skalierung der Zoom-Geste) werden bei
  **jeder** Bewegung neu bestimmt, damit ein gleichzeitiger Zoom den Strich nicht versetzt.
  Der entstehende Strich ist der Zeichenebene als „live“ bekannt und wird bei einem Neuzeichnen
  (z. B. Zoom mitten im Strich) mitgezeichnet. In `pointermove` werden alle Punkte aus
  `getCoalescedEvents()` angehängt und der Strich sofort auf der Live-Ebene neu gezeichnet –
  kein Neuzeichnen der Seite, kein Warten auf `requestAnimationFrame`. Am Ende wird er ohne
  Neuzeichnen der Seite übernommen.
- Ausnahme seit Etappe 6: Einstellung **„Mit Finger zeichnen“** (`AppSettings.fingerDraw`,
  nicht beim Hand-Werkzeug). Die Seitenansicht bekommt dann `touch-action: none`
  (`.finger-draw`); ein Finger zeichnet, ein zweiter Finger bricht den entstehenden Strich ab
  (`InkOverlay.cancelLive`) und die Zwei-Finger-Geste zoomt/verschiebt. Bei aktivem Stift
  zeichnen Finger nicht; setzt der Stift auf, wird ein laufender Fingerstrich (Handballen)
  verworfen.
- Radierer: Werkzeug „Radierer“, Radierer-Ende (`buttons & 32`, radiert immer) oder Seitentaste
  (`buttons & 2`, Belegung in den Einstellungen: Radierer, Laserpointer oder ohne), entschieden
  beim Aufsetzen. Modus „ganze Striche“ oder „teilweise“ aus dem
  Werkzeugzustand. Wirkradius 10 CSS-Pixel; zwischen zwei Ereignissen wird im Abstand des
  halben Radius nachgeprüft. Ein `.eraser-cursor` (fest positionierter Kreis, per
  `transform` verschoben) zeigt Lage und Radius, solange radiert wird bzw. würde.
- Hand-Werkzeug: Stift und Maus verschieben den Ausschnitt selbst (`scrollTo`), denn Edge
  scrollt mit dem Stift nicht nativ.
- **Handballenerkennung:** Bei jedem Stift-Ereignis (Schweben in Bewegung, Aufsetzen) ruft
  `PenInput` `viewer.setPenNear(true)` auf. Die Seitenansicht setzt dann `touch-action: none`
  (kein Scrollen durch Finger oder Stift). Die Sperre endet **500 ms nach dem letzten
  Stift-Ereignis** (ruhig schwebender Stift zählt nicht) bzw. 150 ms nach `pointerleave`
  (500 ms, wenn der letzte Kontakt weniger als 1 s zurückliegt – das Radierer-Ende verlässt
  beim kurzen Abheben oft den Erkennungsbereich), nie während eines Strichs.
  **Ansicht festhalten:** Bei Stift- und Maus-Gesten merkt sich `PenInput` die
  Scroll-Position (`holdScroll`); ein `scroll`-Ereignis in dieser Zeit wird sofort
  zurückgenommen (`keepScroll`). Endet die Geste mit `pointercancel` (der Browser hat den
  Kontakt zum Scrollen übernommen), gilt die Sperre noch bis zu 3 s bzw. bis der Stift wieder
  ohne Kontakt schwebt; Finger lösen sie sofort. Eine Berührung, die bei aktivem Stift beginnt, gilt bis zum
  Abheben aller Finger als Handballen (`palmTouch`) und löst keinen Zwei-Finger-Zoom aus.
  Eine bereits laufende Zoom-Geste wird durch den Stift **nicht** abgebrochen (früher ließ ein
  Stift am Rand des Erkennungsbereichs die Geste immer wieder neu ansetzen → Ruckeln).
- Kommt der Stift, während die Seite vom Finger-Scrollen noch nachschwingt, stoppt die
  Seitenansicht den Schwung (kurz `overflow: hidden`).
- Testschalter: `?lowlatency=0` in der Adresse schaltet `desynchronized` an der Live-Ebene ab.
- Geht ein `pointerup` verloren, wird der Strich beim nächsten Aufsetzen abgeschlossen.

### Lineal und Geodreieck (Etappe 15, `ink/ruler*.ts`)

- **Geometrie** (`ruler.ts`): Lage `RulerPose` = Art, Drehpunkt in PDF-Punkten der Seite,
  Winkel (Bogenmaß, im Uhrzeigersinn wie CSS). Umriss im eigenen Koordinatensystem im
  Uhrzeigersinn, damit `(d.y, −d.x)` die äußere Normale ist. `guideEdgeAt` (Kante zum
  Aufsetzpunkt), `projectToEdge` (Punkt auf die Kante, um die halbe Strichbreite nach außen),
  `movedPose` (ein Finger verschiebt, zwei Finger drehen um ihre Mitte, `snapAngle`)
- **Grafik** (`ruler-graphic.ts`): SVG mit `viewBox` in PDF-Punkten; `place(pose, cssPerPt)`
  setzt Größe und `transform` (scharf bei jedem Zoom). Feine Striche bzw. Zahlen fallen bei
  kleinem Zoom weg (Klassen `ruler-coarse`, `ruler-tiny`). Bedienansicht und
  Präsentationsfenster nutzen dieselbe Klasse. Das Geodreieck ist einem Schul-Geodreieck
  nachgebaut (`triangleScale`, Maße in mm ab dem Nullpunkt; gelbes Band `ruler-band`)
- **Bedienansicht** (`ruler-overlay.ts`, `RulerOverlay` je Tab): Die Grafik ist ein Kind des
  Seiten-Platzhalters (mit `z-index: 2` über den Nachbarseiten, unter Laser und Radierkreis) und
  folgt so Scrollen und Zoom-Geste ohne eigene Rechnung; `refresh` nach Layout, Zoom und
  geänderter Seitenfolge. Nur `.ruler-body` nimmt Zeiger an: Finger und Maus bewegen es
  (`stopPropagation`, Pointer Capture), der **Stift** geht durch zu `PenInput` (außer beim
  Hand-Werkzeug: dann bewegt auch er es, `data-tool` der Seitenansicht). Ein zweiter Finger
  neben dem Hilfsmittel wird auf der Seitenansicht in der Capture-Phase abgefangen, ebenso
  `touchstart` (sonst startete die Zwei-Finger-Zoom-Geste). Finger, die bei aktivem Stift
  aufsetzen (`.pen-near`), bewegen nichts
- **Zeichnen an der Kante:** `PenInput.setGuides(RulerOverlay)`. Beim Aufsetzen von Stift bzw.
  Textmarker wird die Kante bestimmt (Fangbereich `EDGE_SNAP_PX` in CSS-Pixeln) und für den
  ganzen Strich festgehalten; jeder Punkt aus `getCoalescedEvents` wird projiziert, sonst
  läuft alles wie bei einem freien Strich (Live-Ebene, Druck). Keine Formerkennung dafür
- **Zustand** (`ruler-state.ts`, `RulerState`): sichtbar (gemeinsam für alle Tabs, nicht
  gemerkt), Art, Radius des Zirkels (mm) und „im Präsentationsfenster“ (`localStorage`
  `inkpane.ruler`). Die Lage gehört zum Tab. `Workspace.sendRuler` meldet sie dem `Presenter`
  (höchstens einmal pro Frame, eingefroren nicht; bei `hello` und „Freigeben“ erneut)

### Zirkel (Etappe 18, `ink/compass.ts`)

- Drittes Hilfsmittel derselben Maschinerie: `RulerKind` `'compass'`, `RulerPose` mit
  `radius`; (`x`, `y`) ist die Spitze, `angle` die Richtung zur Mine. `poseBounds` und
  `poseCenter` gelten für alle drei Arten; `withKind` wechselt an derselben Stelle (der Zirkel
  steht dann aufrecht). Lineal-Funktionen mit geraden Kanten nehmen nur `StraightKind`
- **Geometrie** (`compass.ts`): Gelenkhöhe aus fester Schenkellänge (flacher bei großem Radius),
  `compassPartAt` (Mine, Griff bzw. Rest – dieselben Maße wie die Grafik, mit Fangbereich),
  `snapRadius` (halbe mm, 0,5–50 cm), `compassSnapPoints`/`snapCenter` (Strichenden, Ecken
  von Strecke, Rechteck, Dreieck; dazu `SnapGrid` aus den Linien der Vorlage, `patternLines`,
  nächster Gitterpunkt per Binärsuche), `ArcTracker` (Winkel fortlaufend, überstrichener Bereich höchstens 2π, Punkte alle
  ≤ 2°)
- **Grafik:** `RulerGraphic.buildCompass` – Körper (Schenkel, Griff, Griffring, Ring an der
  Spitze) ist `.ruler-body` und nimmt Zeiger an, ebenso `.compass-hit` (unsichtbare Linie
  Spitze–Gelenk–Mine und Griff, 36 px breit, `non-scaling-stroke`, `touch-action: none`); Hilfskreis, Nadel, Mine, Gelenk und Kreuz der
  Spitze nicht. Neu gebaut, wenn sich der Radius ändert
- **Gesten** (`RulerOverlay`): ein Zeiger; Griff: Bogen; Griffring: nach `LEAD_DECIDE_PX`
  Bewegung radial = Radius (beim Loslassen in `RulerState`), seitlich = Bogen; sonst
  verschieben mit Einrasten (Rastziele über `setSnapTargets`, einmal je Geste gelesen). Bögen
  mit Finger bzw. Maus startet `PenInput.startArc` (über `setArcStarter`); danach lässt das
  Overlay die Ereignisse dieses Zeigers zur Seitenansicht durch. Keine Zwei-Finger-Drehung
- **Bögen:** `GuideProvider` hat neben `guideAt` jetzt `arcAt`, `followArc`, `endArc`.
  `PenInput` legt beim Aufsetzen einen `ArcTracker` an (Start an der Mine); jeder Punkt aus
  `getCoalescedEvents` liefert die überstrichenen Bogenpunkte, der Zirkel dreht über
  `followArc` mit (Gradanzeige). Ein Bogen mit weniger als zwei Punkten wird verworfen

### Werkzeugzustand

`ToolState` (Werkzeug, Farben, je drei Schnellwahl-Stärken pro Werkzeug aus festen Listen,
Radiermodus, eigene Farbe) gilt für alle Tabs und wird
in `localStorage` gemerkt (fehlertolerant). Zeichnungen und Verlauf gehören zum Tab.
`InkDocument` zählt jede Änderung (`revision`); `dirty` heißt „seit dem Speichern bzw. Laden
geändert“. Tab und Fenster fragen beim Schließen nur dann nach.

## Extras (Etappe 6)

### Laserpointer (`ink/laser.ts`)

- Werkzeug `laser` (Taste L) bzw. Seitentaste mit Belegung „Laserpointer“. `PenInput` meldet
  Punkte in **PDF-Punkten der Seite** an einen `LaserSink` – beim Schweben des Stifts, bei
  Mausbewegung und beim Aufsetzen; es entsteht kein Strich und kein Verlaufsschritt.
- `PenInput` nutzt auch für den Laser alle Zwischenpunkte (`getCoalescedEvents`). Die Spur wird
  mit Catmull-Rom geglättet und als **eine** Fläche gezeichnet, die mit dem Alter schmaler wird
  (keine überlappenden Teilstücke, die als Punkte sichtbar wären).
- `LaserLayer` zeichnet Punkt und Nachleuchtspur (420 ms) auf einem eigenen Canvas
  (`.laser-canvas` über der Seitenansicht, `.present-laser` über dem Präsentationsfenster).
  Gezeichnet wird nur per `requestAnimationFrame`, solange etwas zu sehen ist. Die
  Umrechnung in Bildschirmpixel passiert bei jedem Frame (Scrollen/Zoomen verschiebt mit).
- `Presenter.laser` überträgt höchstens einmal pro Frame (`laser`-Nachricht mit Dokument,
  Seiten-ID, allen neuen Punkten seit dem letzten Frame oder `null`, Farbe); die Spur entsteht im Präsentationsfenster selbst.
  Eingefroren erscheint der Laser nur auf der eingefrorenen Seite.

### Präsentations-Zoom „Ausschnitt“

- Dritter Einpassmodus `view`. `Presenter.currentView` schickt den sichtbaren Bereich der
  Bedienansicht als `region` (Anteile der Seite, `visibleRegion`). Das Präsentationsfenster
  passt den Bereich mit `fitRegion` so groß wie möglich und mittig ein; was daneben noch aufs
  Bild passt, ist ebenfalls zu sehen (die Seite ragt über den Bildschirm hinaus).
- Damit Zoomen und Scrollen sofort folgen, ist das Grundbild immer in der Auflösung „ganze
  Seite“ gerendert (aus dem Cache, nur CSS-Lage/-Größe ändert sich). 140 ms nach der letzten
  Änderung wird der **sichtbare Teil** in voller Bildschirmauflösung gerendert
  (`renderPageRegion`, PDF.js-Viewport mit Versatz) und über das Grundbild gelegt
  (`.present-detail`). Die Zeichenebene wird während des Zoomens gestreckt und nach derselben
  Pause in der neuen Größe gezeichnet (begrenzt wie alle Canvas auf 16 MP).

### Einstellungen (`app/app-settings.ts`, `app/settings-dialog.ts`)

`AppSettingsStore` (fehlertolerant in `localStorage` unter `inkpane.settings`): Schritte für
Rückgängig (10–50, wirkt sofort auf alle Tabs), „Mit Finger zeichnen“, Belegung der
Seitentaste, Laserfarbe, Design. Der Dialog (Zahnrad, F1) zeigt auch die Tastenkürzel. Einpassen und
Randfarbe der Präsentation bleiben im Popover der Präsentation (`inkpane.present`).

**Design (`app/theme.ts`):** „Wie Windows“ (Standard) entfernt `data-theme` am Wurzelelement,
dann gilt `prefers-color-scheme`; „Hell“ bzw. „Dunkel“ setzen `data-theme`. Die Farben sind
CSS-Variablen in `app.css`. Zusätzlich wird `<meta name="theme-color">` angepasst, damit die
Titelleiste des App-Fensters (Window Controls Overlay) zum Design passt. Das
Präsentationsfenster ist immer dunkel (zeigt nur die Seite).

### Tastenkürzel (`Workspace.handleKey`)

S/T/R/L/H wählen das Werkzeug, F5 präsentiert, F friert ein bzw. gibt frei, B und „.“ (von
Presenter-Fernbedienungen für „Bild schwarz“) schalten das Schwarzbild (Einstellung
`blackKey`: oder Einfrieren), W das Weißbild (`presentKeyAction` in `present/protocol.ts`),
A wechselt das Einpassen, F1 öffnet die Übersicht. Einbuchstabige Kürzel gelten nicht in
Eingabefeldern und nicht, solange ein Dialog offen ist. F/B/./W kommen auch aus dem
Präsentationsfenster (`FORWARDED_KEYS`).

### Schließen und Beenden (`app/dialog.ts`)

Knopf „Schließen“ (bzw. × am Tab) und „Alle Fenster schließen“ (Ein/Aus-Symbol) fragen bei
ungespeicherten Änderungen mit einem eigenen Dialog: **Speichern** (Kopie, wie Strg+S; bricht
der Nutzer den Speichern-Dialog ab, bleibt alles offen), **Nicht speichern** (Zwischenspeicher
wird verworfen) oder **Abbrechen**. Beenden schließt danach alle Tabs, die Präsentation und
das Fenster (`window.close()` – klappt im installierten App-Fenster; ein normaler Browser-Tab
bleibt offen, dann erscheint ein Hinweis).

## Offline-Cache

- Workbox legt beim Installieren **alle** Build-Dateien in den Precache
  (`globPatterns` in `vite.config.ts`, inklusive `.mjs`, `.bcmap`, `.pfb`, `.ttf`, `.wasm`, `.icc`).
  Stand Etappe 1: 203 Einträge, ca. 4,5 MB.
- Es gibt bewusst **kein** Runtime-Caching und keine Netzwerkzugriffe zur Laufzeit.
- Navigationen fallen auf `index.html` zurück.
- **Updates werden nicht automatisch eingespielt** (`registerType: 'prompt'`): Liegt eine neue
  Version bereit, zeigt die Statusleiste „Neue Version verfügbar“ mit einem Knopf. So lädt die
  App nie unerwartet mitten in einer Präsentation neu.
- Im Entwicklungsserver (`npm run dev`) ist der Service Worker abgeschaltet; den Offline-Betrieb
  prüft man mit `npm run build` und `npm run preview`.

## Installation

Das Manifest (`vite.config.ts`) verwendet relative Pfade (`base: './'`), damit die App unter
`localhost` und unter dem Unterpfad von GitHub Pages (`/inkpane/`) installierbar ist.
`display_override: window-controls-overlay` erlaubt später eine Werkzeugleiste in der Titelleiste.

**„Öffnen mit → Inkpane“ (Etappe 7):** `file_handlers` meldet Inkpane bei der Installation in
Windows für `.pdf` an (Explorer: „Öffnen mit“, ggf. Standard-App). Edge übergibt die Dateien als
`FileSystemFileHandle` in `window.launchQueue`; `installLaunchHandler` (`app/open-files.ts`)
öffnet sie wie Drag & Drop als Tabs – mit Handle, also klappt das Speichern der Kopie neben dem
Original. `launch_handler: { client_mode: 'focus-existing' }` sorgt dafür, dass weitere Dateien
im schon laufenden Inkpane-Fenster landen, statt ein zweites Fenster zu öffnen. Beim ersten
„Öffnen mit“ fragt Edge einmal, ob Inkpane Dateien öffnen darf.

## Präsentationsfenster und Fenster-Kommunikation

### Öffnen

- `Presenter.start()` (Klick auf „Präsentieren“) fragt über `window.getScreenDetails()` die
  Bildschirme ab (Window Management API, beim ersten Mal Rückfrage von Edge) und wählt einen
  anderen als den der Bedienansicht, bevorzugt einen externen (`present/screens.ts`).
- `window.open('present.html#<Sitzung>', '_blank', 'noopener,popup,left=…,top=…,width=…,height=…,fullscreen')`
  legt das Fenster genau über den externen Bildschirm. `fullscreen` (Fullscreen-Popups) wirkt
  nur, wenn Edge es erlaubt; sonst schaltet ein Tippen/Klick oder eine Taste im
  Präsentationsfenster per `requestFullscreen()` ins Vollbild (Edge verlangt eine Nutzeraktion
  **in diesem** Fenster). Ohne zweiten Bildschirm öffnet sich ein normales Fenster.
- **`noopener` mit Absicht:** Ein Popup mit Verbindung zum Opener läuft im selben Prozess und auf
  demselben Main-Thread wie die Bedienansicht. Das Rendern einer Seite in Smartboard-Auflösung
  würde dann die Stifteingabe blockieren. Ohne Opener bekommt das Fenster einen eigenen Prozess.
- Die Sitzungs-ID steht im **Hash**, nicht in der Query: Workbox findet `present.html` mit
  unbekannten Query-Parametern nicht im Precache und würde offline `index.html` liefern.

### Protokoll (`present/protocol.ts`)

Beide Fenster sprechen über `BroadcastChannel('inkpane-present-<Sitzung>')`.

| Richtung | Nachricht | Inhalt |
|----------|-----------|--------|
| → Präsentation | `doc` | Dokument-ID, Name und die angezeigte Datei `displayFile` (einmal je Dokument; bei einer Inkpane-Kopie ohne deren Anmerkungen) |
| → Präsentation | `show` | Dokument, Seite, Scrollstand in der Seite (`focus` 0–1), sichtbarer Bereich (`region`, nur „Ausschnitt“) oder `null` |
| → Präsentation | `images` | Bilddaten (`Blob`) eingefügter Bilder, je Bild nur einmal je Präsentationsfenster, direkt vor dem `ink`, das sie braucht |
| → Präsentation | `ink` | alle Striche der gezeigten Seite |
| → Präsentation | `live` | der Strich, der gerade entsteht (oder `null`) |
| → Präsentation | `laser` | Laserpointer: neue Punkte in PDF-Punkten der Seite oder `null`, Farbe |
| → Präsentation | `ruler` | Lineal, Geodreieck bzw. Zirkel: Dokument, Seiten-ID, Lage (`RulerPose`) oder `null` (nur wenn „im Präsentationsfenster“ an ist) |
| → Präsentation | `settings`, `forget`, `close` | Einpassen/Randfarbe/Seitendarstellung, Tab geschlossen, Präsentation beenden |
| → Präsentation | `blank` | Schwarz-/Weißbild (`none` \| `black` \| `white`) |
| → Präsentation | `preview` | Vorschaubild ein/aus |
| ← Präsentation | `hello`, `ping`, `bye` | bereit (Bedienansicht schickt dann den vollen Stand), alle 2 s, geschlossen |
| ← Präsentation | `fullscreen`, `key` | Vollbild an/aus, weitergereichte Blättertaste |
| ← Präsentation | `preview` | Vorschaubild (WebP-`Blob`, 320 px breit) und Bildschirmgröße |

- `Presenter` hört auf den aktiven Tab: Seitenwechsel (`viewer.onChange`), Scrollen,
  `InkDocument.onContentChanged` (meldet auch stille Änderungen, z. B. den fertigen Strich) und
  `InkOverlay.onLiveChanged`. Übertragen wird gebündelt einmal pro Frame; ein Zeitgeber (50 ms)
  springt ein, wenn die Bedienansicht verdeckt ist und keine Frames bekommt.
- Strichdaten sind klein; je Änderung wird die ganze Seite übertragen (bzw. der ganze
  entstehende Strich). Das hält beide Seiten einfach und robust.
- Kommt 7 s lang nichts vom Präsentationsfenster, gilt es als geschlossen. Schließt die
  Bedienansicht, schickt sie `close`.

### Darstellung (`present/presentation-view.ts`)

- Das Präsentationsfenster lädt das PDF selbst mit PDF.js (gleiche Offline-Ressourcen).
- `fitPage` berechnet die Lage: „Ganze Seite“ so groß wie möglich und mittig, „Breite“ volle
  Breite, senkrecht verschoben nach `focus` (0 = Seitenanfang oben, 1 = Seitenende unten –
  derselbe Wert wie der Scrollstand der Seite in der Bedienansicht). Der Rest ist Randfarbe.
  „Ausschnitt“ siehe Extras (Etappe 6).
- Gerendert wird mit CSS-Größe × `devicePixelRatio` (begrenzt wie in der Seitenansicht). Ein
  kleiner LRU-Cache (5 Seiten) hält auch die vorab gerenderte nächste und vorige Seite. Bis
  eine neue Seite fertig ist, bleibt die alte samt Zeichnungen stehen.
- Die Zeichenebene ist dieselbe `PageInkLayer` wie in der Bedienansicht (Textmarker
  multiplizierend, Live-Ebene für den entstehenden Strich).
- `cursor: none`, keine Bedienelemente; nur außerhalb des Vollbilds erscheint kurz ein Hinweis.

### Einfrieren

Eingefroren überträgt `Presenter` nichts mehr; das Präsentationsfenster behält einfach sein
Bild. Ein Abbild (Dokument, Seite, Striche) wird gemerkt, damit ein neu geladenes
Präsentationsfenster dasselbe zeigt. Wird der Tab des eingefrorenen Dokuments geschlossen,
behält das Präsentationsfenster das Dokument, bis es nicht mehr gezeigt wird. „Freigeben“
überträgt den aktuellen Stand der Bedienansicht. Die Bedienansicht zeigt den Zustand mit einem
Rahmen in `--freeze` um die Arbeitsfläche und einem Hinweis oben.

## Speichern (`src/save/`)

Siehe auch `decisions/003-speichern.md`.

### Ablauf beim Speichern (`DocumentPersistence.save`, Knopf bzw. Strg+S)

Seit Etappe 5 bekommt der Save-Worker zusätzlich die Seitenfolge (`plan`, `null` = unverändert).
`applyPagePlan` (pdf-lib) schreibt geerbte Werte (Größe, Ressourcen, Drehung) an jede Seite,
nimmt alle Seiten aus dem Seitenbaum und hängt sie in der neuen Folge wieder ein: Duplikate als
Kopie des Seitenobjekts (Inhalt und Ressourcen geteilt, Anmerkungen kopiert ohne
Formularfelder/Popups), leere Seiten mit dem Muster als Linien. Fehlen danach Seiten, löscht
`pruneUnreachable` alle nicht mehr erreichbaren Objekte – gelöschte Seiten stehen nicht mehr in
der Datei. Die Umrechnung für die Anmerkungen nimmt bei Duplikaten die Matrix der Vorlage, bei
leeren Seiten `[1, 0, 0, −1, 0, Höhe]`. Gedrehte Seiten (Etappe 14): Die Matrix kommt aus dem
gedrehten Viewport, `applyPagePlan` setzt `/Rotate` = Drehung im PDF + `rotation`. Die eingebetteten Strichdaten beziehen sich auf die
neue Folge; beim Wiederöffnen ist die Kopie ein ganz normales PDF mit dieser Folge.

1. **Ziel klären** (zuerst, solange die Nutzeraktion gilt): bereits gewähltes Ziel dieser
   Sitzung, sonst die geöffnete Inkpane-Kopie selbst (Schreibberechtigung per
   `requestPermission`), sonst `showSaveFilePicker` mit `startIn` = Handle des Originals und
   `suggestedName` = `<Original>_inkpane.pdf`. Wählt man im Dialog das Original, wird
   abgebrochen. Ohne File System Access API wird heruntergeladen. Neues Dokument (Etappe 16):
   `suggestedName` = „Unbenannt N.pdf“, `startIn` = Dokumente, keine Original-Prüfung; nach
   dem Schreiben heißt das Dokument wie die Datei (`PdfDocument.rename`) und kommt in
   „Zuletzt geöffnet“.
2. **Umrechnen:** Für jede Seite mit Strichen bzw. Objekten liefert PDF.js die Viewport-Matrix bei Maßstab 1;
   ihre Umkehrung rechnet Anzeige-Punkte (oben links, Drehung angewandt) in Nutzerkoordinaten
   (CropBox-Versatz und `/Rotate` inklusive).
3. **Schreiben im Save-Worker** (`save-worker.ts`, pdf-lib): Grundlage sind die Bytes, die
   PDF.js anzeigt (`proxy.getData()`). Vorhandene Inkpane-Anmerkungen und der alte Anhang werden
   entfernt (samt Erscheinungsbild-Streams, damit nichts verwaist), dann in Zeichenreihenfolge je Strich eine
   Ink- bzw. je Objekt eine Quadrat-Anmerkung (je Bild eine Stempel-Anmerkung) angelegt und die Strichdaten angehängt.
   Die Bytes (auch die der Bilder) gehen per Transfer hin und zurück.
4. **Datei schreiben** mit `createWritable()` (Edge schreibt in eine Zwischendatei und ersetzt
   erst beim Schließen). Danach `InkDocument.markSaved(revision)` mit dem Zählerstand vom
   **Beginn** des Speicherns – wer währenddessen weiterzeichnet, bleibt „ungespeichert“.

### Anmerkungen (`appearance.ts`, `pdf-writer.ts`)

- `/Subtype /Ink`, `/InkList` (Rohpunkte), `/C` Farbe, `/BS /W` Grundbreite, `/F 4` (drucken),
  `/NM (inkpane-…)`, eigener Schlüssel `/Inkpane true`. **Kein `/Contents`:** Edge zeigt an
  jeder Anmerkung mit Kommentartext ein kleines Kommentar-Symbol (in 0.5.0 noch gesetzt).
- Erscheinungsbild (`/AP /N`, Form-XObject, BBox = Rect, Koordinaten = Nutzerkoordinaten):
  dieselbe geglättete Mittellinie wie auf dem Bildschirm (`renderPoints`). Stift mit
  wechselnder Breite: Kreise (je vier Bézierkurven) plus Tangenten-Trapeze wie `outlinePath`,
  einmal `f` (nonzero). Kreise nur an Enden, Knicken (> 6°) und Breitenwechseln; Punktabstand
  mindestens 0,8 pt – das hält die Datei klein. Gleichbleibende Breite (Textmarker, Stufe
  „Keine“): ein Pfad mit runden Enden (`1 J 1 j`, `S`).
- Textmarker: ExtGState mit `/BM /Multiply` und 40 % Deckkraft im Erscheinungsbild (nicht als
  `/CA` der Anmerkung, sonst wirkte die Deckkraft in manchen Programmen doppelt).
- Standardobjekte (seit 0.12.0): `/Subtype /Square` mit `/C` (Rand), `/IC` (Fläche), `/BS /W`
  und eigenem Erscheinungsbild aus `objectGeometry` (Fläche und Rand je Teil mit `B`/`f`/`S`,
  runde Ecken). Der Kopf „Aufgabe“ ist Text in `/F1` = Helvetica-Bold (Standardschrift, nicht
  eingebettet), Textrichtung über `Tm` passend zur Seitendrehung. Alle Anmerkungen einer Seite
  stehen in Zeichenreihenfolge in `/Annots`.
- Eingefügte Bilder (seit 0.13.0): `/Subtype /Stamp`, Erscheinungsbild mit dem Bild als
  `/XObject /Im0` (`embedPng` bzw. `embedJpg`, je Bild nur einmal in der Datei, PNG mit
  Transparenz samt `/SMask`); `imageToAnnotation` bildet das Einheitsquadrat per `cm` auf das
  Rechteck ab (auch auf gedrehten Seiten). Beim erneuten Speichern bzw. Bereinigen löscht
  `deleteImages` die Bilder im Erscheinungsbild alter Inkpane-Anmerkungen mit – die Datei
  wächst nicht.

### Eingebettete Strichdaten (`ink-data.ts`)

- Anhang `inkpane-strokes.json` im Namensbaum `/Names /EmbeddedFiles` (sortiert eingefügt; bei
  einem Baum mit Unterknoten als eigenes Blatt), Flate-komprimiert, mit Beschreibung.
- JSON `{ format: 'inkpane-ink', version: 4, pageCount, pages: [{ page, strokes: [{ tool,
  color, width, spread, z, points, shape? }], objects?: [{ kind, x, y, w, h, color?, image?, rotation?, z }] }],
  images?: [{ id, type, width, height, data }] }` in
  Anzeige-Koordinaten wie im Strichmodell, Koordinaten auf 0,01 pt gerundet. `shape`
  (`{ kind, fill }`) gibt es seit Version 2 (Formen, Etappe 9), `objects` seit Version 3
  (Etappe 11), Bilder seit Version 4 (Etappe 12: Objekt `kind: 'image'` mit `image` statt
  `color`, Bilddaten Base64 in `images`, nur in der Kopie), `rotation` seit Version 5 (0.15.1:
  gedrehte Objekte, `x`/`y`/`w`/`h` = gedrehtes Rechteck); gelesen werden Version 1 bis 5.
  Gezeichnet wird ein gedrehtes Objekt aufrecht in seinem Rahmen (`objectFrame`) und per Matrix
  auf die Seite abgebildet (Canvas-Transformation bzw. Matrix im Erscheinungsbild der Kopie).
  `readInk` liefert zusätzlich die Bilddaten, die vor `InkDocument.load` in den `ImageStore`
  kommen. `parseInk` prüft jeden Strich und jedes Objekt
  und verwirft Kaputtes (unbekannte Formen werden gewöhnliche Striche); Striche und Objekte
  werden über `z` zusammengeführt und bekommen neue IDs und neue, steigende `z` – die
  Reihenfolge bleibt.

### Wiederöffnen (`PdfDocument.open`)

PDF.js lädt die Datei und liest die Anhänge. Gibt es `inkpane-strokes.json`, entfernt der
Save-Worker die Inkpane-Anmerkungen und den Anhang, und PDF.js lädt die bereinigten Bytes neu
(nur bei Kopien; Originale kosten nichts extra). Diese Bytes sind auch `displayFile` für das
Präsentationsfenster – die Datei selbst wird beim Speichern überschrieben und ist danach nicht
mehr lesbar. `DocumentPersistence.restore` lädt die Striche mit `InkDocument.load` (ohne
Verlauf, nicht „ungespeichert“).

### Zwischenspeichern (`recovery.ts`)

- IndexedDB `inkpane` (`app-db.ts`, seit 0.9.0 Version 2), Speicher `recovery`, Schlüssel `recoveryKey` (PDF.js-Fingerabdruck,
  Name, Größe). Wert: Name, Zeit, Strichdaten, ggf. Seitenfolge (`pages`, nur wenn geändert;
  beim Laden geprüft), ggf. Datei-Handle, ggf. die benutzten Bilder (`images`, als `Blob` –
  nicht Base64, das wäre bei jedem Zwischenspeichern teuer).
- Geschrieben 1,5 s nach der letzten Änderung, sofort bei `visibilitychange` (verdeckt) und
  `beforeunload`; gelöscht nach erfolgreichem Speichern, beim Schließen ohne Speichern und bei
  „Verwerfen“. Zugriffe laufen nacheinander (eine Promise-Kette je Dokument).
- Neue Dokumente (Etappe 16): zusätzlich `created` (die erzeugte Grundlage-PDF als `File`,
  ihr ursprünglicher Name – Teil des Schlüssels – und die Seitenfolge beim Anlegen) und
  `target` (Datei nach dem ersten Speichern). „Öffnen“ braucht dann keinen Handle;
  `recoveryKey` wird beim Öffnen festgelegt, damit eine Umbenennung ihn nicht ändert.
- Beim Öffnen eines Dokuments mit Eintrag werden die Striche geladen (als ungespeichert) und
  ein Hinweis mit „Verwerfen“ gezeigt. Die leere Ansicht listet alle Einträge; „Öffnen“ nutzt
  den gemerkten Handle (Leseberechtigung wird nachgefragt). Ohne Handle (Datei kam per
  Drag & Drop aus einer Quelle ohne Dateipfad, z. B. der Download-Liste von Edge oder einem
  Mail-Anhang) heißt der Knopf „Datei suchen …“ und öffnet den Dateidialog; passt die gewählte
  Datei (gleicher Schlüssel), wird wiederhergestellt. Dasselbe, wenn der Handle nicht mehr
  gültig ist.

## Bedienkomfort (Etappe 8)

### App-Datenbank (`save/app-db.ts`)

IndexedDB `inkpane`, Version 2, drei Speicher mit Schlüssel `key`: `recovery`
(Zwischenspeicher), `recent` (zuletzt geöffnet) und `copies` (Original → Kopie). Inhalte von PDFs
liegen nie darin, nur Verwaltungsdaten und Datei-Handles (Ausnahme seit Etappe 16: die winzige,
von Inkpane erzeugte Grundlage-PDF eines ungespeicherten neuen Dokuments). Beim Erweitern von Version 1 auf 2
muss jede andere offene Verbindung geschlossen werden; ein Fenster mit 0.8.x tut das nicht von
selbst. Deshalb wartet `openDb` höchstens 2,5 s und gibt dann auf (Zwischenspeicher und Listen
fehlen bis zum nächsten Versuch, Öffnen und Speichern von PDFs laufen weiter). Neue Verbindungen
schließen sich bei `versionchange` selbst.

### Zuletzt geöffnet (`save/recent.ts`, `app/recent-list.ts`)

Nach jedem erfolgreichen Öffnen mit Datei-Handle merkt sich `rememberRecent` Name, Zeit,
„Kopie?“ und Handle. `mergeRecent` (getestet) sortiert, entfernt dieselbe Datei
(`isSameEntry`) und kürzt auf 10. Die leere Ansicht zeigt die Liste über der Liste „Nicht
gespeicherte Änderungen“; Öffnen fragt bei Bedarf die Leseberechtigung nach
(`requestPermission`, braucht den Klick als Nutzeraktion). `NotFoundError` ⇒ Eintrag weg.

### Hinweis auf vorhandene Kopie (`save/copies.ts`)

`DocumentPersistence.runSave` schreibt nach dem Speichern in eine Datei `{ key: recoveryKey des
Originals, name, copy: Handle, saved }`; speichert man eine geöffnete Kopie, aktualisiert
`touchCopy` nur das Datum. `Workspace.offerCopy` sucht beim Öffnen eines Originals den Eintrag.
`copyState` prüft ohne Rückfrage, ob die Kopie noch da ist (nur mit vorhandener Berechtigung,
sonst `unknown` ⇒ Hinweis trotzdem). Ist die Kopie schon in einem Tab offen, gibt es keinen
Hinweis.

### Seiten kopieren und einfügen

`InkDocument.copyPages(from, to)` liefert einen `PageClip` (Herkunft und geklonte Striche, fester
Stand). Der Workspace hält ihn je Tab (`OpenTab.clip`), das Seitenmenü bekommt die Anzahl im
Kontext. `insertPages(index, clip)` legt neue Einträge mit neuen IDs an (auch die Striche) und
fügt sie in einem `splice` ein: eine Strukturmeldung, ein Verlaufsschritt (Rückgängig entfernt
genau diese IDs). Speichern und Zwischenspeicher sehen eingefügte PDF-Seiten wie Duplikate.

### Springen

`ViewControls`: Seitenfeld als `label.page-field` (Eingabe plus „/ 320“, ganzes Feld antippbar),
`focusPageInput` für Strg+G. `Workspace.flashPage` blendet bei jedem Seitenwechsel des aktiven
Tabs `.page-flash` für 1,1 s ein (nicht beim ersten Anzeigen).

### Stift-Speicherplätze

`ToolSettings.presets` (drei `PenPreset`: Werkzeug, Farbe, Stärke in pt, Druckstufe), mit den
übrigen Werkzeugeinstellungen in `localStorage`. `applyPreset` setzt Werkzeug, Farbe, Druck und
wählt die Stärke unter den Schnellwahl-Stärken; fehlt sie dort, ersetzt sie die gewählte. Ein
Platz gilt als gewählt, wenn `presetActive` passt. Belegen per `onLongPress` (Stift/Finger
450 ms, Maus Rechtsklick).

### Präsentation: Schwarz-/Weißbild, Vorschau, dunkle Seiten

- `Presenter.toggleBlank` schickt `blank`; das Präsentationsfenster legt `.present-blank` über
  alles (auch den Laser), Seite und Striche bleiben dahinter aktuell. Bei `hello` wird der
  Zustand erneut geschickt, beim Beenden zurückgesetzt. Die Bedienansicht zeigt einen
  gestrichelten Rahmen (`--blank`) und einen Hinweis mit „Wieder zeigen“.
- Vorschau: `Presenter.setPreview` (Einstellung) schickt `preview`. Das Präsentationsfenster
  setzt nach jeder sichtbaren Änderung (Seite, Ausschnitt, Striche, entstehender Strich,
  Einstellungen, Schwarzbild) gebündelt – höchstens alle 300 ms – ein kleines Bild zusammen:
  Randfarbe, Seitenbild (ggf. mit Filter), scharfer Ausschnitt, Zeichenebenen (Textmarker
  multiplizierend bzw. aufhellend) – und schickt es als WebP-`Blob`. Die Bedienansicht zeigt es
  per Objekt-URL in `.present-preview` (alte URL wird freigegeben). Eingefroren schickt die
  Bedienansicht nichts, das Bild bleibt also stehen; der Rahmen wird cyan. Ziehen mit Pointer
  Events, beim Loslassen rastet es in der nächsten Ecke ein (`nearestCorner`, gemerkt).
- `PresentSettings.pageTheme` (Normal/Dunkel) gilt nur im Präsentationsfenster.

### Werkzeugleiste (0.9.1)

Datei-Knöpfe (Öffnen, Speichern, Schließen) nur als Symbol in einer Gruppe; das Seitenmenü sitzt
hinter „nächste Seite“ (`ViewControls.addToPageGroup`). Unter 1180 px Breite (Surface hochkant)
wird der Zoom zu einem Knopf „122 %“ mit Popover (−, 100 %, +, Breite, Ganze Seite),
Präsentieren/Einfrieren zeigen nur das Symbol, Knöpfe sind 38 px groß, Abstände enger; mit
Fensterknöpfen (Window Controls Overlay) entfällt auch die Versionsnummer (steht im Tooltip des
Logos). Hochkant mit Fensterknöpfen bleiben so ca. 20 px Luft.

Seit 0.18.1 bricht `.toolbar` um (`flex-wrap`), statt zu überlaufen; Präsentieren, Einstellungen
und Beenden bilden die Gruppe `.toolbar-end` (bricht nur gemeinsam um). Die kompakte Leiste
greift mit Fensterknöpfen schon unter 1360 px. Trenner (`.separator`) gliedern Datei, Blättern,
Zoom und Präsentieren.

### Zeichenleiste: Gruppen und zwei Zeilen (0.18.1)

`InkControls` baut die Werkzeuge in Gruppen (`TOOL_GROUPS`, getrennt durch `.tool-sep`). Die
Einstellungs-Gruppen der Werkzeuge tragen `.tool-options`. Unter 1440 px Breite wird die
waagerechte Leiste zweizeilig: `.inkbar-break` (`flex-basis: 100%`, `order: 1`) erzwingt den
Umbruch, `.tool-options` stehen mit `order: 2` in Zeile 2; ein `::after` mit Knopfhöhe
(`order: 3`) hält die Höhe auch für Werkzeuge ohne Einstellungen konstant. Senkrecht gilt
dasselbe als zwei Spalten (Leiste 94 px breit). Der Knopf „Kopieren“ folgt
`LassoSelection.onChange` (feuert nur, wenn sich `hasSelection` ändert).

### Lage der Zeichenleiste

`#app` ist eine Flex-Spalte (vorher Grid mit fester Zeilenzahl). `Workspace.applyInkbarPosition`
hängt `.inkbar-host` um: vor die Tab-Leiste (oben), hinter die Arbeitsfläche (unten) oder als
erstes bzw. letztes Kind in die Arbeitsfläche (links/rechts) und setzt `#app[data-inkbar]`. Senkrecht
steht alles in einer Spalte (seit 0.9.2; Knöpfe 36 px, Radiermodus als zwei kleine
Textknöpfe), die Leiste ist 48 px breit; seit 0.18.1 zwei Spalten, siehe unten. `placeBesideAnchor` legt das Stärke-Popover unter, über,
rechts oder links neben den Knopf.

### Seiten dunkel (`ink/page-theme.ts`)

`Workspace.applyPageTheme` setzt `.pages-dark` an der Arbeitsfläche (bei „Wie Design“ nach
`resolveTheme`, auch bei Änderung der Windows-Einstellung). Gefiltert
(`invert(0.9) hue-rotate(180deg)`) werden nur `.page-canvas`, `.page-detail` und die Miniaturen.
Die Zeichenebenen bekommen **keinen** Filter: Ein Filter auf dem Live-Canvas
(`desynchronized`) könnte dessen Low-Latency-Weg abschalten. Stattdessen zeichnet
`PageInkLayer` Stiftstriche in `darkInkColor` (dieselbe Rechnung wie der Filter) und wird bei
Umschalten neu gezeichnet (`InkOverlay.setDark`). Textmarker behalten die Farbe und mischen mit
`screen` statt `multiply` (auf dunklem Grund wäre Multiplizieren unsichtbar). Gespeichert wird
nie etwas davon.

## Auslieferung

GitHub Pages über `.github/workflows/deploy.yml` (Lint, Tests, Build, Veröffentlichung bei
jedem Push auf `main`), siehe `decisions/002-github-pages.md`. Vite baut zwei Seiten
(`index.html`, `present.html`) und den Save-Worker; alles liegt im Precache.

## Tests und Prüfungen

- `npm run test` – Vitest mit jsdom, Testdateien liegen als `*.test.ts` neben dem Code.
  Getestet wird die DOM-freie Logik (Layout, Zoom, LRU-Cache, Render-Warteschlange, Tabs,
  Strichmodell, Radierer-Treffer, Verlauf, Werkzeugeinstellungen, Stifttasten, Einpassen und
  Scrollstand der Präsentation, Bildschirmwahl, Strichdaten-Format, Umrechnung und
  Erscheinungsbild, Schreiben/Entfernen der Anmerkungen und des Anhangs mit pdf-lib,
  „ungespeichert“-Zustand, Seitenoperationen mit Rückgängig, Muster leerer Seiten, Ziel beim
  Ziehen, Speichern mit neuer Seitenfolge inklusive geerbter Drehung und Entfernen gelöschter
  Seiten; seit Etappe 8 Kopieren/Einfügen von Seiten, Stift-Speicherplätze, „Zuletzt geöffnet“,
  Lage der Popover, Ecke der Vorschau, Farben für dunkle Seiten).
- Speichern im Claude-Browser: `showSaveFilePicker` wird durch eine Datei im Origin Private
  File System ersetzt; die Kopie lässt sich im PDF-Viewer von Chromium (wie Edge) ansehen.
- Präsentieren im Claude-Browser: Der Browser-Bereich kann keine Popups öffnen. Geprüft wird mit
  zwei Tabs (Bedienansicht mit abgefangenem `window.open`, Präsentationsfenster mit derselben
  Sitzungs-ID im zweiten Tab).
- Stifttest in der Systemprüfung (leere Ansicht): zeigt Druck, Neigung, Tasten, Abtastrate
  und protokolliert Tastatur- und Fokus-Ereignisse – für Prüfungen auf dem echten Surface.
- `npm run lint` – `tsc --noEmit` (strikt) und ESLint mit `typescript-eslint`
- `node scripts/make-test-pdf.mjs <Ordner>` – erzeugt Test-PDFs für Leistungstests
