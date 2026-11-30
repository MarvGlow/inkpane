# Changelog

Alle nennenswerten Änderungen an Inkpane. Format angelehnt an
[Keep a Changelog](https://keepachangelog.com/de/1.1.0/).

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
