'use strict';
// Live top 10 from the adviser: syncs the last 7 days of GGG hourly CX digests, scores every liquid item, prints the best.
// Usage: node top10.js [--league "Forbidden Rites"] [--cat Currency] [--min-vol 20] [--n 10]
const path = require('path'), fs = require('fs');
const { syncDigests } = require('./lib/cx-fetch');
const { loadDigests, names } = require('./lib/load');
const { buildSeries, EX } = require('./lib/series');
const { features, eligible, score, verdict, vwap, DEFAULTS } = require('./lib/score');
const model = require('./lib/model');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const LEAGUE = arg('league', 'Forbidden Rites'), CAT = arg('cat', null), N = +arg('n', 10), MINV = +arg('min-vol', 200);
const SPARK = '▁▂▃▄▅▆▇█';
(async () => {
  const t0 = Date.now();
  const { fetched, lastComplete } = await syncDigests(path.join(__dirname, 'cx'), LEAGUE, 168, m => console.error(m));
  const S = buildSeries(loadDigests().filter(d => d.h > lastComplete - 21 * 86400));
  const T = S.hours.length, t = T - 1, nm = names();
  const ageMin = Math.round((Date.now() / 1000 - (S.hours[t] + 3600)) / 60);
  let calib = null; try { calib = JSON.parse(fs.readFileSync(path.join(__dirname, 'calib.json'))); } catch { }
  const exPerDiv = S.exPerDiv[t];
  const M = model.fit(S, t); // walk-forward ridge on the last 14 days; null on cold start -> hand score only
  const rows = [];
  for (const [id, s] of S.items) {
    const f = features(s, t); if (!eligible(f, { ...DEFAULTS, minVol24: MINV })) continue;
    const meta = nm(id); if (CAT && meta.cat !== CAT) continue;
    const sc = score(f); const pred = M ? model.predict(M, f) - f.cost : null;
    rows.push({ id, meta, f, sc, pred, rank: M ? 0.7 * pred + 0.3 * sc.net : sc.net, v: verdict(f, sc, calib), s });
  }
  rows.sort((a, b) => b.rank - a.rank);
  const fmtP = p => p >= 1 ? `${p.toFixed(p >= 100 ? 0 : 2)} div` : `${(p * exPerDiv).toFixed(p * exPerDiv >= 10 ? 0 : 1)} ex`;
  const pct = x => (x >= 0 ? '+' : '') + (100 * x).toFixed(0) + '%';
  console.log(`PoE2 adviser · ${LEAGUE} · data to ${new Date((S.hours[t] + 3600) * 1000).toISOString().slice(0, 16).replace('T', ' ')}Z (${ageMin} min old) · ${rows.length} liquid items scored · fetched ${fetched} new hour(s) · ${Date.now() - t0} ms`);
  console.log(`1 div = ${exPerDiv.toFixed(0)} ex = ${S.chPerDiv[t].toFixed(1)} chaos · ranking: ${M ? `0.7 x ridge (fit on ${M.n} samples, last 14d) + 0.3 x rebound score` : 'rebound score only (cold start)'} · min turnover ${MINV} div/24h\n`);
  rows.slice(0, N).forEach((r, i) => {
    const pts = []; for (let k = t - 162; k <= t; k += 6) pts.push(vwap(r.s, k - 6, k));
    const ok = pts.filter(isFinite), lo = Math.min(...ok), hi = Math.max(...ok);
    const spark = pts.map(p => isFinite(p) ? SPARK[Math.round((p - lo) / ((hi - lo) || 1) * 7)] : ' ').join('');
    const band = r.v.band ? `${pct(r.v.band[0])}..${pct(r.v.band[1])}` : 'n/a';
    console.log(`${String(i + 1).padStart(2)}. ${r.meta.name} [${r.meta.cat}]  ${fmtP(r.f.price)}  7d ${spark}`);
    console.log(`    model ${r.pred == null ? 'n/a' : pct(Math.exp(r.pred) - 1)} net 24h · score ${(100 * r.sc.net).toFixed(1)} · 24h range ${band} · conf ${r.v.conf} · risk ${r.v.risk} · hold ${r.v.hold} · turnover ${r.f.vol24.toFixed(0)} div/24h · cost ~${(100 * r.f.cost).toFixed(0)}%`);
    console.log(`    why: ${r.v.why}${r.v.warn.length ? '  ⚠ ' + r.v.warn.join(', ') : ''}`);
  });
})().catch(e => { console.error(e); process.exit(1); });
