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

const UA = "POE2ActCompanion (market adviser; github.com/qErGo1/poe2-act-companion)";
const FEED = "https://web.poecdn.com/api/currency-exchange/poe2/";
const BACKFILL_HOURS = 168;      // first run: 7 days, about 15 MB gzipped
const KEEP_HOURS = 14 * 24;      // ring of 14 days on disk
const GAP_MS = 400;              // pause between backfill requests
const RETRY_MS = 10 * 60 * 1000; // feed not ready / offline
const CHILD_TIMEOUT_MS = 90 * 1000;
const DEFAULT_LEAGUE = "Forbidden Rites";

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

class MarketAdviser {
    constructor() {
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
            const list = await getJson("https://poe.ninja/poe2/api/economy/leagues");
            const found = (Array.isArray(list) ? list : []).map((row) => row && row.name || "").find((name) => name && !/^(standard|hardcore)$/i.test(name) && !/^hc\b/i.test(name));
            if (found) league = found;
        } catch (error) { mlog(`league list failed (${error.message}); keeping ${league}`); }
        if (meta.league && meta.league !== league) {
            // league changed: old history is useless, start a fresh backfill
            mlog(`league changed ${meta.league} -> ${league}; clearing history`);
            try { (0, node_fs_1.rmSync)((0, node_path_1.join)(this.root, slug(meta.league)), { recursive: true, force: true }); } catch { /* ignore */ }
            try { (0, node_fs_1.rmSync)(this.outFile, { force: true }); } catch { /* ignore */ }
            this.advice = null;
        }
        if (meta.league !== league) (0, node_fs_1.writeFileSync)(this.metaFile, JSON.stringify({ league, since: Date.now() }));
        return league;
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
            for (let h = last - (BACKFILL_HOURS - 1) * 3600; h <= last; h += 3600) want.push(h);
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
            const child = (0, node_child_process_1.fork)(script, [dir, this.outFile, league], {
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
        if (this.child) { try { this.child.kill(); } catch { /* gone */ } }
    }
}
function startMarketAdviser() {
    return new MarketAdviser();
}
