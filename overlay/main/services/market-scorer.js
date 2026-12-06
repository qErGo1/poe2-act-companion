'use strict';
// Market adviser scoring job. Runs as a hidden child process (ELECTRON_RUN_AS_NODE, windowsHide),
// reads the hourly Currency Exchange digests kept in userData, writes adviser.json and exits.
// argv: <historyDir> <outFile> <league> [leagueStartUnix]
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { buildSeries, DIV, EX, CHAOS } = require('./market-series');
const { features, eligible, score, verdict, vwap, MIN_HISTORY_H } = require('./market-score');
const ridge = require('./market-ridge');
const phase = require('./market-phase');

// 0.8.5: cross-league model (trained on all PoE2 leagues so far) with league-age features.
let MODEL = null, CURVES = null;
try { MODEL = require('./market-model85.json'); } catch { MODEL = null; }
try { CURVES = require('./market-curves.json').groups; } catch { CURVES = null; }
const clip3 = (v) => (Number.isFinite(v) ? Math.max(-3, Math.min(3, v)) : 0);
const dot = (m, x) => m[0] + x.reduce((a, v, i) => a + v * m[i + 1], 0);
function baseX(f) { return [f.mom6, f.mom24, f.mom72, f.dev7, f.z24, Math.log(f.volRatio || 1), f.supplyChg, f.range || 0].map(clip3); }
function phaseX(f, tL, params, H) {
  const drift = phase.curveLogMove(params, tL, tL + H);
  const c24 = phase.curveLogMove(params, tL - 24, tL), c72 = phase.curveLogMove(params, tL - 72, tL);
  return [Math.log1p(tL / 24), drift, f.mom24 - c24, f.mom72 - c72, tL < 336 ? 1 : 0, tL >= 720 ? 1 : 0].map(clip3);
}
const pctTxt = (x) => { const v = 100 * (Math.exp(x) - 1); return (v >= 0 ? '+' : '\u2212') + Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0) + '%'; };

const LIQUID_DIV_24H = 200;
const THIN_DIV_24H = 20;
const RIDGE_MIN_HOURS = 168;

// Lazy hours: each digest is read from disk only while buildSeries walks it, so memory stays flat.
function loadDigests(dir) {
  const hours = fs.readdirSync(dir).map((f) => /^(\d+)\.json\.gz$/.exec(f)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => a - b);
  const read = (h) => {
    try { return JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, h + '.json.gz'))).toString()).m || []; } catch { return []; }
  };
  const full = [];
  const have = new Set(hours);
  if (!hours.length) return full;
  for (let h = hours[0]; h <= hours[hours.length - 1]; h += 3600) {
    full.push(have.has(h) ? { h, get m() { return read(h); } } : { h, m: [] });
  }
  return full;
}

