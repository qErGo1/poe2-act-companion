# POE2 Act Companion Overlay 1.1.2

Windows Electron overlay for Path of Exile 2. It sits above the game, reads the local client log, and keeps the campaign guide plus economy tools on screen. It does not inject into the game.

Release: [v1.1.2](https://github.com/qErGo1/poe2-act-companion/releases/tag/v1.1.2)

## 1.1.2

- **No price badges during gameplay:** in 1.1.1 reward scanning ran on idle frames while no panel was open. reward-vision took large dark gameplay areas (sometimes the whole screen) for panels, and the relaxed rule "d <= 19 && margin >= 7" accepted weak matches (margin 7.0-8.5) as uniques. Badges were also kept for 1.5 s and merged across budgeted scans, so they could stay up or linger.
- **Inventory gate:** no badge scanning runs unless the inventory panel is open (the inventory grid probe, plus the title banner once learned, confirmed by the full pass). Vendor and reward windows such as Elder Madox's "Buy or Sell" open together with the player inventory, and the stash only opens with the inventory. When the inventory closes, every badge, reward badges included, is dropped on that frame.
- **Stability:** a reward badge is shown only when the same item matched at the same position on two consecutive reward scans. The 1.5 s keep and the stale merge are gone.
- **Tighter acceptance:** multi-cell reward matches need margin >= 10. True matches on the fixtures and the real Madox screenshot have margin >= 11.9.
- Grid badges are sent before the reward scan, so the reward scan does not delay them.
- Tests: `overlay/test/gameplay-gate.test.js` (gameplay negatives, synthetic dark scenes, positives with the inventory pasted back, stability, close behaviour).

## 1.1.1

- **Alt+Tab:** helper windows no longer show up in Alt+Tab or the taskbar. Every helper window goes through `overlay/main/window-taskbar.js` (`guardTaskbar`), which sets `skipTaskbar` and re-applies it after show, focus, restore and always-on-top changes. The 1.1.0 price check panel was focusable and did not re-apply it after showing. Test: `overlay/test/window-taskbar.test.js` checks every BrowserWindow in the packaged app.
- **Unique badges in reward / choice windows:** uniques offered outside the stash and inventory grids, such as Elder Madox's "Buy or Sell" vendor grid and dark reward panels with single items that are not on a grid, get price badges too (`overlay/dist/reward-vision.js`). It uses screen pixels only. Test: `overlay/test/reward-panels.test.js`.
- **Price check without clicking:** the panel never takes focus from the game (`focusable: false`, shown inactive), so no click is needed after Ctrl+C. It closes when the cursor moves away from the item and the panel, after the cursor has been on the panel and then leaves it, on Esc, or when the next Ctrl+C copies something that is not an item. Checkboxes and buttons work by clicking them. Typing into a min/max field gives the panel the keyboard only while you edit; afterwards focus goes back to the game.
- **Rechecking the same item, on by default:** on Windows the clipboard sequence number (`GetClipboardSequenceNumber`, via koffi, no console window) detects every new copy, even when the text is identical, and reopens or refreshes the panel. If the sequence number is unavailable, it falls back to comparing the text. The re-open hotkey is still optional.
- **Weapon DPS:** weapons show physical, elemental, chaos (if any) and total DPS, calculated as in Exiled Exchange 2 (MIT, credited in `overlay/main/services/weapon-dps.js` and `overlay/test/items/SOURCES.md`). Min-filter checkboxes for Total DPS, pDPS and eDPS map to trade2 `equipment_filters.filters.dps / pdps / edps` (checked against the live `/api/trade2/data/filters`; trade2 has no `weapon_filters` group). They apply to Search and to Open on trade. The physical DPS minimum uses 20% quality, as EE2 does. Test: `overlay/test/weapon-dps.test.js`, which compares against values computed by EE2 itself.

## Visual system (1.0.0)

Every window follows Pixel's "worn field instrument" system (Tarnished Brass & Ash). It replaces the yellow Kandinsky look of 0.8.7. Behaviour is unchanged.

- Surfaces: base `#161412`, panels `#211E1A`, 1px rules `#4A4036`.
- Text is bone `#E8E0D4`; secondary labels are ash `#8C8175`, small caps with wide tracking.
- Brass `#B8864A` / `#D4A574` marks prices, timers, the current action and the active tab. Blood `#8B3A3A` / `#5C2A2A` marks risk, missing logs and missed rewards. Verdigris `#4A6B5A` marks gains, collected bonuses and the live zone on the map.
- Corners are 0–2px. No gradients, glows, blur, purple or ambient pulse animations; only the idle fade moves.
- Fonts are bundled: Source Sans 3 for the interface, IBM Plex Mono only for prices and timers.
- Idle windows fade to 0.45 and return to full opacity on hover.
- The act-atlas map art and the interlude parchment are kept as they were.

## Overlay

- Frameless, transparent, always-on-top window.
- Drag to move. Drag any edge or corner to resize.
- When the pointer is elsewhere, the panel fades so it covers less of the game.
- Two rows of controls. The original buttons stay on top: run timer, RU/EN, collapse, lock, companion, settings, close. The gold tool icons sit on the row under them.
- Tool icons show a name on hover. Hover text stays inside the window: it is placed under the icon, moved left or right to fit, shown above when there is no room below, and wrapped when it is wider than the window.
- Divine rate is a hover on the sun icon. It shows the current league, chaos per divine, and exalted per chaos. It is not its own window.

## Game and zone detection

- Watches the Path of Exile 2 process and the client log (`Client.txt` / `LatestClient.txt`).
- A zone is shown only after the game is running and a new area line is written. A zone left over from the last session is not treated as the current one.
- Game closed, or game open but not in a zone yet: the play button turns red, and the window shrinks to the two button rows. Zone name, checklist, timer line, and tips stay hidden.
- Act zone with a guide: act pill, zone name, run line, tasks in this zone, and the next zone.
- Map or other area with no campaign guide: area name and monster level from the log, when the log has that level.
- Town or hideout: compact view. Only the button rows, the zone name, and the run line show. The In this zone and Next cards are hidden. The full view comes back when you enter a gameplay zone. Timer Only and the collapsed bar are left as you set them.
- The zone lap timer runs in the background on every area change, even if its popup is closed. It does not run while the game is closed.

## Campaign guide

These are the original companion tools, still in the main window.

- Current zone tasks, with a short list and a note when more tasks are hidden.
- Next zone.
- Level recommendation and an OK / low-level line.
- Run timer: start, pause, and reset. Timer-only mode shows the big clock and hides the guide.
- Pace against the best saved run for that zone.
- Campaign bonuses, vendor checkpoints, and power spikes in the guide data.
- Russian and English.
- Themes: classic and dark fantasy. Density, scale, text size, opacity, and visual effects.
- Lock so the overlay cannot be dragged. Collapse to a bar.
- Setup for the log file, with auto-detect or a manual path.
- Settings, companion, and the other utility windows from the original app.
- System tray, with a tray icon. Global hotkey for the prices popup: Ctrl+Shift+P.

## Tool popups

Each tool is its own small window. Open one from its gold icon or from the tray. Drag a window by its card. Close it with the cross. They use the same purple theme as the main overlay and fade when the pointer leaves.

| Icon | Window | What it does |
|---|---|---|
| Compass | Compass | Short direction hint for the current act zone: which way to leave the entrance, based on the Mobalytics layouts. It updates when the zone changes. |
| Clock | Zone lap | Time spent in the current area. Starts on zone entry even if this window was closed. |
| Coins | Prices | Live poe.ninja prices for the items you chose, in exalted, chaos, or divine by value. |
| Sack | Loot pile | Paused. GGG has no Path of Exile 2 stash API yet, so the stash scan is off. |
| Chart | Market adviser | Liquid exchange items that dipped and tend to recover over the next 8 hours, with the league day and phase on top. Each one shows an expected range, confidence, risk, hold window, and a note on the item's league-cycle curve. A separate Momentum (risky) tab lists the fastest risers, for awareness only. Rare pop-up alerts for strong setups on foundational items. |
| Sun | Divine rate | Hover only. League name, chaos per divine, and exalted per chaos. |

### Price format

Every price in the app uses the same format: Prices, the picker, Market adviser, Loot pile, and the divine rate.

- Under 1 chaos: exalted, for example `7 ex`.
- From 1 chaos up to under 1 divine: chaos, for example `12.5c`.
- 1 divine or more: divine, for example `2.3 div`.
- A currency is never priced in itself. Divine Orb shows in chaos (`11.3c`), Chaos Orb in exalted (`36 ex`), and Exalted Orb is `1 ex`.
- 100 or more is a whole number. From 1 to 100 there is one decimal. Under 1 there are two. Trailing zeros are dropped. A value too small to show is `<0.1 ex`, never `0.00`.
- The chaos and exalted rates come from the same poe.ninja book as the prices.

### Prices

- Pulls non-gear data from poe.ninja: currency, fragments, essences, runes, soul cores, uncut gems, lineage and support gems, omens, and the league mechanics that poe.ninja lists (Expedition, Ritual, Delirium, Breach, Abyss, Ultimatum).
- The open prices window refreshes from poe.ninja about every 10 minutes.
- Currency items start ticked. Tick or untick items in the picker; the prices window updates from that list.
- The picker has a search box.
- The current league is taken from poe.ninja and stored with the price book.

### Market adviser

Replaces Price drift. It opens from the same chart icon and the same tray item. The old drift snapshots are deleted.

**Data**
- The source is GGG's public Currency Exchange history (`web.poecdn.com/api/currency-exchange/poe2/<hour>`). It needs no login and no POESESSID.
- The app downloads one hourly file at about 5 minutes past each hour, plus up to 2 minutes of random delay. That is roughly 2 MB a day.
- On the first run it downloads the last 7 days (168 hourly files, about 15 MB) in the background, one request every 0.4 s. This usually finishes in 1 to 3 minutes.
- Only the current league is kept, in compact files under `%APPDATA%\poe2-act-companion-overlay\market\<league>\` (about 20 KB per hour). Files older than 14 days are deleted.
- When the challenge league changes, the old league's history is removed and the 7-day download runs again.
- The log is `market-adviser.log` in the same folder as the app settings.

**Scoring**
- After each new hour, a hidden background process (no console window) scores every item. It writes `market\adviser.json` and exits. A run takes well under a second.
- Prices are in divine, from hourly volume-weighted trades. Divine, Exalted, and Chaos are the reference currencies and are not ranked.
- **League clock (0.8.5):** the app knows when each PoE2 league opened (built-in table: Dawn of the Hunt, Rise of the Abyssal, Fate of the Vaal, Runes of Aldur, Forbidden Rites). For a new league it finds the first trading hour in the same GGG feed (about 15 small requests, once) and stores it in `market\meta.json`. The first download never goes back past the league start.
- The top line shows the league day and phase, for example "Day 93 of Forbidden Rites · late league: inflation phase". Phases come from five leagues of hourly history (prices in divines): launch (first 3 days, scarcity spike falling fast), week 1 (post-launch deflation), week 2 (still deflating, mid-tier omens soften), weeks 3–4 (settling), late league (inflation phase).
- Main tab, **Dip recovery**: items ranked by a model trained across all five past leagues. It uses the 0.8.4 recovery signals (6/24/72-hour moves, distance from the 7-day level, volume, listings, spread) plus league age, the item group's league-cycle curve and the item's move against that curve. Before day 4 of a league, or if the league start is unknown, it falls back to the 0.8.4 model.
- Each row shows the price, a 7-day sparkline, the expected 24-hour range, confidence, risk, the hold window, why it was picked, any warnings (still falling, listings piling up, buyers thin, already pumped, wide spread), and a curve note: the 8-hour model expectation after costs, what the group's curve usually does in the next 24 hours at this league age, and how far the item has moved against the curve over 72 hours.
- Confidence is deliberately low. In a walk-forward test on four past leagues (train on earlier leagues, test on the next; liquid items; after 3–10% costs), the top 10 picks averaged +3.0% over 8 hours (median +0.8%, 52% going up, +0.5% to +4.0% depending on the league), −0.3% over 24 hours and −0.7% over 48 hours. Buying every liquid item lost about 3.3% over the same windows. The league-cycle curve alone did not beat the market. The fallback ranking (0.8.4 rebound logic, used before day 4 or without a league start) lost 3.7–4.7% over 24 hours in the same test. The popup footers quote these numbers (0.8.6; earlier builds quoted an older single-league backtest of +6.5% that did not hold up). That is not advice. The full cross-check is in `research/poe2-league-cycle-economy.md`.
- **Momentum (risky)** tab: the fastest 24-hour risers, with a warning line. In a walk-forward test on 4 past leagues, buying the 10 fastest liquid risers lost 11.6% on average over the next 24 hours after costs (15.3% when thin items are included); only 36–38% of picks went up.

**Alerts (0.8.5)**
- A small pop-up appears when an 8-hour buy setup clears a strict per-phase bar on a liquid, foundational item: at least 1000 divine traded in 24 hours, traded in at least 22 of the last 24 hours, and one of Currency, Omens, Essences, Catalysts, Soul cores, Fragments, Ritual, Abyss, Runes, Emotions or Breach.
- Bars and their measured hit rates (out of sample, after costs): week 1 77% of 26 past cases; weeks 3–4 57% of 21; late league 58% of 85. Launch and week 2: nothing cleared the bar, so there are no alerts then. Expect about 0–1.5 alerts a day, usually around 0.5.
- The pop-up shows the item, its price, the past 8-hour range of the setup (middle half), the hit rate and number of cases, a one-line reason, and a reminder that prices can fall instead.
- It never takes focus. It appears next to the overlay, lets clicks pass through except on its buttons, and hides after 15 seconds (it waits while the mouse is on a button). Buttons: **Open adviser**, **Mute this item 24h**, **Dismiss**. No sound.
- Each item alerts at most once per 24 hours. Alerts are never shown on data older than 2 hours.
- Settings → **Market alerts**: on/off (on by default), max alerts per day (0–5, default 3), stay quiet in maps and other combat zones (default on; the alert waits until town or hideout, up to 90 minutes), minimum historical hit rate (50–90%, default 55%), and **Preview an alert**.
- Alert history and mutes are in `market\alerts-state.json`, settings in `market\alerts-settings.json`.

**Filters and states**
- By default only liquid items are shown, meaning at least 200 divine traded in 24 hours. Tick **Include thin items** to go down to 20 divine. There is also a category filter.
- **First run:** the popup shows download progress, then the ranking.
- **Stale data:** a grey banner after 2 hours without fresh data, and the ranking is hidden after 6 hours.
- **Offline:** the popup shows the feed error and retries every 10 minutes.

### Loot pile

- Paused in this release. Grinding Gear Games has no official Path of Exile 2 stash API, so the overlay does not read the stash and does not show a value.
- The popup says so in the overlay language (English or Russian).
- The pathofexile.com sign-in window, the Settings account card, and the tray sign-in item are hidden while the scan is off. The scan and sign-in code is still in the app, behind a `STASH_API_ENABLED` flag, and can be turned back on when GGG ships a PoE 2 stash API. Until then it makes no pathofexile.com requests.

### Compass

- Text hint for how the zone is laid out from the entrance, not a picture.
- Next zone is shown in the overlay language.
- Covered layouts include the Act 1 and Act 2 areas that were taken from the Mobalytics pages (Clearfell, Grelwood, Red Vale, Grim Tangle, the cemeteries, Hunting Grounds, Freythorn, Ogham, Vastiri, and the others in that set).
- An area without a stored layout shows the zone name and the guide objective instead of a direction.

## Price badges

- Small brass price numbers (IBM Plex Mono) on currency-type items in the inventory and the stash: currency, essences, omens, runes, soul cores, catalysts, splinters, fragments, Delirium, Breach, Expedition, Abyss, idols and lineage supports. Since 0.8.6 also on **uniques** (brass-edged badge, price marked "~").
- Prices come from poe.ninja for the current league and refresh every 10 minutes. They use the same exalted / chaos / divine format as the rest of the app.
- **0.8.6, items poe.ninja does not list:** poe.ninja leaves out thin items (17 of the 82 essences in Forbidden Rites at the time of writing, e.g. Lesser Essence of Flames, Greater Essence of the Mind, Essence of Insulation). Their icons now come from poe2scout, so they are recognised instead of being mistaken for a look-alike. Their price comes from the market adviser's Currency Exchange history (median hourly price over 7 days, at least 10 units over 3 hours), else from poe2scout with 10+ listings, and is marked "~". A fallback price higher than a higher tier of the same essence is treated as a stray trade and dropped. Without a trustworthy price the item gets no badge.
- **0.8.6, look-alike essences:** matching now also compares hue, so Insulation/Flames and Ice/Sorcery style pairs that differ mostly in colour are told apart. In a synthetic test of all 82 essences, 76 are priced correctly in grid tabs and 70 in the special essence-tab layout (was 48 and 31), with no wrong prices (was 1–5).
- **0.8.6, uniques:** prices and icons from poe.ninja's PoE2 unique pages (weapons, armours, accessories, flasks, jewels, charms, tablets, relics: every unique category it lists), 8 requests per 10-minute refresh, only while the game runs. Runeforged and Runemastered copies share the plain unique's art, so the badge shows the plain copy's price and adds a "+" when a rune copy sells for more than twice as much. Only uniques with at least 10 listings get a price, shown as "~" because it is a listed-price estimate, not a sale. poe2scout fills in only the few uniques poe.ninja does not list. A unique is found by its whole footprint (2x3 armour, 1x4 staff and so on): matched against uniques of that size (see 1.0.0 below for how the footprint is found). Plain base art (about 540 bases, bundled in a small file) is matched at the same time, so a rare or magic item of a base never takes a unique's price. Uniques drawn with plain base art (e.g. Kalandra's Touch) are skipped.
- A badge shows only when the item icon clearly matches one item. Rare, magic and normal gear, waystones, uncut gems and unknown items get no badge.
- Greater and Perfect orbs are told apart by the II / III mark on the icon.
- Settings > Price badges turns it on or off. It is on by default. The status line shows how many items have prices.
- How it works: the app reads the game screen 15 times a second. While the panels are closed it only checks a thin strip of the inventory grid and the "Inventory" title (about 2 ms a frame). When the inventory opens it reads the inventory and stash panels. It does not read game memory, does not send any input, and does not touch game files.
- **1.0.0, uniques on gear:** helmets, boots, gloves, body armours, shields and two-handed or long weapons now get badges. 0.8.6 found an item's footprint by looking for grid lines hidden under it, but PoE 2 draws the grid through items too, so only dense 1-row art such as belts was found. Now every rectangle of a known unique size over occupied slots is a candidate. Candidates are dropped when art runs across their outer edge, then matched, and the best non-overlapping matches win. Items on the red "cannot use" background are matched as if they were on navy. Unique art smaller than its slot (some quarterstaves, wands, foci) is matched centred, as the game draws it. In a synthetic 2560x1440 test of all 449 uniques in stash and inventory, helmets went from 10% to 98–100%, boots from 8% to 100%, body armours from 1% to 100%, and every two-handed and long weapon class from 0% to 100%, with no wrong prices. Rings and amulets are at 90–96% (was 77–88%). `overlay/test/unique-footprints.test.js` keeps this from regressing.
- **0.8.6 speed:** badges appear about 60 ms (worst about 100 ms) after the inventory or stash opens and hide about 50 ms (worst about 70 ms) after it closes, measured at 2560x1440 (0.8.5: about 590 ms / worst 830 ms to appear, 90 / 140 ms to hide). Matches are cached by slot content, so reopening a stash needs no matching. A cold first open draws the first badges at once and fills the rest within about a second.
- 0.8.4: Price drift is replaced by the Market adviser. It keeps hourly Currency Exchange history and runs a hidden scoring job. The main tab shows dip recovery with a range, confidence, risk, and hold window. The Momentum (risky) tab shows the backtest warning.
- 0.8.3: badges for a panel hide on the first frame after you close it (stash and inventory are tracked separately). Capture ran at 10 frames per second while badges were up and 2 when they were not (replaced in 0.8.6, see above).
- 0.8.2: the badge layer is now visible over the game. A click-through window on Windows needs a layered opacity set, which the earlier builds never did.
- Settings shows whether the badge layer is on screen. A short log of window events is kept in price-badges.log in the app data folder (no screen content).
- The badges sit in a transparent, click-through layer. It only shows while there are badges, and it is left out of screenshots and recordings.
- Made for 2560x1440, borderless windowed, with the in-game UI scale at default. Other 16:9 heights should work. Exclusive fullscreen and other UI scales are not supported.
- Tested on a real inventory and normal stash tabs. The Currency tab and quad tabs still need a test in the real game.
- **1.0.1, price badges work in Conquerors of Wraeclast:** poe.ninja changed its PoE2 data format when the league started, and 1.0.0 ended up with no icons to match ("No price data"). Three things changed: (1) item icons are now absolute `assets.poe.ninja/...webp` URLs (1.0.0 glued them onto the old CDN address); (2) the icons are WebP, which Electron's main process cannot decode, so the bytes go to the badge window, which decodes them with `createImageBitmap`; (3) prices are in exalted (1 divine = about 36 ex) instead of divine, so every price is converted with the page's own `core.rates`. The old format still works. `overlay/main/services/ninja-units.js`, `overlay/test/ninja-units.test.js`.
- **1.0.1, league:** detected automatically instead of hard-coded: poe.ninja's `data/index-state` (the league it indexes, never Standard, Hardcore or Early Access), then poe2scout's `IsCurrent`, then poe.ninja's league list, each candidate checked for real Currency data. If everything fails, the last league that worked is used. Settings → Price badges has a League field: empty means automatic, a name pins that league. The tool windows, the divine rate and the market adviser use the same league. `overlay/main/services/league.js`, `overlay/test/league.test.js`.
- **1.0.1, request cache:** every poe.ninja and poe2scout request goes through `overlay/main/services/net-cache.js`: a disk cache (`userData/net-cache`) with a 25-minute TTL (poe.ninja itself caches 30), identical in-flight requests merged, at most 4 at once, stale data served when a request fails (up to 7 days old), and a per-host back-off on 429/503 that follows Retry-After (otherwise 30 s doubling to 30 min). Badges read prices from memory and never fetch per badge. A restart within 25 minutes makes no requests. `overlay/test/net-cache.test.js`.
- **1.0.1, known gap:** early in a league poe.ninja and poe2scout list very few uniques (2 weapons on launch day), so unique badges are sparse until they fill in; currency, essences, runes and the other exchange items are complete.

## Price check (1.1.0)

An Awakened PoE Trade-style price check for any item, by its modifiers.

- **How to use:** in the game, hover an item and press **Ctrl+C** (or **Ctrl+Alt+C** for the advanced text with tiers and ranges). A panel opens next to the cursor. You press the keys yourself: the overlay only reads the clipboard (every 350 ms, only while Path of Exile 2 runs). It never sends keys to the game, never simulates input and never reads game memory.
- **Panel:** every modifier with a checkbox and editable min/max (min defaults to 90% of the rolled value; Settings → Price check). Tier and roll range are shown when you used Ctrl+Alt+C. Pseudo totals (elemental and chaos resistance, life) replace the separate resistance lines by default. Also: base type vs. item category, item level, quality, rune sockets, corrupted, rarity, sellers (online / instant buyout / both). League = the Price badges league (auto-detected or set in Settings).
- **Search:** the official trade2 API (`/api/trade2/search/poe2/{league}`, then `/api/trade2/fetch`), no login and no POESESSID. Shows the first 20 listings (price, seller, item level, listed age, matching modifiers in green) and the lowest and median price in your usual units (converted with poe.ninja rates). By default it searches once per copy with the default filters, but only when the rate limit allows it; otherwise it waits for you to press Search and shows the cooldown.
- **Rate limits:** GGG's `X-Rate-Limit-*` rules and `-State` counts are read on every reply and tracked per policy (search, fetch). Requests are queued and delayed to stay one hit under every window, and a `Retry-After` or a restriction blocks that policy until it expires. A 429 with no headers waits 60 s. The panel shows the cooldown instead of retrying.
- **Open on trade:** opens your browser at `https://www.pathofexile.com/trade2/search/poe2/{league}/{id}` with the chosen filters (the search is created on click if needed). Only `www.pathofexile.com/trade2/...` URLs can be opened.
- **Currency and other exchange items:** shows the poe.ninja price (and the stack value) and opens the Currency Exchange for that item instead of a mod search.
- **Closing (1.1.0 behaviour, replaced in 1.1.1):** the close button, Esc (captured only while the panel is visible) or clicking back into the game after you have used the panel. Pin (⊙) keeps it open. The panel is hidden from screen capture, so the price badges never read it.
- **Optional hotkey** (Settings → Price check, off by default, e.g. `Alt+D`): re-opens the last copied item. It only listens; it sends nothing.
- **Data:** `/api/trade2/data/stats` and `items` / `static` are cached on disk for 24 h through the 1.0.1 request cache.
- Code: `overlay/main/services/item-parser.js`, `trade-stats.js`, `trade-query.js`, `trade-limiter.js`, `trade-api.js`, `price-check.js`, `dist/price-check.html`, `dist/price-check-page.js`. Tests: `overlay/test/trade-price-check.test.js` (parser on 17 item texts, stat mapping, query snapshot, URL allow list, rate limiter, listing summary).
- **Known gaps:** a few lines the trade site has no stat for (e.g. some waystone and charm lines) are listed as "not on the trade site's stat list" and cannot be searched. When the same text is used by two stats, both are searched as "either one". No weighted-sum filters yet.
