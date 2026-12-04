(() => {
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
    if (!kinds.length) return "Ready. Open your inventory or stash in the game.";
    return "Reading: " + kinds.join(" + ") + " \u00b7 " + st.cells + " priced \u00b7 " + st.ms + " ms per frame" + (st.cells ? (s.layer ? " \u00b7 badge layer is on screen." : " \u00b7 badge layer is NOT on screen.") : ".");
  }
  function paint(s) {
    if (!card) return;
    const box = card.querySelector(".badges-toggle");
    box.checked = Boolean(s && s.enabled);
    box.disabled = false;
    card.querySelector(".badges-status").textContent = statusText(s);
  }
  function build() {
    const node = document.createElement("section");
    node.className = "settings-card price-badges-card";
    node.id = "settings-price-badges";
    node.innerHTML = '<div class="settings-card-header"><h2 class="settings-section-title">Price badges</h2></div>'
      + '<div class="checkbox-grid"><label class="toggle-card toggle-card-full"><input type="checkbox" class="badges-toggle" checked><span>Show poe.ninja prices on currency, essences, omens, runes and other non-gear items in the inventory and stash</span></label></div>'
      + '<p class="helper-text">Reads the game screen only while Path of Exile 2 is running (no input, no game files). Run the game in borderless windowed mode. Gear never gets a badge.</p>'
      + '<p class="helper-text badges-status"></p>';
    node.querySelector(".badges-toggle").addEventListener("change", (event) => {
      const box = event.currentTarget;
      box.disabled = true;
      api.badgesSet({ enabled: box.checked }).then(paint, refresh);
    });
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
