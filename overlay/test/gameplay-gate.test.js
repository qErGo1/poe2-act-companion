"use strict";
// 1.1.2: price badges must never appear during normal gameplay with no panel open.
// v1.1.1 scanned for reward / vendor uniques on every idle frame, and reward-vision took large dark
// gameplay areas (sometimes the whole screen) for panels; weak matches (margin 7.0-8.5) passed the
// relaxed "d <= 19 && margin >= 7" rule, and badges were kept for 1.5 s and merged across budgeted scans.
//
// Negative fixtures (fixtures/gameplay, 2560x1440 frames, palette PNG):
//   closed1440.png          gameplay with no panels (existing latency reference capture)
//   steam08-right.png ...   crops of official PoE 2 Steam store screenshots (gameplay, no panels), placed
//                           at their original x; steam08/12/21/22 produced false "Darkness Enthroned"
//                           reward badges in v1.1.1. (c) Grinding Gear Games, used only as test input.
//   madox-centre.png        the gameplay strip between the vendor panel and the inventory in the real
//                           Elder Madox screenshot, placed at x 1060.
// Positive: the reward fixtures (scene, real Madox) with the right-side inventory panel of the real
// Madox screenshot pasted back in (fixtures/inventory-right.png; the .bin crops stop at x 1660).
// Run: node --test overlay/test/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const V = require("../dist/badge-vision.js");
const RV = require("../dist/reward-vision.js");
const { decodePng } = require("./png.js");

const W = 2560, H = 1440;
function loadBin(name) {
  const raw = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "fixtures", name)));
  const n = raw.readUInt32LE(0);
  const head = JSON.parse(raw.subarray(4, 4 + n).toString("utf8"));
  const body = raw.subarray(4 + n);
  return { head, bytes: (o) => new Uint8ClampedArray(body.buffer, body.byteOffset + o.off, o.len) };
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
function reader(frame) {
  const FW = frame.width, FH = frame.height;
  return (x, y, w, h) => {
    x = Math.max(0, x | 0); y = Math.max(0, y | 0); w = Math.min(Math.round(w), FW - x); h = Math.min(Math.round(h), FH - y);
    if (x === 0 && y === 0 && w === FW && h === FH) return frame;
    const out = new Uint8ClampedArray(w * h * 4);
    for (let j = 0; j < h; j++) out.set(frame.data.subarray(((y + j) * FW + x) * 4, ((y + j) * FW + x + w) * 4), j * w * 4);
    return { width: w, height: h, data: out };
  };
}
function blank(w = W, h = H, rgb = [0, 0, 0]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = rgb[0]; data[i * 4 + 1] = rgb[1]; data[i * 4 + 2] = rgb[2]; data[i * 4 + 3] = 255; }
  return { width: w, height: h, data };
}
function paste(dst, src, dx, dy) {
  for (let j = 0; j < src.height; j++) {
    const y = dy + j; if (y < 0 || y >= dst.height) continue;
    const w = Math.min(src.width, dst.width - dx);
    dst.data.set(src.data.subarray(j * src.width * 4, (j * src.width + w) * 4), (y * dst.width + dx) * 4);
  }
}
const png = (p) => decodePng(fs.readFileSync(path.join(__dirname, "fixtures", p)));

const NEGATIVES = [
  ["closed1440.png", 0], ["steam08-right.png", 1860], ["steam12-left.png", 0], ["steam21-left.png", 0],
  ["steam21-mid.png", 1300], ["steam22-right.png", 1334], ["madox-centre.png", 1060]
];
function negativeFrame(name, x) {
  const f = blank();
  paste(f, png("gameplay/" + name), x, 0);
  return f;
}

