"""Python port of market-series.js: hourly per-item VWAP prices (divine) + divine volume, per league dir."""
import gzip, json, os, re, numpy as np
DIV = 'Metadata/Items/Currency/CurrencyModValues'
EX = 'Metadata/Items/Currency/CurrencyAddModToRare'
CHAOS = 'Metadata/Items/Currency/CurrencyRerollRare'
REFS = (DIV, EX, CHAOS)
HIST = '/workspace/poe2-act-companion/adviser/hist'
LEAGUES = [('Dawn of the Hunt', 1743818400), ('Rise of the Abyssal', 1756512000), ('Fate of the Vaal', 1765580400), ('Runes of Aldur', 1780095600), ('Forbidden Rites', 1788562800)]
slug = lambda s: re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')

def rate_vs(rows, x):
    for a, b, va, vb, *_ in rows:
        if (a == DIV and b == x) or (b == DIV and a == x):
            vd, vx = (va, vb) if a == DIV else (vb, va)
            if vd > 0 and vx > 0: return vx / vd
    return None

def build(league, start, max_hours=None):
    d = os.path.join(HIST, slug(league))
    hours = sorted(int(f.split('.')[0]) for f in os.listdir(d) if f.endswith('.json.gz'))
    hours = [h for h in hours if h >= start]
    if max_hours: hours = [h for h in hours if h < start + max_hours * 3600]
    H = (hours[-1] - start) // 3600 + 1
    T = np.arange(H)
    idx = {}
    P = {}; V = {}; U = {}
    ex = np.full(H, np.nan); ch = np.full(H, np.nan)
    exr = chr_ = None
    for h in hours:
        t = (h - start) // 3600
        try: rows = json.load(gzip.open(os.path.join(d, f'{h}.json.gz')))['m']
        except Exception: continue
        exr = rate_vs(rows, EX) or exr; chr_ = rate_vs(rows, CHAOS) or chr_
        ex[t] = exr if exr else np.nan; ch[t] = chr_ if chr_ else np.nan
        per = {DIV: 1, EX: exr, CHAOS: chr_}
        acc = {}
        for r in rows:
            a, b, va, vb = r[:4]
            if a in REFS and b not in REFS: ref, x, vr, vx = a, b, va, vb
            elif b in REFS and a not in REFS: ref, x, vr, vx = b, a, vb, va
            elif (a == DIV or b == DIV) and (a in (EX, CHAOS) or b in (EX, CHAOS)):
                other = b if a == DIV else a; ref, x = DIV, other; vr, vx = (va, vb) if a == DIV else (vb, va)
            else: continue
            k = per[ref]
            if not k or not (vr > 0 and vx > 0): continue
            o = acc.setdefault(x, [0.0, 0.0]); o[0] += vr / k; o[1] += vx
        for x, (dv, un) in acc.items():
            if x not in V: V[x] = np.zeros(H); U[x] = np.zeros(H)
            V[x][t] += dv; U[x][t] += un
    # forward-fill reference rates
    for arr in (ex, ch):
        last = np.nan
        for i in range(H):
            if np.isnan(arr[i]): arr[i] = last
            else: last = arr[i]
    return {'H': H, 'V': V, 'U': U, 'exPerDiv': ex, 'chPerDiv': ch, 'start': start}

def blocks(s, x, width=6):
    """VWAP per width-hour block (divine). Returns (centers, price, divvol)."""
    H = s['H']; n = H // width
    V = s['V'][x][:n * width].reshape(n, width).sum(1); U = s['U'][x][:n * width].reshape(n, width).sum(1)
    with np.errstate(invalid='ignore', divide='ignore'): p = np.where(U > 0, V / U, np.nan)
    return np.arange(n) * width + width / 2, p, V
