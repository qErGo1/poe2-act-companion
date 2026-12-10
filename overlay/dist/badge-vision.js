(function (root) {
  "use strict";
  // Price badge vision core. Pure functions on RGBA frames: { data, width, height }.
  // No DOM, no Node APIs, so the same file runs in the capture window and in tests.

  // Occupied PoE 2 inventory/stash slots have a dark navy background.
  function isNavy(r, g, b) {
    const m = r > g ? r : g;
    return b >= 16 && b <= 70 && m <= 24 && b - m >= 11;
  }

  // Find occupied 1x1 slots inside rect {x,y,w,h}. cell = expected slot size in px.
  function findSlots(img, rect, cell) {
    const W = img.width, d = img.data;
    const x0 = Math.max(0, rect.x | 0), y0 = Math.max(0, rect.y | 0);
    const x1 = Math.min(img.width, (rect.x + rect.w) | 0), y1 = Math.min(img.height, (rect.y + rect.h) | 0);
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) return [];
    const label = new Int32Array(w * h);
    const parent = [0];
    const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    for (let y = 0; y < h; y++) {
      let p = ((y + y0) * W + x0) * 4;
      for (let x = 0; x < w; x++, p += 4) {
        if (!isNavy(d[p], d[p + 1], d[p + 2])) continue;
        const i = y * w + x;
        const up = y ? label[i - w] : 0, left = x ? label[i - 1] : 0;
        if (!up && !left) { const n = parent.length; parent.push(n); label[i] = n; }
        else if (up && left) { const a = find(up), b = find(left); label[i] = a; if (a !== b) parent[b > a ? b : a] = b > a ? a : b; }
        else label[i] = up || left;
      }
    }
    const boxes = new Map();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const l = label[y * w + x]; if (!l) continue;
      const r = find(l);
      let b = boxes.get(r);
      if (!b) { b = { x0: x, y0: y, x1: x, y1: y, n: 0 }; boxes.set(r, b); }
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y; b.n++;
    }
    // Merge fragments that sit inside one cell-sized square.
    let list = [...boxes.values()].filter((b) => b.n >= cell * 0.15).map((b) => ({ x0: b.x0 + x0, y0: b.y0 + y0, x1: b.x1 + x0, y1: b.y1 + y0, n: b.n }));
    let merged = true;
    while (merged) {
      merged = false;
      outer: for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        const ux0 = Math.min(a.x0, b.x0), uy0 = Math.min(a.y0, b.y0), ux1 = Math.max(a.x1, b.x1), uy1 = Math.max(a.y1, b.y1);
        const small = (a.x1 - a.x0 < cell * 0.92 || a.y1 - a.y0 < cell * 0.92 || b.x1 - b.x0 < cell * 0.92 || b.y1 - b.y0 < cell * 0.92);
        if (small && ux1 - ux0 <= cell * 1.02 && uy1 - uy0 <= cell * 1.02) {
          list[i] = { x0: ux0, y0: uy0, x1: ux1, y1: uy1, n: a.n + b.n }; list.splice(j, 1); merged = true; break outer;
        }
      }
    }
    const out = [];
    for (const b of list) {
      const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
      if (bw < cell * 0.86 || bh < cell * 0.86 || bw > cell * 1.08 || bh > cell * 1.08) continue;
      out.push({ x: b.x0, y: b.y0, w: bw, h: bh });
    }
    return out;
  }


  function lum(d, p) { return (d[p] * 3 + d[p + 1] * 6 + d[p + 2]) / 10; }
  // How strongly a lattice of thin grid lines shows at this geometry (higher = better).
  function gridScore(img, g) {
    const W = img.width, H = img.height, d = img.data;
    const off = Math.max(2, Math.round(g.cell * 0.12));
    let on = 0, offs = 0, n = 0;
    const step = Math.max(1, Math.round(g.cell / 10));
    for (let k = 1; k < g.cols; k++) {
      const x = Math.round(g.x + k * g.cell);
      if (x - off < 0 || x + off >= W) continue;
      for (let y = Math.round(g.y + 2); y < g.y + g.rows * g.cell - 2; y += step) {
        if (y < 0 || y >= H) continue;
        const p = (y * W + x) * 4;
        on += isLine(d[p], d[p + 1], d[p + 2]) ? 1 : 0; offs += (isLine(d[p - 8], d[p - 7], d[p - 6]) ? 0.5 : 0) + (isLine(d[p + 8], d[p + 9], d[p + 10]) ? 0.5 : 0); n++;
      }
    }
    for (let k = 1; k < g.rows; k++) {
      const y = Math.round(g.y + k * g.cell);
      if (y - off < 0 || y + off >= H) continue;
      for (let x = Math.round(g.x + 2); x < g.x + g.cols * g.cell - 2; x += step) {
        if (x < 0 || x >= W) continue;
        const p = (y * W + x) * 4;
        const q = W * 8; on += isLine(d[p], d[p + 1], d[p + 2]) ? 1 : 0; offs += (isLine(d[p - q], d[p - q + 1], d[p - q + 2]) ? 0.5 : 0) + (isLine(d[p + q], d[p + q + 1], d[p + q + 2]) ? 0.5 : 0); n++;
      }
    }
    return n ? (on - offs) / n * 100 : 0;
  }
  // Search a small window around a predicted grid for the best fit.
  function refineGrid(img, g, radius) {
    const r = radius == null ? Math.max(2, Math.round(g.cell * 0.08)) : radius;
    let best = { ...g, score: gridScore(img, g) };
    for (const ds of g.fixedCell === false ? [0, -0.01, 0.01, -0.02, 0.02] : [0]) {
      const cell = g.cell * (1 + ds);
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const c = { ...g, x: g.x + dx, y: g.y + dy, cell };
        const s = gridScore(img, c);
        if (s > best.score) best = { ...c, score: s };
      }
    }
    return best;
  }
  function navyFraction(img, x0, y0, x1, y1, step) {
    const W = img.width, d = img.data; let n = 0, t = 0;
    const stride = Math.max(1, step || 1);
    for (let y = Math.max(0, y0 | 0); y < Math.min(img.height, y1); y += stride)
      for (let x = Math.max(0, x0 | 0); x < Math.min(W, x1); x += stride) {
        const p = (y * W + x) * 4; t++; if (isNavy(d[p], d[p + 1], d[p + 2])) n++;
      }
    return t ? n / t : 0;
  }
  // Grid separators are thin brown/grey lines; slot backgrounds are navy or near black.
  function isLine(r, g, b) { return r >= 18 && r + 8 >= b && r <= 150; }
  // A grid line is a thin luminance ridge: brighter than the slot background 2-3 px away on
  // both sides. Luma survives the 4:2:0 chroma subsampling of captured video frames.
  function lumAt(img, x, y) {
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) return 0;
    const p = (y * img.width + x) * 4, d = img.data;
    return (d[p] * 3 + d[p + 1] * 6 + d[p + 2]) / 10;
  }
  function isRidge(img, x, y, vertical) {
    const c = lumAt(img, x, y);
    if (c < 16) return false;
    const a = vertical ? lumAt(img, x - 3, y) : lumAt(img, x, y - 3);
    const b = vertical ? lumAt(img, x + 3, y) : lumAt(img, x, y + 3);
    return c >= a + 7 && c >= b + 7;
  }
  function lineFraction(img, x0, y0, x1, y1) {
    const vertical = x1 - x0 < y1 - y0;
    let n = 0, t = 0;
    for (let y = Math.round(y0); y < Math.round(y1); y++) for (let x = Math.round(x0); x < Math.round(x1); x++) {
      t++; if (isRidge(img, x, y, vertical)) n++;
    }
    return t ? n / t : 0;
  }
  // Share of the cell centre covered by item art (not slot background).
  function inkFraction(img, x0, y0, x1, y1) {
    const W = img.width, d = img.data; let n = 0, t = 0;
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(img.height, Math.round(y1)); y += 2) for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, Math.round(x1)); x += 2) {
      const p = (y * W + x) * 4; t++;
      const r = d[p], g = d[p + 1], b = d[p + 2];
      if (r + g + b > 90 && !isNavy(r, g, b)) n++;
    }
    return t ? n / t : 0;
  }
  // Occupied 1x1 cells of a fitted grid. A cell is part of a bigger item (gear) when
  // the separator towards a neighbour is missing, because big items hide the grid lines.
  function gridCells(img, g) {
    const S = g.cell, out = [];
    const sepLine = (vertical, pos, a, b) => {
      let best = 0;
      for (let k = -2; k <= 2; k++) {
        const f = vertical ? lineFraction(img, pos + k, a, pos + k + 1, b) : lineFraction(img, a, pos + k, b, pos + k + 1);
        if (f > best) best = f;
      }
      return best;
    };
    for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
      const x = g.x + c * S, y = g.y + r * S;
      const ink = inkFraction(img, x + S * 0.2, y + S * 0.2, x + S * 0.8, y + S * 0.8);
      // Faint cells (ink 0.02-0.1) are kept as "weak": never matched alone, but thin item art
      // (staves, wands) can still join its footprint through them.
      if (ink < (g.minInk != null ? g.minInk : 0.1)) continue;
      // Round currency art can cover the middle of a line, so the line only has to show
      // clearly in one of three stretches (near either corner or in the middle).
      const spans = [[0.04, 0.22], [0.78, 0.96], [0.25, 0.75]];
      const side = (vertical, pos, base) => Math.max(...spans.map(([a, b]) => sepLine(vertical, pos, base + S * a, base + S * b)));
      const sep = [
        c > 0 ? side(true, x, y) : 1,
        c < g.cols - 1 ? side(true, x + S, y) : 1,
        r > 0 ? side(false, y, x) : 1,
        r < g.rows - 1 ? side(false, y + S, x) : 1
      ];
      const big = sep.some((v) => v < 0.5);
      if (g.debug) g.debug[r + "," + c] = sep.map((v) => v.toFixed(2)).join(" ") + " ink " + ink.toFixed(2);
      out.push({ col: c, row: r, x: Math.round(x), y: Math.round(y), w: Math.round(S), h: Math.round(S), ink, big, sep, weak: ink < 0.1 });
    }
    return out;
  }
  // Box-filter a source rect into an NW x NH RGB float vector; alpha is composited over bg.
  function resampleWH(img, sx, sy, sw, sh, NW, NH, bg, maxSub) {
    const W = img.width, H = img.height, d = img.data, out = new Float32Array(NW * NH * 3);
    const sub = Math.min(maxSub || 64, Math.max(2, Math.ceil(Math.max(sw / NW, sh / NH))));
    const br = bg ? bg[0] : 0, bgc = bg ? bg[1] : 0, bb = bg ? bg[2] : 0;
    for (let oy = 0; oy < NH; oy++) for (let ox = 0; ox < NW; ox++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let j = 0; j < sub; j++) for (let i = 0; i < sub; i++) {
        const x = Math.floor(sx + (ox + (i + 0.5) / sub) * sw / NW), y = Math.floor(sy + (oy + (j + 0.5) / sub) * sh / NH);
        n++;
        if (x < 0 || y < 0 || x >= W || y >= H) { r += br; g += bgc; b += bb; continue; }
        const p = (y * W + x) * 4, a = d[p + 3] / 255;
        r += d[p] * a + br * (1 - a); g += d[p + 1] * a + bgc * (1 - a); b += d[p + 2] * a + bb * (1 - a);
      }
      const o = (oy * NW + ox) * 3; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
    }
    return out;
  }
  function resample(img, sx, sy, sw, sh, N, bg) { return resampleWH(img, sx, sy, sw, sh, N, N, bg); }
  const NAVY = [3, 3, 28];
  // Pixels hidden by the stack count (top left) and tier numerals (bottom right) get no weight.
  function makeMask(N) {
    const m = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let w = 1;
      if (x < N * 0.5 && y < N * 0.36) w = 0;
      if (x >= N * 0.58 && y >= N * 0.66) w = 0;
      if (x === 0 || y === 0 || x === N - 1 || y === N - 1) w = 0;
      m[y * N + x] = w;
    }
    return m;
  }
  const COARSE = 12, FINE = 28;
  const MASKS = { [COARSE]: makeMask(COARSE), [FINE]: makeMask(FINE) };
  // Reference icon (RGBA, any size) as drawn in a cell: scaled to `fill` of the cell, centred.
  function refFeatures(icon, opts) {
    const fill = (opts && opts.fill) || 0.92;
    const out = {};
    for (const N of [COARSE, FINE]) {
      // place the icon in a virtual cell: icon spans fill*cell, offset centred
      const pad = (1 / fill - 1) / 2;
      out[N] = resample(icon, -pad * icon.width, -pad * icon.height, icon.width / fill, icon.height / fill, N, NAVY);
    }
    return out;
  }
  function cellFeatures(img, box) {
    const out = {};
    for (const N of [COARSE, FINE]) out[N] = resample(img, box.x, box.y, box.w, box.h, N, NAVY);
    return out;
  }
  // Mean absolute RGB difference. Pixels where both sides are plain slot background count
  // little, so a mostly empty gear fragment cannot match a small icon on background alone.
  function dist(a, b, mask) {
    let s = 0, wsum = 0;
    for (let i = 0, k = 0; i < mask.length; i++, k += 3) {
      const w0 = mask[i]; if (!w0) continue;
      const fa = Math.abs(a[k] - NAVY[0]) + Math.abs(a[k + 1] - NAVY[1]) + Math.abs(a[k + 2] - NAVY[2]) > 45;
      const fb = Math.abs(b[k] - NAVY[0]) + Math.abs(b[k + 1] - NAVY[1]) + Math.abs(b[k + 2] - NAVY[2]) > 45;
      const w = fa || fb ? w0 : w0 * 0.15;
      s += w * (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2]));
      wsum += w;
    }
    return wsum ? s / (wsum * 3) : Infinity;
  }
  // Hue difference on art pixels. Look-alike essences (Insulation vs Flames, Ice vs Sorcery)
  // differ mostly in hue, which the plain RGB distance under-weights.
  function chromaDist(a, b, mask) {
    let s = 0, w = 0;
    for (let i = 0, k = 0; i < mask.length; i++, k += 3) {
      if (!mask[i]) continue;
      const fa = Math.abs(a[k] - NAVY[0]) + Math.abs(a[k + 1] - NAVY[1]) + Math.abs(a[k + 2] - NAVY[2]) > 45;
      const fb = Math.abs(b[k] - NAVY[0]) + Math.abs(b[k + 1] - NAVY[1]) + Math.abs(b[k + 2] - NAVY[2]) > 45;
      if (!fa && !fb) continue;
      const la = (a[k] + a[k + 1] + a[k + 2]) / 3, lb = (b[k] + b[k + 1] + b[k + 2]) / 3;
      s += Math.abs((a[k] - la) - (b[k] - lb)) + Math.abs((a[k + 2] - la) - (b[k + 2] - lb));
      w++;
    }
    return w ? s / w : 0;
  }
  const HUE_WEIGHT = 0.3;
  // Decide whether a match is trusted. Scores and margins are in d + HUE_WEIGHT * hue units.
  //  - base art (a plain rare/magic/normal item of that base) never gets a price;
  //  - uniques need a clear win, because many items share a silhouette;
  //  - currency in special tabs (no grid) is held to a stricter margin than grid slots.
  function accept(m, strict) {
    if (!m || !m.ref) return false;
    if (m.ref.kind === "base") return false;
    if (m.ref.kind === "unique") return m.d <= 18 && m.margin >= 6;
    if (strict) return m.d <= 21 && m.margin >= 3.9;
    return (m.d <= 21 && m.margin >= 3.25) || (m.d <= 24 && m.margin >= 6.5);
  }
  // refs: [{ id, group, f: refFeatures(...) }]. Items sharing one icon share a group
  // (tiers told apart by numerals). Returns the best ref with its distance and the
  // margin to the best ref from another group.
  function matchCell(img, box, refs, opts) {
    const keep = (opts && opts.keep) || 10;
    const c12 = resample(img, box.x, box.y, box.w, box.h, COARSE, NAVY);
    const coarse = topK(c12, refs, COARSE, MASKS[COARSE], keep);
    const step = Math.max(1, Math.round(box.w / 50));
    const shifted = [];
    for (const [dx, dy] of SHIFTS) shifted.push(resample(img, box.x + dx * step, box.y + dy * step, box.w, box.h, FINE, NAVY));
    return rank(coarse, shifted, (r) => r.f[FINE], MASKS[FINE]);
  }
  const SHIFTS = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
  // Coarse pass over every ref: the masked pixel list is built once per mask, no per-ref objects.
  const maskIdx = new Map();
  function topK(v, refs, key, mask, keep) {
    let idx = maskIdx.get(mask);
    if (!idx) { const a = []; for (let i = 0; i < mask.length; i++) if (mask[i]) a.push(i * 3); idx = Int32Array.from(a); maskIdx.set(mask, idx); }
    const n = idx.length, fg = new Uint8Array(n);
    for (let j = 0; j < n; j++) { const k = idx[j]; fg[j] = Math.abs(v[k] - 3) + Math.abs(v[k + 1] - 3) + Math.abs(v[k + 2] - 28) > 45 ? 1 : 0; }
    const best = [];
    let worst = Infinity;
    for (const r of refs) {
      const b = r.f[key];
      let s = 0, w = 0;
      for (let j = 0; j < n; j++) {
        const k = idx[j];
        const wt = fg[j] || Math.abs(b[k] - 3) + Math.abs(b[k + 1] - 3) + Math.abs(b[k + 2] - 28) > 45 ? 1 : 0.15;
        s += wt * (Math.abs(v[k] - b[k]) + Math.abs(v[k + 1] - b[k + 1]) + Math.abs(v[k + 2] - b[k + 2]));
        w += wt;
      }
      const d = w ? s / (w * 3) : Infinity;
      if (best.length < keep || d < worst) {
        best.push({ r, d });
        if (best.length > keep) { best.sort((a, c) => a.d - c.d); best.length = keep; }
        worst = best.length >= keep ? Math.max(...best.map((x) => x.d)) : Infinity;
      }
    }
    return best.sort((a, c) => a.d - c.d);
  }
  // Fine distance at the best shift, re-ranked with hue; margin is against the best other group.
  function rank(coarse, shifted, feat, mask) {
    const fine = coarse.map((c) => {
      let d = Infinity, bi = 0;
      for (let i = 0; i < shifted.length; i++) { const v = dist(shifted[i], feat(c.r), mask); if (v < d) { d = v; bi = i; } }
      const hue = chromaDist(shifted[bi], feat(c.r), mask);
      return { r: c.r, d, s: d + HUE_WEIGHT * hue };
    }).sort((a, b) => a.s - b.s);
    const best = fine[0];
    if (!best) return null;
    const other = fine.find((c) => (c.r.group || c.r.id) !== (best.r.group || best.r.id));
    return { ref: best.r, d: best.d, margin: other ? other.s - best.s : Infinity, runnerUp: other ? other.r : null };
  }
  // ---- Multi-cell items (uniques) ----
  const ITEM_COARSE = 6, ITEM_FINE = 14;
  const itemMasks = new Map();
  function itemMask(NW, NH) {
    const key = NW + "x" + NH;
    let m = itemMasks.get(key);
    if (!m) {
      m = new Float32Array(NW * NH);
      for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) m[y * NW + x] = x === 0 || y === 0 || x === NW - 1 || y === NH - 1 ? 0 : 1;
      itemMasks.set(key, m);
    }
    return m;
  }
  // Item art (any w x h cells) drawn over its whole footprint. opts.artW/artH (in cells) place art that
  // is smaller than the footprint centred at native scale (Quarterstaves: 1x4 art in a 2x4 slot).
  function itemRefFeatures(icon, cw, ch, opts) {
    const fill = (opts && opts.fill) || 0.98;
    const out = { cw, ch };
    const aw = (opts && opts.artW) || cw, ah = (opts && opts.artH) || ch;
    const fw = icon.width * cw / aw, fh = icon.height * ch / ah;
    const ox = (fw - icon.width) / 2, oy = (fh - icon.height) / 2;
    for (const n of [ITEM_COARSE, ITEM_FINE]) {
      const padX = (1 / fill - 1) / 2 * fw, padY = (1 / fill - 1) / 2 * fh;
      out[n] = resampleWH(icon, -ox - padX, -oy - padY, fw / fill, fh / fill, n * cw, n * ch, NAVY);
    }
    return out;
  }
  // Footprints to try for an icon of W x H px whose trade data says w x h cells. Icons are 47 px per
  // cell; when the art is smaller than the footprint (some quarterstaves, wands, foci), the game centres
  // it, so we try the stated footprint with centred art and the art's own footprint.
  function artFootprints(W, H, w, h) {
    const aw = Math.max(1, Math.round(W / 47)), ah = Math.max(1, Math.round(H / 47));
    w = w || aw; h = h || ah;
    if (Math.abs(W / H - w / h) <= 0.12) return [{ cw: w, ch: h }];
    const out = [];
    if (aw <= w && ah <= h) out.push({ cw: w, ch: h, artW: aw, artH: ah });
    if (aw <= 4 && ah <= 4) out.push({ cw: aw, ch: ah });
    return out;
  }
  function matchItem(img, box, refs, cw, ch, opts) {
    const keep = (opts && opts.keep) || 8;
    const cNW = ITEM_COARSE * cw, cNH = ITEM_COARSE * ch, fNW = ITEM_FINE * cw, fNH = ITEM_FINE * ch;
    const cv = resampleWH(img, box.x, box.y, box.w, box.h, cNW, cNH, NAVY);
    const cm = itemMask(cNW, cNH), fm = itemMask(fNW, fNH);
    const coarse = topK(cv, refs, ITEM_COARSE, cm, keep);
    const step = Math.max(1, Math.round(box.w / cw / 50));
    const shifted = [];
    for (const [dx, dy] of SHIFTS) shifted.push(resampleWH(img, box.x + dx * step, box.y + dy * step, box.w, box.h, fNW, fNH, NAVY));
    return rank(coarse, shifted, (r) => r.f[ITEM_FINE], fm);
  }
  // ---- Multi-cell footprints ----
  // PoE 2 draws the grid lines through multi-cell items as well; they only vanish under opaque art.
  // So a footprint cannot be read from missing lines (0.8.6 assumed that, and only items with dense
  // art such as belts were found). Instead every rectangle of a known unique size over occupied slots
  // is a candidate, pruned by art that runs across its outer edge, matched, and the best
  // non-overlapping matches win.
  // Items the character cannot use sit on dark red instead of navy.
  function isRedBg(r, g, b) { return r >= 18 && r <= 90 && g <= 16 && b <= 16 && r - g >= 14; }
  function isArt(r, g, b) { return r + g + b > 90 && !isNavy(r, g, b); }
  // Per-slot state of a fitted grid: occupied slots are navy or red or carry art; empty ones are near black.
  function slotMap(img, g) {
    const S = g.cell, W = img.width, d = img.data, out = new Array(g.cols * g.rows);
    const step = Math.max(2, Math.round(S / 18));
    for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
      const x0 = g.x + c * S + S * 0.14, y0 = g.y + r * S + S * 0.14, x1 = g.x + (c + 1) * S - S * 0.14, y1 = g.y + (r + 1) * S - S * 0.14;
      // Dark art is neither navy nor bright, so a slot counts as empty only when it is mostly plain black.
      let t = 0, black = 0, red = 0, art = 0;
      for (let y = Math.max(0, Math.round(y0)); y < Math.min(img.height, y1); y += step) for (let x = Math.max(0, Math.round(x0)); x < Math.min(W, x1); x += step) {
        const p = (y * W + x) * 4, R = d[p], G = d[p + 1], B = d[p + 2]; t++;
        if (isNavy(R, G, B)) continue;
        if (isRedBg(R, G, B)) red++; else if (R + G + B > 90) art++; else if (R + G + B <= 24 && B < 16) black++;
      }
      out[r * g.cols + c] = { occ: t > 0 && black / t < 0.5, ink: t ? art / t : 0, red: t ? red / t : 0 };
    }
    return out;
  }
  // Share of a seam where art continues across it (art 3 px on both sides of the line).
  function crossing(img, vertical, pos, a, b) {
    const W = img.width, H = img.height, d = img.data; let n = 0, t = 0;
    const p0 = Math.round(pos);
    for (let k = Math.round(a); k < Math.round(b); k += 2) {
      const xa = vertical ? p0 - 3 : k, ya = vertical ? k : p0 - 3, xb = vertical ? p0 + 3 : k, yb = vertical ? k : p0 + 3;
      if (xa < 0 || ya < 0 || xb >= W || yb >= H) continue;
      t++;
      const pa = (ya * W + xa) * 4, pb = (yb * W + xb) * 4;
      if (isArt(d[pa], d[pa + 1], d[pa + 2]) && isArt(d[pb], d[pb + 1], d[pb + 2])) n++;
    }
    return t ? n / t : 0;
  }
  const EDGE_CROSS_MAX = 0.2;
  function footprintCandidates(img, g, slots, claimed, sizes) {
    const S = g.cell, out = [];
    const cut = new Map();
    // seam crossing between (c,r) and its right / lower neighbour, cached per seam
    const seam = (vertical, c, r) => {
      const k = (vertical ? "v" : "h") + c + "," + r;
      let v = cut.get(k);
      if (v == null) {
        v = vertical ? crossing(img, true, g.x + (c + 1) * S, g.y + r * S + S * 0.06, g.y + (r + 1) * S - S * 0.06)
          : crossing(img, false, g.y + (r + 1) * S, g.x + c * S + S * 0.06, g.x + (c + 1) * S - S * 0.06);
        cut.set(k, v);
      }
      return v;
    };
    for (const key of sizes) {
      const [cw, ch] = key.split("x").map(Number);
      for (let r0 = 0; r0 + ch <= g.rows; r0++) for (let c0 = 0; c0 + cw <= g.cols; c0++) {
        let ok = true, ink = 0, maxInk = 0;
        for (let j = 0; j < ch && ok; j++) for (let i = 0; i < cw; i++) {
          const ix = (r0 + j) * g.cols + c0 + i, s = slots[ix];
          if (!s.occ || claimed.has(ix)) { ok = false; break; }
          ink += s.ink; if (s.ink > maxInk) maxInk = s.ink;
        }
        if (!ok || maxInk < 0.1 || ink / (cw * ch) < 0.03) continue;
        let edge = 0;
        for (let j = 0; j < ch && edge <= EDGE_CROSS_MAX; j++) {
          if (c0 > 0) edge = Math.max(edge, seam(true, c0 - 1, r0 + j));
          if (c0 + cw < g.cols) edge = Math.max(edge, seam(true, c0 + cw - 1, r0 + j));
        }
        for (let i = 0; i < cw && edge <= EDGE_CROSS_MAX; i++) {
          if (r0 > 0) edge = Math.max(edge, seam(false, c0 + i, r0 - 1));
          if (r0 + ch < g.rows) edge = Math.max(edge, seam(false, c0 + i, r0 + ch - 1));
        }
        if (edge > EDGE_CROSS_MAX) continue;
        out.push({ col: c0, row: r0, cw, ch, x: Math.round(g.x + c0 * S), y: Math.round(g.y + r0 * S), w: Math.round(cw * S), h: Math.round(ch * S) });
      }
    }
    return out;
  }
  // Unusable items: their dark red slot colour would count as art. Matching runs on a copy where the
  // red background is turned back to navy. Returns { img, box } (the input when nothing is red).
  function navyBackground(img, box, pad) {
    const W = img.width, H = img.height, d = img.data;
    let red = 0, navy = 0, t = 0;
    for (let y = Math.max(0, box.y); y < Math.min(H, box.y + box.h); y += 3) for (let x = Math.max(0, box.x); x < Math.min(W, box.x + box.w); x += 3) {
      const p = (y * W + x) * 4; t++;
      if (isRedBg(d[p], d[p + 1], d[p + 2])) red++; else if (isNavy(d[p], d[p + 1], d[p + 2])) navy++;
    }
    if (!t || red < t * 0.04 || red <= navy) return { img, box };
    const x0 = Math.max(0, box.x - pad), y0 = Math.max(0, box.y - pad), x1 = Math.min(W, box.x + box.w + pad), y1 = Math.min(H, box.y + box.h + pad);
    const w = x1 - x0, h = y1 - y0, out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const s = ((y + y0) * W + x0) * 4;
      out.set(d.subarray(s, s + w * 4), y * w * 4);
    }
    for (let i = 0; i < out.length; i += 4) if (isRedBg(out[i], out[i + 1], out[i + 2])) { out[i] = NAVY[0]; out[i + 1] = NAVY[1]; out[i + 2] = NAVY[2]; }
    return { img: { width: w, height: h, data: out }, box: { ...box, x: box.x - x0, y: box.y - y0 } };
  }
  // A footprint match is trusted like a unique: a clear win. Base art claims the slots without a badge.
  function acceptItem(m) { return Boolean(m && m.ref && m.d <= 18 && m.margin >= 6); }
  // Split refs once per ref list: 1x1 refs (currency, 1x1 uniques and bases) and footprints by size.
  function prepareRefs(refs, st) {
    if (st.refsFor === refs) return;
    st.refsFor = refs;
    st.one = refs.filter((r) => !(r.cw > 1 || r.ch > 1));
    st.bySize = new Map();
    for (const r of refs) if (r.cw > 1 || r.ch > 1) { const k = r.cw + "x" + r.ch; if (!st.bySize.has(k)) st.bySize.set(k, []); st.bySize.get(k).push(r); }
    st.byGroup = groupRefs(st.one);
    st.content = new Map();
    st.cache = new Map();
  }

  // Tier numerals (II, III) drawn in the bottom-right corner tell Greater/Perfect
  // currency apart from the base item, which all share one icon. Returns the number
  // of upright white bars (0 when there is no clean I/II/III).
  function readTier(img, box) {
    const S = box.w, W = img.width, d = img.data;
    const x0 = Math.round(box.x + S * 0.5), x1 = Math.round(box.x + S - 1);
    const y0 = Math.round(box.y + S * 0.55), y1 = Math.round(box.y + S - 1);
    const minBar = Math.max(5, Math.round(S * 0.12));
    const cols = [];
    let stray = 0;
    for (let x = x0; x < x1; x++) {
      let n = 0;
      for (let y = y0; y < y1; y++) {
        if (x < 0 || y < 0 || x >= W || y >= img.height) continue;
        const p = (y * W + x) * 4;
        if (d[p] > 170 && d[p + 1] > 170 && d[p + 2] > 170) n++;
      }
      cols.push(n);
    }
    let runs = 0, width = 0, ok = true;
    for (let i = 0; i <= cols.length; i++) {
      const bar = i < cols.length && cols[i] >= minBar;
      if (bar) { width++; continue; }
      if (width) { runs++; if (width > Math.max(3, S * 0.08)) ok = false; width = 0; }
      if (i < cols.length && cols[i] > 2) stray += cols[i];
    }
    if (!ok || stray > minBar * 1.5 || runs > 3) return 0;
    return runs;
  }


  // ---- Frame pipeline ------------------------------------------------------
  // PoE 2 scales its UI with the screen height. Measured at 1920x1080:
  // stash grid at (16,125), inventory grid right-anchored at (W-649,590), 52.67 px cells.
  function panelGeometry(W, H) {
    const s = H / 1080, cell = 52.67 * s;
    return {
      cell,
      stash: { x: 16 * s, y: 125 * s, cell, cols: 12, rows: 12 },
      quad: { x: 16 * s, y: 125 * s, cell: cell / 2, cols: 24, rows: 24 },
      inventory: { x: W - 649 * s, y: 590 * s, cell, cols: 12, rows: 5 },
      // whole left panel, for tabs without a plain grid (currency, essence, ...)
      stashPanel: { x: 0, y: 110 * s, w: 660 * s, h: 680 * s }
    };
  }

  // The two screen areas the pipeline reads: the inventory panel (right) and the stash panel
  // (left). Even-aligned so 4:2:0 video frames can be copied without resampling.
  function captureRects(W, H) {
    const geo = panelGeometry(W, H);
    const pad = Math.ceil(geo.cell * 0.4);
    const even = (v) => Math.max(0, Math.floor(v / 2) * 2);
    const rect = (x0, y0, x1, y1) => {
      const x = even(x0), y = even(y0);
      const w = Math.min(W - x, Math.ceil((x1 - x) / 2) * 2), h = Math.min(H - y, Math.ceil((y1 - y) / 2) * 2);
      return { x, y, w: w - (w % 2), h: h - (h % 2) };
    };
    const inv = geo.inventory, st = geo.stashPanel;
    return {
      inventory: rect(inv.x - pad, inv.y - pad, W, inv.y + inv.rows * inv.cell + pad),
      stash: rect(0, st.y - pad, st.w + pad, st.y + st.h + pad)
    };
  }
  const PANEL_MIN_SCORE = 30;
  // Pick the refs that may share an icon (Greater/Perfect tiers) by the numeral we read.
  function resolveTier(ref, tier, byGroup) {
    const members = byGroup.get(ref.group) || [ref];
    if (members.length === 1) return ref;
    const want = tier === 3 ? /^Perfect /i : tier === 2 ? /^Greater /i : null;
    const pick = members.filter((m) => (want ? want.test(m.name) : !/^(Greater|Perfect|Lesser) /i.test(m.name)));
    return pick.length === 1 ? pick[0] : null;
  }
  function groupRefs(refs) {
    const byGroup = new Map();
    for (const r of refs) { const k = r.group || r.id; if (!byGroup.has(k)) byGroup.set(k, []); byGroup.get(k).push(r); }
    return byGroup;
  }
  // Content signature of a slot (8x8 RGB, 32 levels). Keys both the per-position cache and a
  // content cache that survives panel closes, so a reopened stash needs no matching at all.
  function cellSignature(img, box) {
    // 4x4 samples per block is plenty for a cache key and 5x cheaper than a full box filter.
    const v = resampleWH(img, box.x, box.y, box.w, box.h, 8, 8, NAVY, 4);
    let out = "";
    for (let i = 0; i < v.length; i++) out += String.fromCharCode(48 + (v[i] >> 3));
    return out;
  }
  const CONTENT_MAX = 4000;
  function remember(st, key, hit) {
    if (st.content.size >= CONTENT_MAX) st.content.delete(st.content.keys().next().value);
    st.content.set(key, hit);
  }
  // Fast "is the inventory open" test on a two-row band of the inventory grid (about 1/8 of it).
  // Returns the probe rect for the caller to copy, or evaluates a read() of it.
  function probeRect(W, H) {
    const geo = panelGeometry(W, H), g = geo.inventory;
    const pad = Math.ceil(geo.cell * 0.3);
    const even = (v) => Math.max(0, Math.floor(v / 2) * 2);
    const rx = even(g.x - pad), ry = even(g.y - pad);
    const rw = Math.min(W - rx, Math.ceil((g.cols * g.cell + 2 * pad + 2) / 2) * 2);
    const rh = Math.min(H - ry, Math.ceil((2 * g.cell + 2 * pad + 2) / 2) * 2);
    return { x: rx, y: ry, w: rw - (rw % 2), h: rh - (rh % 2), gx: g.x, gy: g.y, cell: g.cell, cols: g.cols };
  }
  function probeInventory(read, W, H, state) {
    const r = probeRect(W, H);
    const img = read(r.x, r.y, r.w, r.h);
    const last = state && state.inv;
    let score = 0;
    if (last) score = gridScore(img, { x: last.x - r.x, y: last.y - r.y, cell: r.cell, cols: r.cols, rows: 2 });
    if (score < PANEL_MIN_SCORE) score = Math.max(score, refineGrid(img, { x: r.gx - r.x, y: r.gy - r.y, cell: r.cell, cols: r.cols, rows: 2 }, 3).score);
    return score >= PANEL_MIN_SCORE * 0.8;
  }
  // The "INVENTORY" title banner: static UI, so a luma template taken while the panel is
  // confirmed open tells open from closed even when gear hides the top grid lines.
  function headerRect(W, H) {
    const s = H / 1080, gx = W - 649 * s;
    const even = (v) => Math.max(0, Math.floor(v / 2) * 2);
    const x = even(gx + 220 * s), y = even(55 * s);
    return { x, y, w: Math.min(W - x, even(200 * s)), h: Math.min(H - y, even(26 * s)) };
  }
  function patchSig(img) {
    const v = resampleWH(img, 0, 0, img.width, img.height, 40, 6, NAVY), out = new Float32Array(240);
    for (let i = 0; i < 240; i++) out[i] = (v[i * 3] * 3 + v[i * 3 + 1] * 6 + v[i * 3 + 2]) / 10;
    return out;
  }
  function patchDiff(a, b) {
    let s = 0;
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    return s / a.length;
  }
  // read(x, y, w, h) -> RGBA region of the current frame. state keeps caches between frames.
  // Returns { panels: [...], cells: [{ x, y, w, h, ref, tier, d, margin }] } in frame pixels.
  function analyzeFrame(read, W, H, refs, state, opts) {
    const st = state || {};
    prepareRefs(refs, st);
    const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const deadline = opts && opts.budgetMs ? now() + opts.budgetMs : Infinity;
    const geo = panelGeometry(W, H);
    const pad = Math.ceil(geo.cell * 0.15);
    const fit = (key, g) => {
      const rx = Math.max(0, Math.floor(g.x - pad)), ry = Math.max(0, Math.floor(g.y - pad));
      const rw = Math.min(W - rx, Math.ceil(g.cols * g.cell + 2 * pad)), rh = Math.min(H - ry, Math.ceil(g.rows * g.cell + 2 * pad));
      const img = read(rx, ry, rw, rh);
      let local = { ...g, x: g.x - rx, y: g.y - ry };
      const last = st[key];
      if (last) {
        const c = { ...local, x: last.x - rx, y: last.y - ry };
        const s0 = gridScore(img, c);
        // A sharp drop means the panel closed: do not spend time searching nearby.
        if (s0 >= PANEL_MIN_SCORE) local = { ...c, score: s0 };
        else if (s0 >= PANEL_MIN_SCORE * 0.4) local = refineGrid(img, local);
        else { st[key] = null; return null; }
      }
      else local = refineGrid(img, local);
      const score = local.score != null ? local.score : gridScore(img, local);
      if (score < PANEL_MIN_SCORE) { st[key] = null; return null; }
      st[key] = { x: local.x + rx, y: local.y + ry };
      return { img, rx, ry, g: local, score };
    };
    const panels = [], found = [];
    const inv = fit("inv", geo.inventory);
    if (inv) { panels.push({ kind: "inventory", score: inv.score }); found.push({ ...inv, region: "inventory" }); }
    if (inv) {
      // The stash only opens together with the inventory.
      const hadQuad = Boolean(st.quad);
      const normal = fit("stash", geo.stash);
      // Only search for a quad grid when we already had one, or when the normal grid just vanished
      // but the panel still looks like a stash (navy slots). A hard miss with no navy means closed.
      let quad = hadQuad ? fit("quad", geo.quad) : null;
      if (quad && (!normal || quad.score >= normal.score * 0.75)) { panels.push({ kind: "quad", score: quad.score }); found.push({ ...quad, region: "stash" }); }
      else if (normal) { panels.push({ kind: "stash", score: normal.score }); found.push({ ...normal, region: "stash" }); }
      else {
        const p = geo.stashPanel;
        const img = read(Math.round(p.x), Math.round(p.y), Math.round(Math.min(p.w, W)), Math.round(Math.min(p.h, H - p.y)));
        if (navyFraction(img, 0, 0, img.width, img.height, 8) >= 0.03) {
          if (!quad) quad = fit("quad", geo.quad);
          if (quad) { panels.push({ kind: "quad", score: quad.score }); found.push({ ...quad, region: "stash" }); }
          else {
            const slots = findSlots(img, { x: 0, y: 0, w: img.width, h: img.height }, geo.cell);
            if (slots.length) { panels.push({ kind: "special", slots: slots.length }); found.push({ img, rx: Math.round(p.x), ry: Math.round(p.y), slots, strict: true, region: "stash" }); }
          }
        }
      }
    } else {
      st.stash = st.quad = null;
    }
    const cells = [];
    const seen = new Set();
    let pending = 0;
    const lookup = (key, sig, run) => {
      seen.add(key);
      let hit = st.cache.get(key);
      if (hit && hit.sig === sig) return hit;
      hit = st.content.get(sig);
      if (!hit) {
        if (now() > deadline) { pending++; return null; }
        hit = run();
        hit.sig = sig;
        remember(st, sig, hit);
      }
      st.cache.set(key, hit);
      return hit;
    };
    for (const f of found) {
      let boxes = f.slots, slots = null;
      if (!boxes) {
        const all = gridCells(f.img, f.g);
        boxes = all.filter((c) => !c.big && !c.weak);
        if (st.bySize.size) slots = slotMap(f.img, f.g);
      }
      const claimed = new Set(), ones = [];
      for (const b of boxes) {
        const key = (b.x + f.rx) + "," + (b.y + f.ry) + "," + b.w;
        const sig = b.w + ":" + cellSignature(f.img, b);
        const hit = lookup(key, sig, () => {
          const n = navyBackground(f.img, b, Math.ceil(b.w * 0.1));
          const m = matchCell(n.img, n.box, st.one);
          const tier = readTier(f.img, b);
          const ref = accept(m, f.strict) ? resolveTier(m.ref, tier, st.byGroup) : null;
          return { ref, tier, d: m ? m.d : Infinity, margin: m ? m.margin : 0 };
        });
        if (hit && hit.ref) {
          if (b.col != null) claimed.add(b.row * f.g.cols + b.col);
          ones.push({ x: b.x + f.rx, y: b.y + f.ry, w: b.w, h: b.h, ref: hit.ref, tier: hit.tier, d: hit.d, margin: hit.margin, region: f.region || "inventory" });
        }
      }
      for (const c of ones) cells.push(c);
      if (!slots) continue;
      const picks = [];
      for (const it of footprintCandidates(f.img, f.g, slots, claimed, [...st.bySize.keys()])) {
        const list = st.bySize.get(it.cw + "x" + it.ch);
        const key = "i" + (it.x + f.rx) + "," + (it.y + f.ry) + "," + it.w + "," + it.h;
        const sig = it.cw + "x" + it.ch + ":" + it.w + ":" + cellSignature(f.img, it);
        const hit = lookup(key, sig, () => {
          const n = navyBackground(f.img, it, Math.ceil(f.g.cell * 0.1));
          const m = matchItem(n.img, n.box, list, it.cw, it.ch);
          return { ref: acceptItem(m) ? m.ref : null, tier: 0, d: m ? m.d : Infinity, margin: m ? m.margin : 0 };
        });
        if (hit && hit.ref) picks.push({ it, hit });
      }
      // Best matches first; on a tie the bigger footprint (a 2x4 bow beats a 2x2 piece of it).
      picks.sort((a, b) => a.hit.d - b.hit.d || b.it.cw * b.it.ch - a.it.cw * a.it.ch);
      const taken = new Set();
      for (const { it, hit } of picks) {
        const ix = [];
        for (let j = 0; j < it.ch; j++) for (let i = 0; i < it.cw; i++) ix.push((it.row + j) * f.g.cols + it.col + i);
        if (ix.some((k) => taken.has(k))) continue;
        for (const k of ix) taken.add(k);
        if (hit.ref.kind === "base") continue;
        cells.push({ x: it.x + f.rx, y: it.y + f.ry, w: it.w, h: it.h, ref: hit.ref, tier: 0, d: hit.d, margin: hit.margin, region: f.region || "inventory", item: true });
      }
    }
    for (const k of [...st.cache.keys()]) if (!seen.has(k)) st.cache.delete(k);
    return { panels, cells, pending };
  }

  const api = { slotMap, footprintCandidates, navyBackground, acceptItem, artFootprints, crossing, headerRect, patchSig, patchDiff, accept, chromaDist, itemRefFeatures, matchItem, prepareRefs, probeRect, probeInventory, resampleWH, captureRects, panelGeometry, analyzeFrame, groupRefs, resolveTier, cellSignature, readTier, _mask28: MASKS[FINE], resample, refFeatures, cellFeatures, matchCell, dist, isNavy, findSlots, gridScore, refineGrid, gridCells, navyFraction };
  root.poeBadgeVision = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
