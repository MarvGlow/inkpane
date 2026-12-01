# Inkpane – Spezifikation

Stand: 01.12.2026 · Version der Spezifikation: 0.5

## 1. Ziel

Ein schlankes Werkzeug, um PDFs im Unterricht und in Präsentationen zu zeigen und mit dem
Surface Slim Pen 2 darauf zu zeichnen. Bedienung und Präsentation sind getrennt: Das Surface
zeigt die Bedienansicht, der externe Bildschirm bzw. das Smartboard nur die saubere Seite.

**Nicht-Ziele:** Cloud-Synchronisation, Benutzerkonten, Online-Funktionen, allgemeines
Notizprogramm, Unterstützung anderer Browser als Edge.

## 2. Zielumgebung

- Surface Pro, Windows 11, Microsoft Edge (aktuell)
- Surface Slim Pen 2: Druck, Neigung, Radierer-Ende, Seitentaste
- Externer Bildschirm/Smartboard als erweiterter Desktop (nicht gespiegelt)
- Betrieb **vollständig offline**; Internet nur einmalig zur Installation bzw. für Updates

## 3. Funktionen

### 3.1 Dokumente und Tabs

- PDFs öffnen über Dateidialog, Drag & Drop oder „Öffnen mit → Inkpane“ im Explorer
- Mehrere PDFs gleichzeitig als **Tabs** in der Bedienansicht
- Tabs erscheinen **nie** im Präsentationsfenster
- Flüssiges Scrollen und Blättern; Seitenübersicht als Miniaturen
- Große PDFs: nur sichtbare Seiten rendern, gerenderte Seiten zwischenspeichern

### 3.2 Bedienansicht und Präsentationsfenster

- Ein Knopf „Präsentieren“ öffnet ein zweites Fenster auf dem externen Bildschirm und schaltet
  es dort in **fensterloses Vollbild** (Fullscreen API mit Bildschirmwahl über die Window
  Management API; Edge fragt beim ersten Mal nach der Berechtigung)
- Die Bedienansicht bleibt auf dem Surface normal bedienbar; Maus, Stift und andere Programme
  funktionieren weiter
- Gibt es nur einen Bildschirm, öffnet sich die Präsentation als normales Fenster (Testbetrieb)
- Vollbild ohne Zutun nur, wenn Edge es für Inkpane erlaubt; sonst genügt **ein Tippen oder
  Klick im Präsentationsfenster** (oder F11) – Edge verlangt dafür eine Nutzeraktion in diesem
  Fenster. Ein kurzer Hinweis erscheint nur, solange kein Vollbild aktiv ist
- Blättertasten (Presenter-Fernbedienung), die im Präsentationsfenster ankommen, wirken in der
  Bedienansicht
- **Einpassen:** Die Seite wird unter Erhalt des Seitenverhältnisses so groß wie möglich
  dargestellt (z. B. A4 hochkant oder 4:3-Folie auf 16:9-Smartboard); freie Ränder in einer
  einstellbaren Farbe (Schwarz, Dunkelgrau, Weiß; Standard: Schwarz). Inkpane übernimmt das
  selbst, weil Smartboards dies nicht zuverlässig tun
- Die Präsentation wird in voller Bildschirmauflösung gerendert (Pixeldichte berücksichtigen),
  damit Text auch auf großen Displays scharf ist
- Breite einpassen (für hochkante Seiten), Ansicht folgt dann dem Scrollen innerhalb der Seite
- Präsentationsfenster zeigt **keine** Werkzeugleisten, Tabs, Miniaturen oder Mauszeiger

### 3.3 Einfrieren

- Knopf „Einfrieren“: Das Präsentationsfenster hält die aktuelle Seite samt Zeichnungen fest
- Währenddessen kann in der Bedienansicht frei geblättert, gezeichnet und vorbereitet werden,
  auch in anderen Tabs
- Knopf „Freigeben“: Das Präsentationsfenster springt zur aktuellen Ansicht der Bedienansicht
- Eingefrorener Zustand ist in der Bedienansicht deutlich sichtbar (z. B. farbiger Rahmen)
- Optional: Tastenkürzel zum Einfrieren/Freigeben (mit den Tastenkürzeln in Etappe 6)

### 3.4 Zeichenwerkzeuge

- **Stift:** druckempfindlich in vier Stufen (Stark: 20–180 % der Grundbreite; Mittel:
  40–160 %, Standard; Leicht: 65–135 %; Keine: immer gleich breit), wählbar im
  Stärke-Auswahlfeld; die Stufe gilt für neue Striche. Striche werden geglättet und als glatte
  Fläche mit stufenlos wechselnder Breite dargestellt,
  Grundfarben (Schwarz, Blau, Rot, Grün) plus frei wählbare Farbe (Farbdialog oder Pipette vom
  Bildschirm), 3 Strichstärken mit einem
  Tipp erreichbar. Jede der drei ist frei belegbar: Zweites Tippen auf die gewählte Stärke öffnet
  eine feine Auswahl (Stift 0,5–12 pt, Textmarker 4–30 pt; pt = Punkt auf der Seite ≈ 0,35 mm,
  damit bleibt die Stärke relativ zur Seite beim Zoomen gleich)
