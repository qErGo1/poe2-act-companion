# 0.8.6 unique refs like the app: poe.ninja stash overview grouped by art, poe2scout only for arts poe.ninja lacks.
import json, base64, re, hashlib, os, urllib.request, concurrent.futures as cf, collections, zlib, struct
UA='POE2ActCompanion/0.8.6 (+https://github.com/qErGo1/poe2-act-companion)'
T=["UniqueWeapons","UniqueArmours","UniqueAccessories","UniqueFlasks","UniqueJewels","UniqueCharms","UniqueTablets","UniqueSanctumRelics"]
def info(u):
    m=re.search(r'/gen/image/([^/]+)/',u or '')
    if not m: return None
    o=json.loads(base64.urlsafe_b64decode(m.group(1)+'=='))[2]; return o.get('w',1),o.get('h',1),'Art/'+o['f'] if o.get('f') else ''
raw=zlib.decompress(open('../repo/overlay/main/services/badge-bases.bin','rb').read(),31)
n=struct.unpack('<I',raw[:4])[0]; baseArts={x[0] for x in json.loads(raw[4:4+n])['items']}
book=json.load(open('book_scout.json'))
byArt=collections.OrderedDict(); percat=collections.Counter()
for t in T:
    for l in json.load(open(f'ninja_u/{t}.json'))['lines']:
        i=info(l['icon'])
        if not i or not i[2]: continue
        byArt.setdefault(i[2],{'i':i,'icon':l['icon'],'lines':[],'cat':t})['lines'].append(l)
U=[];st=collections.Counter()
isv=lambda l: re.match(r'Rune(mastered|forged) ',l.get('baseType') or '')
for art,g in byArt.items():
    st['ninja_arts']+=1
    if art in baseArts: st['skip_base_art']+=1; continue
    pool=[l for l in g['lines'] if not l['corrupted']] or g['lines']
    plain=[l for l in pool if not isv(l)]
    pick=sorted(plain or pool,key=lambda l:-(l.get('listingCount') or 0))[0]
    priced=(pick['primaryValue'] or 0)>0 and (pick.get('listingCount') or 0)>=10
    more=priced and any(l is not pick and l['primaryValue']>pick['primaryValue']*2 and (l.get('listingCount') or 0)>=3 for l in pool)
    U.append({'id':'unique:'+art,'name':pick['name'],'base':pick['baseType'],'image':g['icon'],'divine':pick['primaryValue'] if priced else None,'qty':pick.get('listingCount') or 0,'w':g['i'][0],'h':g['i'][1],'cat':g['cat'],'src':'ninja','more':more})
    st['ninja_refs']+=1; st['ninja_priced']+=priced; st['ninja_more']+=more; percat[g['cat']]+=1
ninjaArts=set(byArt)
for u in book['uniques']:
    i=info(u['image'])
    if not i or i[2] in baseArts or i[2] in ninjaArts: continue
    if any(x['id']=='unique:'+i[2] for x in U): continue
    pr=u['qty']>=20 and u['divine']>0
    U.append(dict(u,id='unique:'+i[2],divine=u['divine'] if pr else None,src='scout',more=False)); st['scout_refs']+=1; st['scout_priced']+=pr
def dl(x):
    f='icons/'+hashlib.sha1(x['image'].encode()).hexdigest()+'.png'
    if not os.path.exists(f): open(f,'wb').write(urllib.request.urlopen(urllib.request.Request(x['image'],headers={'User-Agent':UA}),timeout=60).read())
    x['file']=f
with cf.ThreadPoolExecutor(6) as ex: list(ex.map(dl,U))
book['uniques']=U; json.dump(book,open('book.json','w'))
print(dict(st)); print(dict(percat))
