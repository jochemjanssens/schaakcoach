/*
 * Schaakregels: bordrepresentatie, zetgeneratie, legaliteit, notatie.
 * Bord: array van 64 velden, index 0 = a8, 7 = h8, 56 = a1, 63 = h1.
 * Stukken: 'PNBRQK' wit, 'pnbrqk' zwart, '' = leeg.
 */
(function (root) {
  'use strict';

  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const FILES = 'abcdefgh';
  const PROMOS = ['q', 'r', 'b', 'n'];

  function sqName(sq) { return FILES[sq & 7] + (8 - (sq >> 3)); }
  function sqIndex(name) { return (8 - Number(name[1])) * 8 + FILES.indexOf(name[0]); }
  function colorOf(p) { return p < 'a' ? 'w' : 'b'; }
  function typeOf(p) { return p.toLowerCase(); }
  function opp(c) { return c === 'w' ? 'b' : 'w'; }

  // Richtingen: 0-3 recht (toren), 4-7 diagonaal (loper)
  const DIRS = [[-1, 0], [1, 0], [0, 1], [0, -1], [-1, 1], [-1, -1], [1, 1], [1, -1]];
  const KNIGHT_D = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  const KNIGHT = [], KING = [], RAYS = [[], [], [], [], [], [], [], []];
  for (let sq = 0; sq < 64; sq++) {
    const r = sq >> 3, f = sq & 7;
    KNIGHT[sq] = [];
    KING[sq] = [];
    for (const [dr, df] of KNIGHT_D) {
      const rr = r + dr, ff = f + df;
      if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) KNIGHT[sq].push(rr * 8 + ff);
    }
    for (let d = 0; d < 8; d++) {
      const [dr, df] = DIRS[d];
      if (r + dr >= 0 && r + dr < 8 && f + df >= 0 && f + df < 8) KING[sq].push((r + dr) * 8 + f + df);
      const ray = [];
      let r2 = r + dr, f2 = f + df;
      while (r2 >= 0 && r2 < 8 && f2 >= 0 && f2 < 8) { ray.push(r2 * 8 + f2); r2 += dr; f2 += df; }
      RAYS[d][sq] = ray;
    }
  }

  // Rokade-rechten als bitmasker: 1 = K, 2 = Q, 4 = k, 8 = q
  const CASTLE_MASK = new Array(64).fill(15);
  CASTLE_MASK[60] = 12; CASTLE_MASK[63] = 14; CASTLE_MASK[56] = 13;
  CASTLE_MASK[4] = 3; CASTLE_MASK[7] = 11; CASTLE_MASK[0] = 7;

  function mk(from, to, piece, captured, promotion, flag) {
    // flag: 'n' normaal, 'b' dubbele pionzet, 'e' en passant, 'k' korte rokade, 'q' lange rokade
    return { from, to, piece, captured, promotion, flag };
  }

  function sameMove(a, b) {
    return !!a && !!b && a.from === b.from && a.to === b.to && (a.promotion || '') === (b.promotion || '');
  }

  class Chess {
    constructor(fen) { this.load(fen || START_FEN); }

    load(fen) {
      const parts = fen.trim().split(/\s+/);
      this.board = new Array(64).fill('');
      let sq = 0;
      for (const ch of parts[0]) {
        if (ch === '/') continue;
        if (ch >= '1' && ch <= '8') sq += Number(ch);
        else this.board[sq++] = ch;
      }
      this.turn = parts[1] || 'w';
      const c = parts[2] || '-';
      this.castling = (c.includes('K') ? 1 : 0) | (c.includes('Q') ? 2 : 0) | (c.includes('k') ? 4 : 0) | (c.includes('q') ? 8 : 0);
      this.ep = parts[3] && parts[3] !== '-' ? sqIndex(parts[3]) : -1;
      this.halfmove = Number(parts[4] || 0);
      this.fullmove = Number(parts[5] || 1);
      this.kings = { w: this.board.indexOf('K'), b: this.board.indexOf('k') };
      this.stack = [];
    }

    fen() {
      let s = '';
      for (let r = 0; r < 8; r++) {
        let e = 0;
        for (let f = 0; f < 8; f++) {
          const p = this.board[r * 8 + f];
          if (!p) e++;
          else { if (e) { s += e; e = 0; } s += p; }
        }
        if (e) s += e;
        if (r < 7) s += '/';
      }
      const c = ((this.castling & 1 ? 'K' : '') + (this.castling & 2 ? 'Q' : '') +
        (this.castling & 4 ? 'k' : '') + (this.castling & 8 ? 'q' : '')) || '-';
      return `${s} ${this.turn} ${c} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.halfmove} ${this.fullmove}`;
    }

    clone() {
      const c = Object.create(Chess.prototype);
      c.board = this.board.slice();
      c.turn = this.turn;
      c.castling = this.castling;
      c.ep = this.ep;
      c.halfmove = this.halfmove;
      c.fullmove = this.fullmove;
      c.kings = { w: this.kings.w, b: this.kings.b };
      c.stack = [];
      return c;
    }

    /** Sleutel voor herhaling van stelling. */
    key() {
      let s = '';
      for (let i = 0; i < 64; i++) s += this.board[i] || '.';
      return s + this.turn + this.castling + this.ep;
    }

    /** Wordt veld sq aangevallen door kleur `by`? */
    isAttacked(sq, by) {
      const b = this.board, r = sq >> 3, f = sq & 7;
      if (by === 'w') {
        if (r < 7) {
          if (f > 0 && b[sq + 7] === 'P') return true;
          if (f < 7 && b[sq + 9] === 'P') return true;
        }
      } else if (r > 0) {
        if (f > 0 && b[sq - 9] === 'p') return true;
        if (f < 7 && b[sq - 7] === 'p') return true;
      }
      const N = by === 'w' ? 'N' : 'n', K = by === 'w' ? 'K' : 'k';
      const R = by === 'w' ? 'R' : 'r', B = by === 'w' ? 'B' : 'b', Q = by === 'w' ? 'Q' : 'q';
      for (const t of KNIGHT[sq]) if (b[t] === N) return true;
      for (const t of KING[sq]) if (b[t] === K) return true;
      for (let d = 0; d < 4; d++) {
        for (const t of RAYS[d][sq]) {
          const p = b[t];
          if (p) { if (p === R || p === Q) return true; break; }
        }
      }
      for (let d = 4; d < 8; d++) {
        for (const t of RAYS[d][sq]) {
          const p = b[t];
          if (p) { if (p === B || p === Q) return true; break; }
        }
      }
      return false;
    }

    inCheck(color) {
      const c = color || this.turn;
      return this.isAttacked(this.kings[c], opp(c));
    }

    /** Velden die het stuk op sq aanvalt (pennen genegeerd). */
    attacksFrom(sq) {
      const p = this.board[sq];
      if (!p) return [];
      const t = typeOf(p), out = [];
      if (t === 'p') {
        const to = sq + (colorOf(p) === 'w' ? -8 : 8), f = sq & 7;
        if (to >= 0 && to < 64) { if (f > 0) out.push(to - 1); if (f < 7) out.push(to + 1); }
      } else if (t === 'n') out.push(...KNIGHT[sq]);
      else if (t === 'k') out.push(...KING[sq]);
      else {
        const d0 = t === 'b' ? 4 : 0, d1 = t === 'r' ? 4 : 8;
        for (let d = d0; d < d1; d++) {
          for (const to of RAYS[d][sq]) { out.push(to); if (this.board[to]) break; }
        }
      }
      return out;
    }

    /** Pseudo-legale zetten (koning mag nog schaak staan). */
    pseudoMoves(capturesOnly) {
      const moves = [], b = this.board, us = this.turn, them = opp(us);
      for (let from = 0; from < 64; from++) {
        const p = b[from];
        if (!p || colorOf(p) !== us) continue;
        const t = typeOf(p);
        if (t === 'p') this._pawnMoves(from, p, us, moves, capturesOnly);
        else if (t === 'n') this._stepMoves(from, p, KNIGHT[from], them, moves, capturesOnly);
        else if (t === 'k') {
          this._stepMoves(from, p, KING[from], them, moves, capturesOnly);
          if (!capturesOnly) this._castleMoves(from, p, us, them, moves);
        } else {
          const d0 = t === 'b' ? 4 : 0, d1 = t === 'r' ? 4 : 8;
          for (let d = d0; d < d1; d++) {
            for (const to of RAYS[d][from]) {
              const q = b[to];
              if (!q) { if (!capturesOnly) moves.push(mk(from, to, p, '', '', 'n')); }
              else { if (colorOf(q) === them) moves.push(mk(from, to, p, q, '', 'n')); break; }
            }
          }
        }
      }
      return moves;
    }

    _stepMoves(from, p, targets, them, moves, capturesOnly) {
      const b = this.board;
      for (const to of targets) {
        const q = b[to];
        if (!q) { if (!capturesOnly) moves.push(mk(from, to, p, '', '', 'n')); }
        else if (colorOf(q) === them) moves.push(mk(from, to, p, q, '', 'n'));
      }
    }

    _pawnMoves(from, p, us, moves, capturesOnly) {
      const b = this.board, dir = us === 'w' ? -8 : 8;
      const r = from >> 3, f = from & 7;
      const startRow = us === 'w' ? 6 : 1, preRow = us === 'w' ? 1 : 6;
      const promo = r === preRow;
      const to = from + dir;
      if (!b[to]) {
        if (promo) { for (const pr of (capturesOnly ? ['q'] : PROMOS)) moves.push(mk(from, to, p, '', pr, 'n')); }
        else if (!capturesOnly) {
          moves.push(mk(from, to, p, '', '', 'n'));
          if (r === startRow && !b[to + dir]) moves.push(mk(from, to + dir, p, '', '', 'b'));
        }
      }
      for (const df of [-1, 1]) {
        const ff = f + df;
        if (ff < 0 || ff > 7) continue;
        const t2 = to + df, q = b[t2];
        if (q) {
          if (colorOf(q) !== us) {
            if (promo) for (const pr of PROMOS) moves.push(mk(from, t2, p, q, pr, 'n'));
            else moves.push(mk(from, t2, p, q, '', 'n'));
          }
        } else if (t2 === this.ep) {
          moves.push(mk(from, t2, p, us === 'w' ? 'p' : 'P', '', 'e'));
        }
      }
    }

    _castleMoves(from, p, us, them, moves) {
      const b = this.board, c = this.castling;
      if (us === 'w') {
        if (from !== 60) return;
        if ((c & 1) && !b[61] && !b[62] && b[63] === 'R' &&
          !this.isAttacked(60, them) && !this.isAttacked(61, them) && !this.isAttacked(62, them)) moves.push(mk(60, 62, p, '', '', 'k'));
        if ((c & 2) && !b[59] && !b[58] && !b[57] && b[56] === 'R' &&
          !this.isAttacked(60, them) && !this.isAttacked(59, them) && !this.isAttacked(58, them)) moves.push(mk(60, 58, p, '', '', 'q'));
      } else {
        if (from !== 4) return;
        if ((c & 4) && !b[5] && !b[6] && b[7] === 'r' &&
          !this.isAttacked(4, them) && !this.isAttacked(5, them) && !this.isAttacked(6, them)) moves.push(mk(4, 6, p, '', '', 'k'));
        if ((c & 8) && !b[3] && !b[2] && !b[1] && b[0] === 'r' &&
          !this.isAttacked(4, them) && !this.isAttacked(3, them) && !this.isAttacked(2, them)) moves.push(mk(4, 2, p, '', '', 'q'));
      }
    }

    make(m) {
      const b = this.board, us = this.turn;
      this.stack.push({ m, castling: this.castling, ep: this.ep, halfmove: this.halfmove });
      b[m.from] = '';
      if (m.flag === 'e') b[m.to + (us === 'w' ? 8 : -8)] = '';
      b[m.to] = m.promotion ? (us === 'w' ? m.promotion.toUpperCase() : m.promotion) : m.piece;
      if (m.flag === 'k') { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = ''; }
      else if (m.flag === 'q') { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = ''; }
      if (m.piece === 'K' || m.piece === 'k') this.kings[us] = m.to;
      this.castling &= CASTLE_MASK[m.from] & CASTLE_MASK[m.to];
      this.ep = m.flag === 'b' ? (m.from + m.to) >> 1 : -1;
      this.halfmove = (m.captured || m.piece === 'P' || m.piece === 'p') ? 0 : this.halfmove + 1;
      if (us === 'b') this.fullmove++;
      this.turn = opp(us);
    }

    unmake() {
      const u = this.stack.pop();
      if (!u) return null;
      const m = u.m, b = this.board;
      this.turn = opp(this.turn);
      const us = this.turn;
      if (us === 'b') this.fullmove--;
      b[m.from] = m.piece;
      if (m.flag === 'e') { b[m.to] = ''; b[m.to + (us === 'w' ? 8 : -8)] = m.captured; }
      else b[m.to] = m.captured;
      if (m.flag === 'k') { b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = ''; }
      else if (m.flag === 'q') { b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = ''; }
      if (m.piece === 'K' || m.piece === 'k') this.kings[us] = m.from;
      this.castling = u.castling;
      this.ep = u.ep;
      this.halfmove = u.halfmove;
      return m;
    }

    /** Alle legale zetten. */
    moves() {
      const us = this.turn, them = opp(us), out = [];
      for (const m of this.pseudoMoves(false)) {
        this.make(m);
        if (!this.isAttacked(this.kings[us], them)) out.push(m);
        this.unmake();
      }
      return out;
    }

    /** Standaard algebraïsche notatie (Engelse stukletters). */
    san(m, legal) {
      let s;
      if (m.flag === 'k') s = 'O-O';
      else if (m.flag === 'q') s = 'O-O-O';
      else {
        const t = typeOf(m.piece);
        if (t === 'p') {
          s = (m.captured ? FILES[m.from & 7] + 'x' : '') + sqName(m.to) + (m.promotion ? '=' + m.promotion.toUpperCase() : '');
        } else {
          s = t.toUpperCase();
          const others = (legal || this.moves()).filter(o => o.to === m.to && o.from !== m.from && o.piece === m.piece);
          if (others.length) {
            const sameFile = others.some(o => (o.from & 7) === (m.from & 7));
            const sameRank = others.some(o => (o.from >> 3) === (m.from >> 3));
            if (!sameFile) s += FILES[m.from & 7];
            else if (!sameRank) s += String(8 - (m.from >> 3));
            else s += sqName(m.from);
          }
          s += (m.captured ? 'x' : '') + sqName(m.to);
        }
      }
      this.make(m);
      if (this.inCheck()) s += this.moves().length ? '+' : '#';
      this.unmake();
      return s;
    }

    insufficient() {
      const pcs = [];
      for (let sq = 0; sq < 64; sq++) {
        const p = this.board[sq];
        if (p && typeOf(p) !== 'k') pcs.push({ t: typeOf(p), sq });
      }
      if (pcs.length === 0) return true;
      if (pcs.length === 1 && (pcs[0].t === 'n' || pcs[0].t === 'b')) return true;
      if (pcs.every(x => x.t === 'b')) {
        const colors = new Set(pcs.map(x => ((x.sq >> 3) + (x.sq & 7)) % 2));
        if (colors.size === 1) return true;
      }
      return false;
    }
  }

  Chess.START_FEN = START_FEN;
  Chess.util = { sqName, sqIndex, colorOf, typeOf, opp, sameMove, FILES };

  if (typeof module !== 'undefined' && module.exports) module.exports = Chess;
  else root.Chess = Chess;
})(typeof window !== 'undefined' ? window : globalThis);
