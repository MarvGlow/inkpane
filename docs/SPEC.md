# Inkpane – Spezifikation

Stand: 01.12.2026 · Version der Spezifikation: 0.8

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

- PDFs öffnen über Dateidialog, Drag & Drop oder „Öffnen mit → Inkpane“ im Explorer; neues
  Dokument ohne PDF (Tafelbild, siehe 3.13 Etappe 16)
- Mehrere PDFs gleichzeitig als **Tabs** in der Bedienansicht
- Tabs erscheinen **nie** im Präsentationsfenster
- Flüssiges Scrollen und Blättern; Seitenübersicht als Miniaturen
- Große PDFs: nur sichtbare Seiten rendern, gerenderte Seiten zwischenspeichern
- Hoher Zoom: Seiten bleiben scharf – der sichtbare Ausschnitt wird kurz nach dem Scrollen bzw.
  Zoomen in voller Auflösung nachgerendert
- **„Öffnen mit → Inkpane“:** In der installierten App öffnet ein Doppelklick bzw. „Öffnen mit“
  im Explorer die PDF als Tab im laufenden Inkpane-Fenster (kein zweites Fenster); die Kopie
  wird wie gewohnt neben dem Original gespeichert
- **Schließen und Beenden:** Knopf „Schließen“ (bzw. × am Tab) schließt das aktive Dokument,
  Knopf „Alle Fenster schließen“ (Ein/Aus-Symbol ganz rechts) schließt alle Dokumente, die Präsentation und das App-Fenster. Bei
  ungespeicherten Änderungen fragt ein Dialog: Speichern (Kopie) / Nicht speichern / Abbrechen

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
- **Ausschnitt** (Präsentations-Zoom): Das Präsentationsfenster zeigt den sichtbaren Bereich der
  Bedienansicht, so groß wie möglich, und folgt Zoom und Scrollen; der sichtbare Teil wird kurz
  danach in voller Bildschirmauflösung nachgerendert. Umschalten im Popover der Präsentation
  oder mit der Taste A (Ganze Seite → Breite → Ausschnitt)
- Präsentationsfenster zeigt **keine** Werkzeugleisten, Tabs, Miniaturen oder Mauszeiger
- Leere Seiten (kariert, liniert) sind im Präsentationsfenster so scharf wie PDF-Seiten: Linien
  liegen auf dem Pixelraster und werden im „Ausschnitt“ in voller Auflösung nachgezeichnet

### 3.3 Einfrieren

- Knopf „Einfrieren“: Das Präsentationsfenster hält die aktuelle Seite samt Zeichnungen fest
- Währenddessen kann in der Bedienansicht frei geblättert, gezeichnet und vorbereitet werden,
  auch in anderen Tabs
- Knopf „Freigeben“: Das Präsentationsfenster springt zur aktuellen Ansicht der Bedienansicht
- Eingefrorener Zustand ist in der Bedienansicht deutlich sichtbar (z. B. farbiger Rahmen)
- Tastenkürzel F – auch wenn das Präsentationsfenster den Fokus hat. Die Tasten B und „.“
  (Presenter-Fernbedienung „Bild schwarz“) schalten seit 0.9.1 das Schwarzbild (3.11); in den
  Einstellungen lässt sich stattdessen „Einfrieren“ wählen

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
  Strich zerfällt in Teilstücke). Drei Größen (klein, mittel, groß, seit 0.15.0). Automatisch aktiv beim Umdrehen des Stifts (Radierer-Ende);
  es gilt der gewählte Modus. Ein Kreis zeigt Lage und Wirkradius des Radierers
- **Laserpointer:** eigenes Werkzeug (Taste L): leuchtender Punkt mit kurzer Nachleuchtspur
  (ca. 0,4 s; eine glatte, sich verjüngende Linie), erscheint beim **Schweben** des Stifts und beim Aufsetzen (Maus: bei Bewegung),
  wird nicht gespeichert und ist kein Schritt für Rückgängig; im Präsentationsfenster an
  derselben Stelle der Seite sichtbar (auch im Modus „Ausschnitt“ und auf der eingefrorenen
  Seite). Farbe Rot, Grün oder Magenta (Einstellungen)
- **Form** (Taste G) und **Formerkennung**: siehe 3.12
- **Auswahl (Lasso)** (Taste E): siehe 3.12, Etappe 10
- **Zoom:** Zwei-Finger-Zoom in der Bedienansicht; im Präsentationsfenster über den
  Einpassmodus „Ausschnitt“ (siehe 3.2)
- **Seitentaste des Stifts:** belegbar in den Einstellungen – Radierer (Standard),
  Laserpointer oder ohne Funktion; wirkt, solange gedrückt. Das Radierer-Ende radiert immer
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
  kurz nach dem Zeichnen wieder scrollen und zoomen. Hebt der Stift kurz ab und verlässt dabei
  den Erkennungsbereich (typisch beim Radieren mit dem Radierer-Ende), hält die Sperre noch ca.
  0,5 s. Eine laufende Finger-Geste bricht der Stift nicht ab; ein Nachschwingen des Scrollens
  stoppt er
- Während eines Strichs, beim Radieren und bei Lasso-Gesten bleibt die Ansicht **fest stehen**:
  Bricht der Browser den Stift-Kontakt ab, um zu scrollen, wird das Scrollen zurückgenommen
