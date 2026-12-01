# Inkpane – Roadmap

Stand: 01.12.2026

| # | Etappe | Status |
|---|--------|--------|
| 0 | Gerüst | ✅ abgeschlossen (30.11.2026) |
| 1 | Anzeigen | ✅ abgeschlossen (30.11.2026) |
| 2 | Zeichnen | ✅ abgeschlossen (30.11.2026) |
| 3 | Präsentieren | ✅ abgeschlossen (01.12.2026), Prüfung auf Surface und Smartboard steht aus |
| 4 | Speichern | ✅ abgeschlossen (01.12.2026), Prüfung auf dem Surface steht aus |
| 5 | Seiten | ✅ abgeschlossen (01.12.2026), Prüfung auf dem Surface steht aus |
| 6 | Extras | ⏳ als Nächstes |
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
- **Offen: kleine Formen direkt nach dem Aufsetzen** (o, a, e, 2, z) werden auch in 0.6.1 zu
  einem krummen Strich reduziert. Die Begrenzung der Glättung (0.6.1) hat das nicht behoben ⇒
  vermutlich fehlen nach dem Aufsetzen Messpunkte (Windows/Edge liefern Bewegungen erst nach
  einer Mindeststrecke oder -zeit). Eingrenzen mit der Stift-Diagnose (0.6.2):
  1. Stifttest (dort keine Glättung, Scrollen immer gesperrt): kleines o schreiben. Ist es dort
     auch verzerrt und „erste Bewegung“ zeigt einen Sprung von mehreren Pixeln ⇒ Ursache liegt
     vor Inkpane (Windows-Einstellungen „Stift & Windows Ink“ prüfen, z. B. Gedrückthalten für
     Rechtsklick)
  2. Seitenansicht mit `?pendebug=1`: Werte und `touch-action` beim Aufsetzen vergleichen
  3. Seitenansicht mit `?pendebug=1&touchaction=none`: Verschwindet das Problem, greift die
     Handballen-Sperre zu spät
- **Messergebnis (0.6.2, Surface):** Im Stifttest und in der Seitenansicht fehlen bei fast jedem
  Strich die ersten ca. 10 px Bewegung (9,7–11,5 px, erste Bewegung nach 0–94 ms, auch die
  Roh-Ereignisse enthalten nichts dazwischen). Canva zeigt dasselbe ⇒ Ursache liegt in
  Windows/Edge, nicht in Inkpane. Fehlende Punkte lassen sich nicht rekonstruieren
- **Windows „Gedrückt halten zum Rechtsklicken“ abgeschaltet:** Lücke bleibt (ca. 10–11 px)
- **Spur:** Der einzige Strich mit kleiner Lücke (2 px) hatte `touch-action: pan-x pan-y`
  (Sperre noch nicht aktiv). Test mit 0.6.3: Stifttest und Seitenansicht mit
  `?pendebug=1&touchaction=pan` bzw. `…=auto`
- **Ergebnis (0.6.3):** Mit `pan`/`auto` verschiebt der Stift nach ca. 10 px die Seite statt
  zu zeichnen (Edge behandelt den Stift dann wie einen Finger), und die Lücke am Anfang bleibt
  gleich (9,6–13,7 px). Die Handballen-Sperre (`touch-action: none`) ist also nötig und nicht
  die Ursache; die 2 px aus 0.6.2 waren Zufall
- **Stand:** Edge/Windows liefern die ersten ca. 10 px eines Stiftstrichs nicht an Webseiten
  aus (auch keine Roh-Ereignisse); Inkpane kann sie nicht zurückholen. Abhilfe vorerst:
  hineinzoomen bzw. etwas größer schreiben (die Lücke ist in Bildschirmpixeln fest). Offen:
  Vergleich mit einer nativen Windows-App (Whiteboard, OneNote). Sind kleine Buchstaben dort
  sauber, liegt es an Edge/Chromium – dann Rückmeldung an Microsoft (Edge: Alt+Umschalt+I)
  und ggf. später eine Entscheidungsnotiz zu einer nativen Hülle prüfen (Entscheidung 001)

## Nächste Schritte

1. **Auf dem Surface prüfen:** GitHub Pages einschalten, App von
   `https://marvglow.github.io/inkpane/` installieren, mit Smartboard/Beamer präsentieren
   (siehe „Noch zu prüfen“); Speichern: Dialog startet im Ordner des Originals, Strg+S danach
   ohne Dialog, Kopie in Edge und ggf. Acrobat ansehen, Kopie wieder in Inkpane öffnen und
   weiterzeichnen, Berechtigungsabfrage beim Speichern in eine geöffnete Kopie
2. **Seiten auf dem Surface noch prüfen:** Miniaturen mit Finger ziehen (langes Drücken,
   Mitscrollen), gespeicherte Kopie mit geänderter Seitenfolge in Edge/Acrobat
3. **Etappe 6 – Extras:** Laserpointer, Präsentations-Zoom, Einstellungen, Tastenkürzel
   (siehe SPEC)

## Bekannte Grenzen / später

- Bei sehr hohem Zoom wird ein Seiten-Canvas auf 16 MP begrenzt; darüber wird mit geringerer
  Auflösung gerendert. Kachel-Rendering bei Bedarf in Etappe 7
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
- „Mit Finger zeichnen“ (optional) ist noch nicht umgesetzt (Einstellungen, Etappe 6)
- Eine Radiergeste wirkt nur auf der Seite, auf der sie beginnt
- Präsentation „Breite“ zeigt nur die aktuelle Seite (beim Scrollen über eine Seitengrenze
  springt sie zur nächsten statt fließend weiterzulaufen)
- Kein Tastenkürzel für Einfrieren/Freigeben (mit den Tastenkürzeln in Etappe 6)
- Der Zoom der Bedienansicht wird nicht übertragen (bewusst). Präsentations-Zoom folgt in
  Etappe 6, geplant als dritter Einpassmodus „Ausschnitt“: Das Präsentationsfenster zeigt
  genau den sichtbaren Bereich der Bedienansicht und zoomt mit. Laserpointer ebenfalls Etappe 6

## Noch zu prüfen

- Installation auf dem Surface von GitHub Pages
- Präsentieren mit echtem zweiten Bildschirm: Berechtigungsabfrage, Lage des Fensters,
  Vollbild (gibt es in Edge „Automatischer Vollbildmodus“ als Websiteberechtigung?), Schärfe
  auf dem Smartboard, Presenter-Fernbedienung
- Ob `noopener` in Edge wirklich einen eigenen Prozess ergibt (Task-Manager von Edge,
  Umschalt+Esc): Stift darf beim Blättern der Präsentation nicht stocken
- Pipette auf dem Surface: Knopf in der Zeichenleiste und Pipette im Farbdialog
  (Korrektur nur simuliert geprüft)
- Handballen beim Schreiben mit längeren Pausen (reichen 0,5 s?)
- Druckstufen und Stärken im Unterricht beurteilen
- Falls das Zoomen nach dem Zeichnen wieder ruckelt: mit `?lowlatency=0` vergleichen; weitere
  mögliche Ursache ist der nicht-passive `touchmove`-Listener des Zwei-Finger-Zooms (die erste
  Fingerbewegung wartet auf den Main-Thread)
