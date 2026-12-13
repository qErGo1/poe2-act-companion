"use strict";
// Unique badges in reward / choice panels (1.1.1).
// Fixture: a 2560x1440 frame built on a real Elder Madox "Buy or Sell" screenshot, with the vendor
// grid offer replaced by 7 fixture uniques (navy and red "cannot use" slots) plus a dark reward-choice
// panel in the middle with 4 uniques that are not aligned to any grid; and the unmodified real Madox
// screenshot. References: the 105 fixture unique icons plus the poe.ninja unique icons.
// Run: node --test overlay/test/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const V = require("../dist/badge-vision.js");
const RV = require("../dist/reward-vision.js");

function load() {
  const raw = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "fixtures", "reward-panels.bin")));
  const n = raw.readUInt32LE(0);
  const head = JSON.parse(raw.subarray(4, 4 + n).toString("utf8"));
  const body = raw.subarray(4 + n);
  const bytes = (o) => new Uint8ClampedArray(body.buffer, body.byteOffset + o.off, o.len);
  return { head, bytes };
}
function frameOf(fx, name) {
  const f = fx.head.frames[name], W = fx.head.W, H = fx.head.H;
  const data = new Uint8ClampedArray(W * H * 4);
  const src = fx.bytes(f);
  for (let j = 0; j < f.h; j++) data.set(src.subarray(j * f.w * 4, (j + 1) * f.w * 4), ((f.y + j) * W + f.x) * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width: W, height: H, data };
}
function reader(frame) {
  const W = frame.width, H = frame.height;
  return (x, y, w, h) => {
    x = Math.max(0, x | 0); y = Math.max(0, y | 0); w = Math.min(Math.round(w), W - x); h = Math.min(Math.round(h), H - y);
    if (x === 0 && y === 0 && w === W && h === H) return frame;
    const out = new Uint8ClampedArray(w * h * 4);
    for (let j = 0; j < h; j++) out.set(frame.data.subarray(((y + j) * W + x) * 4, ((y + j) * W + x + w) * 4), j * w * 4);
    return { width: w, height: h, data: out };
  };
}
function buildRefs(fx) {
  const refs = [];
  for (const ic of fx.head.icons) {
    const icon = { width: ic.width, height: ic.height, data: fx.bytes(ic) };
    for (const fp of V.artFootprints(ic.width, ic.height, ic.w, ic.h)) {
      const f = fp.cw > 1 || fp.ch > 1 ? V.itemRefFeatures(icon, fp.cw, fp.ch, fp) : V.refFeatures(icon, { fill: 0.96 });
      refs.push({ id: ic.id, name: ic.name, kind: "unique", cw: fp.cw, ch: fp.ch, f });
    }
  }
  return refs;
}
const INV = { x: 1664, y: 756, w: 896, h: 412 };
const near = (c, t) => Math.abs(c.x + c.w / 2 - (t.x + t.w / 2)) < 40 && Math.abs(c.y + c.h / 2 - (t.y + t.h / 2)) < 40;

test("vendor-grid offer and non-grid choice panel: every offered unique gets a badge, nothing else", () => {
  const fx = load(), refs = buildRefs(fx), frame = frameOf(fx, "scene");
  const res = RV.findRewardUniques(reader(frame), frame.width, frame.height, refs, {}, { exclude: [INV] });
  const truth = fx.head.truth;
  for (const t of truth) {
    const hit = res.cells.find((c) => near(c, t));
    assert.ok(hit, `no badge for ${t.panel} ${t.name}`);
    assert.equal(hit.ref.name, t.name, `${t.panel} ${t.name} matched ${hit.ref.name}`);
  }
  const extra = res.cells.filter((c) => !truth.some((t) => near(c, t)));
  assert.deepEqual(extra.map((c) => c.ref.name), [], "unexpected badges");
});

test("real Elder Madox Buy or Sell screenshot: offered uniques are recognised", () => {
  const fx = load(), refs = buildRefs(fx), frame = frameOf(fx, "madox");
  const res = RV.findRewardUniques(reader(frame), frame.width, frame.height, refs, {}, { exclude: [INV] });
  const names = res.cells.map((c) => c.ref.name);
  for (const want of ["The Black Doubt", "Crown of Thorns", "Prayers for Rain", "The Prisoner's Manacles", "Obern's Bastion", "Enfolding Dawn", "The Black Insignia", "Astramentis"]) {
    assert.ok(names.includes(want), `${want} not found; got ${names.join(", ")}`);
  }
  for (const c of res.cells) assert.ok(c.x < 1664, "no reward badge inside the inventory area");
});

test("inventory / stash areas are excluded so grid badges are not duplicated", () => {
  const fx = load(), refs = buildRefs(fx), frame = frameOf(fx, "scene");
  const all = { x: 0, y: 0, w: frame.width, h: frame.height };
  const res = RV.findRewardUniques(reader(frame), frame.width, frame.height, refs, {}, { exclude: [all] });
  assert.equal(res.cells.length, 0);
});

test("budgeted scans converge to the same result through the match cache", () => {
  const fx = load(), refs = buildRefs(fx), frame = frameOf(fx, "scene"), st = {};
  let res, runs = 0;
  do { res = RV.findRewardUniques(reader(frame), frame.width, frame.height, refs, st, { exclude: [INV], budgetMs: 60 }); runs++; } while (res.pending && runs < 200);
  assert.equal(res.pending, 0);
  assert.equal(res.cells.length, fx.head.truth.length);
});
