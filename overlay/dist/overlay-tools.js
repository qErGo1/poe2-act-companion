(() => {
  if (!document.querySelector("link[data-pixel]")) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "./pixel.css";
    link.setAttribute("data-pixel", "");
    document.head.appendChild(link);
  }
  const tools = [
    ["compass", "Compass", "compass.png"],
    ["lap", "Zone lap", "lap.png"],
    ["prices", "Prices", "prices.png"],
    ["pile", "Loot pile", "pile.png"],
    ["drift", "Market adviser", "drift.png"]
  ];
  const style = document.createElement("style");
  style.textContent = [
    ".overlay-page:not(.is-overlay-collapsed) .overlay-shell.overlay-hud{height:auto !important;flex:0 0 auto !important;justify-content:flex-start !important}",
    ".overlay-page .hud-header{flex:0 0 auto !important;height:auto !important}",
    ".overlay-page:not(.overlay-page-timer-only):not(.is-overlay-collapsed) .hud-header .hud-title-actions,.overlay-page.overlay-page-timer-only .timer-only-top-control-row{display:flex !important;flex-direction:column !important;align-items:flex-end !important;width:max-content !important;max-width:100% !important;justify-self:end !important}",
    ".overlay-quick-actions{order:1 !important}",
    ".poe-tool-row{order:2 !important;display:flex !important;flex-wrap:nowrap !important;justify-content:flex-end !important;gap:4px !important;width:100% !important;margin:4px 0 0 !important}",
    ".poe-tool-row>.poe-tool-btn{box-sizing:border-box !important;width:26px !important;min-width:26px !important;max-width:26px !important;height:26px !important;min-height:26px !important;max-height:26px !important;flex:0 0 26px !important;padding:0 !important;border-radius:2px !important;overflow:hidden !important;border:0 !important;background:transparent !important}",
    ".poe-tool-btn img{width:26px !important;height:26px !important;display:block;object-fit:cover;border-radius:2px;pointer-events:none}",
    ".poe-rate-tip{position:fixed;z-index:40;padding:6px 8px;border-radius:2px;border:1px solid #4a4036;background:#211e1a;color:#e8e0d4;font:12px/1.3 \"Source Sans 3\",\"Segoe UI\",system-ui,sans-serif;pointer-events:none;box-sizing:border-box;white-space:nowrap;max-width:calc(100vw - 16px)}",
    ".poe-rate-tip.is-wrapped{white-space:normal}",
    "body.poe-town .overlay-page:not(.overlay-page-timer-only):not(.is-overlay-collapsed) .checklist-section,body.poe-town .overlay-page:not(.overlay-page-timer-only):not(.is-overlay-collapsed) .overlay-overview-grid,body.poe-town .overlay-page:not(.overlay-page-timer-only):not(.is-overlay-collapsed) .overlay-guidance-stack,body.poe-town .overlay-page:not(.overlay-page-timer-only):not(.is-overlay-collapsed) .hud-footer-row,body.poe-town .overlay-page:not(.overlay-page-timer-only):not(.is-overlay-collapsed) .overlay-onboarding-card{display:none !important}",
    "body.poe-idle .overlay-shell{opacity:.45}",
    "body.poe-idle .overlay-page-timer-only .overlay-shell{opacity:.75}",
    ".overlay-shell{transition:opacity .18s linear}",
    "body.poe-closed .overlay-page,body.poe-closed .overlay-shell,body.poe-closed .overlay-hud,body.poe-closed .hud-header,body.poe-closed .hud-title-row,body.poe-closed .timer-only-header{width:max-content !important;height:auto !important;min-height:0 !important;max-height:none !important;flex:0 0 auto !important}",
    "body.poe-closed .overlay-shell{padding:8px 10px !important;overflow:hidden !important}",
    "body.poe-closed .hud-zone-title-card,body.poe-closed .hud-zone-kicker-row,body.poe-closed .hud-zone-name,body.poe-closed .hud-meta,body.poe-closed .hud-header-divider,body.poe-closed .overlay-guidance-stack,body.poe-closed .hud-footer-row,body.poe-closed .hud-footer-actions,body.poe-closed .hud-block,body.poe-closed .overlay-onboarding-card,body.poe-closed .hud-empty,body.poe-closed .poe-map-card,body.poe-closed .timer-only-heading,body.poe-closed .timer-only-main-panel,body.poe-closed .timer-only-footer{display:none !important}",
    "body.poe-closed .overlay-page .overlay-quick-actions>.overlay-timer-control-start{color:#e8e0d4 !important;border-color:#8b3a3a !important;background:#5c2a2a !important;box-shadow:none !important}",
    "body.poe-map .overlay-guidance-stack,body.poe-map .hud-footer-row,body.poe-map .overlay-page:not(.overlay-page-timer-only) .checklist-section,body.poe-map .overlay-page:not(.overlay-page-timer-only) .overlay-overview-grid{display:none !important}",
    ".poe-map-card{margin:0;padding:8px 10px;border-radius:2px;border:1px solid #4a4036;background:#161412}",
    ".poe-map-card strong{display:block;color:#e8e0d4;font-size:16px}",
    ".poe-map-card span{color:#b8864a;font-size:12px;font-family:\"IBM Plex Mono\",ui-monospace,monospace}",
    ".overlay-page .overlay-shell>.poe-grip{position:absolute !important;z-index:30;-webkit-app-region:no-drag}",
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

  let tipAnchor = null;
  function placeTip() {
    if (!tipAnchor || tip.hidden) return;
    const box = tipAnchor.getBoundingClientRect();
    const margin = 8;
    tip.classList.remove("is-wrapped");
    tip.style.left = "0px";
    tip.style.top = "0px";
    let width = tip.offsetWidth;
    if (width > window.innerWidth - margin * 2) {
      tip.classList.add("is-wrapped");
      width = tip.offsetWidth;
    }
    const height = tip.offsetHeight;
    const centre = box.left + box.width / 2 - width / 2;
    const left = Math.max(margin, Math.min(window.innerWidth - width - margin, centre));
    let top = box.bottom + 6;
    if (top + height > window.innerHeight - 4) top = box.top - height - 6;
    top = Math.max(4, Math.min(window.innerHeight - height - 4, top));
    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
  }
  function showTip(anchor, text) {
    tipAnchor = anchor;
    tip.hidden = false;
    tip.textContent = text;
    placeTip();
  }
  window.addEventListener("resize", placeTip);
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
  function placeRow(host) {
    if (!host || host.querySelector(":scope > .poe-tool-row")) return;
    const row = document.createElement("div");
    row.className = "poe-tool-row no-drag";
    for (const pair of tools) row.appendChild(button(pair[1], pair[2], () => window.poe2Overlay?.openTool?.(pair[0])));
    row.appendChild(button("Divine rate", "rate.png", () => {}, (node) => {
      showTip(node, "Divine rate");
      window.poe2Overlay?.getDivineRate?.().then((value) => {
        if (tip.hidden || tipAnchor !== node) return;
        const rateText = value && typeof value.chaosPerDivine === "number" ? value.chaosPerDivine.toFixed(1) : "—";
        const exalted = value && typeof value.exaltedPerChaos === "number" ? " · " + (value.exaltedPerChaos >= 10 ? Math.round(value.exaltedPerChaos) : value.exaltedPerChaos.toFixed(1)) + " ex / chaos" : "";
        tip.textContent = (value?.league ? value.league + " · " : "") + rateText + " chaos / divine" + exalted;
        placeTip();
      });
    }));
    host.appendChild(row);
  }
  function mount() {
    document.querySelectorAll(".overlay-quick-actions > .poe-tool-btn").forEach((node) => node.remove()); document.querySelectorAll(".poe-tool-row").forEach((row) => { if (!row.parentElement || !row.parentElement.matches(".hud-title-actions, .timer-only-top-control-row")) row.remove(); });
    placeRow(document.querySelector(".hud-title-actions"));
    placeRow(document.querySelector(".timer-only-top-control-row"));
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
    dragging = true;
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
      dragging = false;
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  let dragging = false;
  let savedOpen = null;
  function fit(closed) {
    if (dragging) return;
    const shell = document.querySelector(".overlay-shell");
    const api = window.poe2Overlay;
    if (!shell || typeof api?.moveResizeOverlay !== "function") return;
    if (closed) {
      if (!savedOpen) savedOpen = { x: window.screenX, y: window.screenY, width: window.outerWidth, height: window.outerHeight };
      const box = shell.getBoundingClientRect();
      const width = Math.max(220, Math.ceil(box.width) + 6);
      const height = Math.max(64, Math.ceil(box.height) + 6);
      if (Math.abs(window.outerWidth - width) < 10 && Math.abs(window.outerHeight - height) < 10) return;
      api.moveResizeOverlay({ x: window.screenX, y: window.screenY, width, height });
      return;
    }
    const height = Math.min(window.screen.availHeight, Math.max(140, Math.ceil(Math.max(shell.getBoundingClientRect().height, shell.scrollHeight)) + 10));
    const width = savedOpen ? Math.max(340, savedOpen.width) : window.outerWidth;
    const x = savedOpen ? savedOpen.x : window.screenX;
    const y = savedOpen ? savedOpen.y : window.screenY;
    savedOpen = null;
    api.moveResizeOverlay({ x, y, width, height });
  }
  let lastMode = "";
  function status() {
    if (typeof window.poe2Overlay?.getSnapshot !== "function") return;
    window.poe2Overlay.getSnapshot().then((snap) => {
      const live = snap && snap.zoneLap;
      const offline = !live || live.gameRunning !== true;
      const closed = offline || !live.place;
      const map = !closed && Boolean(live.place) && !live.hasGuide && live.sceneKind !== "town";
      document.body.classList.toggle("poe-offline", offline);
      document.body.classList.toggle("poe-closed", closed);
      const play = document.querySelector(".overlay-timer-control-start");
      if (play && closed) play.title = offline ? "Game is not running" : "Not in a zone yet";
      document.body.classList.toggle("poe-map", map);
      const town = !closed && live.sceneKind === "town";
      document.body.classList.toggle("poe-town", town);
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
      const page = document.querySelector(".overlay-page");
      const selfSized = Boolean(page) && (page.classList.contains("overlay-page-timer-only") || page.classList.contains("is-overlay-collapsed"));
      // In town the cards are hidden, so refit when the user changes density there as well.
      // Timer Only and the collapsed bar size themselves; just remember to refit when they end.
      if (!closed && selfSized) {
        lastMode = "hold";
        return;
      }
      const mode = closed ? "closed" : map ? "map" : town ? "town|" + (page ? page.className : "") : "act";
      if (mode !== lastMode) {
        lastMode = mode;
        requestAnimationFrame(() => requestAnimationFrame(() => fit(mode === "closed")));
      }
    });
  }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
  setTimeout(() => fit(document.body.classList.contains("poe-closed")), 400);
  setTimeout(() => fit(document.body.classList.contains("poe-closed")), 1100);
  setInterval(status, 1500);
  status();
})();
