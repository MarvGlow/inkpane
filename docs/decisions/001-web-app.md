# 001 – Inkpane als offline-fähige Web-App (PWA)

Datum: 30.11.2026 · Status: angenommen

## Kontext

Inkpane soll auf einem Surface Pro mit Slim Pen 2 PDFs zeigen, darauf zeichnen und ein
separates Präsentationsfenster auf einem externen Bildschirm steuern. Es wird mit Claude Code
(Pro-Plan) entwickelt; Einrichtungsaufwand und Kontingent sollen gering bleiben. Die App muss
ohne Internet funktionieren.

## Optionen

1. **Native Windows-App** (C#, .NET, WinUI/UWP mit InkCanvas)
   - beste Stiftlatenz, volle Stiftfunktionen inkl. Haptik
   - Visual Studio, aufwendigeres Setup, längere Build-Zyklen, mehr Code pro Funktion
2. **Web-App als PWA** (TypeScript, PDF.js, pdf-lib, Canvas, Pointer Events)
   - läuft in Edge, schnell aufgesetzt, sofort testbar, große Bibliotheksauswahl
   - minimal höhere Stiftlatenz; manche Stiftfunktionen (obere Taste, Haptik) evtl. nicht nutzbar
3. **Electron/Tauri** – Web-Technik im eigenen Programmfenster
   - mehr Systemzugriff, aber zusätzliche Komplexität ohne klaren Gewinn für die Anforderungen

## Entscheidung

Option 2: Web-App als installierbare PWA, optimiert für Microsoft Edge. Kein UI-Framework,
sondern TypeScript mit direktem DOM-Zugriff, damit das Zeichnen nicht durch
Framework-Rendering ausgebremst wird und der Code überschaubar bleibt.

## Begründung

- Alle Kernanforderungen sind mit Browser-APIs abgedeckt: Pointer Events (Druck, Neigung,
  Radierer), Window Management + Fullscreen API (Vollbild auf dem zweiten Bildschirm),
  File System Access API (Kopie neben dem Original speichern), Service Worker (offline)
- Schnellster Weg zu einem ausprobierbaren Ergebnis; gut geeignet für schrittweise Entwicklung
  mit Claude Code
- Wechsel zu Electron/Tauri bleibt möglich, da der Großteil des Codes wiederverwendbar ist

## Konsequenzen

- Zielbrowser ist ausschließlich Edge; andere Browser werden nicht getestet
- Die App muss einmalig über eine HTTPS-Adresse (z. B. GitHub Pages) oder `localhost`
  ausgeliefert werden, um installiert zu werden; danach läuft sie offline
- Stiftlatenz wird in Etappe 2 bewertet; ist sie unbefriedigend, wird eine neue Entscheidung
  (z. B. Tauri oder nativ) geprüft. **Ergebnis (30.11.2026):** Auf dem Surface Pro mit Slim Pen 2
  ist keine Verzögerung merklich; die Entscheidung bleibt bestehen
- Nicht nutzbare Stiftfunktionen werden in der Spezifikation dokumentiert (Stand Etappe 2:
  obere Taste und Haptik nicht nutzbar, siehe SPEC 3.4)
