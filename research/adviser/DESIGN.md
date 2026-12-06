# 0.8.4 Market adviser: design notes (prototype; not shipped)

## Data
- **GGG Currency Exchange digests** (main source): `GET https://web.poecdn.com/api/currency-exchange/poe2/<unix-hour>`.
  - Public, no OAuth, Akamai-cached with a ~1 year max-age, about 90 KB gzipped per hour.
  - History is **hourly** and goes back to league start.
  - The current hour is never published. `next_change_id == id` means the stream end has been reached.
  - Per market pair and hour: volume_traded, lowest/highest stock, lowest/highest ratio.
  - The lo/hi ratios contain junk fills (e.g. 80..389 alch/div within one hour), so they are useless as a spread.
  - `api.pathofexile.com/currency-exchange` returns 401 without a token.
- **poe.ninja PoE2**: `/poe2/api/economy/exchange/current/{overview,details}?league=&type=`.
  - overview: price, volume and a 7-point **daily** sparkline. details: **daily** history for the whole league.
  - Exchange items only, from 14 working types. Uniques and waystones/tablets have no endpoint (404s or empty).
  - Omens sit under Ritual, catalysts under Breach, distilled emotions under Delirium.
- **Names**: RePoE `poe2/base_items` maps Metadata id → name (100% coverage). poe.ninja provides name → category.
- **Not available anywhere:** order-book depth and bid/ask spread.

## Model (hourly, prices in divine)
- **Features:**
  - 6h VWAP; momentum over 6h, 24h and 3d;
  - discount to the robust 7d reference (median of 6h VWAP blocks);
  - 6h-block volatility and the 24h z-score;
  - volume vs the 7d norm; listings (stock) change over 24h;
  - Roll spread estimate.
- **Liquidity floor:** ≥200 div/24h turnover, trades in ≥16 of 24 hours, no single hour above 50% of the day's volume.
- **Rank:** 0.7 × walk-forward ridge prediction (refit daily on the last 14 days) + 0.3 × the hand-weighted "rebound" score.
  - Rebound score: reward a discount and a 6h turn up.
  - Penalise a pump in the last 24h, volume collapse, listings piling up, and still-falling prices.
- **Cost:** 3/5/10% round trip by turnover tier (an assumption). The Roll estimate is used as a pessimistic check.
- **Output:**
  - expected 24h band: calibrated bucket mean ± the item's own volatility;
  - confidence from the bucket hit rate;
  - risk from volatility and liquidity;
  - hold 24h/48h from the calibration;
  - why and warnings from the feature contributions.

## Backtest
- Data: Forbidden Rites, 2026-11-08 → 12-06 (672 h).
- Method: decide every 6 h, buy the top 10 at the next 3h VWAP, sell at the VWAP around +24/48h.
- Results files: see bt_*.txt.

## Overlay plan
- Main-process service `market-history.js`:
  - every hour at :05 (with jitter), fetch the newest digest;
  - keep only the active league's rows as compact gz files in `userData/market/<league>/<hour>.json.gz`, about 20 KB/h;
  - 14-day ring, about 7 MB.
- Compute in a `utilityProcess`, once per new hour: about 1.5 s of CPU and under 80 MB, then it exits.
- Results are cached to `adviser.json`. The popup only reads that cache.
- **First run:** backfill 7 days (168 × 90 KB ≈ 15 MB, 0.4 s apart, in the background).
  - Rank by the hand score until there are ≥7 days of history; the ridge needs that much.
- **Stale data:**
  - data older than 2 h shows a grey "stale" banner;
  - data older than 6 h hides the ranking;
  - a league change triggers a reset and a new backfill.