// Synthetic dark gameplay-like scenes: smooth noise, blobs, vignettes, faint grid-like lines.
function synthetic(seed, kind) {
  const f = blank(W, H, [8, 8, 10]);
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const d = f.data;
  const blobs = Array.from({ length: 40 }, () => ({ x: rnd() * W, y: rnd() * H, r: 30 + rnd() * 220, v: rnd() * 70, c: rnd() }));
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    let v = 6 + 10 * Math.sin(x * 0.013 + seed) * Math.cos(y * 0.017);
    for (const b of blobs) { const dx = x - b.x, dy = y - b.y, q = (dx * dx + dy * dy) / (b.r * b.r); if (q < 1) v += b.v * (1 - q); }
    v += (rnd() - 0.5) * 14;
    const p = (y * W + x) * 4;
    if (kind === "navy") { d[p] = Math.max(0, v * 0.3); d[p + 1] = Math.max(0, v * 0.35); d[p + 2] = Math.max(0, 18 + v * 0.5); }
    else if (kind === "red") { d[p] = Math.max(0, 20 + v * 0.8); d[p + 1] = Math.max(0, v * 0.15); d[p + 2] = Math.max(0, v * 0.15); }
    else { d[p] = Math.max(0, v); d[p + 1] = Math.max(0, v * 0.9); d[p + 2] = Math.max(0, v * 0.8); }
  }
  if (kind === "lines") {
    for (let x = 0; x < W; x += 70) for (let y = 0; y < H; y++) { const p = (y * W + x) * 4; d[p] = 40; d[p + 1] = 34; d[p + 2] = 28; }
    for (let y = 0; y < H; y += 70) for (let x = 0; x < W; x++) { const p = (y * W + x) * 4; d[p] = 40; d[p + 1] = 34; d[p + 2] = 28; }
  }
  return f;
}

// The capture page's decision, mirrored: the inventory grid probe (plus the title banner once learned)
// decides whether any panel is open; nothing is scanned otherwise. Reward badges need two consecutive
// completed scans at the same position.
function pageScan(frame, refs, st, tracker) {
  const rd = reader(frame);
  const probe = V.probeInventory(rd, frame.width, frame.height, st);
  if (!probe) {
    const slow = V.analyzeFrame(rd, frame.width, frame.height, refs, st, {});
    if (!slow.panels.length) { RV.resetRewards(tracker); return { open: false, grid: [], reward: [] }; }
  }
  const g = V.analyzeFrame(rd, frame.width, frame.height, refs, st, {});
  if (!g.panels.length) { RV.resetRewards(tracker); return { open: false, grid: [], reward: [] }; }
  const r = RV.findRewardUniques(rd, frame.width, frame.height, refs, st, {});
  return { open: true, grid: g.cells, reward: RV.stableRewards(tracker, r.cells, !r.pending), raw: r.cells };
}

const fx = loadBin("reward-panels.bin");
const refs = buildRefs(fx);

for (const [name, x] of NEGATIVES) {
  test(`gameplay negative ${name}: no panel detected, 0 badges`, () => {
    const f = negativeFrame(name, x), rd = reader(f);
    assert.equal(V.probeInventory(rd, W, H, {}), false, "inventory probe fired on gameplay");
    const g = V.analyzeFrame(rd, W, H, refs, {}, {});
    assert.deepEqual(g.panels, [], "stash/inventory detector fired on gameplay");
    assert.equal(g.cells.length, 0);
    const res = pageScan(f, refs, {}, { prev: [] });
    assert.equal(res.open, false);
    assert.equal(res.grid.length + res.reward.length, 0);
    // even the ungated reward detector alone finds nothing here after the tighter acceptance
    assert.equal(RV.findRewardUniques(rd, W, H, refs, {}, {}).cells.length, 0, "reward-vision alone");
  });
}

for (const kind of ["dark", "navy", "red", "lines"]) {
  test(`synthetic dark ${kind} scene: no panel detected, 0 badges`, () => {
    for (const seed of [1, 7, 42]) {
      const f = synthetic(seed, kind), rd = reader(f);
      assert.equal(V.probeInventory(rd, W, H, {}), false);
      const res = pageScan(f, refs, {}, { prev: [] });
      assert.equal(res.open, false, `${kind} ${seed}`);
      assert.equal(res.grid.length + res.reward.length, 0, `${kind} ${seed}`);
      assert.equal(RV.findRewardUniques(rd, W, H, refs, {}, {}).cells.length, 0, `${kind} ${seed} reward-vision alone`);
    }
  });
}

function positiveFrame(name) {
  const f = blank(), fr = fx.head.frames[name];
  const src = fx.bytes(fr);
  for (let j = 0; j < fr.h; j++) f.data.set(src.subarray(j * fr.w * 4, (j + 1) * fr.w * 4), ((fr.y + j) * W + fr.x) * 4);
  paste(f, png("inventory-right.png"), 1664, 0);
  return f;
}
const near = (c, t) => Math.abs(c.x + c.w / 2 - (t.x + t.w / 2)) < 40 && Math.abs(c.y + c.h / 2 - (t.y + t.h / 2)) < 40;

