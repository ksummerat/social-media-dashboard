#!/usr/bin/env python3
"""Holt die Tageswerte aller Marken aus der Metricool-API und schreibt data/data.json.

Benötigt die Umgebungsvariablen METRICOOL_TOKEN und METRICOOL_USER_ID.
Bereits gespeicherte Tage bleiben erhalten; neue Werte überschreiben nur die
Tage im Abrufzeitraum. Schlägt ein einzelner Wert fehl, bleibt der alte stehen.
"""
import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

API = "https://app.metricool.com/api/v2/analytics/timelines"
TZ = "Europe/Vienna"
DAYS_BACK = int(os.environ.get("DAYS_BACK", "95"))
OUT = os.path.join(os.path.dirname(__file__), "..", "data", "data.json")
DEBUG = os.environ.get("DEBUG") == "1"

CHANNELS = [
    ("fc_ig", "Dein FoodCoach", "instagram", "6665149", "@deinfoodcoachcom"),
    ("fc_fb", "Dein FoodCoach", "facebook", "6665149", "Facebook-Seite"),
    ("fc_tk", "Dein FoodCoach", "tiktok", "6665149", "@chefkurtsummer"),
    ("fc_yt", "Dein FoodCoach", "youtube", "6665149", "YouTube-Kanal"),
    ("km_ig", "kurtsummermarketing", "instagram", "6762155", "@kurtsummermarketing"),
    ("km_fb", "kurtsummermarketing", "facebook", "6762155", "Facebook-Seite"),
    ("km_yt", "kurtsummermarketing", "youtube", "6762155", "YouTube-Kanal"),
    ("ff_tk", "Fantastische Fakten Essen", "tiktok", "7825678", "@fantastischefaktenessen"),
    ("gk_ig", "GastroKICommunity", "instagram", "8094635", "@gastrokicommunity"),
    ("gk_fb", "GastroKICommunity", "facebook", "8094635", "Facebook-Seite"),
    ("pw_ig", "Prompt Werk", "instagram", "9102895", "@prompt__werk"),
    ("pw_fb", "Prompt Werk", "facebook", "9102895", "Facebook-Seite"),
]

# Feld -> Liste möglicher (subject, metric, scope). Der erste Treffer mit Daten zählt.
METRICS = {
    "instagram": {
        "followers": [("account", "followers", None), ("account", "followers_count", None)],
        "gained": [("account", "followers_gained", None)],
        "lost": [("account", "followers_lost", None)],
        "views": [("account", "views", None), ("account", "impressions", None)],
        "reach": [("account", "reach", None)],
        "content": [("account", "postsCount", None)],
        "interactions": [("account", "postsInteractions", None)],
    },
    "facebook": {
        "followers": [("account", "pageFollows", None)],
        "gained": [("account", "page_daily_follows_unique", None)],
        "lost": [("account", "page_daily_unfollows_unique", None)],
        "views": [("account", "pageMediaView", None), ("account", "page_media_view", None), ("account", "page_posts_impressions", None)],
        "pageViews": [("account", "pageViews", None)],
        "content": [("account", "postsCount", None)],
        "interactions": [("account", "postsInteractions", None)],
    },
    "tiktok": {
        "followers": [("account", "followers_count", None)],
        "delta": [("account", "followers_delta_count", None)],
        "views": [("account", "video_views", None)],
        "reach": [("videos", "reach", None)],
        "content": [("videos", "videos", None)],
        "interactions": [("videos", "interactions", None)],
    },
    "youtube": {
        "followers": [("account", "subscribers", None), (None, "subscribers", None)],
        "views": [(None, "views", None), ("account", "views", None)],
        "likes": [(None, "likes", "published"), (None, "likes", None)],
        "comments": [(None, "comments", "published"), (None, "comments", None)],
        "content": [(None, "videos", None)],
    },
}


