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

Installieren: `npm run build`, dann `npm run preview`, `http://localhost:4173` in Edge öffnen und
über „Apps → Inkpane installieren“ installieren.

## Dokumentation

- [Spezifikation](docs/SPEC.md)
- [Architektur](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Entscheidungen](docs/decisions/)
- [Changelog](CHANGELOG.md)
