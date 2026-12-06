'use strict';
// Incremental fetch of GGG public PoE2 Currency Exchange hourly digests (no auth, CDN cached, gzip ~90 KB/hour).
// Keeps only one league, compact rows. Same storage format the overlay would keep in userData.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const UA = 'POE2ActCompanion/0.8.4 (contact: github.com/qErGo1)';
async function syncDigests(dir, league, hoursBack = 168, log = () => {}) {
  fs.mkdirSync(dir, { recursive: true });
  const lastComplete = Math.floor(Date.now() / 3600e3) * 3600 - 3600; // current hour is never available
  let fetched = 0;
  for (let h = lastComplete - (hoursBack - 1) * 3600; h <= lastComplete; h += 3600) {
    const p = path.join(dir, `${h}.json.gz`);
    if (fs.existsSync(p)) continue;
    let d = null;
    for (let a = 0; a < 3 && !d; a++) {
      try { const r = await fetch(`https://web.poecdn.com/api/currency-exchange/poe2/${h}`, { headers: { 'User-Agent': UA, 'Accept-Encoding': 'gzip' } });
        if (r.status === 404) break; if (!r.ok) throw new Error('HTTP ' + r.status); d = await r.json(); }
      catch (e) { log(`retry ${h}: ${e.message}`); await new Promise(r => setTimeout(r, 3000 * (a + 1))); }
    }
    if (!d) continue;
    if (d.next_change_id === h) break; // end of stream: hour not published yet
    const keep = [];
    for (const m of d.markets || []) { if (m.league !== league) continue; const [a, b] = m.market_pair; const g = (o, k) => (o && o[k]) || 0;
      keep.push([a, b, g(m.volume_traded, a), g(m.volume_traded, b), g(m.lowest_stock, a), g(m.lowest_stock, b), g(m.highest_stock, a), g(m.highest_stock, b), g(m.lowest_ratio, a), g(m.lowest_ratio, b), g(m.highest_ratio, a), g(m.highest_ratio, b)]); }
    fs.writeFileSync(p + '.tmp', zlib.gzipSync(JSON.stringify({ h, m: keep }))); fs.renameSync(p + '.tmp', p);
    fetched++; await new Promise(r => setTimeout(r, 400));
  }
  return { fetched, lastComplete };
}
module.exports = { syncDigests };
