'use strict';
const P = JSON.parse(require('fs').readFileSync(__dirname + '/preds.json'));
const FOUND = new Set(['Currency', 'Omens', 'Essences', 'Catalysts', 'Soul cores', 'Fragments', 'Ritual', 'Abyss', 'Runes', 'Emotions', 'Breach']);
const k = (r) => r.lg + '|' + r.t + '|' + r.id;
const p24 = new Map(), p48 = new Map();
for (const r of P) { if (r.H === 24) p24.set(k(r), r.pred); if (r.H === 48) p48.set(k(r), r.pred); }
const PH = [['wk1', 78, 168], ['week2', 168, 336], ['wk3-4', 336, 720], ['late', 720, 1e9]];
const base = P.filter((r) => r.H === 8 && r.vol24 >= 1000 && r.breadth >= 22 && FOUND.has(r.cat));
function rep(lab, s, days) {
  if (s.length < 15) return `${lab}: n${s.length}`;
  const hit = s.filter((r) => r.net > 0).length / s.length, mean = s.reduce((x, r) => x + r.net, 0) / s.length;
  const so = s.map((r) => r.net).sort((a, b) => a - b);
  const perDay = new Set(s.map((r) => r.lg + ':' + Math.floor(r.t / 24) + ':' + r.id)).size / days;
  const lgs = [...new Set(s.map((r) => r.lg))].map((l) => { const q = s.filter((r) => r.lg === l); return q.length + ':' + Math.round(100 * q.filter((r) => r.net > 0).length / q.length); });
  return `${lab}: n${s.length} hit${(100 * hit).toFixed(0)}% mean${(100 * mean).toFixed(1)}% med${(100 * so[so.length >> 1]).toFixed(1)} q25 ${(100 * so[so.length >> 2]).toFixed(1)} q75 ${(100 * so[(3 * so.length) >> 2]).toFixed(1)} ${perDay.toFixed(2)}/d L[${lgs}]`;
}
for (const [lab, a, b] of PH) {
  const ph = base.filter((r) => r.t >= a && r.t < b);
  const days = new Set(ph.map((r) => r.lg + ':' + Math.floor(r.t / 24))).size;
  console.log(lab, 'days', days);
  for (const thr of [0, 0.01, 0.02, 0.03]) {
    const s = ph.filter((r) => r.pred >= thr);
    console.log('   ', rep(`p8>=${thr}`, s, days));
    console.log('   ', rep(`p8>=${thr} & p24>=0`, s.filter((r) => (p24.get(k(r)) ?? -1) >= 0), days));
    console.log('   ', rep(`p8>=${thr} & p24>=0 & p48>=0`, s.filter((r) => (p24.get(k(r)) ?? -1) >= 0 && (p48.get(k(r)) ?? -1) >= 0), days));
    console.log('   ', rep(`p8>=${thr} & mom24<0`, s.filter((r) => r.mom24 < 0), days));
  }
}
