# Inkpane – Roadmap

Stand: 08.12.2026

| # | Etappe | Status |
|---|--------|--------|
| 0 | Gerüst | ✅ abgeschlossen (30.11.2026) |
| 1 | Anzeigen | ✅ abgeschlossen (30.11.2026) |
| 2 | Zeichnen | ✅ abgeschlossen (30.11.2026) |
| 3 | Präsentieren | ✅ abgeschlossen (01.12.2026), Prüfung auf Surface und Smartboard steht aus |
| 4 | Speichern | ✅ abgeschlossen (01.12.2026), Prüfung auf dem Surface steht aus |
| 5 | Seiten | ✅ abgeschlossen (01.12.2026), Prüfung auf dem Surface steht aus |
| 6 | Extras | ✅ abgeschlossen (01.12.2026), auf dem Surface geprüft (Restpunkte siehe unten) |
| 7 | Feinschliff | ✅ abgeschlossen (01.12.2026), Prüfung auf dem Surface steht aus |
| 8 | Bedienkomfort | ✅ abgeschlossen (01.12.2026, 0.9.0), auf dem Surface geprüft, Nachbesserungen 0.9.1/0.9.2 |
| 9 | Formen und Vorlagen | ✅ abgeschlossen (02.12.2026, 0.10.0), auf dem Surface geprüft (03.12.2026) |
| 10 | Lasso-Auswahl | ✅ abgeschlossen (02.12.2026, 0.11.0), auf dem Surface geprüft (02.12.2026) |
| 11 | Standardobjekte | ✅ abgeschlossen (02.12.2026, 0.12.0), auf dem Surface geprüft (03.12.2026) |
| 12 | Bilder aus der Zwischenablage | ✅ abgeschlossen (03.12.2026, 0.13.0), auf dem Surface geprüft (03.12.2026); Korrekturen in 0.13.1 |
| 13 | Ebenen und Koordinatensystem | ✅ abgeschlossen (04.12.2026, 0.14.0), auf dem Surface geprüft (07.12.2026) |
| 14 | Seiten drehen und Radierergrößen | ✅ abgeschlossen (07.12.2026, 0.15.0), auf dem Surface geprüft (07.12.2026); Korrekturen in 0.15.1, geprüft (07.12.2026); Restpunkte geprüft (08.12.2026) |
| 15 | Lineal und Geodreieck | ✅ abgeschlossen (07.12.2026, 0.16.0), auf dem Surface geprüft (08.12.2026); Geodreieck nach Vorlage und schmaleres Lineal in 0.16.1, Korrekturen in 0.16.2, beides geprüft (08.12.2026) |
| 16 | Leeres Dokument | ✅ abgeschlossen (08.12.2026, 0.17.0), auf dem Surface geprüft (08.12.2026) |
| 17 | Kopieren, Einfügen, Bild aus Datei | ✅ abgeschlossen (08.12.2026, 0.18.0), Prüfung auf dem Surface steht aus |
| 18 | Zirkel | ✅ abgeschlossen (08.12.2026, 0.19.0), auf dem Surface geprüft (08.12.2026); Korrekturen in 0.19.1, Prüfung steht aus |
| – | Textfelder | optional, nur bei Bedarf |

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

## Etappe 3 – Präsentieren (abgeschlossen)

- Auslieferung über **GitHub Pages** entschieden (`decisions/002-github-pages.md`); Workflow
  `.github/workflows/deploy.yml` prüft, baut und veröffentlicht bei jedem Push auf `main`
- Präsentationsfenster als eigene Seite `present.html` (eigenes Bundle, 6 KB plus PDF.js),
  geöffnet mit `noopener` → eigener Prozess, das Rendern dort bremst den Stift nicht
- Bildschirmwahl über die Window Management API (externer Bildschirm bevorzugt), Fenster liegt
  über dem ganzen Bildschirm; Vollbild direkt, wenn Edge es erlaubt, sonst per Tippen/Klick
- Fensterkommunikation über `BroadcastChannel` mit Sitzungs-ID; das PDF wird einmal als `File`
  übergeben, das Präsentationsfenster rendert selbst
- Einpassen „Ganze Seite“ bzw. „Breite“ (folgt dem Scrollen), Randfarbe Schwarz/Dunkelgrau/Weiß,
  volle Auflösung, Nachbarseiten vorab gerendert, kein Aufblitzen, kein Cursor
- Zeichnungen live inklusive entstehendem Strich, Radieren und Rückgängig
- Einfrieren/Freigeben mit cyanfarbenem Rahmen und Hinweis „Eingefroren – Präsentation zeigt …“
- Blättertasten aus dem Präsentationsfenster wirken in der Bedienansicht
- Im Browser geprüft (zwei Tabs, da der Claude-Browser keine Popups öffnet): A4 auf 4:3 und
  16:9 eingepasst, 4:3-Folien, Blättern, Stift und Textmarker, entstehender Strich, Einfrieren
  mit Blättern bis Seite 320, Freigeben mit Tabwechsel, weißer Rand, „Breite“ mit Scrollstand,
  Bild ↓ aus dem Präsentationsfenster, Beenden schließt das Fenster
- Gefunden und behoben: Ohne Frames (verdeckte Bedienansicht) wurde nichts übertragen →
  Zeitgeber als Rückfall

## Etappe 4 – Speichern (abgeschlossen)

- Knopf „Speichern“ und Strg+S: Kopie `<Original>_inkpane.pdf`; beim ersten Speichern öffnet
  sich der Speichern-Dialog im Ordner des Originals mit diesem Namen, danach ohne Dialog.
  Eine geöffnete Kopie wird direkt aktualisiert. Das Original wird nie überschrieben (auch nicht,
  wenn man es im Dialog auswählt) – `decisions/003-speichern.md`
- Je Strich eine Ink-Anmerkung mit eigenem Erscheinungsbild: geglättet, wechselnde Breite,
  Textmarker 40 % deckend und multiplizierend; Umrechnung über den PDF.js-Viewport (Drehung,
  CropBox)
- Strichdaten als Anhang `inkpane-strokes.json`; beim Wiederöffnen werden Inkpane-Anmerkungen
  vor der Anzeige entfernt und die Striche bearbeitbar geladen; erneutes Speichern ersetzt
  statt zu verdoppeln, fremde Anmerkungen bleiben
- pdf-lib läuft in einem Web Worker (eigenes Bundle, im Precache)
- Zwischenspeichern in IndexedDB (1,5 s nach der letzten Änderung, beim Verlassen sofort);
  Wiederherstellen beim Öffnen mit „Verwerfen“, Liste in der leeren Ansicht
- Tab-Markierung für ungespeicherte Zeichnungen; Schließen von Tab und Fenster fragt nur dann
- Tests: Datenformat, Umrechnung, Erscheinungsbild, Schreiben/Entfernen mit pdf-lib, Zustand
  „ungespeichert“ (insgesamt 85 Tests)
- Im Browser geprüft (Speichern-Dialog durch das Origin Private File System ersetzt): Speichern
  mit Strg+S, Kopie im PDF-Viewer von Chromium (wie Edge) – Seite normal, um 90° gedreht und mit
  verschobener CropBox an der richtigen Stelle, Strichbreite und Textmarker wie in Inkpane;
  Wiederöffnen ohne doppelte Striche, „Absturz“ (Neuladen ohne Speichern) mit Liste in der
  leeren Ansicht und Wiederherstellen, erneutes Speichern ohne Verdoppeln

## Etappe 5 – Seiten (abgeschlossen)

- Seitenfolge je Dokument im `InkDocument`: PDF-Seiten (auch dupliziert) und leere Seiten;
  Striche hängen an der Seite und wandern beim Verschieben mit
- Seitenmenü (Knopf „Seite“ bzw. Rechtsklick/langes Drücken auf eine Miniatur): Seite
  duplizieren (mit Zeichnungen), leere Seite dahinter (weiß, kariert 5 mm, liniert 8 mm; Format
  der aktuellen Seite), nach vorne/hinten, löschen (Hinweis mit „Rückgängig“)
- Miniaturen ziehen zum Verschieben (Stift/Maus sofort, Finger nach langem Drücken), mit
  Einfügemarke und Mitscrollen am Rand
- Miniaturen zeigen die Zeichnungen (Textmarker wie in der Ansicht)
- Jede Seitenoperation ist ein Schritt für Rückgängig/Wiederholen
- Präsentationsfenster zeigt duplizierte und leere Seiten, folgt Seitenänderungen
- Speichern übernimmt die Seitenfolge in die Kopie (pdf-lib im Save-Worker), gelöschte Seiten
  werden samt nicht mehr benötigter Objekte entfernt; Zwischenspeicher sichert die Seitenfolge