- Einstellung **„Mit Finger zeichnen“** für den Notfall ohne Stift: Ein Finger zeichnet (bzw.
  radiert/zeigt mit dem Laser, je nach Werkzeug), zwei Finger verschieben und zoomen; ein
  zweiter Finger bricht den gerade entstehenden Strich ab. Beim Hand-Werkzeug scrollt der
  Finger wie gewohnt. Ist der Stift aktiv, zeichnen Finger nicht (Handballen)

### 3.6 Rückgängig und Wiederholen

- Je geöffnetem Dokument die **letzten 20 Schritte** (einstellbar 10–50)
- Ein Schritt = ein Strich, eine Radierung, ein eingefügtes Objekt bzw. Bild, eine Seitenoperation, eine Aktion mit der Auswahl
  (verschieben, skalieren, duplizieren, umfärben, löschen)
- Bedienung über Knöpfe in der Zeichenleiste sowie Strg+Z, Strg+Y und Strg+Umschalt+Z
- Die Strichdaten sind Vektoren und klein; die Begrenzung dient vor allem der Übersicht

### 3.7 Seiten bearbeiten

- **Seite duplizieren:** gleiche Maße, Inhalt und Zeichnungen, direkt hinter der aktuellen Seite
- **Leere Seite einfügen:** übernimmt Format und Ausrichtung der aktuellen Seite
  (z. B. A4 hochkant, 16:9-Folie), direkt dahinter; Hintergrund weiß, kariert (5 mm) oder
  liniert (8 mm), Muster in hellem Blaugrau; dazu die Vorlagen aus 3.12 (Lineaturen,
  Millimeterpapier, Koordinatensysteme)
- Seiten löschen und verschieben über die Miniaturen: **Ziehen** verschiebt (Stift und Maus
  sofort, Finger nach langem Drücken), **Rechtsklick bzw. langes Drücken** (Stift oder Finger)
  öffnet das Seitenmenü (Duplizieren, leere Seite, nach links/rechts drehen, nach vorne/hinten,
  löschen). Dasselbe Menü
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
- Ein **neues Dokument** (ohne PDF, Etappe 16) wird beim ersten Speichern als neue PDF an einen
  frei gewählten Ort geschrieben, danach in dieselbe Datei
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
- Ungespeicherte Zeichnungen sind am Tab markiert; Schließen fragt nur dann nach (Speichern /
  Nicht speichern / Abbrechen, siehe 3.1)
- Fehlt der gemerkte Speicherort einer Datei mit ungespeicherten Änderungen (z. B. per Drag &
  Drop aus der Download-Liste geöffnet), bietet die leere Ansicht „Datei suchen …“ an
- Speichern über Knopf und Strg+S

### 3.9 Offline und Installation

- Installierbar als App (Startmenü-Eintrag, eigenes Fenster, „Öffnen mit“ für PDFs)
- Nach der Installation **ohne Internet** voll funktionsfähig
- Ausgeliefert über **GitHub Pages** (`https://marvglow.github.io/inkpane/`); Internet nur für
  Installation und Updates (siehe `decisions/002-github-pages.md`)
- Alle Bibliotheken, der PDF.js-Worker und Schriften werden mitgeliefert, nichts aus dem Netz

### 3.10 Einstellungen und Tastenkürzel

- Dialog „Einstellungen“ (Zahnrad rechts oben, F1): Design (Wie Windows / Hell / Dunkel),
  Seiten (Hell / Dunkel / Wie Design), Lage der Zeichenleiste, Rückgängig-Schritte (10–50),
  Seitentaste, Laserfarbe, „Mit Finger zeichnen“, Formerkennung (ein/aus), Vorschau der
  Präsentation und eine Übersicht der Tastenkürzel; lokal gemerkt
- Tastenkürzel: Strg+O, Strg+S, Strg+Z/Y, Strg+C/X/V (Auswahl kopieren, ausschneiden, einfügen bzw. Bild einfügen); S Stift, T Textmarker, G Form, E Auswahl (Lasso),
  R Radierer, L Laserpointer, H Hand; Entf bzw. Rücktaste löscht die Auswahl, Esc hebt sie auf; Umschalt beim Aufziehen einer Form rastet ein; Bild ↑/↓, Pfeiltasten, Pos1/Ende blättern; Strg+G zu Seite springen; Strg +/−/0 Zoom; Strg+Bild ↑/↓ Tab;
  F5 Präsentieren; F Einfrieren/Freigeben; B, „.“ Schwarzbild; W Weißbild; A Einpassen wechseln; F1 Übersicht.
  Einbuchstabige Kürzel wirken nicht in Eingabefeldern

### 3.11 Bedienkomfort (Etappe 8, umgesetzt in 0.9.0)

- **Zuletzt geöffnet:** Die leere Ansicht listet die zuletzt geöffneten PDFs (bis zu 10, neueste
  oben) mit Name und Datum, Inkpane-Kopien sind als „Kopie“ markiert; ein Tipp öffnet die Datei
  wieder (Edge fragt beim ersten Öffnen nach einem Neustart einmal nach der Berechtigung).
  Einträge lassen sich einzeln entfernen. Gemerkt werden nur Datei-Handles in der lokalen
  App-Datenbank, keine Inhalte. Einen Ordnerhinweis gibt es nicht: Edge verrät Web-Apps den
  Speicherort einer Datei nicht. Dateien ohne Handle (z. B. aus der Download-Liste gezogen)
  erscheinen nicht in der Liste
