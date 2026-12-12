(() => {
  if (!document.querySelector("link[data-pixel]")) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "./pixel.css";
    link.setAttribute("data-pixel", "");
    document.head.appendChild(link);
  }
  // Adds the pathofexile.com sign-in card to the settings window.
  const api = window.poe2Overlay || {};
  if (typeof api.poeSignIn !== "function") return;
  let card = null;
  let hidden = false;
  function statusText(status) {
    if (!status) return "Checking...";
    if (status.hasSession) return status.account ? "Signed in as " + status.account + "." : "Signed in.";
    if (status.expired) return "Session expired. Sign in again.";
    return "Not signed in. The loot pile needs a pathofexile.com login.";
  }
  function paint(status) {
    if (!card) return;
    card.querySelector(".poe-signin-status").textContent = statusText(status);
    const button = card.querySelector(".poe-signin-button");
    button.disabled = false;
    button.textContent = status && status.expired ? "Session expired - Sign in" : "Sign in to pathofexile.com";
  }
  function build() {
    const node = document.createElement("section");
    node.className = "settings-card poe-signin-card";
    node.id = "settings-poe-account";
    node.innerHTML = '<div class="settings-card-header"><h2 class="settings-section-title">Path of Exile account</h2></div>'
      + '<p class="helper-text">Sign in once in the app window. The session stays on this PC and is sent only to pathofexile.com for the loot pile.</p>'
      + '<p class="helper-text poe-signin-status">Checking...</p>'
      + '<div class="button-row"><button type="button" class="button-primary poe-signin-button">Sign in to pathofexile.com</button></div>';
    node.querySelector(".poe-signin-button").addEventListener("click", (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      button.textContent = "Waiting for the sign-in window...";
      api.poeSignIn().then(paint, () => refresh());
    });
    return node;
  }
  function refresh() {
    if (typeof api.stashStatus === "function") api.stashStatus().then(paint, () => paint(null));
  }
  function mount() {
    if (hidden) {
      if (card) { card.remove(); card = null; }
      return;
    }
    if (card && card.isConnected) return;
    const go = (status) => {
      if (!status || status.stashApiEnabled === false || status.paused) {
        hidden = true;
        if (card) { card.remove(); card = null; }
        return;
      }
      const anchor = document.getElementById("settings-updates");
      const content = document.querySelector(".settings-content");
      if (!anchor && !content) return;
      card = card || build();
      if (anchor) anchor.insertAdjacentElement("afterend", card);
      else content.appendChild(card);
      paint(status);
    };
    if (typeof api.stashStatus === "function") api.stashStatus().then(go, () => go({ stashApiEnabled: false }));
    else go({ stashApiEnabled: false });
  }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
  window.addEventListener("focus", refresh);
})();
(() => {
  // Price badges card: on/off switch and a live status line.
  const api = window.poe2Overlay || {};
  if (typeof api.badgesGet !== "function") return;
  let card = null;
  function statusText(s) {
    if (!s) return "";
    if (!s.enabled) return "Off.";
    if (!s.gameRunning) return "Waiting for Path of Exile 2.";
    const st = s.status || {};
    if (st.state === "error") return "Not working: " + (st.message || "unknown error") + ".";
    if (st.state !== "running") return "Starting...";
    const kinds = (st.panels || []).map((p) => p.kind === "quad" ? "quad stash" : p.kind === "special" ? "special stash tab" : p.kind);
    const src = s.sources ? " (" + s.priced + " items priced" + (s.sources.uniquesPriced ? ", incl. " + s.sources.uniquesPriced + " uniques" : "") + ")" : "";
    if (!kinds.length) return "Ready" + src + ". Open your inventory or stash in the game.";
    return "Reading: " + kinds.join(" + ") + " \u00b7 " + st.cells + " priced \u00b7 " + st.ms + " ms per frame" + (st.cells ? (s.layer ? " \u00b7 badge layer is on screen." : " \u00b7 badge layer is NOT on screen.") : ".");
  }
  function paint(s) {
    if (!card) return;
    const box = card.querySelector(".badges-toggle");
    box.checked = Boolean(s && s.enabled);
    box.disabled = false;
    card.querySelector(".badges-status").textContent = statusText(s);
    const input = card.querySelector(".badges-league");
    if (document.activeElement !== input) input.value = (s && s.leagueSetting) || "";
    const how = { manual: "set by you", "ninja-index": "detected from poe.ninja", poe2scout: "detected from poe2scout", "ninja-list": "detected from poe.ninja", "last-known": "last known league (detection failed)", default: "default (detection failed)" };
    card.querySelector(".badges-league-note").textContent = s && s.league
      ? "Prices are for " + s.league + " (" + (how[s.leagueSource] || "detected") + "). Leave the field empty to follow the current league automatically; type a league name exactly as poe.ninja spells it to pin one."
      : "Leave the field empty to follow the current league automatically; type a league name exactly as poe.ninja spells it to pin one.";
  }
  function build() {
    const node = document.createElement("section");
    node.className = "settings-card price-badges-card";
    node.id = "settings-price-badges";
    node.innerHTML = '<div class="settings-card-header"><h2 class="settings-section-title">Price badges</h2></div>'
      + '<div class="checkbox-grid"><label class="toggle-card toggle-card-full"><input type="checkbox" class="badges-toggle" checked><span>Show prices on currency, essences, omens, runes, other non-gear items and uniques in the inventory and stash</span></label></div>'
      + '<p class="helper-text">Reads the game screen only while Path of Exile 2 is running (no input, no game files). Run the game in borderless windowed mode. Prices: poe.ninja, with Currency Exchange history and poe2scout for items poe.ninja does not list. Uniques use poe.ninja listings and show a rough price marked ~ (a + means a Runeforged or Runemastered copy is worth much more). Rare, magic and normal gear never gets a badge.</p>'
      + '<div class="settings-field"><label for="badges-league">League</label><input id="badges-league" class="badges-league" type="text" maxlength="80" spellcheck="false" placeholder="Automatic"></div>'
      + '<p class="helper-text badges-league-note"></p>'
      + '<p class="helper-text badges-status"></p>';
    node.querySelector(".badges-toggle").addEventListener("change", (event) => {
      const box = event.currentTarget;
      box.disabled = true;
      api.badgesSet({ enabled: box.checked }).then(paint, refresh);
    });
    const input = node.querySelector(".badges-league");
    const commit = () => api.badgesSet({ league: input.value.trim() }).then(paint, refresh);
    input.addEventListener("change", commit);
    input.addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); input.blur(); } });
    return node;
  }
  function refresh() { api.badgesGet().then(paint, () => paint(null)); }
  function mount() {
    if (card && card.isConnected) return;
    const anchor = document.getElementById("settings-poe-account") || document.getElementById("settings-updates");
    const content = document.querySelector(".settings-content");
    if (!anchor && !content) return;
    card = card || build();
    if (anchor) anchor.insertAdjacentElement("afterend", card);
    else content.appendChild(card);
    refresh();
  }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
  setInterval(() => { if (card && card.isConnected && document.visibilityState === "visible") refresh(); }, 2000);
  window.addEventListener("focus", refresh);
})();
(() => {
  // Market alerts card: rare buy-setup toasts from the Market adviser.
  const api = window.poe2Overlay || {};
  if (typeof api.marketAlertsGet !== "function") return;
  let card = null;
  let busy = false;
  function paint(r) {
    if (!card || !r || !r.settings) return;
    const s = r.settings;
    card.querySelector(".ma-enabled").checked = s.enabled;
    card.querySelector(".ma-quiet").checked = s.quietInMaps;
    card.querySelector(".ma-max").value = String(s.maxPerDay);
    const slider = card.querySelector(".ma-hit");
    if (document.activeElement !== slider) slider.value = String(Math.round(s.minHit * 100));
    card.querySelector(".ma-hit-val").textContent = slider.value + "%";
    const last = (r.log || []).filter((x) => !x.preview).slice(-1)[0];
    card.querySelector(".ma-status").textContent = last
      ? "Last alert: " + last.name + " (" + new Date(last.at).toLocaleString() + ")."
      : "No alerts yet. They are rare by design: only liquid, foundational items whose setup cleared the bar in past leagues.";
  }
  function save(patch) {
    if (busy) return;
    busy = true;
    api.marketAlertsSet(patch).then((settings) => { busy = false; paint({ settings, log: [] }); refresh(); }, () => { busy = false; refresh(); });
  }
  function build() {
    const node = document.createElement("section");
    node.className = "settings-card market-alerts-card";
    node.id = "settings-market-alerts";
    let opts = "";
    for (let i = 0; i <= 5; i++) opts += '<option value="' + i + '">' + i + "</option>";
    node.innerHTML = '<div class="settings-card-header"><h2 class="settings-section-title">Market alerts</h2></div>'
      + '<div class="checkbox-grid"><label class="toggle-card toggle-card-full"><input type="checkbox" class="ma-enabled"><span>Show a small pop-up when the Market adviser finds a buy setup on a liquid, foundational item</span></label>'
      + '<label class="toggle-card toggle-card-full"><input type="checkbox" class="ma-quiet"><span>Stay quiet while I am in a map or another combat zone (show it when I am back in town or the hideout)</span></label></div>'
      + '<p class="helper-text"><label>Max alerts per day <select class="ma-max">' + opts + "</select></label></p>"
      + '<p class="helper-text"><label>Minimum historical hit rate <input type="range" class="ma-hit" min="50" max="90" step="1"> <b class="ma-hit-val"></b></label></p>'
      + '<p class="helper-text">The pop-up never takes focus, lets clicks pass through except on its buttons and hides after 15 seconds. Each item alerts at most once per 24 hours. No sound. The hit rate is how often the same setup rose after costs in past leagues, not a promise.</p>'
      + '<div class="button-row"><button type="button" class="button-primary ma-preview">Preview an alert</button></div>'
      + '<p class="helper-text ma-status"></p>';
    node.querySelector(".ma-enabled").addEventListener("change", (e) => save({ enabled: e.currentTarget.checked }));
    node.querySelector(".ma-quiet").addEventListener("change", (e) => save({ quietInMaps: e.currentTarget.checked }));
    node.querySelector(".ma-max").addEventListener("change", (e) => save({ maxPerDay: Number(e.currentTarget.value) }));
    const slider = node.querySelector(".ma-hit");
    slider.addEventListener("input", () => { node.querySelector(".ma-hit-val").textContent = slider.value + "%"; });
    slider.addEventListener("change", () => save({ minHit: Number(slider.value) / 100 }));
    node.querySelector(".ma-preview").addEventListener("click", () => api.marketAlertPreview && api.marketAlertPreview());
    return node;
  }
  function refresh() { api.marketAlertsGet().then(paint, () => {}); }
  function mount() {
    if (card && card.isConnected) return;
    const anchor = document.getElementById("settings-price-badges") || document.getElementById("settings-poe-account") || document.getElementById("settings-updates");
    const content = document.querySelector(".settings-content");
    if (!anchor && !content) return;
    card = card || build();
    if (anchor) anchor.insertAdjacentElement("afterend", card);
    else content.appendChild(card);
    refresh();
  }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
  window.addEventListener("focus", refresh);
})();
(() => {
  // Price check card: clipboard watching, auto search, optional re-open hotkey, default minimum.
  const api = window.poe2Overlay || {};
  if (typeof api.priceCheckGet !== "function") return;
  let card = null;
  function paint(s) {
    if (!card || !s) return;
    card.querySelector(".pc-watch").checked = Boolean(s.watchClipboard);
    card.querySelector(".pc-auto").checked = Boolean(s.autoSearch);
    const hk = card.querySelector(".pc-hotkey"), mp = card.querySelector(".pc-min");
    if (document.activeElement !== hk) hk.value = s.hotkey || "";
    if (document.activeElement !== mp) mp.value = s.minPercent;
    card.querySelector(".pc-note").textContent = (s.hotkeyOk === false ? "That hotkey could not be registered (already used?). " : "") + "League: " + (s.league || "automatic") + " (the Price badges League setting).";
  }
  function build() {
    const node = document.createElement("section");
    node.className = "settings-card price-check-card";
    node.id = "settings-price-check";
    node.innerHTML = '<div class="settings-card-header"><h2 class="settings-section-title">Price check</h2></div>'
      + '<div class="checkbox-grid"><label class="toggle-card toggle-card-full"><input type="checkbox" class="pc-watch"><span>Open a price check when I copy an item in the game (hover it, press Ctrl+C or Ctrl+Alt+C)</span></label>'
      + '<label class="toggle-card toggle-card-full"><input type="checkbox" class="pc-auto"><span>Search the trade site right away with the default filters (skipped while the trade rate limit needs a pause)</span></label></div>'
      + '<p class="helper-text">The overlay only reads the clipboard while Path of Exile 2 runs. It never sends keys to the game and never reads game memory: you press Ctrl+C yourself. Searches go to the official trade site with no login and follow its rate limits.</p>'
      + '<div class="settings-field"><label for="pc-hotkey">Re-open last item hotkey</label><input id="pc-hotkey" class="pc-hotkey" type="text" maxlength="30" spellcheck="false" placeholder="Off (e.g. Alt+D)"></div>'
      + '<div class="settings-field"><label for="pc-min">Default minimum, % of the rolled value</label><input id="pc-min" class="pc-min" type="number" min="50" max="100" step="5"></div>'
      + '<p class="helper-text pc-note"></p>';
    const set = (patch) => api.priceCheckSet(patch).then(paint, refresh);
    node.querySelector(".pc-watch").addEventListener("change", (e) => set({ watchClipboard: e.currentTarget.checked }));
    node.querySelector(".pc-auto").addEventListener("change", (e) => set({ autoSearch: e.currentTarget.checked }));
    node.querySelector(".pc-hotkey").addEventListener("change", (e) => set({ hotkey: e.currentTarget.value }));
    node.querySelector(".pc-min").addEventListener("change", (e) => set({ minPercent: +e.currentTarget.value }));
    return node;
  }
  function refresh() { api.priceCheckGet().then(paint, () => undefined); }
  function mount() {
    if (card && card.isConnected) return;
    const anchor = document.getElementById("settings-price-badges");
    if (!anchor) return;
    card = card || build();
    anchor.insertAdjacentElement("afterend", card);
    refresh();
  }
  new MutationObserver(mount).observe(document.body, { childList: true, subtree: true });
  mount();
  window.addEventListener("focus", refresh);
})();
