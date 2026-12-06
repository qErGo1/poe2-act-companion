'use strict';
// Market adviser scoring job. Runs as a hidden child process (ELECTRON_RUN_AS_NODE, windowsHide),
// reads the hourly Currency Exchange digests kept in userData, writes adviser.json and exits.
// argv: <historyDir> <outFile> <league>
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { buildSeries, DIV, EX, CHAOS } = require('./market-series');
const { features, eligible, score, verdict, vwap, MIN_HISTORY_H } = require('./market-score');
const ridge = require('./market-ridge');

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

function run(dir, outFile, league) {
  const t0 = Date.now();
  const cpu0 = process.cpuUsage();
  const digests = loadDigests(dir).filter((d, _i, all) => d.h > all[all.length - 1].h - 14 * 86400);
  if (!digests.length) throw new Error('no history');
  const S = buildSeries(digests);
  const T = S.hours.length;
  const t = T - 1;
  let calib = null;
  try { calib = require('./market-calib.json'); } catch { calib = null; }
  const M = T >= RIDGE_MIN_HOURS ? ridge.fit(S, t) : null;
  const items = [];
  if (T > MIN_HISTORY_H) {
    for (const [id, s] of S.items) {
      if (id === DIV || id === EX || id === CHAOS) continue; // reference currencies are never ranked in themselves
      const f = features(s, t);
      if (!eligible(f, { minVol24: THIN_DIV_24H, minBreadth: 16, maxConc: 0.5, minPrice: 0.0005 })) continue;
      const sc = score(f);
      const pred = M ? ridge.predict(M, f) - f.cost : null;
      const v = verdict(f, sc, calib);
      const spark = [];
      for (let k = t - 162; k <= t; k += 6) { const p = vwap(s, k - 6, k); spark.push(Number.isFinite(p) ? +p.toPrecision(4) : null); }
      const m = meta(id);
      const r4 = (x) => (Number.isFinite(x) ? +x.toFixed(4) : null);
      items.push({
        id, name: m.name, cat: m.cat,
        price: +f.price.toPrecision(5), vol24: Math.round(f.vol24), liquid: f.vol24 >= LIQUID_DIV_24H,
        cost: r4(f.cost), rank: r4(M ? 0.7 * pred + 0.3 * sc.net : sc.net), pred: r4(pred), score: r4(sc.net),
        band: v.band ? v.band.map(r4) : null, conf: v.conf, risk: v.risk, hold: v.hold, why: v.why, warn: v.warn,
        mom6: r4(f.mom6), mom24: r4(f.mom24), dev7: r4(f.dev7), spark
      });
    }
  }
  items.sort((a, b) => b.rank - a.rank);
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
    model: M ? 'ridge' : 'rebound',
    fitRows: M ? M.n : 0,
    rates: { exalted: exPerDiv > 0 ? 1 / exPerDiv : null, chaos: chPerDiv > 0 ? 1 / chPerDiv : null },
    exPerDiv, chPerDiv,
    liquidFloor: LIQUID_DIV_24H,
    thinFloor: THIN_DIV_24H,
    items,
    stats: { ms: Date.now() - t0, cpuMs: Math.round((cpu.user + cpu.system) / 1000), rssMb: Math.round(process.memoryUsage().rss / 1048576), series: S.items.size }
  };
  fs.writeFileSync(outFile + '.tmp', JSON.stringify(out));
  fs.renameSync(outFile + '.tmp', outFile);
  return out;
}

if (require.main === module) {
  const [dir, outFile, league] = process.argv.slice(2);
  try {
    const out = run(dir, outFile, league || '');
    const msg = { ok: true, items: out.items.length, model: out.model, hours: out.hours, ...out.stats };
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
