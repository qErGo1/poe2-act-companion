"use strict";
// Persistent, de-duplicating JSON cache for price sources (poe.ninja, poe2scout).
//  - fresh entries (younger than ttlMs) are served from memory or disk, no request is made;
//  - identical concurrent requests share one fetch;
//  - when a request fails, the last good copy is served (up to staleMaxMs old);
//  - 429/503 start a per-host back-off that honours Retry-After; no request goes out until it ends;
//  - at most maxConcurrent requests run at once.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const DEFAULTS = { ttlMs: 25 * 60 * 1000, staleMaxMs: 7 * 24 * 3600 * 1000, maxConcurrent: 4, backoffBaseMs: 30 * 1000, backoffMaxMs: 30 * 60 * 1000 };

// Retry-After is seconds or an HTTP date. Returns ms or null.
function parseRetryAfter(value, now) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (Number.isFinite(n) && n >= 0) return n * 1000;
  const t = Date.parse(value);
  return Number.isFinite(t) ? Math.max(0, t - now) : null;
}

function createNetCache(options) {
  const o = { ...DEFAULTS, ...(options || {}) };
  const fetchImpl = o.fetch || ((...a) => fetch(...a));
  const now = o.now || (() => Date.now());
  const log = o.log || (() => {});
  const memory = new Map();     // url -> { at, body }
  const inflight = new Map();   // url -> Promise<entry>
  const hosts = new Map();      // host -> { until, failures }
  const stats = { network: 0, fresh: 0, stale: 0, coalesced: 0, backoffs: 0, failures: 0 };
  let active = 0;
  const waiting = [];

  const fileFor = (url) => o.dir ? path.join(o.dir, crypto.createHash("sha1").update(url).digest("hex") + ".json") : null;
  function readDisk(url) {
    const file = fileFor(url);
    if (!file) return null;
    try {
      const raw = JSON.parse(fs.readFileSync(file, "utf8"));
      if (raw && raw.url === url && typeof raw.at === "number" && "body" in raw) return { at: raw.at, body: raw.body };
    } catch { /* missing or corrupt: treated as no cache */ }
    return null;
  }
  function writeDisk(url, entry) {
    const file = fileFor(url);
    if (!file) return;
    try {
      fs.mkdirSync(o.dir, { recursive: true });
      const tmp = file + "." + process.pid + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify({ url, at: entry.at, body: entry.body }));
      fs.renameSync(tmp, file);
    } catch { /* cache stays in memory */ }
  }
  function slot() {
    if (active < o.maxConcurrent) { active++; return Promise.resolve(); }
    return new Promise((resolve) => waiting.push(resolve));
  }
  function release() {
    const next = waiting.shift();
    if (next) next(); else active--;
  }
  const hostOf = (url) => { try { return new URL(url).host; } catch { return "?"; } };
  function entryFor(url) {
    let e = memory.get(url);
    if (!e) { e = readDisk(url); if (e) memory.set(url, e); }
    return e || null;
  }
  function failHost(host, retryMs) {
    const h = hosts.get(host) || { until: 0, failures: 0 };
    h.failures++;
    const wait = retryMs != null ? Math.min(retryMs, 24 * 3600 * 1000) : Math.min(o.backoffMaxMs, o.backoffBaseMs * 2 ** (h.failures - 1));
    h.until = now() + wait;
    hosts.set(host, h);
    stats.backoffs++;
    log(`back-off ${host} for ${Math.round(wait / 1000)} s (failure ${h.failures})`);
  }

  async function fetchFresh(url, headers) {
    const host = hostOf(url);
    const h = hosts.get(host);
    if (h && h.until > now()) { const e = new Error("backing off " + host); e.backoff = true; throw e; }
    await slot();
    try {
      stats.network++;
      const response = await fetchImpl(url, { headers: { Accept: "application/json", ...(headers || {}) } });
      if (response.status === 429 || response.status === 503) {
        failHost(host, parseRetryAfter(response.headers && response.headers.get && response.headers.get("retry-after"), now()));
        const e = new Error("HTTP " + response.status); e.status = response.status; throw e;
      }
      if (!response.ok) { const e = new Error("HTTP " + response.status); e.status = response.status; throw e; }
      const body = await response.json();
      hosts.delete(host);
      const entry = { at: now(), body };
      memory.set(url, entry);
      writeDisk(url, entry);
      return entry;
    } finally { release(); }
  }

  // Returns { body, at, from: "fresh" | "network" | "stale" }.
  async function getEntry(url, opts) {
    const ttl = opts && opts.ttlMs != null ? opts.ttlMs : o.ttlMs;
    const cached = entryFor(url);
    if (cached && now() - cached.at < ttl) { stats.fresh++; return { body: cached.body, at: cached.at, from: "fresh" }; }
    let p = inflight.get(url);
    if (p) stats.coalesced++;
    else {
      p = fetchFresh(url, opts && opts.headers).finally(() => inflight.delete(url));
      inflight.set(url, p);
    }
    try {
      const e = await p;
      return { body: e.body, at: e.at, from: "network" };
    } catch (error) {
      stats.failures++;
      if (cached && now() - cached.at < o.staleMaxMs) {
        stats.stale++;
        log(`serving stale ${url} (${Math.round((now() - cached.at) / 60000)} min old): ${error.message}`);
        return { body: cached.body, at: cached.at, from: "stale" };
      }
      throw error;
    }
  }
  return { getEntry, getJson: async (url, opts) => (await getEntry(url, opts)).body, stats, hosts };
}

module.exports = { createNetCache, parseRetryAfter, DEFAULTS };
