# Inkpane – Roadmap

Stand: 30.11.2026

| # | Etappe | Status |
|---|--------|--------|
| 0 | Gerüst | ✅ abgeschlossen (30.11.2026) |
| 1 | Anzeigen | ✅ abgeschlossen (30.11.2026) |
| 2 | Zeichnen | ⏳ als Nächstes |
| 3 | Präsentieren | offen |
| 4 | Speichern | offen |
| 5 | Seiten | offen |
| 6 | Extras | offen |
| 7 | Feinschliff | offen |

## Etappe 0 – Gerüst (abgeschlossen)

- Vite + TypeScript (strikt), ESLint, Vitest
- PWA: Manifest, Icons, Service Worker mit vollständigem Precache, Update nur auf Knopfdruck
- Bedienansicht als Platzhalter mit Offline-Status und Systemprüfung der Browser-APIs
- Offline-Betrieb im Browser geprüft: Nach dem ersten Laden startet die App ohne Server

## Etappe 1 – Anzeigen (abgeschlossen)

- `pdfjs-dist` 6.5 und `pdf-lib` eingebunden; PDF.js-Worker, CMaps, Standardschriften,
  WASM-Decoder und Farbprofil liegen im Precache (203 Einträge, ca. 4,5 MB)
- PDFs öffnen per Dateidialog (File System Access API, Datei-Handle wird für Etappe 4 gemerkt),
  Drag & Drop (auch mehrere Dateien) und Strg+O; dieselbe Datei wird nicht doppelt geöffnet
- Fortlaufende Seitenansicht: nur sichtbare Seiten (+ Vorausrendern) werden gerendert,
  LRU-Cache gibt Canvas-Speicher sofort frei, Pixeldichte wird berücksichtigt
- Zoom: Zwei-Finger-Zoom, Strg+Mausrad/Touchpad, Strg +/−/0, Knöpfe, „Breite einpassen“,
  „Ganze Seite“; während der Geste CSS-Vorschau, danach scharfes Nachrendern
- Miniaturen in einer ausklappbaren Seitenleiste, aktuelle Seite hervorgehoben
- Tabs für mehrere Dokumente; Scrollposition und Zoom bleiben je Tab erhalten;
  Strg+Bild ↑/↓ wechselt den Tab
- Blättern per Bild ↑/↓, Pfeil links/rechts, Pos1/Ende und Seitenzahl-Eingabe
- Im Browser geprüft mit einem 320-Seiten-PDF (gemischt A4/16:9) und 4:3-Folien
  (`scripts/make-test-pdf.mjs`): erste Seite nach ca. 0,3 s, höchstens 12 Seiten-Canvas
  im Speicher, Zwei-Finger-Zoom hält den Punkt unter den Fingern fest

## Nächste Schritte – Etappe 2 (Zeichnen)

1. Zeichen-Canvas je sichtbarer Seite über dem PDF-Canvas; Strichmodell in PDF-Koordinaten
   (damit Zoom und spätere PDF-Anmerkungen passen)
2. Pointer Events mit `getCoalescedEvents()`; Stift zeichnet, Finger scrollen und zoomen.
   **Achtung:** Die Seitenansicht nutzt `touch-action: pan-x pan-y` für natives Scrollen –
   für den Stift muss das Scrollen per `pointerType === 'pen'` unterdrückt werden
3. Stift (druckempfindlich, Farben, 3 Stärken), Textmarker, Radierer (auch Radierer-Ende)
4. Handballenerkennung (Berührungen während Stift-Hover ignorieren)
5. Rückgängig/Wiederholen je Dokument (20 Schritte)
6. Seitentaste und obere Taste des Slim Pen 2 prüfen und in der SPEC dokumentieren;
   Stiftlatenz bewerten (Entscheidung 001)

## Bekannte Grenzen / später

- Bei sehr hohem Zoom wird ein Seiten-Canvas auf 16 MP begrenzt; darüber wird mit geringerer
  Auflösung gerendert. Kachel-Rendering bei Bedarf in Etappe 7
- „Breite einpassen“ richtet sich nach der breitesten Seite des Dokuments
- Passwortgeschützte PDFs werden mit Hinweis abgelehnt
- Messungen im ausgeblendeten Browser-Bereich von Claude sind unbrauchbar: Dort feuert
  `requestAnimationFrame` nur einmal pro Sekunde, und PDF.js wartet darauf (ca. 1 s pro Seite)

## Noch zu prüfen

- Installation auf dem Surface aus Edge (über `npm run preview` bzw. später GitHub Pages)
- Wo die App dauerhaft ausgeliefert wird (GitHub Pages?) – vor Etappe 3 entscheiden
- Zwei-Finger-Zoom und Scrollgefühl auf dem echten Surface-Touchscreen (im Test nur mit
  simulierten Touch-Events geprüft)
