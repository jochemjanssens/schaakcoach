/* Tests voor het samenvoegen van voortgang tussen apparaten.  node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { merge, same } = require('../js/sync.js');

const laptop = {
  roadmap: { piet: 3, lotte: 1 }, roadmapReset: 0,
  puzzles: { solved: { 1: 'help', 2: 'clean' }, streak: 2, best: 4 },
  history: [{ id: 'a', t: 100, acc: 80 }, { id: 'b', t: 300, acc: 70 }],
  game: { gameId: 'g1', updatedAt: 500, entries: [1, 2] },
  updatedAt: 500,
};
const gsm = {
  roadmap: { piet: 2, lotte: 2, paul: 1 }, roadmapReset: 0,
  puzzles: { solved: { 1: 'clean', 3: 'help' }, streak: 0, best: 6 },
  history: [{ id: 'c', t: 200, acc: 90 }, { id: 'a', t: 100, acc: 80 }],
  game: { gameId: 'g2', updatedAt: 900, entries: [1] },
  updatedAt: 900,
};

test('sterren: per tegenstander de meeste', () => {
  assert.deepEqual(merge(laptop, gsm).roadmap, { piet: 3, lotte: 2, paul: 1 });
});

test('puzzels: alles opgelost, zonder hulp gaat voor met hulp, beste reeks blijft', () => {
  const p = merge(laptop, gsm).puzzles;
  assert.deepEqual(p.solved, { 1: 'clean', 2: 'clean', 3: 'help' });
  assert.equal(p.best, 6);
  assert.equal(p.streak, 0, 'huidige reeks komt van het apparaat dat het laatst iets deed');
});

test('partijen: geen dubbele, op volgorde', () => {
  assert.deepEqual(merge(laptop, gsm).history.map(g => g.id), ['a', 'c', 'b']);
});

test('lopende partij: de laatst gespeelde', () => {
  assert.equal(merge(laptop, gsm).game.gameId, 'g2');
  assert.equal(merge(gsm, laptop).game.gameId, 'g2');
  assert.equal(merge(laptop, { ...gsm, game: null }).game.gameId, 'g1');
});

test('voortgang gewist: de nieuwste wisbeurt wint', () => {
  const wiped = { ...gsm, roadmap: {}, roadmapReset: 1000 };
  assert.deepEqual(merge(laptop, wiped).roadmap, {});
  assert.deepEqual(merge(wiped, laptop).roadmap, {});
  // daarna weer gewonnen op het gewiste apparaat; het andere apparaat kent de wisbeurt al
  const later = { ...laptop, roadmap: { piet: 1 }, roadmapReset: 1000 };
  assert.deepEqual(merge(later, { ...wiped, roadmap: { lotte: 1 } }).roadmap, { piet: 1, lotte: 1 });
});

test('samenvoegen is stabiel en verdraagt lege of kapotte gegevens', () => {
  const m = merge(laptop, gsm);
  assert.ok(same(merge(m, m), m));
  assert.ok(same(merge(m, gsm), m));
  const e = merge({}, null);
  assert.deepEqual(e.roadmap, {});
  assert.deepEqual(e.history, []);
  assert.equal(e.game, null);
  assert.deepEqual(merge(laptop, { history: 'kapot', roadmap: [1, 2] }).roadmap, laptop.roadmap);
});
