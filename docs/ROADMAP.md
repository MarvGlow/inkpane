# Inkpane – Roadmap

Stand: 30.11.2026

| # | Etappe | Status |
|---|--------|--------|
| 0 | Gerüst | ✅ abgeschlossen (30.11.2026) |
| 1 | Anzeigen | ✅ abgeschlossen (30.11.2026) |
| 2 | Zeichnen | ✅ abgeschlossen (30.11.2026) |
| 3 | Präsentieren | ⏳ als Nächstes |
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

## Etappe 2 – Zeichnen (abgeschlossen)

- Strichmodell in PDF-Punkten je Seite (`src/ink/`), Zeichen-Canvas nur für sichtbare Seiten,
  bei Zoom aus den Vektoren neu gezeichnet
- Eingabe über Pointer Events mit `getCoalescedEvents()`; neue Teilstrecken werden direkt im
  Ereignis gezeichnet (Live-Ebene mit `desynchronized`, Low-Latency); Striche werden geglättet
  und als eine Fläche mit stufenlos wechselnder Breite gezeichnet
- Werkzeuge: Ansehen (Hand, verschiebt mit Stift und Maus), Stift (druckempfindlich,
  4 Grundfarben + eigene Farbe, 3 frei belegbare Stärken aus 0,5–12 pt), Textmarker (5 Farben,
  40 % deckend, multiplizierend, kein Nachdunkeln bei Überlappung, Stärken 4–30 pt), Radierer
  (ganze Striche oder teilweise, mit Radierkreis); Werkzeugwahl wird gemerkt
- Radierer-Ende und Seitentaste radieren (Seitentaste vor dem Aufsetzen drücken)
- Handballenerkennung: Solange der Stift schwebt, scrollen und zoomen Finger nicht
- Rückgängig/Wiederholen je Dokument (20 Schritte) per Knopf, Strg+Z, Strg+Y, Strg+Umschalt+Z
- Stifttest in der Systemprüfung für die Prüfung auf dem Surface
- Im Browser geprüft (mit simulierten Stift- und Mausereignissen): Zeichnen, Textmarker über
  Text, Radieren per Werkzeug, Radierer-Ende und Seitentaste, Rückgängig/Wiederholen,
  Neuzeichnen nach Zoom und nach Wegscrollen, getrennte Verläufe je Tab
- **Auf dem Surface mit dem Slim Pen 2 geprüft (30.11.2026):** Latenz nicht merklich,
  Handballenerkennung und Zwei-Finger-Zoom einwandfrei, schnelles Aufsetzen ohne Schweben
  zeichnet zuverlässig (kein Scrollen), Radierer-Ende funktioniert, obere Taste ist nicht
  nutzbar (Windows öffnet ein anderes Programm). Daraufhin ergänzt: Teilradieren,
  Radierkreis, Verschieben mit dem Hand-Werkzeug, stärkere Druckkurve (20–180 %),
  feine Stärkenauswahl. **Entscheidung 001 (Web-App) bestätigt:** Stiftlatenz ist ausreichend
- Weitere Prüfrunden auf dem Surface (30.11.2026), jeweils mit Nachbesserung:
  - Teil-/Ganzradieren und Radierkreis (auch beim Schweben) in Ordnung → Druckstufen
    Stark/Mittel/Leicht/Keine; Zeichen-Canvas nur auf bemalten Seiten (Ruckeln nach dem Zoom)
  - Zoomen während des Zeichnens versetzte den Strich → Seitenlage pro Bewegung, entstehender
    Strich übersteht Neuzeichnen
  - Finger kurz nach dem Stift ohne Wirkung, Scroll-Schwung lief beim Zeichnen weiter, Zoomen
    nach dem Zeichnen ruckelig → Handballen-Sperre endet 0,5 s nach der letzten Stiftbewegung,
    Handballen je Berührung erkannt, Stift bricht keine Zoom-Geste ab und stoppt den Schwung
  - Striche wirkten „punktig“ → Glättung, Darstellung als eine Fläche, Standard „Mittel“
  - Pipette im Farbdialog übernahm die Farbe nicht → `change`-Ereignis, eigener Pipetten-Knopf
  - Abschluss: Bedienung, Leistung und Strichbild „sehr zufrieden“

## Nächste Schritte – Etappe 3 (Präsentieren)

1. Vorher klären: Wo wird die App dauerhaft ausgeliefert (GitHub Pages?)
2. Präsentationsfenster (`src/present/`) und Fensterkommunikation (z. B. `BroadcastChannel`)
3. Bildschirmwahl mit der Window Management API, Vollbild auf dem externen Bildschirm
4. Einpassen mit Randfarbe, Rendern in voller Auflösung, keine Bedienelemente und kein Cursor
5. Zeichnungen live im Präsentationsfenster (Strichdaten übertragen, dort mit `ink/draw.ts`
   zeichnen)
6. Einfrieren/Freigeben mit deutlicher Anzeige in der Bedienansicht

## Bekannte Grenzen / später

- Bei sehr hohem Zoom wird ein Seiten-Canvas auf 16 MP begrenzt; darüber wird mit geringerer
  Auflösung gerendert. Kachel-Rendering bei Bedarf in Etappe 7
- „Breite einpassen“ richtet sich nach der breitesten Seite des Dokuments
- Passwortgeschützte PDFs werden mit Hinweis abgelehnt
- Messungen im ausgeblendeten Browser-Bereich von Claude sind unbrauchbar: Dort feuert
  `requestAnimationFrame` nur einmal pro Sekunde, und PDF.js wartet darauf (ca. 1 s pro Seite)

- Zeichnungen gehen beim Schließen noch verloren (Speichern in Etappe 4); Tab und Fenster
  fragen vorher nach
- Miniaturen zeigen die Zeichnungen noch nicht (mit Etappe 5, Seiten, erledigen)
- „Mit Finger zeichnen“ (optional) ist noch nicht umgesetzt (Einstellungen, Etappe 6)
- Eine Radiergeste wirkt nur auf der Seite, auf der sie beginnt

## Noch zu prüfen

- Installation auf dem Surface aus Edge (über `npm run preview` bzw. später GitHub Pages)
- Wo die App dauerhaft ausgeliefert wird (GitHub Pages?) – vor Etappe 3 entscheiden
- Pipette auf dem Surface: Knopf in der Zeichenleiste und Pipette im Farbdialog
  (Korrektur nur simuliert geprüft)
- Handballen beim Schreiben mit längeren Pausen (reichen 0,5 s?)
- Druckstufen und Stärken im Unterricht beurteilen
- Falls das Zoomen nach dem Zeichnen wieder ruckelt: mit `?lowlatency=0` vergleichen; weitere
  mögliche Ursache ist der nicht-passive `touchmove`-Listener des Zwei-Finger-Zooms (die erste
  Fingerbewegung wartet auf den Main-Thread)
