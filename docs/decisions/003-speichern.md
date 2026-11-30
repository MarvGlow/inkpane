# 003 – Speichern: Kopie, PDF-Anmerkungen und eingebettete Strichdaten

Datum: 01.12.2026 · Status: angenommen

## Kontext

Die SPEC (3.8) verlangt: Original nie verändern, Kopie `<Original>_inkpane.pdf` im selben
Ordner, Zeichnungen als echte PDF-Anmerkungen, zusätzlich eingebettete Strichdaten zum
Weiterbearbeiten, automatisches Zwischenspeichern. Offen war, wie das mit den Mitteln einer
Web-App in Edge umsetzbar ist.

## Entscheidungen

1. **Speicherort über den Speichern-Dialog.** Die File System Access API erlaubt nicht, ohne
   Rückfrage eine neue Datei neben einer geöffneten anzulegen (dafür bräuchte es Zugriff auf den
   ganzen Ordner). Beim ersten Speichern eines Originals öffnet sich daher der Speichern-Dialog
   **im Ordner des Originals** mit dem Namen `<Original>_inkpane.pdf` – ein Klick auf
   „Speichern“ genügt; gibt es die Kopie schon, fragt Edge nach dem Ersetzen. Danach speichert
   Strg+S in derselben Sitzung ohne Dialog. Wird eine Inkpane-Kopie geöffnet, speichert Inkpane
   direkt in diese Datei (Edge fragt einmal nach der Schreibberechtigung).
   Verworfen: Ordnerzugriff (`showDirectoryPicker`) – eine zusätzliche, ungewohnte Rückfrage je
   Ordner und mehr Rechte als nötig.
2. **Ink-Anmerkungen mit eigenem Erscheinungsbild.** Je Strich eine `/Ink`-Anmerkung mit
   `/InkList` (Rohpunkte) und einem Appearance Stream, der den Strich genau wie in Inkpane zeigt
   (geglättet, wechselnde Breite als gefüllte Fläche). Der Textmarker ist ebenfalls eine
   Ink-Anmerkung (40 % deckend, Multiplizieren) – `/Highlight`-Anmerkungen setzen markierten
   Text voraus (QuadPoints) und passen nicht zu freihändigen Strichen.
3. **Strichdaten als Dateianhang** `inkpane-strokes.json` (Namensbaum `EmbeddedFiles`). PDF.js
   liest Anhänge ohne zusätzliches Einlesen der Datei; in Acrobat ist der Anhang sichtbar und
   erklärt sich über seine Beschreibung. Verworfen: eigener Eintrag im Katalog (PDF.js kommt
   nicht heran, pdf-lib müsste jede Datei beim Öffnen komplett einlesen).
4. **Beim Wiederöffnen werden die Inkpane-Anmerkungen entfernt**, bevor PDF.js die Datei
   anzeigt – sonst wären die Striche doppelt zu sehen (im PDF-Bild und als bearbeitbare
   Zeichnung). Erkannt werden sie am eigenen Schlüssel `/Inkpane` bzw. an der Kennung
   `/NM (inkpane-…)`; fremde Anmerkungen bleiben unangetastet.
5. **pdf-lib läuft in einem Web Worker**, weil es das ganze PDF einliest und neu schreibt
   (bei großen Dateien bis zu einigen Sekunden). So stockt weder Stift noch Rendern.
6. **Zwischenspeichern in IndexedDB** (je Dokument ein Eintrag mit den Strichdaten und, falls
   vorhanden, dem Datei-Handle), 1,5 s nach der letzten Änderung und beim Verlassen der Seite.
   Nach dem Speichern oder bewusstem Verwerfen wird der Eintrag gelöscht.

## Konsequenzen

- Das erste Speichern eines Originals braucht einen Klick im Dialog. Wird stattdessen ein anderer
  Ordner oder Name gewählt, gilt dieser für die Sitzung. Das Original selbst lehnt Inkpane ab.
- Ohne File System Access API (nicht Edge) wird die Kopie heruntergeladen.
- Überlappende Textmarker-Striche dunkeln in anderen Programmen leicht nach (jede Anmerkung ist
  für sich halbtransparent); in Inkpane selbst nicht.
- Geschützte (verschlüsselte) PDFs können nicht als Kopie gespeichert werden; Inkpane meldet das.
- pdf-lib schreibt die Datei vollständig neu (kein inkrementelles Speichern); Inhalt und fremde
  Anmerkungen bleiben erhalten, die Dateistruktur kann sich ändern.
