'use strict';
// Walk-forward backtest on GGG hourly CX history: buy top N at t (VWAP of next 3h), sell at t+H (VWAP t+H-3..t+H+3), net of cost.
const fs = require('fs');
const { loadDigests } = require('./lib/load');
const { buildSeries } = require('./lib/series');
const { features, eligible, score, vwap } = require('./lib/score');
const COST = process.env.COST || 'tier'; const N = +(process.env.N || 10), STEP = 6, START = 96;
const digests = loadDigests();
const S = buildSeries(digests);
const T = S.hours.length;
console.log(`hours=${T} (${new Date(S.hours[0] * 1000).toISOString().slice(0, 13)} .. ${new Date(S.hours[T - 1] * 1000).toISOString().slice(0, 13)}Z) items=${S.items.size}`);

const FEATS = ['mom6', 'mom24', 'mom72', 'dev7', 'z24', 'lvr', 'supplyChg', 'range'];
const fx = f => [f.mom6, f.mom24, f.mom72, f.dev7, f.z24, Math.log(f.volRatio || 1), f.supplyChg, f.range || 0].map(v => isFinite(v) ? Math.max(-3, Math.min(3, v)) : 0);

const rows = []; // {t, id, f, sc, fwd:{24,48}}
for (let t = START; t < T - 3; t += STEP) {
  for (const [id, s] of S.items) {
    const f = features(s, t); if (!eligible(f)) continue;
    const sc = score(f);
    const entry = vwap(s, t, t + 3);
    const fwd = {};
    for (const H of [24, 48]) { if (t + H + 3 >= T) continue; const exit = vwap(s, t + H - 3, t + H + 3); if (isFinite(entry) && isFinite(exit)) fwd[H] = Math.log(exit / entry) - (COST === 'gross' ? 0 : COST === 'roll' ? f.costRoll : f.cost); }
    const chase = Math.log(vwap(s, t - 3, t) / vwap(s, t - 6, t - 3));
    rows.push({ t, id, f, sc, fwd, chase: isFinite(chase) ? chase : -9, x: fx(f) });
  }
}
const byT = new Map(); for (const r of rows) { if (!byT.has(r.t)) byT.set(r.t, []); byT.get(r.t).push(r); }

// walk-forward ridge: train on rows whose 24h outcome was known by t
function ridge(X, y, lam = 5) {
  const k = X[0].length + 1, A = Array.from({ length: k }, () => new Array(k).fill(0)), b = new Array(k).fill(0);
  for (let i = 0; i < X.length; i++) { const xi = [1, ...X[i]]; for (let p = 0; p < k; p++) { b[p] += xi[p] * y[i]; for (let q = 0; q < k; q++) A[p][q] += xi[p] * xi[q]; } }
  for (let p = 1; p < k; p++) A[p][p] += lam * X.length / 100;
  for (let p = 0; p < k; p++) { let mx = p; for (let r = p + 1; r < k; r++) if (Math.abs(A[r][p]) > Math.abs(A[mx][p])) mx = r; [A[p], A[mx]] = [A[mx], A[p]]; [b[p], b[mx]] = [b[mx], b[p]];
    for (let r = 0; r < k; r++) if (r !== p) { const c = A[r][p] / A[p][p]; for (let q = p; q < k; q++) A[r][q] -= c * A[p][q]; b[r] -= c * b[p]; } }
  return b.map((v, p) => v / A[p][p]);
}
const ex = r => r.fwd; // alias
const results = {}; const add = (name, H, t, picks, mkt) => { (results[name + '@' + H] ||= []).push({ t, picks, mkt }); };
let model = null, lastFit = -1;
for (const [t, rs] of byT) {
  if (t - lastFit >= 24) { const tr = rows.filter(r => r.t + 27 <= t && r.fwd[24] !== undefined); if (tr.length > 2000 && (t - START) >= 7 * 24) { model = ridge(tr.map(r => r.x), tr.map(r => Math.max(-1, Math.min(1, r.fwd[24])))); lastFit = t; } }
  for (const H of [24, 48]) {
    const ok = rs.filter(r => r.fwd[H] !== undefined); if (ok.length < N * 3) continue;
    const mkt = ok.reduce((a, r) => a + r.fwd[H], 0) / ok.length;
    const top = (key, filt = () => true) => ok.filter(filt).sort((a, b) => key(b) - key(a)).slice(0, N);
    add('adviser', H, t, top(r => r.sc.net), mkt);
    add('adviser(net>0 only)', H, t, top(r => r.sc.net, r => r.sc.net > 0), mkt);
    add('adviser, liquid (>=200 div/24h)', H, t, top(r => r.sc.net, r => r.f.vol24 >= 200), mkt);
    add('market, liquid (>=200 div/24h)', H, t, ok.filter(r => r.f.vol24 >= 200), mkt);
    add('drift-tool (top 3h risers >=8%)', H, t, top(r => r.chase, r => r.chase >= Math.log(1.08)), mkt);
    add('top 24h risers', H, t, top(r => r.f.mom24), mkt);
    add('top 24h risers, liquid', H, t, top(r => r.f.mom24, r => r.f.vol24 >= 200), mkt);
    add('dip-buy (top 24h fallers)', H, t, top(r => -r.f.mom24), mkt);
    add('dip-buy, liquid', H, t, top(r => -r.f.mom24, r => r.f.vol24 >= 200), mkt);
    add('drift-tool, liquid', H, t, top(r => r.chase, r => r.chase >= Math.log(1.08) && r.f.vol24 >= 200), mkt);
    if (model) { const pr = r => model[0] + r.x.reduce((a, v, i) => a + v * model[i + 1], 0) - r.f.cost;
      add('ridge (walk-forward)', H, t, top(pr), mkt); add('ridge, liquid', H, t, top(pr, r => r.f.vol24 >= 200), mkt);
      add('ridge, liquid, top 5', H, t, top(pr, r => r.f.vol24 >= 200).slice(0, 5), mkt); }
    add('market (all liquid, equal-wt)', H, t, ok, mkt);
  }
}
const pct = x => (100 * (Math.exp(x) - 1)).toFixed(2).padStart(7) + '%';
console.log(`N=${N}, decisions every ${STEP}h, rows=${rows.length}; cost model=${COST} (tier: 3%/5%/10% round trip by turnover; roll: 2%+half Roll spread; gross: none), per pick, simple %`);
console.log('strategy'.padEnd(36), 'H', 'periods', 'picks', ' mean/pick', ' median', ' hit%', ' beat-mkt%', ' t(indep)');
const summary = {};
for (const [k, ps] of Object.entries(results)) {
  const [name, H] = k.split('@'); const all = ps.flatMap(p => p.picks.map(r => r.fwd[H])); if (!all.length) continue;
  const per = ps.filter(p => p.picks.length).map(p => p.picks.reduce((a, r) => a + r.fwd[H], 0) / p.picks.length);
  const beat = ps.filter(p => p.picks.length).filter(p => p.picks.reduce((a, r) => a + r.fwd[H], 0) / p.picks.length > p.mkt).length / per.length;
  const ind = per.filter((_, i) => i % (H / STEP) === 0); const m = ind.reduce((a, b) => a + b, 0) / ind.length; const sd = Math.sqrt(ind.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, ind.length - 1));
  const srt = [...all].sort((a, b) => a - b); const mean = all.reduce((a, b) => a + b, 0) / all.length;
  summary[k] = { mean, hit: all.filter(x => x > 0).length / all.length, n: all.length };
  console.log(name.padEnd(36), H, String(per.length).padStart(7), String(all.length).padStart(6), pct(mean), pct(srt[srt.length >> 1]), (100 * all.filter(x => x > 0).length / all.length).toFixed(0).padStart(5), (100 * beat).toFixed(0).padStart(9), (m / (sd / Math.sqrt(ind.length))).toFixed(2).padStart(8));
}
const half = [...byT.keys()][Math.floor(byT.size / 2)];
console.log('\nstability (24h, mean net/pick, first half | second half; split at ' + new Date(S.hours[half] * 1000).toISOString().slice(0, 10) + '):');
for (const [k, ps] of Object.entries(results)) { if (!k.endsWith('@24')) continue; const m = a => { const x = a.flatMap(p => p.picks.map(r => r.fwd[24])); return x.length ? pct(x.reduce((u, v) => u + v, 0) / x.length) : '   n/a'; };
  console.log('  ' + k.split('@')[0].padEnd(36), m(ps.filter(p => p.t < half)), '|', m(ps.filter(p => p.t >= half))); }