- **Hinweis auf vorhandene Kopie:** Inkpane merkt sich beim Speichern, welche Kopie zu welchem
  Original gehört. Wird später das Original geöffnet, fragt ein Hinweis „Es gibt eine Kopie mit
  Zeichnungen vom … – Kopie öffnen?“ (Kopie öffnen / Original zeigen). Es wird **nicht** auf dem
  Rechner gesucht; erkannt werden nur Kopien, die mit dieser Inkpane-Installation gespeichert
  wurden. Ist die Kopie inzwischen verschoben oder gelöscht, entfällt der Hinweis (nach einem
  Neustart von Edge lässt sich das ohne Rückfrage nicht prüfen – dann meldet erst „Kopie öffnen“,
  dass sie fehlt, und vergisst sie). Erkannt wird das Original an Inhalt, Name und Größe; wurde es
  anderswo verändert, gibt es keinen Hinweis
- **Seite kopieren und einfügen:** Im Seitenmenü „Seite kopieren“ (auch mehrere Seiten
  „Seiten … bis … kopieren“); danach bietet das Seitenmenü jeder Seite „Kopierte Seite(n)
  einfügen: Davor / Dahinter“ an – mit Zeichnungen, als ein Schritt für Rückgängig. Die Kopie ist
  ein fester Stand (spätere Änderungen an der Vorlage ändern sie nicht) und lässt sich mehrfach
  einfügen. So
  wandert z. B. Seite 3 ohne langes Ziehen hinter Seite 100 („Ausschneiden“ = kopieren, einfügen,
  Original löschen). Die Zwischenablage gilt nur innerhalb eines Dokuments (zwischen Tabs ist
  nicht geplant)
- **Springen und Seitenzahlen:** Gewünscht ist: aktuelle und letzte Seite oben in der Leiste
  sehen, die aktuelle Zahl antippen und überschreiben, um dorthin zu springen. Das Seitenfeld
  („12 / 320“, Zahl eintippen + Eingabe) gibt es schon; in Etappe 8 wird es auffälliger
  gestaltet (größer, farbig umrandet, ganzes Feld antippbar). Ergänzt werden Strg+G (Seitenfeld fokussieren), eine
  kurz eingeblendete Seitenzahl „12 / 320“ beim Scrollen und Blättern sowie Bild ↑/↓ bzw.
  Pfeiltasten wie gehabt
- **Stift-Speicherplätze:** drei Speicherplätze in der Zeichenleiste, je mit Werkzeug (Stift
  oder Textmarker), Farbe, Stärke und Druckstufe. Antippen wählt den Stift, langes Drücken
  belegt den Platz mit der aktuellen Einstellung (Maus: Rechtsklick). Vorbelegt: Stift Schwarz
  1 pt, Stift Rot 2 pt, Textmarker Gelb 14 pt. Liegt die Stärke eines Platzes nicht unter den drei
  Schnellwahl-Stärken, ersetzt sie die gerade gewählte. Gemerkt lokal in Inkpane für alle
  Dokumente und über Neustarts hinweg (nicht mit anderen Programmen oder Geräten geteilt)
- **Vorschau der Präsentation:** kleines, verschiebbares Bild in einer Ecke der Bedienansicht,
  das zeigt, was gerade auf dem externen Bildschirm zu sehen ist (besonders nützlich beim
  Einfrieren; Rahmen in Cyan, solange eingefroren). Ein- und ausschaltbar in den Einstellungen,
  **Standard: aus**. Wird nur bei Änderungen und in geringer Auflösung (320 px breit, höchstens
  etwa dreimal pro Sekunde) aktualisiert. Ziehen verschiebt sie in eine andere Ecke
- **Schwarz- und Weißbild:** Knöpfe im Popover der Präsentation; das Präsentationsfenster zeigt
  bis zum erneuten Tippen eine schwarze bzw. weiße Fläche. Die Bedienansicht zeigt den Zustand
  deutlich an (gestrichelter Rahmen, Hinweis oben mit Knopf „Wieder zeigen“). Tasten: B und „.“
  schalten das Schwarzbild (Presenter-Fernbedienung, Standard; einstellbar: Einfrieren), W das
  Weißbild – auch aus dem Präsentationsfenster
- **Lage der Zeichenleiste:** oben (Standard), unten, links oder rechts – einstellbar
- **Seitendarstellung Hell/Dunkel/Wie Design:** Seiten können in der Bedienansicht dunkel
  gezeigt werden (Helligkeit umgekehrt, Farbton bleibt: weißes Papier wird fast schwarz, schwarze
  Schrift und schwarze Stiftstriche hell, rote bleiben rot); „Wie Design“ folgt dem Design der
  Oberfläche (3.10). Textmarker bleiben in ihrer Farbe sichtbar. Bilder in der Seite erscheinen
  ebenfalls umgekehrt – so gewollt (Rückmeldung 0.9.0: die Vorteile überwiegen).
  Das Präsentationsfenster hat eine eigene Wahl im Popover (Normal/Dunkel, Standard: Normal).
  Gespeichert wird immer das normale Erscheinungsbild

### 3.12 Formen, Auswahl, Vorlagen und Objekte (Etappen 9–13)

Datenmodell siehe `decisions/004-objekte.md`. Aufgeteilt in vier Etappen (02.12.2026), damit
jede für sich auf dem Surface geprüft werden kann.

**Etappe 9 – Formen und Vorlagen (umgesetzt in 0.10.0)**

