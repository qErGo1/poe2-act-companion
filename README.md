# POE2 Act Companion

Private build of the Electron overlay, with separate sticky tool windows. Version 1.1.2 stops price badges from appearing during gameplay when no panel is open. Version 1.1.1 fixes Alt+Tab for helper windows, adds unique badges in reward/choice windows, makes the price check panel click-free, rechecks the same item by default and shows weapon DPS. Version 1.1.0 adds an on-demand price check (hover an item in the game, press Ctrl+C; the overlay only reads the clipboard and never sends keys) and uses Pixel's Tarnished Brass & Ash system: flat warm-dark panels, 1px rules, brass only for prices, timers and the current action, and bundled Source Sans 3 / IBM Plex Mono fonts.

## Install

1. Open the latest Release on this repository.
2. Download `POE2-Overlay-Ready.zip`.
3. Unzip it.
4. Open the folder `POE2 Act Companion Overlay`.
5. Run `POE2 Act Companion Overlay.exe`.

Nothing else needs to be installed.

## Tools

Right-click the tray icon and open Tools. Each item is its own window. Drag it by the title. The × hides that window only.

- Compass: current zone, next zone, and the route line.
- Zone lap: starts when the game log enters a zone.
- Divine rate, Prices, Loot pile, Price drift. Ctrl+Shift+P toggles Prices.
- Prices show in exalted under 1 chaos, in chaos under 1 divine, and in divine above that.
- Price badges: small poe.ninja prices on currency, essences, omens, runes and other currency-type items, and on uniques of every size (rings to 2x4 weapons), in the inventory and stash. It reads the screen only. Play in borderless windowed. Turn it off in Settings > Price badges.
- Loot pile is paused: GGG has no Path of Exile 2 stash API yet, so the stash scan is off.

See [FEATURES.md](FEATURES.md) for the full list.

## Tests

`node --test overlay/test/*.test.js` runs the unique price badge regression test (helmets, boots, gloves, body armours, two-handed and long weapons, rings, amulets, belts) on a bundled 2560x1440 fixture.
