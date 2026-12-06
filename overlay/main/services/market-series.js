'use strict';
// Build hourly per-item series (prices in Divine) from compact GGG CX digests.
// Digest row: [a, b, volA, volB, loStockA, loStockB, hiStockA, hiStockB, loRatA, loRatB, hiRatA, hiRatB]
const DIV = 'Metadata/Items/Currency/CurrencyModValues';
const EX = 'Metadata/Items/Currency/CurrencyAddModToRare';
const CHAOS = 'Metadata/Items/Currency/CurrencyRerollRare';
const REFS = [DIV, EX, CHAOS];

function rateVs(rows, x) { // units of x per 1 divine this hour, from the DIV|x market
  for (const r of rows) {
    const [a, b, va, vb] = r;
    if ((a === DIV && b === x) || (b === DIV && a === x)) {
      const vDiv = a === DIV ? va : vb, vX = a === DIV ? vb : va;
      if (vDiv > 0 && vX > 0) return vX / vDiv;
    }
  }
  return null;
}

// digests: [{h, m:[rows]}] sorted by h. Returns {hours:[h...], items: Map(id -> {p:[], v:[], lo:[], hi:[], sup:[], dem:[]})}
function buildSeries(digests) {
  const hours = digests.map(d => d.h);
  const T = hours.length;
  const items = new Map();
  const get = id => {
    let s = items.get(id);
    if (!s) { s = { p: new Array(T).fill(NaN), v: new Array(T).fill(0), units: new Array(T).fill(0), lo: new Array(T).fill(NaN), hi: new Array(T).fill(NaN), sup: new Array(T).fill(NaN), dem: new Array(T).fill(NaN) }; items.set(id, s); }
    return s;
  };
  let exPerDiv = null, chPerDiv = null;
  const exS = [], chS = [];
  digests.forEach((d, t) => {
    const rows = d.m; // may be a lazy getter that reads one hour from disk
    exPerDiv = rateVs(rows, EX) || exPerDiv;
    chPerDiv = rateVs(rows, CHAOS) || chPerDiv;
    exS.push(exPerDiv); chS.push(chPerDiv);
    const perDiv = { [DIV]: 1, [EX]: exPerDiv, [CHAOS]: chPerDiv };
    const acc = new Map();
    for (const r of rows) {
      const [a, b, va, vb, lsa, lsb, hsa, hsb, lra, lrb, hra, hrb] = r;
      let ref, x, vRef, vX, supX, demRef, rl, rh;
      if (REFS.includes(a) && !REFS.includes(b)) { ref = a; x = b; vRef = va; vX = vb; supX = hsb; demRef = hsa; rl = lrb > 0 ? lra / lrb : NaN; rh = hrb > 0 ? hra / hrb : NaN; }
      else if (REFS.includes(b) && !REFS.includes(a)) { ref = b; x = a; vRef = vb; vX = va; supX = hsa; demRef = hsb; rl = lra > 0 ? lrb / lra : NaN; rh = hra > 0 ? hrb / hra : NaN; }
      else if (a === DIV || b === DIV) { // EX or CHAOS vs DIV: track them as items too (priced in div)
        const other = a === DIV ? b : a; if (other !== EX && other !== CHAOS) continue;
        ref = DIV; x = other; vRef = a === DIV ? va : vb; vX = a === DIV ? vb : va; supX = a === DIV ? hsb : hsa; demRef = a === DIV ? hsa : hsb;
        rl = rh = NaN;
      } else continue;
      const k = perDiv[ref]; if (!k) continue;
      let o = acc.get(x); if (!o) { o = { div: 0, units: 0, lo: Infinity, hi: -Infinity, sup: 0, dem: 0 }; acc.set(x, o); }
      if (vRef > 0 && vX > 0) { o.div += vRef / k; o.units += vX; }
      for (const rr of [rl, rh]) if (isFinite(rr) && rr > 0 && vX > 0) { const pd = rr / k; o.lo = Math.min(o.lo, pd); o.hi = Math.max(o.hi, pd); }
      o.sup += supX || 0; o.dem += (demRef || 0) / k;
    }
    for (const [x, o] of acc) {
      const s = get(x);
      if (o.units > 0) { s.p[t] = o.div / o.units; s.v[t] = o.div; s.units[t] = o.units; }
      if (isFinite(o.lo)) { s.lo[t] = o.lo; s.hi[t] = o.hi; }
      s.sup[t] = o.sup; s.dem[t] = o.dem;
    }
  });
  return { hours, items, exPerDiv: exS, chPerDiv: chS };
}

module.exports = { buildSeries, DIV, EX, CHAOS };