- **Formen:** Linie, Pfeil, Rechteck, Ellipse/Kreis, Dreieck. Zwei Wege:
  - Werkzeug **„Form“** (Taste G): Form in der Zeichenleiste wählen und auf der Seite
    aufziehen. Umschalt bzw. Seitentaste (während des Aufziehens gedrückt): Kreis statt
    Ellipse, Quadrat, gleichseitiges Dreieck, Linie und Pfeil in 15°-Schritten. Ein Antippen
    ohne Ziehen erzeugt keine Form
  - **Formerkennung:** Stift am Ende eines Strichs ca. 0,5 s stillhalten, dann wird der Strich
    zur erkannten Form: gerade Linie, Ellipse bzw. Kreis (fast runde Ellipsen werden Kreise),
    Rechteck (auch gedreht), Dreieck. Fast waagerechte/senkrechte Linien und Rechtecke werden
    ausgerichtet. Kleine Striche (Buchstabengröße, unter ca. 6 mm bzw. Linien unter 8 mm)
    bleiben Schrift. Gilt für Stift und Textmarker; in den Einstellungen abschaltbar
- Formen haben Farbe und Stärke des Stifts (gleichbleibende Breite, scharfe Ecken). Geschlossene
  Formen des Werkzeugs „Form“ können **gefüllt** sein (Strichfarbe, 25 % deckend; Knopf
  „Füllung“). Der Radierer entfernt gefüllte Formen auch beim Berühren der Fläche; teilweise
  radiert werden sie zu gewöhnlichen Strichen ohne Füllung
- **Vorlagen für leere Seiten** (ergänzt 3.7): Lineatur Kl. 1–2 (Ober-, Mittel-, Grund- und
  Unterlinie je 4 mm, Grundlinie kräftiger, 6 mm Abstand zwischen den Zeilen), Lineatur
  Kl. 3–4 (Grundlinien alle 10 mm mit feiner Mittellinie 4 mm darüber), Millimeterpapier
  (1 mm fein, 5 mm mittel, 1 cm kräftig), Koordinatensystem I. Quadrant (seit Etappe 13 zwei je
  Seite) und vier Quadranten auf
  feinem 5-mm-Gitter, jeweils mit dunklen Achsen, Pfeilspitzen und Skalenstrichen alle 1 cm
  (ohne Zahlen)
- Formen werden wie Striche als PDF-Anmerkungen mit Erscheinungsbild gespeichert und in den
  eingebetteten Inkpane-Daten bearbeitbar gehalten (Datenformat Version 2; Kopien mit Version 1
  lassen sich weiter öffnen)

**Etappe 10 – Lasso-Auswahl (umgesetzt in 0.11.0)**

- Werkzeug **„Auswahl“** (Taste E): Mit Stift oder Maus eine Schlinge ziehen – gewählt sind die
  Striche und Formen, die zum größten Teil (mindestens die Hälfte ihrer Punkte) darin liegen.
  **Antippen** eines Strichs wählt genau diesen, Antippen ins Leere hebt die Auswahl auf
- Die Auswahl zeigt einen gestrichelten Rahmen mit vier Eck-Anfassern und darüber (am oberen
  Seitenrand darunter) eine kleine Leiste: **Duplizieren**, **Farbe**, **Löschen**
- **Verschieben:** in den Rahmen setzen und ziehen (die Auswahl bleibt teilweise auf der Seite).
  **Skalieren:** an einer Ecke ziehen; gleichmäßig, die gegenüberliegende Ecke bleibt stehen,
  Strichstärken wachsen mit (Mindestgröße ca. 2 mm)
- **Duplizieren:** Kopie ca. 4 mm versetzt obenauf, danach ist die Kopie gewählt.
  **Umfärben:** Stiftfarben (inklusive der eigenen Farbe) für Stiftstriche und Formen,
  Textmarkerfarben für Textmarker-Striche. **Löschen:** Knopf, Entf oder Rücktaste
- Jede Aktion ist **ein** Schritt für Rückgängig. Die Auswahl gilt auf einer Seite; Esc, ein
  Werkzeugwechsel oder eine Seitenoperation heben sie auf. Präsentationsfenster und Miniaturen
  zeigen Verschieben und Skalieren live mit, den Rahmen nicht
- Formen bleiben beim Verschieben und Skalieren Formen; das Datenformat ändert sich nicht.
  Objekte (seit Etappe 11) und Bilder (seit Etappe 12) gehören zur Auswahl

**Etappe 11 – Standardobjekte (umgesetzt in 0.12.0)**

- Zum Einfügen auf jeder Seite: Notizzettel (mit Eselsohr), Aufgabe-Zettel (mit Kopf
  „Aufgabe“), Schreibfeld (umrandete Fläche zum Hineinschreiben), Gedankenblase, Sprechblase.
  Schlicht und farblich abgestimmt (Standard: Notizzettel gelb, Aufgabe blau, sonst weiß)
- Werkzeug **„Objekt“** (Taste O), Art in der Zeichenleiste wählen. **Antippen** setzt das Objekt
  in Standardgröße mittig an die Stelle (auf kleinen Seiten höchstens 80 % der Seite),
  **Aufziehen** bestimmt Lage und Größe (mindestens ca. 7 mm). Danach ist wieder Stift bzw.
  Textmarker gewählt; der Stift schreibt darauf (Handschrift, kein getippter Text)
- Objekte teilen sich mit den Strichen die Zeichenreihenfolge: Ein neues Objekt deckt ältere
  Striche ab (auch Textmarker), spätere Striche liegen darauf. So dient ein Objekt auch als
  **Abdeckung** (darüberlegen, später mit dem Lasso löschen). Der Radierer entfernt keine
  Objekte und radiert nichts, was ein Objekt verdeckt