- Tests: Seitenoperationen und Verlauf, Muster, Zwischenspeicher-Prüfung, Ziel beim Ziehen,
  Speichern mit neuer Folge (Umordnen, Duplikat, leere Seite, geerbte Drehung, Entfernen)
  – insgesamt 98 Tests
- Im Browser geprüft: Duplizieren mit Strich, karierte Seite einfügen und bezeichnen,
  Miniatur an den Anfang ziehen, Rückgängig per Strg+Z, Löschen mit „Rückgängig“ im Hinweis,
  Speichern (14 Seiten) und Wiederöffnen der Kopie (Folge und Striche stimmen, nicht doppelt),
  Kopie in PDF.js mit Anmerkungen gerendert, Wiederherstellen nach Neuladen samt Seitenfolge
  und „Verwerfen“, Präsentationsfenster mit linierter Seite und Rückgängig

### Rückmeldung vom Surface (0.6.1, 01.12.2026)

- Karierte und linierte Seiten: gut erkennbar, nicht zu dunkel, einfach einzufügen
- Seitenmenü per Stift- und Finger-Langdruck an den Miniaturen, Verschieben und Menü auch auf
  eingefügten/bearbeiteten Seiten: funktioniert einwandfrei
- Versionsanzeige funktioniert (GitHub Pages braucht nach dem Push einige Minuten)
- **Kleine Formen nach dem Aufsetzen (o, a, e, 2, z) – geklärt, kein Fehler in Edge.** Verzerrt
  waren sie nur in **Firefox** (versehentlich dort getestet): Firefox liefert die ersten ca. 10 px
  eines Stiftstrichs nicht aus (Lücke 9,6–13,7 px, auch ohne Roh-Ereignisse; dasselbe Verhalten
  in Canva hat vermutlich dieselbe Ursache, falls im Firefox benutzt). In **Edge** (Zielbrowser) kommt die erste Bewegung nach 0–10 ms,
  0,6–1,3 px vom Aufsetzpunkt, bei 190–250 Punkten/s; kleine Buchstaben bleiben sauber.
  OneNote (native App) zum Vergleich ebenfalls sauber
- Nebenbefunde: `touch-action: pan-x pan-y` lässt auch in Edge den Stift die Seite verschieben
  ⇒ die Handballen-Sperre (`touch-action: none` bei Stiftnähe) ist nötig. Windows
  „Gedrückt halten zum Rechtsklicken“ spielt keine Rolle. Die Glättungsgrenze aus 0.6.1 bleibt
  (schadet nicht, hält sehr kleine Schleifen rund)
- Die Stift-Diagnose bleibt drin (Stifttest, `?pendebug=1`, `?touchaction=…`), falls das
  Schriftbild im Alltag auffällt. Inkpane immer in Edge öffnen bzw. als Edge-App installieren;
  seit 0.6.4 zeigt Inkpane in Firefox/Safari einen Hinweis unter der Werkzeugleiste

## Etappe 6 – Extras (abgeschlossen, 0.7.0)

- Laserpointer als Werkzeug (L) bzw. Seitentaste: Leuchtpunkt mit Nachleuchtspur (420 ms),
  folgt dem schwebenden Stift, eigener Canvas in Bedienansicht und Präsentationsfenster,
  Übertragung höchstens einmal pro Frame, nie gespeichert
- Präsentations-Zoom als Einpassmodus „Ausschnitt“: sichtbarer Bereich der Bedienansicht,
  Grundbild sofort aus dem Cache, sichtbarer Teil nach 140 ms scharf nachgerendert
- Einstellungen (Zahnrad, F1): Rückgängig-Schritte, Seitentaste (Radierer/Laser/ohne),
  Laserfarbe, „Mit Finger zeichnen“, Tastenkürzel-Übersicht
- Tastenkürzel: S/T/R/L/H, F5, F bzw. B/„.“ (auch aus dem Präsentationsfenster), A, F1
- Schließen und Beenden mit Dialog „Speichern / Nicht speichern / Abbrechen“ (auf Wunsch aus
  der Rückmeldung); Beenden schließt alle Tabs, die Präsentation und das App-Fenster
- Behoben: In der Liste „Nicht gespeicherte Änderungen“ war „Öffnen“ ausgegraut, wenn Inkpane
  keinen Datei-Handle hatte (PDF per Drag & Drop aus einer Quelle ohne Dateipfad, z. B.
  Download-Liste von Edge oder Mail-Anhang). Jetzt „Datei suchen …“ mit Dateidialog
- Werkzeugleiste passt auf 1368 px Breite (Datei-Knöpfe dort nur mit Symbol)
- Tests: Einstellungen, Seitentaste/Radierer-Ende, `fitRegion`/`visibleRegion`, Laserspur
  – insgesamt 114 Tests
- Im Browser geprüft: Laser in Bedienansicht und Präsentationsfenster (mit Spur), „Ausschnitt“
  bei 250 % Zoom und gescrollt (Bildmitte stimmt auf 0,001 überein, Detail-Canvas liegt
  richtig), F5/F/A/F1/S/L, Einstellungsdialog, Schließen mit Dialog und „Abbrechen“, Beenden
  mit „Nicht speichern“ (Zwischenspeicher verworfen, Fenster geschlossen), Finger zeichnet und
  zweiter Finger bricht ab, Wiederherstellungsliste ohne Handle zeigt „Datei suchen …“
- Gefunden und behoben: Der Dialog löste erst im `close`-Ereignis auf, das in einem verdeckten
  Fenster verzögert kommt → Knöpfe lösen direkt aus

### Rückmeldung vom Surface (0.7.0, 01.12.2026) und Nachbesserung 0.7.1

- Laserpointer funktioniert gut, mit und ohne Stift; die Spur zeigte aber einzelne Punkte und
  wirkte zackig → Spur aus allen Zwischenpunkten, geglättet, als eine sich verjüngende Fläche
- Zwei-Finger-Zoom im Modus „Ausschnitt“ gut; Präsentationsfenster auf dem zweiten Bildschirm
  ohne Probleme, Handhabung einwandfrei
- Radieren war sehr ruckelig (mehrere Bereiche schwer zu treffen) → Ursache: jeder Treffer
  zeichnete sofort die ganze Seite neu, oft mehrmals pro Bewegung. Jetzt einmal pro Frame und
  nur der betroffene Bereich (Testseite mit 666 Strichen: ca. 108 statt mehrfach 666 Striche
  je Bewegung)
- „Schließen“ steht jetzt zwischen „Speichern“ und „Seite“; „Inkpane beenden“ heißt „Alle
  Fenster schließen“; Symbole für Einfrieren (Schneeflocke) und Einstellungen (Zahnrad) neu
- Derzeit wird keine Presenter-Fernbedienung (Funk-Klicker) benutzt; Rückmeldung folgt, falls
  doch (keine Priorität). Die Tasten B und „.“ bleiben als Kürzel für Einfrieren erhalten

### Rückmeldung vom Surface (0.7.1, 01.12.2026)

- Radieren läuft einwandfrei und flüssig
- Neue Laserspur wesentlich besser
- Neue Symbole gut; die Pipette bekam daraufhin ebenfalls ein neues Symbol (0.7.2)
- Schreiben angenehm, sonst keine Auffälligkeiten

## Etappe 7 – Feinschliff (abgeschlossen, 0.8.0)

- **„Öffnen mit → Inkpane“:** `file_handlers` (`.pdf`) und `launch_handler` (`focus-existing`)
  im Manifest, `launchQueue` öffnet die Dateien als Tabs samt Datei-Handle (Speichern neben dem
  Original wie beim Dateidialog)
- **Scharfe Ausschnitte bei hohem Zoom** statt fester 16-MP-Grenze: Grundbild mit verringerter
  Auflösung, darüber der sichtbare Teil (+15 % Vorrat) in voller Pixeldichte, 140 ms nach dem
  letzten Scrollen/Zoomen, eigene Spur in der Render-Warteschlange (`pdf/detail.ts`)
- **Design:** helles Design durchgesehen (Werkzeugleiste, Zeichenleiste, Miniaturen,
  Seitenmenü, Einstellungen, leere Ansicht, Stifttest – keine Fehlfarben gefunden); neue
  Einstellung „Design“ (Wie Windows / Hell / Dunkel), Titelleiste folgt dem Design
- **Leistung großer PDFs** mit dem 320-Seiten-Testdokument nachgeprüft: 10 belegte Canvas mit
  zusammen ca. 8 MP bei offener Seitenleiste, Miniaturen nur für sichtbare Seiten
- Tests: Ausschnitt-Berechnung, „Öffnen mit“, Design-Einstellung – insgesamt 123 Tests
- Im Browser geprüft: 500 % Zoom (A4-Seite 3969 CSS-Pixel breit, Grundbild 0,87 statt
  1,75 Geräte-Pixel je CSS-Pixel), Ausschnitt deckungsgleich und nach dem Scrollen an neuer
  Stelle, Design Hell/Dunkel samt Neuladen. „Öffnen mit“ lässt sich nur in der installierten
  App prüfen (Manifest im Build kontrolliert)