- **Textmarker:** halbopak (ca. 30–40 % Deckkraft), Gelb, Grün, Pink, Blau, Orange; Striche
  übermalen den Text nicht deckend und dunkeln bei Überlappung nicht unnatürlich nach
- **Radierer:** zwei Modi, umschaltbar in der Zeichenleiste – **Ganze Striche** (berührte
  Striche ganz entfernen, Standard) oder **Teilweise** (nur den berührten Teil entfernen, der
  Strich zerfällt in Teilstücke). Automatisch aktiv beim Umdrehen des Stifts (Radierer-Ende);
  es gilt der gewählte Modus. Ein Kreis zeigt Lage und Wirkradius des Radierers
- **Laserpointer:** leuchtender Punkt mit kurzer Nachleuchtspur, wird nicht gespeichert, ist im
  Präsentationsfenster sichtbar
- **Zoom:** Zwei-Finger-Zoom in der Bedienansicht; Lupen-/Zoomfunktion, die einen Ausschnitt
  auch im Präsentationsfenster vergrößert zeigt
- **Seitentaste des Stifts:** frei belegbar (Standard: Radierer, solange gedrückt)
- **Ansehen (Hand):** Werkzeug ohne Zeichnen; Stift und Maus verschieben damit den Ausschnitt
  (Finger scrollen ohnehin)
- **Stifttasten (auf dem Surface geprüft, 30.11.2026):**
  - Radierer-Ende und Seitentaste kommen als Pointer-Ereignis an (`buttons` 32 bzw. 2) und
    radieren. Die Seitentaste wirkt, wenn sie **vor dem Aufsetzen** gedrückt ist; während eines
    Strichs gedrückt, ändert sie nichts (kein Werkzeugwechsel mitten im Strich). Ein
    Kontextmenü durch den Rechtsklick der Seitentaste wird auf der Seite unterdrückt
  - Die **obere Taste** (Bluetooth-Klick) ist für Inkpane **nicht nutzbar**: Windows wertet sie
    selbst aus und öffnet ein anderes Programm bzw. Menü (Inkpane verliert kurz den Fokus);
    der Browser erhält weder Pointer- noch Tastaturereignis
  - **Haptisches Feedback** gibt es für Web-Apps nicht (keine Browser-API für Stifthaptik)

### 3.5 Eingabe und Handballenerkennung

- Nur der **Stift zeichnet**; Finger scrollen, blättern und zoomen. Die Maus zeichnet ebenfalls
  (Notbetrieb ohne Stift, Test am Rechner)
- Berührungen, die beginnen, während der Stift aktiv ist (schwebt in Bewegung oder zeichnet),
  werden ignoriert. Die Sperre endet ca. 0,5 s nach der letzten Stiftbewegung, damit Finger
  kurz nach dem Zeichnen wieder scrollen und zoomen. Eine laufende Finger-Geste bricht der
  Stift nicht ab; ein Nachschwingen des Scrollens stoppt er
- Optional: Einstellung „Mit Finger zeichnen“ für den Notfall

### 3.6 Rückgängig und Wiederholen

- Je geöffnetem Dokument die **letzten 20 Schritte** (einstellbar 10–50)
- Ein Schritt = ein Strich, eine Radierung, eine Seitenoperation
- Bedienung über Knöpfe in der Zeichenleiste sowie Strg+Z, Strg+Y und Strg+Umschalt+Z
- Die Strichdaten sind Vektoren und klein; die Begrenzung dient vor allem der Übersicht

### 3.7 Seiten bearbeiten

- **Seite duplizieren:** gleiche Maße, Inhalt und Zeichnungen, direkt hinter der aktuellen Seite
- **Leere Seite einfügen:** übernimmt Format und Ausrichtung der aktuellen Seite
  (z. B. A4 hochkant, 16:9-Folie), direkt dahinter; Hintergrund weiß, kariert (5 mm) oder
  liniert (8 mm), Muster in hellem Blaugrau
- Seiten löschen und verschieben über die Miniaturen: **Ziehen** verschiebt (Stift und Maus
  sofort, Finger nach langem Drücken), **Rechtsklick bzw. langes Drücken** (Stift oder Finger)
  öffnet das Seitenmenü (Duplizieren, leere Seite, nach vorne/hinten, löschen). Dasselbe Menü
  öffnet der Knopf „Seite“ in der Werkzeugleiste für die aktuelle Seite (Antippen oder lange
  drücken) sowie ein Rechtsklick der Maus auf die Seite