- **Lasso:** Objekte werden gewählt, wenn Ecken und Mitte überwiegend in der Schlinge liegen;
  **Antippen** wählt das oberste Objekt samt der Striche darauf. Verschieben, gleichmäßig
  skalieren, duplizieren, löschen und umfärben (Gelb, Grün, Blau, Rosa, Weiß; Rand und Kopf
  passen sich an). Verschieben ändert die Zeichenreihenfolge nicht (dafür „Nach vorne/hinten“,
  Etappe 13)
- Gespeichert als Quadrat-Anmerkung mit eigenem Erscheinungsbild, in Zeichenreihenfolge
  zwischen den Strichen; Datenformat Version 3 (Liste `objects` je Seite, siehe 004)

**Etappe 12 – Bilder aus der Zwischenablage (umgesetzt in 0.13.0)**

- **Strg+V** bzw. der Knopf **„Einfügen“** (bis 0.17: „Bild einfügen“; seit 0.18 auch für eine kopierte Auswahl, siehe 3.13) (in der Leiste des Werkzeugs „Objekt“) fügt ein
  Bild aus der Zwischenablage auf der aktuellen Seite ein – mittig im sichtbaren Teil der Seite,
  in natürlicher Größe (96 dpi), höchstens 70 % der Seitenbreite bzw. -höhe. Der Knopf liest die
  Zwischenablage selbst; Edge fragt dafür beim ersten Mal nach der Erlaubnis (Strg+V braucht
  keine). Enthält die Zwischenablage kein Bild, erscheint ein Hinweis
- Das Bild wird auf höchstens **2048 Bildpunkte** an der längsten Kante verkleinert und neu
  gespeichert: als PNG (Bildschirmfotos bleiben scharf), große Bilder ohne Transparenz als JPEG,
  wenn das kleiner ist
- Danach ist das Bild mit dem **Lasso** gewählt: verschieben, gleichmäßig skalieren,
  duplizieren, löschen; Antippen wählt es samt der Schrift darauf. Bilder haben keine Farbe
  (keine Farbwahl in der Leiste). Einfügen ist ein Schritt für Rückgängig
- Bilder sind Objekte: Sie teilen sich die Zeichenreihenfolge mit Strichen und Objekten (decken
  Älteres ab, der Stift schreibt darauf), der Radierer entfernt sie nicht
- Sichtbar in Präsentationsfenster, Miniaturen und auf dunklen Seiten (dort umgekehrt wie die
  Bilder im PDF). Gespeichert als **Bild im PDF** (Stempel-Anmerkung mit dem Bild als
  Erscheinungsbild, in Zeichenreihenfolge) und in den Inkpane-Daten bearbeitbar; Datenformat
  Version 4 (siehe 004; seit 0.15.1 Version 5 mit gedrehten Objekten). Auch der Zwischenspeicher enthält die Bilder

**Etappe 13 – Ebenen und Koordinatensystem (umgesetzt in 0.14.0; Wünsche aus der Prüfrunde vom 03.12.2026)**

- **Nach vorne / Nach hinten** in der Leiste der Lasso-Auswahl: legt die Auswahl (Striche,
  Formen, Objekte) in der Zeichenreihenfolge direkt vor das oberste bzw. hinter das unterste
  Element, das sie überschneidet (umgebende Rechtecke); die Reihenfolge innerhalb der Auswahl
  bleibt. Überschneidet
  nichts, ändert sich nichts. Ein Schritt für Rückgängig; Präsentation, Miniaturen und
  gespeicherte Kopie zeigen die neue Reihenfolge
- **Vorlage „Koordinatensystem I. Quadrant“:** zwei getrennte Koordinatensysteme übereinander
  auf einer Seite. Achsen samt Pfeilspitzen enden mindestens zwei Kästchen (1 cm) vor dem
  Seitenrand bzw. vor dem anderen System, damit Platz für die Beschriftung bleibt; Gitter,
  Achsen und Skalenstriche wie bisher. Auf sehr niedrigen Seiten (unter ca. 12 cm Gitterhöhe)
  bleibt es bei einem System

**Optional (nicht geplant): Textfelder** – getippter Text (Bildschirmtastatur) in Objekten
oder als eigenes Textfeld; nur bei Bedarf

### 3.13 Werkzeuge und Seiten (Etappen 14–18, Wünsche vom 07. und 08.12.2026)

Aufgeteilt in vier Etappen, damit jede für sich auf dem Surface geprüft werden kann. Die
Reihenfolge ist ein Vorschlag; Etappe 14 zuerst, weil sie klein ist und die Vorlagen im
Querformat möglich macht.

**Etappe 14 – Seiten drehen und Radierergrößen (umgesetzt in 0.15.0)**

- **Seite drehen** im Seitenmenü (Miniatur: Rechtsklick bzw. langes Drücken, Knopf „Seite“):
  „Nach rechts drehen“ und „Nach links drehen“, je 90°. Die Zeichnungen (Striche, Formen,
  Objekte, Bilder) drehen mit – alles, wie bei einem gedrehten Blatt Papier (seit 0.15.1, siehe
  `decisions/005-objekte-drehen.md`; in 0.15.0 blieben Objekte und Bilder aufrecht)
- **Leere Seiten** bekommen beim Drehen das andere Format (z. B. A4 quer) und das Muster wird
  neu gezeichnet – so lassen sich alle Vorlagen auch im Querformat nutzen (Koordinaten I im
  Querformat: zwei Systeme übereinander, solange die Höhe reicht, sonst eines)
