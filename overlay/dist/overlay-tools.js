(() => {
  const tools = [
    ["compass", "Compass"],
    ["lap", "Lap"],
    ["rate", "Rate"],
    ["prices", "Prices"],
    ["pile", "Pile"],
    ["drift", "Drift"]
  ];
  const style = document.createElement("style");
  style.textContent = ".overlay-tool-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}.overlay-tool-row .overlay-icon-button{width:auto;min-width:0;height:26px;padding:0 9px;border-radius:999px;font-size:11px;font-weight:650}";
  document.head.appendChild(style);
  function mount() {
    const host = document.querySelector(".hud-header");
    if (!host || host.querySelector(".overlay-tool-row")) return;
    const row = document.createElement("div");
    row.className = "overlay-tool-row no-drag";
    for (const pair of tools) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "overlay-icon-button no-drag";
      button.textContent = pair[1];
      button.title = pair[1];
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const api = window.poe2Overlay;
        if (api && typeof api.openTool === "function") api.openTool(pair[0]);
      });
      row.appendChild(button);
    }
    host.appendChild(row);
  }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
})();
