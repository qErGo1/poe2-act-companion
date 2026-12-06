"""Fit the doc's piecewise curve (with free week-2 phase) per MODEL group, in DIVINE terms, pooled over leagues.
Writes curves_model.json: per test league (fit on earlier leagues only) + 'ALL' (for the app)."""
import json, sys, numpy as np, warnings
from series import build, blocks, LEAGUES, DIV, EX, CHAOS
from cats import meta, essence_tier
from analyze import p1, p2phi, p3, fit
warnings.filterwarnings('ignore')
W = 6; MAXH = 1440
MODEL_CATS = ['Currency', 'Omens', 'Soul cores', 'Runes', 'Catalysts', 'Emotions', 'Fragments', 'Ritual', 'Abyss', 'Expedition', 'Gems', 'Breach', 'Idols', 'Verisium', 'Vaal']
def mgroup(name, cat):
    if cat == 'Essences': return 'Essences ' + essence_tier(name)
    return cat if cat in MODEL_CATS else 'Other'
def league_curves(lg, st):
    s = build(lg, st, MAXH)
    n = s['H'] // W
    tc = np.arange(n) * W + W / 2
    eqm = (tc >= 336) & (tc < 672)
    groups = {}
    for x in s['V']:
        if x in (DIV, EX, CHAOS): continue
        _, p, v = blocks(s, x, W)
        early = tc < 720
        if np.isfinite(p[early]).mean() < 0.6 or np.nansum(v[early]) < 200: continue
        e = np.nanmedian(p[eqm])
        if not (e > 0): continue
        name, cat = meta(x)
        groups.setdefault(mgroup(name, cat), []).append(p / e)
        groups.setdefault('All', []).append(p / e)
    out = {}
    for g, rows in groups.items():
        M = np.vstack(rows)
        out[g] = (tc, np.nanmedian(M, axis=0), len(rows))
    return out
def pooled_fit(curves_list):
    res = {}
    gs = set().union(*[c.keys() for c in curves_list]) if curves_list else set()
    for g in gs:
        T = []; Y = []
        for c in curves_list:
            if g in c: T.append(c[g][0]); Y.append(c[g][1])
        if not T: continue
        t = np.concatenate(T); y = np.concatenate(Y)
        m1, m2, m3 = t <= 72, (t > 72) & (t <= 336), t > 336
        f1 = fit(p1, t[m1], y[m1], [1, 0.5, 1], ([0, 0, 0], [50, 10, 50]))
        f2 = fit(p2phi, t[m2], y[m2], [1, 0.3, 0, 0], ([0, 0, -5, -84], [50, 1, 5, 84]))
        f3 = fit(p3, t[m3], y[m3], [1, 0.2], ([0, -1], [50, 5]))
        if f1 and f2 and f3:
            # continuous variant: C and D fixed by continuity at 72 h and 336 h (the doc leaves them open)
            A, a, B = f1['p']; P72 = A * np.exp(-a * 3) + B
            def p2c(tt, b, gm, phi):
                C = P72 / (1 + b * np.sin(2 * np.pi * (-phi) / 168))
                return p2phi(tt, C, b, gm, phi)
            c2 = fit(p2c, t[m2], y[m2], [0.1, 0, 0], ([0, -5, -84], [1, 5, 84]))
            if c2:
                b, gm, phi = c2['p']; C = P72 / (1 + b * np.sin(2 * np.pi * (-phi) / 168)); P336 = p2phi(336.0, C, b, gm, phi)
                c3 = fit(lambda tt, d: p3(tt, P336, d), t[m3], y[m3], [0.2], ([-1], [5]))
            res[g] = {'p1': f1['p'], 'p2': f2['p'], 'p3': f3['p'], 'rmse': [f1['rmse_log'], f2['rmse_log'], f3['rmse_log']], 'se': [f1['se'], f2['se'], f3['se']], 'leagues': len(T)}
            if c2 and c3:
                res[g]['cont'] = {'p1': f1['p'], 'p2': [float(C), b, gm, phi], 'p3': [float(P336), c3['p'][0]], 'rmse': [f1['rmse_log'], c2['rmse_log'], c3['rmse_log']], 'se2': c2['se'], 'se3': c3['se']}
    return res
if __name__ == '__main__':
    per = {}
    for lg, st in LEAGUES:
        per[lg] = league_curves(lg, st); print(lg, {g: v[2] for g, v in per[lg].items()}, flush=True)
    out = {'by_test_league': {}, 'ALL': pooled_fit(list(per.values()))}
    names = [l for l, _ in LEAGUES]
    for i, lg in enumerate(names):
        if i == 0: continue
        out['by_test_league'][lg] = pooled_fit([per[n] for n in names[:i]])
    # empirical (non-parametric) pooled curves too
    emp = {}
    for g in out['ALL']:
        ys = [per[n][g][1] for n in names if g in per[n]]
        L = min(len(y) for y in ys)
        emp[g] = [None if not np.isfinite(v) else round(float(v), 4) for v in np.nanmedian(np.vstack([y[:L] for y in ys]), axis=0)]
    out['empirical_ALL'] = emp
    json.dump(out, open('curves_model.json', 'w'), indent=0)
    print('groups', len(out['ALL']))
