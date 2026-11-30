# Changelog

Alle nennenswerten Änderungen an Inkpane. Format angelehnt an
[Keep a Changelog](https://keepachangelog.com/de/1.1.0/).

## [0.1.0] – 30.11.2026 – Etappe 0: Gerüst

### Hinzugefügt

- Projektgerüst mit Vite, TypeScript (strikt), ESLint und Vitest
- Installierbare PWA: Web-App-Manifest, App-Icons (erzeugt mit `npm run icons`)
- Service Worker (Workbox) cacht die komplette App vorab; kein Netzwerkzugriff zur Laufzeit
- Updates werden nur angezeigt und auf Knopfdruck eingespielt, nie automatisch
- Bedienansicht als Platzhalter mit Offline-Status in der Statusleiste
- Systemprüfung: zeigt, welche benötigten Browser-APIs verfügbar sind
- Helles und dunkles Design über die Systemeinstellung
- Dokumentation: `docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, dieses Changelog
