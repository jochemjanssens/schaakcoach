/*
 * Puzzelgenerator.
 *
 * Laat de tegenstanders uit de roadmap tegen elkaar spelen en zoekt stellingen
 * waarin de partij aan zet met één duidelijke beste zet wint (mat of materiaal).
 * Elke puzzel wordt door de engine gecontroleerd op een unieke oplossing en
 * krijgt automatisch een thema.
 *
 *   node tools/make-puzzles.js <seconden> <uitvoer.json>   -> ruwe puzzels verzamelen
 *   node tools/make-puzzles.js --merge a.json b.json ...   -> samenvoegen naar js/puzzles.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const Chess = require('../js/chess.js');
globalThis.Chess = Chess;
const Engine = require('../js/engine.js');
const Roadmap = require('../js/roadmap.js');
const { sqName, sqIndex, colorOf, typeOf, opp, sameMove } = Chess.util;

const MATE = Engine.MATE;
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const REJ = { cand: 0, unique: 0, second: 0, nogain: 0 };
const isMate = s => Math.abs(s) > MATE - 1000;
const mateIn = s => Math.ceil((MATE - Math.abs(s)) / 2);

const uci = m => sqName(m.from) + sqName(m.to) + (m.promotion || '');
function fromUci(pos, u) {
  return pos.moves().find(m => sqName(m.from) === u.slice(0, 2) && sqName(m.to) === u.slice(2, 4) && (m.promotion || '') === (u[4] || ''));
}

/** Materiaalbalans in pionnen vanuit kleur c. */
function material(pos, c) {
  let s = 0;
  for (const p of pos.board) if (p && typeOf(p) !== 'k') s += (colorOf(p) === c ? 1 : -1) * VAL[typeOf(p)];
  return s;
}

// ------------------------------------------------------------ themaherkenning

const DIRS = [[-1, 0], [1, 0], [0, 1], [0, -1], [-1, 1], [-1, -1], [1, 1], [1, -1]];

function forkCount(pos, sq) {
  const p = pos.board[sq];
  if (!p) return 0;
  const me = colorOf(p), them = opp(me), av = VAL[typeOf(p)];
  let n = 0;
  for (const t of pos.attacksFrom(sq)) {
    const q = pos.board[t];
    if (!q || colorOf(q) !== them || typeOf(q) === 'p') continue;
    if (typeOf(q) === 'k' || VAL[typeOf(q)] > av || !pos.isAttacked(t, them)) n++;
  }
  return n;
}

/** Penning of spies door een lange-afstandsstuk op sq. */
function pinOrSkewer(pos, sq) {
  const p = pos.board[sq];
  if (!p) return null;
  const t = typeOf(p), me = colorOf(p);
  if (!'brq'.includes(t)) return null;
  const dirs = t === 'b' ? DIRS.slice(4) : t === 'r' ? DIRS.slice(0, 4) : DIRS;
  for (const [dr, df] of dirs) {
    let r = (sq >> 3) + dr, f = (sq & 7) + df;
    const found = [];
    while (r >= 0 && r < 8 && f >= 0 && f < 8 && found.length < 2) {
      const q = pos.board[r * 8 + f];
      if (q) {
        if (colorOf(q) === me) break;
        found.push(q);
      }
      r += dr; f += df;
    }
    if (found.length < 2) continue;
    const [front, back] = found.map(typeOf);
    if (front !== 'k' && front !== 'p' && (back === 'k' || VAL[back] > VAL[front])) return 'pin';
    if ((front === 'k' || VAL[front] > VAL[back]) && back !== 'p') return 'skewer';
  }
  return null;
}

/** Valt een ander eigen stuk na de zet ineens de koning of dame aan? */
function discovered(before, m) {
  const after = before.clone();
  after.make(m);
  const me = colorOf(m.piece), them = opp(me);
  const targets = [];
  for (let s = 0; s < 64; s++) {
    const q = after.board[s];
    if (q && colorOf(q) === them && 'kq'.includes(typeOf(q))) targets.push(s);
  }
  for (let s = 0; s < 64; s++) {
    if (s === m.to) continue;
    const q = after.board[s];
    if (!q || colorOf(q) !== me || !'brq'.includes(typeOf(q))) continue;
    const now = after.attacksFrom(s), was = before.attacksFrom(s);
    if (targets.some(t => now.includes(t) && !was.includes(t))) return true;
  }
  return false;
}

