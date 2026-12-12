"use strict";
// Price check (1.1.0): item text parser, trade2 stat mapping, query/URL builder and the rate limiter.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const P = require("../main/services/item-parser");
const S = require("../main/services/trade-stats");
const Q = require("../main/services/trade-query");
const { createLimiter, readHeaders, parseRules, parseState } = require("../main/services/trade-limiter");
const { summarizeListings } = require("../main/services/trade-api");

const dir = path.join(__dirname, "items");
const item = (f) => P.parseItem(fs.readFileSync(path.join(dir, f + ".txt"), "utf8"));
const INDEX = S.buildIndex(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, "trade2-stats.json.gz")))));
const mapped = (f) => S.mapMods(item(f), INDEX);

// ---- parser
test("detects item text and ignores other clipboard text", () => {
  assert.equal(P.isItemText("hello"), false);
  assert.equal(P.isItemText("Item Class: Rings\nRarity: Rare\nX\nY"), true);
  assert.equal(P.isItemText("Rarity: Gem\nFireball\n"), true);
});
test("advanced rare weapon: header, ilvl, requirements, tiers, ranges", () => {
  const it = item("RareItem");
  assert.deepEqual([it.itemClass, it.rarity, it.name, it.baseType, it.itemLevel, it.advanced], ["Bows", "Rare", "Oblivion Strike", "Rider Bow", 80, true]);
  assert.deepEqual(it.requires, { level: 51, dex: 103 });
  const m = it.mods[0];
  assert.deepEqual([m.text, m.values, m.ranges, m.tier, m.affix, m.modName], ["Adds 5 to 82 Lightning Damage", [5, 82], [[1, 5], [62, 89]], 4, "prefix", "Shocking"]);
});
test("every modifier type: enchant, rune, implicit, skill, fractured, desecrated; corrupted + fractured flags; sockets, quality", () => {
  const it = item("ItemAllTheModifierTypes");
  assert.deepEqual(it.mods.map((m) => m.type), ["enchant", "rune", "rune", "implicit", "skill", "fractured", "explicit", "explicit", "explicit", "desecrated", "explicit"]);
  assert.equal(it.flags.corrupted, true); assert.equal(it.flags.fractured, true);
  assert.equal(it.sockets, 2); assert.equal(it.quality, 20);
});
test("unique: flavour text is not a modifier", () => {
  const it = item("UniqueItem");
  assert.equal(it.name, "The Eternal Spark");
  assert.equal(it.mods.length, 5);
  assert.ok(!it.mods.some((m) => /stormcloud/.test(m.text)));
});
test("waystone tier, unidentified magic ring, charm quality, gem level, normal helmet", () => {
  assert.equal(item("RareMap").mapTier, 14);
  const u = item("UnidentifiedTier"); assert.equal(u.flags.unidentified, true); assert.equal(u.mods[0].type, "implicit");
  assert.equal(item("CharmQuality").quality, 14);
  const g = item("MetaSkillGem"); assert.equal(g.rarity, "Gem"); assert.equal(g.gemLevel, 14); assert.equal(g.baseType, "Mirage Archer");
  const n = item("NormalItem"); assert.equal(n.mods.length, 0); assert.equal(n.quality, 9);
  assert.equal(item("plain-gem").gemLevel, 19);
});
test("plain Ctrl+C text: (implicit) tag, reduced, corrupted, stack size", () => {
  const it = item("plain-ring");
  assert.equal(it.advanced, false);
  assert.equal(it.mods[0].type, "implicit"); assert.equal(it.mods[0].text, "+26% to Cold Resistance");
  assert.equal(it.flags.corrupted, true);
  assert.deepEqual(item("plain-currency").stack, { size: 7, max: 20 });
});
test("magic item base is found inside the affixed name", () => {
  const it = P.resolveMagicBase(item("MagicItem"), ["Temple Maul", "Maul", "Ring"]);
  assert.equal(it.baseType, "Temple Maul");
});

