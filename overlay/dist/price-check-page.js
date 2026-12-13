(() => {
  "use strict";
  // Price check panel. Shows the copied item's mods with checkboxes and min/max, searches trade2 through
  // the main process (which enforces GGG's rate limits) and opens the trade site on request.
  const api = window.poePriceCheck;
  const fmt = window.poePriceFormat;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let state = null, filters = null, rates = null, busy = false, coolUntil = 0;
  const num = (v) => (v == null || !isFinite(v) ? "" : String(Math.round(v * 100) / 100));
  const price = (divine, id) => {
    if (divine == null) return "—";
    if (id === "Currency:exalted" && rates && rates.chaos) return (Math.round(divine / rates.chaos * 100) / 100) + "c"; // never price a currency in itself
    return fmt ? fmt.formatPrice(divine, rates, id) : divine.toFixed(2) + " div";
  };

  function renderHead() {
    const it = state.item;
    const n = $("name");
    n.textContent = it.name ? `${it.name}` : it.typeLine || it.baseType;
    n.className = "name " + String(it.rarity || "").toLowerCase();
    const bits = [it.name ? it.baseType : null, it.itemClass, it.itemLevel ? "ilvl " + it.itemLevel : null, state.league].filter(Boolean);
    $("sub").textContent = bits.join(" · ");
  }
  function renderExchange() {
    const it = state.item;
    const n = state.ninja;
    $("body").innerHTML = `<div class="kick">poe.ninja</div>`
      + (n ? `<div class="ninja">${esc(price(n.divine, n.id))}</div><div class="msg">per ${esc(it.typeLine)}${it.stack ? ` · stack ${it.stack.size}/${it.stack.max} ≈ <span class="num-mono">${esc(price(n.divine * it.stack.size))}</span>` : ""}</div>`
        : `<div class="msg">No poe.ninja price for ${esc(it.typeLine)} yet.</div>`)
      + `<div class="msg">Currency and other exchange items trade on the Currency Exchange. "Open on trade" opens it for this item.</div>`;
    $("search").style.display = "none";
  }
  function modRow(s, i) {
    const tag = s.type !== "explicit" ? `<span class="tag">${esc(s.type)}</span>` : "";
    const rng = s.range ? `<span class="rng">${num(s.range[0])}–${num(s.range[1])}${s.tier ? " T" + s.tier : ""}</span>` : (s.tier ? `<span class="rng">T${s.tier}</span>` : "");
    const hasVal = s.value != null;
    return `<div class="mod ${s.enabled ? "" : "off"}" data-i="${i}"><input type="checkbox" data-k="en" ${s.enabled ? "checked" : ""}>`
      + `<div class="txt">${tag}${esc(s.text).replace(/\n/g, "<br>")}${rng}</div>`
      + (hasVal ? `<input class="num" data-k="min" placeholder="min" value="${num(s.min)}"><input class="num" data-k="max" placeholder="max" value="${num(s.max)}">` : `<span></span><span></span>`) + `</div>`;
  }
  function renderSearch() {
    const f = filters, it = state.item;
    let h = "";
    if (state.dataError) h += `<div class="err">${esc(state.dataError)}</div>`;
    const dps = state.dps, wf = f.weapon;
    if (dps) {
      h += `<div class="kick">Damage per second · ${num(dps.aps)} attacks/s${dps.quality ? ` · ${dps.quality}% quality` : ""}</div><div class="dps">`
        + (dps.hasPhysical ? `<div><div class="l">Physical</div><div class="v">${dps.pdps}</div></div>` : "")
        + (dps.hasElemental ? `<div><div class="l">Elemental</div><div class="v">${dps.edps}</div></div>` : "")
        + (dps.hasChaos ? `<div><div class="l">Chaos</div><div class="v">${dps.cdps}</div></div>` : "")
        + `<div><div class="l">Total</div><div class="v">${dps.total}</div></div></div>`;
      if (wf) {
        const row = (k, label) => wf[k] && wf[k].min != null ? `<label><input type="checkbox" data-dps="${k}" ${wf[k].enabled ? "checked" : ""}>${label} ≥ <input class="num" data-dpsmin="${k}" value="${num(wf[k].min)}"></label>` : "";
        const rows = (wf.dps && wf.dps.min != null ? row("dps", "Total DPS") : "") + row("pdps", "pDPS") + row("edps", "eDPS");
        if (rows) h += `<div class="opts dps-f">${rows}</div>` + (dps.quality20 > dps.quality ? `<div class="msg small">DPS minimums use physical damage at ${dps.quality20}% quality, like Exiled Exchange 2.</div>` : "");
      }
    }
    h += `<div class="kick">Modifiers</div>` + (f.stats.length ? f.stats.map(modRow).join("") : `<div class="msg">No searchable modifiers.</div>`);
    if (state.unmatched && state.unmatched.length) h += `<div class="msg">Not on the trade site's stat list: ${state.unmatched.map(esc).join("; ")}</div>`;
    h += `<div class="kick">Item</div><div class="opts">`
      + (f.category ? `<label><input type="checkbox" id="o-base" ${f.useBase ? "checked" : ""}>Base: ${esc(f.baseType)}</label>` : `<label>Base: ${esc(f.baseType)}</label>`)
      + (it.itemLevel ? `<label><input type="checkbox" id="o-ilvl" ${f.ilvl.enabled ? "checked" : ""}>iLvl ≥ <input class="num" id="v-ilvl" value="${num(f.ilvl.min)}"></label>` : "")
      + (it.quality ? `<label><input type="checkbox" id="o-q" ${f.quality.enabled ? "checked" : ""}>Quality ≥ <input class="num" id="v-q" value="${num(f.quality.min)}"></label>` : "")
      + (it.sockets ? `<label><input type="checkbox" id="o-s" ${f.sockets.enabled ? "checked" : ""}>Rune sockets ≥ <input class="num" id="v-s" value="${num(f.sockets.min)}"></label>` : "")
      + `<label>Corrupted <select id="o-cor"><option value="">Any</option><option value="true" ${f.corrupted === "true" ? "selected" : ""}>Yes</option><option value="false" ${f.corrupted === "false" ? "selected" : ""}>No</option></select></label>`
      + `<label>Rarity <select id="o-rar"><option value="">Any non-unique</option>${["normal", "magic", "rare", "unique"].map((r) => `<option value="${r}" ${f.rarity === r ? "selected" : ""}>${r[0].toUpperCase() + r.slice(1)}</option>`).join("")}</select></label>`
      + `<label>Sellers <select id="o-st"><option value="online" ${f.status === "online" ? "selected" : ""}>Online</option><option value="instant" ${f.status === "instant" ? "selected" : ""}>Instant buyout</option><option value="any" ${f.status === "any" ? "selected" : ""}>Instant + in person</option></select></label>`
      + `</div><div id="results"></div>`;
    $("body").innerHTML = h;
    $("search").style.display = "";
    bind();
  }
  function bind() {
    for (const row of document.querySelectorAll(".mod")) {
      const s = filters.stats[+row.dataset.i];
      row.querySelector('[data-k="en"]').onchange = (e) => { s.enabled = e.target.checked; row.classList.toggle("off", !s.enabled); };
      for (const k of ["min", "max"]) { const el = row.querySelector(`[data-k="${k}"]`); if (el) el.oninput = () => { s[k] = el.value === "" ? null : +el.value; if (!s.enabled) { s.enabled = true; row.classList.remove("off"); row.querySelector('[data-k="en"]').checked = true; } }; }
    }
    const on = (id, fn) => { const el = $(id); if (el) el.addEventListener("change", fn); };
    on("o-base", (e) => { filters.useBase = e.target.checked; });
    on("o-ilvl", (e) => { filters.ilvl.enabled = e.target.checked; });
    on("v-ilvl", (e) => { filters.ilvl.min = +e.target.value || null; filters.ilvl.enabled = true; $("o-ilvl").checked = true; });
    on("o-q", (e) => { filters.quality.enabled = e.target.checked; });
    on("v-q", (e) => { filters.quality.min = +e.target.value || null; filters.quality.enabled = true; $("o-q").checked = true; });
    on("o-s", (e) => { filters.sockets.enabled = e.target.checked; });
    on("v-s", (e) => { filters.sockets.min = +e.target.value || null; filters.sockets.enabled = true; $("o-s").checked = true; });
    on("o-cor", (e) => { filters.corrupted = e.target.value || null; });
    on("o-rar", (e) => { filters.rarity = e.target.value || null; });
    on("o-st", (e) => { filters.status = e.target.value; });
    for (const el of document.querySelectorAll("[data-dps]")) el.addEventListener("change", (e) => { filters.weapon[el.dataset.dps].enabled = e.target.checked; });
    for (const el of document.querySelectorAll("[data-dpsmin]")) el.addEventListener("input", () => {
      const w = filters.weapon[el.dataset.dpsmin];
      w.min = el.value === "" ? null : +el.value;
      if (!w.enabled) { w.enabled = true; const cb = document.querySelector(`[data-dps="${el.dataset.dpsmin}"]`); if (cb) cb.checked = true; }
    });
  }
  function renderResults(r) {
    const box = $("results");
    if (!box) return;
    if (r.error) {
      const why = r.error === "login" ? "The trade site asked for a login for this search. Use \"Open on trade\" to search in your browser."
        : r.error === "rate" || r.error === "cooldown" ? "Rate limit: waiting before the next search." : r.error;
      box.innerHTML = `<div class="err">${esc(why)}</div>`;
      return;
    }
    rates = r.rates || rates;
    const s = r.summary;
    let h = `<div class="kick">Listings · ${r.total} found</div>`;
    if (s) h += `<div class="summary"><div><div class="l">Lowest</div><div class="v">${esc(price(s.min))}</div></div><div><div class="l">Median of ${s.n}</div><div class="v">${esc(price(s.median))}</div></div></div>`;
    if (!r.rows.length) h += `<div class="msg">Nothing listed with these filters. Untick some modifiers or lower the minimums.</div>`;
    for (const row of r.rows) {
      const hits = row.mods.filter((m) => m.hit);
      h += `<div class="row"><span class="p">${row.amount != null ? esc(row.amount + " " + row.currency) : "—"}</span><span class="a">${esc(row.account)}</span>`
        + `<span class="m">${row.ilvl ? "i" + row.ilvl : ""}</span><span class="m">${row.ageMin == null ? "" : row.ageMin < 60 ? row.ageMin + "m" : row.ageMin < 2880 ? Math.round(row.ageMin / 60) + "h" : Math.round(row.ageMin / 1440) + "d"}</span>`
        + (hits.length ? `<div class="hits">${hits.map((m) => `<b>${esc(m.text)}</b>`).join(" · ")}</div>` : "") + `</div>`;
    }
    box.innerHTML = h;
  }
  function tickCool() {
    const left = coolUntil - Date.now();
    $("cool").textContent = left > 0 ? `cooldown ${Math.ceil(left / 1000)}s` : "";
    $("search").disabled = busy || left > 0;
  }
  setInterval(tickCool, 250);
  api.on("pc:item", (s) => {
    state = s; filters = s.filters ? JSON.parse(JSON.stringify(s.filters)) : null; rates = (s.ninja && s.ninja.rates) || rates;
    coolUntil = Date.now() + (s.cooldownMs || 0);
    renderHead();
    if (s.mode === "exchange") renderExchange(); else renderSearch();
    document.querySelector(".body").scrollTop = 0;
  });
  api.on("pc:results", (r) => { coolUntil = Date.now() + (r.cooldownMs || 0); renderResults(r); });
  api.on("pc:busy", (b) => { busy = b.busy; $("search").textContent = busy ? "Searching…" : "Search"; tickCool(); });
  api.on("pc:cooldown", (c) => { coolUntil = Math.max(coolUntil, Date.now() + c.ms); tickCool(); });
  $("search").onclick = () => { if (filters) void api.invoke("pc:search", filters); };
  $("open").onclick = () => { void api.invoke("pc:open", filters); };
  $("close").onclick = () => { void api.invoke("pc:close"); };
  $("pin").onclick = (e) => { const on = !e.currentTarget.classList.contains("on"); e.currentTarget.classList.toggle("on", on); void api.invoke("pc:pin", on); };
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") void api.invoke("pc:close"); });
  // Min/max fields: ask for keyboard focus only while one is being edited, then hand it back to the game.
  document.addEventListener("mousedown", (e) => {
    const t = e.target;
    if (t && (t.matches("input.num") || t.matches("select"))) void api.invoke("pc:edit", true);
    else if (t && !t.closest("input.num, select")) void api.invoke("pc:edit", false);
  }, true);
  document.addEventListener("focusout", (e) => { if (e.target && e.target.matches && e.target.matches("input.num")) void api.invoke("pc:edit", false); });
})();
