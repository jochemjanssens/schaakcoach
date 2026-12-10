/*
 * Tests voor de zettengenerator, engine, coach, roadmap en puzzels.
 *   node --test tests/
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Chess = require('../js/chess.js');
globalThis.Chess = Chess;
const Engine = require('../js/engine.js');
globalThis.Engine = Engine;
const Coach = require('../js/coach.js');
const Roadmap = require('../js/roadmap.js');
const PUZZLES = require('../js/puzzles.js');
const { sqName, sameMove } = Chess.util;

function perft(g, depth) {
  if (depth === 0) return 1;
  const ms = g.moves();
  if (depth === 1) return ms.length;
  let n = 0;
  for (const m of ms) { g.make(m); n += perft(g, depth - 1); g.unmake(); }
  return n;
}

const uci = (g, u) => g.moves().find(m => sqName(m.from) === u.slice(0, 2) && sqName(m.to) === u.slice(2, 4) && (m.promotion || '') === (u[4] || ''));

// Bekende perft-waarden (chessprogramming.org/Perft_Results).
const PERFT = [
  ['startstelling', Chess.START_FEN, [20, 400, 8902, 197281]],
  ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['positie 3 (en passant, pennen)', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['positie 4 (promotie, rokade)', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['positie 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];

for (const [name, fen, counts] of PERFT) {
  test(`perft ${name}`, () => {
    const g = new Chess(fen);
    counts.forEach((n, i) => assert.equal(perft(g, i + 1), n, `diepte ${i + 1}`));
    assert.equal(g.fen(), new Chess(fen).fen(), 'make/unmake herstelt de stelling');
  });
}

test('fen gaat heen en terug', () => {
  for (const [, fen] of PERFT) assert.equal(new Chess(fen).fen(), fen);
});

test('mat, pat en te weinig materiaal', () => {
  const mate = new Chess('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
  assert.equal(mate.moves().length, 0);
  assert.ok(mate.inCheck());
  const stale = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.equal(stale.moves().length, 0);
  assert.ok(!stale.inCheck());
  assert.ok(new Chess('8/8/4k3/8/8/2K5/8/6B1 w - - 0 1').insufficient());
  assert.ok(!new Chess('8/8/4k3/8/8/2K5/8/5RB1 w - - 0 1').insufficient());
});

test('engine vindt mat in 1 en slaat een hangende dame', () => {
  const g = new Chess('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  const r = Engine.think(g, { maxDepth: 3, timeMs: 1000 });
  assert.equal(sqName(r.move.from) + sqName(r.move.to), 'a1a8');
  assert.ok(r.score > Engine.MATE - 1000);
  const h = new Chess('rnb1kbnr/pppp1ppp/8/4p1q1/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1');
  const t = Engine.think(h, { maxDepth: 3, timeMs: 1000 });
  assert.equal(sqName(t.move.from) + sqName(t.move.to), 'f3g5');
});

test('elke tegenstander kiest een legale zet', () => {
  const g = new Chess();
  for (const o of Roadmap.OPPONENTS.slice(0, 10)) {
    const m = Engine.chooseMove(g, o.cfg, [g.key()]);
    assert.ok(g.moves().some(x => sameMove(x, m)), o.name);
  }
});

test('zwakke tegenstanders laten vaker een gratis dame staan dan sterkere', () => {
  const h = new Chess('rnb1kbnr/pppp1ppp/8/4p1q1/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 1');
  const takes = o => { let n = 0; for (let i = 0; i < 60; i++) { const m = Engine.chooseMove(h, o.cfg); if (sqName(m.from) + sqName(m.to) === 'f3g5') n++; } return n; };
  const O = Roadmap.OPPONENTS;
  const weakest = takes(O[0]), mid = takes(O[4]), strong = takes(O[8]);
  assert.ok(weakest < 25, `Bram pakt de dame ${weakest}/60`);
  assert.ok(weakest < mid && mid <= strong, `${weakest} < ${mid} <= ${strong}`);
  assert.ok(strong > 50, `Joris pakt de dame ${strong}/60`);
});

test('coach: beste zet, blunder en mat', () => {
  const start = new Chess();
  const fbE4 = Coach.analyze(start, uci(start, 'e2e4'), {});
  assert.ok(['best', 'excellent', 'good'].includes(fbE4.cls), fbE4.cls);

  // Dame zomaar weggeven: Dg4?? Lxg4
  const g = new Chess('rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
  const fb = Coach.analyze(g, uci(g, 'd1g4'), {});
  assert.equal(fb.cls, 'blunder');
  assert.ok(fb.bestMove && fb.replyMove);

  // Mat zetten is de beste zet; wie het mat mist, krijgt het mat als betere zet te zien
  const m = new Chess('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');
  assert.equal(Coach.analyze(m, uci(m, 'a1a8'), {}).cls, 'best');
  const missed = Coach.analyze(m, uci(m, 'g1f1'), {});
  assert.ok(['miss', 'inaccuracy', 'mistake'].includes(missed.cls), missed.cls);
  assert.equal(sqName(missed.bestMove.from) + sqName(missed.bestMove.to), 'a1a8');
});

test('coach: notatie en samenvatting', () => {
  // Engelse notatie: K, Q, R, B, N
  assert.equal(Coach.fmtSan('Nf3'), 'Nf3');
  assert.equal(Coach.fmtSan('Bxe5+'), 'Bxe5+');
  assert.equal(Coach.fmtSan('e8=Q#'), 'e8=Q#');
  assert.equal(new Chess().san(new Chess().moves().find(m => sqName(m.from) === 'g1' && sqName(m.to) === 'f3')), 'Nf3');
  const sum = Coach.summarize([{ cls: 'best', accuracy: 100 }, { cls: 'blunder', accuracy: 20 }]);
  assert.equal(sum.moves, 2);
  assert.equal(sum.accuracy, 60);
  assert.equal(sum.counts.blunder, 1);
});

test('roadmap: sterren en vrijspelen', () => {
  assert.equal(Roadmap.starsFor(90, false, true), 3);
  assert.equal(Roadmap.starsFor(90, false, false), 2, 'met coach hooguit twee sterren');
  assert.equal(Roadmap.starsFor(90, true, true), 2, 'hulp gebruikt');
  assert.equal(Roadmap.starsFor(75, false, true), 2);
  assert.equal(Roadmap.starsFor(50, false, true), 1);
  assert.ok(Roadmap.isUnlocked({}, 0));
  assert.ok(!Roadmap.isUnlocked({}, 1));
  assert.equal(Roadmap.OPPONENTS.length, 18);
  assert.equal(new Set(Roadmap.OPPONENTS.map(o => o.id)).size, 18, 'unieke ids');
  Roadmap.OPPONENTS.forEach((o, i) => { if (i) assert.ok(o.rating > Roadmap.OPPONENTS[i - 1].rating, 'oplopende sterkte'); });
  assert.equal(Roadmap.TIERS[Roadmap.TIERS.length - 1].last, 17);
  assert.deepEqual(Roadmap.clean({ piet: 3, [Roadmap.OPPONENTS[0].id]: 2 }), { [Roadmap.OPPONENTS[0].id]: 2 }, 'oude voortgang vervalt');
  assert.ok(Roadmap.isUnlocked({ [Roadmap.OPPONENTS[0].id]: 1 }, 1));
  assert.equal(Roadmap.currentIndex({ [Roadmap.OPPONENTS[0].id]: 2, [Roadmap.OPPONENTS[1].id]: 1 }), 2);
});

test('puzzels: unieke ids, legale zetten, matpuzzels eindigen in mat', () => {
  const ids = new Set();
  for (const pz of PUZZLES) {
    assert.ok(!ids.has(pz.id), `dubbele id ${pz.id}`);
    ids.add(pz.id);
    const g = new Chess(pz.fen);
    if (pz.pre) { const m = uci(g, pz.pre); assert.ok(m, `#${pz.id} pre`); g.make(m); }
    for (const u of pz.line) { const m = uci(g, u); assert.ok(m, `#${pz.id} ${u}`); g.make(m); }
    assert.equal(pz.line.length, pz.moves * 2 - 1, `#${pz.id} lengte`);
    if (/^mate\d/.test(pz.theme)) assert.ok(!g.moves().length && g.inCheck(), `#${pz.id} geen mat`);
  }
});
