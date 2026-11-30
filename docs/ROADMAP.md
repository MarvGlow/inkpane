# Inkpane – Roadmap

Stand: 30.11.2026

| # | Etappe | Status |
|---|--------|--------|
| 0 | Gerüst | ✅ abgeschlossen (30.11.2026) |
| 1 | Anzeigen | ⏳ als Nächstes |
| 2 | Zeichnen | offen |
| 3 | Präsentieren | offen |
| 4 | Speichern | offen |
| 5 | Seiten | offen |
| 6 | Extras | offen |
| 7 | Feinschliff | offen |

## Etappe 0 – Gerüst (abgeschlossen)

- Vite + TypeScript (strikt), ESLint, Vitest
- PWA: Manifest, Icons, Service Worker mit vollständigem Precache, Update nur auf Knopfdruck
- Bedienansicht als Platzhalter mit Offline-Status und Systemprüfung der Browser-APIs
- Offline-Betrieb im Browser geprüft: Nach dem ersten Laden startet die App ohne Server

## Nächste Schritte – Etappe 1 (Anzeigen)

1. `pdfjs-dist` und `pdf-lib` installieren; PDF.js-Worker, CMaps und Standardschriften lokal
   bündeln und prüfen, dass sie im Precache landen (`dist/sw.js`)
2. PDF öffnen per Dateidialog (File System Access API) und Drag & Drop
3. Seitenansicht mit flüssigem Scrollen, nur sichtbare Seiten rendern, Seiten-Cache
4. Zwei-Finger-Zoom, Miniaturen, Tabs für mehrere Dokumente
5. Test mit einem PDF mit 300+ Seiten

## Noch zu prüfen

- Installation auf dem Surface aus Edge (über `npm run preview` bzw. später GitHub Pages)
- Wo die App dauerhaft ausgeliefert wird (GitHub Pages?) – vor Etappe 3 entscheiden
