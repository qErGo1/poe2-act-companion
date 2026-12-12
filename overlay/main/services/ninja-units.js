"use strict";
// poe.ninja prices are in the page's primary currency: divine in older leagues, exalted from
// "Conquerors of Wraeclast" on. These helpers turn any page into divine.
function divinePerPrimary(page) {
  const core = (page && page.core) || {};
  const primary = core.primary || "divine";
  if (primary === "divine") return 1;
  const rd = core.rates && core.rates.divine;
  if (rd > 0) return rd;
  const line = ((page && page.lines) || []).find((l) => l.id === "divine");
  return line && line.primaryValue > 0 ? 1 / line.primaryValue : null;
}
// Divine value of 1 exalted / 1 chaos / 1 divine, read from a Currency page. Null entries when missing.
function currencyDivine(page) {
  const k = divinePerPrimary(page);
  const out = { divine: 1, exalted: null, chaos: null };
  if (!k) return out;
  for (const l of (page && page.lines) || []) if ((l.id === "exalted" || l.id === "chaos") && l.primaryValue > 0) out[l.id] = l.primaryValue * k;
  const primary = (page && page.core && page.core.primary) || "divine";
  if (primary !== "divine" && out[primary] == null) out[primary] = k;
  return out;
}
// Multiplier from a page's primary currency to divine, using rates known from the Currency page.
function multiplierFor(page, known) {
  const primary = (page && page.core && page.core.primary) || "divine";
  if (primary === "divine") return 1;
  return (known && known[primary]) || divinePerPrimary(page);
}
function resolveIcon(image, base) {
  if (!image) return "";
  return /^https?:\/\//i.test(image) ? image : base + image;
}
// Pixel size of a WebP file from its header (VP8, VP8L, VP8X), or null.
function webpSize(buf) {
  if (!buf || buf.length < 30 || buf.toString("latin1", 0, 4) !== "RIFF" || buf.toString("latin1", 8, 12) !== "WEBP") return null;
  const kind = buf.toString("latin1", 12, 16);
  if (kind === "VP8X") return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  if (kind === "VP8L") { const b = buf.readUInt32LE(21); return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) }; }
  if (kind === "VP8 ") return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  return null;
}
module.exports = { divinePerPrimary, currencyDivine, multiplierFor, resolveIcon, webpSize };
