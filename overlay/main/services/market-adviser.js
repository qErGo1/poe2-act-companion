"use strict";
// Market adviser: keeps an hourly history of the public PoE2 Currency Exchange digests
// (https://web.poecdn.com/api/currency-exchange/poe2/<hour>, no login) in userData/market/<league>/,
// re-scores it in a hidden child process once per new hour, and serves adviser.json to the popup.
Object.defineProperty(exports, "__esModule", { value: true });
exports.startMarketAdviser = startMarketAdviser;
const electron_1 = require("electron");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_zlib_1 = require("node:zlib");
const node_child_process_1 = require("node:child_process");
const phase = require("./market-phase");

const UA = "POE2ActCompanion (market adviser; github.com/qErGo1/poe2-act-companion)";
const FEED = "https://web.poecdn.com/api/currency-exchange/poe2/";
const BACKFILL_HOURS = 168;      // first run: 7 days, about 15 MB gzipped
const KEEP_HOURS = 14 * 24;      // ring of 14 days on disk
const GAP_MS = 400;              // pause between backfill requests
const RETRY_MS = 10 * 60 * 1000; // feed not ready / offline
const CHILD_TIMEOUT_MS = 90 * 1000;
const DEFAULT_LEAGUE = "Conquerors of Wraeclast";

function userPath(...parts) { return (0, node_path_1.join)(electron_1.app.getPath("userData"), ...parts); }
function logPath() { return userPath("market-adviser.log"); }
function mlog(message) {
    try {
        const file = logPath();
        try { if ((0, node_fs_1.statSync)(file).size > 512 * 1024) (0, node_fs_1.writeFileSync)(file, ""); } catch { /* new file */ }
        (0, node_fs_1.appendFileSync)(file, `${new Date().toISOString()} ${message}\n`);
    } catch { /* logging must never break the app */ }
}
function slug(league) { return String(league || "league").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "league"; }
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function hourNow() { return Math.floor(Date.now() / 3600e3) * 3600; }
async function getJson(url) {
    const doFetch = electron_1.net && typeof electron_1.net.fetch === "function" ? electron_1.net.fetch.bind(electron_1.net) : fetch;
    const response = await doFetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (response.status === 404) return { notFound: true };
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
}

const ALERT_DEFAULTS = { enabled: true, maxPerDay: 3, quietInMaps: true, minHit: 0.55 };
const TOAST_MS = 15000;
const COOLDOWN_MS = 24 * 3600 * 1000;