### Rückmeldung vom Surface (0.8.0, 01.12.2026) und Nachbesserung 0.8.1

- Installation von GitHub Pages, „Öffnen mit“, zweite PDF als Tab, Speichern danach, Schärfe
  bei hohem Zoom und Design: alles fehlerfrei
- Präsentieren mit zweitem Bildschirm in anderem Format: einwandfrei, Text sauber und scharf;
  Einfrieren bleibt über Dokumentwechsel und Minimieren hinweg bestehen (so gewollt)
- Speichern (mehrere Fassungen, Kopien, bereits kommentierte PDFs): funktioniert sehr gut
- Miniaturen mit dem Finger ziehen samt Mitscrollen am Rand: funktioniert. Gleichzeitig mit
  einem zweiten Finger in der Leiste scrollen, während eine Miniatur gehalten wird, geht nicht
  (siehe „Bekannte Grenzen“; für weite Wege kommt „Seite kopieren/einfügen“ in Etappe 8)
- Pipette, Seitentaste (auch als Laser), „Mit Finger zeichnen“, „Alle Fenster schließen“: in
  Ordnung. Handballen-Sperre bisher gut, Live-Test im Unterricht folgt
- **Fehler:** Im installierten App-Fenster lagen Minimieren/Maximieren/Schließen von Windows über
  den Knöpfen rechts in der Werkzeugleiste (Window Controls Overlay) → 0.8.1: Die Leiste lässt
  rechts Platz für die Fensterknöpfe (`env(titlebar-area-*)`), der Schriftzug „Inkpane“ entfällt
  dort bei schmalen Fenstern (Logo und Version bleiben). Im Browser mit 1368 px und simulierten
  Fensterknöpfen geprüft: alles sichtbar, 76 px Luft
- Neue Wünsche: Seite kopieren und an anderer Stelle einfügen (→ Etappe 8, nur innerhalb eines
  Dokuments); Seitenzahlen „aktuell / letzte“ oben und durch Antippen zu einer Seite springen
  (Seitenfeld gibt es schon, wird in Etappe 8 auffälliger)
- 0.8.1 im App-Fenster: Fensterknöpfe verdecken nichts mehr. Optisch: Die Werkzeugleiste ist
  höher als der Streifen der Fensterknöpfe (nur Schönheitsfrage). Entschieden: so lassen
  (Window Controls Overlay bleibt, die Seiten behalten die volle Höhe)
- Vollbild: Edge fragt nicht nach „Automatischer Vollbildmodus“; das Präsentationsfenster füllt
  trotzdem den Bildschirm, echtes Vollbild per Klick ins Fenster – in Ordnung
- Zwei-Finger-Scrollen beim Ziehen einer Miniatur: bleibt so, sobald Kopieren/Einfügen da ist

## Etappe 8 – Bedienkomfort (abgeschlossen, 0.9.0)

- **Zuletzt geöffnet** (`save/recent.ts`, `app/recent-list.ts`): bis zu 10 Datei-Handles in der
  App-Datenbank, dieselbe Datei nur einmal (`isSameEntry`), Kopien markiert, einzeln entfernbar;
  verschwundene Dateien werden beim Öffnen gemeldet und entfernt. Kein Ordnerhinweis: Edge gibt
  Web-Apps keinen Pfad (SPEC angepasst)
- **Hinweis auf vorhandene Kopie** (`save/copies.ts`): Beim Speichern wird Original
  (`recoveryKey`) → Kopie (Handle, Datum) gemerkt; beim Öffnen des Originals Hinweis mit
  „Kopie öffnen“ / „Original zeigen“. Ist die Kopie schon offen, entfällt er
- **Seite kopieren/einfügen** (`InkDocument.copyPages`/`insertPages`): Kopie als fester Stand
  je Tab, Einfügen davor/dahinter als ein Schritt, mehrfach möglich
- **Springen:** Seitenfeld größer und umrandet, Strg+G, eingeblendete Seitenzahl (1,1 s)
- **Stift-Speicherplätze:** drei Plätze in `ToolSettings.presets` (lokal gemerkt), Antippen
  wählt, langes Drücken/Rechtsklick belegt
- **Präsentation:** Schwarz-/Weißbild (`blank`-Nachricht, Fläche über allem), Vorschaubild
  (`preview`: das Präsentationsfenster setzt nach Änderungen ein 320-px-WebP zusammen, höchstens
  alle 300 ms), eigene Seitendarstellung Normal/Dunkel
- **Lage der Zeichenleiste** oben/unten/links/rechts (`#app` jetzt Flex-Spalte; links/rechts
  liegt die Leiste in der Arbeitsfläche, Gruppen brechen zweispaltig um, Popover öffnen daneben)
- **Seiten dunkel:** CSS-Filter `invert(0.9) hue-rotate(180deg)` nur auf den Seitenbildern;
  Stiftstriche werden in umgerechneter Farbe gezeichnet (`ink/page-theme.ts`), damit der
  Low-Latency-Canvas keinen Filter bekommt; Textmarker hellen auf (`screen`)
- Tests: Kopieren/Einfügen mit Rückgängig, Speicherplätze, „Zuletzt geöffnet“ zusammenführen,
  Datum, neue Einstellungen, Popover-Lage, Ecke der Vorschau, dunkle Strichfarbe – insgesamt
  136 Tests
- Im Browser geprüft (1368 × 912): Öffnen über „Zuletzt geöffnet“ (auch nach Neuladen),
  Speicherplatz wählen und zeichnen, Seite 2 kopieren und hinter Seite 12 einfügen (Strich
  wandert mit, Seitenzahl 13 / 13), Seiten dunkel mit Leiste links (schwarzer Stift hell,
  Textmarker sichtbar), Speichern → Schließen → Original öffnen → Hinweis → „Kopie öffnen“,
  Präsentation in zweitem Tab: Vorschau (auch Dunkel und eingefroren mit Rahmen), Schwarz- und
  Weißbild mit „Wieder zeigen“, Leiste unten, Strg+G. Ziehen der Vorschau nur mit simulierten
  Ereignissen geprüft
- **Gefunden und behoben:** Hält ein anderes Fenster die alte Datenbank (Version 1) offen,
  wartete das Öffnen eines PDFs endlos auf die neue Version → Wartezeit höchstens 2,5 s, danach
  ohne Zwischenspeicher weiter. Schwarzer Speicherplatz war auf dunkler Leiste kaum zu sehen →
  Symbol in Textfarbe mit umrandetem Farbpunkt

### Rückmeldung vom Surface (0.9.0, 01.12.2026) und Nachbesserung 0.9.1

- Stift-Speicherplätze, Vorschau der Präsentation (in jede der vier Ecken unter den Leisten
  verschiebbar – so gewollt) und Seiten dunkel (Stift und Textmarker gut sichtbar): in Ordnung.
  Bilder dürfen im Dunkelmodus umgekehrt erscheinen, die Vorteile überwiegen
- **Hochkant überdeckten sich Knöpfe in der Werkzeugleiste**, v. a. beim Präsentieren → Datei-
  Knöpfe und Seitenmenü nur als Symbol (Seitenmenü neben der Seitenzahl); unter 1180 px Breite
  Zoom als Popover-Knopf, Präsentieren/Einfrieren nur als Symbol, etwas kleinere Knöpfe. Im
  Browser mit 912 px und simulierten Fensterknöpfen (146 px) geprüft: alles sichtbar, ca. 20 px
  Luft; quer (1368 px) wie bisher mit Zoom-Knöpfen in der Leiste
- **Karierte/linierte Seiten im Präsentationsfenster unscharf** (Text scharf) → Ursachen: Linien
  lagen zwischen Pixeln (auf zwei Pixelreihen verschmiert), und im „Ausschnitt“ wurden leere
  Seiten nie nachgeschärft. Jetzt Linien auf dem Pixelraster und scharfer Ausschnitt auch für
  leere Seiten (auch in der Bedienansicht bei hohem Zoom). Geprüft: kariert bei 300 % im
  „Ausschnitt“ mit gestochen scharfen Linien
- **Schwarzbild über die Presenter-Fernbedienung:** B und „.“ schalten jetzt standardmäßig das
  Schwarzbild (Einstellung „Tasten B und „.““: Schwarzbild / Einfrieren), W das Weißbild; F friert
  weiter ein. Geprüft aus Bedienansicht und Präsentationsfenster

### Rückmeldung vom Surface (0.9.1, 02.12.2026) und Nachbesserung 0.9.2

