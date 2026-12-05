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
      if (ink < 0.1) continue;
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
      out.push({ col: c, row: r, x: Math.round(x), y: Math.round(y), w: Math.round(S), h: Math.round(S), ink, big });
    }
    return out;
  }
  // Box-filter a source rect into an N x N RGB float vector; alpha is composited over bg.
  function resample(img, sx, sy, sw, sh, N, bg) {
    const W = img.width, H = img.height, d = img.data, out = new Float32Array(N * N * 3);
    const sub = Math.max(2, Math.ceil(sw / N));
    const br = bg ? bg[0] : 0, bgc = bg ? bg[1] : 0, bb = bg ? bg[2] : 0;
    for (let oy = 0; oy < N; oy++) for (let ox = 0; ox < N; ox++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let j = 0; j < sub; j++) for (let i = 0; i < sub; i++) {
        const x = Math.floor(sx + (ox + (i + 0.5) / sub) * sw / N), y = Math.floor(sy + (oy + (j + 0.5) / sub) * sh / N);
        n++;
        if (x < 0 || y < 0 || x >= W || y >= H) { r += br; g += bgc; b += bb; continue; }
        const p = (y * W + x) * 4, a = d[p + 3] / 255;
        r += d[p] * a + br * (1 - a); g += d[p + 1] * a + bgc * (1 - a); b += d[p + 2] * a + bb * (1 - a);
      }
      const o = (oy * N + ox) * 3; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
    }
    return out;
  }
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
  // refs: [{ id, group, f: refFeatures(...) }]. Items sharing one icon share a group
  // (tiers told apart by numerals). Returns the best ref with its distance and the
  // margin to the best ref from another group.
  function matchCell(img, box, refs, opts) {
    const keep = (opts && opts.keep) || 10;
    const c12 = resample(img, box.x, box.y, box.w, box.h, COARSE, NAVY);
    const coarse = refs.map((r) => ({ r, d: dist(c12, r.f[COARSE], MASKS[COARSE]) })).sort((a, b) => a.d - b.d).slice(0, keep);
    const step = Math.max(1, Math.round(box.w / 50));
    const shifted = [];
    for (let dy = -step; dy <= step; dy += step) for (let dx = -step; dx <= step; dx += step) shifted.push(resample(img, box.x + dx, box.y + dy, box.w, box.h, FINE, NAVY));
    const fine = coarse.map((c) => {
      let d = Infinity;
      for (const f of shifted) { const v = dist(f, c.r.f[FINE], MASKS[FINE]); if (v < d) d = v; }
      return { r: c.r, d };
    }).sort((a, b) => a.d - b.d);
    const best = fine[0];
    if (!best) return null;
    const other = fine.find((c) => (c.r.group || c.r.id) !== (best.r.group || best.r.id));
    return { ref: best.r, d: best.d, margin: other ? other.d - best.d : Infinity, runnerUp: other ? other.r : null };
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
  // Cheap per-cell signature to skip matching when a slot did not change.
  function cellSignature(img, box) {
    const v = resample(img, box.x, box.y, box.w, box.h, 6, NAVY);
    let out = "";
    for (let i = 0; i < v.length; i += 3) out += String.fromCharCode(48 + ((v[i] + v[i + 1] + v[i + 2]) / 3 >> 3));
    return out;
  }
  // read(x, y, w, h) -> RGBA region of the current frame. state keeps caches between frames.
  // Returns { panels: [...], cells: [{ x, y, w, h, ref, tier, d, margin }] } in frame pixels.
  function analyzeFrame(read, W, H, refs, state) {
    const st = state || {};
    st.cache = st.cache || new Map();
    st.byGroup = st.byGroup || groupRefs(refs);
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
    for (const f of found) {
      const boxes = f.slots || gridCells(f.img, f.g).filter((c) => !c.big);
      for (const b of boxes) {
        const key = (b.x + f.rx) + "," + (b.y + f.ry) + "," + b.w;
        const sig = cellSignature(f.img, b);
        seen.add(key);
        let hit = st.cache.get(key);
        if (!hit || hit.sig !== sig) {
          const m = matchCell(f.img, b, refs);
          const tier = readTier(f.img, b);
          const dMax = f.strict ? 21 : 24, mMin = f.strict ? 5 : 3;
          let ref = m && m.d <= dMax && m.margin >= mMin ? resolveTier(m.ref, tier, st.byGroup) : null;
          hit = { sig, ref, tier, d: m ? m.d : Infinity, margin: m ? m.margin : 0 };
          st.cache.set(key, hit);
        }
        if (hit.ref) cells.push({ x: b.x + f.rx, y: b.y + f.ry, w: b.w, h: b.h, ref: hit.ref, tier: hit.tier, d: hit.d, margin: hit.margin, region: f.region || "inventory" });
      }
    }
    for (const k of [...st.cache.keys()]) if (!seen.has(k)) st.cache.delete(k);
    return { panels, cells };
  }

  const api = { captureRects, panelGeometry, analyzeFrame, groupRefs, resolveTier, cellSignature, readTier, _mask28: MASKS[FINE], resample, refFeatures, cellFeatures, matchCell, dist, isNavy, findSlots, gridScore, refineGrid, gridCells, navyFraction };
  root.poeBadgeVision = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
