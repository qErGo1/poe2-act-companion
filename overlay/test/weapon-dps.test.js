"use strict";
// Weapon DPS in the price checker (1.1.1), ported from Exiled Exchange 2 (MIT).
// ee2-expected.json holds what EE2 itself (commit ea5ef6e) computed for its fixture items: the
// displayed pDPS / eDPS from ItemInfo.vue and the DPS filter rolls from weaponProps.
// Run: node --test overlay/test/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const P = require("../main/services/item-parser");
const W = require("../main/services/weapon-dps");
const Q = require("../main/services/trade-query");

const DIR = path.join(__dirname, "items", "weapons");
const read = (n) => fs.readFileSync(path.join(DIR, n), "utf8");
const expected = JSON.parse(read("ee2-expected.json"));
const dpsOf = (text) => W.weaponDps(P.parseItem(text), text);

test("displayed pDPS / eDPS / total match Exiled Exchange 2 on its fixture items", () => {
  let weapons = 0;
  for (const e of expected.items) {
    const file = path.join(DIR, e.name + ".txt");
    if (!fs.existsSync(file)) continue;
    const got = dpsOf(fs.readFileSync(file, "utf8"));
    if (!e.display) { assert.equal(got, null, `${e.name} is not a weapon with attacks; EE2 shows no DPS`); continue; }
    assert.ok(got, `${e.name}: no DPS computed`);
    weapons++;
    assert.equal(got.pdps, e.display.phys, `${e.name} pDPS`);
    assert.equal(got.edps, e.display.elem, `${e.name} eDPS`);
    assert.equal(got.total, e.display.phys + e.display.elem, `${e.name} total`);
  }
  assert.ok(weapons >= 8, `only ${weapons} fixture weapons compared`);
});

test("trade filter DPS rolls match EE2 weaponProps (physical at 20% quality when improvable)", () => {
  let checked = 0;
  for (const e of expected.items) {
    const file = path.join(DIR, e.name + ".txt");
    if (!fs.existsSync(file) || !e.display) continue;
    const got = dpsOf(fs.readFileSync(file, "utf8"));
    if (e.filter.pdps != null) { assert.equal(Math.floor(got.filter.pdps), e.filter.pdps, `${e.name} filter pDPS`); checked++; }
    if (e.filter.edps != null) assert.equal(Math.floor(got.filter.edps), e.filter.edps, `${e.name} filter eDPS`);
    if (e.filter.dps != null) assert.equal(Math.floor(got.filter.dps), e.filter.dps, `${e.name} filter total DPS`);
  }
  assert.ok(checked >= 8);
});

test("a 0% quality weapon gets its physical filter DPS at 20% quality, a corrupted one does not", () => {
  const magic = dpsOf(read("MagicItem.txt"));
  assert.equal(magic.quality, 0);
  assert.ok(Math.abs(magic.filter.pdps - magic.pdps * 1.2) < 1.5, "q20 scaling");
  const corr = dpsOf(read("plain-corrupted-magic-mace.txt"));
  assert.equal(Math.floor(corr.filter.pdps), corr.pdps > 0 ? Math.floor(corr.physical * corr.aps) : 0);
});

test("chaos damage on a weapon gives chaos DPS and is part of the total", () => {
  const base = dpsOf(read("RareItem.txt"));
  const c = dpsOf(read("plain-chaos-bow.txt"));
  assert.equal(c.cdps, Math.round(30 * 1.2));
  assert.equal(c.pdps, base.pdps);
  assert.equal(c.edps, base.edps);
  assert.equal(c.total, base.total + c.cdps);
});

test("unique weapons show DPS too (EE2 drops it for uniques)", () => {
  const u = dpsOf(read("plain-unique-bow.txt"));
  assert.equal(u.pdps, Math.round(20 * 1.4));
});

test("DPS min filters go to trade2 equipment_filters dps / pdps / edps, only when ticked", () => {
  const text = read("RareItem.txt");
  const item = P.parseItem(text);
  const f = Q.defaultFilters(item, [], { dps: W.weaponDps(item, text) });
  assert.ok(f.weapon && f.weapon.pdps.min > 0 && f.weapon.edps.min > 0 && f.weapon.dps.min > 0);
  assert.equal(f.weapon.pdps.enabled || f.weapon.edps.enabled || f.weapon.dps.enabled, false);
  let q = Q.buildQuery(f).query;
  assert.equal(q.filters.equipment_filters, undefined, "unticked DPS filters are not sent");
  f.weapon.pdps.enabled = true; f.weapon.dps.enabled = true; f.weapon.dps.min = 150;
  f.sockets = { enabled: true, min: 1 };
  q = Q.buildQuery(f).query;
  assert.deepEqual(q.filters.equipment_filters.filters, { rune_sockets: { min: 1 }, dps: { min: 150 }, pdps: { min: f.weapon.pdps.min } });
  // non-weapons carry no weapon filters
  const ring = P.parseItem(fs.readFileSync(path.join(__dirname, "items", "plain-ring.txt"), "utf8"));
  assert.equal(Q.defaultFilters(ring, [], { dps: W.weaponDps(ring, "") }).weapon, null);
});
