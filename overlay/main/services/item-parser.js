"use strict";
// Parses the text Path of Exile 2 puts on the clipboard when the player hovers an item and presses
// Ctrl+C (or Ctrl+Alt+C for the advanced text with tiers and ranges). Pure: no Electron, no network.
Object.defineProperty(exports, "__esModule", { value: true });

const SEP = /^-{8}$/;
const NUM = /[+-]?\d+(?:\.\d+)?/g;
const TAG_SUFFIX = /\s+\((implicit|rune|enchant|fractured|desecrated|crafted|augmented|mutated|sanctified)\)$/i;
const FLAGS = { Corrupted: "corrupted", Unidentified: "unidentified", Mirrored: "mirrored", "Fractured Item": "fractured", Sanctified: "sanctified", "Twice Corrupted": "twiceCorrupted", Mutated: "mutated" };

function isItemText(text) {
    return typeof text === "string" && text.length < 20000 && /^(Item Class: .+\r?\n)?Rarity: (Normal|Magic|Rare|Unique|Currency|Gem|Divination Card|Quest)\r?\n/.test(text.replace(/^\uFEFF/, ""));
}

// "54(50-57)%" -> value 54, range [50, 57]; "Adds 10(1-16) to 273(239-300)" -> two values.
function readValues(line) {
    const ranges = [];
    const plain = line.replace(/([+-]?\d+(?:\.\d+)?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, (_m, v, a, b) => { ranges.push([+a, +b]); return v; });
    const values = (plain.replace(/\s+—\s+Unscalable Value$/, "").match(NUM) || []).map(Number);
    return { plain: plain.replace(/\s+—\s+Unscalable Value$/, ""), values, ranges };
}

function parseHeader(line) {
    // { Desecrated Suffix Modifier "of Amanamu" (Tier: 1) — Elemental, Fire }
    const m = /^\{\s*(.*?)\s*\}$/.exec(line);
    if (!m) return null;
    const body = m[1];
    const tier = /\(Tier: (\d+)\)/.exec(body);
    const rank = /\(Rank: (\d+)\)/.exec(body);
    const name = /"([^"]+)"/.exec(body);
    const tags = body.includes("—") ? body.split("—")[1].split(",").map((s) => s.trim()).filter(Boolean) : [];
    const head = body.split(/["(—]/)[0].trim();
    let type = "explicit";
    if (/Implicit/i.test(head)) type = "implicit";
    else if (/Unique/i.test(head)) type = "explicit";
    else if (/Rune|Augment/i.test(head)) type = "rune";
    else if (/Enchant/i.test(head)) type = "enchant";
    else if (/Corruption|Corrupted/i.test(head)) type = "implicit";
    if (/Fractured/i.test(head)) type = "fractured";
    if (/Desecrated/i.test(head)) type = "desecrated";
    if (/Crafted|Master/i.test(head)) type = "crafted";
    const affix = /Prefix/i.test(head) ? "prefix" : /Suffix/i.test(head) ? "suffix" : null;
    return { type, affix, tier: tier ? +tier[1] : rank ? +rank[1] : null, name: name ? name[1] : null, tags, unique: /Unique/i.test(head) };
}

function parseItem(raw) {
    if (!isItemText(raw)) return null;
    const lines = raw.replace(/^\uFEFF/, "").replace(/\r/g, "").split("\n").map((l) => l.trimEnd());
    const sections = [[]];
    for (const l of lines) { if (SEP.test(l)) sections.push([]); else sections[sections.length - 1].push(l); }
    const secs = sections.map((s) => s.filter((l) => l.trim() !== ""));
    const item = {
        itemClass: null, rarity: null, name: null, baseType: null, typeLine: null,
        itemLevel: null, quality: null, stack: null, gemLevel: null, mapTier: null, areaLevel: null,
        requires: {}, sockets: 0, socketText: null, props: {},
        flags: { corrupted: false, unidentified: false, mirrored: false, fractured: false, sanctified: false, twiceCorrupted: false, mutated: false },
        mods: [], advanced: false, note: null, unparsed: []
    };
    const head = secs[0];
    let i = 0;
    if (/^Item Class: /.test(head[i])) item.itemClass = head[i++].slice(12).trim();
    item.rarity = head[i++].slice(8).trim();
    const names = head.slice(i);
    if (names.length >= 2) { item.name = names[0]; item.typeLine = names[1]; }
    else { item.typeLine = names[0] || null; }
    item.baseType = item.typeLine;
    if (item.rarity === "Gem") { item.name = null; }
    // Pass 1: properties / flags.
    const modSecs = [];
    for (let s = 1; s < secs.length; s++) {
        const sec = secs[s];
        if (!sec.length) continue;
        if (sec.some((l) => /^\{.*\}$/.test(l))) { item.advanced = true; modSecs.push({ s, sec }); continue; }
        let consumed = true;
        for (const l of sec) {
            let m;
            if ((m = /^Item Level: (\d+)/.exec(l))) item.itemLevel = +m[1];
            else if ((m = /^Quality(?: \([^)]*\))?: \+?(\d+)%/.exec(l))) item.quality = +m[1];
            else if ((m = /^Stack Size: ([\d,.\s]+)\/([\d,.\s]+)/.exec(l))) item.stack = { size: +m[1].replace(/\D/g, ""), max: +m[2].replace(/\D/g, "") };
            else if ((m = /^Level: (\d+)/.exec(l)) && item.rarity === "Gem") item.gemLevel = +m[1];
            else if ((m = /^Waystone Tier: (\d+)/.exec(l)) || (m = /^Map Tier: (\d+)/.exec(l))) item.mapTier = +m[1];
            else if ((m = /^Area Level: (\d+)/.exec(l))) item.areaLevel = +m[1];
            else if ((m = /^Sockets: (.+)$/.exec(l))) { item.socketText = m[1].trim(); item.sockets = (m[1].match(/[A-Z]/g) || []).length; }
            else if (/^Requires:? /.test(l) || l === "Requirements:") {
                const body = l.replace(/^Requires:?\s*/, "").replace(/\((?:augmented|unmet)\)/g, "");
                for (const part of body.split(",")) {
                    let r;
                    if ((r = /Level (\d+)/.exec(part))) item.requires.level = +r[1];
                    else if ((r = /(\d+)\s*(Str|Dex|Int)/.exec(part))) item.requires[r[2].toLowerCase()] = +r[1];
                }
            }
            else if ((m = /^(Level|Str|Dex|Int): (\d+)/.exec(l))) item.requires[m[1].toLowerCase()] = +m[2];
            else if ((m = /^Note: (.+)$/.exec(l))) item.note = m[1];
            else if (FLAGS[l]) item.flags[FLAGS[l]] = true;
            else if (/^Unidentified/.test(l)) item.flags.unidentified = true;
            else if ((m = /^([A-Z][A-Za-z' ]+): ([^:]+)$/.exec(l)) && s < 4) item.props[m[1]] = m[2].replace(/\s*\((augmented|unmet|fire|cold|lightning|chaos)\)/g, "").trim();
            else consumed = false;
        }
        if (!consumed && item.itemLevel != null) modSecs.push({ s, sec });
        else if (!consumed) item.unparsed.push(...sec);
    }
    if (item.typeLine && /^Waystone \(Tier (\d+)\)/.test(item.typeLine)) item.mapTier = +/Tier (\d+)/.exec(item.typeLine)[1];
    // Pass 2: modifiers. In the advanced text every modifier has a { header } or a (tag); other sections
    // there are descriptions and flavour text. In the plain text the stat matcher drops lines it cannot map.
    for (const { s, sec } of modSecs) {
        let hdr = null;
        const headed = sec.some((l) => /^\{.*\}$/.test(l));
        for (const l of sec) {
            const h = parseHeader(l);
            if (h) { hdr = h; continue; }
            if (FLAGS[l] || /^Unidentified/.test(l)) { item.flags[FLAGS[l] || "unidentified"] = true; continue; }
            if (/^Grants Skill: /.test(l)) { item.mods.push({ type: "skill", text: l, ...readValues(l), section: s }); continue; }
            let type = hdr ? hdr.type : "explicit";
            let text = l;
            const tag = TAG_SUFFIX.exec(text);
            if (tag) { text = text.slice(0, tag.index); const t = tag[1].toLowerCase(); if (t !== "augmented") type = t === "crafted" ? "crafted" : t; }
            if (item.advanced && !headed && !tag) continue;
            const v = readValues(text);
            item.mods.push({
                type, text: v.plain, values: v.values, ranges: v.ranges, section: s, sure: Boolean(hdr || tag),
                tier: hdr ? hdr.tier : null, affix: hdr ? hdr.affix : null, modName: hdr ? hdr.name : null, unique: Boolean(hdr && hdr.unique)
            });
        }
    }
    return item;
}

// Magic items carry affixes in the name: find the longest known base inside it.
function resolveMagicBase(item, baseNames) {
    if (!item || item.rarity !== "Magic" || !item.typeLine) return item;
    let best = null;
    for (const b of baseNames) if (item.typeLine.includes(b) && (!best || b.length > best.length)) best = b;
    if (best) item.baseType = best;
    return item;
}

exports.isItemText = isItemText;
exports.parseItem = parseItem;
exports.readValues = readValues;
exports.parseHeader = parseHeader;
exports.resolveMagicBase = resolveMagicBase;
