"use strict";
// Client-side rate limiter for GGG's API. Reads X-Rate-Limit-Policy / -Rules / -<rule> / -<rule>-State and
// Retry-After, keeps our own request log per policy, and delays (never drops) requests so we stay under
// every rule with a safety margin. Pure: inject now() and sleep() in tests.
Object.defineProperty(exports, "__esModule", { value: true });

function parseRules(text) {
    // "5:10:60,15:60:300" -> [{hits:5, period:10, penalty:60}, ...]
    return String(text || "").split(",").map((r) => r.trim().split(":").map(Number)).filter((p) => p.length === 3 && p.every(isFinite)).map(([hits, period, penalty]) => ({ hits, period, penalty }));
}
function parseState(text) {
    // "1:10:0,1:60:0" -> [{hits:1, period:10, restricted:0}, ...]
    return String(text || "").split(",").map((r) => r.trim().split(":").map(Number)).filter((p) => p.length === 3 && p.every(isFinite)).map(([hits, period, restricted]) => ({ hits, period, restricted }));
}
function readHeaders(get) {
    const policy = get("x-rate-limit-policy");
    const rules = String(get("x-rate-limit-rules") || "").split(",").map((s) => s.trim()).filter(Boolean);
    const out = { policy: policy || null, rules: [] };
    for (const name of rules) {
        const limits = parseRules(get(`x-rate-limit-${name.toLowerCase()}`));
        const state = parseState(get(`x-rate-limit-${name.toLowerCase()}-state`));
        out.rules.push({ name, limits, state });
    }
    const ra = get("retry-after");
    out.retryAfter = ra != null && isFinite(+ra) ? +ra : null;
    return out;
}

function createLimiter(opts = {}) {
    const now = opts.now || (() => Date.now());
    const sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    const margin = opts.margin == null ? 1 : opts.margin;         // keep this many hits free in every window
    const policies = new Map(); // key -> { limits: [{hits, period}], log: [ts], blockedUntil, chain }
    // Conservative defaults until the first response tells us the real rules.
    const DEFAULT = opts.defaultLimits || [{ hits: 3, period: 10 }, { hits: 10, period: 60 }];
    const pol = (key) => {
        if (!policies.has(key)) policies.set(key, { limits: DEFAULT.slice(), log: [], server: new Map(), blockedUntil: 0, chain: Promise.resolve() });
        return policies.get(key);
    };
    function waitMs(key) {
        const p = pol(key), t = now();
        let wait = Math.max(0, p.blockedUntil - t);
        for (const l of p.limits) {
            const inWin = p.log.filter((ts) => ts > t - l.period * 1000);
            const allowed = Math.max(1, l.hits - margin);
            if (inWin.length >= allowed) wait = Math.max(wait, inWin[inWin.length - allowed] + l.period * 1000 - t + 50);
            // The server's count for this window (hits from before a restart or other tools) plus ours since.
            const sv = p.server.get(l.period);
            if (sv && sv.at > t - l.period * 1000) {
                const n = sv.hits + p.log.filter((ts) => ts > sv.at).length;
                if (n >= allowed) wait = Math.max(wait, sv.at + l.period * 1000 - t + 50);
            }
        }
        return wait;
    }
    function update(key, headers, status) {
        const p = pol(key), t = now();
        const h = readHeaders(headers);
        const limits = [];
        for (const r of h.rules) {
            for (const l of r.limits) limits.push({ hits: l.hits, period: l.period });
            for (const s of r.state) {
                // remember the server's count per window (it may include hits we did not make)
                p.server.set(s.period, { hits: s.hits, at: t });
                if (s.restricted > 0) p.blockedUntil = Math.max(p.blockedUntil, t + s.restricted * 1000);
            }
        }
        if (limits.length) p.limits = limits;
        if (h.retryAfter != null) p.blockedUntil = Math.max(p.blockedUntil, t + h.retryAfter * 1000);
        else if (status === 429) p.blockedUntil = Math.max(p.blockedUntil, t + 60000);
        p.log.sort((a, b) => a - b);
        const maxPeriod = Math.max(60, ...p.limits.map((l) => l.period));
        p.log = p.log.filter((ts) => ts > t - maxPeriod * 1000);
        return h;
    }
    // Runs fn() when allowed. fn must return { status, headers: { get } }. onWait(ms) reports a cooldown.
    function schedule(key, fn, onWait) {
        const p = pol(key);
        const run = async () => {
            for (;;) {
                const w = waitMs(key);
                if (w <= 0) break;
                if (onWait) onWait(w);
                await sleep(Math.min(w, 5000));
            }
            p.log.push(now());
            const res = await fn();
            update(key, (k) => (res && res.headers && typeof res.headers.get === "function" ? res.headers.get(k) : null), res && res.status);
            return res;
        };
        const next = p.chain.then(run, run);
        p.chain = next.catch(() => undefined);
        return next;
    }
    function state(key) { const p = pol(key); return { waitMs: waitMs(key), blockedUntil: p.blockedUntil, limits: p.limits, recent: p.log.length }; }
    return { schedule, update, waitMs, state, policies };
}

exports.parseRules = parseRules;
exports.parseState = parseState;
exports.readHeaders = readHeaders;
exports.createLimiter = createLimiter;