// ---- stat mapping
const ids = (f) => Object.fromEntries(mapped(f).map((m) => [m.text, m.ids]));
test("mods map to trade2 stat ids (explicit, implicit, rune, enchant, fractured, desecrated, skill)", () => {
  const m = ids("ItemAllTheModifierTypes");
  assert.deepEqual(m["45% increased Elemental Damage with Attacks"], ["enchant.stat_387439868"]);
  assert.deepEqual(m["18% increased Physical Damage"], ["rune.stat_1509134228"]);
  assert.deepEqual(m["Loads an additional bolt"], ["implicit.stat_1967051901"]);
  assert.deepEqual(m["Adds 10 to 273 Lightning Damage"], ["fractured.stat_3336890334"]);
  assert.deepEqual(m["Gain 21 Mana per enemy killed"], ["desecrated.stat_1368271171"]);
  assert.match(m["Grants Skill: Level 18 Cackling Companions"][0], /^skill\./);
});
test("two-value mods average; reduced becomes a negative increased", () => {
  const w = mapped("RareItem").find((x) => /Lightning Damage/.test(x.text));
  assert.equal(w.value, 43.5); assert.deepEqual(w.range, [31.5, 47]);
  const r = mapped("plain-ring").find((x) => /Mana Regeneration/.test(x.text));
  assert.equal(r.value, -12); assert.match(r.ids[0], /^explicit\./);
});
test("local vs global: evasion on a ring is global, on a helmet local where a (Local) stat exists", () => {
  assert.equal(S.normalize("+143 to Evasion Rating").key, "# to evasion rating");
  const ring = mapped("RareWithImplicit").find((x) => /Evasion/.test(x.text));
  const helm = S.mapMods({ itemClass: "Helmets", mods: [{ type: "explicit", text: "+50 to Evasion Rating", values: [50], section: 1, sure: true }] }, INDEX)[0];
  assert.notDeepEqual(ring.ids, helm.ids);
  assert.match(helm.statText, /\(Local\)/);
});
test("pseudo totals: elemental and chaos resistance, life", () => {
  const p = S.pseudoMods(mapped("plain-ring"));
  const by = Object.fromEntries(p.map((x) => [x.ids[0], x.value]));
  assert.equal(by["pseudo.pseudo_total_elemental_resistance"], 26 + 35 + 21);
  assert.equal(by["pseudo.pseudo_total_chaos_resistance"], 14);
  assert.equal(by["pseudo.pseudo_total_life"], 82);
  const ring = S.pseudoMods(mapped("RareWithImplicit"));
  assert.equal(ring.find((x) => /elemental/.test(x.ids[0])).value, 8 * 3 + 15);
});
test("flavour/description lines of plain text are dropped when they map to nothing", () => {
  const m = mapped("plain-jewel");
  assert.deepEqual(m.map((x) => x.text), ["12% increased Attack Speed", "+18% to Fire Resistance", "8% increased maximum Life"]);
});

