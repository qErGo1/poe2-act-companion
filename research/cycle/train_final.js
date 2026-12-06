'use strict';
// Train the shipped 0.8.5 model on ALL leagues (curves = pooled 'ALL' fit) and write the app's JSON files.
const fs = require('fs'), path = require('path');
const { LEAGUES, samples, ridge, CURVES, HS } = require('./bt');
const SV = '/workspace/poe2-act-companion/repo/overlay/main/services';
const clipy = (v) => Math.max(-1, Math.min(1, v));
const all = [];
for (const [lg, st] of LEAGUES) { const { rows } = samples(lg, st, CURVES.ALL); for (const r of rows) all.push(r); console.log(lg, rows.length); }
const coef = {};
for (const H of HS) {
  const tr = all.filter((r) => r.y[H] !== undefined);
  coef[H] = ridge(tr.map((r) => [...r.base, ...r.ph[H]]), tr.map((r) => clipy(r.y[H]))).map((v) => +v.toFixed(6));
  console.log('H', H, 'rows', tr.length, coef[H].join(' '));
}
// alert setups chosen from the walk-forward (out-of-sample) analysis in alerts_an2.js, horizon 8h, net of tier costs
const setups = JSON.parse(fs.readFileSync(path.join(__dirname, 'setups.json')));
const model = {
  version: '0.8.5', trainedAt: new Date().toISOString(), leagues: LEAGUES.map((l) => l[0]), rows: all.length, lambda: 5,
  features: ['mom6', 'mom24', 'mom72', 'dev7', 'z24', 'lnVolRatio', 'supplyChg', 'rollSpread', 'lnLeagueDays', 'curveDriftH', 'resid24', 'resid72', 'early', 'late'],
  coef, setups
};
fs.writeFileSync(path.join(SV, 'market-model85.json'), JSON.stringify(model));
const curves = {};
for (const [g, v] of Object.entries(CURVES.ALL)) curves[g] = { cont: v.cont, rmse: v.cont ? v.cont.rmse.map((x) => +x.toFixed(3)) : v.rmse };
fs.writeFileSync(path.join(SV, 'market-curves.json'), JSON.stringify({ frame: 'divine, normalised to the weeks 3-4 median', fitOn: LEAGUES.map((l) => l[0]), groups: curves }));
console.log('wrote', fs.statSync(path.join(SV, 'market-model85.json')).size, fs.statSync(path.join(SV, 'market-curves.json')).size);
