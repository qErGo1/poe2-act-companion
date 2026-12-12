const tool = new URLSearchParams(location.search).get("tool") || "compass";
const api = window.poe2Overlay || {};
const KEY = "poe2-overlay-tools-v2";
const TITLES = {
  compass: "Compass",
  lap: "Zone lap",
  rate: "Divine rate",
  prices: "Prices",
  pile: "Loot pile",
  drift: "Market adviser",
  filter: "Loot filter"
};
const TYPES = ["Currency", "Fragments", "Essences", "Runes", "SoulCores", "UncutGems", "LineageSupportGems", "Omens", "Expedition", "Ritual", "Delirium", "Breach", "Abyss", "Ultimatum"];
const STAPLES = ["chaos orb", "divine orb", "exalted orb", "orb of annulment", "orb of alchemy", "regal orb"];

document.getElementById("title").textContent = TITLES[tool] || "Tool";
document.body.dataset.tool = tool;
document.getElementById("x").addEventListener("click", () => {
  if (typeof api.closeTool === "function") api.closeTool(tool);
});
document.body.classList.add("is-idle");
document.body.addEventListener("pointerenter", () => document.body.classList.remove("is-idle"));
document.body.addEventListener("pointerleave", () => document.body.classList.add("is-idle"));
function applyTheme() {
  const theme = snap && snap.config && snap.config.theme;
  document.body.classList.toggle("theme-classic", theme === "classic");
}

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
function price(divine, book, itemId) {
  const format = window.poePriceFormat;
  if (!format) return num(divine) + " div";
  return format.formatPrice(divine, format.ratesFromBook(book || loadState().book), itemId);
}
function clock(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

(() => { const st = loadState(); if (st.snaps) { delete st.snaps; saveState(st); } })();
const body = document.getElementById("body");
let snap = null;
let lap = loadState().lap || null;

const LAYOUTS = {
  "clearfell": "Boss is north. Side points of interest swap left and right of the start.",
  "grelwood": "Go straight to the first point of interest, then diagonally up or down. The zone is a diamond.",
  "the grelwood": "Go straight to the first point of interest, then diagonally up or down. The zone is a diamond.",
  "red vale": "Loop around the rust altars.",
  "the red vale": "Loop around the rust altars.",
  "grim tangle": "Head the opposite way from the entrance. If the area opens up, follow that opening to the exit.",
  "the grim tangle": "Head the opposite way from the entrance. If the area opens up, follow that opening to the exit.",
  "cemetery of the eternals": "Hug one wall, then check the other side for the tombs.",
  "mausoleum of the praetor": "Draw a line from the entrance through the wheel tile. The boss is usually at the far end, otherwise on the long wall.",
  "tomb of the consort": "Follow the centre corridors toward the top of the zone.",
  "hunting grounds": "Follow the edges. Points of interest sit in the corners.",
  "freythorn": "Make a loop. The boss arena is often opposite the entrance.",
  "ogham farmlands": "Go opposite the way you entered, through the lute box, until the exit on the far wall.",
  "ogham village": "Hug the right-hand wall from the entrance and go north to the boss.",
  "manor ramparts": "Follow the U. If it opens to the bottom left, the exit is north or northeast.",
  "the manor ramparts": "Follow the U. If it opens to the bottom left, the exit is north or northeast.",
  "ogham manor": "First floor: northeast, across the bridge, then north and southeast. Later floors: go opposite the entrance and cross the bridge.",
  "vastiri outskirts": "Match the town's lean. Hug that side wall until the narrow canyon to the boss. The path is a Z.",
  "mawdun quarry": "Hug a wall through an S, a Z, or a top-to-bottom loop, and use the bridges.",
  "mawdun mine": "From the lower corner, move toward the top corner.",
  "traitor's passage": "Go opposite the entrance toward Halani Gates. For Balbala, follow the yellow paper seals.",
  "traitors passage": "Go opposite the entrance toward Halani Gates. For Balbala, follow the yellow paper seals.",
  "halani gates": "Go opposite the way you entered and follow the bridges. The layout rotates, but it stays a straight funnel.",
  "keth": "Run one outside edge of the square, then the other edges if the exit is not there.",
  "the lost city": "Find the V-shaped bridge, cross into the next block, then go to the far wall opposite the entrance.",
  "buried shrines": "Cross the bridges and move north. The boss tile is the northerly crown.",
  "mastodon badlands": "Hug the wall opposite the waypoint to reach the Bone Pits.",
  "the bone pits": "Go straight through the bone arch, the same way you are facing, until the opening near the far wall.",
  "bone pits": "Go straight through the bone arch, the same way you are facing, until the opening near the far wall.",
  "valley of the titans": "Go straight to the sealed grotto, then run the outside edge for the ancient seals.",
  "the titan grotto": "Cross the rectangle to the opposite side, then take the long staircase bridge.",
  "titan grotto": "Cross the rectangle to the opposite side, then take the long staircase bridge.",
  "deshar": "Go opposite the entrance through the empty section, then to the furthest edge.",
  "path of mourning": "Cross to the opposite side. If you see circular buildings, cross them in groups of three.",
  "the spires of deshar": "Go straight to the opposite end for the boss checkpoint.",
  "spires of deshar": "Go straight to the opposite end for the boss checkpoint.",
  "the dreadnought": "Stay on the caravan and weave to the far end.",
  "dreadnought": "Stay on the caravan and weave to the far end.",
  "sandswept marsh": "Go opposite the entrance for the town. Run the wall for the campfire.",
  "jungle ruins": "Follow a wall to the opposite side, then the top wall to the next area.",
  "infested barrens": "Run the outside edge and tag the checkpoints before you go inside.",
  "azak bog": "The witch is in the top-right quadrant.",
  "chimeral wetlands": "Hug the outside wall. The machinarium faces west. The Temple of Chaos is north.",
  "jiquani's machinarium": "Remember the way you entered. The sanctum is on a straight line from the start of the second section.",
  "jiquani's sanctum": "In each large section, the generator is toward the back.",
  "matlan waterways": "Stand on the pressure plate that lowers the water to the next platform.",
  "the matlan waterways": "Stand on the pressure plate that lowers the water to the next platform.",
  "the drowned city": "Two blocks joined by an ambush. After the ambush, turn to the Apex. The vault is in a far corner.",
  "drowned city": "Two blocks joined by an ambush. After the ambush, turn to the Apex. The vault is in a far corner.",
  "apex of filth": "Go to the centre platform, turn left across the small bridge. The boss is on the top wall, far left or far right.",
  "temple of kopec": "The next floor is in one of the three corners. On the next floor, follow the rift direction.",
  "utzaal": "After the boss, check left and right just past the checkpoint.",
  "aggorat": "Go up onto the worship platform and keep that direction until the arch, then turn up.",
  "the black chambers": "Go left or right and up to the first bridge, weave to the second, then continue to the side opposite the entrance.",
  "black chambers": "Go left or right and up to the first bridge, weave to the second, then continue to the side opposite the entrance.",
  "isle of kin": "Leave the dock and go the opposite way. If you hit a wall, follow the wall that leads away from the exit.",
  "volcanic warrens": "The boss is on the opposite side of the entrance. Follow the long winding road to the end.",
  "whakapanu island": "The exit can be read from the layout tells. Once you know the seed, follow that edge rather than clearing the middle.",
  "singing caverns": "The zone is a circle or a diamond. The boss is opposite you, or on the left or right side of that square.",
  "ngakanu": "Pass the fence doorway, find the outer edge, and follow that edge all the way up.",
  "heart of the tribe": "Keep going north. If you see a checkpoint, turn around and go the other way."
};
function layoutLine(guide, rawName) {
  const names = [guide && guide.zone_en, guide && guide.zone_ru, rawName].filter(Boolean);
  for (const name of names) {
    const key = String(name).trim().toLowerCase();
    if (LAYOUTS[key]) return LAYOUTS[key];
    const bare = key.replace(/^the /, "");
    if (LAYOUTS[bare]) return LAYOUTS[bare];
  }
  return "";
}
function renderCompass() {
  applyTheme();
  const live = snap && snap.zoneLap;
  if (!live || !live.gameRunning) {
    body.innerHTML = '<p class="big">Game is not running</p><p class="hint">Direction appears when Path of Exile 2 is open and you are in a zone.</p>';
    compassKey = "";
    return;
  }
  if (!live.place || live.sceneKind === "waiting" || live.sceneKind === "closed") {
    body.innerHTML = '<p class="big">Not in a zone</p><p class="hint">Enter a location and this will follow the log.</p>';
    compassKey = "";
    return;
  }
  const guide = snap && (snap.currentGuideEntry || (snap.currentZone && snap.currentZone.guide)) || null;
  const zone = live.place;
  const line = layoutLine(guide, zone);
  const next = nextZoneName(guide);
  const objective = line ? "" : objectiveText(guide);
  const key = [language(), zone, line, next, objective].join("|");
  const paint = (texts) => {
    if (key !== compassKey) return;
    body.innerHTML = '<p class="big">' + esc(zone) + '</p>'
      + '<p class="kicker">' + (line || !texts[0] ? "On entry" : "Objective") + '</p>'
      + '<p class="hint">' + esc(line || texts[0] || "No layout line for this zone yet.") + '</p>'
      + '<p class="kicker">Next zone</p>'
      + '<p class="hint">' + esc(next || "\u2014") + '</p>';
  };
  if (key === compassKey) return;
  compassKey = key;
  if (objective && typeof api.translateTexts === "function") {
    api.translateTexts([objective]).then(paint, () => paint([objective]));
  } else {
    paint([objective]);
  }
}
let compassKey = "";
let knownEntries = [];
function language() {
  return snap && snap.config && snap.config.appLanguage === "en" ? "en" : "ru";
}
function nextZoneName(guide) {
  const ru = (guide && (guide.next_zone_ru || guide.next_zone_en)) || "";
  if (!ru || language() === "ru") return ru;
  if (snap && Array.isArray(snap.guideEntries) && snap.guideEntries.length) knownEntries = snap.guideEntries;
  const entries = knownEntries;
  const match = entries.find((entry) => entry && (entry.zone_ru === ru || (entry.aliases || []).includes(ru)));
  return (match && match.zone_en) || (guide && guide.next_zone_en) || ru;
}
function objectiveText(guide) {
  const items = (guide && guide.checklist) || [];
  const shown = items.find((item) => item && item.text && item.displayInOverlay !== false) || items.find((item) => item && item.text);
  return shown ? String(shown.text) : "";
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
  if (tool === "lap") renderLap();
}
function renderLap() {
  applyTheme();
  const live = snap && snap.zoneLap;
  if (!live || !live.gameRunning) {
    body.innerHTML = '<p class="big">\u2014</p><p class="hint">Game is not running</p>';
    return;
  }
  if (!live.running) {
    const where = live.sceneKind === "town" ? "In town: " + live.place : "In game, not in a zone";
    body.innerHTML = '<p class="big">\u2014</p><p class="hint">' + esc(where) + '</p>';
    return;
  }
  const end = live.frozenAt || Date.now();
  const ms = Math.max(0, end - (live.startedAt || end));
  body.innerHTML = '<p class="big">' + clock(ms) + '</p><p class="hint">' + esc(live.place || live.name) + '</p>';
}

async function pullBook(force) {
  const state = loadState();
  const cached = state.book;
  if (!force && cached && Date.now() - cached.at < 10 * 60 * 1000) return cached;
  let league = state.league || "Conquerors of Wraeclast";
  try {
    // Same league the price badges use (manual setting or auto-detected); else poe.ninja's index of the league it tracks.
    const badges = await window.poe2Overlay?.badgesGet?.();
    if (badges?.league) league = badges.league;
    else {
      const index = await fetch("https://poe.ninja/poe2/api/data/index-state", { headers: { Accept: "application/json" } }).then((r) => r.json());
      const rows = (index?.economyLeagues || []).filter((row) => row && !row.hardcore && !row.isPrivate && !/^(standard|hardcore|early access)$/i.test(row.name) && !/^hc\b/i.test(row.name));
      const found = (rows.find((row) => row.indexed) || rows[0])?.name;
      if (found) league = found;
    }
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
  // poe.ninja prices are in the page's primary currency: divine before Conquerors of Wraeclast, exalted since.
  const core0 = pages[0].core || {};
  const divLine = (pages[0].lines || []).find((line) => line.id === "divine");
  const toDiv = (page) => {
    const c = page.core || {};
    if (!c.primary || c.primary === "divine") return 1;
    if (c.rates && c.rates.divine > 0) return c.rates.divine;
    return divLine?.primaryValue > 0 ? 1 / divLine.primaryValue : 0;
  };
  const k0 = toDiv(pages[0]);
  const chaosLine = (pages[0].lines || []).find((line) => line.id === "chaos");
  const chaosDivine = typeof chaosLine?.primaryValue === "number" && k0 > 0 ? chaosLine.primaryValue * k0 : null;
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
        divine: line.primaryValue * toDiv(page),
        chaos: chaosPerDivine == null ? null : line.primaryValue * toDiv(page) * chaosPerDivine
      });
    }
  });
  const exaltedLine = (pages[0].lines || []).find((line) => line.id === "exalted");
  const rates = {
    chaos: chaosDivine > 0 ? chaosDivine : null,
    exalted: typeof exaltedLine?.primaryValue === "number" && exaltedLine.primaryValue > 0 && k0 > 0 ? exaltedLine.primaryValue * k0 : null
  };
  const book = { at: Date.now(), league, chaosPerDivine, rates, items };
  const next = { ...loadState(), league, book, lap };
  delete next.snaps; // old Price drift snapshots are no longer used
  saveState(next);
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
    <p class="big">${rate ? num(rate) + "c" : "—"}</p>
    <p class="hint">${esc(book?.league || "poe.ninja")}${book ? " · chaos per divine" : " · no prices yet"}${book?.rates?.exalted && book?.rates?.chaos ? " · 1c = " + num(book.rates.chaos / book.rates.exalted) + " ex" : ""}</p>
    <div class="row"><button type="button" class="btn" id="refresh">Refresh</button></div>`;
  document.getElementById("refresh").onclick = () => { void pullBook(true).then(renderRate); };
}

function renderPrices() {
  const book = loadState().book;
  const chosen = tracked(book);
  const cells = chosen.map((item) => {
    const unit = price(item.divine, book, item.id);
    return `<li><div class="cell"><span class="price">${unit}</span><span class="name">${esc(item.name)}</span></div></li>`;
  }).join("");
  body.innerHTML = `<ul class="cells">${cells || `<li class="hint">Waiting for poe.ninja.</li>`}</ul>
    <div class="row"><button type="button" class="btn" id="choose">Choose items</button></div>`;
  document.getElementById("choose").onclick = () => api.openTool?.("picker");
}
function tracked(book) {
  const items = book?.items || [];
  const state = loadState();
  let ids = state.tracked;
  if (!Array.isArray(ids)) {
    ids = items.filter((item) => item.category === "Currency").map((item) => item.id);
    saveState({ ...state, tracked: ids });
    notifyTracked();
  }
  const chosen = new Set(ids);
  return items.filter((item) => chosen.has(item.id));
}
function notifyTracked() {
  try { new BroadcastChannel("poe2-tools").postMessage("tracked"); } catch { /* ignore */ }
}
function renderPicker() {
  const book = loadState().book;
  const items = book?.items || [];
  const state = loadState();
  const selected = new Set(Array.isArray(state.tracked)
    ? state.tracked
    : items.filter((item) => item.category === "Currency").map((item) => item.id));
  if (!Array.isArray(state.tracked)) saveState({ ...state, tracked: [...selected] });
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.category)) groups.set(item.category, []);
    groups.get(item.category).push(item);
  }
  const blocks = [...groups.entries()].map(([category, rows]) => {
    const boxes = rows.map((item) => `<label class="pick"><input type="checkbox" data-id="${esc(item.id)}"${selected.has(item.id) ? " checked" : ""}><span>${esc(item.name)}</span><span class="pick-price">${esc(price(item.divine, book, item.id))}</span></label>`).join("");
    return `<section class="pick-group" data-group="${esc(category)}"><h2>${esc(category)}</h2><div class="pick-grid">${boxes}</div></section>`;
  }).join("");
  body.className = "picker";
  body.innerHTML = '<input id="filter" class="search" placeholder="Search" autocomplete="off"><div class="picker-list">' + (blocks || '<p class="hint">Waiting for poe.ninja.</p>') + '</div>';
  const filter = document.getElementById("filter");
  const applyFilter = () => {
    const query = filter.value.trim().toLowerCase();
    body.querySelectorAll(".pick").forEach((node) => {
      const match = !query || node.textContent.toLowerCase().includes(query);
      node.classList.toggle("is-off", !match);
    });
    body.querySelectorAll(".pick-group").forEach((group) => {
      group.classList.toggle("is-off", !group.querySelector(".pick:not(.is-off)"));
    });
  };
  filter.addEventListener("input", applyFilter);
  body.querySelectorAll("input[data-id]").forEach((node) => {
    node.addEventListener("change", () => {
      const nextState = loadState();
      const next = new Set(Array.isArray(nextState.tracked) ? nextState.tracked : [...selected]);
      if (node.checked) next.add(node.dataset.id);
      else next.delete(node.dataset.id);
      saveState({ ...nextState, tracked: [...next] });
      notifyTracked();
    });
  });
}

function pilePausedText() {
  return language() === "en"
    ? "GGG has no PoE 2 stash API yet, so the stash scan is off for now."
    : "\u0423 GGG \u043f\u043e\u043a\u0430 \u043d\u0435\u0442 API \u0442\u0430\u0439\u043d\u0438\u043a\u0430 \u0434\u043b\u044f PoE 2, \u043f\u043e\u044d\u0442\u043e\u043c\u0443 \u0441\u043a\u0430\u043d\u0438\u0440\u043e\u0432\u0430\u043d\u0438\u0435 \u0442\u0430\u0439\u043d\u0438\u043a\u0430 \u0441\u0435\u0439\u0447\u0430\u0441 \u043e\u0442\u043a\u043b\u044e\u0447\u0435\u043d\u043e.";
}
function isPilePaused(status) {
  return !status || status.paused || status.stashApiEnabled === false;
}
function renderPile() {
  const paintPaused = () => {
    body.innerHTML = '<p class="hint">' + esc(pilePausedText()) + '</p>';
  };
  if (typeof api.stashStatus === "function") {
    api.stashStatus().then((status) => {
      if (isPilePaused(status)) { paintPaused(); return; }
      startPileScan();
    }, paintPaused);
    return;
  }
  startPileScan();
}
function startPileScan() {
  body.innerHTML = '<p class="hint">Reading the stash...</p>';
  const signIn = (label) => {
    body.innerHTML = '<p class="hint">Opening the pathofexile.com sign-in window...</p>';
    const run = api.stashSignIn ? api.stashSignIn() : Promise.resolve({ ok: false, needsSession: true, message: "Sign-in is not available." });
    run.then((result) => paint(result, label)).catch((error) => paint({ ok: false, message: error.message }));
  };
  const askSession = (status) => {
    const expired = Boolean(status && status.expired);
    const title = expired ? "Session expired - Sign in" : "Sign in to pathofexile.com";
    const note = status && status.cancelled
      ? "The sign-in window was closed before the login finished."
      : expired
        ? "pathofexile.com no longer accepts the saved login."
        : "Sign in once in the app window. The session stays on this PC and is sent only to pathofexile.com.";
    body.innerHTML = '<p class="hint">' + esc(note) + '</p>'
      + '<div class="row"><button type="button" class="btn" id="signin">' + esc(title) + '</button>'
      + '<button type="button" class="btn" id="manual">Paste instead</button></div>'
      + '<div id="paste" hidden><input id="session" class="search" type="password" placeholder="POESESSID" autocomplete="off"><div class="row"><button type="button" class="btn" id="save">Save and scan</button></div></div>';
    document.getElementById("signin").onclick = () => signIn(title);
    document.getElementById("manual").onclick = () => { document.getElementById("paste").hidden = false; };
    document.getElementById("save").onclick = async () => {
      await api.stashSave?.(document.getElementById("session").value);
      document.getElementById("session").value = "";
      const result = await api.stashScan?.();
      paint(result);
    };
  };
  const paint = (status) => {
    if (!status || status.needsSession || status.expired || status.hasSession === false || status.cancelled) {
      askSession(status);
      return;
    }
    if (status.ok === false && status.message) {
      body.innerHTML = '<p class="hint">' + esc(status.message) + '</p><div class="row"><button type="button" class="btn" id="again">Try again</button></div>';
      document.getElementById("again").onclick = () => renderPile();
      return;
    }
    const book = loadState().book;
    const gain = Number(status.gain) || 0;
    body.innerHTML = '<p class="big">' + (gain > 0 ? "+" : "") + esc(price(gain, book)) + '</p><p class="hint">' + esc(price(status.perHour || 0, book)) + ' / hour since the session started. Stash is ' + esc(price(status.divine || 0, book)) + '. Gear is ignored.</p><div class="row"><button type="button" class="btn" id="scan">Scan now</button><button type="button" class="btn" id="reset">New session</button></div>';
    document.getElementById("scan").onclick = () => renderPile();
    document.getElementById("reset").onclick = async () => { await api.stashReset?.(); renderPile(); };
  };
  if (!loadState().book) void pullBook(false).catch(() => {});
  const scan = api.stashScan ? api.stashScan() : Promise.resolve({ needsSession: true });
  scan.then(paint).catch((error) => paint({ ok: false, message: error.message }));
}

// ---- Market adviser (replaces Price drift; same tool id "drift", icon and slot) ----
// 0.8.6: every footer number below comes from the same walk-forward test across 4 past PoE2 leagues
// (adviser/cycle/eval.js; liquid = 200+ div traded per 24h; costs 3/5/10% by liquidity; top 10 picks).
const ADV_MOMENTUM_NOTE = {
  liquid: "Walk-forward test on 4 past leagues: buying the 10 fastest liquid 24h risers lost 11.6% on average over the next 24h after costs (36% of picks up; \u22128.0% over 8h). Buying everything liquid lost 3.3%. For awareness, not advice.",
  thin: "Walk-forward test on 4 past leagues: buying the 10 fastest 24h risers including thin items lost 15.3% on average over the next 24h after costs (38% of picks up). Thin items are the worst case. For awareness, not advice."
};
const ADV_REBOUND_NOTE_85 = "Ranked by the 8h cross-league model. Walk-forward test on 4 past leagues (liquid items, top 10, after 3\u201310% costs): +3.0% avg over 8h (median +0.8%, 52% up, +0.5% to +4.0% by league); \u22120.3% over 24h and \u22120.7% over 48h. Buying everything liquid lost about 3.3%. Low confidence by design. Not advice.";
const ADV_REBOUND_NOTE = "Fallback ranking (rebound score) while the cross-league model is not in use. In the same 4-league test it lost 3.7\u20134.7% avg over 24h after costs with 38\u201340% of picks up, slightly worse than buying everything liquid (\u22123.3%). Treat it as a watch list. Not advice.";
let advData = null;
let advStatus = null;
let advRenderedKey = "";
function advPrefs() {
  const p = loadState().adviser || {};
  return { tab: p.tab === "momentum" ? "momentum" : "rebound", thin: Boolean(p.thin), cat: typeof p.cat === "string" ? p.cat : "" };
}
function setAdvPrefs(patch) {
  const st = loadState();
  st.adviser = { ...advPrefs(), ...patch };
  saveState(st);
  renderAdviser(true);
}
function advPct(x, digits = 0) {
  if (x == null || !Number.isFinite(x)) return "\u2014";
  const v = 100 * x;
  return (v > 0 ? "+" : v < 0 ? "\u2212" : "") + Math.abs(v).toFixed(digits) + "%";
}
function advMove(logRet) { return Number.isFinite(logRet) ? Math.exp(logRet) - 1 : null; }
function advClock(ms) {
  try { return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); } catch { return ""; }
}
function advAge(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  return m < 90 ? `${m} min` : `${(m / 60).toFixed(m < 600 ? 1 : 0)} h`;
}
function advSpark(points, rising) {
  const vals = (points || []).filter((v) => Number.isFinite(v) && v > 0);
  if (vals.length < 2) return '<svg class="adv-spark" viewBox="0 0 64 16"></svg>';
  const logs = (points || []).map((v) => (Number.isFinite(v) && v > 0 ? Math.log(v) : null));
  const ok = logs.filter((v) => v != null);
  const lo = Math.min(...ok), hi = Math.max(...ok), span = hi - lo || 1;
  const n = logs.length;
  let d = "";
  logs.forEach((v, i) => {
    if (v == null) return;
    const x = (i / (n - 1)) * 62 + 1;
    const y = 15 - ((v - lo) / span) * 14;
    d += (d ? " L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
  });
  return `<svg class="adv-spark ${rising ? "is-up" : "is-down"}" viewBox="0 0 64 16" preserveAspectRatio="none"><path d="${d}"/></svg>`;
}
function advPrice(item) {
  const format = window.poePriceFormat;
  const rates = advData && advData.rates && (advData.rates.chaos || advData.rates.exalted) ? advData.rates : (format ? format.ratesFromBook(loadState().book) : null);
  return format ? format.formatPrice(item.price, rates) : num(item.price) + " div";
}
function advFiltered(prefs) {
  const items = (advData && advData.items) || [];
  return items.filter((it) => (prefs.thin || it.liquid) && (!prefs.cat || it.cat === prefs.cat));
}
function advRowRebound(it) {
  const band = it.band ? `<span class="${it.band[0] + it.band[1] >= 0 ? "up" : "down"}">${advPct(it.band[0])}\u2026${advPct(it.band[1])}</span> <span class="muted">24h</span>` : '<span class="muted">range n/a</span>';
  const warn = it.warn && it.warn.length ? ` <span class="adv-warn">\u26a0 ${esc(it.warn.join(", "))}</span>` : "";
  return `<div class="adv-row">
    <div class="adv-top"><span class="adv-name" title="${esc(it.cat)}">${esc(it.name)}</span><span class="price">${esc(advPrice(it))}</span></div>
    <div class="adv-mid">${advSpark(it.spark, (it.mom6 || 0) >= 0)}${band}<span class="tag conf-${esc(it.conf)}">conf ${esc(it.conf)}</span><span class="tag risk-${esc(it.risk)}">risk ${esc(it.risk)}</span><span class="muted">hold ${esc(it.hold)}</span></div>
    <div class="adv-why">${esc(it.why)}${warn}</div>
    ${it.note ? `<div class="adv-curve">8h model <span class="${(it.p8 || 0) >= 0 ? "up" : "down"}">${advPct(advMove(it.p8), 1)}</span> net \u00b7 ${esc(it.note)}</div>` : ""}
  </div>`;
}
function advPhaseLine(data) {
  const ph = data && data.phase;
  if (!ph || !ph.day) return "";
  return `<div class="adv-phase">Day ${esc(String(ph.day))} of ${esc(data.league || "the league")} \u00b7 ${esc(ph.label)}</div>`;
}
function advRowMomentum(it) {
  return `<div class="adv-row">
    <div class="adv-top"><span class="adv-name" title="${esc(it.cat)}">${esc(it.name)}</span><span class="price">${esc(advPrice(it))}</span></div>
    <div class="adv-mid">${advSpark(it.spark, true)}<span class="up">${advPct(advMove(it.mom24))}</span> <span class="muted">24h</span><span class="${(it.mom6 || 0) >= 0 ? "up" : "down"}">${advPct(advMove(it.mom6))}</span> <span class="muted">6h \u00b7 ${esc(String(it.vol24))} div/24h \u00b7 risk ${esc(it.risk)}</span></div>
  </div>`;
}
function renderAdviser(force) {
  const prefs = advPrefs();
  const st = advStatus || {};
  const now = Date.now();
  const age = advData ? now - advData.dataTo : Infinity;
  const key = [prefs.tab, prefs.thin, prefs.cat, advData && advData.generatedAt, st.phase, st.have, Math.floor(age / 600000), st.lastError].join("|");
  if (!force && key === advRenderedKey) return;
  advRenderedKey = key;
  const list = advFiltered(prefs);
  const cats = [...new Set(((advData && advData.items) || []).filter((it) => prefs.thin || it.liquid).map((it) => it.cat))].sort();
  const head = `<div class="adv-bar">
      <button type="button" class="tab${prefs.tab === "rebound" ? " is-on" : ""}" data-tab="rebound">Dip recovery</button>
      <button type="button" class="tab${prefs.tab === "momentum" ? " is-on" : ""}" data-tab="momentum">Momentum (risky)</button>
    </div>
    <div class="adv-filters">
      <select id="adv-cat"><option value="">All categories</option>${cats.map((c) => `<option value="${esc(c)}"${c === prefs.cat ? " selected" : ""}>${esc(c)}</option>`).join("")}</select>
      <label class="chip"><input type="checkbox" id="adv-thin"${prefs.thin ? " checked" : ""}> Include thin items</label>
    </div>`;
  let main = "";
  if (!advData || !advData.items) {
    if (st.phase === "backfill" || st.phase === "updating" || st.phase === "starting" || st.phase === "scoring") {
      const have = st.have || 0, need = st.need || 168;
      main = `<p class="kicker">First run</p><p class="hint">Building market history: ${have} of ${need} hours downloaded (one-time, about 15 MB).</p>
        <div class="adv-progress"><span style="width:${Math.min(100, Math.round((100 * have) / need))}%"></span></div>
        <p class="hint muted">${st.phase === "scoring" ? "Scoring items now\u2026" : "The first ranking appears when this finishes, usually within 5 minutes."}</p>`;
    } else if (st.lastError) {
      main = `<p class="hint">Can't reach the Currency Exchange feed yet (${esc(st.lastError)}). Retrying every 10 minutes.</p>`;
    } else {
      main = `<p class="hint">Waiting for market data\u2026</p>`;
    }
  } else if (advData.hours <= advData.minHours) {
    main = `<p class="hint">Need ${advData.minHours - advData.hours + 1} more hour(s) of history before ranking.</p>`;
  } else if (age > 6 * 3600e3) {
    main = `<div class="adv-banner is-stale">Market data is ${esc(advAge(age))} old (last hour ended ${esc(advClock(advData.dataTo))}). The ranking is hidden until fresh data arrives.${st.lastError ? " " + esc(st.lastError) : ""}</div>`;
  } else {
    const stale = age > 2 * 3600e3 ? `<div class="adv-banner is-stale">Data is ${esc(advAge(age))} old. Showing the last ranking.</div>` : "";
    const liquidCount = advData.items.filter((it) => it.liquid).length;
    const model = advData.model === "phase85" ? "cross-league model + league clock" : advData.model === "ridge" ? "model + rebound score" : "rebound score (model starts after 7 days)";
    const status = advPhaseLine(advData) + `<p class="adv-status muted">Data to ${esc(advClock(advData.dataTo))} \u00b7 ${prefs.thin ? advData.items.length + " items" : liquidCount + " liquid items"} \u00b7 1 div = ${esc(String(Math.round(advData.exPerDiv || 0)))} ex \u00b7 ${esc(model)}</p>`;
    if (prefs.tab === "momentum") {
      const rows = list.filter((it) => Number.isFinite(it.mom24) && it.mom24 > 0).sort((a, b) => b.mom24 - a.mom24).slice(0, 15);
      main = `${stale}<div class="adv-banner is-risky">${esc(prefs.thin ? ADV_MOMENTUM_NOTE.thin : ADV_MOMENTUM_NOTE.liquid)}</div>${status}
        <div class="adv-list">${rows.map(advRowMomentum).join("") || '<p class="hint">Nothing is rising right now.</p>'}</div>`;
    } else {
      const rows = list.slice(0, 15);
      main = `${stale}${status}<div class="adv-list">${rows.map(advRowRebound).join("") || '<p class="hint">No items match these filters.</p>'}</div>
        <p class="adv-foot muted">${esc(advData.model === "phase85" ? ADV_REBOUND_NOTE_85 : ADV_REBOUND_NOTE)}</p>`;
    }
  }
  const scroll = body.querySelector(".adv-list")?.scrollTop || 0;
  body.classList.add("adv");
  body.innerHTML = head + main;
  const listNode = body.querySelector(".adv-list");
  if (listNode && !force) listNode.scrollTop = scroll;
  body.querySelectorAll(".tab").forEach((btn) => { btn.onclick = () => setAdvPrefs({ tab: btn.dataset.tab }); });
  const sel = document.getElementById("adv-cat");
  if (sel) sel.onchange = () => setAdvPrefs({ cat: sel.value });
  const thin = document.getElementById("adv-thin");
  if (thin) thin.onchange = () => setAdvPrefs({ thin: thin.checked, cat: "" });
}
async function pollAdviser() {
  if (typeof api.marketAdvice !== "function") {
    body.innerHTML = '<p class="hint">The market adviser needs the app\'s background service.</p>';
    return 60000;
  }
  try {
    const res = await api.marketAdvice(advData ? advData.generatedAt : 0);
    advStatus = res && res.status || null;
    if (res && res.advice) advData = res.advice;
  } catch { /* keep the last data */ }
  renderAdviser(false);
  const busy = !advData || (advStatus && /backfill|scoring|starting|updating/.test(advStatus.phase));
  return busy ? 3000 : 30000;
}
function startAdviser() {
  void pullBook(false).catch(() => {}); // only for the shared price format fallback
  const loop = async () => { const wait = await pollAdviser(); setTimeout(loop, wait); };
  void loop();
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
  if (tool === "lap") renderLap();
  if (tool === "rate") void pullBook(false).then(renderRate);
  if (tool === "prices") void pullBook(false).then(() => renderPrices());
  if (tool === "picker") void pullBook(false).then(renderPicker);
  if (tool === "pile") renderPile();
  if (tool === "drift") startAdviser();
  if (tool === "filter") void renderFilter();
}

