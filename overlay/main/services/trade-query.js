"use strict";
// Builds trade2 search queries and site URLs from a parsed item plus the panel's choices. Pure.
Object.defineProperty(exports, "__esModule", { value: true });
const S = require("./trade-stats");

const SITE = "https://www.pathofexile.com";
const CATEGORY = {
    Claws: "weapon.claw", Daggers: "weapon.dagger", "One Hand Swords": "weapon.onesword", "One Hand Axes": "weapon.oneaxe", "One Hand Maces": "weapon.onemace",
    Spears: "weapon.spear", Flails: "weapon.flail", "Two Hand Swords": "weapon.twosword", "Two Hand Axes": "weapon.twoaxe", "Two Hand Maces": "weapon.twomace",
    Quarterstaves: "weapon.warstaff", Talismans: "weapon.talisman", Bows: "weapon.bow", Crossbows: "weapon.crossbow", Wands: "weapon.wand", Sceptres: "weapon.sceptre",
    Staves: "weapon.staff", Traps: "weapon.trap", Helmets: "armour.helmet", "Body Armours": "armour.chest", Gloves: "armour.gloves", Boots: "armour.boots",
    Quivers: "armour.quiver", Shields: "armour.shield", Foci: "armour.focus", Bucklers: "armour.buckler", Amulets: "accessory.amulet", Belts: "accessory.belt",
    Rings: "accessory.ring", "Skill Gems": "gem.activegem", "Support Gems": "gem.supportgem", "Meta Gems": "gem.metagem", Jewels: "jewel",
    "Life Flasks": "flask.life", "Mana Flasks": "flask.mana", Charms: "flask.charm", Waystones: "map.waystone", Tablets: "map.tablet", Relics: "sanctum.relic",
    Omen: "currency.omen", Omens: "currency.omen", Runes: "currency.rune", "Soul Cores": "currency.soulcore", Idols: "currency.idol"
};
const RARITY = { Normal: "normal", Magic: "magic", Rare: "rare", Unique: "unique" };
const STATUS = { online: "online", onlineleague: "onlineleague", instant: "securable", any: "available" };

function round(v, digits) { const k = Math.pow(10, digits); return Math.round(v * k) / k; }
// Default min for a rolled value: pct% of it, rounded towards zero; negative values flip (they are "reduced").
function defaultMin(value, pct) {
    if (value == null || !isFinite(value)) return null;
    const f = (pct == null ? 90 : pct) / 100;
    const v = value * f;
    const d = Math.abs(value) < 10 && value % 1 !== 0 ? 2 : 0;
    return value >= 0 ? (d ? round(v, d) : Math.floor(v)) : (d ? round(v, d) : Math.ceil(v));
}

function isExchangeItem(item) {
    return Boolean(item) && (item.rarity === "Currency" || /Currency|Omen|Rune|Soul Core|Fragment|Essence|Splinter|Catalyst|Socketable|Idol|Expedition|Delirium|Breach|Ritual/i.test(item.itemClass || "")) && !item.mods.some((m) => m.type === "explicit" && m.sure);
}

// Default panel state for an item: which filters start enabled.
function defaultFilters(item, mapped, opts = {}) {
    const dps = opts.dps || null;
    const pct = opts.minPercent == null ? 90 : opts.minPercent;
    const pseudo = S.pseudoMods(mapped);
    const usePseudoRes = pseudo.some((p) => /elemental_resistance|chaos_resistance/.test(p.ids[0]));
    const usePseudoLife = pseudo.some((p) => p.ids[0] === "pseudo.pseudo_total_life");
    const unique = item.rarity === "Unique";
    const stats = [];
    for (const m of mapped) {
        if (!m.ids || !m.ids.length) continue;
        let enabled = !unique && m.type !== "skill" && m.type !== "rune";
        if (usePseudoRes && S.isResistance(m)) enabled = false;
        if (usePseudoLife && S.normalize(m.text).key === "# to maximum life") enabled = false;
        if (m.value != null && m.value < 0) enabled = false; // "reduced" lines are downsides
        if (m.value == null && (m.type === "implicit" || m.type === "enchant")) enabled = false;
        stats.push({ ids: m.ids, text: m.text, type: m.type, value: m.value, range: m.range || null, tier: m.tier || null, enabled, min: m.value == null ? null : defaultMin(m.value, pct), max: null });
    }
    for (const p of pseudo) stats.unshift({ ids: p.ids, text: p.text, type: "pseudo", value: p.value, enabled: !unique, min: defaultMin(p.value, pct), max: null });
    return {
        name: unique ? item.name : null,
        baseType: item.baseType,
        useBase: unique || item.rarity === "Normal" || item.rarity === "Magic" || !CATEGORY[item.itemClass],
        category: CATEGORY[item.itemClass] || null,
        rarity: unique ? "unique" : null,
        ilvl: { enabled: false, min: item.itemLevel },
        quality: { enabled: false, min: item.quality },
        sockets: { enabled: false, min: item.sockets || null },
        corrupted: item.flags.corrupted ? "true" : (unique ? "false" : null),
        mapTier: item.mapTier,
        gemLevel: item.gemLevel,
        status: opts.status || "online",
        stats,
        // DPS filters start unticked; mins are EE2's filter rolls floored (physical at 20% quality).
        weapon: dps ? {
            dps: { enabled: false, min: dps.filter.dps ? Math.floor(dps.filter.dps) : null },
            pdps: { enabled: false, min: dps.hasPhysical ? Math.floor(dps.filter.pdps) : null },
            edps: { enabled: false, min: dps.hasElemental ? Math.floor(dps.filter.edps) : null }
        } : null
    };
}

