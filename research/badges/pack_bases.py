# Pack base-art thumbnails (RGB over slot navy) for the unique/base guard: 28 px for 1x1, 16 px per cell otherwise.
import json, gzip, struct
from PIL import Image
idx = json.load(open('baseart/index.json'))
NAVY = (3, 3, 28)
items, blob = [], bytearray()
skipped = 0
for b in sorted(idx, key=lambda x: x['art']):
    im = Image.open(b['file']).convert('RGBA')
    w, h = b['w'], b['h']
    if abs(im.width / im.height - w / h) > 0.12: skipped += 1; continue
    P = 28 if (w == 1 and h == 1) else 16
    th = im.resize((P * w, P * h), Image.LANCZOS)
    bg = Image.new('RGBA', th.size, NAVY + (255,)); bg.alpha_composite(th)
    rgb = bg.convert('RGB').tobytes()
    items.append([b['art'], w, h, P, len(blob)]); blob += rgb
head = json.dumps({'source': 'poe2wiki.net inventory icons of released gear bases (RePoE poe2 base_items), downsampled', 'items': items}, separators=(',', ':')).encode()
data = struct.pack('<I', len(head)) + head + bytes(blob)
open('../repo/overlay/main/services/badge-bases.bin', 'wb').write(gzip.compress(data, 9))
print(len(items), 'bases, skipped', skipped, 'raw', len(data), 'gz', len(gzip.compress(data, 9)))
