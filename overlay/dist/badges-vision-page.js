(() => {
  "use strict";
  // Hidden window: read-only capture of the game's screen at 15 fps. Idle frames only run a tiny probe
  // (a two-row band of the inventory grid); full matching runs when a panel is open.
  // Frames stay in memory; nothing is stored or sent anywhere (except opt-in debug captures of
  // detected panels, enabled only by a flag file in the app's data folder).
  const api = window.poeBadges;
  const V = window.poeBadgeVision;
  const fmt = window.poePriceFormat;
  const FRAME_MS = 66, GRACE_MS = 200;
  // While a panel stays open: full analysis every 3rd frame (about 5 fps), or every frame while
  // some slots still wait for matching; the probe still checks every frame, so closing hides at once.
  const FULL_EVERY = 3, MATCH_BUDGET_MS = 45;
  const periodMs = FRAME_MS;
  let track = null;
  let open = false, sinceFull = 0, pending = 0, backoff = 0;
  const timing = { probe: 0, full: 0 };
  let info = null, refs = [], rates = null;
  const prices = new Map();
  const state = {};
  let lastGrid = null;
  let frames = 0, lastBeat = 0, lastSent = "", lastTag = "", path = "", pixelPath = "";

  function fail(message) { api.send("badges:error", String(message && message.message ? message.message : message)); }

  // WebP icons (poe.ninja, Conquerors of Wraeclast on) arrive as bytes: decode them here, in the renderer.
  async function decodeWebp(bytes) {
    const bmp = await createImageBitmap(new Blob([bytes], { type: "image/webp" }));
    const canvas = new OffscreenCanvas(bmp.width, bmp.height);
    const g = canvas.getContext("2d", { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    const data = g.getImageData(0, 0, bmp.width, bmp.height);
    const out = { width: bmp.width, height: bmp.height, rgba: new Uint8Array(data.data.buffer) };
    bmp.close();
    return out;
  }
  async function decodeRefs(list) {
    const out = [];
    for (const r of list) {
      if (!r.webp) { out.push(r); continue; }
      try { out.push({ ...r, ...(await decodeWebp(r.webp)), webp: null }); } catch { /* skip an icon that will not decode */ }
    }
    return out;
  }

  function buildRefs(list) {
    const out = [];
    for (const r of list) {
      const px = r.rgba;
      const icon = { width: r.width, height: r.height, data: new Uint8ClampedArray(px.buffer, px.byteOffset, px.byteLength) };
      const cw = r.cw || 1, ch = r.ch || 1;
      // Unique art smaller than its slot is tried centred in the slot and at its own size.
      const fps = r.kind === "unique" ? V.artFootprints(r.width, r.height, cw, ch) : [{ cw, ch }];
      for (const fp of fps) {
        const f = fp.cw > 1 || fp.ch > 1 ? V.itemRefFeatures(icon, fp.cw, fp.ch, fp) : V.refFeatures(icon, { fill: 0.96 });
        out.push({ id: r.id, name: r.name, group: r.group, kind: r.kind || "cur", cw: fp.cw, ch: fp.ch, f });
      }
      if (r.kind !== "base") prices.set(r.id, { divine: r.divine, approx: Boolean(r.approx), more: Boolean(r.more) });
    }
    return out;
  }

  // ---- pixels: copy only the two panel areas out of each frame into reused buffers ----
  const buffers = new Map();
  function buffer(key, size, Kind) {
    let b = buffers.get(key);
    if (!b || b.length !== size) { b = new Kind(size); buffers.set(key, b); }
    return b;
  }
  const RGB_FORMATS = new Set(["RGBA", "RGBX", "BGRA", "BGRX"]);
  function yuvCoefficients(colorSpace) {
    const matrix = colorSpace && colorSpace.matrix;
    const full = Boolean(colorSpace && colorSpace.fullRange);
    const m709 = matrix === "bt709";
    return {
      ys: full ? 1 : 255 / 219, yo: full ? 0 : 16, cs: full ? 1 : 255 / 224,
      rv: m709 ? 1.5748 : 1.402, gu: m709 ? 0.1873 : 0.344136, gv: m709 ? 0.4681 : 0.714136, bu: m709 ? 1.8556 : 1.772
    };
  }
  function yuvToRgba(out, w, h, Y, U, V2, uvStride, uvStep, k) {
    for (let y = 0; y < h; y++) {
      const crow = (y >> 1) * uvStride;
      for (let x = 0; x < w; x++) {
        const yy = (Y[y * w + x] - k.yo) * k.ys;
        const ci = crow + (x >> 1) * uvStep;
        const u = (U[ci] - 128) * k.cs, v = (V2[ci] - 128) * k.cs;
        const o = (y * w + x) * 4;
        out[o] = yy + k.rv * v;
        out[o + 1] = yy - k.gu * u - k.gv * v;
        out[o + 2] = yy + k.bu * u;
        out[o + 3] = 255;
      }
    }
  }
  async function copyRect(frame, key, r) {
    const format = frame.format;
    const rgba = buffer(key + ":rgba", r.w * r.h * 4, Uint8ClampedArray);
    const rect = { x: r.x, y: r.y, width: r.w, height: r.h };
    if (RGB_FORMATS.has(format)) {
      await frame.copyTo(rgba, { rect, layout: [{ offset: 0, stride: r.w * 4 }] });
      const bgr = format[0] === "B", opaque = format[3] === "X";
      if (bgr || opaque) for (let i = 0; i < rgba.length; i += 4) {
        if (bgr) { const t = rgba[i]; rgba[i] = rgba[i + 2]; rgba[i + 2] = t; }
        if (opaque) rgba[i + 3] = 255;
      }
    } else if (format === "I420" || format === "NV12") {
      const ySize = r.w * r.h, cw = r.w / 2, ch = r.h / 2;
      const raw = buffer(key + ":raw", ySize + cw * ch * 2, Uint8Array);
      const layout = format === "I420"
        ? [{ offset: 0, stride: r.w }, { offset: ySize, stride: cw }, { offset: ySize + cw * ch, stride: cw }]
        : [{ offset: 0, stride: r.w }, { offset: ySize, stride: r.w }];
      await frame.copyTo(raw, { rect, layout });
      const k = yuvCoefficients(frame.colorSpace);
      const Y = raw.subarray(0, ySize);
      if (format === "I420") yuvToRgba(rgba, r.w, r.h, Y, raw.subarray(ySize), raw.subarray(ySize + cw * ch), cw, 1, k);
      else yuvToRgba(rgba, r.w, r.h, Y, raw.subarray(ySize), raw.subarray(ySize + 1), r.w, 2, k);
    } else {
      return null;
    }
    return { x: r.x, y: r.y, width: r.w, height: r.h, data: rgba };
  }
  let fullCanvas = null;
  function canvasRects(source, W, H, rects) {
    if (!fullCanvas || fullCanvas.width !== W || fullCanvas.height !== H) {
      const canvas = new OffscreenCanvas(W, H);
      fullCanvas = { width: W, height: H, ctx: canvas.getContext("2d", { willReadFrequently: true }) };
    }
    fullCanvas.ctx.drawImage(source, 0, 0, W, H);
    return rects.map((r) => { const d = fullCanvas.ctx.getImageData(r.x, r.y, r.w, r.h); return { x: r.x, y: r.y, width: r.w, height: r.h, data: d.data }; });
  }
  // Serve analysis reads from the copied panel areas.
  function reader(areas) {
    return (x, y, w, h) => {
      const a = areas.find((s) => s && x >= s.x && y >= s.y && x + w <= s.x + s.width && y + h <= s.y + s.height);
      const out = buffer("read:" + w + "x" + h, w * h * 4, Uint8ClampedArray);
      if (!a) { out.fill(0); return { width: w, height: h, data: out }; }
      for (let j = 0; j < h; j++) {
        const from = ((y - a.y + j) * a.width + (x - a.x)) * 4;
        out.set(a.data.subarray(from, from + w * 4), j * w * 4);
      }
      return { width: w, height: h, data: out };
    };
  }

  async function grabAreas(source, W, H, withStash) {
    const r = V.captureRects(W, H);
    const wanted = withStash ? [r.inventory, r.stash] : [r.inventory];
    if (typeof VideoFrame === "function" && source instanceof VideoFrame && pixelPath !== "canvas") {
      try {
        const out = [];
        for (let i = 0; i < wanted.length; i++) out.push(await copyRect(source, i ? "stash" : "inv", wanted[i]));
        if (out.every(Boolean)) { pixelPath = "copy-" + source.format; return out; }
      } catch { /* fall back to the canvas */ }
      pixelPath = "canvas";
    }
    if (!pixelPath) pixelPath = "canvas";
    return canvasRects(source, W, H, wanted);
  }

  async function saveDebug(areas, tag, result) {
    try {
      // Only the panel areas, and only when a panel was found.
      for (const a of areas) {
        if (!a) continue;
        const canvas = new OffscreenCanvas(a.width, a.height);
        canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(a.data), a.width, a.height), 0, 0);
        const blob = await canvas.convertToBlob({ type: "image/png" });
        api.send("badges:debug-frame", { png: new Uint8Array(await blob.arrayBuffer()), tag: tag + "-" + a.x + "-" + a.y });
      }
      api.send("badges:debug-frame", { png: new Uint8Array(0), tag, json: JSON.stringify({ frame: [info.width, info.height], panels: result.panels, cells: result.cells.map((c) => ({ x: c.x, y: c.y, w: c.w, id: c.ref.id, tier: c.tier, d: +c.d.toFixed(2), m: +c.margin.toFixed(2) })) }) });
    } catch { /* debug only */ }
  }

  // Keep a short-lived copy of a match only while its panel is still open, so a single
  // bad frame does not flicker a badge. A closed panel drops its badges on that frame.
  function publishCells(result) {
    const now = performance.now();
    state.held = state.held || new Map();
    const open = new Set();
    for (const p of result.panels || []) open.add(p.kind === "inventory" ? "inventory" : p.kind === "reward" ? "reward" : "stash");
    if (reward.cells.length) open.add("reward");
    const cells = [], seen = new Set();
    for (const c of result.cells) {
      const price = prices.get(c.ref.id);
      if (!price || !(price.divine > 0)) continue;
      const region = c.region || "inventory";
      const unique = c.ref.kind === "unique";
      const cell = { x: c.x, y: c.y, w: c.w, h: c.h, text: (price.approx ? "~" : "") + fmt.formatPrice(price.divine, rates, c.ref.id) + (price.more ? "+" : ""), id: c.ref.id, region, kind: unique ? "unique" : "cur", u: c.item ? c.w / (c.ref.cw || 1) : c.h };
      const key = region + ":" + c.x + "," + c.y;
      state.held.set(key, { cell, until: now + GRACE_MS });
      seen.add(key);
      cells.push(cell);
    }
    for (const [key, held] of [...state.held]) {
      const region = key.slice(0, key.indexOf(":"));
      if (!open.has(region)) { state.held.delete(key); continue; }
      if (seen.has(key)) continue;
      if (now <= held.until) cells.push(held.cell);
      else state.held.delete(key);
    }
    return cells;
  }

  function send(cells, panels, ms) {
    frames++;
    const key = JSON.stringify(cells) + "|" + panels.map((p) => p.kind).join(",");
    // On change, plus a heartbeat about every 2 s so the settings status stays live.
    if (key !== lastSent || frames - lastBeat >= 30) {
      lastBeat = frames;
      lastSent = key;
      const heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
      api.send("badges:result", { width: info.width, height: info.height, cells, panels, ms, frames, path: path + "/" + pixelPath, heap, period: periodMs, probeMs: +timing.probe.toFixed(2), fullMs: +timing.full.toFixed(1), pending });
    }
  }
  async function grabRects(source, W, H, rects, key) {
    if (typeof VideoFrame === "function" && source instanceof VideoFrame && pixelPath !== "canvas") {
      try {
        const out = [];
        for (let i = 0; i < rects.length; i++) out.push(await copyRect(source, key + i, rects[i]));
        if (out.every(Boolean)) return out;
      } catch { /* canvas below */ }
    }
    return canvasRects(source, W, H, rects);
  }
  // Probe: inventory grid band, plus the title banner once a template exists.
  // Returns { band: grid lines seen, header: banner matches the template (null = no template) }.
  let header = null, headerMiss = 0;
  async function probe(source, W, H) {
    const rb = V.probeRect(W, H), rh = V.headerRect(W, H);
    const [band, head] = await grabRects(source, W, H, [rb, rh], "probe");
    const bandHit = V.probeInventory(reader([band]), W, H, state);
    let headHit = null;
    if (header && head) headHit = V.patchDiff(V.patchSig(head), header) < 12;
    return { band: bandHit, header: headHit, head };
  }
  // Panel closed: drop every badge on this frame (the vision state keeps its caches for a reopen).
  function closeAll() {
    open = false; pending = 0; sinceFull = 0;
    if (state.held) state.held.clear();
    state.stash = state.quad = null;
    dropRewards();
    send([], [], 0);
  }
  // ---- Reward / choice panels (1.1.1) --------------------------------------------------------
  // Unique offers outside the inventory and stash grids: Elder Madox's "Buy or Sell" vendor grid on
  // the left, and dark reward panels that show single items not aligned to a grid. The whole frame
  // is scanned every REWARD_EVERY_MS; matching is cached per candidate and spread over scans with a
  // time budget, so the inventory/stash badges keep their latency.
  const RV = window.poeRewardVision;
  // 1.1.2: reward scanning only runs while the inventory (or stash) panel is open: vendor / reward
  // windows such as Elder Madox's "Buy or Sell" open together with the player inventory. Nothing is
  // kept across scans except the stability history, so no reward badge outlives its panel.
  const REWARD_EVERY_MS = 400, REWARD_BUDGET_MS = 35;
  const reward = { at: 0, cells: [], panels: [], ms: 0, pending: 0, tracker: { prev: [] } };
  function dropRewards() {
    reward.cells = []; reward.panels = []; reward.pending = 0; reward.at = 0;
    RV.resetRewards(reward.tracker);
    if (state.held) for (const k of [...state.held.keys()]) if (k.startsWith("reward:")) state.held.delete(k);
  }
  function rewardExcludes(W, H, panels) {
    const geo = V.panelGeometry(W, H), out = [], sc = H / 1080;
    if (panels.some((p) => p.kind === "inventory")) {
      // inventory grid plus the equipment slots above it
      const inv = geo.inventory;
      out.push({ x: inv.x - 10 * sc, y: 0, w: W - inv.x + 10 * sc, h: inv.y + inv.rows * inv.cell + 10 * sc });
    }
    // The left side is not excluded: Elder Madox's vendor grid is mistaken for a stash / special panel
    // now and then, and excluding it removed the reward badges. Duplicates with grid badges are
    // dropped by position in withRewards.
    return out;
  }
  async function scanRewards(source, W, H, panels) {
    if (!RV || !refs.some((r) => r.kind === "unique")) return;
    const now = performance.now();
    if (now - reward.at < REWARD_EVERY_MS && !reward.pending) return;
    reward.at = now;
    const t0 = now;
    const [full] = await grabRects(source, W, H, [{ x: 0, y: 0, w: W, h: H }], "full");
    if (!full) return;
    const read = (x, y, w, h) => {
      x = Math.max(0, x | 0); y = Math.max(0, y | 0); w = Math.min(Math.round(w), W - x); h = Math.min(Math.round(h), H - y);
      if (x === 0 && y === 0 && w === W && h === H) return { width: W, height: H, data: full.data };
      const out = new Uint8ClampedArray(w * h * 4);
      for (let j = 0; j < h; j++) out.set(full.data.subarray(((y + j) * W + x) * 4, ((y + j) * W + x + w) * 4), j * w * 4);
      return { width: w, height: h, data: out };
    };
    const exclude = rewardExcludes(W, H, panels);
    const res = RV.findRewardUniques(read, W, H, refs, state, { exclude, budgetMs: REWARD_BUDGET_MS });
    reward.pending = res.pending || 0;
    const cells = res.cells.filter((c) => !exclude.some((e) => c.x + c.w / 2 >= e.x && c.x + c.w / 2 <= e.x + e.w && c.y + c.h / 2 >= e.y && c.y + c.h / 2 <= e.y + e.h)).map((c) => ({ ...c, region: "reward" }));
    // Shown only after the same item matched at the same place on the previous completed scan.
    const stable = RV.stableRewards(reward.tracker, cells);
    if (reward.pending) {
      // Matching is still catching up: add newly stable badges and keep the ones already shown.
      // This only runs while the inventory panel is open; closing it drops everything (dropRewards).
      reward.cells = reward.cells.concat(stable.filter((c) => !reward.cells.some((k) => Math.abs(k.x - c.x) < 8 && Math.abs(k.y - c.y) < 8)));
    } else reward.cells = stable;
    reward.panels = reward.cells.length ? [{ kind: "reward" }] : [];
    reward.ms = Math.round(performance.now() - t0);
  }
  function withRewards(cells, panels) {
    if (!reward.cells.length) return [cells, panels];
    const extra = publishCells({ panels: [{ kind: "reward" }], cells: reward.cells });
    return [cells.concat(extra.filter((c) => !cells.some((k) => Math.abs(k.x - c.x) < 8 && Math.abs(k.y - c.y) < 8))), panels.concat(reward.panels)];
  }

  async function processFrame(source, W, H) {
    info.width = W; info.height = H;
    const t0 = performance.now();
    let head = null;
    if (!open || (sinceFull < FULL_EVERY - 1 && !pending)) {
      const p = await probe(source, W, H);
      head = p.head;
      timing.probe = timing.probe * 0.9 + (performance.now() - t0) * 0.1;
      if (open) {
        if (p.band) {
          sinceFull++;
          // Reward panels can open while the inventory stays open: keep scanning them meanwhile.
          if (reward.pending || performance.now() - reward.at >= REWARD_EVERY_MS) {
            await scanRewards(source, W, H, [{ kind: "inventory" }]);
            // Re-send the grid badges of the last full pass together with the reward badges. Publishing
            // an empty grid result here would expire the held grid badges (200 ms grace) whenever a
            // reward scan takes longer than that.
            const grid = lastGrid || { cells: [], panels: [{ kind: "inventory" }] };
            const [rc, rp] = withRewards(grid.cells, grid.panels);
            send(rc, rp, 0);
          }
          return;
        }
        // Grid band gone: closed, unless the title banner is still there (a tooltip over the band);
        // then let a full pass decide on this frame.
        if (p.header !== true) { closeAll(); return; }
      } else {
        const hit = p.band || p.header === true;
        // Never calibrated (no banner template yet): a full check once a second catches an
        // inventory whose top rows are covered by gear.
        const slowCheck = !header && frames % 15 === 0;
        if (!hit && !slowCheck) {
          // No inventory panel on screen: no badge scanning at all, and nothing stays up.
          if (reward.cells.length || reward.tracker.prev.length) dropRewards();
          send([], [], Math.round(performance.now() - t0)); backoff = 0; return;
        }
        // Probe says open but the last full pass found nothing: do not rerun it on every frame.
        if (hit && backoff > 0) { backoff--; frames++; return; }
      }
    }
    sinceFull = 0;
    // The stash only opens together with the inventory, so read the left side only when needed.
    let areas = await grabAreas(source, W, H, Boolean(state.inv));
    let result = V.analyzeFrame(reader(areas), W, H, refs, state, { budgetMs: MATCH_BUDGET_MS });
    if (state.inv && areas.length === 1) {
      areas = await grabAreas(source, W, H, true);
      result = V.analyzeFrame(reader(areas), W, H, refs, state, { budgetMs: MATCH_BUDGET_MS });
    }
    pending = result.pending || 0;
    const wasOpen = open;
    open = result.panels.length > 0;
    if (!open) backoff = 5;
    // Banner template: taken from the first confirmed open inventory; retaken if it stops
    // matching for several confirmed-open passes (UI or resolution change).
    const invOpen = result.panels.some((p) => p.kind === "inventory");
    if (invOpen) {
      if (!head) head = (await grabRects(source, W, H, [V.headerRect(W, H)], "head"))[0];
      if (head) {
        const sig = V.patchSig(head);
        if (!header) header = sig;
        else if (V.patchDiff(sig, header) >= 12) { if (++headerMiss >= 3) { header = sig; headerMiss = 0; } }
        else headerMiss = 0;
      }
    }
    // Full pass found no inventory / stash panel: nothing to price, and no reward window either.
    if (!open) dropRewards();
    const gridCells = publishCells(result);
    if (open) lastGrid = { cells: gridCells, panels: result.panels };
    let [cells, panelsOut] = withRewards(gridCells, result.panels);
    const ms = Math.round(performance.now() - t0);
    timing.full = timing.full * 0.8 + ms * 0.2;
    if (!open && wasOpen) { closeAll(); return; }
    // Grid badges go out before the reward scan, so the reward scan never delays them.
    send(cells, panelsOut, ms);
    if (open) {
      const before = reward.cells;
      await scanRewards(source, W, H, result.panels);
      if (reward.cells !== before) { [cells, panelsOut] = withRewards(gridCells, result.panels); send(cells, panelsOut, ms); }
    }
    const tag = panelsOut.map((p) => p.kind).join("-");
    if (info.debug && tag && tag !== lastTag) void saveDebug(areas, tag, result);
    lastTag = tag;
  }

  async function runWithProcessor(track) {
    const processor = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 });
    const stream = processor.readable.getReader();
    let last = 0;
    for (;;) {
      const { value: frame, done } = await stream.read();
      if (done) break;
      const now = performance.now();
      try {
        if (now - last >= periodMs - 20) {
          last = now;
          await processFrame(frame, frame.displayWidth, frame.displayHeight);
        }
      } catch (error) { fail(error); }
      finally { frame.close(); }
    }
  }

  async function runWithVideo(stream) {
    const video = document.createElement("video");
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    let busy = false;
    let last = 0;
    setInterval(async () => {
      if (busy || video.readyState < 2) return;
      const now = performance.now();
      if (now - last < periodMs - 20) return;
      busy = true;
      last = now;
      try { await processFrame(video, video.videoWidth, video.videoHeight); } catch (error) { fail(error); }
      busy = false;
    }, FRAME_MS);
  }

  async function start() {
    info = await api.invoke("badges:init");
    if (!info || !info.sourceId) return fail("No screen source");
    const data = await api.invoke("badges:refs", "cur");
    if (data && data.refs) data.refs = await decodeRefs(data.refs);
    if (!data || !data.refs || !data.refs.length) {
      // Prices or icons not available yet (offline, new league still empty): try again in a minute.
      setTimeout(() => start().catch(fail), 60000);
      return fail("No price data (retrying)");
    }
    rates = data.rates;
    refs = buildRefs(data.refs);
    // Uniques and base art load in the background; currency badges work meanwhile.
    api.invoke("badges:refs", "more").then((more) => {
      if (more && more.refs && more.refs.length) decodeRefs(more.refs).then((list) => { refs = refs.concat(buildRefs(list)); });
    }).catch(() => undefined);
    api.on("badges:prices", (update) => {
      if (!update) return;
      rates = update.rates || rates;
      for (const [id, divine, approx, more] of update.prices || []) prices.set(id, { divine, approx: Boolean(approx), more: Boolean(more) });
    });
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { mandatory: { chromeMediaSource: "desktop", chromeMediaSourceId: info.sourceId, minWidth: info.width, maxWidth: info.width, minHeight: info.height, maxHeight: info.height, maxFrameRate: 15 } }
    });
    track = stream.getVideoTracks()[0];
    if (typeof MediaStreamTrackProcessor === "function") { path = "processor"; await runWithProcessor(track); }
    else { path = "video"; await runWithVideo(stream); }
  }
  start().catch(fail);
})();