- Werkzeugleiste in verschiedenen Lagen gut platziert und erreichbar; eingefügte (karierte,
  linierte) Seiten scharf; „Zuletzt geöffnet“ auch nach Neustart einwandfrei; Hinweis auf
  vorhandene Kopie korrekt, Kopie öffnet zusätzlich zum Original als Tab; Kopieren/Einfügen
  mehrerer Seiten davor/dahinter auf verschiedenen Wegen gut
- **Unterricht:** Schreiben wunderbar, auch mit aufgelegtem Handballen bisher keine Störungen
- Zeichenleiste links/rechts war zweispaltig und nahm der Seite zu viel Breite → 0.9.2: eine
  Spalte, 48 px breit. Im Browser mit 1368 × 912 geprüft: links und rechts, Stift und Radierer,
  passt ohne Scrollen

## Etappe 9 – Formen und Vorlagen (abgeschlossen, 0.10.0)

Die ursprüngliche Etappe 9 „Formen und Objekte“ wurde am 02.12.2026 in vier Etappen geteilt
(9 Formen und Vorlagen, 10 Lasso, 11 Standardobjekte, 12 Bilder aus der Zwischenablage), damit
jede für sich auf dem Surface geprüft werden kann. Textfelder (getippter Text) sind als
optionales Vorhaben vermerkt; Handschrift auf den Objekten reicht vorerst.

- Entscheidungsnotiz `decisions/004-objekte.md`: Formen sind Striche mit Formangabe
  (`shape`), Objekte und Bilder werden später eine eigene Elementart
- **Werkzeug „Form“** (Taste G): Linie, Pfeil, Rechteck, Ellipse, Dreieck aufziehen; Umschalt
  bzw. Seitentaste rasten ein (Kreis, Quadrat, gleichseitiges Dreieck, 15°-Schritte); Füllung
  ein/aus für geschlossene Formen; Farbe und Stärke wie der Stift
- **Formerkennung:** Stift am Strichende 0,5 s stillhalten → Linie, Kreis/Ellipse, Rechteck
  (auch gedreht), Dreieck; kleine Striche bleiben Schrift; abschaltbar in den Einstellungen
- Formen ohne Glättung (scharfe Ecken); gefüllte Formen radiert man auch über die Fläche
- **Neue Vorlagen** im Seitenmenü: Lineatur Kl. 1–2 und Kl. 3–4, Millimeterpapier,
  Koordinatensystem I. Quadrant und vier Quadranten (zweispaltige Auswahl)
- Speichern: Formen als Ink-Anmerkung mit Erscheinungsbild (Füllung über `/GS1`),
  Datenformat Version 2 (Version 1 bleibt lesbar); Vorlagenlinien als Vektoren
- Tests für Erkennung, Aufziehen, Datenformat, Füllung im PDF und Vorlagen (163 Tests);
  im Browser geprüft: Formen aufziehen (gefüllt und ungefüllt), Erkennung eines wackligen
  Kreises und Dreiecks beim Stillhalten, ohne Stillhalten bleibt der Strich Freihand, alle
  Vorlagen einfügen

## Etappe 10 – Lasso-Auswahl (abgeschlossen, 0.11.0)

- **Werkzeug „Auswahl“** (Taste E): Schlinge ziehen (Striche mit mindestens der Hälfte ihrer
  Punkte darin) oder einen Strich antippen; Antippen ins Leere hebt die Auswahl auf
- Rahmen mit vier Eck-Anfassern und kleiner Leiste (Duplizieren, Farbe, Löschen)
- Verschieben (bleibt teilweise auf der Seite), gleichmäßig Skalieren an den Ecken (Strichstärke
  wächst mit), Duplizieren (4 mm versetzt, obenauf), Umfärben (Stift- bzw. Textmarkerfarben),
  Löschen (auch Entf/Rücktaste), Esc hebt die Auswahl auf
- Jede Aktion ist ein Schritt für Rückgängig; Verschieben und Skalieren erscheinen live im
  Präsentationsfenster und in den Miniaturen; Formen bleiben Formen, kein neues Datenformat
- Tests für Auswahl, Verschieben, Skalieren, Duplizieren, Umfärben und die Verlaufsschritte
  (182 Tests); im Browser (Produktionsbuild) geprüft: Schlinge um zwei Striche, Verschieben mit
  der Maus, Umfärben, Verkleinern an der Ecke, Duplizieren, Entf, dreimal Rückgängig

## Etappe 11 – Standardobjekte (abgeschlossen, 0.12.0)

- **Werkzeug „Objekt“** (Taste O) mit fünf Arten in der Zeichenleiste: Notizzettel (mit
  Eselsohr), Aufgabe (Kopf „Aufgabe“), Schreibfeld (umrandete Fläche), Gedankenblase (Wolke mit
  zwei Bläschen), Sprechblase (Spitze unten links). Antippen setzt das Objekt in Standardgröße
  mittig an die Stelle, Aufziehen bestimmt Lage und Größe (Vorschau beim Ziehen). Danach ist
  wieder Stift bzw. Textmarker gewählt – man schreibt gleich darauf
- Objekte sind eine eigene Elementart (`PageObject`, `ink/objects.ts`) mit gemeinsamer
  Zeichenreihenfolge: Ein neues Objekt deckt ältere Striche ab (auch Textmarker), neue Striche
  liegen auf ihm. Der Radierer lässt Objekte stehen und radiert nichts, was ein Objekt verdeckt
- Lasso: Objekte mit der Schlinge wählen (Ecken und Mitte überwiegend darin) oder antippen –
  Antippen wählt das Objekt **samt der Schrift darauf**; verschieben, skalieren, duplizieren,
  löschen und in fünf Farben umfärben (Gelb, Grün, Blau, Rosa, Weiß)
- Darstellung in Zeichenebene, Miniaturen, Präsentationsfenster und auf dunklen Seiten in
  derselben Reihenfolge (`ink/compose.ts`)
- Speichern: Quadrat-Anmerkung mit eigenem Erscheinungsbild je Objekt, in Zeichenreihenfolge
  zwischen den Strichen; Text „Aufgabe“ in Helvetica-Bold. Datenformat Version 3 (Liste
  `objects` je Seite); Version 1 und 2 bleiben lesbar
- Tests für Platzierung, Geometrie, Reihenfolge, Verlauf, Seiten kopieren, Lasso, Datenformat
  und PDF (195 Tests); im Browser (Produktionsbuild) geprüft: alle fünf Arten antippen bzw.
  aufziehen, darauf schreiben, Antippen mit dem Lasso (Objekt samt Schrift), Verschieben über
  ein anderes Objekt, Umfärben, Radierer auf Objekt und auf einer Abdeckung, Textmarker auf
  einem Objekt, Rückgängig, dunkle Seiten

## Etappe 12 – Bilder aus der Zwischenablage (abgeschlossen, 0.13.0)

- **Einfügen** mit Strg+V (`paste`-Ereignis, ohne Erlaubnis) oder dem Knopf „Bild einfügen“ in
  der Leiste des Werkzeugs „Objekt“ (Zwischenablage-API, Edge fragt einmal). Das Bild kommt
  mittig in den sichtbaren Teil der aktuellen Seite (96 dpi, höchstens 70 % der Seite) und ist
  danach mit dem Lasso gewählt; ohne Bild in der Zwischenablage erscheint ein Hinweis
- Aufbereitung: höchstens 2048 px an der längsten Kante, neu als PNG; große Bilder ohne
  Transparenz als JPEG, wenn kleiner
- Bilder sind Objekte der Art `image` mit Verweis auf ihre Bilddaten (`ink/images.ts`,
  Kennung = Hash der Daten, einmal je Fenster); Lasso, Rückgängig, Abdeckung, Seiten
  duplizieren, Miniaturen und dunkle Seiten funktionieren wie bei den Objekten. Keine Farbwahl
  für Bilder
- Präsentationsfenster: neue Nachricht `images` – jedes Bild wird nur einmal übertragen
- Speichern: Stempel-Anmerkung mit dem Bild als Erscheinungsbild (je Bild einmal in der Datei);
  beim erneuten Speichern werden die alten Bilder mit entfernt. Datenformat Version 4 (Bilddaten
  Base64 in `images`); der Zwischenspeicher sichert die Bilder als Blob
- Tests für Platzierung, Kennung, Base64, Lasso, Datenformat, Erscheinungsbild (auch gedrehte
  Seiten) und PDF (Stempel, ein Bild für zwei Anmerkungen, kein Wachsen beim erneuten
  Speichern, Bereinigen) – 209 Tests. Im Browser (Produktionsbuild) geprüft: Strg+V (simuliertes
  Einfügen-Ereignis) mit einem 640 × 400-Bild, Auswahl ohne Farbknopf, Verschieben, Skalieren
  samt Schrift darauf, Stift auf dem Bild, Antippen mit dem Lasso, Zwischenspeicher (Seite neu
  geladen, Bild wiederhergestellt), dunkle Seiten, Hinweis ohne Bild; Präsentationsfenster mit
  nachgestellten Nachrichten (`images` + `ink`) zeigt das Bild

