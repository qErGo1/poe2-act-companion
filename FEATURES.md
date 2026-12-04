# POE2 Act Companion Overlay 0.7.2

Windows Electron overlay for Path of Exile 2. It sits above the game, reads the local client log, and keeps the campaign guide plus economy tools on screen. It does not inject into the game.

Release: [v0.7.2](https://github.com/qErGo1/poe2-act-companion/releases/tag/v0.7.2)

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
- System tray, with a tray icon and a Sign in to pathofexile.com item. Global hotkey for the prices popup: Ctrl+Shift+P.

## Tool popups

Each tool is its own small window. Open one from its gold icon or from the tray. Drag a window by its card. Close it with the cross. They use the same purple theme as the main overlay and fade when the pointer leaves.

| Icon | Window | What it does |
|---|---|---|
| Compass | Compass | Short direction hint for the current act zone: which way to leave the entrance, based on the Mobalytics layouts. It updates when the zone changes. |
| Clock | Zone lap | Time spent in the current area. Starts on zone entry even if this window was closed. |
| Coins | Prices | Live poe.ninja prices for the items you chose, in exalted, chaos, or divine by value. |
| Sack | Loot pile | Stash value, gain since the session baseline, and gain per hour. Gear is ignored. |
| Chart | Price drift | Items whose poe.ninja price moved about 8% or more since the previous snapshot. |
| Sun | Divine rate | Hover only. League name, chaos per divine, and exalted per chaos. |

### Price format

Every price in the app uses the same format: Prices, the picker, Price drift, Loot pile, and the divine rate.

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

### Price drift

- A price snapshot is kept about every three hours while a prices, rate, or drift window is open.
- The popup compares the latest snapshot with the one before it and lists the larger moves.
- The first comparison appears only after two snapshots exist, so not on the first launch.

### Loot pile

- Sign in to pathofexile.com opens a pathofexile.com login window inside the app. Log in there. The Cloudflare check on pathofexile.com usually passes by itself in a few seconds; if it shows a checkbox, tick it once. The app picks up the `POESESSID` cookie, checks it with pathofexile.com, saves it, and closes the window. No dev tools needed.
- The button is in the Loot pile popup, in Settings (Path of Exile account), and in the tray menu.
- The login window keeps its own cookie store, so later sign-ins are usually one click.
- Fallback: the app still tries a `POESESSID` saved by Chrome, Edge, Brave, or Firefox. Paste instead lets you enter the cookie by hand.
- The cookie stays on this PC and is sent only to pathofexile.com to read the account, characters, and stash.
- Expired session: when pathofexile.com answers 401 or 403, or sends the login page, the saved session is marked expired. The popup and Settings show Session expired - Sign in. After you sign in, the scan runs again once.
- Scans stash tabs, prices stackable items from the poe.ninja book, and skips gear.
- Shows stash value, gain since the first scan of the session, and gain per hour.
- Scan now, or start a new session to reset the baseline.

### Compass

- Text hint for how the zone is laid out from the entrance, not a picture.
- Next zone is shown in the overlay language.
- Covered layouts include the Act 1 and Act 2 areas that were taken from the Mobalytics pages (Clearfell, Grelwood, Red Vale, Grim Tangle, the cemeteries, Hunting Grounds, Freythorn, Ogham, Vastiri, and the others in that set).
- An area without a stored layout shows the zone name and the guide objective instead of a direction.

## Fixed in 0.7.2

- The sign-in window no longer loops on Cloudflare's "Performing security verification" page. The window now uses the app's real browser identity instead of pretending to be Chrome, and the check passes.
- Divine Orb is priced in chaos and Chaos Orb in exalted, not in themselves.

## New in 0.7.1

- Sign in to pathofexile.com from the app for the loot pile.
- Session expired - Sign in, with one retry after sign-in.
- Prices in exalted, chaos, or divine by value, everywhere.
- Compact view in towns and hideouts.
- Hover text no longer gets cut off at the window edge.
- Install and restart runs without a console window.

## Fixed in 0.7.0

- One row of tool icons. The row no longer repeats inside the header after Timer Only or collapse.
- No empty gap in the middle of the panel. The edge resize handles no longer take up space.
- The window grows back to full height when the game opens after it was shrunk.
- The play button is red whenever there is no zone yet, not only when the game is closed.
- Maps and other areas without a guide show only the area card, without empty route cards.
- Ctrl+Shift+P opens the prices popup.
- Compass shows the next zone in the overlay language, and the zone objective when there is no layout line.
- Open price windows refresh on their own.

## Updates

- Check for updates looks at the GitHub releases of `qErGo1/poe2-act-companion`.
- Download shows progress, then Install and restart copies the new build into the install folder and opens the overlay again.
- The zip is unpacked before the app quits, so the restart is a file copy plus a relaunch.
- The unpack and the restart run hidden. No console window opens.

## What this release does not do

- It does not draw the Mobalytics map images inside the compass. The compass is the written direction.
- It does not edit the loot filter. A filter notice can open FilterBlade in the browser.
- It does not log in for you. You type your login in the pathofexile.com window yourself.
- It does not show a zone until you enter one after the overlay is running.
