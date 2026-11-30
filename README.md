# Inkpane

Schlankes PDF-Präsentations- und Zeichenwerkzeug für das Surface Pro mit Surface Slim Pen 2.
Läuft als installierbare, vollständig offline nutzbare Web-App in Microsoft Edge.

## Entwicklung

```
npm install       # Abhängigkeiten installieren
npm run dev       # Entwicklungsserver (ohne Service Worker)
npm run build     # Produktionsbuild nach dist/
npm run preview   # Build lokal ausliefern – zum Testen von Offline-Betrieb und Installation
npm run test      # Tests
npm run lint      # Typprüfung und Linting
node scripts/make-test-pdf.mjs test-pdfs   # Test-PDFs erzeugen (320 Seiten, 4:3-Folien)
```

`npm run dev` und `npm run build` kopieren vorher die PDF.js-Ressourcen (Schriften, CMaps,
WASM) nach `public/pdfjs/`, damit sie offline mitgeliefert werden.

## Installieren

Inkpane wird über GitHub Pages ausgeliefert: **https://marvglow.github.io/inkpane/** in Edge
öffnen und über „Apps → Inkpane installieren“ installieren. Danach läuft es offline. Neue
Versionen erscheinen nach jedem Push auf `main` (Workflow `.github/workflows/deploy.yml`) und
werden in der App über „Neue Version verfügbar“ übernommen.

Einmalig im Repository einstellen: Settings → Pages → Source: „GitHub Actions“.

Lokal testen: `npm run build`, dann `npm run preview` und `http://localhost:4173` öffnen.

## Präsentieren

„Präsentieren“ öffnet das Präsentationsfenster auf dem externen Bildschirm (Edge fragt beim
ersten Mal nach der Berechtigung „Fensterverwaltung“). Für Vollbild einmal im
Präsentationsfenster tippen oder klicken (oder F11). Ohne dieses Tippen geht es nur, wenn Edge
für Inkpane den automatischen Vollbildmodus erlaubt (Websiteberechtigung, falls die
Edge-Version sie anbietet; noch nicht auf dem Surface geprüft).

## Dokumentation

- [Spezifikation](docs/SPEC.md)
- [Architektur](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Entscheidungen](docs/decisions/)
- [Changelog](CHANGELOG.md)
