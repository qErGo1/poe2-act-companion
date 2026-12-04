(() => {
  const tools = [
    ["compass", "Compass", "M12 3v3m0 12v3M3 12h3m12 0h3M12 8l2.2 4.2L12 16l-2.2-3.8L12 8z"],
    ["lap", "Zone lap", "M12 7v6l4 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z"],
    ["prices", "Prices", "M12 3v18M7 7.5c0-1.5 2-2.5 5-2.5s5 1 5 2.5-2 2.5-5 2.5-5 1-5 2.5 2 2.5 5 2.5 5-1 5-2.5"],
    ["pile", "Loot pile", "M5 8h14l-1.2 11H6.2L5 8zm2-3h10l1 3H6l1-3z"],
    ["drift", "Price drift", "M4 16l5-5 3 3 7-7M14 7h5v5"]
  ];
  const style = document.createElement("style");
  style.textContent = [
    ".poe-tool-row{display:flex;flex-wrap:nowrap;justify-content:flex-end;gap:5px;width:auto;margin:0 0 2px;position:relative;z-index:6}",
    ".poe-tool-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:26px;min-width:26px;height:26px;padding:0;border-radius:999px;border:1px solid rgba(159,112,255,.45);background:rgba(28,19,45,.78);color:#f1eaff;cursor:pointer;-webkit-app-region:no-drag}",
    ".poe-tool-btn svg{width:14px;height:14px;stroke:currentColor;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}",
    ".poe-tool-btn:hover{border-color:rgba(217,167,95,.75);color:#ffe4a6}",
    ".poe-rate-tip,.poe-game-pill{position:fixed;z-index:40;padding:6px 8px;border-radius:12px;border:1px solid rgba(159,112,255,.45);background:rgba(13,9,22,.94);color:#f1eaff;font:12px/1.3 Segoe UI,sans-serif;pointer-events:none}",
    ".poe-game-pill{position:relative;display:inline-flex;margin-left:6px;padding:2px 8px;font-size:10px;letter-spacing:.04em;text-transform:uppercase;color:#d9a75f}",
    ".poe-game-pill.is-closed{color:#f0a0a0}",
    "body.poe-idle .overlay-shell{opacity:.45}",
    "body.poe-idle .overlay-page-timer-only .overlay-shell{opacity:.75}",
    ".overlay-shell{transition:opacity .18s linear;position:relative}",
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
  const wake = () => { document.body.classList.remove("poe-idle"); clearTimeout(idleTimer); };
  const sleep = () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => document.body.classList.add("poe-idle"), 350); };
  document.addEventListener("pointerover", wake);
  document.addEventListener("pointerleave", sleep);
  document.body.classList.add("poe-idle");

  function showTip(anchor, text) {
    const box = anchor.getBoundingClientRect();
    tip.hidden = false;
    tip.textContent = text;
    tip.style.top = Math.round(box.bottom + 6) + "px";
    tip.style.left = Math.max(8, Math.round(box.left)) + "px";
  }
  function icon(path) {
    return '<svg viewBox="0 0 24 24"><path d="' + path + '"></path></svg>';
  }
  function mount() {
    const kicker = document.querySelector(".hud-zone-kicker-row");
    const host = kicker ? kicker.parentElement : document.querySelector(".hud-header");
    if (host && !host.querySelector(".poe-tool-row")) {
      const row = document.createElement("div");
      row.className = "poe-tool-row no-drag";
      for (const pair of tools) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "poe-tool-btn no-drag";
        button.innerHTML = icon(pair[2]);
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
      rate.innerHTML = icon("M12 4l2.2 4.6L19 9.2l-3.5 3.4.8 4.9L12 15.2 7.7 17.5l.8-4.9L5 9.2l4.8-.6L12 4z");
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
      if (kicker) kicker.insertAdjacentElement("afterend", row);
      else host.appendChild(row);
    }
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
  function status() {
    const kicker = document.querySelector(".hud-zone-kicker-row");
    if (!kicker || typeof window.poe2Overlay?.getSnapshot !== "function") return;
    window.poe2Overlay.getSnapshot().then((snap) => {
      const live = snap && snap.zoneLap;
      let text = "";
      let closed = false;
      if (!live || !live.gameRunning) { text = "Game closed"; closed = true; }
      else if (!live.place || live.sceneKind === "waiting") text = "Not in a zone";
      else if (live.sceneKind === "town") text = "Town";
      let pill = kicker.querySelector(".poe-game-pill");
      if (!text) { pill?.remove(); return; }
      if (!pill) { pill = document.createElement("span"); pill.className = "poe-game-pill"; kicker.appendChild(pill); }
      pill.textContent = text;
      pill.classList.toggle("is-closed", closed);
    });
  }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
  setInterval(status, 2000);
  status();
})();
