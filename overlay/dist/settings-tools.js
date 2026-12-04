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