function buildQuery(f) {
    const q = { status: { option: STATUS[f.status] || f.status || "online" }, stats: [{ type: "and", filters: [] }], filters: {} };
    if (f.name) q.name = f.name;
    if (f.useBase && f.baseType) q.type = f.baseType;
    const type = {};
    if (!f.useBase && f.category) type.category = { option: f.category };
    if (f.rarity) type.rarity = { option: f.rarity };
    else if (!f.name) type.rarity = { option: "nonunique" };
    if (f.ilvl && f.ilvl.enabled && f.ilvl.min != null) type.ilvl = { min: f.ilvl.min };
    if (f.quality && f.quality.enabled && f.quality.min != null) type.quality = { min: f.quality.min };
    if (Object.keys(type).length) q.filters.type_filters = { filters: type };
    const equip = {};
    if (f.sockets && f.sockets.enabled && f.sockets.min) equip.rune_sockets = { min: f.sockets.min };
    // Weapon DPS minimums (1.1.1). Live trade2 data/filters: dps / pdps / edps are in equipment_filters.
    for (const k of ["dps", "pdps", "edps"]) {
        const w = f.weapon && f.weapon[k];
        if (w && w.enabled && w.min != null && w.min !== "" && isFinite(+w.min)) equip[k] = { min: +w.min };
    }
    if (Object.keys(equip).length) q.filters.equipment_filters = { filters: equip };
    const misc = {};
    if (f.corrupted === "true" || f.corrupted === "false") misc.corrupted = { option: f.corrupted };
    if (f.gemLevel != null && f.useGemLevel) misc.gem_level = { min: f.gemLevel };
    if (Object.keys(misc).length) q.filters.misc_filters = { filters: misc };
    if (f.mapTier != null) q.filters.map_filters = { filters: { map_tier: { min: f.mapTier, max: f.mapTier } } };
    for (const s of f.stats || []) {
        if (!s.enabled || !s.ids || !s.ids.length) continue;
        const value = {};
        if (s.min != null && s.min !== "") value.min = +s.min;
        if (s.max != null && s.max !== "") value.max = +s.max;
        if (s.ids.length === 1) q.stats[0].filters.push({ id: s.ids[0], value, disabled: false });
        else q.stats.push({ type: "count", value: { min: 1 }, filters: s.ids.map((id) => ({ id, value, disabled: false })) });
    }
    return { query: q, sort: { price: "asc" } };
}

const enc = (league) => encodeURIComponent(league);
function searchUrl(league) { return `${SITE}/api/trade2/search/poe2/${enc(league)}`; }
function fetchUrl(ids, queryId) { return `${SITE}/api/trade2/fetch/${ids.map(encodeURIComponent).join(",")}?query=${encodeURIComponent(queryId)}&realm=poe2`; }
function siteUrl(league, searchId) { return `${SITE}/trade2/search/poe2/${enc(league)}/${encodeURIComponent(searchId)}`; }
function exchangeUrl(league, staticId) {
    const base = `${SITE}/trade2/exchange/poe2/${enc(league)}`;
    return staticId ? `${base}?q=${encodeURIComponent(JSON.stringify({ exchange: { status: { option: "online" }, want: [staticId], have: ["exalted"] } }))}` : base;
}
// Only these URLs may be opened in the system browser.
function isTradeSiteUrl(url) {
    try {
        const u = new URL(url);
        return u.protocol === "https:" && u.hostname === "www.pathofexile.com" && !u.username && !u.password && !u.hash && /^\/trade2\/(search|exchange)\/poe2\/[^/]+(\/[A-Za-z0-9]+)?$/.test(u.pathname);
    } catch { return false; }
}

exports.CATEGORY = CATEGORY;
exports.defaultMin = defaultMin;
exports.defaultFilters = defaultFilters;
exports.buildQuery = buildQuery;
exports.isExchangeItem = isExchangeItem;
exports.searchUrl = searchUrl;
exports.fetchUrl = fetchUrl;
exports.siteUrl = siteUrl;
exports.exchangeUrl = exchangeUrl;
exports.isTradeSiteUrl = isTradeSiteUrl;
