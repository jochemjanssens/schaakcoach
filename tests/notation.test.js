/* Tests voor de notatie-oefeningen.  node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Chess = require('../js/chess.js');
globalThis.Chess = Chess;
const N = require('../js/notation.js');
const { sqName } = Chess.util;

// vaste "willekeur" zodat de test herhaalbaar is
let seed = 7;
N.setRandom(() => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; });

test('elke soort zet is te maken, en de zet klopt met de stelling', () => {
  for (const kind of N.KINDS) {
    const t = N.moveTask(kind);
    assert.equal(t.kind, kind, kind);
    const g = new Chess(t.fen);
    const legal = g.moves();
    const m = legal.find(x => x.from === t.move.from && x.to === t.move.to && (x.promotion || '') === t.move.promotion);
    assert.ok(m, `${kind}: zet is legaal`);
    assert.equal(g.san(m, legal), t.san, kind);
  }
});

test('voorbeelden per soort', () => {
  assert.match(N.moveTask('castle').san, /^O-O(-O)?[+#]?$/);
  assert.match(N.moveTask('promo').san, /=[QRBN]/);
  assert.match(N.moveTask('pawnCapture').san, /^[a-h]x[a-h][1-8]/);
  assert.match(N.moveTask('disamb').san, /^[KQRBN][a-h1-8]x?[a-h][1-8]/);
  assert.match(N.moveTask('check').san, /[+#]$/);
});

test('foute antwoorden zijn anders dan het goede en uniek', () => {
  for (const san of ['Nf3', 'e4', 'Bxc6+', 'exd5', 'O-O', 'O-O-O', 'Nbd2', 'e8=Q+', 'Qh7#', 'Rxa8']) {
    const d = N.sanDistractors(san, 3);
    assert.equal(d.length, 3, san);
    assert.equal(new Set(d).size, 3, san);
    assert.ok(!d.includes(san), san);
  }
});

test('een ronde heeft 10 opgaven met het goede antwoord tussen de keuzes', () => {
  for (const type of ['findSquare', 'nameSquare', 'readMove', 'writeMove']) {
    const r = N.makeRound(type);
    assert.equal(r.length, N.ROUND, type);
    for (const q of r) {
      if (q.options) { assert.equal(q.options.length, 4); assert.ok(q.options.includes(q.answer)); assert.equal(new Set(q.options).size, 4); }
      if (type === 'findSquare' || type === 'nameSquare') assert.equal(q.answer, sqName(q.sq));
    }
  }
});