## Etappe 13 – Ebenen und Koordinatensystem (abgeschlossen, 0.14.0)

- **Nach vorne / Nach hinten** (zwei Knöpfe in der Leiste der Lasso-Auswahl): `arrangeSelection`
  (`ink/selection.ts`) sucht das oberste bzw. unterste nicht gewählte Element, dessen
  umgebendes Rechteck ein gewähltes Element überschneidet, und legt die Auswahl direkt davor
  bzw. dahinter (Reihenfolge innerhalb der Auswahl bleibt). Liegt die Auswahl schon dort oder
  überschneidet nichts, ändert sich nichts. Die Auswahl bekommt neue `z`-Werte zwischen den
  Nachbarn (auch Kommazahlen); ist dort kein Platz (gleiches `z`, z. B. Teilstücke), wird die
  Seite neu durchnummeriert. Ein Schritt über `replaceStep`; Präsentation, Miniaturen und
  Speichern folgen der Liste ohne Änderung
- **Koordinaten I:** zwei Systeme übereinander (Seite ab 24 Kästchen Gitterhöhe, sonst eines);
  Ursprung je zwei Kästchen über bzw. neben der linken unteren Ecke seines Bereichs, x- und
  y-Achse enden samt Pfeilspitze zwei Kästchen vor dem Gitterrand bzw. dem anderen System.
  Gitter, Skalenstriche und „Koordinaten ±“ unverändert
- Tests für die Reihenfolge (vorne, hinten, nichts zu tun, Neunummerierung bei gleichem `z`,
  200 Wiederholungen, Knöpfe der Leiste) und die Vorlage (Hoch- und Querformat, Abstände,
  niedrige Seite) – 217 Tests. Im Browser (Entwicklungsserver) geprüft: Strich unter einem
  Notizzettel mit dem Lasso antippen, „Nach vorne“ (Strich liegt auf dem Zettel), „Nach
  hinten“ (wieder darunter), Miniatur folgt; Seite „Koordinaten I“ eingefügt, beide Systeme
  mit Abstand

## Etappe 14 – Seiten drehen und Radierergrößen (abgeschlossen, 0.15.0)

- **Seite drehen:** `PageSource` einer PDF-Seite hat eine optionale zusätzliche Drehung
  `rotation` (90, 180, 270; im Uhrzeigersinn, zur Drehung im PDF hinzu). `rotateSource` dreht
  um ±90°; leere Seiten tauschen stattdessen Breite und Höhe (Muster neu berechnet, so z. B.
  „Koordinaten I“ quer mit zwei Systemen übereinander). `sourceSize` und `sourceKey` kennen
  die Drehung, PDF.js rendert mit `viewRotation` (Drehung im PDF + `rotation`)
- `InkDocument.rotatePage(index, direction, size)`: neuer Stand für Herkunft und Elemente
  (`ink/rotate.ts`: Striche/Formen Punkt für Punkt, Objekte und Bilder nur die Mitte, dann auf
  die Seite geschoben), alter Stand für Rückgängig gemerkt – ein Schritt, meldet eine
  Strukturänderung. Die Seite behält ihre `id` (Verlauf, Präsentationsfenster), bekommt aber
  einen neuen Render-Schlüssel `pageKey` (Caches von Seitenansicht und Miniaturen)
- **Speichern:** Umrechnung für die Anmerkungen über den gedrehten Viewport; `applyPagePlan`
  setzt `/Rotate` = Drehung im PDF + `rotation` (auch für Duplikate mit anderer Drehung).
  **Festlegung:** Inkpane-Daten bleiben Version 4 – in der Kopie steckt die Drehung im PDF
  selbst, im Zwischenspeicher in der Seitenfolge (`rotation`)
- **Radierergrößen:** `eraserSize` in den Werkzeug-Einstellungen (`small` 5 px, `medium`
  10 px, `large` 24 px Radius, CSS-Pixel unter dem Stift); drei Knöpfe in der Zeichenleiste
  beim Radierer; Radierkreis und Radiergeste nutzen die gewählte Größe (auch Radierer-Ende
  und Seitentaste)
- Tests: Umrechnung (Punkte, Striche, Objekte am Rand), Seitenbeschreibung (Größe, Schlüssel,
  Einlesen), Drehen mit Rückgängig/Wiederholen und Verschieben, `/Rotate` in der Kopie
  (auch bei vorhandener Drehung und Duplikaten), Radierergrößen – 226 Tests. Im Browser
  (Entwicklungsserver) geprüft: PDF-Seite mit Strich nach rechts gedreht (Strich dreht mit,
  Miniatur folgt), „Koordinaten I“ im Querformat eingefügt und nach links ins Hochformat
  gedreht, großer Radierer mit passendem Kreis

## 0.15.1 – Objekte und Bilder drehen mit (Korrektur nach der Prüfung, 07.12.2026, auf dem Surface geprüft)

- Rückmeldung vom Surface: Auf einer karierten Seite mit eingefügten Bildern (Aufgabentext,
  Zettel) und Schrift darauf stand die Schrift nach dem Drehen auf dem Kopf, die Bilder nicht;
  Bild und Schrift ließen sich danach kaum trennen. Entscheidung: alles dreht mit
  (`docs/decisions/005-objekte-drehen.md`)
- `PageObject.rotation` (90/180/270), `objectFrame` (aufrechter Rahmen + Matrix);
  `drawObject` transformiert das Canvas, `objectToAnnotation`/`imageToAnnotation` nehmen
  `toPdf` × Rahmenmatrix. `rotateElements` dreht das Rechteck exakt (kein Verschieben auf die
  Seite mehr nötig). Datenformat Version 5
- Tests: Drehung von Objekten (auch viermal bzw. hin und zurück), Rahmen, Bild in der Kopie,
  Version 5 lesen/schreiben – 228 Tests. Im Browser geprüft: Bild mit Unterstreichung und
  Aufgabe mit Strich auf 180° und 270° gedreht (alles passt zusammen), gedrehtes Bild mit dem
  Lasso gewählt und skaliert

## Etappe 15 – Lineal und Geodreieck (abgeschlossen, 0.16.0)

- **Geometrie** (`ink/ruler.ts`, ohne DOM, getestet): Lage `RulerPose` (Art, Drehpunkt in
  PDF-Punkten der Seite, Winkel im Uhrzeigersinn). Lineal 17 × 2,5 cm (bis 0.16.0: 3,5 cm), Drehpunkt in der Mitte;
  Geodreieck mit 16 cm langer Kante und 8 cm Höhe, Drehpunkt im Nullpunkt der Skalen.
  `guideEdgeAt` sucht die Kante zum Aufsetzpunkt (auf dem Hilfsmittel: nächste Kante; außen:
  höchstens `EDGE_SNAP_PX` = 22 CSS-Pixel entfernt und nicht neben ihrem Ende),
  `projectToEdge` legt Punkte auf die Kante (um die halbe Strichbreite nach außen, nicht über
  die Enden hinaus), `movedPose` verschiebt (ein Finger) bzw. dreht um die Fingermitte (zwei
  Finger, `snapAngle` rastet bis 2,5° vor 0°, 45°, 90° … ein)
- **Grafik** (`ink/ruler-graphic.ts`): ein SVG mit `viewBox` in PDF-Punkten, gesetzt per CSS
  (`translate`/`rotate`) – scharf bei jedem Zoom; Striche mit `non-scaling-stroke`, unter
  3,5 px/mm ohne Millimeter- und 1°-Striche, unter 1,4 px/mm ohne Zahlen. Dieselbe Grafik im
  Präsentationsfenster
- **Bedienansicht** (`ink/ruler-overlay.ts`, je Tab): Die Grafik hängt im Platzhalter ihrer Seite
  (scrollt und zoomt so mit, auch während der Zoom-Geste), `z-index` 2 über Seite und
  Nachbarseiten. Nur die Fläche nimmt Zeiger an: Finger und Maus bewegen (Pointer Capture,
  `touch-action: none`), der Stift geht durch zu `PenInput` (seit 0.16.2 außer beim
  Hand-Werkzeug: dann bewegt auch er es). Ein zweiter Finger neben dem
  Hilfsmittel wird in der Capture-Phase abgefangen (auch `touchstart`, damit die
  Zwei-Finger-Zoom-Geste der Seitenansicht nicht anspringt). Eingeblendet kommt es mittig in
  den sichtbaren Teil der aktuellen Seite (an der alten Stelle, wenn es dieselbe Seite ist)
