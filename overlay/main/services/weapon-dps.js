"use strict";
// Weapon DPS for the price check panel (1.1.1).
//
// Ported from Exiled Exchange 2 (MIT License, Copyright (c) 2020 Alexander Drozdov,
// https://github.com/Kvan7/Exiled-Exchange-2): renderer/src/parser/Parser.ts (weapon property lines,
// getRollOrMinmaxAvg), renderer/src/parser/calc-q20.ts (propAt20Quality / calcPropBounds),
// renderer/src/web/item-check/ItemInfo.vue (displayed pDPS / eDPS / total) and
// renderer/src/web/price-check/filters/pseudo/item-property.ts (weaponProps: the DPS filter rolls).
//
// The property lines of the copied item ("Physical Damage: 288-534 (augmented)") already include the
// item's quality and every local modifier (flat "Adds # to # ... Damage", "% increased Physical
// Damage", runes), exactly as EE2 reads them, so nothing is re-applied on top:
//   pDPS = average physical damage x attacks per second
//   eDPS = average elemental damage (fire + cold + lightning) x attacks per second
//   cDPS = average chaos damage x attacks per second (EE2 does not compute chaos; same rule applied)
// Quality matters for the trade filters: like EE2's weaponProps, physical DPS in the filter is scaled
// to 20% quality for items that can still be improved (quality below 20, not corrupted / mirrored /
// sanctified), and kept at the item's own quality otherwise. Elemental and chaos DPS are not scaled.
Object.defineProperty(exports, "__esModule", { value: true });

const WEAPON_CLASSES = /^(Claws|Daggers|Wands|One Hand Swords|Two Hand Swords|One Hand Axes|Two Hand Axes|One Hand Maces|Two Hand Maces|Sceptres|Staves|Warstaves|Quarterstaves|Bows|Crossbows|Spears|Flails|Talismans|Fishing Rods)$/i;
const NUM = String.raw`\d[\d,]*(?:\.\d+)?(?:\(\d[\d,]*(?:\.\d+)?-\d[\d,]*(?:\.\d+)?\))?`;
const RANGE = new RegExp(`^(${NUM})(?:\\s*-\\s*(${NUM}))?`);

const n = (s) => parseFloat(String(s).replace(/,/g, "").replace(/\(.*$/, ""));

// EE2 getRollOrMinmaxAvg: "a-b" -> (a+b)/2; advanced "a(x-y)-b(u-v)" -> (a+x+b+u?)... EE2 averages the
// numbers it finds; for the plain and advanced forms the result is the average of the shown roll.
function avgRange(text) {
    const m = RANGE.exec(text.trim());
    if (!m) return null;
    const adv = /\((\d[\d,]*(?:\.\d+)?)-(\d[\d,]*(?:\.\d+)?)\)/;
    const part = (s) => { const a = adv.exec(s); return a ? [n(a[1]), n(a[2])] : [n(s)]; };
    const vals = part(m[1]).concat(m[2] ? part(m[2]) : []);
    return vals.reduce((s, v) => s + v, 0) / vals.length;
}

function damageLines(text) {
    const out = { physical: null, fire: null, cold: null, lightning: null, elemental: null, chaos: null, aps: null, quality: null };
    for (const raw of String(text).replace(/\r/g, "").split("\n")) {
        const l = raw.trim();
        let m;
        if ((m = /^Physical Damage: (.+)$/.exec(l))) out.physical = avgRange(m[1].replace(/\s*\(augmented\)$/, ""));
        else if ((m = /^Elemental Damage: (.+)$/.exec(l))) {
            let sum = 0;
            for (const part of m[1].split(",")) {
                const v = avgRange(part);
                if (v == null) continue;
                sum += v;
                if (/\(fire\)/.test(part)) out.fire = (out.fire || 0) + v;
                else if (/\(cold\)/.test(part)) out.cold = (out.cold || 0) + v;
                else if (/\(lightning\)/.test(part)) out.lightning = (out.lightning || 0) + v;
            }
            out.elemental = (out.elemental || 0) + sum;
        } else if ((m = /^(Fire|Cold|Lightning|Chaos) Damage: (.+)$/.exec(l))) {
            const v = avgRange(m[2]);
            if (v == null) continue;
            const k = m[1].toLowerCase();
            out[k] = (out[k] || 0) + v;
            if (k !== "chaos") out.elemental = (out.elemental || 0) + v;
        } else if ((m = /^Attacks per Second: ([\d.]+)/.exec(l))) out.aps = parseFloat(m[1]);
        else if ((m = /^Quality(?: \([^)]*\))?: \+?(\d+)%/.exec(l))) out.quality = +m[1];
    }
    return out;
}

// item: result of item-parser.parseItem (for class / rarity / flags); text: the copied item text.
function weaponDps(item, text) {
    if (!item) return null;
    const cls = String(item.itemClass || "");
    const d = damageLines(text);
    if (!d.aps || (d.physical == null && d.elemental == null && d.chaos == null)) return null;
    if (cls && !WEAPON_CLASSES.test(cls)) return null;
    const aps = d.aps;
    const phys = d.physical || 0, ele = d.elemental || 0, chaos = d.chaos || 0;
    const quality = d.quality != null ? d.quality : (item.quality || 0);
    const flags = item.flags || {};
    const modifiable = !flags.corrupted && !flags.mirrored && !flags.sanctified && !flags.twiceCorrupted;
    const q20 = modifiable ? Math.max(20, quality) : quality;
    // EE2 propAt20Quality for physical damage: undo the current quality, apply the target quality.
    const physAtQ = phys / (1 + quality / 100) * (1 + q20 / 100);
    const pdps = phys * aps, edps = ele * aps, cdps = chaos * aps;
    const r2 = (v) => Math.round(v * 100) / 100;
    return {
        aps, quality, quality20: q20,
        physical: r2(phys), elemental: r2(ele), chaos: r2(chaos),
        fire: r2((d.fire || 0) * aps), cold: r2((d.cold || 0) * aps), lightning: r2((d.lightning || 0) * aps),
        // Displayed values, as in EE2's item info: rounded to whole numbers.
        pdps: Math.round(pdps), edps: Math.round(edps), cdps: Math.round(cdps), total: Math.round(pdps) + Math.round(edps) + Math.round(cdps),
        // Trade filter values, as in EE2's weaponProps (unrounded; the panel floors the minimum).
        filter: {
            pdps: phys ? physAtQ * aps : 0,
            edps: edps,
            dps: (ele ? physAtQ * aps + edps : 0) + cdps
        },
        hasPhysical: phys > 0, hasElemental: ele > 0, hasChaos: chaos > 0
    };
}

exports.weaponDps = weaponDps;
exports.damageLines = damageLines;
exports.WEAPON_CLASSES = WEAPON_CLASSES;
