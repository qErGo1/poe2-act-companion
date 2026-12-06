#!/usr/bin/env python3
"""Download GGG public PoE2 Currency Exchange hourly digests (web.poecdn.com CDN, no auth)
and keep a compact per-league slice. Polite: one request at a time, ~0.5 s apart."""
import json, os, sys, time, urllib.request, gzip
LEAGUE = os.environ.get("LEAGUE", "Forbidden Rites")
DAYS = int(sys.argv[1]) if len(sys.argv) > 1 else 28
OUT = os.path.join(os.path.dirname(__file__), "cx")
UA = "POE2ActCompanion/0.8.4-research (contact: github.com/qErGo1)"
now_h = int(time.time()) // 3600 * 3600
start = now_h - DAYS * 24 * 3600
os.makedirs(OUT, exist_ok=True)
hs = list(range(start, now_h, 3600))
if os.environ.get("REVERSE"): hs.reverse()
for h in hs:
    path = os.path.join(OUT, f"{h}.json.gz")
    if not os.path.exists(path):
        for attempt in range(4):
            try:
                req = urllib.request.Request(f"https://web.poecdn.com/api/currency-exchange/poe2/{h}", headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=30) as r:
                    d = json.load(r)
                break
            except Exception as e:
                print("retry", h, e, flush=True); time.sleep(5 * (attempt + 1))
        else:
            continue
        keep = []
        for m in d.get("markets", []):
            if m["league"] != LEAGUE: continue
            a, b = m["market_pair"]
            keep.append([a, b, m["volume_traded"].get(a, 0), m["volume_traded"].get(b, 0),
                         m["lowest_stock"].get(a, 0), m["lowest_stock"].get(b, 0), m["highest_stock"].get(a, 0), m["highest_stock"].get(b, 0),
                         m["lowest_ratio"].get(a, 0), m["lowest_ratio"].get(b, 0), m["highest_ratio"].get(a, 0), m["highest_ratio"].get(b, 0)])
        with gzip.open(path, "wt") as f: json.dump({"h": h, "m": keep}, f)
        time.sleep(0.5)
print("done", flush=True)
