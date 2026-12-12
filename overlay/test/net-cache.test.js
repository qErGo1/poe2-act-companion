"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createNetCache, parseRetryAfter } = require("../main/services/net-cache");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "netcache-"));
// A fake fetch: script[i] is a status code or a function; records every call.
function fakeFetch(script) {
  const calls = [];
  const f = async (url) => {
    calls.push(url);
    const step = typeof script === "function" ? script(calls.length, url) : script[Math.min(calls.length - 1, script.length - 1)];
    if (step instanceof Error) throw step;
    const { status = 200, body = { n: calls.length }, headers = {} } = typeof step === "number" ? { status: step } : step;
    return { ok: status >= 200 && status < 300, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, json: async () => body };
  };
  f.calls = calls;
  return f;
}
const clock = (start = 1_000_000) => { const c = { t: start, now: () => c.t, tick: (ms) => { c.t += ms; } }; return c; };
const URL1 = "https://poe.ninja/poe2/api/economy/exchange/current/overview?league=X&type=Currency";

test("fresh answers come from the cache: one request per TTL, not one per call", async () => {
  const f = fakeFetch([200]), c = clock();
  const net = createNetCache({ fetch: f, now: c.now, dir: tmp(), ttlMs: 25 * 60e3 });
  for (let i = 0; i < 50; i++) await net.getJson(URL1);
  assert.equal(f.calls.length, 1);
  c.tick(24 * 60e3); await net.getJson(URL1);
  assert.equal(f.calls.length, 1, "still fresh at 24 min");
  c.tick(2 * 60e3); await net.getJson(URL1);
  assert.equal(f.calls.length, 2, "refetched after the TTL");
});

test("concurrent identical requests are coalesced into one fetch", async () => {
  const f = fakeFetch([200]);
  const net = createNetCache({ fetch: f, dir: tmp() });
  const all = await Promise.all(Array.from({ length: 20 }, () => net.getJson(URL1)));
  assert.equal(f.calls.length, 1);
  assert.ok(all.every((b) => b === all[0]));
  assert.equal(net.stats.coalesced, 19);
});

test("the cache survives a restart (persistent on disk)", async () => {
  const dir = tmp(), c = clock();
  await createNetCache({ fetch: fakeFetch([200]), now: c.now, dir }).getJson(URL1);
  const f2 = fakeFetch([500]);
  const body = await createNetCache({ fetch: f2, now: c.now, dir }).getJson(URL1);
  assert.equal(f2.calls.length, 0);
  assert.deepEqual(body, { n: 1 });
});

test("a failed refresh serves the stale copy; with no copy it throws", async () => {
  const c = clock();
  const f = fakeFetch((n) => (n === 1 ? 200 : new Error("network down")));
  const net = createNetCache({ fetch: f, now: c.now, dir: tmp() });
  await net.getJson(URL1);
  c.tick(60 * 60e3);
  const e = await net.getEntry(URL1);
  assert.equal(e.from, "stale");
  assert.deepEqual(e.body, { n: 1 });
  await assert.rejects(createNetCache({ fetch: fakeFetch([new Error("down")]), dir: tmp() }).getJson(URL1), /down/);
});

test("stale copies older than staleMaxMs are not served", async () => {
  const c = clock();
  const f = fakeFetch((n) => (n === 1 ? 200 : 500));
  const net = createNetCache({ fetch: f, now: c.now, dir: tmp(), staleMaxMs: 3600e3 });
  await net.getJson(URL1);
  c.tick(2 * 3600e3);
  await assert.rejects(net.getJson(URL1), /HTTP 500/);
});

test("429 with Retry-After: back off for that long, no requests meanwhile, stale served", async () => {
  const c = clock();
  const f = fakeFetch((n) => (n === 1 ? 200 : n === 2 ? { status: 429, headers: { "retry-after": "120" } } : 200));
  const net = createNetCache({ fetch: f, now: c.now, dir: tmp(), ttlMs: 1000 });
  await net.getJson(URL1);
  c.tick(5000);
  assert.equal((await net.getEntry(URL1)).from, "stale");        // the 429
  assert.equal(f.calls.length, 2);
  for (let i = 0; i < 10; i++) { c.tick(5000); assert.equal((await net.getEntry(URL1)).from, "stale"); }
  assert.equal(f.calls.length, 2, "no request during Retry-After (55 s of 120 s)");
  // a different URL on the same host is blocked too
  await assert.rejects(net.getJson(URL1.replace("Currency", "Essences")), /backing off/);
  assert.equal(f.calls.length, 2);
  c.tick(70_000);                                                // past 120 s
  const e = await net.getEntry(URL1);
  assert.equal(e.from, "network");
  assert.equal(f.calls.length, 3);
});

test("429 without Retry-After backs off exponentially, capped", async () => {
  const c = clock();
  const f = fakeFetch([429]);
  const net = createNetCache({ fetch: f, now: c.now, dir: tmp(), backoffBaseMs: 30e3, backoffMaxMs: 120e3 });
  const waits = [];
  for (let i = 0; i < 4; i++) {
    await assert.rejects(net.getJson(URL1));
    waits.push(net.hosts.get("poe.ninja").until - c.now());
    c.tick(waits[i] + 1);
  }
  assert.deepEqual(waits, [30e3, 60e3, 120e3, 120e3]);
});

test("a success clears the back-off", async () => {
  const c = clock();
  const f = fakeFetch((n) => (n === 1 ? 429 : 200));
  const net = createNetCache({ fetch: f, now: c.now, dir: tmp(), backoffBaseMs: 10e3 });
  await assert.rejects(net.getJson(URL1));
  c.tick(11e3);
  await net.getJson(URL1);
  assert.equal(net.hosts.has("poe.ninja"), false);
});

test("at most maxConcurrent requests run at once", async () => {
  let running = 0, peak = 0;
  const f = async () => { running++; peak = Math.max(peak, running); await new Promise((r) => setTimeout(r, 5)); running--; return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({}) }; };
  const net = createNetCache({ fetch: f, dir: tmp(), maxConcurrent: 3 });
  await Promise.all(Array.from({ length: 12 }, (_, i) => net.getJson(URL1 + "&i=" + i)));
  assert.equal(peak, 3);
});

test("a corrupt cache file is ignored", async () => {
  const dir = tmp();
  const net0 = createNetCache({ fetch: fakeFetch([200]), dir });
  await net0.getJson(URL1);
  for (const f of fs.readdirSync(dir)) fs.writeFileSync(path.join(dir, f), "{not json");
  const f2 = fakeFetch([200]);
  await createNetCache({ fetch: f2, dir }).getJson(URL1);
  assert.equal(f2.calls.length, 1);
});

test("Retry-After parsing: seconds, HTTP date, junk", () => {
  assert.equal(parseRetryAfter("90", 0), 90000);
  assert.equal(parseRetryAfter(new Date(1_000_000 + 45_000).toUTCString(), 1_000_000), 45000);
  assert.equal(parseRetryAfter("soon", 0), null);
  assert.equal(parseRetryAfter(null, 0), null);
});
