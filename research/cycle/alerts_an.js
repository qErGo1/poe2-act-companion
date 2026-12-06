'use strict';
const P = JSON.parse(require('fs').readFileSync(__dirname + '/preds.json'));
const FOUND = new Set(['Currency', 'Omens', 'Essences', 'Catalysts', 'Soul cores', 'Fragments', 'Ritual', 'Abyss', 'Runes', 'Emotions', 'Breach']);
const PH = [['launch-wk1', 78, 168], ['week2', 168, 336], ['wk3-4', 336, 720], ['late', 720, 1e9]];
const VOL = +(process.env.VOL || 1000), BR = +(process.env.BR || 22);
for (const H of [8, 24, 48]) {
  const rows = P.filter((r) => r.H === H && r.vol24 >= VOL && r.breadth >= BR && FOUND.has(r.cat));
  console.log(`\nH=${H} foundational rows ${rows.length}`);
  for (const [lab, a, b] of PH) {
    const ph = rows.filter((r) => r.t >= a && r.t < b);
    if (!ph.length) continue;
    const days = new Set(ph.map((r) => r.lg + ':' + Math.floor(r.t / 24))).size;
    const line = [];
    for (const thr of [0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.07, 0.1]) {
      const s = ph.filter((r) => r.pred >= thr);
      if (s.length < 20) { line.push(`>=${thr}: n${s.length}`); continue; }
      const hit = s.filter((r) => r.net > 0).length / s.length, mean = s.reduce((x, r) => x + r.net, 0) / s.length;
      const sorted = s.map((r) => r.net).sort((x, y) => x - y);
      const perDay = new Set(s.map((r) => r.lg + ':' + Math.floor(r.t / 24) + ':' + r.id)).size / days;
      const lgs = [...new Set(s.map((r) => r.lg))].map((l) => { const q = s.filter((r) => r.lg === l); return Math.round(100 * q.filter((r) => r.net > 0).length / q.length); });
      line.push(`>=${thr}: n${s.length} hit${(100 * hit).toFixed(0)}% mean${(100 * mean).toFixed(1)}% q25 ${(100 * sorted[s.length >> 2]).toFixed(1)} q75 ${(100 * sorted[(3 * s.length) >> 2]).toFixed(1)} ${perDay.toFixed(2)}/d L[${lgs}]`);
    }
    console.log(' ', lab.padEnd(10), `days ${days}, base hit ${(100 * ph.filter((r) => r.net > 0).length / ph.length).toFixed(0)}%`);
    for (const l of line) console.log('     ', l);
  }
}
