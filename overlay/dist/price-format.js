(function (root) {
  "use strict";
  // One formatter for every price in the overlay.
  // Values are in divine orbs, as poe.ninja PoE2 reports them.
  // rates: { chaos: divine value of 1 chaos, exalted: divine value of 1 exalted }.
  function trim(text) {
    return text.indexOf(".") >= 0 ? text.replace(/\.?0+$/, "") : text;
  }
  function amount(value) {
    if (value >= 100) return String(Math.round(value));
    if (value >= 10) return trim(value.toFixed(1));
    if (value >= 1) return trim(value.toFixed(1));
    if (value >= 0.1) return trim(value.toFixed(2));
    return "<0.1";
  }
  // A currency is never priced in itself: Divine Orb shows in chaos, Chaos Orb in exalted.
  const OWN_UNIT = { "Currency:divine": "div", "Currency:chaos": "c" };
  function unitFor(itemId) {
    const key = String(itemId || "");
    return OWN_UNIT[key] || OWN_UNIT["Currency:" + key.replace(/^Currency:/i, "").toLowerCase()] || "";
  }
  // itemId is optional; pass it for a single item's price so its own unit is skipped.
  function formatPrice(divine, rates, itemId) {
    const value = Number(divine);
    if (!Number.isFinite(value)) return "\u2014";
    if (value < 0) return "-" + formatPrice(-value, rates, itemId);
    if (value === 0) return "0";
    const chaos = rates && rates.chaos > 0 ? rates.chaos : null;
    const exalted = rates && rates.exalted > 0 ? rates.exalted : null;
    const own = unitFor(itemId);
    if ((value >= 1 && own !== "div") || (!chaos && !exalted)) return amount(value) + " div";
    if (chaos && value >= chaos && own !== "c") return amount(value / chaos) + "c";
    if (exalted) return amount(value / exalted) + " ex";
    if (chaos) return amount(value / chaos) + "c";
    return amount(value) + " div";
  }
  function ratesFromBook(book) {
    if (!book) return null;
    if (book.rates && (book.rates.chaos || book.rates.exalted)) return book.rates;
    const items = book.items || [];
    const find = (id) => items.find((item) => item.id === "Currency:" + id);
    const chaos = find("chaos");
    const exalted = find("exalted");
    const rates = {
      chaos: chaos ? chaos.divine : (book.chaosPerDivine > 0 ? 1 / book.chaosPerDivine : null),
      exalted: exalted ? exalted.divine : null
    };
    return rates.chaos || rates.exalted ? rates : null;
  }
  const api = { formatPrice, ratesFromBook };
  root.poePriceFormat = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