- **Zeichnen:** `PenInput.setGuides`; beim Aufsetzen von Stift bzw. Textmarker fragt
  `startPageGesture` nach einer Kante und legt danach jeden Punkt mit `projectToEdge` darauf;
  keine Formerkennung für diesen Strich. Formen, Lasso, Radierer und Objekte unverändert
- **Zustand** (`ink/ruler-state.ts`): ein/aus (für alle Tabs, nicht gemerkt), Art und
  „im Präsentationsfenster“ (gemerkt unter `inkpane.ruler`). Knopf in der Zeichenleiste:
  Antippen ein/aus, langes Drücken bzw. Rechtsklick öffnet die Auswahl
- **Präsentationsfenster:** Nachricht `ruler` (Dokument, Seiten-ID, Lage oder `null`),
  höchstens einmal pro Frame; eingefroren wird nichts übertragen. Gezeigt wird es nur, wenn es
  auf der gezeigten Seite liegt
- Tests: Umrechnung, Treffer auf Lineal/Geodreieck, Kantensuche (auch gedreht und schräge
  Kanten), Projektion, Einrasten, Verschieben/Drehen um die Fingermitte, Wechsel der Art,
  Einstellungen – 244 Tests. Im Browser (Vorschau-Build) geprüft: Strich mit Zittern nahe der
  Kante wird gerade an der Kante, weiter weg bleibt er frei; Drehen mit zwei (simulierten)
  Fingern, der zweite neben dem Lineal (Gradanzeige, rastet bei 45° ein); Geodreieck über das
  Menü; Präsentationsfenster zeigt und entfernt es
- **Prüfung auf dem Surface (08.12.2026):** Strichsetzung an der Kante, Durchsichtigkeit,
  Beschriftung, Handballen, Drehen und Präsentationsfenster in Ordnung. Wünsche daraus
  (umgesetzt in 0.16.1): Lineal 1 cm schmaler; Geodreieck nach dem im Unterricht verwendeten
  Schul-Geodreieck (Vorlage als Bild, Winkel und Strecken ab dem Nullpunkt daraus vermessen;
  im Browser deckungsgleich über die Vorlage gelegt)
- **Korrekturen in 0.16.2:** Wechsel der Art im ausgeblendeten Zustand erscheint sofort; mit
  dem Hand-Werkzeug bewegt der Stift das Hilfsmittel. 0.16.1 und 0.16.2 auf dem Surface
  geprüft (08.12.2026)

## Etappe 16 – Leeres Dokument (abgeschlossen, 0.17.0)

- **Anlegen** (`Workspace.newDocument`): Dialog `app/new-document-dialog.ts` (Format A4 hoch,
  A4 quer, 16:9 = 960 × 540 pt; Vorlage aus `BLANK_BACKGROUNDS`; letzte Wahl unter
  `localStorage` `inkpane.newDocument`). Name „Unbenannt N.pdf“ mit der kleinsten Nummer, die
  weder ein offener Tab noch ein Eintrag im Zwischenspeicher trägt (im Tab ohne „.pdf“)
- **Grundlage** (`pdf/new-document.ts`): `blankPdfBytes` schreibt eine Mini-PDF (eine leere
  Seite, ca. 500 Bytes, korrekte xref) mit zufälliger /ID – PDF.js bildet daraus den
  Fingerabdruck, also hat jedes neue Dokument einen eigenen Zwischenspeicher-Schlüssel. Die
  Seitenfolge ist `DocumentSource.created.plan` (eine leere Seite mit Vorlage); sie gilt als
  „Stand der Datei“ (`DocumentPersistence.identityPlan`, „Verwerfen“). Beim Speichern entfernt
  `applyPagePlan` die Grundlage-Seite wie eine gelöschte Seite
- **Speichern:** `resolveTarget` schlägt „<Name>.pdf“ im Ordner Dokumente vor, ohne
  Original-Prüfung; nach dem ersten Speichern `PdfDocument.rename` auf den Dateinamen,
  `rememberRecent` (als Inkpane-Datei) statt der Zuordnung Original → Kopie. Danach schreibt
  Strg+S direkt in die Datei. Öffnet man die gespeicherte Datei erneut, während der Tab offen
  ist, wird der Tab gezeigt (`findOpen` vergleicht mit dem Ziel)
- **Zwischenspeicher:** Eintrag zusätzlich mit `created` (Grundlage als `File`, ursprünglicher
  Name, Seitenfolge beim Anlegen) und `target` (Datei-Handle nach dem ersten Speichern).
  „Öffnen“ in der leeren Ansicht öffnet die Grundlage ohne Dateidialog; `restore` übernimmt
  Ziel und Namen. `recoveryKey` wird beim Öffnen festgelegt (der Name kann sich ändern)
- Tests: Mini-PDF (xref, /ID, Größe), Formate, Speichern ohne Grundlage-Seite, Nummerierung,
  Dateiname, gemerkte Wahl – 250 Tests. Im Browser (Vorschau-Build) geprüft: Dialog, A4 quer mit
  „Koordinaten I“, Zeichnen, Zwischenspeicher, Neuladen und Wiederherstellen über die
  Startseite, Speichern (Dialog per Stub mit einer Datei im privaten Speicher des Browsers):
  Vorschlag „Unbenannt 1.pdf“, Tab heißt danach wie die Datei, zweites Speichern ohne Dialog;
  die gespeicherte Datei geöffnet: eine Seite (A4 quer, Muster), Strich bearbeitbar

## Etappe 17 – Kopieren, Einfügen, Bild aus Datei (abgeschlossen, 0.18.0)

- **Kopieren/Ausschneiden/Einfügen** der Lasso-Auswahl über Seiten und Tabs: Strg+C/X/V, Knöpfe
  „Kopieren“ und „Ausschneiden“ in der Auswahl-Leiste, „Einfügen“ in der Zeichenleiste
  (Werkzeuge „Auswahl“ und „Objekt“). Eingefügt wird mittig im sichtbaren Teil der aktuellen
  Seite, Größe wie das Original (nur verkleinert, wenn größer als die Seite, z. B. A4 hoch →
  16:9), ein Schritt für Rückgängig, danach gewählt
- **Zuletzt Kopiertes** (`ink/element-clipboard.ts`): Speicher je Fenster plus Kennung in der
  Windows-Zwischenablage. Die Kennung kommt als HTML über das Kopieren-Ereignis
  (`execCommand('copy')`) – das braucht keine Erlaubnis; die Async Clipboard API wird nur für das
  Bild selbst benutzt. Bei genau einem Bild: PNG in voller Auflösung plus eigenes Format; Strg+V
  sieht das eigene Format nicht und erkennt das Bild an seinen Bildpunkten
- **Bilder einzeln:** Antippen mit dem Lasso wählt nur das Bild; **Bildmenü** „Bild kopieren“ per
  Rechtsklick bzw. langem Drücken (Stift, Finger) ohne Werkzeugwechsel
- **Bild aus Datei:** Knopf in der Leiste „Objekt“ und Ziehen aus dem Explorer (an die Stelle
  des Loslassens; der Hinweis beim Ziehen lässt die Seite sichtbar)
- Tests: Kennung, Wahl beim Einfügen (Kennung, fremdes Bild, Neustart, Bildvergleich, nicht
  geschriebene Kennung), Bildvergleich mit Toleranz, Platzierung (Mitte, Rand, Verkleinern,
  gedrehtes Bild), Antippen von Bildern, Bild unter einem Notizzettel, Bilddateien – 267 Tests.
  Im Browser (Entwicklungsserver, Bereich von Claude) geprüft: Antippen wählt nur das Bild,
  Schlinge samt Strich; echtes Strg+C schreibt die Kennung (Kopieren-Ereignis, `execCommand`
  liefert true); Einfügen im zweiten Tab (A4 quer) mit genau diesem HTML; Bildmenü per
  Rechtsklick (daneben Seitenmenü) und per langem Stiftdruck (kurzes Tippen zeichnet);
  „Bild kopieren“ und „Kopieren“ eines verkleinerten Bilds, dann Einfügen desselben Bilds
  (kommt verkleinert) bzw. eines anderen (neues Bild); WebP aus dem Explorer gezogen (mittig an
  der Stelle); Strg+X und Knopf „Einfügen“. **Nicht prüfbar** im Bereich von Claude: Die Async
  Clipboard API ist dort gesperrt (Bild in die Windows-Zwischenablage, Lesen beim Knopf
  „Einfügen“), und echtes Strg+V löst dort kein Einfügen-Ereignis aus – das gehört auf das Surface

## Etappe 18 – Zirkel (abgeschlossen, 0.19.0)

- Bedienung am 08.12.2026 abgestimmt: kein Kreuz am Mittelpunkt, Radius zusätzlich als Zahl im
  Menü, Spitze rastet auf Strichenden und Ecken ein (nicht auf Gitterpunkte)
