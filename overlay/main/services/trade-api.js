"use strict";
// trade2 client: cached data endpoints (24 h, through net-cache), rate-limited search and fetch.
// No POESESSID: if GGG ever asks for a login, callers get { error: "login" } and offer the site button.
Object.defineProperty(exports, "__esModule", { value: true });
const Q = require("./trade-query");

const UA = "POE2ActCompanion/1.1.0 (+https://github.com/qErGo1/poe2-act-companion; contact: github issues)";
const DATA_TTL_MS = 24 * 3600 * 1000;

function createTradeApi({ fetch, net, limiter, log }) {
    const L = log || (() => undefined);
    const headers = { "User-Agent": UA, Accept: "application/json" };
    const data = (name) => net.getJson(`https://www.pathofexile.com/api/trade2/data/${name}`, { ttlMs: DATA_TTL_MS, headers: { "User-Agent": UA } });
    async function call(policy, url, init, onWait) {
        const res = await limiter.schedule(policy, () => fetch(url, { ...init, headers: { ...headers, ...(init && init.headers) } }), onWait);
        let body = null;
        try { body = await res.json(); } catch { body = null; }
        if (res.status === 401 || res.status === 403) return { error: "login", status: res.status };
        if (res.status === 429) return { error: "rate", status: 429, waitMs: limiter.waitMs(policy) };
        if (!res.ok) return { error: (body && body.error && body.error.message) || `HTTP ${res.status}`, status: res.status };
        return { body };
    }
    async function search(league, query, onWait) {
        const r = await call("trade-search", Q.searchUrl(league), { method: "POST", body: JSON.stringify(query), headers: { "Content-Type": "application/json" } }, onWait);
        if (r.error) { L(`search ${league}: ${r.error}`); return r; }
        return { id: r.body.id, total: r.body.total || 0, ids: r.body.result || [] };
    }
    async function fetchListings(ids, queryId, onWait) {
        const out = [];
        for (let i = 0; i < ids.length; i += 10) {
            const r = await call("trade-fetch", Q.fetchUrl(ids.slice(i, i + 10), queryId), { method: "GET" }, onWait);
            if (r.error) { if (!out.length) return r; break; }
            out.push(...((r.body && r.body.result) || []).filter(Boolean));
        }
        return { listings: out };
    }
    return { data, search, fetchListings, UA };
}

// Listing -> what the panel shows. toDivine(currency) gives a currency's value in divine (or null).
function summarizeListings(results, toDivine, wantedTexts, nowMs) {
    const rows = [];
    const want = (wantedTexts || []).map((t) => t.toLowerCase().replace(/[+-]?\d+(\.\d+)?/g, "#"));
    for (const r of results) {
        const l = r.listing || {}, it = r.item || {};
        const p = l.price || null;
        const unit = p ? toDivine(p.currency) : null;
        const mods = [].concat(it.implicitMods || [], it.runeMods || [], it.explicitMods || [], it.fracturedMods || [], it.desecratedMods || [], it.craftedMods || []);
        rows.push({
            amount: p ? p.amount : null, currency: p ? p.currency : null, divine: p && unit != null ? p.amount * unit : null,
            account: (l.account && (l.account.lastCharacterName || l.account.name)) || "hidden",
            online: Boolean(l.account && l.account.online),
            ageMin: l.indexed ? Math.max(0, Math.round(((nowMs || Date.now()) - Date.parse(l.indexed)) / 60000)) : null,
            ilvl: it.ilvl || null, corrupted: Boolean(it.corrupted),
            mods: mods.map((m) => { const k = String(m).replace(/\[[^\]|]*\|([^\]]*)\]/g, "$1").replace(/\[([^\]]*)\]/g, "$1"); return { text: k, hit: want.includes(k.toLowerCase().replace(/[+-]?\d+(\.\d+)?/g, "#")) }; })
        });
    }
    const prices = rows.map((r) => r.divine).filter((v) => v != null).sort((a, b) => a - b);
    const summary = prices.length ? { n: prices.length, min: prices[0], median: prices[Math.floor((prices.length - 1) / 2)], max: prices[prices.length - 1] } : null;
    return { rows, summary };
}

exports.createTradeApi = createTradeApi;
exports.summarizeListings = summarizeListings;
exports.UA = UA;
exports.DATA_TTL_MS = DATA_TTL_MS;
