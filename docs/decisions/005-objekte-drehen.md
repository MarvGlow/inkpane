# 005 – Beim Seitendrehen drehen Objekte und Bilder mit

Datum: 07.12.2026 · Status: angenommen (umgesetzt in 0.15.1)

## Kontext

Etappe 14 (0.15.0) dreht Seiten um 90°. Laut SPEC 3.13 drehten dabei Striche und Formen mit,
Objekte und Bilder blieben aber **aufrecht** (nur ihre Lage drehte sich). Die Prüfung auf dem
Surface (07.12.2026) zeigte das Problem: Auf einer karierten Seite mit eingefügten Bildern
(Aufgabentext, Notizzettel) und Schrift darauf stand die Schrift nach zweimaligem Drehen auf dem
Kopf, die Bilder nicht. Bild und Schrift passten nicht mehr zusammen. Weil die Schrift dann
mitten auf den Bildern lag, wählte das Lasso beim Antippen beides zusammen; die Inhalte ließen
sich kaum noch trennen.

## Entscheidung

1. **Seite drehen dreht alles mit**, wie bei einem gedrehten Blatt Papier: Striche, Formen,
   Standardobjekte (samt Kopf „Aufgabe“) und Bilder.
2. Ein Objekt bekommt dafür das optionale Feld `rotation` (90, 180, 270; im Uhrzeigersinn).
   `x`, `y`, `w`, `h` bleiben das umgebende Rechteck auf der Seite (gedreht). Treffer, Abdeckung,
   Lasso und Skalieren arbeiten weiter mit diesem Rechteck und brauchen keine Sonderwege.
3. Gezeichnet wird das Objekt **aufrecht in seinem Rahmen** (`objectFrame`: dasselbe Objekt mit
   Ursprung 0, 0 und ungetauschter Breite/Höhe) und dann mit einer Matrix auf die Seite
   abgebildet – auf dem Bildschirm per Canvas-Transformation, in der Kopie über dieselbe Matrix
   im Erscheinungsbild der Anmerkung.
4. **Datenformat Version 5:** Objekte tragen `rotation`. Gelesen werden 1 bis 5. Ältere
   Inkpane-Versionen lesen Version 5 nicht (wie bei 004 hinnehmbar, Inkpane aktualisiert sich
   selbst).

Verworfen:

- Objekte aufrecht lassen (bisherige SPEC): Bild und Schrift darauf passen nach dem Drehen nicht
  mehr zusammen (siehe Kontext).
- Nur Bilder mitdrehen, Standardobjekte aufrecht lassen: Auch auf Notizzetteln und Aufgaben steht
  Schrift; zwei Regeln wären schwerer zu verstehen.
- Beliebige Drehwinkel für Objekte (z. B. mit dem Lasso drehen): nicht gewünscht; nur
  Vierteldrehungen über „Seite drehen“.
