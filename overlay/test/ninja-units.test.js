"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const U = require("../main/services/ninja-units");

// Trimmed from live poe.ninja Currency pages.
const OLD = { core: { primary: "divine", secondary: "chaos", rates: { exalted: 351.2, chaos: 10.28 } },
  lines: [{ id: "divine", primaryValue: 1 }, { id: "exalted", primaryValue: 0.002847 }, { id: "chaos", primaryValue: 0.09724 }, { id: "alch", primaryValue: 0.008813 }] };
const NEW = { core: { primary: "exalted", secondary: "divine", rates: { divine: 0.02756, chaos: 0.467 } },
  lines: [{ id: "exalted", primaryValue: 1 }, { id: "divine", primaryValue: 36.29 }, { id: "chaos", primaryValue: 2.14 }, { id: "alch", primaryValue: 0.4031 }] };
const UNIQ_NEW = { core: { primary: "exalted", secondary: "divine", rates: {} }, lines: [{ name: "Skysliver", primaryValue: 30 }] };

test("divine-primary pages (before Conquerors of Wraeclast) are unchanged", () => {
  assert.equal(U.divinePerPrimary(OLD), 1);
  const c = U.currencyDivine(OLD);
  assert.ok(Math.abs(c.chaos - 0.09724) < 1e-9 && Math.abs(c.exalted - 0.002847) < 1e-9);
});

test("exalted-primary pages convert to divine: 36.29 ex per divine, alch 0.4031 ex", () => {
  const k = U.divinePerPrimary(NEW);
  assert.ok(Math.abs(k - 0.02756) < 1e-5);
  assert.ok(Math.abs(0.4031 * k - 0.01111) < 1e-4);
  const c = U.currencyDivine(NEW);
  assert.ok(Math.abs(c.exalted - 0.02756) < 1e-5);
  assert.ok(Math.abs(c.chaos - 2.14 * 0.02756) < 1e-4);
  assert.equal(c.divine, 1);
});

test("rate falls back to the divine line when core.rates lacks it", () => {
  const page = { core: { primary: "exalted" }, lines: [{ id: "divine", primaryValue: 50 }] };
  assert.equal(U.divinePerPrimary(page), 1 / 50);
});

test("the unique pages (empty rates) use the rate known from the Currency page", () => {
  const known = U.currencyDivine(NEW);
  const mult = U.multiplierFor(UNIQ_NEW, known);
  assert.ok(Math.abs(30 * mult - 0.8268) < 1e-3);
  assert.equal(U.multiplierFor({ core: { primary: "divine" } }, known), 1);
});

test("icons: new absolute assets.poe.ninja URLs are kept, old relative paths get the CDN base", () => {
  const BASE = "https://web.poecdn.com";
  assert.equal(U.resolveIcon("https://assets.poe.ninja/poe2/items/stackablecurrency/currencyupgradetorare.webp", BASE), "https://assets.poe.ninja/poe2/items/stackablecurrency/currencyupgradetorare.webp");
  assert.equal(U.resolveIcon("/gen/image/abc/x.png", BASE), BASE + "/gen/image/abc/x.png");
});

test("WebP header sizes: lossy VP8, lossless VP8L, extended VP8X", () => {
  const riff = (kind, fill) => { const b = Buffer.alloc(40); b.write("RIFF", 0, "latin1"); b.write("WEBP", 8, "latin1"); b.write(kind, 12, "latin1"); fill(b); return b; };
  assert.deepEqual(U.webpSize(riff("VP8 ", (b) => { b.writeUInt16LE(107, 26); b.writeUInt16LE(53, 28); })), { width: 107, height: 53 });
  assert.deepEqual(U.webpSize(riff("VP8L", (b) => { b.writeUInt32LE((107 - 1) | ((53 - 1) << 14), 21); })), { width: 107, height: 53 });
  assert.deepEqual(U.webpSize(riff("VP8X", (b) => { b.writeUIntLE(107 - 1, 24, 3); b.writeUIntLE(53 - 1, 27, 3); })), { width: 107, height: 53 });
  assert.equal(U.webpSize(Buffer.from("not a webp, definitely not")), null);
});