- **Zirkel** als drittes Hilfsmittel im Knopf von Lineal und Geodreieck: verschieben mit Finger
  bzw. Maus, Radius an der Mine ziehen (halbe Millimeter, Anzeige in cm) oder im Menü eingeben;
  Stift bzw. Textmarker auf dem Zirkel oder an der Mine zeichnet einen Bogen um die Spitze, der
  der Stiftdrehung folgt (höchstens ein voller Kreis), mit Gradanzeige
- Umsetzung: `ink/compass.ts` (Geometrie, Rastpunkte, `ArcTracker`), Erweiterung von
  `RulerPose` um den Radius, Grafik in `RulerGraphic`, Gesten in `RulerOverlay`, Bögen in
  `PenInput`; das Präsentationsfenster zeigt den Zirkel über die bestehende Nachricht `ruler`
- Tests: Radius (Rasten, Anzeige, Eingabe), Teile des Zirkels, Rastpunkte, Bogen (Vierteldrehung,
  voller Kreis, Gegenrichtung, Stift über der Spitze), Einstellungen, Wechsel Lineal ↔ Zirkel –
  282 Tests. Im Browser (Entwicklungsserver, Bereich von Claude) mit der Maus geprüft: Zirkel im
  Menü wählen, Radius an der Mine ziehen (gemerkt als 55 mm), Bogen mit dem Stift-Werkzeug ab der
  Mine (liegt genau auf dem Kreis, Zirkel dreht mit, Rückgängig aktiv), Spitze rastet auf das
  Bogenende, Radius „3,5“ im Menü. **Nicht prüfbar** dort: Surface Pen und Finger (Druck,
  Handballen, Gradanzeige beim echten Zeichnen), Präsentationsfenster auf dem zweiten Bildschirm

### Korrekturen in 0.19.1 (Prüfung vom 08.12.2026)

- Rückmeldung: Mit Finger und Maus ließ sich kein Kreis ziehen (an der Mine sprang nur der
  Radius), die Spitze rastete nicht am Gitter der Vorlage ein, und beim Verschieben bewegte sich
  manchmal die Ansicht
- Ursachen: Finger und Maus konnten nur verschieben bzw. den Radius ändern; Spitze und Schenkel
  waren bei kleinem Zoom nur wenige Pixel breit, daneben scrollte der Finger die Seite; das
  Einrasten kannte nur Strichenden und Ecken
- Behoben: Griff drehen zeichnet; an der Mine entscheidet die erste Bewegung (radial = Radius,
  seitlich = Bogen); unsichtbarer Fangbereich von 18 px um alle Teile; Einrasten auch auf
  Gitterpunkte (Kariert, Millimeterpapier, Koordinatensysteme). Im Browser mit der Maus
  geprüft (voller Kreis am Griff, Radius 35 → 49,5 mm radial, Bogen 120° seitlich, Greifen
  12 px neben der Spitze ohne Scrollen, Einrasten am Kästchengitter); 286 Tests

## Nächste Schritte

1. ~~Prüfung von 0.9.2 auf dem Surface~~ erledigt (02.12.2026)
2. ~~Prüfung von 0.10.0, 0.11.0 und 0.12.0 auf dem Surface~~ erledigt (03.12.2026)
3. ~~Etappe 10 – Lasso-Auswahl~~ erledigt (0.11.0)
4. ~~Etappe 11 – Standardobjekte~~ erledigt (0.12.0)
5. ~~Etappe 12 – Bilder aus der Zwischenablage~~ erledigt (0.13.0), auf dem Surface geprüft
   (03.12.2026); Korrekturen in 0.13.1 (Knopf „Bild einfügen“, Ansicht beim Radieren),
   Restpunkte siehe „Noch zu prüfen“
6. ~~**Etappe 13 – Ebenen und Koordinatensystem**~~ erledigt (0.14.0), Prüfung auf dem Surface
   steht aus (siehe „Noch zu prüfen“). Ursprünglicher Wunsch (Prüfrunde 03.12.2026):
   - **Ebenen-Reihenfolge mit dem Lasso:** Auswahl „Nach vorne“ bzw. „Nach hinten“ schicken
     (Objekte und Striche). Es genügt, nur die Elemente zu berücksichtigen, die die Auswahl
     überschneiden, und die Auswahl direkt vor bzw. hinter diese zu legen; ein Schritt für
     Rückgängig
   - **Vorlage „Koordinatensystem I. Quadrant“:** zwei getrennte Koordinatensysteme
     übereinander auf einer Seite statt eines mit sehr langer y-Achse. Achsen samt Pfeilspitzen
     enden mindestens zwei Kästchen (1 cm) vor dem Seitenrand, damit Platz für die Beschriftung
     bleibt
7. ~~**Etappe 14 – Seiten drehen und Radierergrößen**~~ erledigt (0.15.0), Korrekturen in
   0.15.1, auf dem Surface geprüft (07./08.12.2026)
8. ~~**Etappe 15 – Lineal und Geodreieck**~~ erledigt (0.16.0), auf dem Surface geprüft
   (08.12.2026); Geodreieck nach Vorlage und schmaleres Lineal in 0.16.1, Korrekturen in
   0.16.2, beides geprüft (08.12.2026)
9. ~~**Etappe 16 – Leeres Dokument**~~ erledigt (0.17.0), auf dem Surface geprüft (08.12.2026)
10. ~~**Etappe 17 – Kopieren, Einfügen, Bild aus Datei**~~ erledigt (0.18.0), **Prüfung auf dem
    Surface steht aus** (siehe „Noch zu prüfen“)
11. ~~**Etappe 18 – Zirkel**~~ erledigt (0.19.0), **Prüfung auf dem Surface steht aus**
    (zusammen mit 0.18.0/0.18.1, siehe „Noch zu prüfen“)
12. Optional, nur bei Bedarf: **Textfelder** (getippter Text); ebenfalls offen: ein Bild der
    ganzen Auswahl zusätzlich in die Zwischenablage (für Word)

## Bekannte Grenzen / später

- Neues Dokument: kein Tastenkürzel (Strg+N öffnet in Edge ein neues Fenster und lässt sich
  nicht abfangen). Ein gespeichertes neues Dokument wird nach einem Neustart über „Zuletzt
  geöffnet“ wieder geöffnet und ist dann eine normale Inkpane-Datei. Ohne File System Access API
  (nicht Edge) wird „Unbenannt 1.pdf“ heruntergeladen

- Formen: Teilweise radiert werden sie gewöhnliche Striche (eine Füllung verschwindet dann ganz);
  eine erkannte Form lässt sich bis zum Loslassen nicht mehr anpassen (Größe/Lage danach mit dem
  Lasso). Die Formerkennung kennt keine Pfeile und keine Vielecke mit mehr als vier
  Ecken. Die Vorlagen-Koordinatensysteme haben keine Zahlen an den Achsen

- Objekte: Verschieben ändert die Zeichenreihenfolge nicht; dafür gibt es seit 0.14.0 „Nach
  vorne/hinten“ im Lasso (berücksichtigt nur, was die Auswahl überschneidet; „überschneiden“
  heißt: die umgebenden Rechtecke berühren sich). Die Spitze der Sprechblase zeigt immer nach
  unten links, die Bläschen der Gedankenblase ebenso. Der Radierer entfernt keine Objekte
  (dafür Lasso → Löschen). Ein Textmarker-Strich über einem Objekt, der neben das Objekt auf die
  Seite ragt, mischt sich dort nicht ganz so wie sonst mit dem Text (etwas heller). Kein
  getippter Text in Objekten

- Lasso: Die Auswahl gilt nur auf einer Seite (nicht über Seitengrenzen, kein Ziehen auf eine
  andere Seite – dafür Kopieren/Ausschneiden und Einfügen); Finger verschieben die Auswahl nur mit
  „Mit Finger zeichnen“; kein Drehen

- Kopieren/Einfügen (seit 0.18.0): Der Speicher der Auswahl gilt je Fenster und bis zum
  Neustart; zwischen zwei Inkpane-Fenstern geht nur ein einzelnes Bild (über die
  Zwischenablage). Eine kopierte Auswahl aus Strichen erscheint in Word nur als Text
  „Inkpane-Auswahl“ (kein Bild der Auswahl). Ein Bild, das man in einem anderen Programm
  kopiert und das genau dieselben Bildpunkte hat wie das zuletzt in Inkpane kopierte, wird als
  das Inkpane-Bild eingefügt (in dessen Größe) – gewollt, es ist dasselbe Bild. Langes Drücken
  mit dem Stift auf ein Bild: Wer den Stift zum Schreiben aufsetzt und 0,45 s ruhig hält, bekommt
  das Menü statt eines Punkts