def call(token, user_id, blog_id, network, subject, metric, scope, start, end):
    params = {"network": network, "metric": metric, "from": start, "to": end, "timezone": TZ,
              "userId": user_id, "blogId": blog_id}
    if subject:
        params["subject"] = subject
    if scope:
        params["scope"] = scope
    req = urllib.request.Request(API + "?" + urllib.parse.urlencode(params),
                                 headers={"X-Mc-Auth": token, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def to_day(v):
    """Wandelt einen Zeitstempel in JJJJ-MM-TT (Wiener Zeit)."""
    if isinstance(v, (int, float)):
        ts = v / 1000 if v > 1e11 else v
        return dt.datetime.fromtimestamp(ts, ZoneInfo(TZ)).strftime("%Y-%m-%d")
    s = str(v)
    if len(s) == 8 and s.isdigit():
        return f"{s[:4]}-{s[4:6]}-{s[6:]}"
    try:
        d = dt.datetime.fromisoformat(s.replace("Z", "+00:00"))
        if d.tzinfo:
            d = d.astimezone(ZoneInfo(TZ))
        return d.strftime("%Y-%m-%d")
    except ValueError:
        return s[:10] if len(s) >= 10 and s[4] == "-" else None


DATE_KEYS = ("dateTime", "datetime", "date", "day", "x", "time", "timestamp")
VALUE_KEYS = ("value", "y", "count", "total")


def find_points(obj):
    """Sucht in einer beliebigen Antwort nach Listen aus {Datum, Wert}."""
    if isinstance(obj, list):
        pts = {}
        for item in obj:
            if isinstance(item, dict):
                dk = next((k for k in DATE_KEYS if k in item), None)
                vk = next((k for k in VALUE_KEYS if k in item), None)
                if dk and vk:
                    day = to_day(item[dk])
                    try:
                        val = None if item[vk] is None else float(item[vk])
                    except (TypeError, ValueError):
                        val = None
                    if day and val is not None:
                        pts[day] = val
            elif isinstance(item, list) and len(item) == 2:
                day = to_day(item[0])
                try:
                    pts[day] = float(item[1])
                except (TypeError, ValueError):
                    pass
        if pts:
            return pts
        for item in obj:
            found = find_points(item)
            if found:
                return found
    elif isinstance(obj, dict):
        for v in obj.values():
            found = find_points(v)
            if found:
                return found
    return {}


def main():
    token = os.environ.get("METRICOOL_TOKEN")
    user_id = os.environ.get("METRICOOL_USER_ID")
    if not token or not user_id:
        sys.exit("METRICOOL_TOKEN und METRICOOL_USER_ID fehlen.")

    now = dt.datetime.now(ZoneInfo(TZ))
    start = (now - dt.timedelta(days=DAYS_BACK)).strftime("%Y-%m-%dT00:00:00")
    end = now.strftime("%Y-%m-%dT23:59:59")

    try:
        with open(OUT, encoding="utf-8") as f:
            old = json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        old = {"channels": []}
    old_days = {c["key"]: c.get("days", {}) for c in old.get("channels", [])}

    channels, errors, ok_fields = [], [], 0
    for key, brand, network, blog_id, handle in CHANNELS:
        days = old_days.get(key, {})
        for field, options in METRICS[network].items():
            got = None
            last_err = None
            for subject, metric, scope in options:
                try:
                    ans = call(token, user_id, blog_id, network, subject, metric, scope, start, end)
                except urllib.error.HTTPError as e:
                    body = e.read().decode("utf-8", "replace")[:200]
                    last_err = f"HTTP {e.code} {body}"
                    if e.code in (401, 403):
                        sys.exit(f"Metricool lehnt den Zugang ab ({e.code}): {body}")
                    continue
                except Exception as e:  # Netzwerkfehler o. Ä.
                    last_err = str(e)
                    continue
                finally:
                    time.sleep(0.4)
                pts = find_points(ans)
                if DEBUG:
                    print(f"[{key}] {field} <- {subject}/{metric}/{scope}: {len(pts)} Tage | {json.dumps(ans)[:300]}")
                if pts:
                    got = pts
                    break
                last_err = "keine Werte"
            if got is None:
                errors.append(f"{key}.{field}")
                if DEBUG:
                    print(f"[{key}] {field}: FEHLT ({last_err})")
                continue
            ok_fields += 1
            for day, val in got.items():
                days.setdefault(day, {})[field] = val
        channels.append({"key": key, "brand": brand, "network": network, "handle": handle,
                         "days": dict(sorted(days.items()))})

    if ok_fields == 0:
        sys.exit("Kein einziger Wert kam zurück. data.json bleibt unverändert.")

    out = {"updated": now.isoformat(timespec="seconds"), "channels": channels, "errors": errors}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Fertig: {ok_fields} Werte geladen, {len(errors)} fehlen: {', '.join(errors) or '-'}")


if __name__ == "__main__":
    main()
