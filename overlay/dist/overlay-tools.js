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
    "html,body,.overlay-page,.overlay-shell{overflow:hidden !important}",
    "html::-webkit-scrollbar,body::-webkit-scrollbar,.overlay-page::-webkit-scrollbar{width:0 !important;height:0 !important;display:none !important}",
    ".poe-tool-row{display:flex;flex-wrap:nowrap;justify-content:flex-end;gap:4px;margin:0 0 4px;position:relative;z-index:6}",
    ".poe-tool-btn{box-sizing:border-box;width:26px;height:26px;padding:0;border:0;border-radius:999px;background:transparent;cursor:pointer;overflow:hidden;-webkit-app-region:no-drag}",
    ".poe-tool-btn img{width:26px;height:26px;display:block;object-fit:cover;border-radius:999px}",
    ".poe-rate-tip{position:fixed;z-index:40;padding:6px 8px;border-radius:12px;border:1px solid rgba(159,112,255,.45);background:rgba(13,9,22,.94);color:#f1eaff;font:12px/1.3 Segoe UI,sans-serif;pointer-events:none}",
    "body.poe-idle .overlay-shell{opacity:.45}",
    "body.poe-idle .overlay-page-timer-only .overlay-shell{opacity:.75}",
    ".overlay-shell{transition:opacity .18s linear;position:relative}",
    "body.poe-closed .hud-zone-title-card,body.poe-closed .hud-timer-row,body.poe-closed .overlay-guidance-stack,body.poe-closed .hud-footer-row,body.poe-closed .hud-footer-actions,body.poe-closed .hud-block,body.poe-closed .overlay-timer-controls,body.poe-closed .hud-header-divider{display:none !important}",
    "body.poe-closed .overlay-shell{min-height:0 !important;height:auto !important}",
    "body.poe-map .hud-zone-title-card h1,body.poe-map .overlay-guidance-stack,body.poe-map .hud-block,body.poe-map .hud-next-block,body.poe-map .checklist-section{display:none !important}",
    ".poe-map-card{margin:6px 0 0;padding:8px 10px;border-radius:14px;border:1px solid rgba(159,112,255,.35);background:rgba(13,9,22,.72)}",
    ".poe-map-card strong{display:block;color:#f1eaff;font-size:16px}",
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

  const tip = document.createElement("div");
  tip.className = "poe-rate-tip";
  tip.hidden = true;
  document.body.appendChild(tip);
  let idleTimer = 0;
  document.addEventListener("pointerover", () => { document.body.classList.remove("poe-idle"); clearTimeout(idleTimer); });
  document.addEventListener("pointerleave", () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => document.body.classList.add("poe-idle"), 350); });
  document.body.classList.add("poe-idle");

  function showTip(anchor, text) {
    const box = anchor.getBoundingClientRect();
    tip.hidden = false;
    tip.textContent = text;
    tip.style.top = Math.round(box.bottom + 6) + "px";
    tip.style.left = Math.max(8, Math.round(box.left)) + "px";
  }
  function mount() {
    const shell = document.querySelector(".overlay-shell");
    if (shell && !shell.querySelector(".poe-tool-row")) {
      const row = document.createElement("div");
      row.className = "poe-tool-row no-drag";
      for (const pair of tools) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "poe-tool-btn no-drag";
        button.innerHTML = '<img alt="" src="./icons/' + pair[2] + '">';
        button.setAttribute("aria-label", pair[1]);
        button.addEventListener("pointerenter", () => showTip(button, pair[1]));
        button.addEventListener("pointerleave", () => { tip.hidden = true; });
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          window.poe2Overlay?.openTool?.(pair[0]);
        });
        row.appendChild(button);
      }
      const rate = document.createElement("button");
      rate.type = "button";
      rate.className = "poe-tool-btn no-drag";
      rate.innerHTML = '<img alt="" src="./icons/rate.png">';
      rate.setAttribute("aria-label", "Divine rate");
      rate.addEventListener("pointerenter", () => {
        showTip(rate, "Divine rate");
        window.poe2Overlay?.getDivineRate?.().then((value) => {
          const rateText = value && typeof value.chaosPerDivine === "number" ? value.chaosPerDivine.toFixed(1) : "—";
          tip.textContent = (value?.league ? value.league + " · " : "") + rateText + " chaos / divine";
        });
      });
      rate.addEventListener("pointerleave", () => { tip.hidden = true; });
      row.appendChild(rate);
      shell.insertBefore(row, shell.firstChild);
    }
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
  function fit() {
    const shell = document.querySelector(".overlay-shell");
    if (!shell || !document.body.classList.contains("poe-closed")) return;
    const height = Math.max(78, Math.ceil(shell.scrollHeight) + 8);
    if (Math.abs(window.outerHeight - height) < 12) return;
    window.poe2Overlay?.moveResizeOverlay?.({ x: window.screenX, y: window.screenY, width: window.outerWidth, height });
  }
  function status() {
    if (typeof window.poe2Overlay?.getSnapshot !== "function") return;
    window.poe2Overlay.getSnapshot().then((snap) => {
      const live = snap && snap.zoneLap;
      const closed = !live || !live.gameRunning;
      const map = !closed && live.place && !live.hasGuide && live.sceneKind !== "town";
      document.body.classList.toggle("poe-closed", closed);
      document.body.classList.toggle("poe-map", Boolean(map));
      let card = document.querySelector(".poe-map-card");
      if (!map) {
        card?.remove();
      } else {
        const shell = document.querySelector(".overlay-shell");
        if (!card && shell) {
          card = document.createElement("div");
          card.className = "poe-map-card";
          shell.appendChild(card);
        }
        if (card) {
          const safe = String(live.place).replace(/[&<>]/g, (char) => ({ "&": "&", "<": "<", ">": ">" }[char]));
          const level = live.areaLevel ? "Monster level " + live.areaLevel : "Monster level is not in the log yet";
          card.innerHTML = "<strong>" + safe + "</strong><span>" + level + "</span>";
        }
      }
      if (closed) requestAnimationFrame(fit);
    });
  }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
  setInterval(status, 1500);
  status();
})();
