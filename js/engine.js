/*
 * Schaakengine: evaluatie + alfa-bèta zoeken met iteratieve verdieping.
 * Wordt gebruikt als tegenstander én door de coach om zetten te beoordelen.
 * Scores zijn in centipionnen vanuit de partij die aan zet is.
 */
(function (root) {
  'use strict';

  const ChessLib = root.Chess || (typeof require !== 'undefined' ? require('./chess.js') : null);
  const { colorOf, typeOf } = ChessLib.util;

  const MATE = 100000, INF = 1000000, MAX_PLY = 64;
  const VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  const ATT = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 10 };

  // Stuk-veldtabellen vanuit wit gezien (index 0 = a8).
  const PST = {
    p: [
      0, 0, 0, 0, 0, 0, 0, 0,
      50, 50, 50, 50, 50, 50, 50, 50,
      10, 10, 20, 30, 30, 20, 10, 10,
      5, 5, 10, 25, 25, 10, 5, 5,
      0, 0, 0, 20, 20, 0, 0, 0,
      5, -5, -10, 0, 0, -10, -5, 5,
      5, 10, 10, -20, -20, 10, 10, 5,
      0, 0, 0, 0, 0, 0, 0, 0],
    n: [
      -50, -40, -30, -30, -30, -30, -40, -50,
      -40, -20, 0, 0, 0, 0, -20, -40,
      -30, 0, 10, 15, 15, 10, 0, -30,
      -30, 5, 15, 20, 20, 15, 5, -30,
      -30, 0, 15, 20, 20, 15, 0, -30,
      -30, 5, 10, 15, 15, 10, 5, -30,
      -40, -20, 0, 5, 5, 0, -20, -40,
      -50, -40, -30, -30, -30, -30, -40, -50],
    b: [
      -20, -10, -10, -10, -10, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 10, 10, 5, 0, -10,
      -10, 5, 5, 10, 10, 5, 5, -10,
      -10, 0, 10, 10, 10, 10, 0, -10,
      -10, 10, 10, 10, 10, 10, 10, -10,
      -10, 5, 0, 0, 0, 0, 5, -10,
      -20, -10, -10, -10, -10, -10, -10, -20],
    r: [
      0, 0, 0, 0, 0, 0, 0, 0,
      5, 10, 10, 10, 10, 10, 10, 5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      -5, 0, 0, 0, 0, 0, 0, -5,
      0, 0, 0, 5, 5, 0, 0, 0],
    q: [
      -20, -10, -10, -5, -5, -10, -10, -20,
      -10, 0, 0, 0, 0, 0, 0, -10,
      -10, 0, 5, 5, 5, 5, 0, -10,
      -5, 0, 5, 5, 5, 5, 0, -5,
      0, 0, 5, 5, 5, 5, 0, -5,
      -10, 5, 5, 5, 5, 5, 0, -10,
      -10, 0, 5, 0, 0, 0, 0, -10,
      -20, -10, -10, -5, -5, -10, -10, -20],
    k: [
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -30, -40, -40, -50, -50, -40, -40, -30,
      -20, -30, -30, -40, -40, -30, -30, -20,
      -10, -20, -20, -20, -20, -20, -20, -10,
      20, 20, 0, 0, 0, 0, 20, 20,
      20, 30, 10, 0, 0, 10, 30, 20],
    ke: [
      -50, -40, -30, -20, -20, -30, -40, -50,
      -30, -20, -10, 0, 0, -10, -20, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 30, 40, 40, 30, -10, -30,
      -30, -10, 20, 30, 30, 20, -10, -30,
      -30, -30, 0, 0, 0, 0, -30, -30,
      -50, -30, -30, -30, -30, -30, -30, -50],
  };
  const PASSED = [0, 5, 10, 20, 35, 60, 100, 0];

  function centerDist(sq) {
    const r = sq >> 3, f = sq & 7;
    return Math.max(3 - f, f - 4) + Math.max(3 - r, r - 4);
  }
  function kingDist(a, b) {
    return Math.abs((a >> 3) - (b >> 3)) + Math.abs((a & 7) - (b & 7));
  }

  /** Statische evaluatie vanuit de partij aan zet. */
  function evaluate(pos) {
    const b = pos.board;
    let s = 0, npmW = 0, npmB = 0, bW = 0, bB = 0, wk = -1, bk = -1;
    const wCnt = [0, 0, 0, 0, 0, 0, 0, 0], bCnt = [0, 0, 0, 0, 0, 0, 0, 0];
    const bMinRow = [8, 8, 8, 8, 8, 8, 8, 8], wMaxRow = [-1, -1, -1, -1, -1, -1, -1, -1];
    const wP = [], bP = [];
    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (!p) continue;
      const r = sq >> 3, f = sq & 7;
      switch (p) {
        case 'P': s += 100 + PST.p[sq]; wP.push(sq); wCnt[f]++; if (r > wMaxRow[f]) wMaxRow[f] = r; break;
        case 'p': s -= 100 + PST.p[sq ^ 56]; bP.push(sq); bCnt[f]++; if (r < bMinRow[f]) bMinRow[f] = r; break;
        case 'N': s += 320 + PST.n[sq]; npmW += 320; break;
        case 'n': s -= 320 + PST.n[sq ^ 56]; npmB += 320; break;
        case 'B': s += 330 + PST.b[sq]; npmW += 330; bW++; break;
        case 'b': s -= 330 + PST.b[sq ^ 56]; npmB += 330; bB++; break;
        case 'R': s += 500 + PST.r[sq]; npmW += 500; break;
        case 'r': s -= 500 + PST.r[sq ^ 56]; npmB += 500; break;
        case 'Q': s += 900 + PST.q[sq]; npmW += 900; break;
        case 'q': s -= 900 + PST.q[sq ^ 56]; npmB += 900; break;
        case 'K': wk = sq; break;
        case 'k': bk = sq; break;
      }
    }
    const npm = npmW + npmB;
    const eg = 1 - Math.min(1, Math.max(0, (npm - 1200) / 5200));

    // Koning: middenspel- vs eindspeltabel
    s += Math.round((1 - eg) * PST.k[wk] + eg * PST.ke[wk]);
    s -= Math.round((1 - eg) * PST.k[bk ^ 56] + eg * PST.ke[bk ^ 56]);

    // Vrijpionnen
    const pw = 0.3 + 0.7 * eg;
    for (const sq of wP) {
      const r = sq >> 3, f = sq & 7;
      if (bMinRow[f] >= r && (f === 0 || bMinRow[f - 1] >= r) && (f === 7 || bMinRow[f + 1] >= r)) s += Math.round(PASSED[7 - r] * pw);
    }
    for (const sq of bP) {
      const r = sq >> 3, f = sq & 7;
      if (wMaxRow[f] <= r && (f === 0 || wMaxRow[f - 1] <= r) && (f === 7 || wMaxRow[f + 1] <= r)) s -= Math.round(PASSED[r] * pw);
    }
    // Dubbelpionnen
    for (let f = 0; f < 8; f++) {
      if (wCnt[f] > 1) s -= 15 * (wCnt[f] - 1);
      if (bCnt[f] > 1) s += 15 * (bCnt[f] - 1);
    }
    // Loperpaar
    if (bW >= 2) s += 30;
    if (bB >= 2) s -= 30;

    // Mat zetten in het eindspel: drijf de vijandelijke koning naar de rand
    if (eg > 0.5) {
      const matW = npmW + 100 * wP.length, matB = npmB + 100 * bP.length;
      if (matW - matB >= 300) s += Math.round(eg * (10 * centerDist(bk) + 4 * (14 - kingDist(wk, bk))));
      else if (matB - matW >= 300) s -= Math.round(eg * (10 * centerDist(wk) + 4 * (14 - kingDist(wk, bk))));
    }
    return pos.turn === 'w' ? s : -s;
  }

  // ---------------------------------------------------------------- zoeken

  function newState(pos, deadline) {
    return {
      pos,
      nodes: 0,
      deadline: deadline || Infinity,
      canAbort: false,
      abort: false,
      killers: [],
      hist: new Int32Array(4096),
      pv: Array.from({ length: MAX_PLY + 1 }, () => new Array(MAX_PLY + 1)),
      pvLen: new Array(MAX_PLY + 1).fill(0),
      prevPv: [],
    };
  }

  function same(a, b) {
    return a.from === b.from && a.to === b.to && (a.promotion || '') === (b.promotion || '');
  }

  function orderMoves(S, moves, ply) {
    const pvm = S.prevPv[ply];
    const k = S.killers[ply] || [];
    for (const m of moves) {
      let s;
      if (pvm && same(pvm, m)) s = 10000000;
      else if (m.captured) s = 1000000 + VAL[typeOf(m.captured)] * 10 - ATT[typeOf(m.piece)];
      else if (m.promotion) s = 900000 + VAL[m.promotion];
      else if (k[0] && same(k[0], m)) s = 800000;
      else if (k[1] && same(k[1], m)) s = 700000;
      else s = S.hist[m.from * 64 + m.to];
      m._s = s;
    }
    moves.sort((a, b) => b._s - a._s);
  }

  function tick(S) {
    if ((++S.nodes & 2047) === 0 && S.canAbort && Date.now() > S.deadline) S.abort = true;
    return S.abort;
  }

  function qsearch(S, alpha, beta, ply) {
    S.pvLen[ply] = ply;
    if (tick(S)) return 0;
    const pos = S.pos;
    const stand = evaluate(pos);
    if (ply >= MAX_PLY - 1 || stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const us = pos.turn, them = us === 'w' ? 'b' : 'w';
    const moves = pos.pseudoMoves(true);
    orderMoves(S, moves, ply);
    let best = stand;
    for (const m of moves) {
      if (!m.promotion && m.captured && stand + VAL[typeOf(m.captured)] + 200 < alpha) continue; // delta-snoei
      pos.make(m);
      if (pos.isAttacked(pos.kings[us], them)) { pos.unmake(); continue; }
      const score = -qsearch(S, -beta, -alpha, ply + 1);
      pos.unmake();
      if (S.abort) return 0;
      if (score > best) {
        best = score;
        if (score > alpha) { alpha = score; if (alpha >= beta) break; }
      }
    }
    return best;
  }

  function search(S, depth, alpha, beta, ply) {
    S.pvLen[ply] = ply;
    if (tick(S)) return 0;
    const pos = S.pos;
    if (ply > 0 && pos.halfmove >= 100) return 0;
    const us = pos.turn, them = us === 'w' ? 'b' : 'w';
    const inCheck = pos.isAttacked(pos.kings[us], them);
    if (inCheck && ply < MAX_PLY - 16) depth++;
    if (depth <= 0) return qsearch(S, alpha, beta, ply);
    if (ply >= MAX_PLY - 1) return evaluate(pos);

    const moves = pos.pseudoMoves(false);
    orderMoves(S, moves, ply);
    let legal = 0, best = -INF;
    for (const m of moves) {
      pos.make(m);
      if (pos.isAttacked(pos.kings[us], them)) { pos.unmake(); continue; }
      legal++;
      const score = -search(S, depth - 1, -beta, -alpha, ply + 1);
      pos.unmake();
      if (S.abort) return 0;
      if (score > best) {
        best = score;
        if (score > alpha) {
          alpha = score;
          const row = S.pv[ply], child = S.pv[ply + 1];
          row[ply] = m;
          for (let i = ply + 1; i < S.pvLen[ply + 1]; i++) row[i] = child[i];
          S.pvLen[ply] = Math.max(ply + 1, S.pvLen[ply + 1]);
          if (alpha >= beta) {
            if (!m.captured && !m.promotion) {
              const k = S.killers[ply] || (S.killers[ply] = []);
              if (!k[0] || !same(k[0], m)) { k[1] = k[0]; k[0] = m; }
              const h = m.from * 64 + m.to;
              S.hist[h] = Math.min(600000, S.hist[h] + depth * depth);
            }
            break;
          }
        }
      }
    }
    if (legal === 0) return inCheck ? -(MATE - ply) : 0;
    return best;
  }

  /**
   * Zoek de beste zet met iteratieve verdieping.
   * opts: maxDepth, timeMs, minDepth (die diepte wordt altijd afgemaakt).
   */
  function think(pos, opts) {
    opts = opts || {};
    const maxDepth = opts.maxDepth || 4, timeMs = opts.timeMs || 1000, minDepth = opts.minDepth || 1;
    const start = Date.now();
    const S = newState(pos.clone(), start + timeMs);
    let result = null;
    for (let d = 1; d <= maxDepth; d++) {
      S.canAbort = d > minDepth;
      const score = search(S, d, -INF, INF, 0);
      if (S.abort) break;
      const pv = S.pv[0].slice(0, S.pvLen[0]);
      if (!pv.length) break;
      result = { move: pv[0], score, pv, depth: d, nodes: S.nodes, ms: Date.now() - start };
      S.prevPv = pv;
      if (Math.abs(score) > MATE - 1000) break;
      if (Date.now() - start > timeMs * 0.4) break;
    }
    return result;
  }

  /** Score van een specifieke zet (vanuit de speler die hem doet) op vaste diepte. */
  function evalAfterMove(pos, move, depth) {
    const p = pos.clone();
    p.make(move);
    const S = newState(p, Infinity);
    let score = 0;
    for (let d = Math.min(1, depth); d <= depth; d++) {
      score = search(S, d, -INF, INF, 1);
      S.prevPv = S.pv[1].slice(0, S.pvLen[1]);
    }
    const reply = S.pvLen[1] > 1 ? S.pv[1].slice(1, S.pvLen[1]) : [];
    return { score: -score, reply };
  }

  /** Score voor elke legale zet (voor zwakkere niveaus met variatie). */
  function rootScores(pos, depth) {
    const p = pos.clone();
    const S = newState(p, Infinity);
    const out = [];
    for (const m of p.moves()) {
      p.make(m);
      const s = -search(S, depth - 1, -INF, INF, 1);
      p.unmake();
      out.push({ move: m, score: s });
    }
    out.sort((a, b) => b.score - a.score);
    return out;
  }

  const LEVELS = {
    1: { name: 'Beginner', depth: 1, margin: 160, temp: 70, blunder: 0.18, blunderMargin: 450 },
    2: { name: 'Leerling', depth: 2, margin: 70, temp: 30, blunder: 0.06, blunderMargin: 220 },
    3: { name: 'Clubspeler', maxDepth: 5, timeMs: 700, variety: 30 },
    4: { name: 'Sterk', maxDepth: 10, timeMs: 2000, variety: 15 },
  };

  /** history: optionele lijst met stellingssleutels (pos.key()) van de partij tot nu toe. */
  function chooseMove(pos, level, history) {
    const L = (level && typeof level === 'object') ? level : (LEVELS[level] || LEVELS[2]);
    if (L.depth) {
      const list = rootScores(pos, L.depth);
      if (!list.length) return null;
      if (L.random && Math.random() < L.random) return list[Math.floor(Math.random() * list.length)].move;
      const best = list[0].score;
      if (best > MATE - 1000) return list[0].move;
      const margin = Math.random() < L.blunder ? L.blunderMargin : L.margin;
      const cands = list.filter(x => x.score >= best - margin);
      const w = cands.map(x => Math.exp((x.score - best) / L.temp));
      let r = Math.random() * w.reduce((a, b) => a + b, 0);
      for (let i = 0; i < cands.length; i++) { r -= w[i]; if (r <= 0) return cands[i].move; }
      return cands[0].move;
    }
    if (!L.variety) {
      const res = think(pos, { maxDepth: L.maxDepth, timeMs: L.timeMs, minDepth: 2 });
      return res && res.move;
    }
    return variedMove(pos, L, history);
  }

  function pickWeighted(cands, temp) {
    const best = Math.max(...cands.map(c => c.score));
    const w = cands.map(c => Math.exp((c.score - best) / temp));
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < cands.length; i++) { r -= w[i]; if (r <= 0) return cands[i]; }
    return cands[0];
  }

  /**
   * Sterke tegenstander met variatie: zoek de beste zet en kies daarna willekeurig
   * uit de zetten die hooguit `variety` centipionnen slechter zijn.
   * Bij voordeel worden zetten die een eerdere stelling herhalen vermeden.
   */
  function variedMove(pos, L, history) {
    const start = Date.now();
    const res = think(pos, { maxDepth: L.maxDepth, timeMs: L.timeMs * 0.65, minDepth: 2 });
    if (!res) return null;
    if (Math.abs(res.score) > MATE - 1000) return res.move; // mat: geen experimenten

    const seen = new Set(history || []);
    const margin = L.variety + (pos.fullmove <= 6 ? 25 : 0); // meer variatie in de opening
    const avoidRepeat = res.score > 30 && seen.size > 0;
    const floor = res.score - Math.max(margin, avoidRepeat ? 60 : 0);
    const p = pos.clone();
    const S = newState(p, start + L.timeMs * 1.25);
    S.canAbort = true;
    const childDepth = Math.max(1, res.depth - 1);

    const cands = [];
    for (const m of p.moves()) {
      const isBest = m.from === res.move.from && m.to === res.move.to && (m.promotion || '') === (res.move.promotion || '');
      p.make(m);
      const repeats = seen.has(p.key());
      let score;
      if (isBest) score = res.score;
      else {
        // smal zoekvenster: alleen weten of de zet binnen de marge valt
        score = -search(S, childDepth, -(res.score + 1), -floor, 1);
      }
      p.unmake();
      if (S.abort) break;
      if (score > floor) cands.push({ move: m, score: Math.min(score, res.score), repeats });
    }
    if (!cands.length) return res.move;

    let pool = cands.filter(c => c.score >= res.score - margin);
    if (avoidRepeat) {
      const fresh = cands.filter(c => !c.repeats);
      if (fresh.length) pool = fresh.filter(c => c.score >= res.score - margin).length
        ? fresh.filter(c => c.score >= res.score - margin)
        : [fresh.reduce((a, b) => (b.score > a.score ? b : a))];
    }
    if (!pool.length) return res.move;
    return pickWeighted(pool, Math.max(4, margin / 2)).move;
  }

  const Engine = { MATE, VAL, LEVELS, evaluate, think, evalAfterMove, rootScores, chooseMove };
  if (typeof module !== 'undefined' && module.exports) module.exports = Engine;
  else root.Engine = Engine;
})(typeof window !== 'undefined' ? window : globalThis);