- Ein Schritt für Rückgängig; Präsentationsfenster und Miniaturen folgen. In der Kopie ist die
  Seite gedreht (`/Rotate` bei PDF-Seiten, gedrehtes Format bei leeren Seiten). Die Drehung der
  Seite steckt in der Kopie im PDF selbst, im Zwischenspeicher in der Seitenfolge; die Drehung
  der Objekte steht in den Inkpane-Daten (Version 5)
- **Radierer in drei Größen:** klein, mittel (bisherige Größe), groß; Wahl in der Zeichenleiste,
  wenn der Radierer gewählt ist (wie die Stärken des Stifts; Radius 5, 10 bzw. 24 Bildschirmpunkte,
  unabhängig vom Zoom). Gilt auch für das Radierer-Ende
  und die Seitentaste; die Größe wird gemerkt. Der Kreis zeigt die gewählte Größe

**Etappe 15 – Lineal und Geodreieck (umgesetzt in 0.16.0)**

- Knopf **„Lineal“** in der Zeichenleiste blendet ein Lineal bzw. ein Geodreieck über der
  aktuellen Seite ein (Umschalten im Knopf: langes Drücken bzw. Rechtsklick wählt Lineal oder
  Geodreieck und „im Präsentationsfenster“; Antippen blendet ein/aus). Verschieben mit einem Finger (mit dem Hand-Werkzeug auch mit dem
  Stift), Drehen mit zwei
  Fingern; Gradanzeige beim Drehen, rastet bei 0°, 45°, 90° … leicht ein
- Stift bzw. Textmarker nahe der Kante (bis ca. 22 px daneben oder auf dem Hilfsmittel) zeichnet
  **genau an der Kante entlang** (gerader Strich, außen anliegend); weiter weg zeichnet er frei.
  Der Handballen bewegt das Hilfsmittel nicht. Lineal 17 × 2,5 cm (Skala 0–16 cm, seit 0.16.1),
  Geodreieck mit 16 cm langer Kante nach dem Vorbild des im Unterricht verwendeten
  Schul-Geodreiecks (seit 0.16.1: Skala 7–0–7 cm, Gradstriche an den kurzen Kanten, gelbes Band
  mit äußerer Winkelskala, innere Winkelskala, Parallelen alle 5 mm, Hilfsskalen, gestrichelte
  45°-Linien; Zahlen wie auf dem Vorbild auf dem Kopf). Skala in Zentimetern und Millimetern (bezogen auf die Seite, wie
  die Vorlagen), Geodreieck mit Winkelskala
- Lineal und Geodreieck sind Hilfsmittel, kein Teil der Seite: nicht gespeichert. **Im
  Präsentationsfenster** zeigen oder nicht – umschaltbar (Entscheidung 07.12.2026), Standard:
  nicht zeigen
- Aussehen: von Inkpane selbst als Vektorgrafik gezeichnet (halbtransparent, Skala passend zum
  Zoom), kein Bild aus dem Internet – ein Rasterbild würde beim Zoomen unscharf, die Skala
  müsste ohnehin zur Seite passen, und fremde Bilder sind oft nicht frei nutzbar

**Etappe 16 – Leeres Dokument (umgesetzt in 0.17.0)**

- **„Neues Dokument“** in der Werkzeugleiste (links neben „PDF öffnen“) bzw. auf der Startseite:
  neues Dokument ohne PDF; ein Dialog fragt nach Format (A4 hoch, A4 quer, 16:9) und Vorlage (wie
  bei leeren Seiten), die letzte Wahl wird gemerkt. Weitere Seiten über das Seitenmenü. Name im
  Tab „Unbenannt 1“ usw. (kleinste freie Nummer). Kein Tastenkürzel (Strg+N gehört in Edge dem
  Browser)
- **Speichern** fragt beim ersten Mal nach Ort und Namen (Vorschlag „Unbenannt 1.pdf“ im Ordner
  Dokumente) und schreibt eine neue PDF (kein Original, das geschützt werden muss); danach heißt
  der Tab wie die Datei und Strg+S schreibt ohne Dialog in dieselbe Datei – wie bei einer Kopie.
  Zwischenspeicher und „Zuletzt geöffnet“ wie bei anderen Dokumenten; ein ungespeichertes neues
  Dokument lässt sich nach einem Absturz von der Startseite aus ohne Dateidialog wiederherstellen

**Etappe 17 – Kopieren, Einfügen, Bild aus Datei (umgesetzt in 0.18.0)**

- **Strg+C / Strg+X / Strg+V** (und Knöpfe in der Lasso-Leiste): die Lasso-Auswahl kopieren
  bzw. ausschneiden und auf einer **anderen Seite oder in einem anderen Tab** einfügen (mittig
  im sichtbaren Teil, danach gewählt). **Strg+V fügt immer das zuletzt Kopierte ein**
  (Entscheidung 07.12.2026), ohne Zeitvergleich: Inkpane legt beim Kopieren einer Auswahl eine
  Kennung in die Windows-Zwischenablage (und die Auswahl selbst in einen eigenen Speicher).
  Findet Strg+V diese Kennung, kommt die Inkpane-Auswahl; hat man danach anderswo ein Bild
  kopiert, ist die Kennung überschrieben und das Bild kommt. Nach einem Neustart von Inkpane
  gilt die Zwischenablage. Die Kennung steht als HTML in der Zwischenablage (in Word erscheint
  dann „Inkpane-Auswahl“). Optional, noch offen: zusätzlich ein Bild der ganzen Auswahl in die
  Zwischenablage, damit sie sich auch in Word o. Ä. einfügen lässt
