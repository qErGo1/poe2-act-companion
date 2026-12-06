'use strict';
// Walk-forward ridge on the overlay's own hourly history: predicts 24h log return from 8 features.
const { features, eligible, vwap } = require('./market-score');
const FEATS = ['mom6', 'mom24', 'mom72', 'dev7', 'z24', 'log volRatio', 'supplyChg', 'spread'];
const fx = f => [f.mom6, f.mom24, f.mom72, f.dev7, f.z24, Math.log(f.volRatio || 1), f.supplyChg, f.range || 0].map(v => isFinite(v) ? Math.max(-3, Math.min(3, v)) : 0);
function ridge(X, y, lam = 5) {
  const k = X[0].length + 1, A = Array.from({ length: k }, () => new Array(k).fill(0)), b = new Array(k).fill(0);
  for (let i = 0; i < X.length; i++) { const xi = [1, ...X[i]]; for (let p = 0; p < k; p++) { b[p] += xi[p] * y[i]; for (let q = 0; q < k; q++) A[p][q] += xi[p] * xi[q]; } }
  for (let p = 1; p < k; p++) A[p][p] += lam * X.length / 100;
  for (let p = 0; p < k; p++) { let mx = p; for (let r = p + 1; r < k; r++) if (Math.abs(A[r][p]) > Math.abs(A[mx][p])) mx = r; [A[p], A[mx]] = [A[mx], A[p]]; [b[p], b[mx]] = [b[mx], b[p]];
    for (let r = 0; r < k; r++) if (r !== p) { const c = A[r][p] / A[p][p]; for (let q = p; q < k; q++) A[r][q] -= c * A[p][q]; b[r] -= c * b[p]; } }
  return b.map((v, p) => v / A[p][p]);
}
// Fit on samples every 6h whose 24h outcome is already known at index tNow. Needs >= ~7 days of history.
function fit(S, tNow, { step = 6, minRows = 2000 } = {}) {
  const X = [], y = [];
  for (let t = Math.max(96, tNow - 14 * 24); t + 27 <= tNow; t += step)
    for (const s of S.items.values()) { const f = features(s, t); if (!eligible(f)) continue; const e = vwap(s, t, t + 3), x = vwap(s, t + 21, t + 27); if (e > 0 && x > 0) { X.push(fx(f)); y.push(Math.max(-1, Math.min(1, Math.log(x / e)))); } }
  return X.length >= minRows ? { coef: ridge(X, y), n: X.length } : null;
}
const predict = (m, f) => m.coef[0] + fx(f).reduce((a, v, i) => a + v * m.coef[i + 1], 0);
module.exports = { fit, predict, fx, FEATS };
