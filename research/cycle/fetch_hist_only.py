#!/usr/bin/env python3
"""Download GGG PoE2 CX hourly digests per league (first N days after start), compact per league. 3 polite workers."""
import json, os, sys, time, gzip, urllib.request, threading, queue, re
sys.path.insert(0, '/tmp')
UA = 'POE2ActCompanion/0.8.5-research (contact: github.com/qErGo1)'
LEAGUES = [('Dawn of the Hunt', 1743818400), ('Rise of the Abyssal', 1756512000), ('Fate of the Vaal', 1765580400), ('Runes of Aldur', 1780095600), ('Forbidden Rites', 1788562800)]
DAYS = int(os.environ.get('DAYS', '60'))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hist')
slug = lambda s: re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')
now_h = int(time.time()) // 3600 * 3600 - 3600
q = queue.Queue()
ONLY = os.environ.get('ONLY')
for lg, st in LEAGUES:
    if ONLY and lg != ONLY: continue
    d = os.path.join(OUT, slug(lg)); os.makedirs(d, exist_ok=True)
    end = min(now_h, st + DAYS * 86400) if lg != 'Forbidden Rites' else now_h
    for h in range(st - 6 * 3600, end + 1, 3600):
        if not os.path.exists(os.path.join(d, f'{h}.json.gz')): q.put((lg, h, d))
print('todo', q.qsize(), flush=True)
def get(h):
    r = urllib.request.Request(f'https://web.poecdn.com/api/currency-exchange/poe2/{h}', headers={'User-Agent': UA, 'Accept-Encoding': 'gzip'})
    with urllib.request.urlopen(r, timeout=60) as f:
        b = f.read()
        if f.headers.get('Content-Encoding') == 'gzip': b = gzip.decompress(b)
    return json.loads(b)
done = [0]
def worker():
    while True:
        try: lg, h, d = q.get_nowait()
        except queue.Empty: return
        for a in range(4):
            try: data = get(h); break
            except Exception as e: time.sleep(5 * (a + 1))
        else: continue
        keep = []
        for m in data.get('markets', []):
            if m['league'] != lg: continue
            a_, b_ = m['market_pair']; g = lambda o, k: (o or {}).get(k, 0)
            keep.append([a_, b_, g(m['volume_traded'], a_), g(m['volume_traded'], b_), g(m['lowest_stock'], a_), g(m['lowest_stock'], b_), g(m['highest_stock'], a_), g(m['highest_stock'], b_), g(m['lowest_ratio'], a_), g(m['lowest_ratio'], b_), g(m['highest_ratio'], a_), g(m['highest_ratio'], b_)])
        p = os.path.join(d, f'{h}.json.gz')
        with gzip.open(p + '.tmp', 'wt') as f: json.dump({'h': h, 'm': keep}, f)
        os.replace(p + '.tmp', p)
        done[0] += 1
        if done[0] % 200 == 0: print('done', done[0], flush=True)
        time.sleep(0.3)
# reuse FR files we already have
import shutil, glob
frd = os.path.join(OUT, 'forbidden-rites')
for f in glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cx', '*.json.gz')):
    t = os.path.join(frd, os.path.basename(f))
    if not os.path.exists(t): shutil.copy(f, t)
q2 = queue.Queue()
while not q.empty():
    it = q.get()
    if not os.path.exists(os.path.join(it[2], f'{it[1]}.json.gz')): q2.put(it)
q = q2
print('todo after reuse', q.qsize(), flush=True)
ts = [threading.Thread(target=worker) for _ in range(3)]
[t.start() for t in ts]; [t.join() for t in ts]
print('finished', done[0], flush=True)