function themeOf(start, line, userMoves, bestScore) {
  if (isMate(bestScore)) return 'mate' + mateIn(bestScore);
  const pos = start.clone();
  const found = new Set();
  for (let i = 0; i < line.length && i < userMoves * 2 - 1; i++) {
    const m = fromUci(pos, line[i]);
    if (i % 2 === 0) {
      if (m.promotion) found.add('promotion');
      if (discovered(pos, m)) found.add('discovered');
      const after = pos.clone();
      after.make(m);
      if (forkCount(after, m.to) >= 2) found.add('fork');
      const ps = pinOrSkewer(after, m.to);
      if (ps) found.add(ps);
      if (m.captured && i === 0 && userMoves === 1 && !after.isAttacked(m.to, opp(colorOf(m.piece))) && VAL[typeOf(m.captured)] >= 3) found.add('hanging');
    }
    pos.make(m);
  }
  for (const t of ['promotion', 'fork', 'discovered', 'pin', 'skewer', 'hanging']) if (found.has(t)) return t;
  return 'material';
}

function levelOf(theme, userMoves) {
  if (theme === 'mate1' || theme === 'hanging') return 1;
  if (theme === 'mate3' || userMoves >= 3) return 3;
  if (theme === 'mate2' || userMoves === 2) return 2;
  return theme === 'material' ? 2 : 1;
}

// ------------------------------------------------------------ puzzel controleren

/**
 * Probeer van een stelling een puzzel te maken. pre: zet die de tegenstander net speelde
 * (uci) en de stelling daarvoor, zodat de puzzel met die zet kan beginnen.
 */
function makePuzzle(pos, pre) {
  const me = pos.turn;
  const quick = Engine.think(pos, { maxDepth: 4, timeMs: 150, minDepth: 3 });
  if (!quick) return null;
  const mat0 = material(pos, me);
  const mate = isMate(quick.score) && quick.score > 0 && mateIn(quick.score) <= 3;
  if (!mate && !(quick.score >= 250 && quick.score - mat0 * 100 >= 250 && mat0 <= 2 && mat0 >= -3)) return null;

  REJ.cand++;
  const list = Engine.rootScores(pos, 4);
  const best = list[0], second = list[1];
  if (!second) return null;
  let userMoves;
  if (isMate(best.score) && best.score > 0) {
    const n = mateIn(best.score);
    if (n > 3) return null;
    if (n > 1 && second.score >= best.score) return null; // tweede even snelle mat
    userMoves = n;
  } else {
    if (best.score < 250 || second.score > best.score - 200) { REJ.unique++; return null; }
    if (second.score > 150) { REJ.second++; return null; } // ook andere zetten winnen al
  }

  const r = Engine.evalAfterMove(pos, best.move, 5);
  const line = [uci(best.move)];
  const p = pos.clone();
  p.make(best.move);
  for (const m of r.reply) { line.push(uci(m)); p.make(m); }

  if (!userMoves) {
    // stop na de eerste eigen zet waarna (ook na het antwoord) minstens 2 pionnen gewonnen is
    const q = pos.clone();
    for (let k = 1; k <= 3; k++) {
      const iu = 2 * (k - 1);
      if (iu >= line.length) break;
      q.make(fromUci(q, line[iu]));
      const reply = line[iu + 1] ? fromUci(q, line[iu + 1]) : null;
      const q2 = q.clone();
      if (reply) q2.make(reply);
      if (material(q2, me) - mat0 >= 2) { userMoves = k; break; }
      if (reply) q.make(reply);
    }
    if (!userMoves) { REJ.nogain++; return null; }
  }
  const plies = userMoves * 2 - 1;
  if (line.length < plies) return null;
  const sol = line.slice(0, plies);
  // controleer dat elke zet legaal is en een mat-puzzel echt eindigt in mat
  const chk = pos.clone();
  for (const u of sol) { const m = fromUci(chk, u); if (!m) return null; chk.make(m); }
  if (isMate(best.score) && !(chk.moves().length === 0 && chk.inCheck())) return null;

  const theme = themeOf(pos, sol, userMoves, best.score);
  const out = { fen: pos.fen(), line: sol, theme, level: levelOf(theme, userMoves), moves: userMoves };
  if (pre) { out.fen = pre.fen; out.pre = pre.move; }
  return out;
}