test("positive scene (vendor grid + choice panel, inventory on the right): gate open, all 11 reward uniques after 2 scans", () => {
  const f = positiveFrame("scene"), st = {}, tracker = { prev: [] };
  assert.equal(V.probeInventory(reader(f), W, H, {}), true);
  const a = pageScan(f, refs, st, tracker);
  assert.equal(a.open, true);
  assert.equal(a.reward.length, 0, "first scan only arms the stability check");
  const b = pageScan(f, refs, st, tracker);
  for (const t of fx.head.truth) {
    const hit = b.reward.find((c) => near(c, t));
    assert.ok(hit, `no badge for ${t.panel} ${t.name}`);
    assert.equal(hit.ref.name, t.name);
  }
  assert.equal(b.reward.filter((c) => !fx.head.truth.some((t) => near(c, t))).length, 0, "unexpected reward badges");
});

test("positive real Madox screenshot with inventory: gate open, offered uniques after 2 scans", () => {
  const f = positiveFrame("madox"), st = {}, tracker = { prev: [] };
  assert.equal(V.probeInventory(reader(f), W, H, {}), true);
  pageScan(f, refs, st, tracker);
  const b = pageScan(f, refs, st, tracker);
  const names = b.reward.map((c) => c.ref.name);
  for (const want of ["The Black Doubt", "Crown of Thorns", "Prayers for Rain", "The Prisoner's Manacles", "Obern's Bastion", "Enfolding Dawn", "The Black Insignia", "Astramentis"]) {
    assert.ok(names.includes(want), `${want} not found; got ${names.join(", ")}`);
  }
});

test("stash + inventory fixture: gate open and grid badges unchanged", () => {
  const uf = loadBin("unique-footprints.bin");
  const rects = uf.head.rects.map((r) => ({ ...r, data: uf.bytes(r) }));
  const rd = (x, y, w, h) => {
    const out = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    for (const r of rects) {
      const x0 = Math.max(x, r.x), y0 = Math.max(y, r.y), x1 = Math.min(x + w, r.x + r.w), y1 = Math.min(y + h, r.y + r.h);
      if (x1 <= x0 || y1 <= y0) continue;
      for (let yy = y0; yy < y1; yy++) out.data.set(r.data.subarray(((yy - r.y) * r.w + (x0 - r.x)) * 4, ((yy - r.y) * r.w + (x1 - r.x)) * 4), ((yy - y) * w + (x0 - x)) * 4);
    }
    return out;
  };
  assert.equal(V.probeInventory(rd, uf.head.W, uf.head.H, {}), true);
  const g = V.analyzeFrame(rd, uf.head.W, uf.head.H, buildRefs(uf), {}, {});
  assert.ok(g.panels.some((p) => p.kind === "inventory") && g.panels.some((p) => p.kind === "stash"));
  assert.ok(g.cells.length >= 30, `grid cells ${g.cells.length}`);
});

test("stability: one-scan matches are not shown; panel gone resets the history", () => {
  const tr = { prev: [] };
  const c = { x: 100, y: 200, ref: { id: "u1" } };
  assert.equal(RV.stableRewards(tr, [c], true).length, 0);
  assert.equal(RV.stableRewards(tr, [{ ...c, x: 103 }], true).length, 1);
  assert.equal(RV.stableRewards(tr, [{ ...c, x: 400 }], true).length, 0, "moved: not stable");
  RV.resetRewards(tr);
  assert.equal(RV.stableRewards(tr, [c], true).length, 0, "after reset a match must be seen twice again");
});

test("panel closes: reward badges shown before are dropped at once, and gameplay after it shows nothing", () => {
  const f = positiveFrame("scene"), st = {}, tracker = { prev: [] };
  pageScan(f, refs, st, tracker);
  const shown = pageScan(f, refs, st, tracker);
  assert.ok(shown.reward.length >= 11);
  const gp = negativeFrame("steam21-left.png", 0);
  const after = pageScan(gp, refs, st, tracker);
  assert.equal(after.open, false);
  assert.equal(after.reward.length + after.grid.length, 0);
  assert.equal(tracker.prev.length, 0);
  // reopening needs two scans again
  assert.equal(pageScan(f, refs, st, tracker).reward.length, 0);
});

test("capture page: reward scans only while a panel is open, no timed keep, rewards dropped on close", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "dist", "badges-vision-page.js"), "utf8");
  assert.doesNotMatch(src, /REWARD_KEEP_MS/);
  assert.doesNotMatch(src, /scanRewards\(source, W, H, \[\]\)/);
  assert.match(src, /if \(!open\) dropRewards\(\);/);
  assert.match(src, /function closeAll\(\) \{[\s\S]*?dropRewards\(\);/);
  assert.match(src, /RV\.stableRewards\(reward\.tracker, cells\)/);
});