// ---- query builder (snapshot)
test("default filters + query JSON for a rare ring (snapshot)", () => {
  const it = item("plain-ring");
  const f = Q.defaultFilters(it, S.mapMods(it, INDEX), { minPercent: 90 });
  const q = Q.buildQuery(f);
  assert.deepEqual(q, {
    query: {
      status: { option: "online" },
      stats: [{ type: "and", filters: [
        { id: "pseudo.pseudo_total_life", value: { min: 73 }, disabled: false },
        { id: "pseudo.pseudo_total_chaos_resistance", value: { min: 12 }, disabled: false },
        { id: "pseudo.pseudo_total_elemental_resistance", value: { min: 73 }, disabled: false }
      ] }],
      filters: { type_filters: { filters: { category: { option: "accessory.ring" }, rarity: { option: "nonunique" } } }, misc_filters: { filters: { corrupted: { option: "true" } } } }
    },
    sort: { price: "asc" }
  });
});
test("unique: searched by name + base, mods off by default; waystone tier; minimum %", () => {
  const it = item("UniqueItem");
  const q = Q.buildQuery(Q.defaultFilters(it, S.mapMods(it, INDEX)));
  assert.equal(q.query.name, "The Eternal Spark"); assert.equal(q.query.type, "Crystal Focus");
  assert.equal(q.query.stats[0].filters.length, 0);
  assert.deepEqual(q.query.filters.type_filters.filters.rarity, { option: "unique" });
  const w = item("RareMap");
  assert.deepEqual(Q.buildQuery(Q.defaultFilters(w, S.mapMods(w, INDEX))).query.filters.map_filters, { filters: { map_tier: { min: 14, max: 14 } } });
  assert.equal(Q.defaultMin(100, 90), 90); assert.equal(Q.defaultMin(57, 80), 45); assert.equal(Q.defaultMin(4.95, 90), 4.46);
});
test("currency goes to the exchange, gear to a mod search", () => {
  assert.equal(Q.isExchangeItem(item("plain-currency")), true);
  assert.equal(Q.isExchangeItem(item("RareItem")), false);
});

// ---- URLs
test("URL builder and the open-in-browser allow list", () => {
  assert.equal(Q.searchUrl("Conquerors of Wraeclast"), "https://www.pathofexile.com/api/trade2/search/poe2/Conquerors%20of%20Wraeclast");
  assert.equal(Q.fetchUrl(["a", "b"], "Q1"), "https://www.pathofexile.com/api/trade2/fetch/a,b?query=Q1&realm=poe2");
  const site = Q.siteUrl("Conquerors of Wraeclast", "AbC123");
  assert.equal(site, "https://www.pathofexile.com/trade2/search/poe2/Conquerors%20of%20Wraeclast/AbC123");
  assert.equal(Q.isTradeSiteUrl(site), true);
  assert.equal(Q.isTradeSiteUrl(Q.exchangeUrl("Standard", "exalted")), true);
  for (const bad of ["http://www.pathofexile.com/trade2/search/poe2/X/Y", "https://evil.com/trade2/search/poe2/X/Y", "https://www.pathofexile.com.evil.com/trade2/search/poe2/X", "https://www.pathofexile.com/forum", "https://u:p@www.pathofexile.com/trade2/search/poe2/X", "javascript:alert(1)"])
    assert.equal(Q.isTradeSiteUrl(bad), false, bad);
});