// ------------------------------------------------------------ verzamelen

function collect(seconds, outFile) {
  const end = Date.now() + seconds * 1000;
  const found = [];
  const weak = Roadmap.OPPONENTS.slice(0, 6).map(o => o.cfg);
  while (Date.now() < end) {
    const pos = new Chess();
    const cfgs = { w: weak[Math.floor(Math.random() * weak.length)], b: weak[Math.floor(Math.random() * weak.length)] };
    let skip = 0;
    for (let ply = 0; ply < 110 && Date.now() < end; ply++) {
      if (!pos.moves().length || pos.insufficient()) break;
      if (ply >= 6 && skip <= 0) {
        const last = pos.stack[pos.stack.length - 1];
        let pre = null;
        if (last) {
          pos.unmake();
          pre = { fen: pos.fen(), move: uci(last.m) };
          pos.make(last.m);
        }
        const pz = makePuzzle(pos, pre);
        if (pz) { found.push(pz); skip = 8; process.stderr.write(`${pz.theme} `); }
      }
      skip--;
      const m = Engine.chooseMove(pos, cfgs[pos.turn]);
      pos.make(pos.moves().find(x => sameMove(x, m)));
    }
  }
  fs.writeFileSync(outFile, JSON.stringify(found));
  process.stderr.write(`\n${found.length} puzzels -> ${outFile} ${JSON.stringify(REJ)}\n`);
}

// Klassieke matpatronen (zonder voorafgaande zet)
const CLASSICS = [
  '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',                              // achterste rij
  'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', // herdersmat
  '6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1',                                  // stikmat
  'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2',      // gekkenmat
  '7k/R7/5N2/8/8/8/8/6K1 w - - 0 1',                                    // Arabisch mat
  '7k/8/6K1/8/8/8/8/Q7 w - - 0 1',                                      // dame en koning
];

function merge(files) {
  const all = [];
  for (const fen of CLASSICS) {
    const pz = makePuzzle(new Chess(fen), null);
    if (pz) { pz.classic = true; all.push(pz); } else console.error('klassieker afgekeurd:', fen);
  }
  for (const f of files) all.push(...JSON.parse(fs.readFileSync(f, 'utf8')));
  // dubbele stellingen eruit
  const seen = new Set();
  const uniq = all.filter(p => { const k = p.fen.split(' ').slice(0, 2).join(' ') + (p.pre || ''); if (seen.has(k)) return false; seen.add(k); return true; });
  // per thema een maximum, zodat de set gevarieerd blijft
  const CAP = { mate1: 14, mate2: 12, mate3: 6, fork: 14, pin: 8, skewer: 6, discovered: 6, hanging: 10, promotion: 6, material: 10 };
  const byTheme = {};
  for (const p of uniq) (byTheme[p.theme] = byTheme[p.theme] || []).push(p);
  let chosen = [];
  for (const [t, list] of Object.entries(byTheme)) {
    list.sort((a, b) => (b.classic ? 1 : 0) - (a.classic ? 1 : 0));
    chosen.push(...list.slice(0, CAP[t] || 8));
  }
  chosen.sort((a, b) => a.level - b.level || a.theme.localeCompare(b.theme));
  chosen = chosen.map((p, i) => Object.assign({ id: i + 1 }, p));
  const counts = {};
  chosen.forEach(p => { counts[p.theme] = (counts[p.theme] || 0) + 1; });
  console.error('gekozen:', chosen.length, counts);
  const js = `/* Gegenereerd door tools/make-puzzles.js — niet met de hand bewerken. */
(function (root) {
  const PUZZLES = ${JSON.stringify(chosen).replace(/\},\{/g, '},\n    {')};
  if (typeof module !== 'undefined' && module.exports) module.exports = PUZZLES;
  else root.PUZZLES = PUZZLES;
})(typeof window !== 'undefined' ? window : globalThis);
`;
  fs.writeFileSync(path.join(__dirname, '..', 'js', 'puzzles.js'), js);
}

if (process.argv[2] === '--merge') merge(process.argv.slice(3));
else collect(Number(process.argv[2] || 60), process.argv[3] || 'puzzles-raw.json');
