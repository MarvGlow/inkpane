# Inkpane – Spezifikation

Stand: 30.11.2026 · Version der Spezifikation: 0.1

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
- **Einpassen:** Die Seite wird unter Erhalt des Seitenverhältnisses so groß wie möglich
  dargestellt (z. B. A4 hochkant oder 4:3-Folie auf 16:9-Smartboard); freie Ränder in einer
  einstellbaren Farbe (Standard: Schwarz). Inkpane übernimmt das selbst, weil Smartboards dies
  nicht zuverlässig tun
- Die Präsentation wird in voller Bildschirmauflösung gerendert (Pixeldichte berücksichtigen),
  damit Text auch auf großen Displays scharf ist
- Optional: Breite einpassen (für hochkante Seiten), Ansicht folgt dann dem Scrollen
- Präsentationsfenster zeigt **keine** Werkzeugleisten, Tabs, Miniaturen oder Mauszeiger

### 3.3 Einfrieren

- Knopf „Einfrieren“: Das Präsentationsfenster hält die aktuelle Seite samt Zeichnungen fest
- Währenddessen kann in der Bedienansicht frei geblättert, gezeichnet und vorbereitet werden,
  auch in anderen Tabs
- Knopf „Freigeben“: Das Präsentationsfenster springt zur aktuellen Ansicht der Bedienansicht
- Eingefrorener Zustand ist in der Bedienansicht deutlich sichtbar (z. B. farbiger Rahmen)
- Optional: Tastenkürzel zum Einfrieren/Freigeben

### 3.4 Zeichenwerkzeuge

- **Stift:** druckempfindlich, Grundfarben (Schwarz, Blau, Rot, Grün) plus frei wählbare Farbe,
  3 Strichstärken mit einem Tipp erreichbar
- **Textmarker:** halbopak (ca. 30–40 % Deckkraft), Gelb, Grün, Pink, Blau, Orange; Striche
  übermalen den Text nicht deckend und dunkeln bei Überlappung nicht unnatürlich nach
- **Radierer:** Striche ganz entfernen; automatisch aktiv beim Umdrehen des Stifts (Radierer-Ende)
- **Laserpointer:** leuchtender Punkt mit kurzer Nachleuchtspur, wird nicht gespeichert, ist im
  Präsentationsfenster sichtbar
- **Zoom:** Zwei-Finger-Zoom in der Bedienansicht; Lupen-/Zoomfunktion, die einen Ausschnitt
  auch im Präsentationsfenster vergrößert zeigt
- **Seitentaste des Stifts:** frei belegbar (Standard: Radierer, solange gedrückt)
- Hinweis: Die obere Taste des Slim Pen 2 (Bluetooth-Klick) und das haptische Feedback sind für
  Web-Apps voraussichtlich nicht nutzbar; das wird in Etappe 2 geprüft und dokumentiert

### 3.5 Eingabe und Handballenerkennung

- Nur der **Stift zeichnet**; Finger scrollen, blättern und zoomen
- Berührungen, während der Stift in der Nähe ist (Hover), werden ignoriert
- Optional: Einstellung „Mit Finger zeichnen“ für den Notfall

### 3.6 Rückgängig und Wiederholen

- Je geöffnetem Dokument die **letzten 20 Schritte** (einstellbar 10–50)
- Ein Schritt = ein Strich, eine Radierung, eine Seitenoperation
- Die Strichdaten sind Vektoren und klein; die Begrenzung dient vor allem der Übersicht

### 3.7 Seiten bearbeiten

- **Seite duplizieren:** gleiche Maße, Inhalt und Zeichnungen, direkt hinter der aktuellen Seite
- **Leere Seite einfügen:** übernimmt Format und Ausrichtung der aktuellen Seite
  (z. B. A4 hochkant, 16:9-Folie); Hintergrund weiß, optional kariert oder liniert
- Seiten löschen und verschieben (über die Miniaturen)

### 3.8 Speichern

- Das **Original wird nie verändert**
- Gespeichert wird eine Kopie im selben Ordner, Name: `<Original>_inkpane.pdf`
  (existiert sie schon, wird sie aktualisiert)
- Zeichnungen werden als **echte PDF-Anmerkungen** (Ink-/Highlight-Annotationen) geschrieben,
  damit sie in Edge, Acrobat usw. sichtbar sind
- Zusätzlich werden die Inkpane-Strichdaten in der Kopie eingebettet, sodass sie beim erneuten
  Öffnen in Inkpane **wieder bearbeitbar** sind
- Automatisches Zwischenspeichern (lokal in der App), damit bei Absturz nichts verloren geht
- Speichern über Knopf und Strg+S

### 3.9 Offline und Installation

- Installierbar als App (Startmenü-Eintrag, eigenes Fenster, „Öffnen mit“ für PDFs)
- Nach der Installation **ohne Internet** voll funktionsfähig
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
- Hintergrundvorlagen für leere Seiten: reicht weiß/kariert/liniert?
