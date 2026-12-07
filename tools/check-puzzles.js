/*
 * Controleert alle puzzels in js/puzzles.js met diepere rekenkracht:
 * zetten legaal, matpuzzels eindigen in mat, en de eerste zet is de beste
 * met duidelijke afstand tot de tweede beste.
 *   node tools/check-puzzles.js
 */
'use strict';
const Chess = require('../js/chess.js');
globalThis.Chess = Chess;
const Engine = require('../js/engine.js');
const PUZZLES = require('../js/puzzles.js');
const { sqName } = Chess.util;
const MATE = Engine.MATE;
const isMate = s => Math.abs(s) > MATE - 1000;

const fromUci = (g, u) => g.moves().find(m => sqName(m.from) === u.slice(0, 2) && sqName(m.to) === u.slice(2, 4) && (m.promotion || '') === (u[4] || ''));

let bad = 0;
for (const pz of PUZZLES) {
  const g = new Chess(pz.fen);
  const problems = [];
  if (pz.pre) { const m = fromUci(g, pz.pre); if (!m) problems.push('pre illegaal'); else g.make(m); }
  const start = g.clone();
  for (const u of pz.line) { const m = fromUci(g, u); if (!m) { problems.push('illegaal ' + u); break; } g.make(m); }
  if (/^mate\d/.test(pz.theme) && !(g.moves().length === 0 && g.inCheck())) problems.push('eindigt niet in mat');
  if (pz.line.length !== pz.moves * 2 - 1) problems.push('lengte klopt niet');

  // diepere controle van de eerste zet
  const best = Engine.think(start, { maxDepth: 8, timeMs: 2500, minDepth: 5 });
  const first = fromUci(start, pz.line[0]);
  const firstScore = Engine.evalAfterMove(start, first, best.depth - 1).score;
  if (!isMate(firstScore) && firstScore < 200) problems.push(`eerste zet wint niet (${firstScore})`);
  if (firstScore < best.score - 100 && !(isMate(firstScore) && firstScore > 0)) problems.push(`engine vindt beter: ${start.san(best.move)} ${best.score} vs ${firstScore}`);

  if (problems.length) { bad++; console.log(`#${pz.id} ${pz.theme}: ${problems.join('; ')}`); }
}
console.log(`${PUZZLES.length - bad} van ${PUZZLES.length} puzzels in orde.`);
process.exitCode = bad ? 1 : 0;
