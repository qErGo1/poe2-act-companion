# Fetch inventory icons of released gear bases from poe2wiki (MediaWiki API, polite UA, low concurrency).
import json, urllib.request, urllib.parse, os, time, concurrent.futures as cf
UA = 'POE2ActCompanion/0.8.6 build script (github.com/qErGo1/poe2-act-companion)'
B = json.load(open('base_items.json'))
GEAR = {'Ring','Amulet','Belt','Body Armour','Boots','Gloves','Helmet','Shield','Buckler','Focus','Quiver','Bow','Crossbow','Wand','Staff','Warstaff','Sceptre','One Hand Mace','Two Hand Mace','Spear','Claw','Dagger','One Hand Sword','Two Hand Sword','One Hand Axe','Two Hand Axe','Flail','Talisman','Jewel','LifeFlask','ManaFlask','UtilityFlask','Charm','Relic','TowerAugmentation','Trap'}
bases = {}
for k, v in B.items():
    if v.get('item_class') not in GEAR or v.get('release_state') != 'released': continue
    dds = (v.get('visual_identity') or {}).get('dds_file')
    if not dds: continue
    bases.setdefault(dds, {'art': dds[:-4], 'name': v['name'], 'w': v['inventory_width'], 'h': v['inventory_height']})
lst = list(bases.values())
def api(titles):
    q = urllib.parse.urlencode({'action': 'query', 'titles': '|'.join(titles), 'prop': 'imageinfo', 'iiprop': 'url|size', 'format': 'json'})
    return json.load(urllib.request.urlopen(urllib.request.Request('https://www.poe2wiki.net/api.php?' + q, headers={'User-Agent': UA}), timeout=60))
title = lambda b: 'File:' + b['name'] + ' inventory icon.png'
urls = {}
for i in range(0, len(lst), 50):
    chunk = lst[i:i+50]
    d = api([title(b) for b in chunk])
    norm = {n['to']: n['from'] for n in d['query'].get('normalized', [])}
    for p in d['query']['pages'].values():
        if 'imageinfo' in p:
            urls[norm.get(p['title'], p['title'])] = p['imageinfo'][0]['url']
    time.sleep(0.5)
def dl(b):
    u = urls.get(title(b))
    if not u: return 'nourl'
    f = 'baseart/' + b['art'].replace('/', '_') + '.png'
    if not os.path.exists(f):
        open(f, 'wb').write(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': UA}), timeout=60).read())
        time.sleep(0.1)
    b['file'] = f
    return 'ok'
with cf.ThreadPoolExecutor(3) as ex: res = list(ex.map(dl, lst))
import collections; print(collections.Counter(res), len(lst))
json.dump([b for b in lst if 'file' in b], open('baseart/index.json', 'w'))
