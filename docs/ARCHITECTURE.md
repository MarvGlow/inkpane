# Inkpane – Architektur

Stand: Etappe 1 (Anzeigen) · 30.11.2026

## Überblick

Inkpane ist eine Single-Page-App ohne UI-Framework (siehe `decisions/001-web-app.md`).
Vite bündelt TypeScript und CSS; `vite-plugin-pwa` (Workbox, Modus `generateSW`) erzeugt
Service Worker und Web-App-Manifest. PDFs zeigt `pdfjs-dist` (v6) an.

```
index.html ──► src/main.ts
                 ├─ app/shell.ts            Gerüst: Werkzeugleiste, Tab-Leiste, Arbeitsfläche, Statusleiste
                 ├─ app/workspace.ts        verbindet Tabs, Seitenansicht, Miniaturen, Tastatur
                 │    ├─ app/open-files.ts  Dateidialog (File System Access API) und Drag & Drop
                 │    ├─ app/view-controls.ts  Seiten- und Zoomsteuerung
                 │    ├─ tabs/tab-list.ts   Reihenfolge und aktiver Tab (ohne DOM)
                 │    ├─ tabs/tab-bar.ts    Tab-Leiste
                 │    └─ je Tab:
                 │         ├─ pdf/document.ts        PdfDocument: PDF.js-Dokument, Seitengrößen, Quelle/Handle
                 │         ├─ pdf/render-scheduler.ts  Render-Warteschlange (Seitenansicht vor Miniaturen)
                 │         ├─ pdf/viewer.ts          DocumentViewer: Seitenansicht, Zoom-Gesten
                 │         └─ pdf/thumbnails.ts      ThumbnailStrip: Miniaturen
                 └─ pwa/register.ts         Service-Worker-Registrierung
```

## Verzeichnisse

| Pfad | Inhalt |
|------|--------|
| `src/app/` | Bedienansicht, Öffnen von Dateien, Hinweise (`toast.ts`), Icons, UI-Helfer |
| `src/pdf/` | PDF.js-Anbindung, Layout, Zoom, Rendern, Seitenansicht, Miniaturen |
| `src/tabs/` | Geöffnete Dokumente als Tabs |
| `src/pwa/` | Offline-Cache, Updates |
| `src/types/` | Typen für Browser-APIs, die in `lib.dom.d.ts` fehlen (File System Access) |
| `src/styles/` | CSS (Systemschrift, helles und dunkles Design über `prefers-color-scheme`) |
| `public/icons/` | App-Icons, erzeugt mit `npm run icons` |
| `public/pdfjs/` | Kopie der PDF.js-Ressourcen (nicht im Git, siehe unten) |
| `scripts/` | Icons erzeugen, PDF.js-Ressourcen kopieren, Test-PDFs erzeugen |
| `docs/` | Spezifikation, Architektur, Roadmap, Entscheidungen |

Geplante Module späterer Etappen (Namen vorläufig):

| Etappe | Modul | Aufgabe |
|--------|-------|---------|
| 2 | `src/ink/` | Strichmodell (Vektoren, PDF-Koordinaten), Zeichen-Canvas, Werkzeuge, Rückgängig |
| 3 | `src/present/` | Präsentationsfenster, Fensterkommunikation, Einfrieren |
| 4 | `src/save/` | Export mit `pdf-lib`, PDF-Anmerkungen, eingebettete Strichdaten |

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

`RenderScheduler` führt einen Auftrag nach dem anderen aus, mit zwei Spuren: `main`
(Seitenansicht) vor `thumbs` (Miniaturen). Jede Spur wird bei jedem Aufruf komplett ersetzt;
ein laufender Auftrag, der nicht mehr gewünscht ist, wird über `AbortSignal` →
`RenderTask.cancel()` abgebrochen. Inaktive Tabs rendern nicht.

### Tabs

Jeder Tab hat eigene `PdfDocument`-, `DocumentViewer`-, `ThumbnailStrip`- und
`RenderScheduler`-Instanzen. Inaktive Tabs bleiben im DOM (ausgeblendet), daher bleiben
Scrollposition und Zoom erhalten. Beim Schließen werden Canvas, Warteschlange und das
PDF.js-Dokument freigegeben.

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
`localhost` und unter einem Unterpfad (z. B. GitHub Pages) installierbar ist.
`display_override: window-controls-overlay` erlaubt später eine Werkzeugleiste in der Titelleiste.
Der Eintrag `file_handlers` für „Öffnen mit Inkpane“ folgt in Etappe 7.

## Fenster-Kommunikation

Folgt in Etappe 3 (Präsentationsfenster).

## Tests und Prüfungen

- `npm run test` – Vitest mit jsdom, Testdateien liegen als `*.test.ts` neben dem Code.
  Getestet wird die DOM-freie Logik (Layout, Zoom, LRU-Cache, Render-Warteschlange, Tabs).
- `npm run lint` – `tsc --noEmit` (strikt) und ESLint mit `typescript-eslint`
- `node scripts/make-test-pdf.mjs <Ordner>` – erzeugt Test-PDFs für Leistungstests
