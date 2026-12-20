#!/usr/bin/env python3
"""Fügt eine Metricool-Antwort (getAnalyticsDataByMetrics) in data/data.json ein.

Aufruf:  python3 scripts/merge_metricool.py <kanal> < antwort.json
         python3 scripts/merge_metricool.py --finish     (setzt den Zeitstempel)

<kanal> ist einer der Schlüssel aus CHANNELS (z. B. fc_ig). Die Antwort ist das
JSON genau so, wie Metricool es liefert: {"headers":[{"columns":[...]}],"rows":[...]}.
Vorhandene Tage bleiben erhalten, nur gelieferte Werte werden überschrieben.
"""
import datetime as dt
import json
import os
import sys
from zoneinfo import ZoneInfo

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "data.json")

CHANNELS = {
    "fc_ig": ("Dein FoodCoach", "instagram", "6665149", "@deinfoodcoachcom"),
    "fc_fb": ("Dein FoodCoach", "facebook", "6665149", "Facebook-Seite"),
    "fc_tk": ("Dein FoodCoach", "tiktok", "6665149", "@chefkurtsummer"),
    "fc_yt": ("Dein FoodCoach", "youtube", "6665149", "YouTube-Kanal"),
    "km_ig": ("kurtsummermarketing", "instagram", "6762155", "@kurtsummermarketing"),
    "km_fb": ("kurtsummermarketing", "facebook", "6762155", "Facebook-Seite"),
    "km_yt": ("kurtsummermarketing", "youtube", "6762155", "YouTube-Kanal"),
    "ff_tk": ("Fantastische Fakten Essen", "tiktok", "7825678", "@fantastischefaktenessen"),
    "gk_ig": ("GastroKICommunity", "instagram", "8094635", "@gastrokicommunity"),
    "gk_fb": ("GastroKICommunity", "facebook", "8094635", "Facebook-Seite"),
    "pw_ig": ("Prompt Werk", "instagram", "9102895", "@prompt__werk"),
    "pw_fb": ("Prompt Werk", "facebook", "9102895", "Facebook-Seite"),
}

# Metricool-Felder je Netzwerk -> Spalten der Webseite
METRICS = {
    "instagram": {"IGEV01": "followers", "IGEV43": "gained", "IGEV44": "lost", "IGEV05": "views",
                  "IGEV06": "reach", "IGEV37": "content", "IGEV38": "interactions"},
    "facebook": {"FBEV17": "followers", "FBEV47": "gained", "FBEV48": "lost", "FBEV49": "views",
                 "FBEV03": "pageViews", "FBEV33": "content", "FBEV34": "interactions"},
    "tiktok": {"TKEV07": "followers", "TKEV16": "gained", "TKEV17": "lost", "TKEV12": "views",
               "TKEV11": "reach", "TKEV01": "content", "TKEV06": "interactions"},
    "youtube": {"YTEV01": "followers", "YTEV05": "gained", "YTEV06": "lost", "YTEV02": "views",
                "YTEV04": "content", "YTEV10": "likes", "YTEV12": "comments"},
}


def load():
    try:
        with open(OUT, encoding="utf-8") as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return {"updated": None, "channels": [], "errors": []}


def save(data):
    order = list(CHANNELS)
    data["channels"].sort(key=lambda c: order.index(c["key"]) if c["key"] in order else 99)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))


def merge(key, answer):
    if key not in CHANNELS:
        sys.exit(f"Unbekannter Kanal: {key}. Erlaubt: {', '.join(CHANNELS)}")
    brand, network, _, handle = CHANNELS[key]
    if isinstance(answer, dict) and "result" in answer and "headers" not in answer:
        answer = answer["result"]
    if isinstance(answer, str):
        answer = json.loads(answer)
    headers, rows = answer.get("headers"), answer.get("rows")
    if not headers or rows is None:
        sys.exit("Die Antwort enthält keine Tabelle (headers/rows).")
    cols = headers[0]["columns"]
    names = METRICS[network]
    data = load()
    ch = next((c for c in data["channels"] if c["key"] == key), None)
    if ch is None:
        ch = {"key": key, "brand": brand, "network": network, "handle": handle, "days": {}}
        data["channels"].append(ch)
    n = 0
    for r in rows:
        rec = dict(zip(cols, r))
        s = str(rec.get("evdate", ""))
        if len(s) != 8:
            continue
        day = f"{s[:4]}-{s[4:6]}-{s[6:]}"
        target = ch["days"].setdefault(day, {})
        for mid, field in names.items():
            v = rec.get(mid)
            if v is None or v == "":
                continue
            fv = float(v)
            target[field] = int(fv) if fv.is_integer() else round(fv, 2)
        n += 1
    ch["days"] = dict(sorted(ch["days"].items()))
    save(data)
    print(f"{key}: {n} Tage eingefügt, insgesamt {len(ch['days'])} Tage gespeichert.")


def finish():
    data = load()
    data["updated"] = dt.datetime.now(ZoneInfo("Europe/Vienna")).isoformat(timespec="seconds")
    present = {c["key"] for c in data["channels"]}
    data["errors"] = [k for k in CHANNELS if k not in present]
    save(data)
    print("Zeitstempel gesetzt:", data["updated"])


if __name__ == "__main__":
    if len(sys.argv) == 2 and sys.argv[1] == "--finish":
        finish()
    elif len(sys.argv) == 2:
        merge(sys.argv[1], json.load(sys.stdin))
    else:
        sys.exit(__doc__)