let NAMES = {};
try { NAMES = require('./market-names.json'); } catch { NAMES = {}; }
function prettyId(id) {
  return id.split('/').pop().replace(/([a-z])([A-Z0-9])/g, '$1 $2');
}
function category(id, name, ninjaCat) {
  if (/^Omen of/i.test(name)) return 'Omens';
  if (ninjaCat === 'LineageSupportGems' || ninjaCat === 'UncutGems' || /\/Gems?\//.test(id)) return 'Gems';
  if (ninjaCat === 'Delirium' || /DistilledEmotion/.test(id)) return 'Emotions';
  if (/Catalyst/i.test(name)) return 'Catalysts';
  if (/Essence/i.test(name)) return 'Essences';
  if (ninjaCat === 'SoulCores') return 'Soul cores';
  if (ninjaCat) return ninjaCat;
  if (/SoulCores\/Rune/.test(id)) return 'Runes';
  if (/SoulCores\/SoulCore/.test(id)) return 'Soul cores';
  if (/SoulCores\/Idol/.test(id)) return 'Idols';
  if (/SoulCores\/Talisman/.test(id)) return 'Talismans';
  if (/\/Currency\//.test(id)) return 'Currency';
  return 'Other';
}
function meta(id) {
  const row = NAMES[id];
  const name = row ? row[0] : prettyId(id);
  return { name, cat: category(id, name, row ? row[1] : '') };
}

function run(dir, outFile, league, leagueStart) {
  const t0 = Date.now();
  const cpu0 = process.cpuUsage();
  const digests = loadDigests(dir).filter((d, _i, all) => d.h > all[all.length - 1].h - 14 * 86400);
  if (!digests.length) throw new Error('no history');
  const S = buildSeries(digests);
  const T = S.hours.length;
  const t = T - 1;
  let calib = null;
  try { calib = require('./market-calib.json'); } catch { calib = null; }
  const tL = leagueStart > 0 ? (S.hours[t] + 3600 - leagueStart) / 3600 : NaN; // league age in hours at the end of the last hour
  const ph = phase.phaseOf(tL);
  const use85 = Boolean(MODEL && CURVES && Number.isFinite(tL) && tL >= 78);
  const M = !use85 && T >= RIDGE_MIN_HOURS ? ridge.fit(S, t) : null;
  const setup = use85 && MODEL.setups && MODEL.setups.phases ? MODEL.setups.phases[ph.id] || null : null;
  const found = MODEL && MODEL.setups ? MODEL.setups.foundational : null;
  const alerts = [];
  const items = [];
  if (T > MIN_HISTORY_H) {
    for (const [id, s] of S.items) {
      if (id === DIV || id === EX || id === CHAOS) continue; // reference currencies are never ranked in themselves
      const f = features(s, t);
      if (!eligible(f, { minVol24: THIN_DIV_24H, minBreadth: 16, maxConc: 0.5, minPrice: 0.0005 })) continue;
      const sc = score(f);
      const m = meta(id);
      let pred = M ? ridge.predict(M, f) - f.cost : null;
      let p8 = null, p24 = null, p48 = null, note = null;
      if (use85) {
        const g = phase.groupOf(m.name, m.cat);
        const params = CURVES[g] || CURVES.All;
        const bx = baseX(f);
        p8 = dot(MODEL.coef[8], [...bx, ...phaseX(f, tL, params, 8)]) - f.cost;
        p24 = dot(MODEL.coef[24], [...bx, ...phaseX(f, tL, params, 24)]) - f.cost;
        p48 = dot(MODEL.coef[48], [...bx, ...phaseX(f, tL, params, 48)]) - f.cost;
        pred = p8;
        const ahead = phase.curveLogMove(params, tL, tL + 24), resid = f.mom72 - phase.curveLogMove(params, tL - 72, tL);
        const gName = CURVES[g] ? g : 'All items';
        const itemVs = `item ${Number.isFinite(resid) ? pctTxt(resid) : 'n/a'} vs curve over 72h`;
        note = tL >= 1440 - 24 ? `${gName} curve: flat past day 60 (end of the fitted range) \u00b7 ${itemVs}` : `${gName} curve ${pctTxt(ahead)} next 24h at day ${Math.floor(tL / 24) + 1} \u00b7 ${itemVs}`;
        if (setup && found && f.vol24 >= found.minVol24 && f.breadth >= found.minBreadth && found.cats.includes(m.cat) && p8 >= setup.minPred) {
          alerts.push({ id, name: m.name, cat: m.cat, price: +f.price.toPrecision(5), pred: +p8.toFixed(4), horizon: MODEL.setups.horizon + 'h',
            band: [setup.q25, setup.q75], hit: setup.hit, n: setup.n, leagues: setup.leagues,
            why: `${ph.label.charAt(0).toUpperCase() + ph.label.slice(1)}. Model expects ${pctTxt(p8)} after costs over ${MODEL.setups.horizon}h (${f.mom24 < 0 ? 'down ' + pctTxt(f.mom24).slice(1) + ' in 24h' : 'up ' + pctTxt(f.mom24).slice(1) + ' in 24h'}, ${Math.round(f.vol24)} div traded/24h).`,
            honest: `Same setup rose after costs in ${Math.round(100 * setup.hit)}% of ${setup.n} past cases across ${setup.leagues} leagues. A tendency, not a sure thing.` });
        }
      }
      const v = verdict(f, sc, calib);
      const spark = [];
      for (let k = t - 162; k <= t; k += 6) { const p = vwap(s, k - 6, k); spark.push(Number.isFinite(p) ? +p.toPrecision(4) : null); }
      const r4 = (x) => (Number.isFinite(x) ? +x.toFixed(4) : null);
      items.push({
        id, name: m.name, cat: m.cat,
        price: +f.price.toPrecision(5), vol24: Math.round(f.vol24), liquid: f.vol24 >= LIQUID_DIV_24H,
        cost: r4(f.cost), rank: r4(use85 ? p8 : M ? 0.7 * pred + 0.3 * sc.net : sc.net), pred: r4(pred), score: r4(sc.net),
        p8: r4(p8), p24: r4(p24), p48: r4(p48), note,
        band: v.band ? v.band.map(r4) : null, conf: v.conf, risk: v.risk, hold: v.hold, why: v.why, warn: v.warn,
        mom6: r4(f.mom6), mom24: r4(f.mom24), dev7: r4(f.dev7), spark
      });
    }
  }
  items.sort((a, b) => b.rank - a.rank);
  alerts.sort((a, b) => b.pred - a.pred);
  const exPerDiv = S.exPerDiv[t];
  const chPerDiv = S.chPerDiv[t];
  const cpu = process.cpuUsage(cpu0);
  const out = {
    version: 1,
    league,
    generatedAt: Date.now(),
    dataTo: (S.hours[t] + 3600) * 1000,
    hours: T,
    minHours: MIN_HISTORY_H,
    model: use85 ? 'phase85' : M ? 'ridge' : 'rebound',
    fitRows: use85 ? MODEL.rows : M ? M.n : 0,
    phase: { t: Number.isFinite(tL) ? Math.round(tL) : null, day: Number.isFinite(tL) ? Math.floor(tL / 24) + 1 : null, id: ph.id, label: ph.label, start: leagueStart || null },
    alerts: alerts.slice(0, 5),
    setups: use85 && MODEL.setups ? { horizon: MODEL.setups.horizon, current: setup ? { horizon: MODEL.setups.horizon + 'h', hit: setup.hit, n: setup.n, q25: setup.q25, q75: setup.q75, minPred: setup.minPred } : null, phases: MODEL.setups.phases } : null,
    rates: { exalted: exPerDiv > 0 ? 1 / exPerDiv : null, chaos: chPerDiv > 0 ? 1 / chPerDiv : null },
    exPerDiv, chPerDiv,
    liquidFloor: LIQUID_DIV_24H,
    thinFloor: THIN_DIV_24H,
    items,
    stats: { ms: Date.now() - t0, cpuMs: Math.round((cpu.user + cpu.system) / 1000), rssMb: Math.round(process.memoryUsage().rss / 1048576), series: S.items.size }
  };
  // 0.8.6: fallback prices for the price badges (items poe.ninja leaves out): median hourly price
  // over the last 7 days, with the units traded behind it.
  try {
    const px = {};
    for (const [id, s] of S.items) {
      const ps = []; let units = 0;
      for (let i = Math.max(0, t - 167); i <= t; i++) if (s.units[i] > 0 && Number.isFinite(s.p[i])) { ps.push(s.p[i]); units += s.units[i]; }
      if (ps.length < 2 && units < 3) continue;
      ps.sort((a, b) => a - b);
      px[id] = [+ps[Math.floor(ps.length / 2)].toPrecision(4), Math.round(units), ps.length];
    }
    const pxFile = path.join(path.dirname(outFile), 'cx-prices.json');
    fs.writeFileSync(pxFile + '.tmp', JSON.stringify({ at: Date.now(), league, px }));
    fs.renameSync(pxFile + '.tmp', pxFile);
  } catch { /* badges fall back to poe2scout */ }
  fs.writeFileSync(outFile + '.tmp', JSON.stringify(out));
  fs.renameSync(outFile + '.tmp', outFile);
  return out;
}

if (require.main === module) {
  const [dir, outFile, league, start] = process.argv.slice(2);
  try {
    const out = run(dir, outFile, league || '', Number(start) || 0);
    const msg = { ok: true, items: out.items.length, model: out.model, hours: out.hours, alerts: out.alerts.length, phase: out.phase.id, ...out.stats };
    if (process.send) process.send(msg); else console.log(JSON.stringify(msg));
    process.exitCode = 0;
  } catch (error) {
    const msg = { ok: false, error: String(error && error.message || error) };
    if (process.send) process.send(msg); else console.error(JSON.stringify(msg));
    process.exitCode = 1;
  }
  setTimeout(() => process.exit(), 50);
}
module.exports = { run };
