"""Cross-check the league-cycle doc against GGG hourly CX history.
Curves: per group, median over liquid items of price/equilibrium (eq = median 6h-VWAP over t in [336,672]) in EXALTED terms
(Divine itself in exalted; Exalted in chaos). Fits the doc's piecewise P(t) per league and pooled."""
import json, sys, math, numpy as np, warnings
from scipy.optimize import curve_fit
from series import build, blocks, LEAGUES, DIV, EX, CHAOS
from cats import meta, essence_tier
warnings.filterwarnings('ignore')
W = 6
MAXH = int(sys.argv[1]) if len(sys.argv) > 1 else 1440
ONLY = sys.argv[2].split(',') if len(sys.argv) > 2 and sys.argv[2] else None
import os
FRAME = os.environ.get('FRAME', 'ex')

def group_items(s):
    """Assign liquid items to groups; returns dict group -> list of (id, normalized curve)."""
    out = {}
    n = s['H'] // W
    ex_blk = np.array([np.nanmedian(s['exPerDiv'][i * W:(i + 1) * W]) for i in range(n)])
    ch_blk = np.array([np.nanmedian(s['chPerDiv'][i * W:(i + 1) * W]) for i in range(n)])
    tc = np.arange(n) * W + W / 2
    eqmask = (tc >= 336) & (tc < 672)
    def norm(curve):
        e = np.nanmedian(curve[eqmask])
        return curve / e if e and np.isfinite(e) and e > 0 else None
    out['Divine (in ex)'] = [('div', norm(ex_blk))]
    out['Exalted (in chaos)'] = [('ex', norm(ch_blk / ex_blk))]
    out['Divine (in chaos)'] = [('divch', norm(ch_blk))]
    cand = {}
    for x in s['V']:
        if x in (DIV, EX, CHAOS): continue
        tcx, p, v = blocks(s, x, W)
        early = tc < 720
        if np.isfinite(p[early]).mean() < 0.6 or np.nansum(v[early]) < 200: continue  # liquid in the first 30 days
        pex = p * ex_blk if FRAME == 'ex' else p
        c = norm(pex)
        if c is None: continue
        name, cat = meta(x)
        eqp = np.nanmedian(pex[eqmask])
        cand.setdefault(cat, []).append((x, name, c, eqp))
    for cat, rows in cand.items():
        if cat == 'Omens' or cat == 'Soul cores':
            q = np.nanpercentile([r[3] for r in rows], 75)
            out[cat + ' premium'] = [(r[0], r[2]) for r in rows if r[3] >= q]
            out[cat + ' mid'] = [(r[0], r[2]) for r in rows if r[3] < q]
        elif cat == 'Essences':
            for tier in ('Perfect', 'Greater', 'Normal', 'Lesser'):
                g = [(r[0], r[2]) for r in rows if essence_tier(r[1]) == tier]
                if g: out['Essences ' + tier] = g
        else:
            out[cat] = [(r[0], r[2]) for r in rows]
    return tc, out

def med_curve(rows):
    M = np.vstack([r[1] for r in rows])
    with warnings.catch_warnings():
        return np.nanmedian(M, axis=0), M

def p1(t, A, a, B): return A * np.exp(-a * t / 24) + B
def p2(t, C, b, g): return C * (1 + b * np.sin(2 * np.pi * (t - 72) / 168)) * np.exp(-g * (t - 72) / 168)
def p2phi(t, C, b, g, phi): return C * (1 + b * np.sin(2 * np.pi * (t - 72 - phi) / 168)) * np.exp(-g * (t - 72) / 168)
def p3(t, D, d): return D * (1 + d * np.log1p((t - 336) / 168))

def fit(fn, t, y, p0, bounds):
    m = np.isfinite(y) & (y > 0)
    if m.sum() < len(p0) + 3: return None
    try:
        popt, pcov = curve_fit(fn, t[m], y[m], p0=p0, bounds=bounds, maxfev=20000)
        se = np.sqrt(np.clip(np.diag(pcov), 0, None))
        pred = fn(t[m], *popt)
        rmse = float(np.sqrt(np.mean((np.log(np.clip(pred, 1e-9, None)) - np.log(y[m])) ** 2)))
        return {'p': popt.tolist(), 'se': se.tolist(), 'rmse_log': rmse, 'n': int(m.sum())}
    except Exception as e:
        return None

def fit_all(tc, y):
    r = {}
    m1, m2, m3 = tc <= 72, (tc > 72) & (tc <= 336), tc > 336
    r['p1'] = fit(p1, tc[m1], y[m1], [1, 0.5, 1], ([0, 0, 0], [50, 10, 50]))
    r['p2'] = fit(p2, tc[m2], y[m2], [1, 0.3, 0], ([0, -1, -5], [50, 1, 5]))
    r['p2phi'] = fit(p2phi, tc[m2], y[m2], [1, 0.3, 0, 0], ([0, 0, -5, -84], [50, 1, 5, 84]))
    r['p3'] = fit(p3, tc[m3], y[m3], [1, 0.2], ([0, -1], [50, 5]))
    return r

def claims(tc, groups):
    """Direct measurements used to test the doc's claims."""
    c = {}
    def at(curve, a, b):
        m = (tc >= a) & (tc < b); return float(np.nanmedian(curve[m])) if m.any() else float('nan')
    for g, rows in groups.items():
        if not rows: continue
        cur, M = med_curve(rows)
        first = (tc < 336)
        k = int(np.nanargmax(np.where(first, cur, -np.inf))) if np.isfinite(cur[first]).any() else 0
        c[g] = {
            'items': len(rows),
            'peak_t_first2w': float(tc[k]), 'peak_val_first2w': float(cur[k]),
            'r_0_24': at(cur, 0, 24), 'r_24_72': at(cur, 24, 72), 'r_72_168': at(cur, 72, 168), 'r_168_336': at(cur, 168, 336),
            'r_week3_4': at(cur, 336, 672), 'r_day30_40': at(cur, 720, 960), 'r_day50_60': at(cur, 1200, 1440),
            'week2_over_week1': at(cur, 312, 336) / at(cur, 144, 168),
            'item_week2_over_week1_median': float(np.nanmedian([np.nanmedian(r[1][(tc >= 312) & (tc < 336)]) / np.nanmedian(r[1][(tc >= 144) & (tc < 168)]) for r in rows])),
            'curve': [None if not np.isfinite(v) else round(float(v), 4) for v in cur],
        }
    return c

def main():
  results = {}
  for lg, st in LEAGUES:
      if ONLY and lg not in ONLY: continue
      s = build(lg, st, MAXH)
      tc, groups = group_items(s)
      cl = claims(tc, groups)
      fits = {g: fit_all(tc, np.array([np.nan if v is None else v for v in cl[g]['curve']])) for g in cl}
      results[lg] = {'H': s['H'], 'tc': tc.tolist(), 'claims': cl, 'fits': fits,
                     'exPerDiv': {str(t): float(np.nanmedian(s['exPerDiv'][t:t + 6])) for t in (24, 48, 72, 168, 336, 720, 1000, 1400) if t < s['H']}}
      print(lg, 'H', s['H'], 'groups', {g: len(r) for g, r in groups.items()}, flush=True)
  json.dump(results, open(('cycle_results' if FRAME == 'ex' else 'cycle_results_' + FRAME) + ('.json' if not ONLY else '_partial.json'), 'w'))

if __name__ == '__main__':
  main()