- Die letzte verbleibende Seite lässt sich nicht löschen; nach dem Löschen bietet ein Hinweis
  „Rückgängig“ an
- Jede Seitenoperation ist ein Schritt für Rückgängig/Wiederholen; Seitenänderungen gelten wie
  Zeichnungen als ungespeichert, werden zwischengespeichert und beim Speichern in die Kopie
  übernommen (siehe 3.8). Gelöschte Seiten sind in der Kopie wirklich entfernt
- Miniaturen zeigen die Zeichnungen der Seite

### 3.8 Speichern

- Das **Original wird nie verändert**
- Gespeichert wird eine Kopie im selben Ordner, Name: `<Original>_inkpane.pdf`
  (existiert sie schon, wird sie aktualisiert). Beim ersten Speichern eines Originals öffnet
  sich der Speichern-Dialog im Ordner des Originals mit diesem Namen (ein Klick); danach
  speichert Strg+S ohne Dialog. Eine geöffnete Inkpane-Kopie wird direkt aktualisiert
  (siehe `decisions/003-speichern.md`)
- Zeichnungen werden als **echte PDF-Anmerkungen** (Ink-Annotationen mit eigenem
  Erscheinungsbild, auch für den Textmarker) geschrieben, damit sie in Edge, Acrobat usw.
  sichtbar sind
- Die Kopie hat die Seitenfolge, die Inkpane zeigt (duplizierte, eingefügte, verschobene und
  gelöschte Seiten); leere Seiten und ihre Muster sind normale PDF-Inhalte
- Zusätzlich werden die Inkpane-Strichdaten in der Kopie eingebettet, sodass sie beim erneuten
  Öffnen in Inkpane **wieder bearbeitbar** sind
- Automatisches Zwischenspeichern (lokal in der App), damit bei Absturz nichts verloren geht;
  beim erneuten Öffnen werden ungespeicherte Zeichnungen wiederhergestellt (verwerfbar), die
  leere Ansicht listet sie auf
- Ungespeicherte Zeichnungen sind am Tab markiert; Schließen fragt nur dann nach
- Speichern über Knopf und Strg+S

### 3.9 Offline und Installation

- Installierbar als App (Startmenü-Eintrag, eigenes Fenster, „Öffnen mit“ für PDFs)
- Nach der Installation **ohne Internet** voll funktionsfähig
- Ausgeliefert über **GitHub Pages** (`https://marvglow.github.io/inkpane/`); Internet nur für
  Installation und Updates (siehe `decisions/002-github-pages.md`)
- Alle Bibliotheken, der PDF.js-Worker und Schriften werden mitgeliefert, nichts aus dem Netz

## 4. Nicht-funktionale Anforderungen

- Stiftlatenz so gering wie im Browser möglich; Zeichnen darf nie durch Rendern blockiert werden
- Flüssig bei PDFs mit 300+ Seiten
- Bedienung mit großen Schaltflächen, gut mit Stift und Finger treffbar
- Oberfläche schlicht und zurückhaltend; dunkles und helles Design

## 5. Etappen

| # | Etappe | Inhalt |
|---|--------|--------|
| 0 | Gerüst | Vite + TypeScript, PWA-Grundgerüst, Offline-Cache, Git, Dokumentation |
| 1 | Anzeigen | PDF öffnen, scrollen, zoomen, Miniaturen, Tabs |
| 2 | Zeichnen | Stift, Textmarker, Radierer, Handballenerkennung, Rückgängig; Stifttasten prüfen |
| 3 | Präsentieren | Zweites Fenster, Vollbild auf externem Bildschirm, Einpassen, Einfrieren |
| 4 | Speichern | Kopie mit PDF-Anmerkungen und eingebetteten Strichdaten, Wiederöffnen |
| 5 | Seiten | Duplizieren, leere Seite, löschen, verschieben |
| 6 | Extras | Laserpointer, Präsentations-Zoom, Einstellungen, Tastenkürzel |
| 7 | Feinschliff | Leistung bei großen PDFs, Design, Installation über „Öffnen mit“ |

Nach Etappe 3 ist Inkpane bereits im Unterricht einsetzbar (ohne Speichern).

## 6. Offene Fragen

- Soll der Laserpointer automatisch beim Hover des Stifts erscheinen oder nur als Werkzeug?
- Gewünschte Tastenkürzel (z. B. für Presenter-Fernbedienungen: Pfeiltasten, Bild auf/ab)?
- Hintergrundvorlagen für leere Seiten: reicht weiß/kariert (5 mm)/liniert (8 mm)? Weitere
  (z. B. Lineatur Klasse 1–4, Millimeterpapier) wären leicht ergänzbar
