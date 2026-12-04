"use strict";
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const STORE = "stash-session.json";
const NINJA_TYPES = ["Currency", "Fragments", "Essences", "Runes", "SoulCores", "UncutGems", "LineageSupportGems", "Omens"];
function sessionPath(app) {
    return node_path_1.join(app.getPath("userData"), STORE);
}
function readSession(app) {
    try {
        return JSON.parse(node_fs_1.readFileSync(sessionPath(app), "utf8"));
    }
    catch {
        return {};
    }
}
function writeSession(app, value) {
    node_fs_1.writeFileSync(sessionPath(app), JSON.stringify(value));
}
async function poeJson(url, session) {
    const response = await fetch(url, {
        headers: {
            Accept: "application/json",
            Cookie: `POESESSID=${session}`,
            "User-Agent": "POE2-Act-Companion"
        }
    });
    if (!response.ok) {
        throw new Error(`The PoE site returned ${response.status}. The session may have expired.`);
    }
    return response.json();
}
async function priceBook(league) {
    const prices = new Map();
    let chaosPerDivine = null;
    for (const type of NINJA_TYPES) {
        const url = new URL("https://poe.ninja/poe2/api/economy/exchange/current/overview");
        url.searchParams.set("league", league);
        url.searchParams.set("type", type);
        const response = await fetch(url, { headers: { Accept: "application/json" } });
        if (!response.ok)
            continue;
        const page = await response.json();
        if (chaosPerDivine == null) {
            const chaos = (page.lines || []).find((line) => line.id === "chaos");
            if (typeof chaos?.primaryValue === "number" && chaos.primaryValue > 0)
                chaosPerDivine = 1 / chaos.primaryValue;
        }
        const names = new Map((page.items || []).map((item) => [item.id, item.name]));
        for (const line of page.lines || []) {
            if (typeof line.primaryValue !== "number")
                continue;
            const name = String(names.get(line.id) || "").toLowerCase();
            if (name)
                prices.set(name, line.primaryValue);
        }
    }
    return { prices, chaosPerDivine };
}
async function scanStash(app) {
    const saved = readSession(app);
    if (!saved.session) {
        return { ok: false, needsSession: true, message: "Add your POESESSID once. It stays on this PC." };
    }
    const profile = await poeJson("https://www.pathofexile.com/api/profile?realm=poe2", saved.session);
    const account = profile?.name || saved.account;
    if (!account)
        throw new Error("The session did not reveal an account name.");
    const characters = await poeJson("https://www.pathofexile.com/character-window/get-characters?realm=poe2", saved.session);
    const list = Array.isArray(characters) ? characters : characters?.characters || [];
    const character = list.find((row) => row.league && !/standard|hardcore/i.test(row.league)) || list[0];
    const league = character?.league || saved.league;
    if (!league)
        throw new Error("No league character was found for this account.");
    const book = await priceBook(league);
    let tabs = 1;
    let divine = 0;
    let priced = 0;
    for (let index = 0; index < tabs && index < 40; index += 1) {
        const url = new URL("https://www.pathofexile.com/character-window/get-stash-items");
        url.searchParams.set("accountName", account);
        url.searchParams.set("realm", "poe2");
        url.searchParams.set("league", league);
        url.searchParams.set("tabIndex", String(index));
        if (index === 0)
            url.searchParams.set("tabs", "1");
        const page = await poeJson(url, saved.session);
        if (index === 0)
            tabs = Math.min(40, Number(page?.numTabs) || (page?.tabs || []).length || 1);
        for (const item of page?.items || []) {
            const name = String(item.typeLine || item.baseType || "").toLowerCase();
            const worth = book.prices.get(name);
            if (typeof worth !== "number")
                continue;
            const count = Number(item.stackSize) || 1;
            divine += worth * count;
            priced += count;
        }
        if (index + 1 < tabs)
            await new Promise((resolve) => setTimeout(resolve, 200));
    }
    const now = Date.now();
    if (!saved.baselineAt) {
        saved.baselineAt = now;
        saved.baselineDivine = divine;
    }
    saved.account = account;
    saved.league = league;
    saved.lastDivine = divine;
    saved.lastAt = now;
    writeSession(app, saved);
    const hours = Math.max(1 / 60, (now - saved.baselineAt) / 3600000);
    const gain = divine - (saved.baselineDivine || 0);
    return {
        ok: true,
        account,
        league,
        divine,
        gain,
        perHour: gain / hours,
        priced,
        tabs
    };
}
function publicStatus(app) {
    const saved = readSession(app);
    return {
        hasSession: Boolean(saved.session),
        account: saved.account || "",
        league: saved.league || "",
        divine: saved.lastDivine || 0,
        gain: (saved.lastDivine || 0) - (saved.baselineDivine || 0),
        perHour: saved.baselineAt ? ((saved.lastDivine || 0) - (saved.baselineDivine || 0)) / Math.max(1 / 60, (Date.now() - saved.baselineAt) / 3600000) : 0,
        scannedAt: saved.lastAt || 0
    };
}
function saveSessionId(app, session) {
    const saved = readSession(app);
    saved.session = String(session || "").trim();
    saved.baselineAt = 0;
    saved.baselineDivine = 0;
    saved.lastDivine = 0;
    writeSession(app, saved);
    return publicStatus(app);
}
function resetBaseline(app) {
    const saved = readSession(app);
    saved.baselineAt = 0;
    saved.baselineDivine = 0;
    writeSession(app, saved);
    return publicStatus(app);
}
module.exports = { scanStash, publicStatus, saveSessionId, resetBaseline };
