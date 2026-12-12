"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { detectLeague, fromIndexState, DEFAULT_LEAGUE } = require("../main/services/league");

// Shapes captured from poe.ninja / poe2scout on 2026-12-12 (Conquerors of Wraeclast launch).
const INDEX = { economyLeagues: [
  { name: "Conquerors of Wraeclast", hardcore: false, indexed: true, isPrivate: false },
  { name: "HC Conquerors of Wraeclast", hardcore: true, indexed: false, isPrivate: false },
  { name: "Standard", hardcore: false, indexed: false, isPrivate: false },
  { name: "Hardcore", hardcore: true, indexed: false, isPrivate: false },
  { name: "Early Access", hardcore: false, indexed: false, isPrivate: false },
  { name: "HC Early Access", hardcore: true, indexed: false, isPrivate: false }] };
const LIST = [{ id: "Conquerors of Wraeclast" }, { id: "HC Conquerors of Wraeclast" }, { id: "Standard" }, { id: "Hardcore" }, { id: "Early Access" }];
const SCOUT = [{ Value: "Runes of Aldur", IsCurrent: false }, { Value: "Forbidden Rites", IsCurrent: false }, { Value: "Conquerors of Wraeclast", IsCurrent: true }, { Value: "HC Conquerors of Wraeclast", IsCurrent: true }];
const sources = (over = {}) => async (url) => {
  const v = /index-state/.test(url) ? over.index ?? INDEX : /poe2scout/.test(url) ? over.scout ?? SCOUT : over.list ?? LIST;
  if (v instanceof Error) throw v;
  return v;
};
const probeOk = (leagues) => async (l) => leagues.includes(l);

test("picks the indexed league, not Standard / Early Access / hardcore", async () => {
  const r = await detectLeague({ getJson: sources(), probe: probeOk(["Conquerors of Wraeclast"]) });
  assert.equal(r.league, "Conquerors of Wraeclast");
  assert.equal(r.source, "ninja-index");
});

test("does not depend on list order: a new league listed after an old one still wins by 'indexed'", () => {
  const idx = { economyLeagues: [
    { name: "Forbidden Rites", hardcore: false, indexed: false }, { name: "Next League", hardcore: false, indexed: true }] };
  assert.deepEqual(fromIndexState(idx), ["Next League", "Forbidden Rites"]);
});

test("falls through to poe2scout when poe.ninja's index fails, then to the plain list", async () => {
  let r = await detectLeague({ getJson: sources({ index: new Error("HTTP 500") }), probe: probeOk(["Conquerors of Wraeclast"]) });
  assert.deepEqual([r.league, r.source], ["Conquerors of Wraeclast", "poe2scout"]);
  r = await detectLeague({ getJson: sources({ index: new Error("x"), scout: new Error("y") }), probe: probeOk(["Conquerors of Wraeclast"]) });
  assert.deepEqual([r.league, r.source], ["Conquerors of Wraeclast", "ninja-list"]);
});

test("a candidate without poe.ninja data is skipped for the next one", async () => {
  const idx = { economyLeagues: [{ name: "Empty League", indexed: true }, { name: "Conquerors of Wraeclast", indexed: false }] };
  const r = await detectLeague({ getJson: sources({ index: idx }), probe: probeOk(["Conquerors of Wraeclast"]) });
  assert.equal(r.league, "Conquerors of Wraeclast");
});

test("manual override wins and needs no network", async () => {
  const r = await detectLeague({ getJson: async () => { throw new Error("no network"); }, override: "  Forbidden Rites ", probe: async () => false });
  assert.deepEqual([r.league, r.source], ["Forbidden Rites", "manual"]);
});

test("every source down: last known good league, then the built-in default", async () => {
  const down = async () => { throw new Error("offline"); };
  let r = await detectLeague({ getJson: down, lastKnown: "Forbidden Rites", probe: async () => true });
  assert.deepEqual([r.league, r.source], ["Forbidden Rites", "last-known"]);
  r = await detectLeague({ getJson: down, probe: async () => true });
  assert.deepEqual([r.league, r.source], [DEFAULT_LEAGUE, "default"]);
});

test("probe failing (offline after the lists were cached) keeps the last known league", async () => {
  const r = await detectLeague({ getJson: sources(), lastKnown: "Conquerors of Wraeclast", probe: async () => { throw new Error("offline"); } });
  assert.deepEqual([r.league, r.source], ["Conquerors of Wraeclast", "last-known"]);
});

test("a league that ended (no candidate has data) keeps the last known league instead of an empty one", async () => {
  const r = await detectLeague({ getJson: sources(), lastKnown: "Forbidden Rites", probe: async () => false });
  assert.equal(r.league, "Forbidden Rites");
});
