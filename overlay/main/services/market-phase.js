'use strict';
// League clock + league-cycle curve for the market adviser.
// t = hours since the league's Currency Exchange opened (first hour with >= 5 traded markets in GGG's hourly feed).
// The curve is the doc's piecewise P(t) with parameters fitted per item group on earlier PoE2 leagues (see market-curves.json).

// Detected from GGG's hourly Currency Exchange feed (first hour with >= 5 traded pairs), UTC.
const LEAGUE_STARTS = [
  { name: 'Dawn of the Hunt', version: '0.2', start: 1743818400 },     // 2025-04-05 02:00Z
  { name: 'Rise of the Abyssal', version: '0.3', start: 1756512000 },  // 2025-08-30 00:00Z
  { name: 'Fate of the Vaal', version: '0.4', start: 1765580400 },     // 2025-12-12 23:00Z
  { name: 'Runes of Aldur', version: '0.5', start: 1780095600 },       // 2026-05-29 23:00Z
  { name: 'Forbidden Rites', version: '0.5 event', start: 1788562800 } // 2026-09-04 23:00Z
];

function tableStart(league) {
  const row = LEAGUE_STARTS.find((r) => r.name.toLowerCase() === String(league || '').toLowerCase());
  return row ? row.start : null;
}

const ESS = (name) => (/^Perfect/.test(name) ? 'Perfect' : /^Greater/.test(name) ? 'Greater' : /^Lesser/.test(name) ? 'Lesser' : /Essence of/.test(name) ? 'Normal' : 'Other');
const MODEL_CATS = new Set(['Currency', 'Omens', 'Soul cores', 'Runes', 'Catalysts', 'Emotions', 'Fragments', 'Ritual', 'Abyss', 'Expedition', 'Gems', 'Breach', 'Idols', 'Verisium', 'Vaal']);
function groupOf(name, cat) {
  if (cat === 'Essences') return 'Essences ' + ESS(name);
  return MODEL_CATS.has(cat) ? cat : 'Other';
}

function piece(params, t) {
  if (params.cont) params = params.cont; // continuous fit: C and D pinned by continuity at 72 h and 336 h
  const [A, a, B] = params.p1, [C, b, g, phi] = params.p2, [D, d] = params.p3;
  if (t <= 72) return A * Math.exp(-a * Math.max(0, t) / 24) + B;
  if (t <= 336) return C * (1 + b * Math.sin((2 * Math.PI * (t - 72 - phi)) / 168)) * Math.exp((-g * (t - 72)) / 168);
  return D * (1 + d * Math.log1p((t - 336) / 168));
}
// The fitted pieces are not continuous at 72 h and 336 h; cross-fade +-12 h so the drift has no fake jumps.
// The fits cover the first 60 days; past that the curve is held flat instead of extrapolating the log term.
const CURVE_MAX_T = 1440;
function curveP(params, t) {
  t = Math.min(t, CURVE_MAX_T);
  const fade = (edge, lo, hi) => {
    const w = (t - (edge - 12)) / 24;
    return lo * (1 - w) + hi * w;
  };
  for (const edge of [72, 336]) {
    if (t > edge - 12 && t < edge + 12) return Math.max(1e-6, fade(edge, piece(params, edge - 12), piece(params, edge + 12)));
  }
  return Math.max(1e-6, piece(params, t));
}
function curveLogMove(params, t0, t1) {
  if (!params) return 0;
  return Math.log(curveP(params, t1) / curveP(params, t0));
}

// Labels come from the GGG hourly history of five PoE2 leagues (prices in divines, see research/poe2-league-cycle-economy.md):
// most groups open 2-16x above their weeks 3-4 level within the first 9 hours, deflate through weeks 1-2,
// settle in weeks 3-4 and then climb again (median 1.5-1.9x by days 50-60).
const PHASES = [
  { id: 'launch', until: 72, label: 'launch: scarcity spike, prices falling fast' },
  { id: 'week1', until: 168, label: 'week 1: post-launch deflation' },
  { id: 'week2', until: 336, label: 'week 2: still deflating, mid-tier omens soften' },
  { id: 'mid', until: 720, label: 'weeks 3-4: settling near equilibrium' },
  { id: 'late', until: Infinity, label: 'late league: inflation phase' }
];
function phaseOf(t) {
  if (!Number.isFinite(t) || t < 0) return { id: 'unknown', label: 'league age unknown' };
  return PHASES.find((p) => t < p.until);
}

module.exports = { LEAGUE_STARTS, tableStart, groupOf, curveP, curveLogMove, phaseOf, PHASES };
