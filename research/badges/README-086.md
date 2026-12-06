# Price badges 0.8.6: test notes

Scripts used on the build box (paths there: `/workspace/poe2-act-companion/b086`). They need the
poe.ninja / poe2scout snapshots, icon downloads and the 1440p test frames, which are not in the repo.

## Essences
- Forbidden Rites, 2026-12-06: GGG's exchange has 82 essences; poe.ninja listed 65-66, poe2scout all 82.
  The 17 missing from poe.ninja had no reference icon in 0.8.5, so they could never be priced and could be
  mistaken for a look-alike.
- Synthetic test (every essence icon drawn into a 70 px slot with jitter, brightness change, noise and a
  stack number), `synth_before.js` (0.8.5 matcher, poe.ninja refs) vs `synth_cur.js` (0.8.6):

  | | 0.8.5 | 0.8.6 |
  |---|---|---|
  | grid tabs, priced correctly | 48 / 82 (5 wrong) | 76 / 82 (0 wrong) |
  | special essence tab (strict) | 31 / 82 (1 wrong) | 70 / 82 (0 wrong) |
  | real crop (Reddit, 4 essences) | 0 / 4 | 4 / 4 |

- Cause of the rejects in 0.8.5: same-tier essences of related types (Insulation/Flames, Ice/Sorcery,
  Abrasion/Enhancement) differ mostly in hue, so the RGB margin to the runner-up stayed under the
  acceptance bar. 0.8.6 re-ranks the top candidates by distance + 0.3 x hue distance.
- Prices for essences poe.ninja omits: CX 7-day median (>= 10 units, >= 3 trading hours), else poe2scout
  (>= 10 listings), dropped if above a higher poe.ninja-priced tier of the same essence. On 2026-12-06
  that priced 4 of the 16 still missing; the other 12 are recognised but get no badge.

## Uniques
- Source: poe2scout `Uniques/ByCategory` (accessory, armour, flask, jewel, weapon, sanctum); 437 uniques with
  footprint art, 428 with >= 20 listings priced. Footprint from the icon URL (`w`, `h`).
- Base-art guard: 537 released gear base icons (poe2wiki inventory icons, RePoE base list) packed as
  16 px/cell thumbnails into `overlay/main/services/badge-bases.bin` (834 KB).
- `synth_items.js`: 430 / 432 uniques found with the right name, 0 wrong; 537 base items (rares) -> 0 priced
  as a unique. Without the guard, 6 bases would have been priced as a unique. The 2 misses are uniques
  that reuse base art (skipped on purpose).
- `make_scene.js` + `t_scene.js`: 5 uniques (2x3, 2x2, 1x4, 2x4, 1x1), 1 plain base helmet and 7 essences pasted
  into the 1440p frame: 13 / 13 correct. The real 1080p screenshot gives the same 148 badges as 0.8.5.

## Speed (xvfb, 2560x1440, `lat.js`, 16-20 open/close cycles)
| | 0.8.5 | 0.8.6 |
|---|---|---|
| appear p50 / max | 589 / 833 ms | 60 / 102 ms |
| hide p50 / max | 94 / 141 ms | 49 / 70 ms |
| CPU idle (browser + vision process) | 2.4% of one core | 7.0% of one core |
| CPU panel open, unchanged | 31% of one core | 16.5% of one core |