// ---- rate limiter
const hdrs = (o) => ({ get: (k) => o[k.toLowerCase()] ?? null });
test("rate-limit header parsing", () => {
  assert.deepEqual(parseRules("5:10:60,15:60:300"), [{ hits: 5, period: 10, penalty: 60 }, { hits: 15, period: 60, penalty: 300 }]);
  assert.deepEqual(parseState("1:10:0"), [{ hits: 1, period: 10, restricted: 0 }]);
  const h = readHeaders(hdrs({ "x-rate-limit-policy": "trade-search-request-limit", "x-rate-limit-rules": "Ip", "x-rate-limit-ip": "5:10:60", "x-rate-limit-ip-state": "2:10:0", "retry-after": "7" }).get);
  assert.equal(h.policy, "trade-search-request-limit"); assert.equal(h.rules[0].limits[0].hits, 5); assert.equal(h.rules[0].state[0].hits, 2); assert.equal(h.retryAfter, 7);
});
function fakeTime() { const c = { t: 0, slept: [] }; c.now = () => c.t; c.sleep = async (ms) => { c.slept.push(ms); c.t += ms; }; return c; }
test("queues requests to stay under the learned rule (with a 1-hit safety margin)", async () => {
  const c = fakeTime();
  const L = createLimiter({ now: c.now, sleep: c.sleep });
  const res = { status: 200, headers: hdrs({ "x-rate-limit-rules": "Ip", "x-rate-limit-ip": "3:10:60" }) };
  const at = [];
  for (let i = 0; i < 5; i++) await L.schedule("s", async () => { at.push(c.t); return res; });
  // 3 hits per 10 s minus margin = 2 per window
  assert.equal(at[0], 0); assert.equal(at[1], 0);
  assert.ok(at[2] >= 10000, String(at)); assert.ok(at[4] >= 20000, String(at));
});
test("Retry-After and a restricted state block the policy; 429 without headers backs off 60 s", async () => {
  const c = fakeTime();
  const L = createLimiter({ now: c.now, sleep: c.sleep });
  await L.schedule("s", async () => ({ status: 429, headers: hdrs({ "retry-after": "30" }) }));
  assert.ok(L.waitMs("s") >= 29000);
  let waited = 0;
  await L.schedule("s", async () => ({ status: 200, headers: hdrs({}) }), (ms) => { waited = Math.max(waited, ms); });
  assert.ok(c.t >= 30000 && waited >= 29000);
  L.update("f", hdrs({ "x-rate-limit-rules": "Ip", "x-rate-limit-ip": "10:5:10", "x-rate-limit-ip-state": "11:5:10" }).get, 429);
  assert.ok(L.waitMs("f") >= 9000);
  L.update("g", hdrs({}).get, 429);
  assert.ok(L.waitMs("g") >= 59000);
});
test("server-side hits we did not make are counted (state header pads our log)", () => {
  const c = fakeTime();
  const L = createLimiter({ now: c.now, sleep: c.sleep });
  L.update("s", hdrs({ "x-rate-limit-rules": "Ip", "x-rate-limit-ip": "5:10:60", "x-rate-limit-ip-state": "4:10:0" }).get, 200);
  assert.ok(L.waitMs("s") > 0);
});
test("a busy long window does not block the short ones (live headers, 2026-12-12)", () => {
  const c = fakeTime();
  const L = createLimiter({ now: c.now, sleep: c.sleep });
  L.update("s", hdrs({ "x-rate-limit-rules": "Ip", "x-rate-limit-ip": "5:10:60,15:60:300,30:300:1800,600:21600:3600", "x-rate-limit-ip-state": "1:10:0,1:60:0,1:300:0,24:21600:0" }).get, 200);
  assert.equal(L.waitMs("s"), 0);
  L.update("s", hdrs({ "x-rate-limit-rules": "Ip", "x-rate-limit-ip": "5:10:60,15:60:300,30:300:1800,600:21600:3600", "x-rate-limit-ip-state": "1:10:0,1:60:0,1:300:0,599:21600:0" }).get, 200);
  assert.ok(L.waitMs("s") > 3600e3, "600/6h rule nearly used up: wait for that window");
});
test("concurrent schedules run one at a time per policy", async () => {
  const L = createLimiter({ defaultLimits: [{ hits: 100, period: 10 }] });
  let running = 0, peak = 0;
  await Promise.all([1, 2, 3].map(() => L.schedule("s", async () => { running++; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 5)); running--; return { status: 200, headers: hdrs({}) }; })));
  assert.equal(peak, 1);
});

// ---- listings summary
test("listing summary: price in divine, median, matching mods highlighted", () => {
  const now = Date.parse("2026-12-12T06:00:00Z");
  const mk = (amount, currency, mods) => ({ listing: { price: { amount, currency }, account: { name: "acc#1", lastCharacterName: "Char" }, indexed: "2026-12-12T05:30:00Z" }, item: { ilvl: 80, explicitMods: mods } });
  const r = summarizeListings([mk(1, "divine", ["+80 to maximum Life"]), mk(72, "exalted", ["+10 to Strength"]), mk(3, "divine", [])], (c) => ({ divine: 1, exalted: 1 / 36 }[c]), ["+82 to maximum Life"], now);
  assert.deepEqual(r.summary, { n: 3, min: 1, median: 2, max: 3 });
  assert.equal(r.rows[0].ageMin, 30); assert.equal(r.rows[0].account, "Char");
  assert.equal(r.rows[0].mods[0].hit, true); assert.equal(r.rows[1].mods[0].hit, false);
});
