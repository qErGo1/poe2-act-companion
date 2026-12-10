"use strict";
// Regression test for unique price badges on multi-cell gear (1.0.0).
// 0.8.6 found multi-cell footprints by looking for missing grid lines, but PoE 2 draws the grid through
// items, so helmets, boots, gloves, body armours and two-handed weapons got no badge (amulets, rings and
// belts worked). The fixture is a 2560x1440 stash + inventory frame (only the two rects the app captures)
// with 33 uniques from 1x1 to 2x4, a quarter of them on the red "cannot use" background, plus 105 unique
// icons as references (targets and same-size look-alikes) and the bundled base art as negatives.
// Run: node --test overlay/test/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const V = require("../dist/badge-vision.js");

function loadFixture() {
  const raw = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "fixtures", "unique-footprints.bin")));
  const n = raw.readUInt32LE(0);
  const head = JSON.parse(raw.subarray(4, 4 + n).toString("utf8"));
  const body = raw.subarray(4 + n);
  const bytes = (o) => new Uint8ClampedArray(body.buffer, body.byteOffset + o.off, o.len);
  return { head, bytes };
}
function loadBases() {
  const raw = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "..", "main", "services", "badge-bases.bin")));
  const n = raw.readUInt32LE(0);
  const head = JSON.parse(raw.subarray(4, 4 + n).toString("utf8"));
  const body = raw.subarray(4 + n);
  return head.items.map(([art, w, h, P, off]) => {
    const W = P * w, H = P * h, rgba = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) { rgba[i * 4] = body[off + i * 3]; rgba[i * 4 + 1] = body[off + i * 3 + 1]; rgba[i * 4 + 2] = body[off + i * 3 + 2]; rgba[i * 4 + 3] = 255; }
    return { art, w, h, icon: { width: W, height: H, data: rgba } };
  });
}
// The same ref building as dist/badges-vision-page.js.
function buildRefs(fx) {
  const refs = [];
  for (const ic of fx.head.icons) {
    const icon = { width: ic.width, height: ic.height, data: fx.bytes(ic) };
    for (const fp of V.artFootprints(ic.width, ic.height, ic.w, ic.h)) {
      const f = fp.cw > 1 || fp.ch > 1 ? V.itemRefFeatures(icon, fp.cw, fp.ch, fp) : V.refFeatures(icon, { fill: 0.96 });
      refs.push({ id: ic.id, name: ic.name, group: ic.id, kind: "unique", cw: fp.cw, ch: fp.ch, f });
    }
  }
  for (const b of loadBases()) {
    const f = b.w === 1 && b.h === 1 ? V.refFeatures(b.icon, { fill: 0.96 }) : V.itemRefFeatures(b.icon, b.w, b.h);
    refs.push({ id: "base:" + b.art, name: b.art, group: "base:" + b.art, kind: "base", cw: b.w, ch: b.h, f });
  }
  return refs;
}
function frameReader(fx) {
  const rects = fx.head.rects.map((r) => ({ ...r, data: fx.bytes(r) }));
  return (x, y, w, h) => {
    const out = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
    for (const r of rects) {
      const x0 = Math.max(x, r.x), y0 = Math.max(y, r.y), x1 = Math.min(x + w, r.x + r.w), y1 = Math.min(y + h, r.y + r.h);
      if (x1 <= x0 || y1 <= y0) continue;
      for (let yy = y0; yy < y1; yy++) {
        const s = ((yy - r.y) * r.w + (x0 - r.x)) * 4;
        out.data.set(r.data.subarray(s, s + (x1 - x0) * 4), ((yy - y) * w + (x0 - x)) * 4);
      }
    }
    return out;
  };
}

const fx = loadFixture();
const refs = buildRefs(fx);
const result = V.analyzeFrame(frameReader(fx), fx.head.W, fx.head.H, refs, {}, {});
const inside = (t) => result.cells.filter((k) => {
  const cx = k.x + k.w / 2, cy = k.y + k.h / 2;
  return cx > t.x && cx < t.x + t.w && cy > t.y && cy < t.y + t.h;
});

for (const cat of ["Helmets", "Boots", "Gloves", "BodyArmours", "TwoHandMaces", "Bows", "WarStaves", "Crossbows", "Staves", "Rings", "Amulets", "Belts"]) {
  const items = fx.head.truth.filter((t) => t.cat === cat);
  if (!items.length) continue;
  test(`${cat}: every unique gets its own badge (${items.map((t) => `${t.cw}x${t.ch}`)[0]})`, () => {
    for (const t of items) {
      const hits = inside(t);
      assert.ok(hits.some((k) => k.ref && k.ref.id === t.id), `${t.where} ${t.name} ${t.cw}x${t.ch}${t.red ? " (red)" : ""}: no badge`);
      assert.deepEqual(hits.filter((k) => k.ref && k.ref.id !== t.id).map((k) => k.ref.name), [], `${t.name}: wrong badge`);
    }
  });
}
test("nothing outside the placed uniques gets a badge", () => {
  const stray = result.cells.filter((k) => !fx.head.truth.some((t) => inside(t).includes(k)));
  assert.deepEqual(stray.map((k) => k.ref && k.ref.name), []);
});
