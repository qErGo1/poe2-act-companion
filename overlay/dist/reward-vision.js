(function (root) {
  "use strict";
  // Unique badges in reward / choice panels (1.1.1): items offered as a choice, e.g. Elder Madox's
  // "Buy or Sell" unique offer (a vendor-style grid on the left) or reward panels that show single
  // items on a plain dark background, not aligned to any grid. Pure functions on RGBA frames.
  // Screen pixels only; nothing is read from the game itself.
  const V = root.poeBadgeVision || (typeof require === "function" ? require("./badge-vision.js") : null);

  // Backgrounds an offered item can sit on: slot navy, the dark red of items you cannot use, or the
  // plain dark brown/black of reward panels.
  function isBg(r, g, b) {
    if (V.isNavy(r, g, b)) return true;
    if (r >= 18 && r <= 90 && g <= 16 && b <= 16 && r - g >= 14) return true;
    return r + g + b <= 60 && Math.max(r, g, b) <= 26;
  }
  function isSlotBg(r, g, b) {
    if (V.isNavy(r, g, b)) return true;
    return r >= 18 && r <= 90 && g <= 16 && b <= 16 && r - g >= 14;
  }
  const lum = (d, p) => (d[p] * 3 + d[p + 1] * 6 + d[p + 2]) / 10;

  // Coarse art mask: a cell of the downscaled image is art when it is clearly not background.
  function artMask(img, step, bg) {
    const isB = bg || isBg;
    const W = img.width, H = img.height, d = img.data;
    const mw = Math.ceil(W / step), mh = Math.ceil(H / step);
    const m = new Uint8Array(mw * mh);
    for (let my = 0; my < mh; my++) for (let mx = 0; mx < mw; mx++) {
      let art = 0, n = 0;
      for (let y = my * step; y < Math.min(H, my * step + step); y += 2) for (let x = mx * step; x < Math.min(W, mx * step + step); x += 2) {
        const p = (y * W + x) * 4; n++;
        if (!isB(d[p], d[p + 1], d[p + 2]) && (isB !== isBg || d[p] + d[p + 1] + d[p + 2] > 70)) art++;
      }
      m[my * mw + mx] = n && art / n >= 0.34 ? 1 : 0;
    }
    return { m, mw, mh, step };
  }
  // Remove thin structures (vendor/stash grid lines, 1-2 px) from the art mask: a 3x3 erosion
  // followed by a 3x3 dilation. Item art is much thicker than a line and survives.
  function openMask(mask) {
    const { m, mw, mh } = mask;
    const er = new Uint8Array(mw * mh), op = new Uint8Array(mw * mh);
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      let ok = 1;
      for (let j = -1; j <= 1 && ok; j++) for (let i = -1; i <= 1; i++) {
        const yy = y + j, xx = x + i;
        if (yy < 0 || xx < 0 || yy >= mh || xx >= mw || !m[yy * mw + xx]) { ok = 0; break; }
      }
      er[y * mw + x] = ok;
    }
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      if (!er[y * mw + x]) continue;
      for (let j = Math.max(0, y - 1); j <= Math.min(mh - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(mw - 1, x + 1); i++) op[j * mw + i] = 1;
    }
    // keep only pixels that were art to begin with
    for (let k = 0; k < mw * mh; k++) op[k] = op[k] && m[k] ? 1 : 0;
    return { ...mask, m: op };
  }

  // Connected components (8-connected) after a small dilation so an item's separated parts join up.
  // The dilation is a square of radius `gap`, done separably (rows, then columns) with running
  // counts, and bounds come from the undilated art pixels met while flooding.
  function components(mask, gap) {
    const { m, mw, mh } = mask;
    const g = Math.max(0, gap | 0);
    const tmp = new Uint8Array(mw * mh), dil = new Uint8Array(mw * mh);
    for (let y = 0; y < mh; y++) {
      const row = y * mw; let cnt = 0;
      for (let x = 0; x <= Math.min(mw - 1, g); x++) cnt += m[row + x];
      for (let x = 0; x < mw; x++) {
        tmp[row + x] = cnt > 0 ? 1 : 0;
        const add = x + g + 1, rem = x - g;
        if (add < mw) cnt += m[row + add];
        if (rem >= 0) cnt -= m[row + rem];
      }
    }
    for (let x = 0; x < mw; x++) {
      let cnt = 0;
      for (let y = 0; y <= Math.min(mh - 1, g); y++) cnt += tmp[y * mw + x];
      for (let y = 0; y < mh; y++) {
        dil[y * mw + x] = cnt > 0 ? 1 : 0;
        const add = y + g + 1, rem = y - g;
        if (add < mh) cnt += tmp[add * mw + x];
        if (rem >= 0) cnt -= tmp[rem * mw + x];
      }
    }
    const seen = new Uint8Array(mw * mh), out = [], stack = [];
    for (let s = 0; s < mw * mh; s++) {
      if (!dil[s] || seen[s]) continue;
      let x0 = mw, y0 = mh, x1 = -1, y1 = -1, n = 0;
      stack.push(s); seen[s] = 1;
      while (stack.length) {
        const k = stack.pop(), x = k % mw, y = (k - x) / mw;
        n++;
        if (m[k]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        for (let j = Math.max(0, y - 1); j <= Math.min(mh - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(mw - 1, x + 1); i++) {
          const q = j * mw + i;
          if (dil[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
        }
      }
      if (x1 >= x0) out.push({ x0, y0, x1, y1, n });
    }
    return out;
  }

  // Tighten a coarse box to the art pixels inside it, in frame pixels.
  function tighten(img, box, bg) {
    const W = img.width, d = img.data;
    const isB = bg || isBg;
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (let y = Math.max(0, box.y); y < Math.min(img.height, box.y + box.h); y++) for (let x = Math.max(0, box.x); x < Math.min(W, box.x + box.w); x++) {
      const p = (y * W + x) * 4;
      if (isB(d[p], d[p + 1], d[p + 2]) || (isB === isBg && d[p] + d[p + 1] + d[p + 2] <= 70)) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  // Candidate boxes for one art blob: the art itself, fitted into each footprint whose aspect it matches.
  function candidatesFor(art, cell) {
    const out = [];
    const sizes = [[1, 1], [1, 2], [1, 3], [2, 1], [2, 2], [2, 3], [2, 4]];
    for (const [cw, ch] of sizes) {
      const unit = Math.max(art.w / cw, art.h / ch);           // px per cell if the art fills the footprint
      if (unit < cell * 0.42 || unit > cell * 1.12) continue;
      // the art may be smaller than its footprint: centre it in a footprint of the panel's cell size
      const tries = [{ w: cw * unit / 0.98, h: ch * unit / 0.98 }];
      if (Math.abs(unit - cell) > cell * 0.06) tries.push({ w: cw * cell / 0.98, h: ch * cell / 0.98 });
      for (const t of tries) out.push({ cw, ch, x: art.x + art.w / 2 - t.w / 2, y: art.y + art.h / 2 - t.h / 2, w: t.w, h: t.h });
    }
    return out;
  }

  function acceptReward(m, cw, ch) {
    if (!(m && m.ref && m.ref.kind === "unique")) return false;
    // 1x1 uniques (rings, amulets) look alike at a glance: keep the stricter rule for them.
    if (cw === 1 && ch === 1) return m.d <= 19.5 && m.margin >= 12;
    // 1.1.2: the "d <= 19 && margin >= 7" branch let dark gameplay textures through as weak
    // "Darkness Enthroned" matches (margin 7.0-8.5). Every true reward match on the fixtures and the
    // real Madox screenshot has margin >= 11.9, so a margin of at least 10 is required.
    return (m.d <= 19 && m.margin >= 10) || (m.d <= 24.5 && m.margin >= 10);
  }

  // 1.1.2 temporal stability: a reward badge is shown only when the same item was matched at the
  // same position on the previous completed scan too. tracker = { prev: [...] } kept by the caller.
  // Every scan counts, budgeted or not: a budgeted scan returns every candidate matched so far
  // (cached matches included), so a real item seen on one scan is seen again on the next.
  function stableRewards(tracker, cells) {
    const prev = tracker.prev || [];
    const same = (a, b) => a.ref && b.ref && a.ref.id === b.ref.id && Math.abs(a.x - b.x) < 8 && Math.abs(a.y - b.y) < 8;
    const out = cells.filter((c) => prev.some((p) => same(p, c)));
    tracker.prev = cells.map((c) => ({ x: c.x, y: c.y, ref: c.ref }));
    return out;
  }
  function resetRewards(tracker) { tracker.prev = []; }

  // Coarse panel-background map (dark, or slot navy / unusable red) at 1/ds, with an integral image for fast rectangle sums.
  function darkMap(img, ds) {
    const W = img.width, H = img.height, d = img.data;
    const w = Math.floor(W / ds), h = Math.floor(H / ds);
    const I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let n = 0, dk = 0;
      for (let j = 0; j < ds; j += 2) for (let i = 0; i < ds; i += 2) {
        const p = ((y * ds + j) * W + x * ds + i) * 4; n++;
        if (Math.max(d[p], d[p + 1], d[p + 2]) <= 30 || isBg(d[p], d[p + 1], d[p + 2])) dk++;
      }
      I[(y + 1) * (w + 1) + x + 1] = dk / n + I[y * (w + 1) + x + 1] + I[(y + 1) * (w + 1) + x] - I[y * (w + 1) + x];
    }
    const frac = (x0, y0, x1, y1) => {
      x0 = Math.max(0, Math.floor(x0 / ds)); y0 = Math.max(0, Math.floor(y0 / ds));
      x1 = Math.min(w, Math.ceil(x1 / ds)); y1 = Math.min(h, Math.ceil(y1 / ds));
      if (x1 <= x0 || y1 <= y0) return 0;
      return (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    };
    return { frac, w, h, ds };
  }

  // Panels: areas where a ~6x9-cell window is mostly dark. Returns merged rectangles in frame pixels,
  // minus the excluded rectangles (inventory / stash, handled by the grid pipeline).
  function findPanels(dm, W, H, cell, exclude) {
    const ww = cell * 6, wh = cell * 8, stride = cell;
    const hits = [];
    for (let y = 0; y + wh <= H; y += stride) for (let x = 0; x + ww <= W; x += stride) {
      if (dm.frac(x, y, x + ww, y + wh) >= 0.72) hits.push({ x, y, w: ww, h: wh });
    }
    // union overlapping hits
    const rects = [];
    for (const hgt of hits) {
      let cur = { x0: hgt.x, y0: hgt.y, x1: hgt.x + hgt.w, y1: hgt.y + hgt.h };
      let merged = true;
      while (merged) {
        merged = false;
        for (let i = 0; i < rects.length; i++) {
          const r = rects[i];
          if (cur.x0 <= r.x1 && r.x0 <= cur.x1 && cur.y0 <= r.y1 && r.y0 <= cur.y1) {
            cur = { x0: Math.min(cur.x0, r.x0), y0: Math.min(cur.y0, r.y0), x1: Math.max(cur.x1, r.x1), y1: Math.max(cur.y1, r.y1) };
            rects.splice(i, 1); merged = true; break;
          }
        }
      }
      rects.push(cur);
    }
    return rects.map((r) => ({ x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0 })).filter((r) => !(exclude || []).some((e) => overlapFrac(r, e) > 0.6));
  }
  function overlapFrac(a, b) {
    const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
    if (x1 <= x0 || y1 <= y0) return 0;
    return ((x1 - x0) * (y1 - y0)) / (a.w * a.h);
  }
  const insideAny = (cx, cy, rects) => (rects || []).some((e) => cx >= e.x && cx <= e.x + e.w && cy >= e.y && cy <= e.y + e.h);

  // Vendor-style grids (Elder Madox "Buy or Sell"): occupied slots are navy, or dark red when the
  // item cannot be used, separated by near-black lines. Returns slot rectangles (frame px, relative
  // to img) by labelling connected slot-background pixels and cutting multi-slot runs on a lattice.
  function slotBackgroundCells(img, cell) {
    const W = img.width, H = img.height, d = img.data;
    const lab = new Int32Array(W * H).fill(-1), stack = [];
    const comps = [];
    for (let s0 = 0; s0 < W * H; s0++) {
      if (lab[s0] >= 0) continue;
      const p0 = s0 * 4;
      if (!isSlotBg(d[p0], d[p0 + 1], d[p0 + 2])) { lab[s0] = -2; continue; }
      let x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0;
      stack.push(s0); lab[s0] = comps.length;
      while (stack.length) {
        const k = stack.pop(), x = k % W, y = (k - x) / W;
        n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let j = Math.max(0, y - 1); j <= Math.min(H - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(W - 1, x + 1); i++) {
          const q = j * W + i;
          if (lab[q] !== -1) continue;
          const p = q * 4;
          if (isSlotBg(d[p], d[p + 1], d[p + 2])) { lab[q] = comps.length; stack.push(q); } else lab[q] = -2;
        }
      }
      comps.push({ x0, y0, x1, y1, n });
    }
    const slots = [], partial = [];
    for (const c of comps) {
      const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
      if (w < cell * 0.2 || h < cell * 0.2 || c.n < cell * cell * 0.04) continue;
      const nx = Math.max(1, Math.round(w / cell)), ny = Math.max(1, Math.round(h / cell));
      if (Math.abs(w / nx - cell) <= cell * 0.14 && Math.abs(h / ny - cell) <= cell * 0.14) {
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) slots.push({ x: c.x0 + (i * w) / nx, y: c.y0 + (j * h) / ny, w: w / nx, h: h / ny });
      } else if (w <= cell * 1.14 && h <= cell * 1.14) partial.push(c);
    }
    // Slot backgrounds cut into pieces by the item art: put each piece on the lattice of full slots.
    if (slots.length >= 2 && partial.length) {
      const pitch = median(slots.map((s) => Math.max(s.w, s.h)));
      const cluster = (vals) => {
        const out = [];
        for (const v of vals.slice().sort((a, b) => a - b)) { const c = out.find((o) => Math.abs(o - v) < pitch * 0.3); if (c === undefined) out.push(v); }
        return out;
      };
      const xs = cluster(slots.map((s) => s.x)), ys = cluster(slots.map((s) => s.y));
      const snap = (arr, v, size) => {
        // the lattice cell whose span contains the piece's centre
        const c = v + size / 2;
        for (const a of arr) if (c >= a - pitch * 0.05 && c <= a + pitch * 1.02) return a;
        return null;
      };
      const have = new Set(slots.map((s) => Math.round(s.x) + "," + Math.round(s.y)));
      for (const c of partial) {
        const w = c.x1 - c.x0 + 1, h = c.y1 - c.y0 + 1;
        const sx = snap(xs, c.x0, w), sy = snap(ys, c.y0, h);
        if (sx === null || sy === null) continue;
        const k = Math.round(sx) + "," + Math.round(sy);
        if (have.has(k)) continue;
        have.add(k);
        slots.push({ x: sx, y: sy, w: pitch, h: pitch });
      }
    }
    return slots;
  }
  // Cells whose art covers the slot background (little navy/red left) are still occupied: inside a
  // lattice cell found from the visible slots, art is brighter than an empty slot's dark pattern.
  function fillLatticeCells(img, slots, pitch) {
    if (slots.length < 3) return slots;
    const W = img.width, H = img.height, d = img.data;
    const cl = (vals) => { const out = []; for (const v of vals.slice().sort((a, b) => a - b)) if (!out.some((o) => Math.abs(o - v) < pitch * 0.3)) out.push(v); return out; };
    const extend = (lines) => {
      if (lines.length < 2) return lines;
      const out = lines.slice();
      const lo = Math.min(...lines), hi = Math.max(...lines);
      for (let v = lo - pitch; v >= 0; v -= pitch) out.push(v);
      for (let v = hi + pitch; v + pitch <= W + pitch && v < W; v += pitch) out.push(v);
      // gaps inside the lattice (rows/columns whose slots were all missed)
      const sorted = lines.slice().sort((a, b) => a - b);
      for (let k = 1; k < sorted.length; k++) {
        const gap = sorted[k] - sorted[k - 1], n = Math.round(gap / pitch);
        if (n >= 2 && Math.abs(gap - n * pitch) < pitch * 0.15) for (let j = 1; j < n; j++) out.push(sorted[k - 1] + (j * gap) / n);
      }
      return out.sort((a, b) => a - b);
    };
    const xs = extend(cl(slots.map((s) => s.x))), ys = extend(cl(slots.map((s) => s.y)));
    const has = (x, y) => slots.some((s) => Math.abs(s.x - x) < pitch * 0.3 && Math.abs(s.y - y) < pitch * 0.3);
    const out = slots.slice();
    for (const y of ys) for (const x of xs) {
      if (has(x, y) || x < 0 || y < 0 || x + pitch > W || y + pitch > H) continue;
      let bright = 0, n = 0, slotbg = 0;
      const m = pitch * 0.12;
      for (let j = Math.round(y + m); j < y + pitch - m; j += 2) for (let i = Math.round(x + m); i < x + pitch - m; i += 2) {
        const p = (j * W + i) * 4; n++;
        if (d[p] + d[p + 1] + d[p + 2] > 60) bright++;
        if (isSlotBg(d[p], d[p + 1], d[p + 2])) slotbg++;
      }
      if (n && (bright / n >= 0.12 || slotbg / n >= 0.1)) out.push({ x, y, w: pitch, h: pitch });
    }
    return out;
  }

  const median = (a) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
  // Group slots into lattices (same pitch, aligned origins) and return item rectangles to match.
  function slotGridItems(slots, cell) {
    if (slots.length < 2) return [];
    const pitch = median(slots.map((s) => Math.max(s.w, s.h))) || cell;
    // lattice lines: cluster slot left/top edges
    const cluster = (vals) => {
      const out = [];
      for (const v of vals.slice().sort((a, b) => a - b)) {
        const c = out.find((o) => Math.abs(o.v - v) < pitch * 0.3);
        if (c) { c.v = (c.v * c.n + v) / (c.n + 1); c.n++; } else out.push({ v, n: 1 });
      }
      return out.map((o) => o.v);
    };
    const xs = cluster(slots.map((s) => s.x)), ys = cluster(slots.map((s) => s.y));
    const idx = (arr, v) => { let bi = 0; for (let i = 1; i < arr.length; i++) if (Math.abs(arr[i] - v) < Math.abs(arr[bi] - v)) bi = i; return bi; };
    const occ = new Map();
    for (const s of slots) occ.set(idx(xs, s.x) + "," + idx(ys, s.y), s);
    const items = [];
    const sizes = [[1, 1], [1, 2], [1, 3], [2, 1], [2, 2], [2, 3], [2, 4]];
    for (const [key] of occ) {
      const [c, r] = key.split(",").map(Number);
      for (const [cw, ch] of sizes) {
        let ok = true;
        for (let j = 0; j < ch && ok; j++) for (let i = 0; i < cw; i++) if (!occ.has((c + i) + "," + (r + j))) { ok = false; break; }
        if (!ok) continue;
        // lattice neighbours must be one pitch apart (no gaps inside the item)
        if (cw > 1 && Math.abs(xs[c + cw - 1] - xs[c] - (cw - 1) * pitch) > pitch * 0.25) continue;
        if (ch > 1 && Math.abs(ys[r + ch - 1] - ys[r] - (ch - 1) * pitch) > pitch * 0.25) continue;
        const x = xs[c], y = ys[r];
        items.push({ x: x - pitch * 0.01, y: y - pitch * 0.01, w: cw * pitch, h: ch * pitch, cw, ch, c, r, key });
      }
    }
    return items;
  }

  // Match cache: a reward panel is static while open, so each candidate box is matched once per
  // content signature. Over budget, unmatched candidates are left for the next scan (pending).
  const PENDING = {};
  function cachedMatch(st, img, box, rx, ry, cw, ch, list, _deadline, pend) {
    let deadline = pend.deadline;
    if (!st.rewardCache) st.rewardCache = new Map();
    const sg = V.cellSignature(img, box);
    const sig = cw + "x" + ch + ":" + sg + ":" + box.w + "x" + box.h;
    const key = (box.x + rx) + "," + (box.y + ry) + "," + cw + "x" + ch;
    const hit = st.rewardCache.get(key);
    if (hit && hit.sig === sig) return hit.m;
    if (deadline !== Infinity && !pend.started) { pend.started = Date.now(); deadline = pend.deadline = pend.started + pend.budget; }
    if (Date.now() > deadline) { pend.n++; return PENDING; }
    const m = cw === 1 && ch === 1 ? V.matchCell(img, box, list) : V.matchItem(img, box, list, cw, ch);
    const slim = m && m.ref ? { ref: m.ref, d: m.d, margin: m.margin } : null;
    if (st.rewardCache.size > 6000) st.rewardCache.clear();
    st.rewardCache.set(key, { sig, m: slim });
    return slim;
  }

  // read(x, y, w, h) -> RGBA of that frame rect. opts: { exclude: [rects] }.
  // Returns { panels, cells: [{x, y, w, h, ref, d, margin, cw, ch, region: "reward"}] }.
  function findRewardUniques(read, W, H, refs, st, opts) {
    const o = opts || {};
    V.prepareRefs(refs, st);
    if (st.rewardFor !== refs) {
      st.rewardFor = refs;
      st.rewardBySize = new Map();
      for (const r of refs) if (r.kind === "unique") { const k = r.cw + "x" + r.ch; if (!st.rewardBySize.has(k)) st.rewardBySize.set(k, []); st.rewardBySize.get(k).push(r); }
    }
    const s = H / 1440, cell = 70.23 * s;
    const full = read(0, 0, W, H);
    const dm = darkMap(full, Math.max(2, Math.round(4 * s)));
    const panels = findPanels(dm, W, H, cell, o.exclude);
    const step = Math.max(2, Math.round(3 * s));
    const found = [];
    // The matching budget counts from the first candidate that is not cached, so lookups never use it up.
    const pend = { n: 0, budget: o.budgetMs || 0, started: 0 };
    pend.deadline = o.budgetMs ? 0 : Infinity;
    for (const p of panels) {
      const pad = Math.round(cell * 0.5);
      const rx = Math.max(0, p.x - pad), ry = Math.max(0, p.y - pad);
      const img = (rx === 0 && ry === 0 && p.w + 2 * pad >= W && p.h + 2 * pad >= H) ? full : read(rx, ry, Math.min(W - rx, p.w + 2 * pad), Math.min(H - ry, p.h + 2 * pad));
      // Vendor-style slot grid: match each occupied rectangle of a known unique size.
      {
        const slots0 = slotBackgroundCells(img, cell);
        const slots = fillLatticeCells(img, slots0, slots0.length >= 2 ? median(slots0.map((s) => Math.max(s.w, s.h))) : cell);
        const items = slotGridItems(slots, cell);
        for (const it of items) {
          const box = { x: Math.round(it.x), y: Math.round(it.y), w: Math.round(it.w), h: Math.round(it.h) };
          if (insideAny(box.x + rx + box.w / 2, box.y + ry + box.h / 2, o.exclude)) continue;
          const list = st.rewardBySize.get(it.cw + "x" + it.ch);
          if (!list || !list.length) continue;
          const m = cachedMatch(st, img, box, rx, ry, it.cw, it.ch, list, null, pend);
          if (m === PENDING) continue;
          if (o.debug) o.debug.push({ grid: true, runner: m && m.second ? m.second.name : undefined, box: { ...box, x: box.x + rx, y: box.y + ry }, cw: it.cw, ch: it.ch, name: m && m.ref ? m.ref.name : null, d: m ? m.d : -1, margin: m ? m.margin : -1 });
          if (!acceptReward(m, it.cw, it.ch)) continue;
          // prefer the footprint that explains the slots best: handled by non-overlap choice below
          found.push({ ...box, x: box.x + rx, y: box.y + ry, ref: m.ref, d: m.d, margin: m.margin, cw: it.cw, ch: it.ch, score: m.d - m.margin * 0.25, grid: true, slots: it.cw * it.ch });
        }
      }
      // Two background models: plain dark panels (dark = background) and vendor-style slot grids
      // (navy / red slots; dark pixels there are item art, empty slots are plain dark).
      for (const bg of [isBg, isSlotBg]) {
      // thin grid lines only matter on slot grids; opening would erase thin art (bowstrings) on dark panels
      const raw = artMask(img, step, bg);
      const mask = bg === isSlotBg ? openMask(raw) : raw;
      const blobs = components(mask, Math.max(1, Math.round(cell * 0.12 / step)));
      for (const b of blobs) {
        const bw = (b.x1 - b.x0 + 1) * step, bh = (b.y1 - b.y0 + 1) * step;
        if (bw < cell * 0.3 || bh < cell * 0.3 || bw > cell * 2.3 || bh > cell * 4.3) continue;
        const art = tighten(img, { x: b.x0 * step - step, y: b.y0 * step - step, w: bw + 2 * step, h: bh + 2 * step }, bg);
        if (!art) continue;
        if (insideAny(art.x + rx + art.w / 2, art.y + ry + art.h / 2, o.exclude)) continue;
        let best = null;
        for (const c of candidatesFor(art, cell)) {
          const list = st.rewardBySize.get(c.cw + "x" + c.ch);
          if (!list || !list.length) continue;
          const box = { x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h) };
          const m = cachedMatch(st, img, box, rx, ry, c.cw, c.ch, list, null, pend);
          if (m === PENDING) continue;
          if (o.debug && m && m.ref) o.debug.push({ art: { x: art.x + rx, y: art.y + ry, w: art.w, h: art.h }, cw: c.cw, ch: c.ch, box, name: m.ref.name, d: m.d, margin: m.margin });
          if (!acceptReward(m, c.cw, c.ch)) continue;
          const score = m.d - m.margin * 0.25;
          if (!best || score < best.score) best = { ...box, ref: m.ref, d: m.d, margin: m.margin, cw: c.cw, ch: c.ch, score };
        }
        if (best) found.push({ ...best, x: best.x + rx, y: best.y + ry, region: "reward" });
      }
      }
    }
    // the same item can be found from two overlapping panel rects
    const cells = [];
    // grid candidates: a bigger footprint wins over its parts when it matched well
    const order = found.sort((a, b) => (b.slots || 0) - (a.slots || 0) || a.score - b.score);
    for (const f of order) {
      if (cells.some((c) => overlapFrac(f, c) > 0.3 || overlapFrac(c, f) > 0.3)) continue;
      cells.push(f);
    }
    return { panels, cells, pending: pend.n };
  }

  const api = { stableRewards, resetRewards, findRewardUniques, findPanels, darkMap, isBg, artMask, components, tighten, candidatesFor, openMask, isSlotBg, slotBackgroundCells, slotGridItems, fillLatticeCells };
  root.poeRewardVision = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
