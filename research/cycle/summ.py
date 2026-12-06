import json, numpy as np
import sys
SRC = sys.argv[1] if len(sys.argv) > 1 else 'cycle_results.json'
R = json.load(open(SRC))
L = list(R)
groups = []
for lg in L:
    for g in R[lg]['claims']:
        if g not in groups: groups.append(g)
keys = ['peak_t_first2w','peak_val_first2w','r_0_24','r_24_72','r_72_168','r_168_336','r_week3_4','r_day30_40','r_day50_60','week2_over_week1','item_week2_over_week1_median']
short = ['pk_t','pk_x','0-24','24-72','wk1','wk2','wk3-4','d30-40','d50-60','w2/w1','item w2/w1']
print('group'.ljust(22), 'nL', ' '.join(s.rjust(7) for s in short))
summary = {}
for g in groups:
    rows = [R[lg]['claims'][g] for lg in L if g in R[lg]['claims']]
    med = [np.nanmedian([r[k] for r in rows]) for k in keys]
    summary[g] = dict(zip(keys, med)); summary[g]['leagues'] = len(rows)
    summary[g]['per_league_peak_t'] = [r['peak_t_first2w'] for r in rows]
    summary[g]['per_league_w2w1'] = [round(r['week2_over_week1'], 2) for r in rows]
    print(g.ljust(22), len(rows), ' '.join(f'{v:7.2f}' for v in med), ' peaks', [int(r['peak_t_first2w']) for r in rows], 'w2/w1', [round(r['week2_over_week1'],2) for r in rows])
# fits pooled per league: median params + rmse
print('\nfits (median across leagues): p1[A,a,B] rmse | p2phi[C,b,g,phi] rmse | p2(doc phase)[C,b,g] rmse | p3[D,d] rmse')
fits = {}
for g in groups:
    out = []
    for k in ('p1','p2phi','p2','p3'):
        fs = [R[lg]['fits'][g][k] for lg in L if g in R[lg]['fits'] and R[lg]['fits'][g].get(k)]
        if not fs: out.append(None); continue
        P = np.median(np.array([f['p'] for f in fs]), axis=0); SE = np.median(np.array([f['se'] for f in fs]), axis=0); E = np.median([f['rmse_log'] for f in fs])
        out.append((P.round(3).tolist(), SE.round(3).tolist(), round(float(E), 3)))
    fits[g] = out
    print(g.ljust(22), ' | '.join('n/a' if o is None else f'{o[0]} ±{o[1]} rmse {o[2]}' for o in out))
json.dump({'summary': summary, 'fits': fits}, open(SRC.replace('cycle_results', 'claims_summary'), 'w'), indent=1)
print('\nexPerDiv by t:', {lg: {k: round(v) for k, v in R[lg]['exPerDiv'].items()} for lg in L})
