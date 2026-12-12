"use strict";
// Maps parsed item modifier lines to trade2 stat ids (from /api/trade2/data/stats). Pure.
Object.defineProperty(exports, "__esModule", { value: true });

const LOCAL_CLASSES = /^(Helmets|Body Armours|Gloves|Boots|Shields|Bucklers|Foci|Quivers|Claws|Daggers|Wands|One Hand Swords|One Hand Axes|One Hand Maces|Sceptres|Spears|Flails|Two Hand Swords|Two Hand Axes|Two Hand Maces|Quarterstaves|Staves|Bows|Crossbows|Talismans|Traps)$/;
const WEAPON_CLASSES = /^(Claws|Daggers|Wands|One Hand Swords|One Hand Axes|One Hand Maces|Sceptres|Spears|Flails|Two Hand Swords|Two Hand Axes|Two Hand Maces|Quarterstaves|Staves|Bows|Crossbows|Talismans|Traps)$/;

// "+45 to maximum Life" -> "# to maximum Life"; "10% reduced X" -> "#% increased X" (sign -1).
function normalize(text) {
    let sign = 1;
    let t = String(text).replace(/[+-]?\d+(?:\.\d+)?/g, "#").replace(/^\+#/, "#").replace(/(\s)\+#/g, "$1#");
    if (/ reduced /.test(t)) { t = t.replace(/ reduced /, " increased "); sign = -1; }
    else if (/ less /.test(t)) { t = t.replace(/ less /, " more "); sign = -1; }
    return { key: t.toLowerCase(), sign };
}

function buildIndex(statsJson) {
    const groups = new Map(); // group id -> Map(key -> [entry])
    for (const g of (statsJson && statsJson.result) || []) {
        const map = new Map();
        for (const e of g.entries || []) {
            const key = e.text.replace(/^\+#/, "#").toLowerCase();
            if (!map.has(key)) map.set(key, []);
            map.get(key).push({ id: e.id, text: e.text, group: g.id });
        }
        groups.set(g.id, map);
    }
    return { groups };
}

function lookup(index, group, key, local) {
    const map = index.groups.get(group);
    if (!map) return null;
    if (local) { const hit = map.get(key + " (local)"); if (hit) return hit; }
    return map.get(key) || null;
}

const FALLBACK = { fractured: ["fractured", "explicit"], desecrated: ["desecrated", "explicit"], crafted: ["crafted", "explicit"], enchant: ["enchant"], rune: ["rune"], implicit: ["implicit"], explicit: ["explicit"], skill: ["skill"] };

function mapMods(item, index) {
    const local = Boolean(item && item.itemClass && LOCAL_CLASSES.test(item.itemClass));
    const out = [];
    const mods = (item && item.mods) || [];
    for (let i = 0; i < mods.length; i++) {
        const mod = mods[i];
        const groups = FALLBACK[mod.type] || ["explicit"];
        let hit = null, norm = null, used = 1, text = mod.text, values = mod.values, ranges = mod.ranges || [];
        // two-line stats ("...\n...") first
        const next = mods[i + 1];
        if (next && next.section === mod.section && next.type === mod.type) {
            const joined = normalize(mod.text + "\n" + next.text);
            for (const g of groups) { hit = lookup(index, g, joined.key, local); if (hit) { norm = joined; used = 2; text = mod.text + "\n" + next.text; values = mod.values.concat(next.values); ranges = ranges.concat(next.ranges || []); break; } }
        }
        if (!hit) {
            norm = normalize(mod.text);
            for (const g of groups) { hit = lookup(index, g, norm.key, local); if (hit) break; }
        }
        if (!hit) { if (mod.sure) out.push({ ...mod, ids: [], value: null }); i += used - 1; continue; }
        const nums = values.length ? values : [];
        const value = nums.length ? norm.sign * (nums.reduce((a, b) => a + b, 0) / nums.length) : null;
        let range = null;
        if (ranges.length) { const lo = ranges.reduce((a, r) => a + r[0], 0) / ranges.length, hi = ranges.reduce((a, r) => a + r[1], 0) / ranges.length; range = norm.sign < 0 ? [-hi, -lo] : [lo, hi]; }
        out.push({ ...mod, text, values, ids: [...new Set(hit.map((h) => h.id))], statText: hit[0].text, value, range });
        i += used - 1;
    }
    return out;
}

// Pseudo totals the trade site computes too: resistances and life.
const RES = [
    [/^#% to fire resistance$/, { fire: 1 }], [/^#% to cold resistance$/, { cold: 1 }], [/^#% to lightning resistance$/, { lightning: 1 }],
    [/^#% to chaos resistance$/, { chaos: 1 }], [/^#% to all elemental resistances$/, { fire: 1, cold: 1, lightning: 1 }],
    [/^#% to fire and cold resistances$/, { fire: 1, cold: 1 }], [/^#% to fire and lightning resistances$/, { fire: 1, lightning: 1 }],
    [/^#% to cold and lightning resistances$/, { cold: 1, lightning: 1 }], [/^#% to fire and chaos resistances$/, { fire: 1, chaos: 1 }],
    [/^#% to cold and chaos resistances$/, { cold: 1, chaos: 1 }], [/^#% to lightning and chaos resistances$/, { lightning: 1, chaos: 1 }]
];
function pseudoMods(mapped) {
    const tot = { fire: 0, cold: 0, lightning: 0, chaos: 0, life: 0 };
    let resLines = 0, lifeLines = 0;
    for (const m of mapped) {
        if (m.value == null || !m.ids.length || m.type === "skill") continue;
        const key = normalize(m.text.split("\n")[0]).key;
        for (const [re, add] of RES) if (re.test(key)) { for (const k in add) tot[k] += m.value; resLines++; }
        if (key === "# to maximum life") { tot.life += m.value; lifeLines++; }
    }
    const out = [];
    const ele = tot.fire + tot.cold + tot.lightning;
    if (resLines && ele) out.push({ type: "pseudo", ids: ["pseudo.pseudo_total_elemental_resistance"], text: `+${ele}% total Elemental Resistance`, value: ele, pseudo: true });
    if (tot.chaos) out.push({ type: "pseudo", ids: ["pseudo.pseudo_total_chaos_resistance"], text: `+${tot.chaos}% total to Chaos Resistance`, value: tot.chaos, pseudo: true });
    if (lifeLines && tot.life) out.push({ type: "pseudo", ids: ["pseudo.pseudo_total_life"], text: `+${tot.life} total maximum Life`, value: tot.life, pseudo: true });
    return out;
}
function isResistance(m) { return RES.some(([re]) => re.test(normalize(m.text.split("\n")[0]).key)); }

exports.normalize = normalize;
exports.buildIndex = buildIndex;
exports.mapMods = mapMods;
exports.pseudoMods = pseudoMods;
exports.isResistance = isResistance;
exports.LOCAL_CLASSES = LOCAL_CLASSES;
exports.WEAPON_CLASSES = WEAPON_CLASSES;
