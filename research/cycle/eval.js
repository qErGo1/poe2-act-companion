'use strict';
// Evaluate models on samples.json (walk-forward across leagues). Net of 3/5/10% tier costs.
const fs = require('fs'), path = require('path');
const { ridge, dot, HS, STEP } = require('./bt');
const S = JSON.parse(fs.readFileSync(path.join(__dirname, 'samples.json')));
const LG = Object.keys(S);
const N = 10, LIQ = 200;
const cost = (r) => (r.vol24 >= 1000 ? 0.03 : r.vol24 >= 200 ? 0.05 : 0.10);
const clipy = (v) => Math.max(-1, Math.min(1, v));
const pct = (x) => (100 * (Math.exp(x) - 1)).toFixed(2) + '%';
const out = { table: [], phases: [], models: {}, alerts: [] };
const results = {}; // key -> [{t, lg, picks:[net], mkt}]
const preds = []; // for alert analysis: {lg,t,id,name,cat,vol24,breadth,H,pred,net,tL}
let CURH = 24;
function add(k, lg, t, nets, mkt) { (results[k + '@' + CURH] ||= []).push({ lg, t, nets, mkt }); }
for (let i = 1; i < LG.length; i++) {
  const test = LG[i], train = LG.slice(0, i).flatMap((l) => S[l]);
  const rows = S[test];
  const M85 = {}, M85b = {};
  for (const H of HS) {
    const tr = train.filter((r) => r.y[H] !== undefined);
    M85[H] = ridge(tr.map((r) => [...r.base, ...r.ph[H]]), tr.map((r) => clipy(r.y[H])));
    M85b[H] = ridge(tr.map((r) => r.base), tr.map((r) => clipy(r.y[H])));
  }
  out.models[test] = { trainRows: train.length, coef24: M85[24].map((v) => +v.toFixed(4)) };
  const byT = new Map(); for (const r of rows) { if (!byT.has(r.t)) byT.set(r.t, []); byT.get(r.t).push(r); }
  let m84 = null, lastFit = -1;
  for (const [t, rs] of byT) {
    if (t >= 168 && t - lastFit >= 24) {
      const tr = rows.filter((r) => r.t + 27 <= t && r.t >= t - 336 && r.y[24] !== undefined);
      m84 = tr.length >= 2000 ? ridge(tr.map((r) => r.base), tr.map((r) => clipy(r.y[24]))) : null; lastFit = t;
    }
    for (const H of HS) {
      CURH = H;
      const ok = rs.filter((r) => r.y[H] !== undefined && r.vol24 >= LIQ);
      if (ok.length < 30) continue;
      const net = (r) => r.y[H] - cost(r);
      const mkt = ok.reduce((a, r) => a + net(r), 0) / ok.length;
      const top = (key) => [...ok].sort((a, b) => key(b) - key(a)).slice(0, N).map(net);
      add('market (all liquid)', test, t, ok.map(net), mkt);
      add('0.8.4 (shipped)', test, t, top((r) => (m84 ? 0.7 * (dot(m84, r.base) - cost(r)) + 0.3 * r.sc : r.sc)), mkt);
      add('cross-league ridge, no phase', test, t, top((r) => dot(M85b[H], r.base) - cost(r)), mkt);
      add('0.8.5 (cross-league + phase)', test, t, top((r) => dot(M85[H], [...r.base, ...r.ph[H]]) - cost(r)), mkt);
      add('phase curve only (drift)', test, t, top((r) => r.ph[H][1] - cost(r)), mkt);
      // 0.8.6: what the app's other rankings would have earned, for honest footers.
      add('rebound score only (fallback)', test, t, top((r) => r.sc), mkt);
      const risers = ok.filter((r) => r.mom24 > 0).sort((a, b) => b.mom24 - a.mom24).slice(0, N).map(net);
      if (risers.length) add('Momentum: top 24h risers (liquid)', test, t, risers, mkt);
      const thin = rs.filter((r) => r.y[H] !== undefined && r.vol24 >= 20 && r.mom24 > 0).sort((a, b) => b.mom24 - a.mom24).slice(0, N).map(net);
      if (thin.length) add('Momentum: top 24h risers (incl. thin)', test, t, thin, mkt);
      for (const r of ok) preds.push({ lg: test, t, id: r.id, name: r.name, cat: r.cat, g: r.g, vol24: r.vol24, breadth: r.breadth, H, pred: dot(M85[H], [...r.base, ...r.ph[H]]) - cost(r), net: net(r), mom24: r.mom24 });
    }
  }
}
function summarize(list, H) {
  const nets = list.flatMap((p) => p.nets);
  if (!nets.length) return null;
  const per = list.map((p) => p.nets.reduce((a, b) => a + b, 0) / p.nets.length);
  const beat = list.filter((p, i) => per[i] > p.mkt).length / list.length;
  const gap = Math.max(1, Math.round(H / STEP));
  const ind = per.filter((_, i) => i % gap === 0);
  const m = ind.reduce((a, b) => a + b, 0) / ind.length, sd = Math.sqrt(ind.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, ind.length - 1));
  const s = [...nets].sort((a, b) => a - b);
  return { picks: nets.length, mean: nets.reduce((a, b) => a + b, 0) / nets.length, median: s[s.length >> 1], hit: nets.filter((x) => x > 0).length / nets.length, beat, t: m / (sd / Math.sqrt(ind.length)) };
}
const fmt = (o) => o ? `${String(o.picks).padStart(6)} ${pct(o.mean).padStart(8)} ${pct(o.median).padStart(8)} ${(100 * o.hit).toFixed(0).padStart(4)}% ${(100 * o.beat).toFixed(0).padStart(4)}% ${o.t.toFixed(2).padStart(6)}` : 'n/a';
console.log('model'.padEnd(32), 'H ', ' picks     mean   median   hit  beat t(ind) | per test league mean');
for (const H of HS) {
  for (const k of Object.keys(results).filter((k) => k.endsWith('@' + H))) {
    const name = k.split('@')[0], list = results[k];
    const o = summarize(list, H);
    const perL = LG.slice(1).map((l) => { const x = summarize(list.filter((p) => p.lg === l), H); return x ? pct(x.mean) : 'n/a'; }).join(' ');
    out.table.push({ model: name, H, ...o });
    console.log(name.padEnd(32), String(H).padStart(2), fmt(o), '|', perL);
  }
  console.log('');
}
// per phase, 0.8.5 vs 0.8.4 vs market
const PH = [['week1 (78-168h)', 78, 168], ['week2 (168-336h)', 168, 336], ['weeks3-4 (336-720h)', 336, 720], ['late (720h+)', 720, 1e9]];
console.log('per league phase (mean net/pick, hit%)');
for (const H of HS) for (const [lab, a, b] of PH) {
  const line = ['market (all liquid)', '0.8.4 (shipped)', '0.8.5 (cross-league + phase)'].map((n) => { const x = summarize((results[n + '@' + H] || []).filter((p) => p.t >= a && p.t < b), H); return x ? `${pct(x.mean)} ${(100 * x.hit).toFixed(0)}%` : 'n/a'; });
  out.phases.push({ H, phase: lab, line });
  console.log(String(H).padStart(2) + 'h', lab.padEnd(22), line.join(' | '));
}
fs.writeFileSync(path.join(__dirname, 'preds.json'), JSON.stringify(preds));
fs.writeFileSync(path.join(__dirname, 'eval_out.json'), JSON.stringify(out, null, 1));