- **Ausschneiden** = kopieren und löschen (ein Schritt für Rückgängig). Ohne Tastatur: Knöpfe
  „Kopieren“ und „Ausschneiden“ in der Leiste der Auswahl, „Kopieren“ (seit 0.18.1) und „Einfügen“ in der Zeichenleiste beim
  Werkzeug „Auswahl“ und beim Werkzeug „Objekt“ (liest die Zwischenablage; Edge fragt einmal)
- **Bilder einzeln kopieren** (Wunsch vom 08.12.2026): Ein eingefügtes Bild soll sich – auch aus
  einer gespeicherten und wieder geöffneten Datei – ohne die Notizen darauf auf eine andere
  Seite derselben PDF (oder in einen anderen Tab) bringen lassen:
  1. **Nur das Bild wählen:** Antippen eines Bildes mit dem Lasso wählt genau das Bild, nicht
     die Striche darauf (eine Schlinge wählt weiterhin alles, was darin liegt)
  2. **Über Seiten hinweg** mit Strg+C bzw. „Kopieren“ in der Lasso-Leiste und Strg+V auf der
     Zielseite (wie oben: mittig im sichtbaren Teil, danach gewählt; Größe wie das Original)
  3. **Originalbild in die Windows-Zwischenablage:** Ist genau ein Bild gewählt, legt
     „Kopieren“ das Bild in voller Auflösung (PNG) in die Zwischenablage – zum Einfügen in Word,
     PowerPoint usw. Die Kennung für „zuletzt Kopiertes“ (siehe oben) kommt zusätzlich hinein
     (eigenes Format neben dem Bild), damit Strg+V in Inkpane das Bild-Objekt in seiner Größe
     einfügt. Weil Strg+V das eigene Format nicht sieht, erkennt Inkpane das Bild zusätzlich an
     seinen Bildpunkten (dasselbe Bild = das kopierte Inkpane-Bild)
  4. **Ohne Werkzeugwechsel:** Rechtsklick (Maus) bzw. langes Drücken (Stift, Finger) auf ein
     Bild öffnet ein kleines Menü mit „Bild kopieren“ (wirkt wie 1 + 3). Das bestehende
     Seitenmenü per Rechtsklick auf die Seite bleibt außerhalb von Bildern erhalten. Langes
     Drücken heißt: ca. 0,45 s ruhig auf dem Bild; ein Strich, der so beginnt, wird verworfen
  - Gilt für Bilder, die mit Inkpane eingefügt wurden. Bilder, die im ursprünglichen PDF stecken
    (Seiteninhalt), lassen sich so nicht herauslösen
- **Bild aus Datei:** Knopf „Bild aus Datei“ in der Leiste des Werkzeugs „Objekt“
  (Dateidialog, mehrere Dateien möglich) und Bilddatei aus dem Explorer auf die Seite ziehen
  (mittig an der Stelle des Loslassens; neben der Seite: aktuelle Seite). PNG, JPEG, WebP, GIF
  (erstes Bild); Aufbereitung wie in Etappe 12

**Etappe 18 – Zirkel (umgesetzt in 0.19.0; Idee vom 08.12.2026)**

- Ziel: Kreisbögen und Kreise mit festem Radius um einen gewählten Mittelpunkt zeichnen – wie mit
  dem Schulzirkel an der Tafel (Konstruktionen, Mittelsenkrechte, Dreiecke aus drei Seiten)
- **Zirkel als drittes Hilfsmittel** neben Lineal und Geodreieck (gleicher Knopf, Wahl per
  langem Drücken bzw. Rechtsklick; Antippen blendet ein/aus). Gezeichnet von der Seite gesehen:
  Spitze, zwei Schenkel mit Gelenk und Griff, Mine mit Griffring; dazu der Kreis der Mine als
  feine gestrichelte Linie
- **Mittelpunkt setzen:** den Zirkel an Spitze oder Schenkeln mit dem Finger bzw. der Maus
  (mit dem Hand-Werkzeug auch mit dem Stift) verschieben. Alle Teile haben unabhängig vom Zoom
  einen Fangbereich von ca. 18 Bildschirmpunkten, damit der Finger nicht daneben die Ansicht
  verschiebt (seit 0.19.1). Die Spitze **rastet ein** auf Strichenden und Ecken (Anfang und
  Ende jedes Strichs, Ecken von Strecken, Rechtecken und Dreiecken) und **auf Gitterpunkte der
  Vorlage** (Kariert, Millimeterpapier, Koordinatensysteme; seit 0.19.1 nach der Prüfung vom
  08.12.2026 – ursprünglich nur Strichenden); Fangbereich ca. 14 Bildschirmpunkte, Strichenden
  gehen bei gleichem Abstand vor
- **Mit Finger bzw. Maus zeichnen** (seit 0.19.1): den **Griff** um die Spitze drehen zeichnet
  einen Bogen (wie beim Schulzirkel). An der **Mine** entscheidet die erste Bewegung: von der
  Spitze weg bzw. zu ihr hin stellt den Radius ein, seitlich zeichnet einen Bogen. Farbe und
  Stärke von Stift bzw. Textmarker (bei anderen Werkzeugen das zuletzt gewählte); gilt auch
  ohne „Mit Finger zeichnen“
