(() => {
  const tools = [
    ["compass", "Compass", "compass.png"],
    ["lap", "Zone lap", "lap.png"],
    ["prices", "Prices", "prices.png"],
    ["pile", "Loot pile", "pile.png"],
    ["drift", "Price drift", "drift.png"]
  ];
  const style = document.createElement("style");
  style.textContent = [
    ".overlay-page:not(.is-overlay-collapsed) .overlay-shell{flex:0 0 auto !important;height:auto !important;max-height:none !important}",
    ".overlay-quick-actions>.poe-tool-btn{box-sizing:border-box !important;width:26px !important;min-width:26px !important;max-width:26px !important;height:26px !important;min-height:26px !important;max-height:26px !important;flex:0 0 26px !important;padding:0 !important;border-radius:999px !important;overflow:hidden !important;border:0 !important;background:transparent !important}",
    ".poe-tool-btn img{width:26px !important;height:26px !important;display:block;object-fit:cover;border-radius:999px;pointer-events:none}",
    ".poe-rate-tip{position:fixed;z-index:40;padding:6px 8px;border-radius:12px;border:1px solid rgba(159,112,255,.45);background:rgba(13,9,22,.94);color:#f1eaff;font:12px/1.3 Segoe UI,sans-serif;pointer-events:none}",
    "body.poe-idle .overlay-shell{opacity:.45}",
    "body.poe-idle .overlay-page-timer-only .overlay-shell{opacity:.75}",
    ".overlay-shell{transition:opacity .18s linear}",
    "body.poe-closed .hud-zone-name,body.poe-closed .hud-zone-act-pill,body.poe-closed .hud-meta,body.poe-closed .hud-header-divider,body.poe-closed .overlay-guidance-stack,body.poe-closed .hud-footer-row,body.poe-closed .hud-footer-actions{display:none !important}",
    "body.poe-map .overlay-guidance-stack,body.poe-map .hud-footer-row{display:none !important}",
    ".poe-map-card{margin:0;padding:8px 10px;border-radius:14px;border:1px solid rgba(159,112,255,.35);background:rgba(13,9,22,.55)}",
    ".poe-map-card strong{display:block;color:#fff3d8;font-size:16px}",
    ".poe-map-card span{color:#d9a75f;font-size:12px}",
    ".poe-grip{position:absolute;z-index:9;-webkit-app-region:no-drag}",
    ".poe-grip.n,.poe-grip.s{left:14px;right:14px;height:7px;cursor:ns-resize}",
    ".poe-grip.e,.poe-grip.w{top:14px;bottom:14px;width:7px;cursor:ew-resize}",
    ".poe-grip.n{top:0}.poe-grip.s{bottom:0}.poe-grip.w{left:0}.poe-grip.e{right:0}",
    ".poe-grip.nw,.poe-grip.ne,.poe-grip.sw,.poe-grip.se{width:12px;height:12px}",
    ".poe-grip.nw{top:0;left:0;cursor:nwse-resize}.poe-grip.se{right:0;bottom:0;cursor:nwse-resize}",
    ".poe-grip.ne{top:0;right:0;cursor:nesw-resize}.poe-grip.sw{left:0;bottom:0;cursor:nesw-resize}"
  ].join("");
  document.head.appendChild(style);
  document.querySelector(".poe-tool-row")?.remove();

  const tip = document.createElement("div");
  tip.className = "poe-rate-tip";
  tip.hidden = true;
  document.body.appendChild(tip);
  let idleTimer = 0;
  document.addEventListener("pointerover", () => { document.body.classList.remove("poe-idle"); clearTimeout(idleTimer); });
  document.addEventListener("pointerleave", () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => document.body.classList.add("poe-idle"), 350); });

  function showTip(anchor, text) {
    const box = anchor.getBoundingClientRect();
    tip.hidden = false;
    tip.textContent = text;
    tip.style.top = Math.round(box.bottom + 6) + "px";
    tip.style.left = Math.max(8, Math.round(box.left)) + "px";
  }
  function button(name, file, onClick, onEnter) {
    const node = document.createElement("button");
    node.type = "button";
    node.className = "overlay-icon-button poe-tool-btn no-drag";
    node.innerHTML = '<img alt="" src="./icons/' + file + '">';
    node.setAttribute("aria-label", name);
    node.addEventListener("pointerenter", () => (onEnter ? onEnter(node) : showTip(node, name)));
    node.addEventListener("pointerleave", () => { tip.hidden = true; });
    node.addEventListener("click", (event) => { event.stopPropagation(); onClick(); });
    return node;
  }
  function mount() {
    const row = document.querySelector(".overlay-quick-actions");
    if (!row || row.querySelector(".poe-tool-btn")) return;
    const fragment = document.createDocumentFragment();
    for (const pair of tools) {
      fragment.appendChild(button(pair[1], pair[2], () => window.poe2Overlay?.openTool?.(pair[0])));
    }
    fragment.appendChild(button("Divine rate", "rate.png", () => {}, (node) => {
      showTip(node, "Divine rate");
      window.poe2Overlay?.getDivineRate?.().then((value) => {
        const rateText = value && typeof value.chaosPerDivine === "number" ? value.chaosPerDivine.toFixed(1) : "—";
        tip.textContent = (value?.league ? value.league + " · " : "") + rateText + " chaos / divine";
      });
    }));
    row.appendChild(fragment);
    const shell = document.querySelector(".overlay-shell");
    if (shell && !shell.querySelector(".poe-grip")) {
      for (const edge of ["n", "s", "e", "w", "nw", "ne", "sw", "se"]) {
        const node = document.createElement("div");
        node.className = "poe-grip " + edge;
        node.addEventListener("pointerdown", (event) => drag(event, edge));
        shell.appendChild(node);
      }
    }
  }
  function drag(event, edge) {
    event.preventDefault();
    event.stopPropagation();
    const origin = { x: event.screenX, y: event.screenY, left: window.screenX, top: window.screenY, width: window.outerWidth, height: window.outerHeight };
    const move = (ev) => {
      const dx = ev.screenX - origin.x;
      const dy = ev.screenY - origin.y;
      const next = { x: origin.left, y: origin.top, width: origin.width, height: origin.height };
      if (edge.includes("e")) next.width = origin.width + dx;
      if (edge.includes("s")) next.height = origin.height + dy;
      if (edge.includes("w")) { next.x = origin.left + dx; next.width = origin.width - dx; }
      if (edge.includes("n")) { next.y = origin.top + dy; next.height = origin.height - dy; }
      window.poe2Overlay?.moveResizeOverlay?.(next);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  function hug() {
    const shell = document.querySelector(".overlay-shell");
    if (!shell) return;
    const needed = Math.ceil(shell.getBoundingClientRect().height) + 14;
    if (needed < 70 || window.outerHeight <= needed + 24) return;
    window.poe2Overlay?.moveResizeOverlay?.({
      x: window.screenX,
      y: window.screenY,
      width: Math.max(280, window.outerWidth),
      height: needed
    });
  }
  let lastMode = "";
  function status() {
    if (typeof window.poe2Overlay?.getSnapshot !== "function") return;
    window.poe2Overlay.getSnapshot().then((snap) => {
      const live = snap && snap.zoneLap;
      const closed = !live || live.gameRunning === false;
      const map = !closed && Boolean(live.place) && !live.hasGuide && live.sceneKind !== "town";
      document.body.classList.toggle("poe-closed", closed);
      document.body.classList.toggle("poe-map", map);
      let card = document.querySelector(".poe-map-card");
      if (!map) card?.remove();
      else {
        const host = document.querySelector(".overlay-shell");
        if (!card && host) {
          card = document.createElement("div");
          card.className = "poe-map-card";
          host.appendChild(card);
        }
        if (card) {
          const safe = String(live.place).replace(/[&<>]/g, (char) => ({ "&": "&", "<": "<", ">": ">" }[char]));
          const level = live.areaLevel ? "Monster level " + live.areaLevel : "Level is not in the log";
          card.innerHTML = "<strong>" + safe + "</strong><span>" + level + "</span>";
        }
      }
      const mode = closed ? "closed" : map ? "map" : "act";
      if (mode !== lastMode) {
        lastMode = mode;
        requestAnimationFrame(hug);
      }
    });
  }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
  setTimeout(hug, 400);
  setInterval(status, 1500);
  status();
})();
