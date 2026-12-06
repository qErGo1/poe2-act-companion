'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const DIR = path.join(__dirname, '..', 'cx');
function loadDigests() {
  const files = fs.readdirSync(DIR).filter(f => f.endsWith('.json.gz')).sort();
  const out = [];
  for (const f of files) { try { out.push(JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DIR, f))).toString())); } catch { } }
  out.sort((a, b) => a.h - b.h);
  // fill gaps with empty hours so indices stay hourly
  const full = [];
  for (let i = 0; i < out.length; i++) { if (i && out[i].h - out[i - 1].h > 3600) for (let h = out[i - 1].h + 3600; h < out[i].h; h += 3600) full.push({ h, m: [] }); full.push(out[i]); }
  return full;
}
let NAMES = null;
function names() {
  if (NAMES) return NAMES;
  const b = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'samples', 'base_items.json')));
  const cat = {};
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'samples')).filter(f => f.startsWith('ov_'))) {
    const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'samples', f)));
    for (const it of d.items) cat[it.name] = it.category;
  }
  NAMES = id => { const n = b[id] ? b[id].name : id.split('/').pop(); return { name: n, cat: cat[n] || (id.includes('/Gem') ? 'Gems' : id.includes('SoulCores/Rune') ? 'Runes' : '?') }; };
  return NAMES;
}
module.exports = { loadDigests, names };
