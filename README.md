# Social-Media-Dashboard

Zahlen aller Marken aus Metricool, als Webseite auf GitHub Pages:
https://ksummerat.github.io/social-media-dashboard/

- `index.html`, `style.css`, `app.js`: die Seite
- `data/data.json`: die Tageswerte je Kanal
- `scripts/merge_metricool.py`: fügt eine Metricool-Antwort in `data/data.json` ein

Die Zahlen holt jeden Morgen ein geplanter Claude-Task über die Metricool-Verbindung
(ohne Metricool-API), schreibt sie mit dem Skript ein und lädt sie hier hoch.
