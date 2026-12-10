/*
 * Notatie oefenen: velden en zetten leren lezen en schrijven (Engelse notatie: K Q R B N).
 *
 * Vier soorten opgaven, telkens rondes van 10:
 *   veld-zoeken   klik op het genoemde veld (bv. "e4")
 *   veld-noemen   welk veld is gemarkeerd?
 *   zet-spelen    speel de opgeschreven zet op het bord (bv. "Nxd5+")
 *   zet-schrijven hoe schrijf je de zet van de pijl?
 *
 * Het rekenwerk (stellingen, zetten, SAN) komt uit js/chess.js; het samenstellen van
 * opgaven is los te testen in node.
 */
(function (root) {
  'use strict';

  const Chess = root.Chess || require('./chess.js');
  const { sqName, sqIndex, typeOf, colorOf, FILES } = Chess.util;

  const ROUND = 10;
  const KEY = 'schaakcoach-notation';
  const PIECE_LETTERS = ['K', 'Q', 'R', 'B', 'N'];

  // ------------------------------------------------------------ opgaven maken (zonder browser)

  let rnd = Math.random;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

  /** Soort zet, om alle onderdelen van de notatie aan bod te laten komen. */
  function kindOf(san, m) {
    if (san.startsWith('O-O')) return 'castle';
    if (m.promotion) return 'promo';
    if (/^[KQRBN][a-h1-8]x?[a-h][1-8]/.test(san)) return 'disamb';
    if (/[+#]$/.test(san)) return 'check';
    if (m.piece && typeOf(m.piece) === 'p' && m.captured) return 'pawnCapture';
    if (m.captured) return 'capture';
    if (m.piece && typeOf(m.piece) === 'p') return 'pawn';
    return 'piece';
  }
  const KINDS = ['piece', 'pawn', 'capture', 'pawnCapture', 'check', 'castle', 'disamb', 'promo'];

  /** Een stelling die ontstaat uit willekeurige (maar redelijke) zetten vanaf de beginstelling. */
  function randomPosition(minPly, maxPly) {
    const g = new Chess();
    const n = minPly + Math.floor(rnd() * (maxPly - minPly + 1));
    for (let i = 0; i < n; i++) {
      const ms = g.moves();
      if (!ms.length) break;
      // voorkeur voor zetten die niets weggeven, zodat stellingen er natuurlijk uitzien
      const quiet = ms.filter(m => !m.captured || rnd() < 0.5);
      g.make(pick(quiet.length ? quiet : ms));
    }
    return g.moves().length ? g : null;
  }

  /** Kies een stelling en een zet van de gewenste soort. */
  function moveTask(wantKind) {
    for (let tries = 0; tries < 400; tries++) {
      const g = randomPosition(wantKind === 'castle' ? 6 : 8, wantKind === 'promo' ? 90 : 40);
      if (!g) continue;
      const legal = g.moves();
      let options = legal.map(m => ({ m, san: g.san(m, legal) })).filter(x => kindOf(x.san, x.m) === wantKind);
      if (!options.length) continue;
      // promotie: meestal tot dame, af en toe een ander stuk
      if (wantKind === 'promo' && rnd() < 0.75) options = options.filter(x => x.m.promotion === 'q');
      if (!options.length) continue;
      const x = pick(options);
      return { fen: g.fen(), move: { from: x.m.from, to: x.m.to, promotion: x.m.promotion || '' }, san: x.san, kind: wantKind };
    }
    // reserve: gewoon een zet
    const g = new Chess();
    const legal = g.moves();
    const m = pick(legal);
    return { fen: g.fen(), move: { from: m.from, to: m.to, promotion: '' }, san: g.san(m, legal), kind: 'piece' };
  }

  /** Foute antwoorden die op het goede lijken. */
  function sanDistractors(san, n) {
    const out = new Set();
    const core = san.replace(/[+#]$/, '');
    const suffix = san.slice(core.length);
    const add = s => { if (s && s !== san) out.add(s); };
    const m = core.match(/^([KQRBN])?([a-h]?[1-8]?)(x?)([a-h][1-8])(=[QRBN])?$/);
    if (core === 'O-O') { add('O-O-O' + suffix); add('0-0' + suffix); add('O-O' + (suffix ? '' : '+')); }
    else if (core === 'O-O-O') { add('O-O' + suffix); add('0-0-0' + suffix); add('O-O-O' + (suffix ? '' : '+')); }
    else if (m) {
      const [, piece = '', dis, x, to, promo = ''] = m;
      const f = to[0], r = to[1];
      const near = [FILES[FILES.indexOf(f) + 1], FILES[FILES.indexOf(f) - 1]].filter(Boolean);
      // ander stuk
      if (piece) add(pick(PIECE_LETTERS.filter(l => l !== piece)) + dis + x + to + promo + suffix);
      else add('P' + (x ? dis : '') + x + to + promo + suffix); // de klassieke Nederlandse "P"-verwarring
      // slaan-teken
      add(piece + (piece ? dis : (x ? dis : '')) + (x ? '' : 'x') + to + promo + suffix);
      // schaakteken
      add(piece + dis + x + to + promo + (suffix ? '' : '+'));
      // ander veld
      add(piece + dis + x + pick(near) + r + promo + suffix);
      add(piece + dis + x + f + (Number(r) === 8 ? 7 : Number(r) + 1) + promo + suffix);
      // onderscheid weglaten of toevoegen
      if (piece && dis) add(piece + x + to + promo + suffix);
      else if (piece) add(piece + pick(near.length ? near : ['a']) + x + to + promo + suffix);
      // promotie
      if (promo) add(piece + dis + x + to + '=' + pick(['R', 'B', 'N'].filter(p => '=' + p !== promo)) + suffix);
      if (promo) add(piece + dis + x + to + suffix);
      // stukletter als kleine letter of in het Nederlands
      if (piece) add({ N: 'P', B: 'L', R: 'T', Q: 'D', K: 'K' }[piece] + dis + x + to + suffix);
    }
    // genoeg?
    const list = shuffle([...out]).filter(s => s !== san).slice(0, n);
    while (list.length < n) list.push(san + '?'.repeat(list.length + 1)); // komt praktisch niet voor
    return list;
  }

  function squareDistractors(sq, n) {
    const f = sq & 7, r = sq >> 3;
    const cands = new Set();
    const add = (ff, rr) => { if (ff >= 0 && ff < 8 && rr >= 0 && rr < 8 && (ff !== f || rr !== r)) cands.add(sqName(rr * 8 + ff)); };
    add(7 - f, r); add(f, 7 - r); add(7 - f, 7 - r); // gespiegeld (verkeerde kant van het bord)
    add(f + 1, r); add(f - 1, r); add(f, r + 1); add(f, r - 1);
    return shuffle([...cands]).slice(0, n);
  }

  /** Maak een volledige ronde opgaven van één soort. */
  function makeRound(type) {
    const qs = [];
    const kinds = shuffle(KINDS.concat(shuffle(KINDS))).slice(0, ROUND);
    for (let i = 0; i < ROUND; i++) {
      if (type === 'findSquare' || type === 'nameSquare') {
        let sq;
        do { sq = Math.floor(rnd() * 64); } while (qs.some(q => q.sq === sq));
        const q = { type, sq, answer: sqName(sq) };
        if (type === 'nameSquare') q.options = shuffle([q.answer, ...squareDistractors(sq, 3)]);
        qs.push(q);
      } else {
        const t = moveTask(kinds[i]);
        const q = { type, ...t, answer: t.san };
        if (type === 'writeMove') q.options = shuffle([t.san, ...sanDistractors(t.san, 3)]);
        qs.push(q);
      }
    }
    return qs;
  }

  const Gen = { makeRound, moveTask, sanDistractors, squareDistractors, kindOf, KINDS, ROUND, setRandom: f => { rnd = f; } };
  if (typeof module !== 'undefined' && module.exports) { module.exports = Gen; return; }

  // ------------------------------------------------------------ browser

  const $ = id => document.getElementById(id);
  const TYPES = {
    findSquare: { label: 'Veld zoeken', intro: 'Klik zo snel mogelijk op het genoemde veld.' },
    nameSquare: { label: 'Veld noemen', intro: 'Welk veld is gemarkeerd?' },
    readMove: { label: 'Zet spelen', intro: 'Speel de opgeschreven zet op het bord.' },
    writeMove: { label: 'Zet schrijven', intro: 'Hoe schrijf je de zet van de pijl?' },
  };
  const KIND_TIPS = {
    piece: 'Stukzet: hoofdletter van het stuk plus het veld, bijvoorbeeld Nf3.',
    pawn: 'Pionzet: alleen het veld, zonder letter, bijvoorbeeld e4.',
    capture: 'Slaan: een x tussen het stuk en het veld, bijvoorbeeld Bxc6.',
    pawnCapture: 'Pion slaat: de lijn waar de pion vandaan komt, dan x en het veld, bijvoorbeeld exd5.',
    check: 'Schaak: een + achteraan, schaakmat: een #.',
    castle: 'Rokade: O-O is kort (koningsvleugel), O-O-O is lang (damevleugel).',
    disamb: 'Twee gelijke stukken kunnen naar hetzelfde veld: dan komt de lijn of rij erbij, bijvoorbeeld Nbd2 of R1e2.',
    promo: 'Promotie: het veld, een = en het nieuwe stuk, bijvoorbeeld e8=Q.',
  };

  const st = {
    type: 'findSquare',
    flipped: false,
    round: null,      // lijst opgaven
    i: 0,
    score: 0,
    start: 0,
    answered: false,
    selected: null,
    game: null,
    wrong: [],
  };

  function loadScores() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (err) { return {}; } }
  function saveScore(type, score, ms) {
    const s = loadScores();
    const cur = s[type];
    const better = !cur || score > cur.score || (score === cur.score && ms < cur.ms);
    if (better) s[type] = { score, ms, t: Date.now() };
    s.played = (s.played || 0) + 1;
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (err) { /* negeren */ }
    if (root.Sync) root.Sync.changed();
    return better;
  }

  const pieceSVG = (t, c) => `<svg class="pc ${c}" viewBox="0 0 45 45" aria-hidden="true"><use href="#p-${t}"/></svg>`;

  function boardHTML(board, opts) {
    let h = '';
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      const sq = st.flipped ? (7 - row) * 8 + (7 - col) : row * 8 + col;
      const light = ((sq >> 3) + (sq & 7)) % 2 === 0;
      const cls = ['sq', light ? 'light' : 'dark'];
      if (opts.mark === sq) cls.push('nt-mark');
      if (opts.good === sq) cls.push('nt-good');
      if (opts.bad === sq) cls.push('nt-bad');
      if (opts.sel === sq) cls.push('sel');
      const p = board && board[sq];
      let inner = p ? pieceSVG(typeOf(p), colorOf(p)) : '';
      if (opts.coords) {
        if (col === 0) inner += `<span class="coord rank">${8 - (sq >> 3)}</span>`;
        if (row === 7) inner += `<span class="coord file">${FILES[sq & 7]}</span>`;
      }
      h += `<div class="${cls.join(' ')}" data-sq="${sq}">${inner}</div>`;
    }
    return h;
  }

  function arrowSVG(from, to, color) {
    const d = s => { const r = s >> 3, f = s & 7; return st.flipped ? { r: 7 - r, f: 7 - f } : { r, f }; };
    const A = d(from), B = d(to);
    const x1 = A.f + 0.5, y1 = A.r + 0.5, x2 = B.f + 0.5, y2 = B.r + 0.5;
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, px = -uy, py = ux;
    const tx = x2 - ux * 0.08, ty = y2 - uy * 0.08, bx = tx - ux * 0.38, by = ty - uy * 0.38, w = 0.22;
    return `<g opacity="0.85" fill="${color}" stroke="${color}"><line x1="${x1 + ux * 0.18}" y1="${y1 + uy * 0.18}" x2="${bx}" y2="${by}" stroke-width="0.16" stroke-linecap="round"/>
      <polygon points="${tx},${ty} ${bx + px * w},${by + py * w} ${bx - px * w},${by - py * w}" stroke="none"/></g>`;
  }

  // ------------------------------------------------------------ weergave

  function render() {
    renderPicker();
    const q = st.round && st.round[st.i];
    const fb = st.feedback || {};
    const showCoords = $('ntCoords').checked && !(q && (q.type === 'findSquare' || q.type === 'nameSquare'));
    let board = null;
    if (q && (q.type === 'readMove' || q.type === 'writeMove')) board = st.game.board;
    $('ntBoard').innerHTML = boardHTML(board, {
      mark: q && q.type === 'nameSquare' ? q.sq : null,
      good: fb.good, bad: fb.bad, sel: st.selected,
      coords: showCoords,
    });
    let arrows = '';
    if (q && q.type === 'writeMove') arrows += arrowSVG(q.move.from, q.move.to, '#2b50e0');
    if (fb.arrow) arrows += arrowSVG(fb.arrow.from, fb.arrow.to, fb.arrow.color);
    $('ntArrows').innerHTML = arrows;
    renderPanel();
  }

  function renderPicker() {
    const scores = loadScores();
    $('ntTypes').innerHTML = Object.entries(TYPES).map(([k, t]) => {
      const b = scores[k];
      return `<button class="nt-type ${st.type === k ? 'active' : ''}" data-type="${k}">
        <b>${t.label}</b><span>${b ? `record ${b.score}/${ROUND} · ${(b.ms / 1000).toFixed(1)} s` : 'nog niet gespeeld'}</span></button>`;
    }).join('');
  }

  function renderPanel() {
    const P = $('ntPanel');
    const T = TYPES[st.type];
    if (!st.round) {
      P.innerHTML = `<p class="fb-headline">${T.label}</p><p>${T.intro}</p>
        <p class="note">Een ronde heeft ${ROUND} opgaven. Je score en tijd worden bijgehouden.</p>
        <div class="coach-actions"><button class="btn primary" id="ntStart">Start ronde</button></div>`;
      return;
    }
    if (st.i >= st.round.length) {
      const ms = st.end - st.start;
      P.innerHTML = `<p class="fb-headline">Ronde klaar!</p>
        <div class="summary"><div>Score</div><div class="acc">${st.score}/${ROUND}</div><div class="note" style="margin:0">in ${(ms / 1000).toFixed(1)} seconden${st.record ? ' · <b>nieuw record!</b>' : ''}</div></div>
        ${st.wrong.length ? `<div class="tip warn"><b>Nog eens bekijken:</b> ${st.wrong.map(w => `<span class="nt-wrong">${w}</span>`).join(' ')}</div>` : '<div class="tip good">Alles goed. Knap!</div>'}
        <div class="coach-actions"><button class="btn primary" id="ntStart">Nog een ronde</button></div>`;
      return;
    }
    const q = st.round[st.i];
    const fb = st.feedback;
    const prog = `<div class="nt-progress"><span>Opgave ${st.i + 1} van ${ROUND}</span><span>Score ${st.score}</span></div>
      <div class="nt-bar"><div style="width:${st.i / ROUND * 100}%"></div></div>`;
    let body = '';
    const turn = st.game ? (st.game.turn === 'w' ? 'Wit' : 'Zwart') + ' aan zet' : '';
    if (q.type === 'findSquare') body = `<p class="nt-ask">Klik op</p><p class="nt-big">${q.answer}</p>`;
    if (q.type === 'nameSquare') body = `<p class="nt-ask">Welk veld is gemarkeerd?</p>${optionsHTML(q)}`;
    if (q.type === 'readMove') body = `<p class="nt-ask">${turn}. Speel</p><p class="nt-big san-big">${q.san}</p><p class="note">Klik op het stuk en dan op het veld.</p>`;
    if (q.type === 'writeMove') body = `<p class="nt-ask">${turn}. Hoe schrijf je de zet van de blauwe pijl?</p>${optionsHTML(q)}`;
    let fbHTML = '';
    if (fb) {
      fbHTML = fb.ok
        ? `<div class="tip good"><b>Goed!</b> ${fb.text || ''}</div>`
        : `<div class="tip warn"><b>Niet goed.</b> ${fb.text || ''}</div>`;
      if (fb.tip) fbHTML += `<p class="note">${fb.tip}</p>`;
      fbHTML += `<div class="coach-actions"><button class="btn primary" id="ntNext">${st.i + 1 < ROUND ? 'Volgende' : 'Bekijk score'}</button></div>`;
    }
    P.innerHTML = prog + body + fbHTML;
    const nx = $('ntNext');
    if (nx && !fb.ok) nx.focus();
  }

  function optionsHTML(q) {
    const fb = st.feedback;
    return `<div class="nt-options">${q.options.map(o => {
      let cls = 'nt-opt';
      if (fb) { if (o === q.answer) cls += ' right'; else if (o === fb.chosen) cls += ' wrong'; }
      return `<button class="${cls}" data-opt="${o}" ${fb ? 'disabled' : ''}>${o}</button>`;
    }).join('')}</div>`;
  }

  // ------------------------------------------------------------ verloop

  function startRound() {
    st.round = makeRound(st.type);
    st.i = 0;
    st.score = 0;
    st.wrong = [];
    st.record = false;
    st.start = Date.now();
    loadQuestion();
  }

  function loadQuestion() {
    st.feedback = null;
    st.selected = null;
    const q = st.round[st.i];
    st.game = q && q.fen ? new Chess(q.fen) : null;
    // bij zetten: bord vanuit de kant die aan zet is, tenzij de speler zelf draaide
    render();
  }

  function answer(ok, extra) {
    const q = st.round[st.i];
    if (ok) st.score++;
    else st.wrong.push(q.answer);
    st.feedback = Object.assign({ ok }, extra || {});
    if (q.kind && !ok) st.feedback.tip = KIND_TIPS[q.kind];
    render();
    // goede antwoorden gaan vanzelf door; bij een fout krijg je de tijd om te kijken
    if (ok) {
      const i = st.i;
      setTimeout(() => { if (st.round && st.i === i && st.feedback) next(); }, q.type === 'findSquare' || q.type === 'nameSquare' ? 450 : 900);
    }
  }

  function next() {
    st.i++;
    if (st.i >= st.round.length) {
      st.end = Date.now();
      st.feedback = null;
      st.record = saveScore(st.type, st.score, st.end - st.start);
      render();
      return;
    }
    loadQuestion();
  }

  function onSquare(sq) {
    const q = st.round && st.round[st.i];
    if (!q || st.feedback) return;
    if (q.type === 'findSquare') {
      const ok = sq === q.sq;
      answer(ok, ok ? { good: sq, text: `Dat is ${q.answer}.` } : { bad: sq, good: q.sq, text: `Je klikte op ${sqName(sq)}. ${q.answer} is groen gemarkeerd.` });
      return;
    }
    if (q.type === 'readMove') {
      const g = st.game;
      const p = g.board[sq];
      const own = p && colorOf(p) === g.turn;
      if (st.selected == null) { if (own) { st.selected = sq; render(); } return; }
      if (sq === st.selected) { st.selected = null; render(); return; }
      if (own && !g.moves().some(m => m.from === st.selected && m.to === sq)) { st.selected = sq; render(); return; }
      const from = st.selected;
      st.selected = null;
      const ok = from === q.move.from && sq === q.move.to;
      const legal = g.moves();
      const played = legal.find(m => m.from === from && m.to === sq);
      answer(ok, ok
        ? { arrow: { from, to: sq, color: '#2f9e57' }, text: `${q.san} gespeeld.` }
        : { arrow: { from: q.move.from, to: q.move.to, color: '#2f9e57' }, text: `${played ? `Jij speelde ${g.san(played, legal)}. ` : ''}De groene pijl toont ${q.san}.` });
    }
  }

  function onOption(o) {
    const q = st.round && st.round[st.i];
    if (!q || st.feedback) return;
    const ok = o === q.answer;
    const extra = { chosen: o };
    if (q.type === 'nameSquare') { extra.good = q.sq; extra.text = ok ? '' : `Het gemarkeerde veld is ${q.answer}.`; }
    else extra.text = ok ? '' : `Het goede antwoord is <b>${q.answer}</b>.`;
    answer(ok, extra);
  }

  function init() {
    if (!$('notationView')) return;
    $('ntTypes').addEventListener('click', e => {
      const b = e.target.closest('[data-type]');
      if (!b) return;
      st.type = b.dataset.type;
      st.round = null;
      st.feedback = null;
      st.game = null;
      render();
    });
    $('ntBoard').addEventListener('click', e => {
      const s = e.target.closest('[data-sq]');
      if (s) onSquare(Number(s.dataset.sq));
    });
    $('ntPanel').addEventListener('click', e => {
      if (e.target.closest('#ntStart')) startRound();
      else if (e.target.closest('#ntNext')) next();
      else { const o = e.target.closest('[data-opt]'); if (o) onOption(o.dataset.opt); }
    });
    $('ntFlip').addEventListener('click', () => { st.flipped = !st.flipped; render(); });
    $('ntCoords').addEventListener('change', render);
    document.addEventListener('keydown', e => {
      if ($('notationView').hidden || e.target.closest('input, textarea, select')) return;
      const q = st.round && st.round[st.i];
      if (e.key === 'Enter' && st.feedback && $('ntNext')) { e.preventDefault(); next(); }
      else if (q && q.options && !st.feedback && /^[1-4]$/.test(e.key)) onOption(q.options[Number(e.key) - 1]);
    });
    render();
  }

  root.Notation = { init, render, loadScores };
})(typeof window !== 'undefined' ? window : globalThis);
