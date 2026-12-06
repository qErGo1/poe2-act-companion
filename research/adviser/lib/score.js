'use strict';
// Adviser scoring: features from hourly series, a transparent score, and a human-readable verdict.
// All prices in Divine. t = index of the last complete hour.

function vwap(s, a, b) { // hours (a, b] inclusive of b
  let d = 0, u = 0;
  for (let i = Math.max(0, a + 1); i <= b; i++) { d += s.v[i]; u += s.units[i]; }
  return u > 0 ? d / u : NaN;
}
function sum(arr, a, b) { let x = 0; for (let i = Math.max(0, a + 1); i <= b; i++) x += arr[i] || 0; return x; }
function mean(arr, a, b) { let x = 0, n = 0; for (let i = Math.max(0, a + 1); i <= b; i++) if (isFinite(arr[i])) { x += arr[i]; n++; } return n ? x / n : NaN; }
function median(xs) { const a = xs.filter(isFinite).sort((p, q) => p - q); return a.length ? a[a.length >> 1] : NaN; }

const MIN_HISTORY_H = 78;

function features(s, t) {
  if (t < MIN_HISTORY_H) return null;
  const p6 = vwap(s, t - 6, t);
  if (!isFinite(p6)) return null;
  const f = {};
  f.price = p6;
  f.mom6 = Math.log(p6 / vwap(s, t - 12, t - 6));
  f.mom24 = Math.log(p6 / vwap(s, t - 30, t - 24));
  f.mom72 = Math.log(p6 / vwap(s, t - 78, t - 72));
  // robust 7d reference: median of 28 six-hour VWAP blocks (one fat-finger hour can't move it)
  const blocks = []; for (let k = t; k > t - 168; k -= 6) { const b = vwap(s, k - 6, k); if (isFinite(b)) blocks.push(b); }
  f.ref7 = median(blocks);
  f.dev7 = Math.log(p6 / f.ref7);
  // volatility of 6h block returns over ~7d
  const rets = [];
  for (let k = t; k - 12 >= Math.max(0, t - 168); k -= 6) { const a = vwap(s, k - 6, k), b = vwap(s, k - 12, k - 6); if (isFinite(a) && isFinite(b)) rets.push(Math.log(a / b)); }
  const m = rets.reduce((x, y) => x + y, 0) / (rets.length || 1);
  f.sigma6 = rets.length > 4 ? Math.sqrt(rets.reduce((x, y) => x + (y - m) ** 2, 0) / (rets.length - 1)) : NaN;
  f.z24 = isFinite(f.sigma6) && f.sigma6 > 0 ? f.mom24 / (f.sigma6 * 2) : NaN;
  f.vol24 = sum(s.v, t - 24, t);
  const vol7 = sum(s.v, t - 168, t) / Math.min(7, (t + 1) / 24);
  f.volRatio = vol7 > 0 ? f.vol24 / vol7 : NaN;
  f.breadth = 0; let mx = 0;
  for (let i = t - 23; i <= t; i++) if (s.v[i] > 0) { f.breadth++; mx = Math.max(mx, s.v[i]); }
  f.conc = f.vol24 > 0 ? mx / f.vol24 : 1;
  const supNow = mean(s.sup, t - 6, t), supThen = mean(s.sup, t - 30, t - 24);
  f.supplyChg = supNow > 0 && supThen > 0 ? Math.log(supNow / supThen) : 0;
  // GGG lo/hi ratios include junk fills (e.g. 80..389 alch/div in one hour), so they are NOT a spread.
  // Spread proxy: Roll estimator on hourly log returns over 72h, spread = 2*sqrt(-cov(r_t, r_t-1)).
  const lr = []; let prev = NaN;
  for (let i = t - 71; i <= t; i++) { if (s.units[i] > 0) { const lp = Math.log(s.p[i]); lr.push(isFinite(prev) ? lp - prev : NaN); prev = lp; } }
  const pairs = []; for (let i = 1; i < lr.length; i++) if (isFinite(lr[i]) && isFinite(lr[i - 1])) pairs.push([lr[i], lr[i - 1]]);
  let spread = NaN;
  if (pairs.length >= 20) { const ma = pairs.reduce((a, q) => a + q[0], 0) / pairs.length, mb = pairs.reduce((a, q) => a + q[1], 0) / pairs.length;
    const cov = pairs.reduce((a, q) => a + (q[0] - ma) * (q[1] - mb), 0) / (pairs.length - 1); spread = 2 * Math.sqrt(Math.max(0, -cov)); }
  f.range = spread;
    f.costRoll = Math.min(0.25, 0.02 + 0.5 * (isFinite(spread) ? spread : 0.2)); // pessimistic: hourly VWAP noise is partly mix, not spread
  // default: tiered round-trip cost by daily turnover (in div). No order book is published, so this is an assumption.
  f.cost = f.vol24 >= 1000 ? 0.03 : f.vol24 >= 200 ? 0.05 : 0.10;
  return f;
}