// calibration of adviser score buckets (for the band/confidence shown in UI)
const cal = [];
const scored = rows.filter(r => r.fwd[24] !== undefined).sort((a, b) => b.sc.net - a.sc.net);
const edges = [0.05, 0.02, 0, -0.03, -Infinity];
for (const lo of edges) {
  const prev = cal.length ? cal[cal.length - 1].lo : Infinity;
  const b = scored.filter(r => r.sc.net >= lo && r.sc.net < prev); if (!b.length) { cal.push({ lo, n: 0 }); continue; }
  const r24 = b.map(r => r.fwd[24]).sort((x, y) => x - y), r48 = b.filter(r => r.fwd[48] !== undefined).map(r => r.fwd[48]).sort((x, y) => x - y);
  const q = (a, p) => a.length ? Math.exp(a[Math.floor(p * (a.length - 1))]) - 1 : NaN;
  const m24 = r24.reduce((a, x) => a + x, 0) / r24.length, m48 = r48.length ? r48.reduce((a, x) => a + x, 0) / r48.length : -1;
  cal.push({ lo, n: b.length, q25: q(r24, .25), q50: q(r24, .5), q75: q(r24, .75), hit: r24.filter(x => x > 0).length / r24.length, mean24: Math.exp(m24) - 1, mean48: Math.exp(m48) - 1, best: m48 > m24 * 1.3 ? '48h' : '24h' });
}
console.log('\nAdviser score calibration (24h, net):');
for (const c of cal) console.log(`  score>=${String(c.lo).padEnd(9)} n=${String(c.n).padStart(6)} hit=${(100 * c.hit || 0).toFixed(0)}% q25..q75=${pct(Math.log(1 + (c.q25 || 0)))}..${pct(Math.log(1 + (c.q75 || 0)))} mean24=${pct(Math.log(1 + (c.mean24 || 0)))} mean48=${pct(Math.log(1 + (c.mean48 || 0)))}`);
if (model) console.log('\nridge coefs [b0,' + FEATS.join(',') + ']:', model.map(v => v.toFixed(4)).join(' '));
if (COST === 'tier') fs.writeFileSync(__dirname + '/calib.json', JSON.stringify(cal, null, 1));
fs.writeFileSync(__dirname + `/backtest-summary-${COST}.json`, JSON.stringify(summary, null, 1));
