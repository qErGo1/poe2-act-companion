(() => {
  const tools = [
    ["compass", "Compass"],
    ["lap", "Lap"],
    ["prices", "Prices"],
    ["pile", "Pile"],
    ["drift", "Drift"]
  ];
  const style = document.createElement("style");
  style.textContent = [
    ".poe-tool-row{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:5px;width:100%;margin:4px 0 2px;position:relative;z-index:6}",
    ".poe-tool-btn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;width:auto;min-width:0;height:24px;padding:0 9px;border-radius:999px;border:1px solid rgba(159,112,255,.45);background:rgba(28,19,45,.78);color:#f1eaff;font:11px/1 Segoe UI,sans-serif;cursor:pointer;white-space:nowrap;-webkit-app-region:no-drag}",
    ".poe-tool-btn:hover{border-color:rgba(217,167,95,.7);color:#ffe4a6}",
    ".poe-rate-tip{position:fixed;z-index:40;max-width:180px;padding:6px 8px;border-radius:12px;border:1px solid rgba(159,112,255,.45);background:rgba(13,9,22,.94);color:#f1eaff;font:12px/1.3 Segoe UI,sans-serif;pointer-events:none}",
    ".poe-rate-tip b{color:#d9a75f;font-size:16px}",
    "body.poe-idle .overlay-shell{opacity:.45}",
    ".overlay-shell{transition:opacity .18s linear}"
  ].join("");
  document.head.appendChild(style);

  const tip = document.createElement("div");
  tip.className = "poe-rate-tip";
  tip.hidden = true;
  document.body.appendChild(tip);

  let idleTimer = 0;
  function wake() {
    document.body.classList.remove("poe-idle");
    clearTimeout(idleTimer);
  }
  function sleep() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => document.body.classList.add("poe-idle"), 350);
  }
  document.addEventListener("pointerover", wake);
  document.addEventListener("pointerleave", sleep);
  document.body.classList.add("poe-idle");

  function showRate(anchor) {
    const box = anchor.getBoundingClientRect();
    tip.hidden = false;
    tip.innerHTML = "<span>Divine rate</span><br><b>...</b>";
    tip.style.top = Math.round(box.bottom + 6) + "px";
    tip.style.left = Math.max(8, Math.round(box.right - 140)) + "px";
    const api = window.poe2Overlay;
    if (!api || typeof api.getDivineRate !== "function") return;
    api.getDivineRate().then((rate) => {
      const value = rate && typeof rate.chaosPerDivine === "number" ? rate.chaosPerDivine.toFixed(1) : "—";
      const league = rate && rate.league ? rate.league : "";
      tip.innerHTML = "<span>" + league + "</span><br><b>" + value + "</b> chaos / divine";
    });
  }

  function mount() {
    const kicker = document.querySelector(".hud-zone-kicker-row");
    const header = document.querySelector(".hud-header");
    const host = kicker ? kicker.parentElement : header;
    if (!host || host.querySelector(".poe-tool-row")) return;
    const row = document.createElement("div");
    row.className = "poe-tool-row no-drag";
    for (const pair of tools) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "poe-tool-btn no-drag";
      button.textContent = pair[1];
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const api = window.poe2Overlay;
        if (api && typeof api.openTool === "function") api.openTool(pair[0]);
      });
      row.appendChild(button);
    }
    const rate = document.createElement("button");
    rate.type = "button";
    rate.className = "poe-tool-btn no-drag";
    rate.textContent = "Rate";
    rate.addEventListener("pointerenter", () => showRate(rate));
    rate.addEventListener("pointerleave", () => { tip.hidden = true; });
    row.appendChild(rate);
    if (kicker) kicker.insertAdjacentElement("afterend", row);
    else host.appendChild(row);
  }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
})();
