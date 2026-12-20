# Social-Media-Dashboard

Zahlen aller Marken aus Metricool, als Webseite auf GitHub Pages.

- `index.html`, `style.css`, `app.js`: die Seite
- `data/data.json`: die Tageswerte (wird automatisch aktualisiert)
- `scripts/fetch_metricool.py`: holt die Zahlen über die Metricool-API
- `.github/workflows/update.yml`: läuft jeden Morgen um 7 Uhr (Wiener Zeit) und lässt sich unter „Actions“ auch von Hand starten

Benötigtes Secret: `METRICOOL_TOKEN` (Metricool → Kontoeinstellungen → API).
