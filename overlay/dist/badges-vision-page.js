(() => {
  "use strict";
  // Hidden window: read-only capture of the game's screen (2 fps idle, 10 fps while a panel is open).
  // Frames stay in memory; nothing is stored or sent anywhere (except opt-in debug captures of
  // detected panels, enabled only by a flag file in the app's data folder).
  const api = window.poeBadges;
  const V = window.poeBadgeVision;
  const fmt = window.poePriceFormat;
  const IDLE_MS = 500, ACTIVE_MS = 100, GRACE_MS = 200;
  let periodMs = IDLE_MS, track = null;
  let info = null, refs = [], rates = null;
  const prices = new Map();
  const state = {};
  let frames = 0, lastSent = "", lastTag = "", path = "", pixelPath = "";

  function fail(message) { api.send("badges:error", String(message && message.message ? message.message : message)); }

  function buildRefs(list) {
    const out = [];
    for (const r of list) {
      const px = r.rgba;
      const icon = { width: r.width, height: r.height, data: new Uint8ClampedArray(px.buffer, px.byteOffset, px.byteLength) };
      out.push({ id: r.id, name: r.name, group: r.group, f: V.refFeatures(icon, { fill: 0.96 }) });
      prices.set(r.id, r.divine);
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

  function setCaptureRate(active) {
    const next = active ? ACTIVE_MS : IDLE_MS;
    if (next === periodMs) return;
    periodMs = next;
    if (track && track.applyConstraints) {
      try { void track.applyConstraints({ frameRate: active ? 10 : 2 }); } catch { /* desktop capture may ignore this */ }
    }
  }

  // Keep a short-lived copy of a match only while its panel is still open, so a single
  // bad frame does not flicker a badge. A closed panel drops its badges on that frame.
  function publishCells(result) {
    const now = performance.now();
    state.held = state.held || new Map();
    const open = new Set();
    for (const p of result.panels || []) open.add(p.kind === "inventory" ? "inventory" : "stash");
    const cells = [], seen = new Set();
    for (const c of result.cells) {
      const divine = prices.get(c.ref.id);
      if (!(divine > 0)) continue;
      const region = c.region || "inventory";
      const cell = { x: c.x, y: c.y, w: c.w, h: c.h, text: fmt.formatPrice(divine, rates, c.ref.id), id: c.ref.id, region };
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

  async function processFrame(source, W, H) {
    const t0 = performance.now();
    info.width = W; info.height = H;
    // The stash only opens together with the inventory, so read the left side only when needed.
    let areas = await grabAreas(source, W, H, Boolean(state.inv));
    let result = V.analyzeFrame(reader(areas), W, H, refs, state);
    if (state.inv && areas.length === 1) {
      areas = await grabAreas(source, W, H, true);
      result = V.analyzeFrame(reader(areas), W, H, refs, state);
    }
    const cells = publishCells(result);
    setCaptureRate(result.panels.length > 0);
    const ms = Math.round(performance.now() - t0);
    frames++;
    const key = JSON.stringify(cells) + "|" + result.panels.map((p) => p.kind).join(",");
    const tag = result.panels.map((p) => p.kind).join("-");
    if (key !== lastSent || frames % 10 === 0) {
      lastSent = key;
      const heap = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
      api.send("badges:result", { width: W, height: H, cells, panels: result.panels, ms, frames, path: path + "/" + pixelPath, heap, period: periodMs });
    }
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
    }, ACTIVE_MS);
  }

  async function start() {
    info = await api.invoke("badges:init");
    if (!info || !info.sourceId) return fail("No screen source");
    const data = await api.invoke("badges:refs");
    if (!data || !data.refs || !data.refs.length) return fail("No poe.ninja data");
    rates = data.rates;
    refs = buildRefs(data.refs);
    api.on("badges:prices", (update) => {
      if (!update) return;
      rates = update.rates || rates;
      for (const [id, divine] of update.prices || []) prices.set(id, divine);
    });
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { mandatory: { chromeMediaSource: "desktop", chromeMediaSourceId: info.sourceId, minWidth: info.width, maxWidth: info.width, minHeight: info.height, maxHeight: info.height, maxFrameRate: 10 } }
    });
    track = stream.getVideoTracks()[0];
    if (typeof MediaStreamTrackProcessor === "function") { path = "processor"; await runWithProcessor(track); }
    else { path = "video"; await runWithVideo(stream); }
  }
  start().catch(fail);
})();
