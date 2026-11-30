# Inkpane – Hinweise für Claude

Inkpane ist ein schlankes PDF-Präsentations- und Zeichenwerkzeug für das Surface Pro mit
Surface Slim Pen 2. Es läuft als installierbare, **vollständig offline nutzbare** Web-App (PWA) in
Microsoft Edge. Vorbild ist „Documents“ für iOS: PDFs flüssig zeigen, mit dem Stift darauf
zeichnen, Seiten auf dem Beamer/Smartboard einfrieren.

## Technik

- TypeScript, Vite, kein UI-Framework (Vanilla-DOM, siehe docs/decisions/001-web-app.md)
- PDF anzeigen: `pdfjs-dist` · PDF schreiben: `pdf-lib`
- Zeichnen: Canvas + Pointer Events (Druck, Neigung, Radierer-Ende, Seitentaste)
- Zweites Fenster auf dem externen Bildschirm: Window Management API + Fullscreen API
- Dateien: File System Access API (Edge), File Handling API für „Öffnen mit Inkpane“
- Offline: Service Worker cached die komplette App inklusive PDF.js-Worker und Schriften

## Befehle

- `npm install` – Abhängigkeiten installieren
- `npm run dev` – Entwicklungsserver
- `npm run build` – Produktionsbuild nach `dist/`
- `npm run test` – Tests (Vitest)
- `npm run lint` – Typprüfung und Linting

## Dokumentation (nur bei Bedarf lesen)

- `docs/SPEC.md` – Funktionsumfang und Anforderungen, Etappenplan
- `docs/ARCHITECTURE.md` – Module, Datenfluss, Fenster-Kommunikation
- `docs/ROADMAP.md` – Status der Etappen, nächste Schritte
- `docs/decisions/` – Entscheidungsnotizen (warum etwas so ist)
- `CHANGELOG.md` – Entwicklungshistorie pro Version

## Arbeitsregeln

1. **Eine Etappe bzw. Aufgabe pro Sitzung.** Vor dem Start die betroffenen Abschnitte in
   `docs/SPEC.md` lesen, nicht das ganze Repository.
2. **Offline zuerst.** Keine CDNs, keine externen Schriften, keine Laufzeit-Netzwerkaufrufe.
   Alles wird gebündelt und vom Service Worker gecacht.
3. **Originaldateien nie überschreiben.** Gespeichert wird immer eine Kopie (siehe SPEC, Speichern).
4. **Stiftgefühl hat Vorrang.** Zeichnen läuft über einen eigenen Canvas-Layer; keine Arbeit
   im Pointer-Event-Handler, die das Rendern blockiert. `getCoalescedEvents()` nutzen.
5. **Präsentationsfenster zeigt nur die Seite.** Keine Werkzeugleisten, Tabs oder Cursor.
6. **Keine bestehenden Entscheidungen still umwerfen.** Wer eine Entscheidung aus
   `docs/decisions/` ändern will, schlägt das vor und legt eine neue Notiz an.
7. **Nach jeder abgeschlossenen Etappe:**
   - `docs/ROADMAP.md` aktualisieren (Status, nächste Schritte)
   - `CHANGELOG.md` ergänzen
   - prüfen, ob `docs/SPEC.md` und `docs/ARCHITECTURE.md` noch stimmen
   - einen Git-Commit mit aussagekräftiger Nachricht vorschlagen
8. Sprache: Dokumentation und UI-Texte auf Deutsch, Code und Bezeichner auf Englisch.

## Zielumgebung

Surface Pro, Windows 11, Microsoft Edge (aktuell), Surface Slim Pen 2, externer Bildschirm
bzw. Smartboard als erweiterter Desktop. Andere Browser müssen nicht unterstützt werden.