class MarketAdviser {
    constructor(host) {
        this.host = host || null;
        this.toast = null;
        this.toastTimer = null;
        this.toastHover = false;
        this.pendingAlert = null;
        this.root = userPath("market");
        this.outFile = (0, node_path_1.join)(this.root, "adviser.json");
        this.metaFile = (0, node_path_1.join)(this.root, "meta.json");
        this.status = { phase: "starting", league: null, have: 0, need: BACKFILL_HOURS, lastError: null, lastFetchAt: null, nextAt: null, scoredAt: null };
        this.advice = null;
        this.timer = null;
        this.child = null;
        this.stopped = false;
        this.running = false;
        (0, node_fs_1.mkdirSync)(this.root, { recursive: true });
        try { this.advice = JSON.parse((0, node_fs_1.readFileSync)(this.outFile, "utf8")); } catch { this.advice = null; }
        electron_1.ipcMain.handle("app:market-advice", async (_event, since) => ({ status: { ...this.status }, advice: this.advice && this.advice.generatedAt !== since ? this.advice : null }));
        electron_1.ipcMain.handle("app:market-refresh", async () => { this.kick(1000); return true; });
        electron_1.ipcMain.handle("app:market-alerts-get", async () => ({ settings: this.alertSettings(), log: this.alertState().log.slice(-10), setups: this.advice && this.advice.setups || null }));
        electron_1.ipcMain.handle("app:market-alerts-set", async (_e, patch) => this.saveAlertSettings(patch));
        electron_1.ipcMain.handle("app:market-alert-preview", async () => { this.previewToast(); return true; });
        electron_1.ipcMain.handle("app:market-toast-mouse", async (_e, over) => { this.setToastMouse(Boolean(over)); return true; });
        electron_1.ipcMain.handle("app:market-toast-action", async (_e, action, id) => { this.toastAction(String(action || ""), String(id || "")); return true; });
        this.quietTimer = setInterval(() => this.flushPending(), 30000);
        mlog(`start; userData market dir ${this.root}; cached advice ${this.advice ? new Date(this.advice.dataTo).toISOString() : "none"}`);
        this.kick(4000);
    }
    kick(delay) {
        if (this.stopped) return;
        clearTimeout(this.timer);
        this.status.nextAt = Date.now() + delay;
        this.timer = setTimeout(() => { void this.cycle(); }, delay);
    }
    scheduleNextHour() {
        // :05 past the next hour plus up to 2 minutes of jitter, so every user does not hit the CDN at once
        const next = (hourNow() + 3600 + 5 * 60) * 1000 + Math.floor(Math.random() * 120000);
        this.kick(Math.max(60000, next - Date.now()));
    }
    readMeta() { try { return JSON.parse((0, node_fs_1.readFileSync)(this.metaFile, "utf8")); } catch { return {}; } }
    async detectLeague() {
        const meta = this.readMeta();
        let league = meta.league || DEFAULT_LEAGUE;
        try {
            let pref = {};
            try { pref = JSON.parse((0, node_fs_1.readFileSync)(userPath("price-badges.json"), "utf8")); } catch { /* none yet */ }
            const found = await require("./league").detectLeague({
                getJson, override: pref.league, lastKnown: meta.league || pref.lastLeague, log: mlog,
                probe: async (name) => { const page = await getJson(`https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(name)}&type=Currency`); return Boolean(page && Array.isArray(page.lines) && page.lines.length); }
            });
            league = found.league;
        } catch (error) { mlog(`league detection failed (${error.message}); keeping ${league}`); }
        if (meta.league && meta.league !== league) {
            // league changed: old history is useless, start a fresh backfill
            mlog(`league changed ${meta.league} -> ${league}; clearing history`);
            try { (0, node_fs_1.rmSync)((0, node_path_1.join)(this.root, slug(meta.league)), { recursive: true, force: true }); } catch { /* ignore */ }
            try { (0, node_fs_1.rmSync)(this.outFile, { force: true }); } catch { /* ignore */ }
            this.advice = null;
        }
        let start = meta.league === league ? meta.start : null;
        let startSource = meta.league === league ? meta.startSource : null;
        const known = phase.tableStart(league);
        if (known) { start = known; startSource = "table"; }
        else if (!start) {
            try { start = await this.detectStart(league); startSource = "detected"; mlog(`${league}: detected start ${new Date(start * 1000).toISOString()}`); }
            catch (error) { mlog(`start detection failed: ${error.message}`); start = null; }
        }
        if (meta.league !== league || meta.start !== start) (0, node_fs_1.writeFileSync)(this.metaFile, JSON.stringify({ league, since: meta.league === league ? meta.since : Date.now(), start, startSource }));
        this.leagueStart = start;
        this.status.leagueStart = start;
        this.status.leagueStartSource = startSource;
        return league;
    }
    // Binary search the hourly feed for the first hour where the league has >= 5 traded pairs (about 14 small requests).
    async detectStart(league) {
        const last = hourNow() - 3600;
        const newestKnown = Math.max(...phase.LEAGUE_STARTS.map((r) => r.start));
        let lo = Math.floor(Math.min(newestKnown + 7 * 86400, last - 86400) / 3600), hi = Math.floor(last / 3600);
        const active = async (h) => {
            const body = await getJson(FEED + h * 3600);
            await sleep(GAP_MS);
            return Array.isArray(body.markets) && body.markets.filter((m) => m.league === league && m.volume_traded && Object.values(m.volume_traded).some((v) => v > 0)).length >= 5;
        };
        if (!(await active(hi))) throw new Error(`${league} is not trading in the feed yet`);
        if (await active(lo)) return lo * 3600; // older than our search window: treat the window start as the start
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (await active(mid)) hi = mid; else lo = mid; }
        return hi * 3600;
    }
    listHours(dir) {
        try { return (0, node_fs_1.readdirSync)(dir).map((f) => /^(\d+)\.json\.gz$/.exec(f)).filter(Boolean).map((m) => Number(m[1])); } catch { return []; }
    }
    prune(dir) {
        const cutoff = hourNow() - KEEP_HOURS * 3600;
        for (const h of this.listHours(dir)) if (h < cutoff) { try { (0, node_fs_1.rmSync)((0, node_path_1.join)(dir, `${h}.json.gz`)); } catch { /* ignore */ } }
        for (const f of (0, node_fs_1.readdirSync)(dir)) if (f.endsWith(".tmp")) { try { (0, node_fs_1.rmSync)((0, node_path_1.join)(dir, f)); } catch { /* ignore */ } }
    }
    async fetchHour(dir, h, league) {
        const body = await getJson(FEED + h);
        if (body.notFound || body.next_change_id === h || !Array.isArray(body.markets)) return "pending";
        const keep = [];
        const g = (o, k) => (o && o[k]) || 0;
        for (const m of body.markets) {
            if (m.league !== league || !Array.isArray(m.market_pair)) continue;
            const [a, b] = m.market_pair;
            keep.push([a, b, g(m.volume_traded, a), g(m.volume_traded, b), g(m.lowest_stock, a), g(m.lowest_stock, b), g(m.highest_stock, a), g(m.highest_stock, b), g(m.lowest_ratio, a), g(m.lowest_ratio, b), g(m.highest_ratio, a), g(m.highest_ratio, b)]);
        }
        const file = (0, node_path_1.join)(dir, `${h}.json.gz`);
        (0, node_fs_1.writeFileSync)(file + ".tmp", (0, node_zlib_1.gzipSync)(JSON.stringify({ h, m: keep })));
        (0, node_fs_1.renameSync)(file + ".tmp", file);
        return keep.length;
    }
    async cycle() {
        if (this.running || this.stopped) return;
        this.running = true;
        let retry = false;
        try {
            const league = await this.detectLeague();
            this.status.league = league;
            const dir = (0, node_path_1.join)(this.root, slug(league));
            (0, node_fs_1.mkdirSync)(dir, { recursive: true });
            this.prune(dir);
            const last = hourNow() - 3600; // the current hour is never published
            const want = [];
            const from = Math.max(last - (BACKFILL_HOURS - 1) * 3600, this.leagueStart ? Math.floor(this.leagueStart / 3600) * 3600 : 0);
            for (let h = from; h <= last; h += 3600) want.push(h);
            const have = new Set(this.listHours(dir));
            const missing = want.filter((h) => !have.has(h));
            this.status.have = want.length - missing.length;
            this.status.need = want.length;
            if (missing.length) {
                this.status.phase = missing.length > 3 ? "backfill" : "updating";
                mlog(`${league}: ${missing.length} hour(s) missing, fetching`);
            }
            let fetched = 0;
            const t0 = Date.now();
            for (const h of missing) {
                if (this.stopped) return;
                let result;
                try { result = await this.fetchHour(dir, h, league); }
                catch (error) {
                    try { await sleep(3000); result = await this.fetchHour(dir, h, league); }
                    catch (error2) { this.status.lastError = `feed: ${error2.message}`; mlog(`fetch ${h} failed: ${error2.message}`); retry = true; break; }
                }
                if (result === "pending") { if (h >= last - 3600) { retry = true; break; } continue; }
                fetched++;
                this.status.have++;
                this.status.lastFetchAt = Date.now();
                this.status.lastError = null;
                if (missing.length > 1) await sleep(GAP_MS);
            }
            if (fetched) mlog(`${league}: fetched ${fetched} hour(s) in ${Math.round((Date.now() - t0) / 1000)} s; have ${this.status.have}/${this.status.need}`);
            const newest = Math.max(0, ...this.listHours(dir));
            const needScore = newest && (!this.advice || this.advice.league !== league || this.advice.dataTo < (newest + 3600) * 1000);
            if (needScore) {
                this.status.phase = "scoring";
                await this.score(dir, league);
            }
            this.status.phase = this.advice ? "ready" : (retry ? "waiting" : "ready");
        }
        catch (error) {
            this.status.phase = "error";
            this.status.lastError = error.message;
            mlog(`cycle error: ${error.stack || error.message}`);
            retry = true;
        }
        finally {
            this.running = false;
            if (!this.stopped) {
                if (retry) this.kick(RETRY_MS); else this.scheduleNextHour();
                mlog(`next run ${new Date(this.status.nextAt).toISOString()}`);
            }
        }
    }
    score(dir, league) {
        return new Promise((resolve) => {
            const script = (0, node_path_1.join)(__dirname, "market-scorer.js");
            const t0 = Date.now();
            let done = false;
            let stderr = "";
            const child = (0, node_child_process_1.fork)(script, [dir, this.outFile, league, String(this.leagueStart || 0)], {
                execPath: process.execPath,
                execArgv: ["--max-old-space-size=160"],
                env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
                windowsHide: true,
                stdio: ["ignore", "ignore", "pipe", "ipc"]
            });
            this.child = child;
            const finish = (msg) => {
                if (done) return;
                done = true;
                clearTimeout(killer);
                this.child = null;
                if (msg && msg.ok) {
                    try { this.advice = JSON.parse((0, node_fs_1.readFileSync)(this.outFile, "utf8")); } catch (error) { mlog(`read adviser.json failed: ${error.message}`); }
                    this.status.scoredAt = Date.now();
                    try { this.considerAlerts(); } catch (error) { mlog(`alerts: ${error.message}`); }
                    mlog(`scored: ${msg.items} items, model ${msg.model}, ${msg.hours} h history, ${msg.ms} ms, cpu ${msg.cpuMs} ms, rss ${msg.rssMb} MB (wall ${Date.now() - t0} ms)`);
                } else {
                    this.status.lastError = `scoring: ${msg && msg.error || "failed"}`;
                    mlog(`scoring failed: ${msg && msg.error || "no result"} ${stderr.slice(0, 400)}`);
                }
                resolve();
            };
            const killer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } finish({ ok: false, error: "timeout" }); }, CHILD_TIMEOUT_MS);
            child.stderr && child.stderr.on("data", (d) => { stderr += String(d); });
            child.on("message", (msg) => finish(msg));
            child.on("error", (error) => finish({ ok: false, error: error.message }));
            child.on("exit", (code) => { if (!done) finish({ ok: false, error: `exit ${code}` }); });
        });
    }
    stop() {
        this.stopped = true;
        clearTimeout(this.timer);
        clearInterval(this.quietTimer);
        this.closeToast();
        if (this.child) { try { this.child.kill(); } catch { /* gone */ } }
    }
}
// ---- alerts ----
MarketAdviser.prototype.alertSettingsFile = function () { return (0, node_path_1.join)(this.root, "alerts-settings.json"); };
MarketAdviser.prototype.alertStateFile = function () { return (0, node_path_1.join)(this.root, "alerts-state.json"); };
MarketAdviser.prototype.alertSettings = function () {
    let s = {};
    try { s = JSON.parse((0, node_fs_1.readFileSync)(this.alertSettingsFile(), "utf8")); } catch { s = {}; }
    const out = { ...ALERT_DEFAULTS, ...s };
    out.maxPerDay = Math.max(0, Math.min(10, Math.round(Number(out.maxPerDay) || 0)));
    out.minHit = Math.max(0.5, Math.min(0.95, Number(out.minHit) || ALERT_DEFAULTS.minHit));
    out.enabled = out.enabled !== false;
    out.quietInMaps = out.quietInMaps !== false;
    return out;
};
MarketAdviser.prototype.saveAlertSettings = function (patch) {
    const next = { ...this.alertSettings(), ...(patch && typeof patch === "object" ? patch : {}) };
    (0, node_fs_1.writeFileSync)(this.alertSettingsFile(), JSON.stringify(next));
    mlog(`alert settings ${JSON.stringify(this.alertSettings())}`);
    return this.alertSettings();
};
MarketAdviser.prototype.alertState = function () {
    let st = {};
    try { st = JSON.parse((0, node_fs_1.readFileSync)(this.alertStateFile(), "utf8")); } catch { st = {}; }
    return { log: Array.isArray(st.log) ? st.log : [], muted: st.muted && typeof st.muted === "object" ? st.muted : {}, seen: st.seen && typeof st.seen === "object" ? st.seen : {} };
};
MarketAdviser.prototype.saveAlertState = function (st) {
    const now = Date.now();
    st.log = st.log.filter((r) => now - r.at < 7 * 86400e3).slice(-100);
    for (const k of Object.keys(st.muted)) if (st.muted[k] < now) delete st.muted[k];
    for (const k of Object.keys(st.seen)) if (now - st.seen[k] > 7 * 86400e3) delete st.seen[k];
    (0, node_fs_1.writeFileSync)(this.alertStateFile(), JSON.stringify(st));
};
MarketAdviser.prototype.inMap = function () {
    const h = this.host;
    if (!h || h.gameRunning !== true) return false;
    const zone = h.liveZoneName || "";
    if (!zone) return false;
    const kind = h.liveSceneKind || "gameplay";
    return !/^(town|hideout|camp|encampment|kingsmarch|menu|login)$/i.test(kind);
};
MarketAdviser.prototype.considerAlerts = function () {
    const cfg = this.alertSettings();
    const a = this.advice;
    if (!cfg.enabled || !a || !Array.isArray(a.alerts) || !a.alerts.length) return;
    if (Date.now() - a.dataTo > 2 * 3600e3) return; // never alert on stale data
    const st = this.alertState();
    const now = Date.now();
    const today = st.log.filter((r) => now - r.at < 86400e3 && !r.preview).length;
    if (today >= cfg.maxPerDay) { mlog(`alerts: daily cap ${cfg.maxPerDay} reached`); return; }
    const pick = a.alerts.find((c) => c.hit >= cfg.minHit && !(st.muted[c.id] > now) && !(now - (st.seen[c.id] || 0) < COOLDOWN_MS));
    if (!pick) { mlog(`alerts: ${a.alerts.length} candidate(s), none clear min hit ${cfg.minHit} / cooldown`); return; }
    this.pendingAlert = { ...pick, rates: a.rates, queuedAt: now };
    this.flushPending();
};
MarketAdviser.prototype.flushPending = function () {
    const p = this.pendingAlert;
    if (!p || this.stopped) return;
    if (Date.now() - p.queuedAt > 90 * 60e3) { mlog(`alerts: dropped ${p.name} (waited too long)`); this.pendingAlert = null; return; }
    const cfg = this.alertSettings();
    if (cfg.quietInMaps && this.inMap()) return; // wait until town/hideout
    this.pendingAlert = null;
    const st = this.alertState();
    st.seen[p.id] = Date.now();
    st.log.push({ at: Date.now(), id: p.id, name: p.name, price: p.price, hit: p.hit, horizon: p.horizon });
    this.saveAlertState(st);
    mlog(`alert: ${p.name} @ ${p.price} div, ${p.horizon}, hit ${Math.round(100 * p.hit)}% (n=${p.n}), band ${JSON.stringify(p.band)}`);
    this.showToast(p);
};
MarketAdviser.prototype.previewToast = function () {
    const a = this.advice;
    const top = a && Array.isArray(a.items) ? a.items.find((it) => it.liquid) : null;
    const setup = a && a.setups && a.setups.current;
    this.showToast({
        preview: true, id: top ? top.id : "preview", name: top ? top.name : "Example item", price: top ? top.price : 1,
        rates: a ? a.rates : null, horizon: setup ? setup.horizon : "24h", band: setup ? [setup.q25, setup.q75] : [-0.05, 0.08],
        hit: setup ? setup.hit : 0.55, n: setup ? setup.n : 0,
        why: "Preview of how an alert looks. Real alerts fire only when a setup clears the bar.",
        honest: "A historical tendency, not a certainty. Prices can fall instead."
    });
};
MarketAdviser.prototype.toastBounds = function () {
    const W = 380, H = 176;
    const disp = electron_1.screen.getPrimaryDisplay().workArea;
    let x = disp.x + disp.width - W - 28, y = disp.y + 72;
    const ov = this.host && this.host.overlayWindow;
    if (ov && !ov.isDestroyed() && ov.isVisible()) {
        const b = ov.getBounds();
        const area = electron_1.screen.getDisplayMatching(b).workArea;
        x = b.x; y = b.y + b.height + 8;
        if (y + H > area.y + area.height) y = Math.max(area.y, b.y - H - 8);
        x = Math.max(area.x, Math.min(x, area.x + area.width - W));
    }
    return { x: Math.round(x), y: Math.round(y), width: W, height: H };
};
MarketAdviser.prototype.showToast = function (alert) {
    this.closeToast();
    const sec = require("../window-security");
    const win = new electron_1.BrowserWindow({
        ...this.toastBounds(), frame: false, transparent: true, resizable: false, show: false, skipTaskbar: true,
        focusable: false, alwaysOnTop: true, type: "toolbar", hasShadow: false, backgroundColor: "#00000000",
        thickFrame: false, roundedCorners: false, webPreferences: sec.getSecureWebPreferences()
    });
    this.toast = win;
    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    if (typeof sec.attachWindowNavigationGuards === "function") sec.attachWindowNavigationGuards(win);
    require("../window-taskbar").guardTaskbar(win);
    win.setIgnoreMouseEvents(true, { forward: true });
    win.setOpacity(0.99); // a click-through window needs a layered alpha or Windows never draws it (see 0.8.2)
    win.on("closed", () => { if (this.toast === win) this.toast = null; });
    let page = require("./runtime-paths").resolveRuntimePath("dist", "market-toast.html");
    if (!(0, node_fs_1.existsSync)(page)) page = (0, node_path_1.join)(__dirname, "..", "..", "..", "dist", "market-toast.html"); // resources/app/dist
    void win.loadFile(page, { search: "?d=" + encodeURIComponent(JSON.stringify(alert)) }).then(() => {
        if (win.isDestroyed()) return;
        win.showInactive();
        win.setOpacity(0.99);
    }).catch((error) => mlog(`toast load failed: ${error.message}`));
    this.toastHover = false;
    const arm = () => { this.toastTimer = setTimeout(() => { if (this.toastHover) arm(); else this.closeToast(); }, this.toastHover ? 2000 : TOAST_MS); };
    clearTimeout(this.toastTimer);
    arm();
};
MarketAdviser.prototype.setToastMouse = function (over) {
    const win = this.toast;
    this.toastHover = over;
    if (!win || win.isDestroyed()) return;
    if (over) win.setIgnoreMouseEvents(false); else win.setIgnoreMouseEvents(true, { forward: true });
    win.setOpacity(0.99);
};
MarketAdviser.prototype.toastAction = function (action, id) {
    if (action === "open" && this.host && typeof this.host.openToolWindow === "function") {
        const w = this.host.toolWindows && this.host.toolWindows.drift;
        if (!(w && !w.isDestroyed() && w.isVisible())) this.host.openToolWindow("drift");
    }
    if (action === "mute" && id) {
        const st = this.alertState();
        st.muted[id] = Date.now() + COOLDOWN_MS;
        this.saveAlertState(st);
        mlog(`alerts: muted ${id} for 24h`);
    }
    this.closeToast();
};
MarketAdviser.prototype.closeToast = function () {
    clearTimeout(this.toastTimer);
    const win = this.toast;
    this.toast = null;
    if (win && !win.isDestroyed()) win.destroy();
};
function startMarketAdviser(host) {
    return new MarketAdviser(host);
}
