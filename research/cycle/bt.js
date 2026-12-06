'use strict';
// Walk-forward backtest across PoE2 leagues: 0.8.4 model vs 0.8.5 (league-phase features) vs market, horizons 8/24/48h.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const SV = '/workspace/poe2-act-companion/repo/overlay/main/services';
const { buildSeries, DIV, EX, CHAOS } = require(SV + '/market-series');
const { features, eligible, score, vwap } = require(SV + '/market-score');
const phase = require(SV + '/market-phase');
const NAMES = require(SV + '/market-names.json');
const CURVES = JSON.parse(fs.readFileSync(path.join(__dirname, 'curves_model.json')));
const HIST = '/workspace/poe2-act-companion/adviser/hist';
const LEAGUES = phase.LEAGUE_STARTS.map((r) => [r.name, r.start]);
const MAXH = +(process.env.MAXH || 1440), STEP = 6, HS = [8, 24, 48];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function category(id, name, nj) {
  if (/^Omen of/i.test(name)) return 'Omens';
  if (nj === 'LineageSupportGems' || nj === 'UncutGems' || /\/Gems?\//.test(id)) return 'Gems';
  if (nj === 'Delirium' || /DistilledEmotion/.test(id)) return 'Emotions';
  if (/Catalyst/i.test(name)) return 'Catalysts';
  if (/Essence/i.test(name)) return 'Essences';
  if (nj === 'SoulCores' || /SoulCores\/SoulCore/.test(id)) return 'Soul cores';
  if (nj) return nj;
  if (/SoulCores\/Rune/.test(id)) return 'Runes';
  if (/SoulCores\/Idol/.test(id)) return 'Idols';
  if (/\/Currency\//.test(id)) return 'Currency';
  return 'Other';
}
const meta = (id) => { const r = NAMES[id]; const name = r ? r[0] : id.split('/').pop(); return { name, cat: category(id, name, r ? r[1] : '') }; };
function load(lg, st) {
  const dir = path.join(HIST, slug(lg));
  const hours = fs.readdirSync(dir).map((f) => +f.split('.')[0]).filter((h) => h >= st && h < st + MAXH * 3600).sort((a, b) => a - b);
  const have = new Set(hours), out = [];
  for (let h = st; h <= hours[hours.length - 1]; h += 3600) out.push(have.has(h) ? { h, get m() { try { return JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, h + '.json.gz')))).m; } catch { return []; } } } : { h, m: [] });
  return out;
}
// ---- features ----
const BASE = (f) => [f.mom6, f.mom24, f.mom72, f.dev7, f.z24, Math.log(f.volRatio || 1), f.supplyChg, f.range || 0];
function phaseX(f, tL, params, H) {
  const drift = phase.curveLogMove(params, tL, tL + H);
  const c24 = phase.curveLogMove(params, tL - 24, tL), c72 = phase.curveLogMove(params, tL - 72, tL);
  return [Math.log1p(tL / 24), drift, f.mom24 - c24, f.mom72 - c72, tL < 336 ? 1 : 0, tL >= 720 ? 1 : 0];
}
const clipv = (a) => a.map((v) => (Number.isFinite(v) ? Math.max(-3, Math.min(3, v)) : 0));
function ridge(X, y, lam = 5) {
  const k = X[0].length + 1, A = Array.from({ length: k }, () => new Float64Array(k)), b = new Float64Array(k);
  for (let i = 0; i < X.length; i++) { const xi = [1, ...X[i]]; for (let p = 0; p < k; p++) { b[p] += xi[p] * y[i]; for (let q = 0; q < k; q++) A[p][q] += xi[p] * xi[q]; } }
  for (let p = 1; p < k; p++) A[p][p] += (lam * X.length) / 100;
  for (let p = 0; p < k; p++) { let mx = p; for (let r = p + 1; r < k; r++) if (Math.abs(A[r][p]) > Math.abs(A[mx][p])) mx = r; [A[p], A[mx]] = [A[mx], A[p]]; [b[p], b[mx]] = [b[mx], b[p]];
    for (let r = 0; r < k; r++) if (r !== p) { const c = A[r][p] / A[p][p]; for (let q = p; q < k; q++) A[r][q] -= c * A[p][q]; b[r] -= c * b[p]; } }
  return Array.from(b, (v, p) => v / A[p][p]);
}
const dot = (m, x) => m[0] + x.reduce((a, v, i) => a + v * m[i + 1], 0);
// ---- build samples per league ----
function samples(lg, st, curves) {
  const S = buildSeries(load(lg, st));
  const T = S.hours.length, rows = [];
  for (let t = 78; t < T - 3; t += STEP) {
    for (const [id, s] of S.items) {
      if (id === DIV || id === EX || id === CHAOS) continue;
      const f = features(s, t); if (!eligible(f)) continue;
      const m = meta(id), g = phase.groupOf(m.name, m.cat);
      const params = curves[g] || curves.All;
      const entry = vwap(s, t, t + 3);
      const y = {};
      for (const H of HS) { if (t + H + 3 >= T) continue; const ex = vwap(s, t + H - 3, t + H + 3); if (entry > 0 && ex > 0) y[H] = Math.log(ex / entry); }
      const tL = t + 1; // league age at the end of hour t
      rows.push({ lg, t, id, name: m.name, cat: m.cat, g, f, sc: score(f).net, base: clipv(BASE(f)), ph: { 8: clipv(phaseX(f, tL, params, 8)), 24: clipv(phaseX(f, tL, params, 24)), 48: clipv(phaseX(f, tL, params, 48)) }, y });
    }
  }
  return { rows, T };
}
module.exports = { LEAGUES, samples, ridge, dot, CURVES, HS, STEP };
if (require.main === module) {
  const t0 = Date.now();
  const cache = {};
  for (const [lg, st] of LEAGUES) {
    const curves = CURVES.by_test_league[lg] || CURVES.ALL; // curves fit on EARLIER leagues only
    const { rows, T } = samples(lg, st, curves);
    cache[lg] = rows.map((r) => ({ lg: r.lg, t: r.t, id: r.id, name: r.name, cat: r.cat, g: r.g, vol24: r.f.vol24, cost: r.f.cost, mom24: r.f.mom24, mom6: r.f.mom6, breadth: r.f.breadth, sc: r.sc, base: r.base, ph: r.ph, y: r.y }));
    console.log(lg, 'hours', T, 'rows', rows.length, Math.round((Date.now() - t0) / 1000) + 's');
  }
  fs.writeFileSync(path.join(__dirname, 'samples.json'), JSON.stringify(cache));
}