- Lineal/Geodreieck: liegt auf einer Seite (über den Rand ragen geht, ein Strich bleibt aber auf
  der Seite, auf der er beginnt); Drehen nur mit zwei Fingern (nicht mit Maus oder Stift); beim
  Umblättern wandert es nicht mit – aus- und wieder eingeblendet kommt es auf die aktuelle
  Seite. Formen (Werkzeug „Form“) richten sich nicht am Lineal aus. Das Vorschaubild der
  Präsentation zeigt es nicht

- Bilder: Kein Drehen und kein Zuschneiden; skaliert wird nur gleichmäßig. In der Kopie
  steht jedes Bild zweimal (als Bild im PDF und in den Inkpane-Daten zum Wiederöffnen). Der
  Bildspeicher eines Fensters gibt Bilder bis zum Schließen nicht frei (Rückgängig). Der Knopf
  „Einfügen“ braucht die Erlaubnis für die Zwischenablage; Strg+V nicht

- Bei sehr hohem Zoom hat das Grundbild einer Seite weniger Auflösung; scharf wird der
  sichtbare Ausschnitt erst ca. 0,15 s nach dem Scrollen (beim schnellen Scrollen kurz weicher).
  Die Zeichenebene bleibt auf 16 MP begrenzt (Striche dann etwas weicher)
- „Öffnen mit“ funktioniert nur in der installierten App, nicht im normalen Browser-Tab
- Miniatur ziehen und gleichzeitig mit einem zweiten Finger in der Seitenleiste scrollen geht
  nicht; die Leiste scrollt nur, wenn die Miniatur an den oberen bzw. unteren Rand gezogen wird
- „Breite einpassen“ richtet sich nach der breitesten Seite des Dokuments
- Passwortgeschützte PDFs werden mit Hinweis abgelehnt
- Messungen im ausgeblendeten Browser-Bereich von Claude sind unbrauchbar: Dort feuert
  `requestAnimationFrame` nur einmal pro Sekunde, und PDF.js wartet darauf (ca. 1 s pro Seite)

- Speichern: Überlappende Textmarker-Striche dunkeln in anderen Programmen leicht nach (jede
  Anmerkung ist für sich halbtransparent); in Inkpane nicht
- Speichern: Das Ziel der Kopie gilt nur für die Sitzung; nach einem Neustart fragt der Dialog
  wieder (Edge bietet dann das Ersetzen an). Ein Hinweis „Es gibt schon eine Kopie mit
  Zeichnungen – diese öffnen?“ beim Öffnen des Originals wäre möglich (Handle merken)
- Verschlüsselte PDFs (ohne Passwort zu öffnen, aber mit Rechtebeschränkung) lassen sich nicht
  als Kopie speichern
- Seiten: Eine Radiergeste oder ein Strich, der gerade läuft, während per Tastatur eine
  Seitenoperation rückgängig gemacht wird, kann auf der falschen Seite landen (sehr selten)
- Seiten: Beim Duplizieren werden Formularfelder und Kommentar-Popups nicht mitkopiert
- Eine Radiergeste wirkt nur auf der Seite, auf der sie beginnt
- Präsentation „Breite“ zeigt nur die aktuelle Seite (beim Scrollen über eine Seitengrenze
  springt sie zur nächsten statt fließend weiterzulaufen)
- Der Zoom der Bedienansicht wird nur im Modus „Ausschnitt“ übertragen (dort auch während der
  Zwei-Finger-Geste; das ist nur simuliert geprüft)
- „Ausschnitt“ zeigt nur die aktuelle Seite; ragt der sichtbare Bereich in die Nachbarseite,
  erscheint dort Randfarbe. Bei sehr hohem Zoom ist die Zeichenebene auf 16 MP begrenzt
  (Striche dann etwas weicher)
- Laserpointer: Mit „Mit Finger zeichnen“ und Werkzeug Laser zeigt auch der Finger den Laser
- „Alle Fenster schließen“ schließt das Inkpane-Fenster nur in der installierten App bzw. in einem von
  Inkpane geöffneten Fenster; ein normaler Browser-Tab bleibt (mit Hinweis) offen
- Dunkle Seiten: Bilder in der Seite erscheinen ebenfalls umgekehrt (Farbton bleibt; so gewollt); Miniaturen
  werden als Ganzes gefiltert (Textmarker dort dunkler als in der Ansicht)
- „Zuletzt geöffnet“ und der Hinweis auf eine Kopie gehen nur mit Datei-Handle (Dateidialog,
  Drag & Drop aus dem Explorer, „Öffnen mit“); die Liste zeigt keinen Ordner
- Kopierte Seiten gelten nur im selben Dokument und nur bis zum Schließen des Tabs
- Die Vorschau der Präsentation deckt die Ecke der Seitenansicht ab (dort lässt sich nicht
  zeichnen) – in eine andere Ecke ziehen oder in den Einstellungen ausschalten

## Noch zu prüfen

Nur noch offene Punkte (Stand 08.12.2026). Erledigte Prüfungen stehen in den Abschnitten der
Etappen und in der Git-Historie dieser Datei.

**0.18.0 (Etappe 17) auf dem Surface**

- [ ] Schlinge um Striche und ein Objekt, Strg+C, andere Seite, Strg+V: mittig, gleiche Größe, gewählt
- [ ] Dasselbe in einen anderen Tab; Strg+X und Rückgängig
- [ ] Nach dem Kopieren in Inkpane ein Bildschirmfoto (Win+Umschalt+S) machen, Strg+V: das Foto kommt
- [ ] Ohne Tastatur: „Kopieren“ in der Auswahl-Leiste, „Einfügen“ in der Zeichenleiste (Edge fragt einmal)
- [ ] Bild mit Notizen: Lasso antippen wählt nur das Bild; „Kopieren“, in Word bzw. PowerPoint
  einfügen (volle Auflösung, ohne Notizen); in Inkpane Strg+V: Bild in seiner Größe
- [ ] Dasselbe mit einer gespeicherten und wieder geöffneten Datei
- [ ] Bildmenü: Rechtsklick mit der Maus, langes Drücken mit dem Stift (Stift-Werkzeug) und mit
  dem Finger; daneben weiter Seitenmenü bzw. normales Zeichnen
- [ ] Knopf „Bild aus Datei“ (PNG, JPG); Bilddatei aus dem Explorer auf eine Seite ziehen

**0.18.1 auf dem Surface** (quer und hochkant, im Browser und als installierte App)

- [ ] Zeichenleiste oben: alle Knöpfe sichtbar, nichts überlappt, Höhe bleibt beim Werkzeugwechsel
- [ ] Zeichenleiste unten, links und rechts (Einstellungen): ebenso
- [ ] Obere Leiste: nichts unter den Fensterknöpfen; „Kopieren“ grau ohne Auswahl, aktiv mit Auswahl

**0.19.1 auf dem Surface**

- [ ] Mit dem Finger am Griff einen vollen Kreis ziehen; an der Mine seitlich (Bogen) und
  radial (Radius) ziehen
- [ ] Spitze auf Kästchen-, Millimeter- und Koordinaten-Gitter ziehen: rastet ein
- [ ] Zirkel bei kleinem Zoom an Spitze und Schenkeln greifen: die Ansicht bleibt stehen

**0.19.0 (Etappe 18) auf dem Surface**

- [ ] Zirkel im Menü des Lineal-Knopfs wählen; mit dem Finger verschieben, Handballen beim
  Schreiben bewegt ihn nicht
- [ ] Radius an der Mine mit dem Finger ziehen (Anzeige „r = … cm“, halbe Millimeter) und im
  Menü eingeben; nach einem Neustart gemerkt
- [ ] Bogen mit dem Stift ab der Mine: liegt genau auf dem Kreis, Druck wirkt, Gradanzeige,
  voller Kreis endet bei 360°; Textmarker ebenso; Rückgängig, Radieren, Lasso, Speichern
- [ ] Spitze auf eine Ecke eines Dreiecks bzw. ein Strichende ziehen: rastet ein
  (Mittelsenkrechte konstruieren)
- [ ] Im Präsentationsfenster zeigen bzw. nicht zeigen; Zirkel dreht dort beim Zeichnen mit
- [ ] Mit dem Hand-Werkzeug verschiebt auch der Stift den Zirkel

**0.13.0 (Etappe 12) auf dem Surface**

- [ ] Kopie mit eingefügtem Bild in Edge/Acrobat öffnen: Bild sichtbar

**Nur falls eine Presenter-Fernbedienung benutzt wird**

- [ ] Blättern und Schwarzbild (B bzw. „.“) mit der Fernbedienung

**Nur bei Bedarf**

- Falls das Zoomen nach dem Zeichnen wieder ruckelt: mit `?lowlatency=0` vergleichen; weitere
  mögliche Ursache ist der nicht-passive `touchmove`-Listener des Zwei-Finger-Zooms (die erste
  Fingerbewegung wartet auf den Main-Thread)
