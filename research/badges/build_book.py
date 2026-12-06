# Build the badge price book like the app does (before: poe.ninja only; after: + poe2scout fallback + uniques), download icons.
import json, urllib.request, urllib.parse, os, hashlib, time, concurrent.futures as cf
UA = 'POE2ActCompanion/0.8.6 (overlay price badges; github.com/qErGo1/poe2-act-companion)'
L = 'Forbidden Rites'
TYPES = ["Currency", "Fragments", "Abyss", "Essences", "SoulCores", "Idols", "Runes", "Ritual", "Expedition", "Delirium", "Breach", "Verisium", "LineageSupportGems"]
def get(u):
    r = urllib.request.Request(u, headers={'User-Agent': UA, 'Accept': 'application/json'})
    return json.load(urllib.request.urlopen(r, timeout=60))
os.makedirs('icons', exist_ok=True)
before = {}
for t in TYPES:
    p = get('https://poe.ninja/poe2/api/economy/exchange/current/overview?' + urllib.parse.urlencode({'league': L, 'type': t}))
    meta = {i['id']: i for i in p.get('items', []) + p.get('core', {}).get('items', [])}
    for line in p['lines']:
        it = meta.get(line['id'])
        if not it or not it.get('image') or (line.get('primaryValue') or 0) <= 0: continue
        if it['name'].startswith(('Uncut ', 'Thaumaturgic Flux')): continue
        before[it['name']] = {'id': (it.get('category') or t) + ':' + it['id'], 'name': it['name'], 'image': 'https://web.poecdn.com' + it['image'], 'divine': line['primaryValue'], 'src': 'ninja', 'cat': t, 'w': 1, 'h': 1}
lg = [x for x in get('https://api.poe2scout.com/poe2/Leagues') if x['Value'] == L][0]
exPerDiv = lg['DivinePrice']
cats = get('https://api.poe2scout.com/poe2/Leagues/' + urllib.parse.quote(L) + '/Items/Categories')
after = dict(before)
SC_SKIP = {'uncutgems', 'vaultkeys', 'incursion'}
for c in cats['CurrencyCategories']:
    if c['ApiId'] in SC_SKIP: continue
    d = get('https://api.poe2scout.com/poe2/Leagues/' + urllib.parse.quote(L) + '/Currencies/ByCategory?' + urllib.parse.urlencode({'Category': c['ApiId'], 'Page': 1, 'PerPage': 250}))
    for it in d['Items']:
        n = it['Text']
        if n in after or not it.get('IconUrl') or not (it.get('CurrentPrice') or 0) > 0: continue
        if n.startswith(('Uncut ', 'Thaumaturgic Flux')): continue
        if (it.get('CurrentQuantity') or 0) < 5: continue
        after[n] = {'id': 'scout:' + it['ApiId'], 'name': n, 'image': it['IconUrl'].replace('.com//', '.com/'), 'divine': it['CurrentPrice'] / exPerDiv, 'src': 'scout', 'cat': c['ApiId'], 'w': 1, 'h': 1}
    time.sleep(0.3)
uniques = {}
import base64, re
for c in cats['UniqueCategories']:
    d = get('https://api.poe2scout.com/poe2/Leagues/' + urllib.parse.quote(L) + '/Uniques/ByCategory?' + urllib.parse.urlencode({'Category': c['ApiId'], 'Page': 1, 'PerPage': 250}))
    for it in d['Items']:
        m = re.search(r'/gen/image/([^/]+)/', it.get('IconUrl') or '')
        if not m: continue
        js = json.loads(base64.urlsafe_b64decode(m.group(1) + '=='))[2]
        uniques[it['Name'] + '|' + it['Type']] = {'id': 'unique:' + str(it['UniqueItemId']), 'name': it['Name'], 'base': it['Type'], 'image': it['IconUrl'], 'divine': (it.get('CurrentPrice') or 0) / exPerDiv, 'qty': it.get('CurrentQuantity') or 0, 'w': js.get('w', 1), 'h': js.get('h', 1), 'cat': c['ApiId'], 'src': 'scout'}
    time.sleep(0.3)
def dl(x):
    f = 'icons/' + hashlib.sha1(x['image'].encode()).hexdigest() + '.png'
    if not os.path.exists(f):
        r = urllib.request.Request(x['image'], headers={'User-Agent': UA})
        open(f, 'wb').write(urllib.request.urlopen(r, timeout=60).read())
    x['file'] = f
with cf.ThreadPoolExecutor(6) as ex: list(ex.map(dl, list(after.values()) + list(uniques.values())))
json.dump({'before': list(before.values()), 'after': list(after.values()), 'uniques': list(uniques.values()), 'exPerDiv': exPerDiv}, open('book.json', 'w'))
print('before', len(before), 'after', len(after), 'uniques', len(uniques))
import collections
print('added by scout per cat', collections.Counter(v['cat'] for v in after.values() if v['src'] == 'scout'))
