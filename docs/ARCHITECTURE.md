# Inkpane – Architektur

Stand: Etappe 0 (Gerüst) · 30.11.2026

## Überblick

Inkpane ist eine Single-Page-App ohne UI-Framework (siehe `decisions/001-web-app.md`).
Vite bündelt TypeScript und CSS; `vite-plugin-pwa` (Workbox, Modus `generateSW`) erzeugt
Service Worker und Web-App-Manifest.

```
index.html ──► src/main.ts
                 ├─ app/shell.ts          Bedienansicht (Werkzeugleiste, Arbeitsfläche, Statusleiste)
                 │    ├─ app/dom.ts       h()-Helfer zum Erzeugen von DOM-Elementen
                 │    └─ app/capabilities.ts  Prüfung der benötigten Browser-APIs
                 └─ pwa/register.ts       Service-Worker-Registrierung
                      └─ pwa/status.ts    Offline-Zustände und ihre Anzeigetexte
```

## Verzeichnisse

| Pfad | Inhalt |
|------|--------|
| `src/app/` | Bedienansicht und allgemeine UI-Helfer |
| `src/pwa/` | Offline-Cache, Updates |
| `src/styles/` | CSS (Systemschrift, helles und dunkles Design über `prefers-color-scheme`) |
| `public/icons/` | App-Icons, erzeugt mit `npm run icons` (`scripts/generate-icons.mjs`) |
| `docs/` | Spezifikation, Architektur, Roadmap, Entscheidungen |

Geplante Module späterer Etappen (Namen vorläufig):

| Etappe | Modul | Aufgabe |
|--------|-------|---------|
| 1 | `src/pdf/` | Laden und Rendern mit `pdfjs-dist`, Seiten-Cache, Miniaturen |
| 1 | `src/tabs/` | Geöffnete Dokumente als Tabs |
| 2 | `src/ink/` | Strichmodell (Vektoren), Zeichen-Canvas, Werkzeuge, Rückgängig |
| 3 | `src/present/` | Präsentationsfenster, Fensterkommunikation, Einfrieren |
| 4 | `src/save/` | Export mit `pdf-lib`, PDF-Anmerkungen, eingebettete Strichdaten |

## Offline-Cache

- Workbox legt beim Installieren **alle** Build-Dateien in den Precache
  (`globPatterns` in `vite.config.ts`, inklusive `.mjs`, `.bcmap`, `.pfb`, `.woff2` für den
  späteren PDF.js-Worker, CMaps und Standardschriften).
- Es gibt bewusst **kein** Runtime-Caching und keine Netzwerkzugriffe zur Laufzeit.
- Navigationen fallen auf `index.html` zurück.
- **Updates werden nicht automatisch eingespielt** (`registerType: 'prompt'`): Liegt eine neue
  Version bereit, zeigt die Statusleiste „Neue Version verfügbar“ mit einem Knopf. So lädt die
  App nie unerwartet mitten in einer Präsentation neu.
- Im Entwicklungsserver (`npm run dev`) ist der Service Worker abgeschaltet; den Offline-Betrieb
  prüft man mit `npm run build` und `npm run preview`.

## Installation

Das Manifest (`vite.config.ts`) verwendet relative Pfade (`base: './'`), damit die App unter
`localhost` und unter einem Unterpfad (z. B. GitHub Pages) installierbar ist.
`display_override: window-controls-overlay` erlaubt später eine Werkzeugleiste in der Titelleiste.
Der Eintrag `file_handlers` für „Öffnen mit Inkpane“ folgt in Etappe 7.

## Fenster-Kommunikation

Folgt in Etappe 3 (Präsentationsfenster).

## Tests und Prüfungen

- `npm run test` – Vitest mit jsdom, Testdateien liegen als `*.test.ts` neben dem Code
- `npm run lint` – `tsc --noEmit` (strikt) und ESLint mit `typescript-eslint`
