const tool = new URLSearchParams(location.search).get("tool") || "compass";
const api = window.poe2Overlay || {};
const KEY = "poe2-overlay-tools-v2";
const TITLES = {
  compass: "Compass",
  lap: "Zone lap",
  rate: "Divine rate",
  prices: "Prices",
  pile: "Loot pile",
  drift: "Price drift",
  filter: "Loot filter"
};
const TYPES = ["Currency", "Fragments", "Essences", "Runes", "SoulCores", "UncutGems"];
const STAPLES = ["chaos orb", "divine orb", "exalted orb", "orb of annulment", "orb of alchemy", "regal orb"];

document.getElementById("title").textContent = TITLES[tool] || "Tool";
document.getElementById("x").addEventListener("click", () => {
  if (typeof api.closeTool === "function") api.closeTool(tool);
});

function loadState() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function saveState(next) {
  localStorage.setItem(KEY, JSON.stringify(next));
}
function esc(value) {
  return String(value)
    .replace(/&/g, "\u0026amp;")
    .replace(/</g, "\u0026lt;")
    .replace(/>/g, "\u0026gt;")
    .replace(/"/g, "\u0026quot;");
}
function num(value) {
  if (value == null || !Number.isFinite(value)) return "—";
  if (value >= 100) return String(Math.round(value));
  if (value >= 10) return value.toFixed(1);
  return value.toFixed(2);
}
function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

const body = document.getElementById("body");
let snap = null;
let lap = loadState().lap || null;

function directionOf(guide) {
  if (!guide) return { next: "", step: "", hint: "" };
  const details = guide.details && !Array.isArray(guide.details) ? guide.details : {};
  const steps = (guide.checklist || []).filter((item) => item && item.displayInOverlay !== false && item.text);
  const speed = Array.isArray(details.overlay_speedrun) ? details.overlay_speedrun.find(Boolean) : "";
  return {
    next: guide.next_zone_ru || guide.next_zone_en || "",
    step: steps[0]?.text || "",
    hint: speed || (guide.important || []).find(Boolean) || ""
  };
}

function renderCompass() {
  const guide = snap?.currentGuideEntry || snap?.currentZone?.guide || null;
  const zone = snap?.currentZone?.rawZoneName || guide?.zone_ru || guide?.zone_en || "Zone not detected";
  const dir = directionOf(guide);
  body.innerHTML = `
    <p class="big">${esc(zone)}</p>
    <p class="kicker">Next</p>
    <p class="hint">${esc(dir.next || "—")}</p>
    <p class="kicker">Direction</p>
    <p class="hint">${esc(dir.step || dir.hint || "No route line for this zone.")}</p>`;
}

function elapsed(entry) {
  if (!entry) return 0;
  return (entry.frozenAt || Date.now()) - entry.started;
}

function onZone() {
  const zone = snap?.currentZone || {};
  const name = zone.rawZoneName || "";
  const kind = zone.sceneKind;
  const play = Boolean(name) && kind !== "town" && kind !== "login" && kind !== "unknown";
  const state = loadState();
  if (!play) {
    if (lap && !lap.frozenAt) lap = { ...lap, frozenAt: Date.now() };
  } else if (!lap || lap.name !== name) {
    const laps = lap?.name ? [{ name: lap.name, ms: elapsed(lap) }, ...(state.laps || [])].slice(0, 6) : state.laps || [];
    lap = { name, started: Date.now(), frozenAt: null };
    saveState({ ...state, lap, laps });
  } else if (lap.frozenAt) {
    lap = { ...lap, started: lap.started + (Date.now() - lap.frozenAt), frozenAt: null };
  }
  if (tool === "lap") {
    body.innerHTML = `<p class="big">${lap ? clock(elapsed(lap)) : "—"}</p><p class="hint">${esc(name || "Waiting for a zone")}</p>`;
  }
}

async function pullBook(force) {
  const state = loadState();
  const cached = state.book;
  if (!force && cached && Date.now() - cached.at < 10 * 60 * 1000) return cached;
  let league = state.league || "Forbidden Rites";
  try {
    const list = await fetch("https://poe.ninja/poe2/api/economy/leagues", { headers: { Accept: "application/json" } }).then((r) => r.json());
    const found = (list || []).map((row) => row.name || "").find((name) => name && !/^(standard|hardcore)$/i.test(name) && !/^hc\b/i.test(name));
    if (found) league = found;
  } catch { /* keep the last league */ }
  const pages = await Promise.all(TYPES.map(async (type) => {
    const url = new URL("https://poe.ninja/poe2/api/economy/exchange/current/overview");
    url.searchParams.set("league", league);
    url.searchParams.set("type", type);
    try {
      const response = await fetch(url, { headers: { Accept: "application/json" } });
      return response.ok ? response.json() : { lines: [], items: [] };
    } catch {
      return { lines: [], items: [] };
    }
  }));
  const chaosLine = (pages[0].lines || []).find((line) => line.id === "chaos");
  const chaosDivine = typeof chaosLine?.primaryValue === "number" ? chaosLine.primaryValue : null;
  const chaosPerDivine = chaosDivine > 0 ? 1 / chaosDivine : null;
  const items = [];
  pages.forEach((page, index) => {
    const names = new Map((page.items || []).map((item) => [item.id, item.name]));
    for (const line of page.lines || []) {
      if (!line.id || typeof line.primaryValue !== "number") continue;
      const name = names.get(line.id) || line.id;
      if (/bow|sword|wand|staff|mace|axe|dagger|quiver|helmet|gloves|boots|body|shield|focus|ring|amulet|belt/i.test(name)) continue;
      items.push({
        id: `${TYPES[index]}:${line.id}`,
        name,
        category: TYPES[index],
        divine: line.primaryValue,
        chaos: chaosPerDivine == null ? null : line.primaryValue * chaosPerDivine
      });
    }
  });
  const book = { at: Date.now(), league, chaosPerDivine, items };
  const snaps = state.snaps || [];
  const last = [...snaps].reverse().find((row) => row.league === league);
  if (!last || Date.now() - last.at >= 3 * 60 * 60 * 1000) {
    const prices = {};
    for (const item of items) prices[item.id] = item.divine;
    snaps.push({ at: Date.now(), league, prices });
  }
  saveState({ ...loadState(), league, book, snaps: snaps.slice(-12), lap });
  return book;
}

function staples(book) {
  const items = book?.items || [];
  const picked = STAPLES.map((name) => items.find((item) => item.name.toLowerCase() === name)).filter(Boolean);
  return picked.length ? picked : items.filter((item) => item.category === "Currency").slice(0, 6);
}

function addPile(item) {
  const state = loadState();
  const pile = state.pile || {};
  const row = pile[item.id] || { name: item.name, count: 0, divine: item.divine };
  row.count += 1;
  row.divine = item.divine;
  pile[item.id] = row;
  saveState({ ...state, pile, sessionStart: state.sessionStart || Date.now(), lap });
  renderPrices(item.id);
}

function renderRate(book) {
  const rate = book?.chaosPerDivine;
  body.innerHTML = `
    <p class="big">${rate ? num(rate) : "—"}</p>
    <p class="hint">${esc(book?.league || "poe.ninja")}${book ? "" : " · no prices yet"}</p>
    <div class="row"><button type="button" class="btn" id="refresh">Refresh</button></div>`;
  document.getElementById("refresh").onclick = () => { void pullBook(true).then(renderRate); };
}

function renderPrices(pop) {
  const book = loadState().book;
  const cells = staples(book).map((item) => {
    const unit = item.chaos != null && item.chaos < 80 ? `${num(item.chaos)}c` : `${num(item.divine)}d`;
    return `<li><button type="button" class="cell" data-id="${esc(item.id)}">${pop === item.id ? `<span class="bubble">+1</span>` : ""}<span class="price">${unit}</span><span class="name">${esc(item.name)}</span></button></li>`;
  }).join("");
  body.innerHTML = `<ul class="cells">${cells || `<li class="hint">Waiting for poe.ninja.</li>`}</ul>`;
  body.querySelectorAll("[data-id]").forEach((node) => {
    node.onclick = () => {
      const item = (book?.items || []).find((row) => row.id === node.dataset.id);
      if (item) addPile(item);
    };
  });
}

function renderPile() {
  const state = loadState();
  const rows = Object.values(state.pile || {});
  const divine = rows.reduce((sum, row) => sum + row.count * (row.divine || 0), 0);
  const hours = state.sessionStart ? Math.max(1 / 60, (Date.now() - state.sessionStart) / 3600000) : 0;
  body.innerHTML = `
    <p class="big">${num(divine)} div</p>
    <p class="hint">${hours && rows.length ? `${num(divine / hours)} div / hour` : "Click a price to count a drop."}</p>
    <div class="row"><button type="button" class="btn" id="clear">Clear</button></div>`;
  document.getElementById("clear").onclick = () => {
    const next = loadState();
    next.pile = {};
    next.sessionStart = null;
    saveState(next);
    renderPile();
  };
}

function renderDrift() {
  const state = loadState();
  const snaps = (state.snaps || []).filter((row) => row.league === state.book?.league);
  if (snaps.length < 2) {
    body.innerHTML = `<p class="hint">The first comparison appears 3 hours after the first price pull.</p>`;
    return;
  }
  const prev = snaps[snaps.length - 2].prices;
  const now = snaps[snaps.length - 1].prices;
  const rows = [];
  for (const item of state.book?.items || []) {
    if (!prev[item.id] || !now[item.id]) continue;
    const pct = ((now[item.id] - prev[item.id]) / prev[item.id]) * 100;
    if (Math.abs(pct) >= 8) rows.push({ name: item.name, pct });
  }
  rows.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  body.innerHTML = rows.slice(0, 4).map((row) => `<p class="trend"><span>${esc(row.name)}</span><span class="${row.pct >= 0 ? "up" : "down"}">${row.pct >= 0 ? "+" : ""}${row.pct.toFixed(0)}%</span></p>`).join("")
    || `<p class="hint">Nothing has moved 8% or more.</p>`;
}

async function renderFilter() {
  const notice = typeof api.getFilterNotice === "function" ? await api.getFilterNotice() : null;
  if (!notice?.tag) {
    body.innerHTML = `<p class="hint">No new FilterBlade release.</p>`;
    return;
  }
  body.innerHTML = `
    <p class="hint">${esc(notice.name || notice.tag)}</p>
    <div class="row">
      <button type="button" class="btn" id="open">Open</button>
      <button type="button" class="btn" id="hide">Hide</button>
    </div>`;
  document.getElementById("open").onclick = () => api.openExternal?.("https://www.filterblade.xyz/");
  document.getElementById("hide").onclick = () => api.dismissFilter?.(notice.tag);
}

function boot() {
  if (tool === "compass") renderCompass();
  if (tool === "lap") onZone();
  if (tool === "rate") void pullBook(false).then(renderRate);
  if (tool === "prices") void pullBook(false).then(() => renderPrices(false));
  if (tool === "pile") renderPile();
  if (tool === "drift") void pullBook(false).then(renderDrift);
  if (tool === "filter") void renderFilter();
}

if (typeof api.getSnapshot === "function") {
  api.getSnapshot().then((next) => { snap = next; if (tool === "compass" || tool === "lap") boot(); });
}
if (typeof api.onStateChanged === "function") {
  api.onStateChanged((next) => {
    snap = next;
    if (tool === "compass") renderCompass();
    if (tool === "lap") onZone();
  });
}
window.addEventListener("storage", () => {
  if (tool === "pile") renderPile();
  if (tool === "drift") renderDrift();
});
boot();
