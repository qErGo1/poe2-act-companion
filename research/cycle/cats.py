import json, re
NAMES = json.load(open('/workspace/poe2-act-companion/repo/overlay/main/services/market-names.json'))
BASE = None
def name_of(i):
    global BASE
    if i in NAMES: return NAMES[i][0], NAMES[i][1]
    if BASE is None: BASE = json.load(open('/workspace/poe2-act-companion/adviser/samples/base_items.json'))
    if i in BASE: return BASE[i]['name'], ''
    return re.sub(r'([a-z])([A-Z0-9])', r'\1 \2', i.split('/')[-1]), ''
def category(i, name, ninja):
    if re.match(r'^Omen of', name, re.I): return 'Omens'
    if ninja in ('LineageSupportGems', 'UncutGems') or re.search(r'/Gems?/', i): return 'Gems'
    if ninja == 'Delirium' or 'DistilledEmotion' in i: return 'Emotions'
    if re.search('Catalyst', name, re.I): return 'Catalysts'
    if re.search('Essence', name, re.I): return 'Essences'
    if ninja == 'SoulCores' or re.search(r'SoulCores/SoulCore', i): return 'Soul cores'
    if ninja: return ninja
    if re.search(r'SoulCores/Rune', i): return 'Runes'
    if re.search(r'SoulCores/Idol', i): return 'Idols'
    if re.search(r'SoulCores/Talisman', i): return 'Talismans'
    if '/Currency/' in i: return 'Currency'
    return 'Other'
def meta(i):
    n, nj = name_of(i)
    return n, category(i, n, nj)
def essence_tier(name):
    if name.startswith('Perfect'): return 'Perfect'
    if name.startswith('Greater'): return 'Greater'
    if name.startswith('Lesser'): return 'Lesser'
    if re.match(r'^(Essence of|Corrupted)', name) or 'Essence of' in name: return 'Normal'
    return 'Other'
