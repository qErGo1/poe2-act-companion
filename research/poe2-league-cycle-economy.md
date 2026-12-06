# PoE2 Currency Fluctuations: Expanded Analysis (Omens, Abyss/Soul Cores, Essences) + Correlation Formula

> Saved 2026-12-06 at Doodle's request as a reference note. Source: provided by Doodle (community-derived, descriptive fit; not independently verified).

Patterns consistent across leagues 0.1–0.5 (incl. Fate of the Vaal / 0.4 and Runes of Aldur / 0.5) and Forbidden Rites. Data primarily from poe.ninja Currency Exchange aggregates, community week-1 snapshots, and tracker histories. Thin early volume means absolute numbers swing; relative timing is more reliable.

## Omens (mainly Ritual; some Abyss/Expedition)
High-value targeted-crafting Omens (Sinistral/Dextral Erasure, Annulment, Whittling, Light, Chance) dominate value. Endgame-gated (Ritual altars / related content).

- Early spike window (first 24–96 hours / Week 1): Strong scarcity premium while few players have reached consistent Ritual farming. Week-1 snapshots (e.g., Fate of the Vaal) showed top Omens in the multi-Divine range (Chance ~8+ Div, Erasures/Annuls ~3–4 Div, Light/Whittling ~1.5–2 Div at the time's rates). Demand from early crafters outpaces supply.
- Flood / drop by Week 2: Supply typically surges once the bulk of the player base hits endgame maps and Ritual. Common/mid-tier Omens can drop ~50% as volume rises. High-value ones hold better but still ease from peak scarcity.
- Later: Meta-dependent. Utility Omens (Light for Desecration, Erasures for Chaos spam) stay elevated if the meta favors them; otherwise they track overall Divine inflation. Some Abyss-linked Omens (e.g., Abyssal Echoes) can have secondary peaks tied to Abyss farm popularity.

Practical: Sell into the Week-1 scarcity window; Week 2 is the common crash point for non-premium Omens.

## Abyss Currency (Soul Cores, Abyss Omens, related items)
Soul Cores (Trialmaster / Abyss-related) and Abyss Omens/items follow endgame unlock timing. Premium cores (charge-duplication trio, high-demand utility like Azcapa/Citaqualotl) and items like Omen of Abyssal Echoes or Preserved Cranium are the liquid ones.

- Early (Week 1): Elevated relative prices due to limited Trial/Abyss access. Build-enabler cores can spike hard on meta demand before widespread farming.
- Week 2 onward: Supply builds as more players complete Trials and run Abyss. Many cores stabilize or soften; the strongest build-specific ones hold or rise with meta shifts. Abyss Omens often show high early volatility then moderate.
- Volume is generally healthier than pure Ritual Omens once farms open, so absolute spikes are less extreme than pure Divine scarcity but still front-loaded.

Practical: Premium Soul Cores and Abyss Omens peak early-to-mid Week 1–2; bulk/filler cores flood faster.

## Essences
Tiered (Lesser → Greater → Perfect). Perfect Essences (guaranteed modifiers) behave like scarce crafting tools.

- Week 1 spike: Demand for early gearing/crafting outpaces supply. Perfect and high-demand Greater Essences show elevated prices (examples from Fate of the Vaal week-1 data put top ones in the high-Ex to low-Div range at the time). Scarcity inflates Perfects significantly (often 5–10× baseline relative value).
- Supply normalization by Week 2–4: Volume increases with map density; prices ease for common types. Perfects hold better due to deterministic value. Some show secondary spikes if a popular build or craft requires them.
- Overall: Follow a similar but milder curve than pure Divine scarcity—front-loaded premium, then gradual deflation relative to Divine as supply rises.

Practical: Hold or sell Perfect Essences into the first-week premium; by Week 4 most common ones have stabilized lower.

## Approximate Mathematical Correlation Model
Exact continuous poe.ninja raw series for every item/league are not fully public in a single export, so this is a fitted descriptive model based on the repeated observed patterns (supply shock → Week-2 demand/flood → gradual inflation). It aims to mark the window right before typical heavy relative-price spikes or the onset of major moves.

Let t = hours since league start.
Let P(t) = relative price of the item (in Chaos or Exalted terms, normalized so the long-run mid-league equilibrium ≈ 1).

$$
P(t) \approx
\begin{cases}
A \cdot e^{-\alpha t / 24} + B & 0 \le t \le 72 \\
C \cdot \left(1 + \beta \sin\frac{2\pi (t-72)}{168}\right) e^{-\gamma (t-72)/168} & 72 < t \le 336 \quad (\text{Week 2 peak window}) \\
D \cdot \left(1 + \delta \ln\left(1 + \frac{t-336}{168}\right)\right) & t > 336
\end{cases}
$$

Parameter guidance (approximate averages across 0.1–0.5 leagues):
- Divine / high-value Omens / Perfect Essences / premium Soul Cores: A ≈ 1.5–2.5 (scarcity multiplier), α ≈ 0.4–0.6 (fast early decay after peak), B ≈ 0.7–1.0. Spike onset highest in first 48–72 h; model peaks near t ≈ 24–48.
- Week-2 demand peak (Exalted, many Omens, mid-tier Essences): β ≈ 0.3–0.5, peaking around t ≈ 200–250 h (day 8–10).
- Longer-term Divine/Exalted inflation: logarithmic climb δ ≈ 0.15–0.3 (ratio can 5–10× from early values).
- C, D, γ: not specified in source.

"Right before heavy spike" markers:
- Primary scarcity spike window: t ∈ [0, 72] h. Highest relative prices for Divine, premium Omens, Perfect Essences, scarce Soul Cores. Volume still thin; poe.ninja sparklines usable around 48–72 h.
- Secondary demand spike: t ≈ 168–336 h (Week 2). Exalted, many Omens, gearing Essences/Abyss items often peak here before supply catches up.
- Impending-move indicator: 7-day change still positive, volume rising sharply, and t near the boundaries above → next 24–48 h frequently show the largest relative swing.

Descriptive fit, not predictive. Real spikes also depend on meta shifts, patches, and exploits. Cross-check live poe.ninja Currency Exchange data (sparklines + volume) once the league is 2–3 days old.

---

## Verified vs data (added 2026-12-06, Market adviser 0.8.5)

**Data.** GGG's public hourly Currency Exchange history (`web.poecdn.com/api/currency-exchange/poe2/<hour>`), every hour from 6 h before each league opened to day 60 (Forbidden Rites to day 93). Leagues: Dawn of the Hunt, Rise of the Abyssal, Fate of the Vaal, Runes of Aldur, Forbidden Rites. About 8,000 hourly snapshots. The 0.1 league is not in the feed (it starts 2024-12-06 without league separation), so "0.1–0.5" can't be checked; 0.2–0.5 plus Forbidden Rites can.

**League start** = first hour with ≥5 traded pairs for that league (UTC): DotH 2025-04-05 02:00, RotA 2025-08-30 00:00, FoV 2025-12-12 23:00, RoA 2026-05-29 23:00, FR 2026-09-04 23:00.

**Method.** For each item liquid in the first 30 days: 6-hour VWAP, divided by its own weeks 3–4 median (the doc's "equilibrium ≈ 1"). Group curve = median across items, per league. Two frames: **exalted/chaos terms** (the doc's frame) and **divine terms** (what the app shows). Values below are medians across the 5 leagues; brackets show each league.

### Claim by claim

| Doc claim | Verdict | What the data says |
|---|---|---|
| Scarcity spike in t ∈ [0, 72] h for Divine, premium omens, Perfect Essences, scarce soul cores; peak near t ≈ 24–48 | **Partly right, wrong timing, wrong item list** | In divine terms almost every group opens far above equilibrium and peaks in the **first 3–9 hours**, not 24–48: Currency 5.3×, Perfect Essences 9×, Greater Essences 16×, mid omens 4.2×, Emotions 9.8×. It decays from there. **Divine itself does not spike in ex terms**: it is cheapest at launch (0.19× of its weeks 3–4 ex price) and climbs all league. Divine *in chaos* peaks around t≈57 h (2.4×). **Premium omens and premium soul cores do not spike early**: in divine terms they open at 0.16× and 0.40× of equilibrium and rise into weeks 1–2. |
| Exalted, many omens, mid-tier essences peak in week 2 (t ≈ 200–250 h), β ≈ 0.3–0.5 | **Wrong** | Exalted (in chaos) peaks at t≈51 h at 8.8× and is 58% lower in week 2 than week 1 [0.50, 0.29, 0.24, 0.42, 0.45]. No group shows a week-2 sine bump of that size: fitted β is 0.02–0.17 for most groups (Catalysts 0.32 is the exception), and the sine improves the week-1–2 fit by only 0.00–0.04 log-RMSE. Also, the doc's own sine (no phase term) peaks at t≈114 h and 282 h with a trough at 198 h, so it contradicts its own "peak at 200–250 h" claim. With a free phase φ, fits land all over (−84…+76 h, ±8–26 h), i.e. there is no shared week-2 rhythm. |
| Common/mid omens drop ~50% by week 2 | **Direction right, size overstated** | Divine terms, median of the last day of week 2 ÷ last day of week 1: mid omens **0.70 (−30%)** [0.73, 0.70, 0.47, 0.61, 1.02]. Only Fate of the Vaal hit −50%; Forbidden Rites was flat. In exalted terms they *rise* (×1.28) because ex itself devalues. |
| High-value omens hold better | **Right** | Premium omens (top quartile by value): week2/week1 = 1.00 in divine terms; they peak mid-week 1–2 (t≈165 h median), not at launch. |
| Premium soul cores peak early-to-mid week 1–2; filler cores flood faster | **Right for premium, right for filler** | Premium cores: peak t≈207 h, week2/week1 1.33 (rising). Mid/filler cores: peak t≈27 h (2.3×), week2/week1 0.93. |
| Perfect Essences 5–10× baseline in week 1, hold better than common ones | **Size right, timing earlier, "hold better" wrong** | Perfect: 9× at the first 6–9 hours, 3.3× over day 1, 1.3× in week 1, then 0.96× in week 2 (week2/week1 0.62). Greater Essences fall harder (0.50); Normal ones hold best (0.83). |
| Essences follow a milder curve than Divine, then deflate vs Divine | **Partly** | They deflate vs Divine through week 2, but from day 30 most groups climb again in divine terms (Perfect 1.8× by days 50–60). |
| Long-run Divine/Exalted inflation, logarithmic, δ ≈ 0.15–0.3, ratio 5–10× | **Ratio right, shape wrong** | ex per div rose 7–25× from day 1 to day 60 (DotH 28→488, RotA 68→1707), but faster than logarithmic: in ex terms the log fit pins δ at its bound (5.0) for most groups and fits badly (log-RMSE 0.26–0.65). In divine terms δ ≈ 0.1–0.5 for most groups, which is the doc's range only by accident of the frame. |
| "Impending move" marker: 7-day change positive + rising volume near the boundaries → largest swing in the next 24–48 h | **Not supported as a buy signal** | Used as a feature it adds nothing; momentum (buying risers) loses money after costs in every league tested. The robust short-term signal is the opposite: liquid items that dropped hard tend to recover part of it within 8 hours. |

### Fitted parameters (divine terms, pooled over all 5 leagues, used by the app)

C and D are not free in the app's version: they are pinned by continuity at 72 h and 336 h (the doc leaves them open, and freely fitted pieces jump by up to 30% at the seams). ± is the standard error; log-RMSE is the error of each piece against the per-league median curves, so it includes league-to-league spread.

| Group (div terms) | A | α | B | C | β | γ | φ (h) | D | δ | log-RMSE p1 / p2 / p3 |
|---|---|---|---|---|---|---|---|---|---|---|
| All | 2.55 ±0.62 | 1.67 ±0.87 | 1.48 ±0.26 | 1.58 | 0.07 ±0.03 | 0.29 ±0.04 | 61 ±12 | 1.07 | 0.22 ±0.02 | 0.54 / 0.37 / 0.43 |
| Currency | 4.89 ±1.23 | 2.93 ±1.18 | 2.11 ±0.24 | 2.11 | 0.07 ±0.04 | 0.42 ±0.05 | -84 ±12 | 1.12 | -0.08 ±0.01 | 0.41 / 0.35 / 0.44 |
| Omens | 3.84 ±0.90 | 2.72 ±0.98 | 1.23 ±0.17 | 1.33 | 0.10 ±0.04 | 0.16 ±0.05 | 60 ±9 | 1.15 | 0.18 ±0.01 | 0.57 / 0.37 / 0.37 |
| Soul cores | 0.00 ±7918.68 | 0.00 ±15589293.63 | 0.97 ±7918.67 | 0.99 | 0.02 ±0.02 | -0.00 ±0.03 | 53 ±26 | 1.02 | 0.29 ±0.01 | 0.56 / 0.26 / 0.40 |
| Essences Perfect | 7.81 ±2.40 | 1.32 ±0.99 | 1.47 ±1.37 | 1.71 | 0.08 ±0.06 | 0.35 ±0.09 | 66 ±17 | 1.06 | 0.47 ±0.03 | 0.91 / 0.55 / 0.52 |
| Essences Greater | 41.35 ±16.27 | 4.52 ±2.42 | 4.88 ±1.71 | 4.84 | 0.17 ±0.05 | 1.04 ±0.10 | -83 ±8 | 1.01 | 0.12 ±0.02 | 0.89 / 0.52 / 0.51 |
| Essences Normal | 7.75 ±2.94 | 1.46 ±1.32 | 1.29 ±1.53 | 1.33 | 0.08 ±0.05 | 0.35 ±0.06 | -71 ±15 | 0.76 | 0.82 ±0.04 | 1.31 / 0.52 / 0.60 |
| Runes | 22.35 ±9.36 | 1.78 ±1.54 | 2.71 ±3.55 | 2.99 | 0.10 ±0.07 | 0.62 ±0.10 | 67 ±14 | 1.23 | 0.27 ±0.02 | 1.38 / 0.57 / 0.49 |
| Catalysts | 7.03 ±320.66 | 0.10 ±5.72 | 0.00 ±324.72 | 4.30 | 0.32 ±0.06 | 1.35 ±0.14 | -66 ±7 | 0.48 | 1.48 ±0.06 | 1.67 / 0.87 / 0.97 |
| Ritual | 2.51 ±0.62 | 1.15 ±0.82 | 2.07 ±0.48 | 2.15 | 0.11 ±0.04 | 0.41 ±0.05 | -84 ±8 | 1.18 | 0.32 ±0.03 | 0.47 / 0.43 / 0.68 |
| Abyss | 20.32 ±16.43 | 8.31 ±6.26 | 1.34 ±0.44 | 1.37 | 0.08 ±0.05 | 0.12 ±0.06 | 76 ±13 | 1.21 | 0.31 ±0.02 | 0.71 / 0.50 / 0.52 |
| Fragments | 4.18 ±2.58 | 5.99 ±3.82 | 0.97 ±0.13 | 0.91 | 0.07 ±0.04 | 0.06 ±0.06 | -56 ±18 | 0.80 | 0.95 ±0.04 | 0.83 / 0.61 / 0.58 |
| Gems | 0.54 ±0.61 | 0.62 ±1.96 | 0.87 ±0.74 | 1.05 | 0.12 ±0.05 | 0.06 ±0.06 | 59 ±11 | 1.07 | 0.50 ±0.02 | 0.63 / 0.44 / 0.44 |
| Emotions | 18.66 ±5.01 | 2.02 ±0.97 | 4.45 ±1.45 | 4.31 | 0.15 ±0.07 | 0.83 ±0.12 | -76 ±13 | 1.20 | -0.17 ±0.01 | 0.90 / 0.80 / 0.49 |

Reading: γ > 0 means prices fall through weeks 1–2 in divine terms (Greater Essences, Catalysts, Emotions fastest); δ > 0 means they climb again after day 14. φ is all over the place, which is the "no shared week-2 rhythm" finding. Soul cores' p1 is degenerate (A→0): there is no launch decay to fit.

**Error.** Even with fitted parameters the curve is a rough guide: typical log-RMSE 0.4–0.6 means a group's actual path is often 1.5–1.8× off the curve in either direction in any given league. It tells you the season, not the price.

### What the adviser does with it (0.8.5)

- League age (t) and phase come from the league start (built-in table above, or found automatically in the hourly feed for a new league).
- Model features: the 0.8.4 eight plus ln(1+t/24), the curve's expected log move over the horizon, the item's 24 h and 72 h move minus the curve's, and early/late flags. One ridge per horizon, trained across leagues.
- **Walk-forward test** (train on earlier leagues, test on the next; top 10 liquid items every 6 h; after 3/5/10% costs):

| Model | 8 h mean | 8 h hit | 24 h mean | 24 h hit | 48 h mean | 48 h hit |
|---|---|---|---|---|---|---|
| Market (all liquid) | −3.35% | 35% | −3.34% | 40% | −3.21% | 43% |
| 0.8.4 (in-league ridge + rebound) | −2.57% | 39% | −3.72% | 40% | −4.90% | 42% |
| Cross-league ridge, no phase | +2.96% | 52% | −0.46% | 46% | −1.11% | 49% |
| **0.8.5 (cross-league + phase)** | **+3.02%** | **52%** | −0.25% | 46% | −0.66% | 48% |
| Phase curve alone | −2.93% | 35% | −2.93% | 39% | −2.56% | 44% |

- Blunt summary: **the league-cycle formula on its own predicts nothing tradable** (worse than the market at every horizon). The gain in 0.8.5 comes from training across leagues on the short-horizon recovery pattern; the phase features add a little at 24–48 h and almost nothing at 8 h.
- **Alerts** use the 8 h horizon and fire only for liquid, foundational items (≥1000 div/24h, traded in ≥22 of the last 24 hours) when the model clears a per-phase bar. Out-of-sample hit rates of those setups: week 1 77% (26 cases, 3 leagues), weeks 3–4 57% (21), late league 58% (85); week 2 and launch: nothing cleared the bar, so no alerts. That is "more often than not", not "almost sure".

## 0.8.6: footer numbers re-checked

`research/cycle/eval.js` now also scores the app's other rankings in the same walk-forward test (4 test leagues,
liquid = 200+ div/24h, top 10, costs 3/5/10%). Full output: `research/cycle/eval_output_086.txt`.

| Ranking | 8h | 24h | 48h |
|---|---|---|---|
| 0.8.5 model (Dip recovery tab) | +3.02% / 52% up | −0.25% / 46% | −0.66% / 48% |
| Fallback rebound score | −3.69% / 37% | −4.73% / 38% | −6.51% / 40% |
| 0.8.4 blend (fallback when the model is unavailable) | −2.57% / 39% | −3.72% / 40% | −4.90% / 42% |
| Momentum: top 24h risers, liquid | −8.00% / 37% | −11.60% / 36% | −13.24% / 36% |
| Momentum: top 24h risers, incl. thin (20+ div/24h) | −10.72% / 40% | −15.29% / 38% | −16.28% / 38% |
| Market (every liquid item) | −3.35% / 35% | −3.34% / 40% | −3.21% / 43% |

The old fallback footer ("+6.5% over 24h, 55% up") came from a single-league Nov–Dec backtest and does not
hold across leagues. The old thin Momentum line ("lost ~5–12%") understated the loss (15.3%).
