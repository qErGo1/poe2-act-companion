"use strict";
// Current-league detection for the price sources, with a last-known-good fallback and a manual override.
// Sources, in order: poe.ninja index-state (flags the league it indexes), poe2scout (IsCurrent),
// poe.ninja's plain league list. A candidate is only accepted when poe.ninja has currency data for it.
const DEFAULT_LEAGUE = "Conquerors of Wraeclast";
const NINJA_INDEX = "https://poe.ninja/poe2/api/data/index-state";
const NINJA_LEAGUES = "https://poe.ninja/poe2/api/economy/leagues";
const SCOUT_LEAGUES = "https://api.poe2scout.com/poe2/Leagues";

const isPermanent = (n) => /^(standard|hardcore|early access)$/i.test(n);
const isHardcore = (n) => /^hc\b/i.test(n);
const usable = (n) => typeof n === "string" && n.trim() && !isPermanent(n.trim()) && !isHardcore(n.trim());

function fromIndexState(state) {
  const rows = ((state && state.economyLeagues) || []).filter((l) => l && usable(l.name) && !l.hardcore && !l.isPrivate);
  return [...rows.filter((l) => l.indexed), ...rows.filter((l) => !l.indexed)].map((l) => l.name.trim());
}
function fromScout(list) {
  return (Array.isArray(list) ? list : []).filter((l) => l && l.IsCurrent && usable(l.Value)).map((l) => l.Value.trim());
}
function fromList(list) {
  return (Array.isArray(list) ? list : []).map((r) => (r && (r.name || r.id)) || "").filter(usable).map((n) => n.trim());
}

// deps: { getJson(url), probe(league) -> Promise<boolean>, override, lastKnown, log }
// Returns { league, source, candidates }. source: manual | ninja-index | poe2scout | ninja-list | last-known | default.
async function detectLeague(deps) {
  const log = deps.log || (() => {});
  const override = (deps.override || "").trim();
  if (override) return { league: override, source: "manual", candidates: [override] };
  const cands = [];
  const add = (names, source) => { for (const n of names) if (!cands.some((c) => c.league === n)) cands.push({ league: n, source }); };
  const tries = [[NINJA_INDEX, fromIndexState, "ninja-index"], [SCOUT_LEAGUES, fromScout, "poe2scout"], [NINJA_LEAGUES, fromList, "ninja-list"]];
  for (const [url, pick, source] of tries) {
    try { add(pick(await deps.getJson(url)), source); }
    catch (error) { log(`league source ${source} failed: ${error.message}`); }
  }
  let unknown = false;
  for (const c of cands.slice(0, 4)) {
    try { if (await deps.probe(c.league)) return { league: c.league, source: c.source, candidates: cands.map((x) => x.league) }; }
    catch (error) { unknown = true; log(`probe ${c.league} failed: ${error.message}`); break; }
  }
  const last = (deps.lastKnown || "").trim();
  if (last) return { league: last, source: "last-known", candidates: cands.map((x) => x.league) };
  if (cands.length && unknown) return { league: cands[0].league, source: cands[0].source, candidates: cands.map((x) => x.league) };
  if (cands.length) return { league: cands[0].league, source: cands[0].source, candidates: cands.map((x) => x.league) };
  return { league: DEFAULT_LEAGUE, source: "default", candidates: [] };
}

module.exports = { detectLeague, fromIndexState, fromScout, fromList, DEFAULT_LEAGUE };