if (typeof api.getSnapshot === "function") {
  api.getSnapshot().then((next) => { snap = next; if (tool === "compass" || tool === "lap") boot(); });
}
if (typeof api.onStateChanged === "function") {
  api.onStateChanged((next) => {
    snap = next;
    applyTheme();
    if (tool === "compass") renderCompass();
    if (tool === "lap") renderLap();
    if (tool === "pile") renderPile();
  });
}
setInterval(() => {
  if ((tool === "compass" || tool === "lap") && typeof api.getSnapshot === "function") {
    api.getSnapshot().then((next) => {
      snap = next;
      if (tool === "compass") renderCompass();
      if (tool === "lap") renderLap();
    });
  } else if (tool === "lap") {
    renderLap();
  }
}, 500);
window.addEventListener("storage", (event) => {
  if (event.key !== KEY) return;
  if (tool === "prices") void pullBook(false).then(renderPrices);
});
try {
  new BroadcastChannel("poe2-tools").addEventListener("message", () => {
    if (tool === "prices") void pullBook(false).then(renderPrices);
  });
} catch { /* ignore */ }
function installResize() {
  const card = document.querySelector(".card");
  if (!card || card.querySelector(".grip")) return;
  for (const edge of ["n", "s", "e", "w", "nw", "ne", "sw", "se"]) {
    const node = document.createElement("div");
    node.className = "grip " + edge;
    node.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      const origin = { x: event.screenX, y: event.screenY, left: window.screenX, top: window.screenY, width: window.outerWidth, height: window.outerHeight };
      const move = (ev) => {
        const dx = ev.screenX - origin.x;
        const dy = ev.screenY - origin.y;
        const next = { x: origin.left, y: origin.top, width: origin.width, height: origin.height };
        if (edge.includes("e")) next.width = origin.width + dx;
        if (edge.includes("s")) next.height = origin.height + dy;
        if (edge.includes("w")) { next.x = origin.left + dx; next.width = origin.width - dx; }
        if (edge.includes("n")) { next.y = origin.top + dy; next.height = origin.height - dy; }
        api.resizeTool?.(next);
      };
      const up = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    });
    card.appendChild(node);
  }
}
installResize();
boot();
if (tool === "prices" || tool === "rate") {
  setInterval(() => {
    void pullBook(false).then((book) => {
      if (tool === "prices") renderPrices();
      if (tool === "rate") renderRate(book);
    }).catch(() => { /* keep the last prices */ });
  }, 10 * 60 * 1000 + 5000);
}
