# Bundle list of released gear base arts (RePoE poe2 base_items) for the price-badge base-art guard.
import json, collections
B = json.load(open('base_items.json'))
GEAR = {'Ring','Amulet','Belt','Body Armour','Boots','Gloves','Helmet','Shield','Buckler','Focus','Quiver','Bow','Crossbow','Wand','Staff','Warstaff','Sceptre','One Hand Mace','Two Hand Mace','Spear','Claw','Dagger','One Hand Sword','Two Hand Sword','One Hand Axe','Two Hand Axe','Flail','Talisman','Jewel','LifeFlask','ManaFlask','UtilityFlask','Charm','Relic','TowerAugmentation','Trap'}
out = {}
for k, v in B.items():
    if v.get('item_class') not in GEAR: continue
    if v.get('release_state') not in ('released', 'unique_only'): continue
    dds = (v.get('visual_identity') or {}).get('dds_file')
    if not dds or not dds.endswith('.dds'): continue
    art = dds[:-4]
    if art in out: continue
    out[art] = {'art': art, 'w': v['inventory_width'], 'h': v['inventory_height'], 'name': v['name'], 'unique_only': v.get('release_state') == 'unique_only'}
lst = sorted(out.values(), key=lambda x: x['art'])
print(len(lst), collections.Counter((x['w'], x['h']) for x in lst), sum(x['unique_only'] for x in lst))
json.dump({'source': 'RePoE poe2 base_items.json (repoe-fork.github.io/poe2), released gear bases', 'bases': [[x['art'], x['w'], x['h']] for x in lst if not x['unique_only']]}, open('../repo/overlay/main/services/badge-bases.json', 'w'), separators=(',', ':'))
