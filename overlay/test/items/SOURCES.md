Item texts in this folder are PoE2 clipboard copies (Ctrl+Alt+C advanced format) taken from the
Exiled Exchange 2 test suite (MIT, github.com/Kvan7/Exiled-Exchange-2, renderer/specs/Parser/items.ts),
plus hand-written plain Ctrl+C copies (plain-*.txt). trade2-stats.json.gz is
https://www.pathofexile.com/api/trade2/data/stats as of 2026-12-12.

weapons/: the Exiled Exchange 2 fixture items above (renderer/specs/Parser/items.ts, commit ea5ef6e,
MIT License, Copyright (c) 2020 Alexander Drozdov), plus plain-*.txt hand-written variants (a bow with
chaos damage, a corrupted magic mace, a unique bow). weapons/ee2-expected.json holds the DPS values
Exiled Exchange 2 itself computed for these items (ItemInfo.vue display and weaponProps filter rolls),
produced by running EE2's own parser and filter code; overlay/test/weapon-dps.test.js compares against it.
main/services/weapon-dps.js ports EE2's weapon DPS calculation (Parser.ts property lines and
getRollOrMinmaxAvg, calc-q20.ts propAt20Quality, ItemInfo.vue, filters/pseudo/item-property.ts weaponProps).

Exiled Exchange 2 MIT License:

MIT License

Copyright (c) 2020 Alexander Drozdov

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
