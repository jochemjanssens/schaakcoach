/*
 * De coach: beoordeelt een zet met de engine en legt in gewone taal uit
 * wat er goed of fout aan was.
 */
(function (root) {
  'use strict';

  const Chess = root.Chess || require('./chess.js');
  const Engine = root.Engine || require('./engine.js');
  const { sqName, colorOf, typeOf, opp, sameMove } = Chess.util;
  const MATE = Engine.MATE;

  const NAME = { p: 'pion', n: 'paard', b: 'loper', r: 'toren', q: 'dame', k: 'koning' };
  const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

  const CLASSES = {
    best: { label: 'Beste zet', icon: '★', color: '#1f9d55' },
    excellent: { label: 'Uitstekend', icon: '!', color: '#3aa76d' },
    good: { label: 'Goed', icon: '✓', color: '#76a13a' },
    forced: { label: 'Enige zet', icon: '□', color: '#6b7a8f' },
    miss: { label: 'Gemiste kans', icon: '✗', color: '#d9792b' },
    inaccuracy: { label: 'Onnauwkeurig', icon: '?!', color: '#d6a000' },
    mistake: { label: 'Fout', icon: '?', color: '#e0702e' },
    blunder: { label: 'Blunder', icon: '??', color: '#e5322d' },
  };

  const HEADLINES = {
    best: ['Perfect! Dit is de beste zet.', 'Sterk gespeeld — precies wat de computer ook zou doen.', 'Topzet! Beter kan niet.'],
    excellent: ['Uitstekende zet, bijna net zo goed als de beste.', 'Heel goed gespeeld.'],
    good: ['Goede zet.', 'Prima zet, al was er iets sterkers.'],
    forced: ['Dit was de enige legale zet.'],
    miss: ['Je miste een kans!'],
    inaccuracy: ['Niet slecht, maar er was iets beters.', 'Een beetje onnauwkeurig.'],
    mistake: ['Dat is een fout.', 'Hiermee geef je voordeel weg.'],
    blunder: ['Oei, een blunder!', 'Pas op — dit kost veel!'],
  };

  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const isMate = s => Math.abs(s) > MATE - 1000;
  const mateIn = s => Math.ceil((MATE - Math.abs(s)) / 2);

  function dutchSan(san) {
    return san.replace(/[NBRQ]/g, c => ({ N: 'P', B: 'L', R: 'T', Q: 'D' })[c]);
  }

  /** Winstkans (0..1) voor de speler bij een score in centipionnen. */
  function winProb(score) {
    if (isMate(score)) return score > 0 ? 1 : 0;
    const cp = Math.max(-1500, Math.min(1500, score));
    return 1 / (1 + Math.exp(-0.00368208 * cp));
  }

  /** Evaluatie als tekst, vanuit wit gezien. */
  function fmtEval(whiteScore) {
    if (isMate(whiteScore)) return (whiteScore > 0 ? '+' : '−') + 'M' + mateIn(whiteScore);
    const v = whiteScore / 100;
    return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
  }

  /** Beschrijving van de stelling vanuit de speler gezien. */
  function evalWords(score) {
    if (isMate(score)) return score > 0 ? `je hebt een gedwongen mat in ${mateIn(score)}` : `je tegenstander heeft een gedwongen mat in ${mateIn(score)}`;
    if (score > 300) return 'je staat gewonnen';
    if (score > 150) return 'je staat duidelijk beter';
    if (score > 50) return 'je staat iets beter';
    if (score >= -50) return 'de stelling is ongeveer gelijk';
    if (score >= -150) return 'je staat iets slechter';
    if (score >= -300) return 'je staat duidelijk slechter';
    return 'je staat verloren';
  }

  const mv = san => `<b class="san">${dutchSan(san)}</b>`;

  /** Kleinste waarde van een aanvaller van kleur `by` op sq (Infinity als geen). */
  function leastAttacker(pos, sq, by) {
    let min = Infinity;
    for (let s = 0; s < 64; s++) {
      const p = pos.board[s];
      if (!p || colorOf(p) !== by) continue;
      const v = VALUE[typeOf(p)];
      if (v < min && pos.attacksFrom(s).includes(sq)) min = v;
    }
    return min;
  }

  /** Vork: stuk op sq valt na de zet minstens twee waardevolle doelen aan. */
  function forkTargets(pos, sq) {
    const p = pos.board[sq];
    if (!p) return [];
    const me = colorOf(p), them = opp(me), av = VALUE[typeOf(p)];
    const out = [];
    for (const t of pos.attacksFrom(sq)) {
      const q = pos.board[t];
      if (!q || colorOf(q) !== them) continue;
      const tt = typeOf(q);
      if (tt === 'p') continue;
      if (tt === 'k' || VALUE[tt] > av || !pos.isAttacked(t, them)) out.push(t);
    }
    return out.length >= 2 ? out : [];
  }

  /** Is een slagzet "gratis" of winst? Geeft omschrijving terug. */
  function captureInfo(pos, m) {
    // pos: stelling vóór de zet m
    const victim = typeOf(m.captured), attacker = typeOf(m.piece);
    const p = pos.clone();
    p.make(m);
    const me = colorOf(m.piece);
    const defended = p.isAttacked(m.to, opp(me));
    return { victim, attacker, defended, gain: VALUE[victim] - (defended ? VALUE[attacker] : 0) };
  }

  /** Eigen stukken die na de zet hangen (aangevallen en onvoldoende gedekt). */
  function hangingPieces(pos, me) {
    const them = opp(me), out = [];
    for (let sq = 0; sq < 64; sq++) {
      const p = pos.board[sq];
      if (!p || colorOf(p) !== me) continue;
      const t = typeOf(p);
      if (t === 'k' || t === 'p') continue;
      if (!pos.isAttacked(sq, them)) continue;
      const defended = pos.isAttacked(sq, me);
      if (!defended || leastAttacker(pos, sq, them) < VALUE[t]) out.push(sq);
    }
    return out;
  }

  function undevelopedMinors(pos, color) {
    const home = color === 'w' ? { 57: 'N', 62: 'N', 58: 'B', 61: 'B' } : { 1: 'n', 6: 'n', 2: 'b', 5: 'b' };
    let n = 0;
    for (const sq in home) if (pos.board[sq] === home[sq]) n++;
    return n;
  }

  /** Openingsprincipes. Geeft {good:[], warn:[]} terug. */
  function openingTips(before, m, ctx) {
    const good = [], warn = [];
    if (before.fullmove > 12 || before.board.filter(Boolean).length < 24) return { good, warn };
    const me = colorOf(m.piece), t = typeOf(m.piece);
    const homeRow = me === 'w' ? 7 : 0;
    const to = sqName(m.to), fromRow = m.from >> 3, toFile = m.to & 7;
    const castleBits = me === 'w' ? 3 : 12;
    const undeveloped = undevelopedMinors(before, me);

    if (m.flag === 'k' || m.flag === 'q') {
      good.push('Je rokeert: je koning staat veiliger en je toren komt in het spel.');
    } else if ((t === 'n' || t === 'b') && fromRow === homeRow) {
      good.push(`Je ontwikkelt je ${NAME[t]}. In de opening wil je snel je paarden en lopers in het spel brengen.`);
    } else if (t === 'p' && ['d4', 'e4', 'd5', 'e5'].includes(to)) {
      good.push('Een pion in het centrum geeft je ruimte en controle over belangrijke velden.');
    }

    if (t === 'q' && before.fullmove <= 7 && undeveloped >= 2 && !m.captured) {
      warn.push('Haal je dame niet te vroeg naar buiten: ze kan door kleinere stukken opgejaagd worden, waardoor je tijd verliest. Ontwikkel eerst je paarden en lopers.');
    }
    if (t === 'k' && m.flag !== 'k' && m.flag !== 'q' && (before.castling & castleBits)) {
      warn.push('Door je koning te verplaatsen mag je niet meer rokeren. Probeer eerst te rokeren.');
    }
    if (t === 'r' && (before.castling & castleBits) && fromRow === homeRow && ((m.from & 7) === 0 || (m.from & 7) === 7) && undeveloped >= 1) {
      warn.push('Na deze torenzet kun je aan die kant niet meer rokeren.');
    }
    if (ctx.prevUserMove && ctx.prevUserMove.to === m.from && t !== 'p' && !m.captured && before.fullmove <= 10 && undeveloped >= 2) {
      warn.push('Probeer in de opening niet twee keer met hetzelfde stuk te zetten; breng liever een nieuw stuk in het spel.');
    }
    if (t === 'p' && (toFile === 0 || toFile === 7) && before.fullmove <= 6 && !m.captured) {
      warn.push('Randpionnen zetten helpt in de opening weinig in de strijd om het centrum.');
    }
    if (t === 'p' && toFile === 5 && before.fullmove <= 8 && !m.captured && before.kings[me] === (me === 'w' ? 60 : 4)) {
      warn.push('Pas op met de f-pion: die beschermt je koning. Door hem te zetten opent de diagonaal naar je koning.');
    }
    if (t === 'n' && (toFile === 0 || toFile === 7)) {
      warn.push('Een paard aan de rand heeft weinig velden. Centraal staat het veel actiever.');
    }
    return { good, warn };
  }

  /**
   * Analyseer de zet `move` in stelling `before`.
   * ctx: { prevUserMove, hintUsed, timeMs }
   */
  function analyze(before, move, ctx) {
    ctx = ctx || {};
    const me = before.turn, them = opp(me);
    const legal = before.moves();
    const san = before.san(move, legal);
    const after = before.clone();
    after.make(move);

    const best = Engine.think(before, { maxDepth: 8, timeMs: ctx.timeMs || 1000, minDepth: 4 });
    let userScore, reply;
    if (sameMove(best.move, move)) {
      userScore = best.score;
      reply = best.pv.slice(1);
    } else {
      const r = Engine.evalAfterMove(before, move, Math.max(best.depth - 1, 3));
      userScore = r.score;
      reply = r.reply;
    }
    const bestScore = Math.max(best.score, userScore);
    const isBest = sameMove(best.move, move) || userScore >= best.score;
    const loss = Math.max(0, (winProb(bestScore) - winProb(userScore)) * 100);

    let cls;
    if (legal.length === 1) cls = 'forced';
    else if (isBest || loss < 1) cls = 'best';
    else if (loss < 2.5) cls = 'excellent';
    else if (loss < 5) cls = 'good';
    else if (loss < 10) cls = 'inaccuracy';
    else if (loss < 20) cls = 'mistake';
    else cls = 'blunder';

    const bestHasMate = isMate(bestScore) && bestScore > 0;
    const userHasMate = isMate(userScore) && userScore > 0;
    if (bestHasMate && !userHasMate && ['best', 'excellent', 'good'].includes(cls) && legal.length > 1) cls = 'miss';

    const bestSan = before.san(best.move, legal);
    const replyMove = reply[0] || null;
    const afterLegal = after.moves();
    const replySan = replyMove ? after.san(replyMove, afterLegal) : null;
    const details = [];
    let retryHint = 'Kijk nog eens goed naar de stelling voordat je zet.';
    // Soort fout, voor de statistiek: wat ging er vooral mis?
    let motif = null;
    const setMotif = m => { if (!motif) motif = m; };

    // --- Wat deed jouw zet? ---------------------------------------------
    if (!afterLegal.length && after.inCheck()) {
      details.push('Schaakmat! Je hebt de partij gewonnen.');
    } else if (!afterLegal.length) {
      details.push('Pat: de tegenstander heeft geen legale zetten maar staat niet schaak. Dat is remise.');
    }

    if (move.captured && ['best', 'excellent', 'good', 'forced'].includes(cls)) {
      const ci = captureInfo(before, move);
      if (!ci.defended) details.push(`Je slaat een onbeschermde ${NAME[ci.victim]} — gratis materiaal!`);
      else if (ci.gain > 0) details.push(`Je wint materiaal: je ${NAME[ci.attacker]} slaat een ${NAME[ci.victim]}.`);
      else if (ci.gain === 0) details.push(`Je ruilt je ${NAME[ci.attacker]} tegen een ${NAME[ci.victim]}.`);
    }
    if (['best', 'excellent'].includes(cls)) {
      const fk = forkTargets(after, move.to);
      if (fk.length) details.push(`Mooi: je maakt een <b>vork</b> en valt tegelijk ${fk.map(s => `de ${NAME[typeOf(after.board[s])]} op ${sqName(s)}`).join(' en ')} aan.`);
    }
    if (userHasMate && afterLegal.length) {
      const n = mateIn(userScore);
      if (cls === 'best' || cls === 'excellent' || cls === 'good') details.push(n === 1 ? 'Je kunt volgende zet mat zetten!' : `Je hebt nu een gedwongen mat in ${n}. Vind jij het?`);
      if (bestHasMate && mateIn(bestScore) < n) details.push(`Er was een snellere mat: ${mv(bestSan)} (mat in ${mateIn(bestScore)}).`);
    }

    // --- Wat ging er mis? ----------------------------------------------
    const bad = ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(cls);
    if (bad && afterLegal.length) {
      // Wat de tegenstander nu kan doen
      if (['mistake', 'blunder'].includes(cls) && replyMove) {
        const afterReply = after.clone();
        afterReply.make(replyMove);
        if (isMate(userScore) && userScore < 0) {
          const n = mateIn(userScore);
          details.push(n === 1
            ? `Hierna zet de tegenstander mat met ${mv(replySan)}!`
            : `De tegenstander heeft nu een gedwongen mat in ${n}, te beginnen met ${mv(replySan)}.`);
          retryHint = 'Let op de veiligheid van je koning: welke schaakjes kan de tegenstander geven?';
          setMotif('allowedMate');
        } else if (replyMove.captured) {
          const victim = typeOf(replyMove.captured);
          const recapture = afterReply.isAttacked(replyMove.to, me);
          if (!recapture) {
            details.push(`Je ${NAME[victim]} op ${sqName(replyMove.to)} staat nu onbeschermd: de tegenstander slaat hem met ${mv(replySan)}.`);
            setMotif('hanging');
          } else if (VALUE[victim] > VALUE[typeOf(replyMove.piece)]) {
            details.push(`De tegenstander wint materiaal met ${mv(replySan)}: een ${NAME[typeOf(replyMove.piece)]} slaat je ${NAME[victim]}.`);
            setMotif('lostMaterial');
          } else {
            details.push(`De tegenstander antwoordt sterk met ${mv(replySan)}.`);
          }
          retryHint = 'Controleer na je zet: welke van jouw stukken kan de tegenstander slaan?';
        } else {
          const fk = forkTargets(afterReply, replyMove.to);
          if (fk.length) {
            details.push(`Met ${mv(replySan)} maakt de tegenstander een <b>vork</b>: ${fk.map(s => `je ${NAME[typeOf(afterReply.board[s])]} op ${sqName(s)}`).join(' en ')} worden tegelijk aangevallen.`);
            retryHint = 'Kijk uit voor dubbele aanvallen (vorken), vooral met het paard.';
            setMotif('allowedFork');
          } else if (afterReply.inCheck()) {
            details.push(`De tegenstander antwoordt met het sterke schaak ${mv(replySan)}.`);
            retryHint = 'Welke schaakjes kan de tegenstander na jouw zet geven?';
          } else {
            details.push(`Het beste antwoord van de tegenstander is ${mv(replySan)}.`);
          }
        }
      }

      // Wat je had kunnen doen
      if (bestHasMate && !userHasMate) {
        const n = mateIn(bestScore);
        details.push(n === 1 ? `Je miste schaakmat: ${mv(bestSan)}!` : `Je had een gedwongen mat in ${n}, te beginnen met ${mv(bestSan)}.`);
        retryHint = n === 1 ? 'Er is een schaakmat in één zet. Kijk naar alle schaakjes!' : 'Er is een gedwongen mat. Begin met de schaakjes.';
        setMotif('missedMate');
      } else if (best.move.captured) {
        const ci = captureInfo(before, best.move);
        if (!ci.defended) {
          details.push(`Met ${mv(bestSan)} had je een onbeschermde ${NAME[ci.victim]} kunnen slaan.`);
          retryHint = 'Er staat een stuk van de tegenstander onbeschermd. Kun je het vinden?';
          setMotif('missedCapture');
        } else if (ci.gain > 0) {
          details.push(`Met ${mv(bestSan)} had je materiaal gewonnen (je ${NAME[ci.attacker]} slaat een ${NAME[ci.victim]}).`);
          retryHint = 'Kijk of je iets voordelig kunt slaan.';
          setMotif('missedCapture');
        } else details.push(`Beter was ${mv(bestSan)}.`);
      } else {
        const bAfter = before.clone();
        bAfter.make(best.move);
        const fk = forkTargets(bAfter, best.move.to);
        if (fk.length) {
          details.push(`Met ${mv(bestSan)} had je een <b>vork</b> kunnen maken: een aanval op twee stukken tegelijk.`);
          retryHint = 'Zoek een zet die twee stukken van de tegenstander tegelijk aanvalt.';
          setMotif('missedFork');
        } else if (bAfter.inCheck()) {
          details.push(`Beter was het schaak ${mv(bestSan)}.`);
        } else {
          details.push(`Beter was ${mv(bestSan)}.`);
        }
      }

      // Hangende stukken die nog niet genoemd zijn
      if (!['mistake', 'blunder'].includes(cls)) {
        const hang = hangingPieces(after, me).filter(s => !replyMove || replyMove.to !== s);
        if (hang.length) {
          const s = hang[0];
          details.push(`Let op: je ${NAME[typeOf(after.board[s])]} op ${sqName(s)} wordt aangevallen en is niet goed gedekt.`);
          setMotif('hanging');
        }
      }
    } else if (cls === 'good' && !sameMove(best.move, move)) {
      details.push(`Nog iets sterker was ${mv(bestSan)}.`);
    }

    // --- Openingstips ---------------------------------------------------
    const ot = openingTips(before, move, ctx);
    const tips = [];
    if (!['mistake', 'blunder'].includes(cls)) ot.good.forEach(t => tips.push({ kind: 'good', text: t }));
    ot.warn.forEach(t => tips.push({ kind: 'warn', text: t }));

    if (ctx.hintUsed) details.push('(Je gebruikte een hint voor deze zet.)');

    const whiteScore = me === 'w' ? userScore : -userScore;
    const accuracy = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

    return Object.assign({ cls }, CLASSES[cls], {
      san, dutch: dutchSan(san), headline: pick(HEADLINES[cls]), details, tips: tips.slice(0, 2),
      bestMove: best.move, bestSan, bestDutch: dutchSan(bestSan), replyMove, replySan,
      userScore, bestScore, loss, accuracy, whiteScore,
      evalText: fmtEval(whiteScore), evalWords: evalWords(userScore),
      retryHint, depth: best.depth,
      motif: bad ? (motif || 'other') : null,
      gameOver: afterLegal.length === 0,
    });
  }

  /** Samenvatting van een partij op basis van alle feedback van de speler. */
  function summarize(fbs) {
    const counts = {};
    Object.keys(CLASSES).forEach(k => { counts[k] = 0; });
    let acc = 0;
    fbs.forEach(f => { counts[f.cls]++; acc += f.accuracy; });
    return { counts, accuracy: fbs.length ? acc / fbs.length : 0, moves: fbs.length };
  }

  const Coach = { analyze, summarize, fmtEval, evalWords, winProb, dutchSan, CLASSES, NAME };
  if (typeof module !== 'undefined' && module.exports) module.exports = Coach;
  else root.Coach = Coach;
})(typeof window !== 'undefined' ? window : globalThis);
