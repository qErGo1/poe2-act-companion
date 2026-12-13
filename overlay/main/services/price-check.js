"use strict";
// On-demand price check (Awakened PoE Trade style). The player hovers an item and presses Ctrl+C (or
// Ctrl+Alt+C) in the game; we only READ the clipboard. The overlay never sends keys, never reads game memory.
Object.defineProperty(exports, "__esModule", { value: true });
exports.startPriceCheck = startPriceCheck;
const electron_1 = require("electron");
const node_path_1 = require("node:path");
const node_fs_1 = require("node:fs");
const P = require("./item-parser");
const S = require("./trade-stats");
const Q = require("./trade-query");
const WD = require("./weapon-dps");
const { clipboardSequence } = require("./clipboard-seq");
const { createTradeApi, summarizeListings } = require("./trade-api");
const { createLimiter } = require("./trade-limiter");
const { createNetCache } = require("./net-cache");

const POLL_MS = 200;
const CURSOR_MS = 120;
const DEFAULTS = { watchClipboard: true, autoSearch: true, hotkey: "", minPercent: 90, status: "online", results: 20 };
const userFile = (name) => (0, node_path_1.join)(electron_1.app.getPath("userData"), name);
function plog(msg) {
    try {
        const f = userFile("price-check.log");
        try { if ((0, node_fs_1.statSync)(f).size > 256 * 1024) (0, node_fs_1.writeFileSync)(f, ""); } catch { /* new */ }
        (0, node_fs_1.appendFileSync)(f, `${new Date().toISOString()} ${msg}\n`);
    } catch { /* never break the app */ }
}

