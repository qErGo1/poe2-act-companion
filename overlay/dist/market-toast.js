(() => {
  // Market alert toast: shown inactive and click-through; only the buttons take the mouse.
  const api = window.poe2Overlay || {};
  let data = {};
  try { data = JSON.parse(new URLSearchParams(location.search).get("d") || "{}"); } catch { data = {}; }
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pct = (x) => { const v = 100 * x; return (v > 0 ? "+" : v < 0 ? "\u2212" : "") + Math.abs(v).toFixed(0) + "%"; };
  const fmt = window.poePriceFormat;
  const price = fmt ? fmt.formatPrice(data.price, data.rates, data.id) : String(data.price) + " div";
  const el = document.getElementById("toast");
  const preview = data.preview ? " \u00b7 preview" : "";
  el.innerHTML = `<p class="kicker">Market adviser \u00b7 ${esc(data.horizon)} setup${preview}</p>
    <div class="toast-head"><span class="toast-name">${esc(data.name)}</span><span class="price">${esc(price)}</span></div>
    <div class="toast-line">Past range over ${esc(data.horizon)}: <span class="${(data.band && data.band[0] + data.band[1] >= 0) ? "up" : "down"}">${data.band ? esc(pct(data.band[0]) + " \u2026 " + pct(data.band[1])) : "n/a"}</span> (middle half) \u00b7 rose in ${esc(Math.round(100 * (data.hit || 0)))}% of ${esc(data.n || 0)} past cases, after costs</div>
    <div class="toast-why">${esc(data.why || "")}</div>
    <div class="toast-honest">A historical tendency, not a certainty: prices can fall instead.</div>
    <div class="row"><button type="button" class="btn" id="open">Open adviser</button><button type="button" class="btn" id="mute">Mute this item 24h</button><button type="button" class="btn toast-close" id="dismiss">Dismiss</button></div>`;
  for (const b of document.querySelectorAll(".btn")) {
    b.addEventListener("mouseenter", () => api.marketToastMouse?.(true));
    b.addEventListener("mouseleave", () => api.marketToastMouse?.(false));
  }
  document.getElementById("open").onclick = () => api.marketToastAction?.("open", data.id);
  document.getElementById("mute").onclick = () => api.marketToastAction?.("mute", data.id);
  document.getElementById("dismiss").onclick = () => api.marketToastAction?.("dismiss", data.id);
})();
