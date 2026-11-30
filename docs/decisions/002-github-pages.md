# 002 – Auslieferung über GitHub Pages

Datum: 01.12.2026 · Status: angenommen

## Kontext

Inkpane muss einmalig über HTTPS (oder `localhost`) ausgeliefert werden, damit Edge es als App
installieren kann (siehe 001). Danach läuft es offline; Updates holt der Service Worker, sobald
wieder Internet da ist. Offen war, wo die App dauerhaft liegt.

## Optionen

1. **GitHub Pages** – das Repository liegt ohnehin auf GitHub; kostenlos, HTTPS, Veröffentlichung
   per GitHub Actions bei jedem Push
2. Eigener Webserver bzw. Schulserver – mehr Aufwand, Zertifikate, Pflege
3. Nur lokal (`npm run preview`) – reicht zum Testen, aber kein bequemer Weg für Updates auf
   dem Surface

## Entscheidung

Option 1: Ein Workflow (`.github/workflows/deploy.yml`) führt bei jedem Push auf `main`
Typprüfung, Linting, Tests und Build aus und veröffentlicht `dist/` auf GitHub Pages
(`https://marvglow.github.io/inkpane/`).

## Konsequenzen

- Der Build verwendet relative Pfade (`base: './'`), damit die App unter dem Unterpfad
  `/inkpane/` läuft (war seit Etappe 0 so vorbereitet)
- Einmalig muss im Repository „Settings → Pages → Source: GitHub Actions“ eingestellt werden;
  bei einem privaten Repository setzt GitHub Pages ein kostenpflichtiges Konto voraus
- Jeder Push auf `main` ist eine Veröffentlichung. Die App spielt Updates nicht von selbst ein,
  sondern zeigt „Neue Version verfügbar“ (kein Neuladen mitten im Unterricht)
- Zur Laufzeit gibt es weiterhin keine Netzwerkzugriffe; GitHub Pages wird nur für Installation
  und Updates gebraucht