- **Radius einstellen:** die Mine (Griffring) von der Spitze weg bzw. zu ihr hin ziehen; Anzeige
  „r = 4,5 cm“ (bezogen auf die Seite, wie die Skalen von Lineal und Geodreieck), rastet auf
  halbe Millimeter. Zusätzlich
  **als Zahl** im Menü des Knopfs (Feld „Radius des Zirkels“, cm mit Komma oder Punkt,
  0,5–50 cm; Entscheidung 08.12.2026). Der Radius gilt für alle Tabs und wird gemerkt
- **Zeichnen:** Stift bzw. Textmarker auf dem Zirkel oder nahe der Mine (bis ca. 22 px neben dem
  Griffring) aufsetzen – gezeichnet wird ein Bogen mit genau diesem Radius, beginnend an der
  Mine; der Bogen folgt dem Winkel der Stiftbewegung um die Spitze (auch über 360° zum vollen
  Kreis, mehr nicht), der Zirkel dreht mit, Gradanzeige des überstrichenen Winkels. Nur
  Antippen zeichnet nichts. Keine Formerkennung für Bögen
- Ergebnis ist ein gewöhnlicher Strich (Farbe und Stärke des Werkzeugs), wird gespeichert,
  lässt sich radieren, mit dem Lasso wählen und rückgängig machen. Der Zirkel selbst ist wie
  Lineal und Geodreieck ein Hilfsmittel: nicht gespeichert, im Präsentationsfenster umschaltbar
- **Kein Kreuz** am Mittelpunkt (Entscheidung 08.12.2026): Die Spitze zeigt den Mittelpunkt,
  solange der Zirkel eingeblendet ist; ein Kreuz zeichnet man bei Bedarf selbst

## 4. Nicht-funktionale Anforderungen

- Stiftlatenz so gering wie im Browser möglich; Zeichnen darf nie durch Rendern blockiert werden
- Flüssig bei PDFs mit 300+ Seiten
- Bedienung mit großen Schaltflächen, gut mit Stift und Finger treffbar
- Oberfläche schlicht und zurückhaltend; dunkles und helles Design (folgt Windows oder fest
  gewählt); das Präsentationsfenster ist immer neutral (nur die Seite)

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
| 8 | Bedienkomfort | Zuletzt geöffnet, Hinweis auf Kopie, Stift-Speicherplätze, Präsentationsvorschau, Schwarz-/Weißbild, Lage der Zeichenleiste, dunkle Seitendarstellung |
| 9 | Formen und Vorlagen | Form-Werkzeug, Formerkennung, Füllung, Lineaturen, Millimeterpapier, Koordinatensysteme, Datenformat 2 |
| 10 | Lasso-Auswahl | Auswählen, verschieben, skalieren, löschen, duplizieren, umfärben (0.11.0) |
| 11 | Standardobjekte | Notizzettel, Aufgabe, Schreibfeld, Gedanken- und Sprechblase; Objekte im Datenmodell (0.12.0) |
| 12 | Bilder | Bilder aus der Zwischenablage einfügen (0.13.0) |
| 13 | Ebenen und Koordinatensystem | Nach vorne/hinten schicken, zwei Koordinatensysteme I. Quadrant je Seite |
| 14 | Seiten drehen und Radierergrößen | Seiten um 90° drehen (auch leere Seiten ins Querformat), Radierer klein/mittel/groß |
| 15 | Lineal und Geodreieck | Anlegen, drehen, am Rand entlang zeichnen |
| 16 | Leeres Dokument | Neues Dokument ohne PDF, als neue PDF speichern |
| 17 | Kopieren, Einfügen, Bild aus Datei | Lasso-Auswahl kopieren/ausschneiden/einfügen, Bilder per Dateidialog und Ziehen |
| 18 | Zirkel | Mittelpunkt setzen, Radius einstellen, Kreisbögen und Kreise zeichnen |
| – | Textfelder (optional) | Getippter Text, nur bei Bedarf |

Nach Etappe 3 ist Inkpane bereits im Unterricht einsetzbar (ohne Speichern).

## 6. Offene Fragen

- ~~Laserpointer beim Hover oder als Werkzeug?~~ Entschieden (Etappe 6): als Werkzeug (bzw.
  Seitentaste); mit diesem Werkzeug erscheint er auch beim Schweben des Stifts
- ~~Tastenkürzel?~~ Entschieden (Etappe 6), siehe 3.10. Ob die eigene Presenter-Fernbedienung
  andere Tasten sendet, zeigt die Prüfung im Unterricht
- ~~Hintergrundvorlagen für leere Seiten?~~ Entschieden: Lineatur, Millimeterpapier und zwei
  Koordinatensysteme kommen in Etappe 9 (siehe 3.12)
- ~~Schwarzbild per Taste?~~ Entschieden (01.12.2026): B und „.“ schalten standardmäßig das
  Schwarzbild (wie bei Presenter-Fernbedienungen), Einfrieren bleibt auf F; in den Einstellungen
  umstellbar
- ~~Seiten zwischen zwei geöffneten PDFs kopieren?~~ Entschieden (01.12.2026): nicht nötig,
  nicht geplant
- ~~Standardobjekte: Handschrift oder getippter Text?~~ Entschieden (02.12.2026): Handschrift
  reicht; Textfelder sind als optionales Vorhaben vermerkt (siehe 3.12)
- ~~Datenmodell für Objekte neben Strichen?~~ Entschieden (02.12.2026), siehe
  `decisions/004-objekte.md`: Formen sind Striche mit Formangabe, Objekte und Bilder werden eine
  eigene Elementart
- ~~Bilder aus der Zwischenablage?~~ Aufgenommen (02.12.2026) als Etappe 12, umgesetzt in 0.13.0