const DEFAULTS = { minVol24: 20, minBreadth: 16, maxConc: 0.5, minPrice: 0.0005 };

function eligible(f, o = DEFAULTS) {
  return f && f.vol24 >= o.minVol24 && f.breadth >= o.minBreadth && f.conc <= o.maxConc && f.price >= o.minPrice && isFinite(f.mom24) && isFinite(f.mom72) && isFinite(f.sigma6);
}

const clip = (x, a, b) => Math.max(a, Math.min(b, x));
// v2 "rebound" score, in expected 24h log-return units (before cost).
// Backtest (Nov 8 - Dec 6, Forbidden Rites) showed momentum LOSES after costs; overshoots below the 7d mean revert.
// So: reward a discount to the 7d VWAP, but only with intact demand (volume not collapsing), no supply dump,
// and preferably a 6h turn up. Penalise chasing (big 24h pumps) and falling knives.
const W = { disc: 0.30, turn: 0.15, chase: -0.10, knife: -0.05, dump: -0.06, falling: -0.10 };
function score(f, w = W) {
  const disc = clip(-f.dev7, -0.5, 0.7);                         // below 7d VWAP -> positive
  const turn = clip(f.mom6, -0.3, 0.3) * (f.dev7 < -0.05 ? 1 : 0.3); // a turn up matters most after a dip
  const chase = Math.max(0, f.mom24 - 0.15);                      // already pumped >~16% in 24h
  const knife = Math.max(0, -Math.log(f.volRatio || 1) - 0.5);    // volume < ~60% of normal while falling = nobody buying
  const dump = Math.max(0, f.supplyChg - 0.2);                    // listings up >22% in 24h = holders dumping
  const falling = f.mom6 < 0 && f.mom24 < 0 ? Math.min(0.5, -f.mom6) : 0;   // still sliding, no turn yet
  const parts = { disc: w.disc * disc, turn: w.turn * turn, chase: w.chase * chase, knife: w.knife * knife, dump: w.dump * dump, falling: w.falling * falling };
  const gross = Object.values(parts).reduce((a, b) => a + b, 0);
  return { gross, net: gross - f.cost, parts };
}

function verdict(f, sc, calib) {
  const why = [];
  if (f.dev7 < -0.05) why.push(`${(100 * (1 - Math.exp(f.dev7))).toFixed(0)}% under its 7-day average`);
  if (f.mom6 > 0.03 && f.dev7 < -0.05) why.push(`turning up (+${(100 * (Math.exp(f.mom6) - 1)).toFixed(0)}% in 6h)`);
  if (f.volRatio > 1.3) why.push(`volume ${f.volRatio.toFixed(1)}x normal`);
  else if (f.volRatio >= 0.7) why.push('volume normal');
  if (f.supplyChg < -0.15) why.push(`listings -${(100 * (1 - Math.exp(f.supplyChg))).toFixed(0)}% in 24h`);
  const risk = (f.sigma6 > 0.15 || f.vol24 < 20 || f.range > 0.15) ? 'high' : (f.sigma6 > 0.07 || f.vol24 < 100) ? 'medium' : 'low';
  const warn = [];
  if (sc.parts.chase < -0.005) warn.push('already pumped');
  if (sc.parts.knife < -0.005) warn.push('buyers thin');
  if (sc.parts.dump < -0.005) warn.push('listings piling up');
  if (sc.parts.falling < -0.005) warn.push('still falling');
  if (f.cost > 0.08) warn.push(`wide spread ~${(100 * f.cost).toFixed(0)}%`);
  // expected move band and confidence come from backtest calibration by score bucket when available
  let band = null, conf = 'low', hold = '24h';
  if (calib) {
    const b = calib.find(c => sc.net >= c.lo) || calib[calib.length - 1];
    const sd = Math.min(0.6, (f.sigma6 || 0.1) * 2 * 0.674); // item's own 24h volatility, +-0.674 sd = middle 50%
    band = [Math.exp(Math.log(1 + b.mean24) - sd) - 1, Math.exp(Math.log(1 + b.mean24) + sd) - 1]; conf = b.hit >= 0.6 && b.n >= 30 ? 'high' : b.hit >= 0.52 ? 'medium' : 'low'; hold = b.best || '24h';
  }
  if (risk === 'high' && conf === 'high') conf = 'medium';
  return { why: why.join(', ') || 'steady bid', risk, warn, band, conf, hold };
}

module.exports = { features, eligible, score, verdict, vwap, DEFAULTS, W, MIN_HISTORY_H };