class PriceCheck {
    constructor(host, opts = {}) {
        this.host = host;
        this.settings = this.load();
        this.net = createNetCache({ dir: userFile("net-cache"), log: plog });
        this.limiter = createLimiter();
        this.api = createTradeApi({ fetch: opts.fetch || ((u, i) => (electron_1.net && electron_1.net.fetch ? electron_1.net.fetch(u, i) : fetch(u, i))), net: this.net, limiter: this.limiter, log: plog });
        this.win = null; this.current = null; this.lastText = ""; this.lastSeq = null; this.focused = false; this.escDown = false;
        this.visible = false; this.away = null; this.cursorTimer = null; this.editMode = false;
        try { this.lastText = electron_1.clipboard.readText() || ""; } catch { this.lastText = ""; }
        this.lastSeq = clipboardSequence();
        this.timer = setInterval(() => this.poll(), POLL_MS);
        this.registerIpc();
        this.registerHotkey();
    }
    load() { try { return { ...DEFAULTS, ...JSON.parse((0, node_fs_1.readFileSync)(userFile("price-check.json"), "utf8")) }; } catch { return { ...DEFAULTS }; } }
    save() { try { (0, node_fs_1.writeFileSync)(userFile("price-check.json"), JSON.stringify(this.settings, null, 2)); } catch { /* ignore */ } }
    poll() {
        if (!this.settings.watchClipboard || this.host.isQuitting || this.host.gameRunning !== true) return;
        let text = "";
        try { text = electron_1.clipboard.readText(); } catch { return; }
        const seq = clipboardSequence();
        if (seq != null) {
            // A new copy is a new sequence number, even when the copied text is identical (same item again).
            const changed = this.lastSeq == null ? text !== this.lastText : seq !== this.lastSeq;
            this.lastSeq = seq; this.lastText = text;
            if (!changed) return;
        } else {
            if (!text || text === this.lastText) return;
            this.lastText = text;
        }
        this.onCopy(text);
    }
    // Every new clipboard content while the game runs: an item (re)opens / refreshes the panel, anything
    // else closes it ("the next Ctrl+C").
    onCopy(text) {
        if (P.isItemText(text)) void this.check(text);
        else if (this.isShown()) this.hide();
    }
    isShown() { return Boolean(this.win && !this.win.isDestroyed() && this.win.isVisible()); }
    async index() {
        if (!this.statIndex) this.statIndex = this.api.data("stats").then((j) => S.buildIndex(j)).catch((e) => { this.statIndex = null; throw e; });
        return this.statIndex;
    }
    async bases() {
        if (!this.baseNames) this.baseNames = this.api.data("items").then((j) => (j.result || []).flatMap((g) => g.entries.filter((e) => !e.name).map((e) => e.type))).catch(() => { this.baseNames = null; return []; });
        return this.baseNames;
    }
    league() {
        const st = this.host.priceBadges && this.host.priceBadges.publicState ? this.host.priceBadges.publicState() : null;
        return (st && st.league) || "Conquerors of Wraeclast";
    }
    toDivine() {
        const book = this.host.priceBadges && this.host.priceBadges.book;
        const map = new Map();
        for (const it of (book && book.items) || []) if (/^Currency:/.test(it.id) && it.divine > 0) map.set(it.id.slice(9), it.divine);
        const rates = (book && book.rates) || {};
        return (cur) => cur === "divine" ? 1 : map.get(cur) || (cur === "exalted" ? rates.exalted : cur === "chaos" ? rates.chaos : null) || null;
    }
    ninjaPrice(item) {
        const book = this.host.priceBadges && this.host.priceBadges.book;
        const name = item.typeLine;
        const hit = ((book && book.items) || []).find((i) => i.name === name);
        return hit ? { divine: hit.divine, rates: book.rates, id: hit.id } : null;
    }
    async check(text) {
        const item = P.parseItem(text);
        if (!item) return;
        P.resolveMagicBase(item, await this.bases());
        const league = this.league();
        const state = { item: { name: item.name, baseType: item.baseType, typeLine: item.typeLine, rarity: item.rarity, itemClass: item.itemClass, itemLevel: item.itemLevel, quality: item.quality, sockets: item.sockets, flags: item.flags, mapTier: item.mapTier, gemLevel: item.gemLevel, stack: item.stack }, league, at: Date.now() };
        if (Q.isExchangeItem(item)) {
            state.mode = "exchange";
            state.ninja = this.ninjaPrice(item);
            let staticId = null;
            try { const st = await this.api.data("static"); for (const g of st.result || []) for (const e of g.entries || []) if (e.text === item.typeLine) staticId = e.id; } catch { /* link without preselection */ }
            state.exchangeUrl = Q.exchangeUrl(league, staticId);
        } else {
            state.mode = "search";
            let mapped = [];
            try { mapped = S.mapMods(item, await this.index()); } catch (e) { state.dataError = "Trade stat list unavailable: " + e.message; mapped = item.mods.map((m) => ({ ...m, ids: [] })); }
            let dps = null;
            try { dps = WD.weaponDps(item, text); } catch (e) { plog("dps failed: " + e.message); }
            state.dps = dps;
            state.filters = Q.defaultFilters(item, mapped, { minPercent: this.settings.minPercent, status: this.settings.status, dps });
            state.unmatched = mapped.filter((m) => !m.ids.length).map((m) => m.text);
        }
        this.current = state;
        this.searchCache = null;
        plog(`item: ${item.rarity} ${item.name || ""} ${item.baseType} (${state.mode}), league ${league}`);
        this.show();
        this.send("pc:item", { ...state, settings: this.publicSettings(), cooldownMs: this.cooldownMs() });
        if (state.mode === "search" && this.settings.autoSearch && this.cooldownMs() === 0) void this.search(state.filters, true);
    }
    cooldownMs() { return Math.max(this.limiter.waitMs("trade-search"), this.limiter.waitMs("trade-fetch")); }
    publicSettings() { return { ...this.settings }; }
    async createSearch(filters) {
        const body = Q.buildQuery(filters);
        const key = JSON.stringify(body);
        if (this.searchCache && this.searchCache.key === key) return this.searchCache.res;
        const res = await this.api.search(this.current.league, body, (ms) => this.send("pc:cooldown", { ms }));
        if (!res.error) this.searchCache = { key, res };
        return res;
    }
    async search(filters, auto) {
        if (!this.current) return { error: "no item" };
        if (auto && this.cooldownMs() > 0) return { error: "cooldown", cooldownMs: this.cooldownMs() };
        this.send("pc:busy", { busy: true });
        try {
            const s = await this.createSearch(filters);
            if (s.error) { const r = { ...s, cooldownMs: this.cooldownMs() }; this.send("pc:results", r); return r; }
            const ids = s.ids.slice(0, Math.max(10, Math.min(20, this.settings.results)));
            let rows = { rows: [], summary: null };
            if (ids.length) {
                const f = await this.api.fetchListings(ids, s.id, (ms) => this.send("pc:cooldown", { ms }));
                if (f.error) { const r = { ...f, searchId: s.id, total: s.total, cooldownMs: this.cooldownMs() }; this.send("pc:results", r); return r; }
                rows = summarizeListings(f.listings, this.toDivine(), (filters.stats || []).filter((x) => x.enabled).map((x) => x.text));
            }
            const r = { searchId: s.id, total: s.total, url: Q.siteUrl(this.current.league, s.id), ...rows, rates: this.host.priceBadges && this.host.priceBadges.book ? this.host.priceBadges.book.rates : null, cooldownMs: this.cooldownMs() };
            plog(`search ${s.id}: ${s.total} results, ${rows.rows.length} fetched`);
            this.send("pc:results", r);
            return r;
        } catch (e) {
            const r = { error: e.message, cooldownMs: this.cooldownMs() };
            this.send("pc:results", r);
            return r;
        } finally { this.send("pc:busy", { busy: false }); }
    }
    async openOnTrade(filters) {
        let url = null;
        if (this.current && this.current.mode === "exchange") url = this.current.exchangeUrl;
        else if (this.current) {
            const s = await this.createSearch(filters);
            url = s.error ? `https://www.pathofexile.com/trade2/search/poe2/${encodeURIComponent(this.current.league)}` : Q.siteUrl(this.current.league, s.id);
        }
        if (url && Q.isTradeSiteUrl(url)) { await electron_1.shell.openExternal(url); return { url }; }
        return { error: "blocked url" };
    }
    // Window ------------------------------------------------------------------------------------------
    bounds() {
        const W = 470, H = 640;
        const pt = electron_1.screen.getCursorScreenPoint();
        const area = electron_1.screen.getDisplayNearestPoint(pt).workArea;
        let x = pt.x + 24 + W > area.x + area.width ? pt.x - W - 24 : pt.x + 24;
        x = Math.max(area.x, Math.min(x, area.x + area.width - W));
        const y = Math.max(area.y, Math.min(pt.y - 120, area.y + area.height - H));
        return { x: Math.round(x), y: Math.round(y), width: W, height: Math.min(H, area.height) };
    }
    show() {
        if (!this.win || this.win.isDestroyed()) this.createWindow();
        else { this.win.setBounds(this.bounds()); this.win.setAlwaysOnTop(true, "screen-saver"); this.win.showInactive(); this.win.setSkipTaskbar(true); }
        this.armEsc(true);
        this.visible = true;
        this.startCursorWatch();
    }
    createWindow() {
        const sec = require("../window-security");
        const prefs = { ...sec.getSecureWebPreferences(), preload: (0, node_path_1.join)(__dirname, "..", "price-check-preload.js") };
        const win = new electron_1.BrowserWindow({ ...this.bounds(), frame: false, transparent: true, resizable: false, show: false, skipTaskbar: true, focusable: false, // never takes keyboard focus from the game
            alwaysOnTop: true, type: "toolbar", hasShadow: false, backgroundColor: "#00000000", thickFrame: false, roundedCorners: false, webPreferences: prefs });
        this.win = win; this.ready = false; this.queue = [];
        win.setAlwaysOnTop(true, "screen-saver");
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        win.setContentProtection(true); // the price badge screen capture must never see this panel
        require("../window-taskbar").guardTaskbar(win); // keep the focusable panel out of Alt+Tab
        if (typeof sec.attachWindowNavigationGuards === "function") sec.attachWindowNavigationGuards(win);
        // The panel is not focusable, so it never takes focus from the game and never needs a click to
        // work. Only typing into a min/max field makes it focusable for a moment (see setEditMode).
        win.on("blur", () => { if (this.editMode) this.setEditMode(false); });
        win.on("closed", () => { if (this.win === win) { this.win = null; this.armEsc(false); } });
        let page = require("./runtime-paths").resolveRuntimePath("dist", "price-check.html");
        if (!(0, node_fs_1.existsSync)(page)) page = (0, node_path_1.join)(__dirname, "..", "..", "..", "dist", "price-check.html");
        void win.loadFile(page).then(() => {
            if (win.isDestroyed()) return;
            this.ready = true;
            for (const [c, p] of this.queue.splice(0)) win.webContents.send(c, p);
            if (this.visible) win.showInactive();
            require("../window-taskbar").keepOutOfTaskbar(win);
        }).catch((e) => plog(`panel load failed: ${e.message}`));
    }
    send(channel, payload) {
        const win = this.win;
        if (!win || win.isDestroyed()) return;
        if (!this.ready) { this.queue.push([channel, payload]); return; }
        win.webContents.send(channel, payload);
    }
    hide() {
        const win = this.win;
        this.armEsc(false);
        this.pinned = false;
        this.visible = false;
        this.stopCursorWatch();
        const wasEditing = this.editMode;
        if (this.editMode) this.setEditMode(false);
        if (win && !win.isDestroyed()) win.hide();
        void wasEditing;
    }
    // Cursor auto-dismiss: once the cursor has been over the panel, leaving the panel (plus a small
    // margin) closes it. Moving away from where the item was copied, without ever entering the panel,
    // closes it too. Pinned panels stay.
    startCursorWatch() {
        this.away = { origin: electron_1.screen.getCursorScreenPoint(), entered: false, outsideSince: 0, farSince: 0 };
        if (this.cursorTimer) return;
        this.cursorTimer = setInterval(() => this.watchCursor(), CURSOR_MS);
    }
    stopCursorWatch() { if (this.cursorTimer) clearInterval(this.cursorTimer); this.cursorTimer = null; this.away = null; }
    watchCursor() {
        const win = this.win, a = this.away;
        if (!win || win.isDestroyed() || !win.isVisible() || !a) { this.stopCursorWatch(); return; }
        if (this.pinned || this.editMode) return;
        const p = electron_1.screen.getCursorScreenPoint(), b = win.getBounds(), now = Date.now();
        const m = 12;
        const inside = p.x >= b.x - m && p.x <= b.x + b.width + m && p.y >= b.y - m && p.y <= b.y + b.height + m;
        if (inside) { a.entered = true; a.outsideSince = 0; a.farSince = 0; return; }
        if (a.entered) {
            if (!a.outsideSince) a.outsideSince = now;
            else if (now - a.outsideSince >= 250) this.hide();
            return;
        }
        const far = Math.hypot(p.x - a.origin.x, p.y - a.origin.y) > 220;
        if (!far) { a.farSince = 0; return; }
        if (!a.farSince) a.farSince = now;
        else if (now - a.farSince >= 300) this.hide();
    }
    // Typing a min/max needs keyboard focus in that field: allow activation only while editing, and
    // give focus back to the game window when editing ends.
    setEditMode(on) {
        const win = this.win;
        this.editMode = Boolean(on);
        if (!win || win.isDestroyed()) return;
        try {
            win.setFocusable(this.editMode);
            if (this.editMode) win.focus();
            else if (process.platform === "win32") this.returnFocusToGame();
        } catch { /* ignore */ }
        require("../window-taskbar").keepOutOfTaskbar(win);
    }
    returnFocusToGame() {
        try {
            const koffi = require("koffi");
            const user32 = koffi.load("user32.dll");
            const find = user32.func("void* __stdcall FindWindowW(str16 cls, str16 title)");
            const setFg = user32.func("bool __stdcall SetForegroundWindow(void* hwnd)");
            for (const title of ["Path of Exile 2", "Path of Exile"]) { const h = find(null, title); if (h) { setFg(h); break; } }
        } catch (e) { plog("return focus failed: " + e.message); }
    }
    armEsc(on) {
        // Escape is only captured while the panel is visible, so it closes the panel and nothing else.
        try {
            if (on && !this.escDown) { this.escDown = electron_1.globalShortcut.register("Escape", () => this.hide()); }
            else if (!on && this.escDown) { electron_1.globalShortcut.unregister("Escape"); this.escDown = false; }
        } catch { this.escDown = false; }
    }
    registerHotkey() {
        // Optional hotkey: re-opens the last copied item. It registers a listener only; no keys are ever sent.
        try { if (this.hotkey) electron_1.globalShortcut.unregister(this.hotkey); } catch { /* ignore */ }
        this.hotkey = null;
        const acc = String(this.settings.hotkey || "").trim();
        if (!acc) return;
        try { if (electron_1.globalShortcut.register(acc, () => { if (this.current) { this.show(); this.send("pc:item", { ...this.current, settings: this.publicSettings(), cooldownMs: this.cooldownMs() }); } })) this.hotkey = acc; }
        catch (e) { plog(`hotkey ${acc} failed: ${e.message}`); }
    }
    // Called after the app re-registers its own hotkeys (globalShortcut.unregisterAll()).
    reRegister() { this.escDown = false; this.registerHotkey(); if (this.win && !this.win.isDestroyed() && this.win.isVisible()) this.armEsc(true); }
    registerIpc() {
        const ipc = electron_1.ipcMain;
        ipc.handle("pc:search", (_e, filters) => this.search(filters, false));
        ipc.handle("pc:open", (_e, filters) => this.openOnTrade(filters));
        ipc.handle("pc:close", () => { this.hide(); return true; });
        ipc.handle("pc:pin", (_e, on) => { this.pinned = Boolean(on); return this.pinned; });
        ipc.handle("pc:edit", (_e, on) => { this.setEditMode(on); return this.editMode; });
        ipc.handle("pc:cooldown", () => this.cooldownMs());
        ipc.handle("app:price-check-get", () => ({ ...this.settings, league: this.league() }));
        ipc.handle("app:price-check-set", (_e, patch) => {
            const p = patch || {};
            if (typeof p.watchClipboard === "boolean") this.settings.watchClipboard = p.watchClipboard;
            if (typeof p.autoSearch === "boolean") this.settings.autoSearch = p.autoSearch;
            if (typeof p.hotkey === "string" && p.hotkey.length < 40) this.settings.hotkey = p.hotkey.trim();
            if (isFinite(+p.minPercent) && +p.minPercent >= 50 && +p.minPercent <= 100) this.settings.minPercent = Math.round(+p.minPercent);
            if (["online", "onlineleague", "instant", "any"].includes(p.status)) this.settings.status = p.status;
            this.save();
            this.registerHotkey();
            return { ...this.settings, league: this.league(), hotkeyOk: !this.settings.hotkey || Boolean(this.hotkey) };
        });
    }
    stop() { clearInterval(this.timer); this.armEsc(false); try { if (this.hotkey) electron_1.globalShortcut.unregister(this.hotkey); } catch { /* ignore */ } if (this.win && !this.win.isDestroyed()) this.win.destroy(); }
}
function startPriceCheck(host, opts) { return new PriceCheck(host, opts); }
