"use strict";
// Price badges: small prices over currency-type items and uniques in the inventory and stash.
// Prices: poe.ninja first; items poe.ninja leaves out (thin essences etc.) fall back to the public
// Currency Exchange history the market adviser keeps, then to poe2scout. Uniques come from poe.ninja's
// unique pages (stash overview), with poe2scout only for uniques poe.ninja does not list.
// Read-only screen capture of the game's display only. No input, no memory reads, no game files.
// Main side: settings, poe.ninja data, icon cache, and two windows:
//  - a hidden vision window that captures the screen at 2 fps and finds/matches slots,
//  - a transparent, click-through overlay that draws the badges.
Object.defineProperty(exports, "__esModule", { value: true });
exports.startPriceBadges = startPriceBadges;
const electron_1 = require("electron");
const node_path_1 = require("node:path");
const node_fs_1 = require("node:fs");
const { appendFileSync, statSync, writeFileSync, existsSync } = node_fs_1;
const node_crypto_1 = require("node:crypto");
const { createNetCache } = require("./net-cache");
const { detectLeague, DEFAULT_LEAGUE } = require("./league");
const U = require("./ninja-units");
const NINJA = "https://poe.ninja/poe2/api/economy";
const ICON_BASE = "https://web.poecdn.com";
// Non-gear exchange categories. Uncut gems and flux share one icon across levels, so they are left out.
const TYPES = ["Currency", "Fragments", "Abyss", "Essences", "SoulCores", "Idols", "Runes", "Ritual", "Expedition", "Delirium", "Breach", "Verisium", "LineageSupportGems"];
const SKIP_NAME = /^(Uncut |Thaumaturgic Flux)/i;
const SCOUT = "https://api.poe2scout.com/poe2";
// Descriptive User-Agent with the project link; one book refresh is ~21 requests per 10 min, only while the game runs.
const SCOUT_UA = "POE2ActCompanion/1.1.2 (+https://github.com/qErGo1/poe2-act-companion)";
const SCOUT_CURRENCY = ["currency", "fragments", "runes", "essences", "ultimatum", "expedition", "ritual", "breach", "abyss", "lineagesupportgems", "delirium", "idol", "verisium", "vaal"];
const SCOUT_UNIQUES = ["accessory", "armour", "flask", "jewel", "weapon", "sanctum"];
// poe.ninja PoE2 unique pages: /poe2/economy/<league>/unique-armours etc. (every unique category it lists).
const NINJA_UNIQUES = ["UniqueWeapons", "UniqueArmours", "UniqueAccessories", "UniqueFlasks", "UniqueJewels", "UniqueCharms", "UniqueTablets", "UniqueSanctumRelics"];
// Below this many listings a unique price is mostly noise (one-off asks), so no badge.
const NINJA_UNIQUE_MIN_LISTINGS = 10;
const UNIQUE_MIN_LISTINGS = 20;
// Runemastered/Runeforged copies share the plain unique's art; a copy worth this much more adds a "+".
const VARIANT_MORE = 2;
// Fallback currency prices need some real trades behind them.
const CX_MIN_UNITS = 10, CX_MIN_HOURS = 3;
const SCOUT_MIN_LISTINGS = 10;
// The book is rebuilt at most every 15 min; poe.ninja/poe2scout answers are cached on disk for 25 min (poe.ninja itself serves them for 30).
const PRICE_TTL_MS = 15 * 60 * 1000;
const NET_TTL_MS = 25 * 60 * 1000;
const TICK_MS = 2000;
const BADGE_OPACITY = 0.99;
function userFile(name) {
    return (0, node_path_1.join)(electron_1.app.getPath("userData"), name);
}
// Small rolling log for support (no screen content, only window and state events).
let logBytes = 0;
function plog(message) {
    try {
        const file = userFile("price-badges.log");
        if (logBytes === 0) {
            try { if (statSync(file).size > 120000) writeFileSync(file, ""); } catch { /* new file */ }
        }
        const line = new Date().toISOString() + " " + message + "\n";
        logBytes += line.length;
        appendFileSync(file, line);
    }
    catch { /* logging must never break the overlay */ }
}
function loadSettings() {
    try {
        const raw = JSON.parse((0, node_fs_1.readFileSync)(userFile("price-badges.json"), "utf8"));
        return { enabled: raw.enabled !== false, league: typeof raw.league === "string" ? raw.league.trim().slice(0, 80) : "", lastLeague: typeof raw.lastLeague === "string" ? raw.lastLeague : "" };
    }
    catch {
        return { enabled: true, league: "", lastLeague: "" };
    }
}
function saveSettings(settings) {
    try {
        (0, node_fs_1.writeFileSync)(userFile("price-badges.json"), JSON.stringify({ enabled: settings.enabled !== false, league: settings.league || "", lastLeague: settings.lastLeague || "" }, null, 2));
    }
    catch { /* settings stay in memory */ }
}
let net = null;
function netCache() {
    if (!net) net = createNetCache({ dir: userFile("net-cache"), ttlMs: NET_TTL_MS, log: plog });
    return net;
}
// Every price request goes through the cache: fresh copies cost nothing, failures fall back to the last good copy.
async function getJson(url, headers) {
    return netCache().getJson(String(url), { headers });
}
// Picks the current league (manual setting > poe.ninja index > poe2scout > poe.ninja list > last known good).
async function currentLeague(settings) {
    const result = await detectLeague({
        getJson,
        override: settings && settings.league,
        lastKnown: settings && settings.lastLeague,
        log: plog,
        probe: async (league) => {
            const url = new URL(NINJA + "/exchange/current/overview");
            url.searchParams.set("league", league);
            url.searchParams.set("type", "Currency");
            const page = await getJson(url);
            return Boolean(page && Array.isArray(page.lines) && page.lines.length);
        }
    });
    if (settings && result.source !== "last-known" && result.source !== "default" && result.source !== "manual" && settings.lastLeague !== result.league) {
        settings.lastLeague = result.league;
        saveSettings(settings);
    }
    return result;
}
function scoutJson(path) {
    return getJson(SCOUT + path, { "User-Agent": SCOUT_UA });
}
// Footprint and art path from a poecdn /gen/image/<base64 json>/ URL.
function genInfo(url) {
    try {
        const m = /\/gen\/image\/([^/]+)\//.exec(url || "");
        if (!m) return null;
        const j = JSON.parse(Buffer.from(m[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
        const o = Array.isArray(j) ? j[2] || {} : {};
        return { w: Number(o.w) || 1, h: Number(o.h) || 1, art: o.f ? "Art/" + o.f : "" };
    }
    catch { return null; }
}
let basePack = null;
// Bundled base-item art (downsampled), so plain rares/magic items of a base never take a unique's price.
function loadBasePack() {
    if (basePack) return basePack;
    try {
        const raw = require("node:zlib").gunzipSync((0, node_fs_1.readFileSync)((0, node_path_1.join)(__dirname, "badge-bases.bin")));
        const n = raw.readUInt32LE(0);
        const head = JSON.parse(raw.subarray(4, 4 + n).toString("utf8"));
        const body = raw.subarray(4 + n);
        basePack = head.items.map(([art, w, h, P, off]) => {
            const W = P * w, H = P * h, rgba = new Uint8Array(W * H * 4);
            for (let i = 0; i < W * H; i++) { rgba[i * 4] = body[off + i * 3]; rgba[i * 4 + 1] = body[off + i * 3 + 1]; rgba[i * 4 + 2] = body[off + i * 3 + 2]; rgba[i * 4 + 3] = 255; }
            return { id: "base:" + art, name: art.split("/").pop(), group: "base:" + art, kind: "base", cw: w, ch: h, art, width: W, height: H, rgba };
        });
    }
    catch (error) { plog("base pack failed: " + (error && error.message)); basePack = []; }
    return basePack;
}
// Median hourly Currency Exchange price over 7 days, written by the market adviser's scorer.
function cxPrices() {
    try {
        const raw = JSON.parse((0, node_fs_1.readFileSync)(userFile((0, node_path_1.join)("market", "cx-prices.json")), "utf8"));
        if (raw && raw.px && Date.now() - (raw.at || 0) < 3 * 24 * 3600 * 1000) return raw;
    }
    catch { /* adviser not run yet */ }
    return null;
}
async function loadBook(settings) {
    const detected = await currentLeague(settings);
    const league = detected.league;
    let known = null; // divine value of 1 exalted / chaos / divine, from the Currency page
    const items = new Map();
    const names = new Set();
    let rates = null;
    const stats = { ninja: 0, cx: 0, scout: 0, unpriced: 0, uniques: 0, uniquesPriced: 0, uniquesMore: 0, uniquesScout: 0 };
    for (const type of TYPES) {
        try {
            const url = new URL(NINJA + "/exchange/current/overview");
            url.searchParams.set("league", league);
            url.searchParams.set("type", type);
            const page = await getJson(url);
            const meta = new Map();
            for (const item of [...(page.items || []), ...((page.core && page.core.items) || [])])
                meta.set(item.id, item);
            // Prices are in the page's primary currency (divine before Conquerors of Wraeclast, exalted since).
            const toDiv = U.multiplierFor(page, known);
            if (!known && type === "Currency") known = U.currencyDivine(page);
            if (!rates && type === "Currency" && known && known.chaos > 0 && known.exalted > 0)
                rates = { chaos: known.chaos, exalted: known.exalted };
            if (!toDiv) continue;
            for (const line of page.lines || []) {
                const item = meta.get(line.id);
                if (!item || !item.image || SKIP_NAME.test(item.name || ""))
                    continue;
                if (typeof line.primaryValue !== "number" || !(line.primaryValue > 0))
                    continue;
                const id = (item.category || type) + ":" + item.id;
                items.set(id, { id, name: item.name, image: U.resolveIcon(item.image, ICON_BASE), divine: line.primaryValue * toDiv, kind: "cur", cw: 1, ch: 1 });
                names.add(item.name);
                stats.ninja++;
            }
        }
        catch { /* one category failing should not drop the rest */ }
    }
    // poe2scout: icons (and fallback prices) for currency poe.ninja does not list, plus uniques.
    let exPerDiv = rates && rates.exalted > 0 ? 1 / rates.exalted : null;
    try {
        const leagues = await scoutJson("/Leagues");
        const row = (leagues || []).find((l) => l && l.Value === league);
        if (row && row.DivinePrice > 0) exPerDiv = exPerDiv || row.DivinePrice;
    }
    catch { /* keep poe.ninja's rate */ }
    const cx = cxPrices();
    const L = encodeURIComponent(league);
    for (const cat of SCOUT_CURRENCY) {
        try {
            const page = await scoutJson(`/Leagues/${L}/Currencies/ByCategory?Category=${cat}&Page=1&PerPage=250`);
            for (const it of (page && page.Items) || []) {
                const name = it.Text || "";
                if (!name || names.has(name) || SKIP_NAME.test(name) || !it.IconUrl) continue;
                let divine = null, how = "unpriced";
                const ex = cx && it.BaseItemTypeId ? cx.px[it.BaseItemTypeId] : null;
                if (ex && ex[1] >= CX_MIN_UNITS && (ex[2] || 0) >= CX_MIN_HOURS && ex[0] > 0) { divine = ex[0]; how = "cx"; }
                else if (it.CurrentPrice > 0 && (it.CurrentQuantity || 0) >= SCOUT_MIN_LISTINGS && exPerDiv > 0) { divine = it.CurrentPrice / exPerDiv; how = "scout"; }
                stats[how]++;
                const id = "scout:" + (it.ApiId || name);
                // Known but unpriced items stay in as references, so they are not mistaken for a look-alike.
                items.set(id, { id, name, image: it.IconUrl.replace(".com//", ".com/"), divine, approx: true, kind: "cur", cw: 1, ch: 1, src: how });
                names.add(name);
            }
        }
        catch { /* category missing this league */ }
    }
    // Thin fallback prices must not beat a higher tier of the same essence (a stray trade does).
    const TIER = { Lesser: 0, "": 1, Greater: 2, Perfect: 3 };
    const fam = (name) => { const m = /^(?:(Lesser|Greater|Perfect) )?(Essence of .+)$/.exec(name); return m ? { tier: TIER[m[1] || ""], key: m[2] } : null; };
    const byFam = new Map();
    for (const item of items.values()) { const f = fam(item.name); if (f && item.divine > 0) { if (!byFam.has(f.key)) byFam.set(f.key, []); byFam.get(f.key).push({ tier: f.tier, item }); } }
    for (const list of byFam.values()) for (const { tier, item } of list) {
        if (!item.approx) continue;
        if (list.some((o) => o.tier > tier && !o.item.approx && o.item.divine < item.divine)) { stats[item.src] = Math.max(0, (stats[item.src] || 1) - 1); stats.unpriced++; item.divine = null; item.src = "unpriced"; }
    }
    const baseArts = new Set(loadBasePack().map((b) => b.art));
    // Uniques from poe.ninja. Lines are per base (plain, Runeforged, Runemastered) but share one art,
    // so group by art: price = the plain uncorrupted copy (most listings), "+" when a copy is worth far more.
    const byArt = new Map();
    for (const type of NINJA_UNIQUES) {
        try {
            const url = new URL(NINJA + "/stash/current/item/overview");
            url.searchParams.set("league", league);
            url.searchParams.set("type", type);
            const page = await getJson(url);
            const toDiv = U.multiplierFor(page, known) || 0;
            for (let line of (page && page.lines) || []) {
                if (typeof line.primaryValue === "number") line = { ...line, primaryValue: line.primaryValue * toDiv };
                const info = genInfo(line.icon);
                if (!info || !info.art || !line.name) continue;
                if (!byArt.has(info.art)) byArt.set(info.art, { info, icon: line.icon, lines: [] });
                byArt.get(info.art).lines.push(line);
            }
        }
        catch { /* one category failing should not drop the rest */ }
    }
    const isVariant = (l) => /^Rune(mastered|forged) /.test(l.baseType || "");
    const ninjaArts = new Set();
    for (const [art, g] of byArt) {
        ninjaArts.add(art);
        // A unique drawn with plain base art cannot be told apart from rares of that base.
        if (baseArts.has(art)) continue;
        const pool = g.lines.filter((l) => !l.corrupted).length ? g.lines.filter((l) => !l.corrupted) : g.lines;
        const plain = pool.filter((l) => !isVariant(l));
        const pick = (plain.length ? plain : pool).slice().sort((a, b) => (b.listingCount || 0) - (a.listingCount || 0))[0];
        const priced = pick.primaryValue > 0 && (pick.listingCount || 0) >= NINJA_UNIQUE_MIN_LISTINGS;
        const more = priced && pool.some((l) => l !== pick && l.primaryValue > pick.primaryValue * VARIANT_MORE && (l.listingCount || 0) >= 3);
        const id = "unique:" + art;
        items.set(id, { id, name: pick.name, base: pick.baseType || "", image: g.icon, divine: priced ? pick.primaryValue : null, approx: true, more, kind: "unique", cw: g.info.w, ch: g.info.h, src: "ninja" });
        stats.uniques++;
        if (priced) stats.uniquesPriced++;
        if (more) stats.uniquesMore++;
    }
    // poe2scout only for uniques poe.ninja does not list (kept as references even when unpriced).
    for (const cat of SCOUT_UNIQUES) {
        try {
            const page = await scoutJson(`/Leagues/${L}/Uniques/ByCategory?Category=${cat}&Page=1&PerPage=250`);
            for (const it of (page && page.Items) || []) {
                const info = genInfo(it.IconUrl);
                if (!info || !it.Name) continue;
                if (info.art && (baseArts.has(info.art) || ninjaArts.has(info.art))) continue;
                const id = "unique:" + (info.art || it.Name);
                if (items.has(id)) continue;
                const priced = it.CurrentPrice > 0 && (it.CurrentQuantity || 0) >= UNIQUE_MIN_LISTINGS && exPerDiv > 0;
                items.set(id, { id, name: it.Name, base: it.Type || "", image: it.IconUrl.replace(".com//", ".com/"), divine: priced ? it.CurrentPrice / exPerDiv : null, approx: true, kind: "unique", cw: info.w, ch: info.h, src: "scout" });
                stats.uniques++;
                stats.uniquesScout++;
                if (priced) stats.uniquesPriced++;
            }
        }
        catch { /* category missing */ }
    }
    plog("book: " + JSON.stringify(stats) + " league " + league);
    return { league, leagueSource: detected.source, rates, items: [...items.values()], stats, at: Date.now() };
}
// Icons may be any w x h cells (uniques); the bitmap must match the footprint's aspect, except for
// uniques whose art is smaller than the slot (some quarterstaves, wands, foci): the vision side centres those.
async function iconBitmap(url, cw, ch, anyAspect) {
    const dir = userFile("price-badge-icons");
    (0, node_fs_1.mkdirSync)(dir, { recursive: true });
        // Same cache key as before 0.8.6 for poe.ninja icons (relative path), so nothing is fetched again.
    const key = url.startsWith(ICON_BASE + "/") && !/\/gen\//.test(url) ? url.slice(ICON_BASE.length) : url;
    const file = (0, node_path_1.join)(dir, (0, node_crypto_1.createHash)("sha1").update(key).digest("hex") + ".png");
    let buffer = null;
    if ((0, node_fs_1.existsSync)(file))
        buffer = (0, node_fs_1.readFileSync)(file);
    else {
        const response = await fetch(url, { headers: /poe2scout/.test(url) ? { "User-Agent": SCOUT_UA } : {} });
        if (!response.ok)
            throw new Error("HTTP " + response.status);
        buffer = Buffer.from(await response.arrayBuffer());
        (0, node_fs_1.writeFileSync)(file, buffer);
    }
    const native = electron_1.nativeImage.createFromBuffer(buffer);
    let size = native.getSize();
    if (!size.width && !size.height) {
        // poe.ninja serves WebP icons since Conquerors of Wraeclast; nativeImage cannot read them, so the
        // vision window decodes the bytes (createImageBitmap) and builds the reference from that.
        const wp = U.webpSize(buffer);
        if (wp && (anyAspect || Math.abs(wp.width / wp.height - (cw || 1) / (ch || 1)) <= 0.12))
            return { width: wp.width, height: wp.height, rgba: null, webp: new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength) };
        return null;
    }
    if (!size.width || !size.height || (!anyAspect && Math.abs(size.width / size.height - (cw || 1) / (ch || 1)) > 0.12))
        return null;
    const bgra = native.toBitmap();
    const rgba = new Uint8Array(bgra.length);
    for (let i = 0; i < bgra.length; i += 4) {
        rgba[i] = bgra[i + 2];
        rgba[i + 1] = bgra[i + 1];
        rgba[i + 2] = bgra[i];
        rgba[i + 3] = bgra[i + 3];
    }
    return { width: size.width, height: size.height, rgba };
}
class PriceBadges {
    constructor(host) {
        this.host = host;
        this.settings = loadSettings();
        this.leagueSource = null;
        this.vision = null;
        this.overlay = null;
        this.display = null;
        this.book = null;
        this.bookPromise = null;
        this.status = { state: "idle", panels: [], cells: 0, ms: 0 };
        this.lastShown = false;
        this.latest = null;
        this.lastAssert = 0;
        this.inactiveTicks = 0;
        this.registerIpc();
        // Support test pattern: replaces the real badge layer while the flag file exists.
        this.test = require("./badge-test").startBadgeTest(plog);
        if (this.test) {
            this.status = { state: "error", message: "badge layer test pattern is on (price-badges-test.flag)", panels: [], cells: 0, ms: 0 };
            return;
        }
        this.timer = setInterval(() => this.tick(), TICK_MS);
        this.tick();
    }
    isActive() {
        const host = this.host;
        return this.settings.enabled && host.gameRunning === true && !host.isQuitting;
    }
    publicState() {
        return {
            enabled: this.settings.enabled,
            gameRunning: this.host.gameRunning === true,
            running: Boolean(this.vision),
            status: this.status,
            league: this.book ? this.book.league : null,
            leagueSetting: this.settings.league || "",
            leagueSource: this.book ? this.book.leagueSource || null : null,
            priced: this.book ? this.book.items.filter((item) => item.divine > 0).length : 0,
            sources: this.book ? this.book.stats || null : null,
            layer: Boolean(this.overlay && !this.overlay.isDestroyed() && this.lastShown && this.overlay.isVisible())
        };
    }
    fromVision(event) {
        return this.vision && !this.vision.isDestroyed() && event.sender === this.vision.webContents;
    }
    registerIpc() {
        electron_1.ipcMain.handle("app:badges-get", async () => this.publicState());
        electron_1.ipcMain.handle("app:badges-set", async (_event, patch) => {
            if (patch && typeof patch.enabled === "boolean") {
                this.settings.enabled = patch.enabled;
                saveSettings(this.settings);
                this.tick();
            }
            if (patch && typeof patch.league === "string") {
                // Manual league override ("" = detect automatically). The next refs request rebuilds the book.
                const league = patch.league.trim().slice(0, 80);
                if (league !== this.settings.league) {
                    this.settings.league = league;
                    saveSettings(this.settings);
                    this.book = null;
                    this.bookPromise = null;
                    this.stopWindows();
                }
            }
            return this.publicState();
        });
        electron_1.ipcMain.handle("badges:init", async (event) => {
            if (!this.fromVision(event))
                return null;
            const display = this.display || this.pickDisplay();
            const width = Math.round(display.size.width * display.scaleFactor);
            const height = Math.round(display.size.height * display.scaleFactor);
            let sourceId = null;
            try {
                const sources = await electron_1.desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } });
                const match = sources.find((source) => String(source.display_id) === String(display.id)) || sources[0];
                sourceId = match ? match.id : null;
            }
            catch { /* reported below */ }
            const debug = (0, node_fs_1.existsSync)(userFile("price-badges-debug.flag"));
            return { sourceId, width, height, debug };
        });
        // Phase "cur": currency icons (fast, needed first). Phase "more": uniques and base art.
        electron_1.ipcMain.handle("badges:refs", async (event, phase) => {
            if (!this.fromVision(event))
                return null;
            const book = await this.ensureBook();
            if (!book)
                return null;
            const more = phase === "more";
            const out = [];
            const queue = book.items.filter((item) => (item.kind === "unique") === more);
            const worker = async () => {
                while (queue.length) {
                    const item = queue.shift();
                    try {
                        const bitmap = await iconBitmap(item.image, item.cw, item.ch, item.kind === "unique");
                        if (bitmap)
                            out.push({ id: item.id, name: item.name, group: item.image, kind: item.kind, cw: item.cw, ch: item.ch, divine: item.divine, approx: Boolean(item.approx), more: Boolean(item.more), ...bitmap });
                    }
                    catch { /* skip this icon */ }
                }
            };
            await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
            if (more)
                for (const b of loadBasePack()) out.push({ id: b.id, name: b.name, group: b.group, kind: "base", cw: b.cw, ch: b.ch, divine: null, approx: false, width: b.width, height: b.height, rgba: b.rgba });
            return { league: book.league, rates: book.rates, refs: out };
        });
        electron_1.ipcMain.on("badges:result", (event, payload) => {
            if (!this.fromVision(event) || !payload)
                return;
            this.status = { state: "running", panels: payload.panels || [], cells: (payload.cells || []).length, ms: payload.ms || 0, frames: payload.frames || 0, frame: payload.width + "x" + payload.height, path: payload.path || "", heap: payload.heap };
            this.showCells(payload);
        });
        electron_1.ipcMain.on("badges:error", (event, message) => {
            if (!this.fromVision(event))
                return;
            this.status = { state: "error", message: String(message || "").slice(0, 300), panels: [], cells: 0, ms: 0 };
        });
        electron_1.ipcMain.on("badges:debug-frame", (event, payload) => {
            if (!this.fromVision(event) || !payload)
                return;
            try {
                const dir = userFile("price-badge-debug");
                (0, node_fs_1.mkdirSync)(dir, { recursive: true });
                const files = (0, node_fs_1.readdirSync)(dir).filter((name) => name.endsWith(".png")).sort();
                while (files.length >= 12)
                    (0, node_fs_1.unlinkSync)((0, node_path_1.join)(dir, files.shift()));
                const stamp = new Date().toISOString().replace(/[:.]/g, "-");
                if (payload.png && payload.png.length)
                    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, stamp + "-" + String(payload.tag || "frame").replace(/[^a-z0-9-]/gi, "") + ".png"), Buffer.from(payload.png));
                if (payload.json)
                    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, stamp + ".json"), String(payload.json));
            }
            catch { /* debug only */ }
        });
    }
    async ensureBook() {
        if (this.book && Date.now() - this.book.at < PRICE_TTL_MS)
            return this.book;
        if (!this.bookPromise) {
            this.bookPromise = loadBook(this.settings).then((book) => {
                if (book.items.length)
                    this.book = book;
                return this.book;
            }).catch(() => this.book).finally(() => { this.bookPromise = null; });
        }
        return this.bookPromise;
    }
    pickDisplay() {
        const overlay = this.host.overlayWindow;
        if (overlay && !overlay.isDestroyed())
            return electron_1.screen.getDisplayMatching(overlay.getBounds());
        return electron_1.screen.getPrimaryDisplay();
    }
    tick() {
        if (!this.isActive()) {
            // A single failed process poll must not tear the windows down and rebuild them.
            this.inactiveTicks++;
            if ((this.vision || this.overlay) && (this.inactiveTicks >= 3 || !this.settings.enabled)) {
                plog("stop windows (inactive)");
                this.stopWindows();
            }
            if (this.vision || this.overlay)
                return;
            this.status = { state: this.settings.enabled ? "waiting" : "off", panels: [], cells: 0, ms: 0 };
            return;
        }
        this.inactiveTicks = 0;
        const display = this.pickDisplay();
        const changed = this.display && (this.display.id !== display.id || this.display.scaleFactor !== display.scaleFactor ||
            this.display.bounds.width !== display.bounds.width || this.display.bounds.height !== display.bounds.height ||
            this.display.bounds.x !== display.bounds.x || this.display.bounds.y !== display.bounds.y);
        if (changed) {
            plog("display changed, rebuilding windows");
            this.stopWindows();
        }
        this.display = display;
        // The overlay and the vision window live and die together; never keep one without the other.
        if ((this.vision && !this.overlay) || (!this.vision && this.overlay))
            this.stopWindows();
        if (!this.vision)
            this.startWindows();
        if (this.book && Date.now() - this.book.at >= PRICE_TTL_MS && !this.bookPromise) {
            void this.ensureBook().then((book) => {
                if (book && this.vision && !this.vision.isDestroyed())
                    this.vision.webContents.send("badges:prices", { rates: book.rates, prices: book.items.map((item) => [item.id, item.divine, Boolean(item.approx), Boolean(item.more)]) });
            });
        }
    }
    preferences() {
        return {
            preload: (0, node_path_1.join)(__dirname, "..", "badges-preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: true,
            backgroundThrottling: false
        };
    }
    startWindows() {
        // Exactly one pair of windows at any time: clear leftovers before creating new ones.
        this.stopWindows();
        const dist = (0, node_path_1.join)(__dirname, "..", "..", "..", "dist");
        const bounds = this.display.bounds;
        const protect = !existsSync(userFile("price-badges-no-protect.flag"));
        const overlay = new electron_1.BrowserWindow({
            x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
            frame: false, transparent: true, resizable: false, movable: false, focusable: false,
            skipTaskbar: true, show: false, hasShadow: false, alwaysOnTop: true, type: "toolbar",
            backgroundColor: "#00000000", webPreferences: this.preferences()
        });
        this.overlay = overlay;
        // Windows may clamp a new window to the work area; the badges need the whole display.
        overlay.setBounds({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height });
        overlay.setIgnoreMouseEvents(true);
        // setIgnoreMouseEvents makes the window WS_EX_LAYERED without ever setting its layered alpha,
        // and Windows then leaves it off the screen. An opacity below 1 sets that alpha
        // (SetLayeredWindowAttributes), the same thing that keeps the main toolbar visible.
        overlay.setOpacity(BADGE_OPACITY);
        overlay.setAlwaysOnTop(true, "screen-saver");
        overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        // Keep the badges out of our own screen capture (WDA_EXCLUDEFROMCAPTURE on Windows 10 2004+).
        if (protect)
            overlay.setContentProtection(true);
        // Re-apply after protection: some Windows builds reset layered attributes on that call.
        overlay.setOpacity(BADGE_OPACITY);
        overlay.setSkipTaskbar(true);
        require("../window-taskbar").guardTaskbar(overlay);
        overlay.setMenuBarVisibility(false);
        overlay.on("closed", () => {
            if (this.overlay === overlay) {
                this.overlay = null;
                plog("overlay window closed unexpectedly");
                this.stopWindows();
            }
        });
        // The page may finish loading after the first result; always replay the latest cells once it is ready.
        overlay.webContents.on("did-finish-load", () => {
            plog("overlay page loaded");
            if (this.latest && !overlay.isDestroyed())
                overlay.webContents.send("badges:show", this.latest);
        });
        overlay.webContents.on("did-fail-load", (_e, code, text) => plog("overlay page failed to load: " + code + " " + text));
        overlay.webContents.on("render-process-gone", (_e, details) => { plog("overlay renderer gone: " + (details && details.reason)); this.stopWindows(); });
        overlay.webContents.on("preload-error", (_e, _path, error) => plog("overlay preload error: " + (error && error.message)));
        void overlay.loadFile((0, node_path_1.join)(dist, "badges-overlay.html"));
        const vision = new electron_1.BrowserWindow({
            width: 320, height: 200, show: false, skipTaskbar: true, focusable: false, type: "toolbar", paintWhenInitiallyHidden: true,
            webPreferences: this.preferences()
        });
        this.vision = vision;
        require("../window-taskbar").guardTaskbar(vision);
        vision.on("closed", () => {
            if (this.vision === vision) {
                this.vision = null;
                plog("vision window closed unexpectedly");
                this.stopWindows();
            }
        });
        vision.webContents.on("render-process-gone", (_e, details) => { plog("vision renderer gone: " + (details && details.reason)); this.stopWindows(); });
        for (const win of [overlay, vision]) {
            win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
            win.webContents.on("will-navigate", (event) => event.preventDefault());
        }
        void vision.loadFile((0, node_path_1.join)(dist, "badges-vision.html"));
        this.status = { state: "starting", panels: [], cells: 0, ms: 0 };
        this.latest = null;
        plog("windows started on display " + this.display.id + " bounds " + JSON.stringify(bounds) + " scale " + this.display.scaleFactor + " protect=" + protect + " opacity=" + overlay.getOpacity());
    }
    stopWindows() {
        for (const key of ["vision", "overlay"]) {
            const win = this[key];
            this[key] = null;
            if (win && !win.isDestroyed())
                win.destroy();
        }
        this.lastShown = false;
        this.latest = null;
    }
    // Put the overlay on top of the game at the full display size. Called when cells appear and
    // then re-checked while they stay, because a game can take the top of the z-order back.
    raiseOverlay(win) {
        const b = this.display.bounds;
        const cur = win.getBounds();
        if (cur.x !== b.x || cur.y !== b.y || cur.width !== b.width || cur.height !== b.height)
            win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
        win.setOpacity(BADGE_OPACITY);
        win.setAlwaysOnTop(true, "screen-saver");
        win.moveTop();
        require("../window-taskbar").keepOutOfTaskbar(win);
        this.lastAssert = Date.now();
    }
    showCells(payload) {
        const win = this.overlay;
        if (!win || win.isDestroyed())
            return;
        const cells = payload.cells || [];
        const message = { width: payload.width, height: payload.height, cells };
        if (cells.length)
            this.latest = message;
        win.webContents.send("badges:show", message);
        const now = Date.now();
        if (cells.length) {
            // Trust the window, not our own flag: Windows can hide or bury it without telling us.
            if (!this.lastShown || !win.isVisible()) {
                win.showInactive();
                this.raiseOverlay(win);
                this.lastShown = true;
                plog("badges shown: " + cells.length + " cells, frame " + payload.width + "x" + payload.height + ", visible=" + win.isVisible());
                setTimeout(() => this.selfCheck(win), 1200);
            }
            else if (now - this.lastAssert > 1500) {
                this.raiseOverlay(win);
            }
        }
        else if (this.lastShown) {
            // A closed panel is reported on the first frame; hide at once. Flicker of a
            // single match is already absorbed on the vision side while the panel stays open.
            win.hide();
            this.lastShown = false;
            this.latest = null;
            plog("badges hidden");
        }
    }
    // One-off proof that the overlay really painted: the page has badge nodes and the compositor produced pixels.
    async selfCheck(win) {
        try {
            if (win.isDestroyed() || !this.lastShown)
                return;
            const nodes = await win.webContents.executeJavaScript("[...document.querySelectorAll('.badge')].filter(function (n) { return n.style.display === 'block'; }).length");
            const image = await win.webContents.capturePage();
            const bitmap = image.toBitmap();
            let painted = 0;
            for (let i = 3; i < bitmap.length; i += 4)
                if (bitmap[i] > 0)
                    painted++;
            plog("self-check: visible=" + win.isVisible() + " badgeNodes=" + nodes + " paintedPixels=" + painted + " bounds=" + JSON.stringify(win.getBounds()));
        }
        catch (error) {
            plog("self-check failed: " + (error && error.message));
        }
    }
    stop() {
        clearInterval(this.timer);
        if (this.test)
            this.test.stop();
        this.stopWindows();
    }
}
function startPriceBadges(host) {
    return new PriceBadges(host);
}
