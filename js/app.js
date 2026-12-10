/* Interface: bord, invoer, coachpaneel en spelverloop. */
(function () {
  'use strict';

  const { sqName, colorOf, typeOf, opp, sameMove } = Chess.util;
  const FILL = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  const LINE = { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' };
  const NAME = Coach.NAME;
  const $ = id => document.getElementById(id);

  const boardEl = $('board');
  const arrowsEl = $('arrows');

  const state = {
    game: null,
    playerColor: 'w',
    level: 2,
    flipped: false,
    selected: null,
    entries: [],         // { by: 'user'|'engine', san, move, fb }
    keys: [],
    lastMove: null,
    arrows: [],
    busy: false,
    awaiting: false,     // wacht op keuze na een fout
    result: null,
    evalWhite: 0,
    hintStage: 0,
    hintMove: null,
    hintUsed: false,
    shownEntry: -1,
    gen: 0,
    mode: { type: 'free' }, // of { type: 'roadmap', idx }
    aids: 0,                // gebruikte hints en teruggenomen zetten
    blind: false,           // wedstrijdpartij: feedback pas na de partij
    view: null,             // nabespreking: { game, lastMove, arrows } in plaats van de echte stelling
    endHTML: '',            // eindverslag, om na de nabespreking terug te zetten
    opts: { legal: true, pause: true, eval: true, arrows: true, blind: false },
  };

  // ------------------------------------------------------------ helpers

  // Stukken: eigen geometrische SVG-symbolen uit de sprite in index.html.
  function pieceSVG(t, color, cls) {
    return `<svg class="${cls} ${color}" viewBox="0 0 45 45" aria-hidden="true"><use href="#p-${t}"/></svg>`;
  }
  function pieceHTML(p) { return pieceSVG(typeOf(p), colorOf(p), 'pc'); }
  const GLYPH_TYPE = {};
  for (const t in FILL) { GLYPH_TYPE[FILL[t]] = t; GLYPH_TYPE[LINE[t]] = t; }

  function displayToSq(row, col) {
    return state.flipped ? (7 - row) * 8 + (7 - col) : row * 8 + col;
  }
  function sqToDisplay(sq) {
    const r = sq >> 3, f = sq & 7;
    return state.flipped ? { row: 7 - r, col: 7 - f } : { row: r, col: f };
  }
  function squareAt(x, y) {
    const rect = boardEl.getBoundingClientRect();
    const col = Math.floor((x - rect.left) / (rect.width / 8));
    const row = Math.floor((y - rect.top) / (rect.height / 8));
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return displayToSq(row, col);
  }

  function legalMoves() { return state.game.moves(); }
  function movesBetween(from, to) { return legalMoves().filter(m => m.from === from && m.to === to); }

  function canInteract() {
    return !state.busy && !state.awaiting && !state.result && $('promo').hidden &&
      state.game.turn === state.playerColor;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const toLegal = (g, m) => (m ? g.moves().find(x => sameMove(x, m)) || null : null);
  function curGame() { return state.view ? state.view.game : state.game; }
  function hiddenCoach() { return state.blind && !state.result; }
  function levelName() { return Engine.LEVELS[state.level].name; }
  function roadmapOpp() { return state.mode.type === 'roadmap' ? Roadmap.OPPONENTS[state.mode.idx] : null; }
  function opponentLabel() {
    if (state.mode.type === 'puzzle') return 'Tegenstander';
    const o = roadmapOpp();
    return o ? `${o.name} (≈ ${o.rating})` : `Computer (${levelName()})`;
  }
  function engineConfig() { const o = roadmapOpp(); return o ? o.cfg : state.level; }
  const TIERS = Roadmap.TIERS;
  function avatarHTML(i) {
    const o = Roadmap.OPPONENTS[i];
    const tier = Roadmap.tierOf(i);
    return `<span class="rm-avatar t${tier}">${pieceSVG(GLYPH_TYPE[o.glyph] || 'p', 'b', 'av')}<span class="lvl">${i + 1}</span></span>`;
  }

  // ------------------------------------------------------------ render

  let lastLanded = '';
  function render() {
    const g = curGame();
    const V = state.view;
    const lastMove = V ? V.lastMove : state.lastMove;
    document.body.classList.toggle('blind-mode', hiddenCoach());
    document.body.classList.toggle('review-mode', !!V);
    const targets = new Set();
    if (state.selected != null && state.opts.legal) {
      for (const m of legalMoves()) if (m.from === state.selected) targets.add(m.to);
    }
    const checkSq = g.inCheck() ? g.kings[g.turn] : -1;
    const lmKey = state.lastMove && !V ? `${state.keys.length}:${state.lastMove.from}-${state.lastMove.to}` : '';
    const landSq = lmKey && lmKey !== lastLanded ? state.lastMove.to : -1;
    lastLanded = lmKey;
    let html = '';
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sq = displayToSq(row, col);
        const light = ((sq >> 3) + (sq & 7)) % 2 === 0;
        const cls = ['sq', light ? 'light' : 'dark'];
        if (lastMove && (lastMove.from === sq || lastMove.to === sq)) cls.push('last');
        if (state.selected === sq) cls.push('sel');
        if (state.hintStage === 1 && state.hintMove && state.hintMove.from === sq) cls.push('hint');
        if (sq === checkSq) cls.push('check');
        const p = g.board[sq];
        let inner = p ? pieceHTML(p) : '';
        if (sq === landSq && p) inner = inner.replace('class="pc ', 'class="pc land ');
        if (targets.has(sq)) inner += (p || (g.ep === sq && g.board[state.selected] && typeOf(g.board[state.selected]) === 'p')) ? '<span class="ring"></span>' : '<span class="dot"></span>';
        if (col === 0) inner += `<span class="coord rank">${8 - (sq >> 3)}</span>`;
        if (row === 7) inner += `<span class="coord file">${'abcdefgh'[sq & 7]}</span>`;
        html += `<div class="${cls.join(' ')}" data-sq="${sq}">${inner}</div>`;
      }
    }
    boardEl.innerHTML = html;
    renderArrows();
    renderTags();
    renderEval();
    renderMoveList();
    renderButtons();
    const o = roadmapOpp();
    $('optLevel').disabled = !!o || state.mode.type === 'puzzle';
    $('levelNote').textContent = o
      ? `Je speelt de roadmap tegen ${o.name}. Vrij spelen op eigen niveau kan via Roadmap.`
      : 'Kleur wordt toegepast bij een nieuwe partij.';
    saveGame();
  }

  function renderArrows() {
    const list = state.view ? state.view.arrows : state.opts.arrows ? state.arrows : state.arrows.filter(a => a.always);
    let svg = '';
    for (const a of list) {
      const A = sqToDisplay(a.from), B = sqToDisplay(a.to);
      const x1 = A.col + 0.5, y1 = A.row + 0.5, x2 = B.col + 0.5, y2 = B.row + 0.5;
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
      const ux = dx / len, uy = dy / len, px = -uy, py = ux;
      const tipX = x2 - ux * 0.08, tipY = y2 - uy * 0.08;
      const baseX = tipX - ux * 0.38, baseY = tipY - uy * 0.38;
      const w = 0.22;
      svg += `<g opacity="0.82" fill="${a.color}" stroke="${a.color}">
        <line x1="${x1 + ux * 0.18}" y1="${y1 + uy * 0.18}" x2="${baseX}" y2="${baseY}" stroke-width="0.16" stroke-linecap="round"/>
        <polygon points="${tipX},${tipY} ${baseX + px * w},${baseY + py * w} ${baseX - px * w},${baseY - py * w}" stroke="none"/>
      </g>`;
    }
    arrowsEl.innerHTML = svg;
  }

  function capturedFor(color) {
    // stukken van `color` die geslagen zijn
    const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const cnt = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    for (const p of curGame().board) if (p && colorOf(p) === color && typeOf(p) !== 'k') cnt[typeOf(p)]++;
    const out = [];
    let value = 0;
    const V = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    for (const t of ['q', 'r', 'b', 'n', 'p']) {
      const missing = Math.max(0, start[t] - cnt[t]);
      for (let i = 0; i < missing; i++) out.push(pieceSVG(t, color, 'cap'));
      value += cnt[t] * V[t];
    }
    return { glyphs: out.join(''), value };
  }

  function renderTags() {
    const me = state.playerColor, them = opp(me);
    const mine = capturedFor(them), theirs = capturedFor(me); // wat ik geslagen heb = stukken van de ander die weg zijn
    const myVal = capturedFor(me).value, theirVal = capturedFor(them).value;
    const diff = myVal - theirVal;
    const tag = (color, name, caps, adv) => `<span class="dotc ${color}"></span><span class="name">${name}</span><span class="caps">${caps}</span>${adv > 0 ? `<span class="adv">+${adv}</span>` : ''}`;
    const top = $('tagTop'), bottom = $('tagBottom');
    const meHTML = tag(me, 'Jij', mine.glyphs, diff);
    const themHTML = tag(them, opponentLabel(), theirs.glyphs, -diff);
    const meOnBottom = (me === 'w') !== state.flipped;
    top.innerHTML = meOnBottom ? themHTML : meHTML;
    bottom.innerHTML = meOnBottom ? meHTML : themHTML;
    const turnIsMe = state.game.turn === me && !state.result;
    top.classList.toggle('turn', !state.result && (meOnBottom ? !turnIsMe : turnIsMe));
    bottom.classList.toggle('turn', !state.result && (meOnBottom ? turnIsMe : !turnIsMe));
  }

  function renderEval() {
    const bar = $('evalbar');
    bar.classList.toggle('hidden', !state.opts.eval || state.mode.type === 'puzzle' || hiddenCoach());
    bar.classList.toggle('flipped', state.flipped);
    const s = state.evalWhite;
    const pct = Coach.winProb(s) * 100;
    $('evalfill').style.height = Math.max(3, Math.min(97, pct)) + '%';
    $('evaltext').textContent = Coach.fmtEval(s).replace('−', '-');
    bar.classList.toggle('black-better', s < 0);
  }

  function renderMoveList() {
    const el = $('moveList');
    if (!state.entries.length) { el.innerHTML = '<div class="empty">Nog geen zetten gespeeld.</div>'; return; }
    // Begint de stelling met zwart aan zet (puzzels), dan blijft het eerste witte vakje leeg.
    const start = new Chess(state.startFen || Chess.START_FEN);
    const off = start.turn === 'b' ? 1 : 0;
    let html = '';
    for (let j = 0; j < state.entries.length + off; j += 2) {
      html += `<div class="mrow"><span class="num">${start.fullmove + j / 2}.</span>${cell(j - off)}${cell(j + 1 - off)}</div>`;
    }
    el.innerHTML = html;
    const act = state.view && el.querySelector('.mv.active');
    if (act) el.scrollTop = act.offsetTop - el.offsetTop - el.clientHeight / 2;
    else el.scrollTop = el.scrollHeight;

    function cell(i) {
      const e = i >= 0 ? state.entries[i] : null;
      if (!e) return '<span></span>';
      const fb = hiddenCoach() ? null : e.fb;
      const icon = fb ? `<span class="ic" style="--c:${fb.color}" title="${fb.label}">${fb.icon}</span>` : '';
      const cls = ['mv', e.by === 'user' && fb ? 'user' : '', i === state.shownEntry ? 'active' : ''].join(' ');
      return `<span><span class="${cls}" data-i="${i}">${Coach.fmtSan(e.san)}${icon}</span></span>`;
    }
  }

  function renderButtons() {
    const userTurn = canInteract();
    $('btnHint').disabled = !userTurn;
    $('btnUndo').disabled = state.busy || !state.entries.some(e => e.by === 'user');
  }

  // ------------------------------------------------------------ coach-paneel

  function setStatus(text, spinning) {
    $('coachStatus').innerHTML = (spinning ? '<span class="spinner"></span>' : '') + text;
  }

  function setActions(buttons) {
    const el = $('coachActions');
    el.innerHTML = '';
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (b.cls || '');
      btn.textContent = b.text;
      btn.disabled = !!b.disabled;
      btn.addEventListener('click', b.onClick);
      el.appendChild(btn);
    }
  }

  function feedbackHTML(e) {
    const fb = e.fb;
    let html = `<div class="fb-badge" style="--c:${fb.color}"><span class="fb-icon">${fb.icon}</span>${fb.label}<span class="fb-move">${moveLabel(e)}</span></div>`;
    html += `<p class="fb-headline">${fb.headline}</p>`;
    if (fb.details.length) html += `<ul class="fb-details">${fb.details.map(d => `<li>${d}</li>`).join('')}</ul>`;
    for (const t of fb.tips) html += `<div class="tip ${t.kind}">${t.text}</div>`;
    if (!fb.gameOver) html += `<div class="fb-eval">Stelling na je zet: <b>${fb.evalText}</b> — ${fb.evalWords}.</div>`;
    return html;
  }

  function moveLabel(e) {
    const idx = state.entries.indexOf(e);
    const n = Math.floor(idx / 2) + 1;
    return `${n}.${idx % 2 ? '..' : ''} ${Coach.fmtSan(e.san)}`;
  }

  function showFeedback(e, extra) {
    state.shownEntry = state.entries.indexOf(e);
    $('feedback').innerHTML = feedbackHTML(e) + (extra || '');
  }

  function showWelcome() {
    const kleur = state.playerColor === 'w' ? 'wit' : 'zwart';
    const o = roadmapOpp();
    if (o) {
      $('feedback').innerHTML = `
        <div class="vs-card">${avatarHTML(state.mode.idx)}<div><p class="fb-headline" style="margin:0">${o.name}</p><div class="note" style="margin:0">Roadmap · niveau ${state.mode.idx + 1} van ${Roadmap.OPPONENTS.length} · ≈ ${o.rating} · jij speelt ${kleur}</div></div></div>
        <p>${o.about}</p>
        <div class="tip info"><b>Leerdoel:</b> ${o.goal}</div>
        ${state.blind
          ? '<div class="tip warn"><b>Wedstrijdpartij.</b> Geen uitleg, hints of terugnemen tijdens de partij. Na afloop bespreekt de coach al je zetten. Alleen zo haal je ★★★.</div>'
          : '<p class="note">Win om de volgende tegenstander vrij te spelen. Na elke zet krijg je uitleg van de coach. ★★★ haal je alleen in een wedstrijdpartij.</p>'}`;
      setActions(state.blind || state.entries.length ? [] : [{ text: 'Speel als wedstrijd', onClick: () => { setFeedbackMode(true); startRoadmap(state.mode.idx); } }]);
      return;
    }
    if (state.blind) {
      $('feedback').innerHTML = `
        <p class="fb-headline">Wedstrijdpartij. Jij speelt met ${kleur}.</p>
        <p>De coach kijkt stil mee. Je krijgt geen uitleg, hints of pijlen tijdens de partij en je kunt geen zetten terugnemen.</p>
        <div class="tip info">Na afloop krijg je de volledige nabespreking: elke zet beoordeeld, met de belangrijkste momenten op het bord.</div>`;
      setActions([]);
      return;
    }
    $('feedback').innerHTML = `
      <p class="fb-headline">Welkom! Jij speelt met ${kleur}.</p>
      <p>Doe een zet door een stuk te slepen of door erop te klikken. Na elke zet vertel ik je hoe goed die was en <i>waarom</i>.</p>
      <div class="tip info">${state.playerColor === 'w'
        ? 'Een goed begin: zet een pion naar het centrum, zoals <b class="san">e4</b> of <b class="san">d4</b>.'
        : 'Bezet zelf ook het centrum, bijvoorbeeld met <b class="san">e5</b> of <b class="san">d5</b>, en ontwikkel je paarden en lopers.'}</div>
      <div class="tip info">Vast? Klik op <b>Hint</b>. Een fout gemaakt? Je mag het opnieuw proberen.</div>`;
    setActions([]);
  }

  // ------------------------------------------------------------ spelverloop

  function newGame(mode) {
    state.gen++;
    Brain.cancel();
    leavePuzzle();
    if (mode && mode.type) state.mode = mode;
    state.aids = 0;
    state.blind = !!state.opts.blind;
    state.gameId = Date.now().toString(36);
    state.view = null;
    state.endHTML = '';
    const c = $('optColor').value;
    state.playerColor = c === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : c;
    state.flipped = state.playerColor === 'b';
    state.game = new Chess();
    state.startFen = Chess.START_FEN;
    state.entries = [];
    state.keys = [state.game.key()];
    state.lastMove = null;
    state.selected = null;
    state.arrows = [];
    state.busy = false;
    state.awaiting = false;
    state.result = null;
    state.evalWhite = 0;
    state.hintStage = 0;
    state.hintMove = null;
    state.hintUsed = false;
    state.shownEntry = -1;
    $('promo').hidden = true;
    showWelcome();
    render();
    if (state.game.turn !== state.playerColor) engineTurn();
    else setStatus('Jij bent aan zet.');
  }

  function gameResult() {
    const g = state.game;
    if (!g.moves().length) return g.inCheck() ? { type: 'mate', winner: opp(g.turn) } : { type: 'stalemate' };
    if (g.halfmove >= 100) return { type: 'fifty' };
    if (g.insufficient()) return { type: 'insufficient' };
    const k = state.keys[state.keys.length - 1];
    if (state.keys.filter(x => x === k).length >= 3) return { type: 'repetition' };
    return null;
  }

  function finishGame(res) {
    state.result = res;
    let title, text;
    if (res.type === 'mate') {
      const won = res.winner === state.playerColor;
      title = won ? 'Gewonnen met schaakmat!' : 'Schaakmat — de computer wint.';
      text = won ? 'Geweldig gedaan!' : 'Niet getreurd: bekijk je zetten met een rood of oranje icoon in de zettenlijst en leer ervan.';
    } else {
      title = '½–½ Remise';
      text = {
        stalemate: 'Pat: wie aan zet is heeft geen legale zet, maar staat niet schaak.',
        fifty: '50 zetten zonder slagen of pionzet.',
        insufficient: 'Niemand heeft genoeg materiaal over om mat te zetten.',
        repetition: 'Dezelfde stelling kwam drie keer voor.',
      }[res.type];
    }
    const fbs = state.entries.filter(e => e.by === 'user' && e.fb).map(e => e.fb);
    const sum = Coach.summarize(fbs);
    const rows = ['best', 'excellent', 'good', 'forced', 'miss', 'inaccuracy', 'mistake', 'blunder']
      .filter(k => sum.counts[k])
      .map(k => `<tr><td><span class="ic" style="--c:${Coach.CLASSES[k].color}">${Coach.CLASSES[k].icon}</span> ${Coach.CLASSES[k].label}</td><td>${sum.counts[k]}</td></tr>`).join('');
    let rmHTML = '';
    let starsWon = 0;
    const o = roadmapOpp();
    if (o) {
      const won = res.type === 'mate' && res.winner === state.playerColor;
      if (won) {
        const stars = Roadmap.starsFor(sum.accuracy, state.aids > 0, state.blind);
        const r = Roadmap.recordWin(state.mode.idx, stars);
        starsWon = stars;
        state.roadmapResult = r;
        const next = Roadmap.OPPONENTS[state.mode.idx + 1];
        rmHTML = `<div class="tip good"><span class="stars">${starsHTML(stars)}</span><br>Je hebt <b>${o.name}</b> verslagen!${
          next ? (r.unlockedNext ? ` Nieuwe tegenstander vrijgespeeld: <b>${next.name}</b>.` : '') : ' Je hebt de hele roadmap uitgespeeld!'}${
          stars < 3 ? `<br><span class="note">${stars === 1 ? 'Meer sterren? Speel nauwkeuriger (70% voor ★★).' : 'Voor ★★★: win een wedstrijdpartij (feedback na de partij) met minstens 85% nauwkeurigheid.'}</span>` : ''}</div>`;
      } else {
        rmHTML = `<div class="tip warn">Nog niet gelukt tegen <b>${o.name}</b>. Probeer het opnieuw — denk aan het leerdoel: ${o.goal}</div>`;
      }
    }
    const html = `<div class="opp-move">
        <p class="fb-headline">${title}</p><p>${text}</p>${rmHTML}
        ${sum.moves ? `<div class="summary"><div>Jouw nauwkeurigheid</div><div class="acc">${sum.accuracy.toFixed(0)}%</div><table>${rows}</table></div>` : ''}
        ${keyMomentsHTML()}
        <p class="note">Klik op een van jouw zetten in de lijst om die zet op het bord na te bespreken.</p>
      </div>`;
    $('feedback').insertAdjacentHTML('beforeend', html);
    state.endHTML = $('feedback').innerHTML;
    recordGame(res, sum, starsWon);
    setStatus('Partij afgelopen.');
    setEndActions();
    render();
  }

  function setEndActions() {
    const o = roadmapOpp();
    if (!o) { setActions([{ text: 'Nieuwe partij', cls: 'primary', onClick: () => newGame() }]); return; }
    const i = state.mode.idx;
    const won = state.result && state.result.type === 'mate' && state.result.winner === state.playerColor;
    const acts = [];
    if (won && i + 1 < Roadmap.OPPONENTS.length) {
      acts.push({ text: `Volgende: ${Roadmap.OPPONENTS[i + 1].name} ▶`, cls: 'primary', onClick: () => startRoadmap(i + 1) });
      acts.push({ text: 'Nog eens', onClick: () => startRoadmap(i) });
    } else {
      acts.push({ text: won ? 'Nog eens' : 'Probeer opnieuw', cls: 'primary', onClick: () => startRoadmap(i) });
    }
    acts.push({ text: 'Naar roadmap', onClick: () => showView('roadmap') });
    setActions(acts);
  }

  function doUserMove(m) {
    if (state.mode.type === 'puzzle') { puzzleMove(m); return; }
    const g = state.game;
    const before = g.clone();
    const prevUser = [...state.entries].reverse().find(e => e.by === 'user');
    const san = g.san(m);
    g.make(m);
    state.keys.push(g.key());
    const entry = { by: 'user', san, move: m, fb: null, hint: state.hintUsed };
    state.entries.push(entry);
    state.selected = null;
    state.lastMove = m;
    state.arrows = [];
    state.hintStage = 0;
    state.hintMove = null;
    state.hintUsed = false;
    analyzeUserMove(entry, before, prevUser && prevUser.move);
  }

  /** Laat de coach de (laatste) zet van de speler beoordelen en ga daarna verder. */
  function analyzeUserMove(entry, before, prevUserMove) {
    const m = entry.move;
    state.busy = true;
    render();
    setStatus(state.blind ? 'De computer denkt na…' : 'Coach bekijkt je zet…', true);
    const gen = state.gen;
    Brain.run('analyze', before.fen(), m, { prevUserMove, hintUsed: entry.hint }).then(fb => {
      if (gen !== state.gen) return;
      entry.fb = fb;
      if (state.blind) {
        // Wedstrijd: beoordeling bewaren voor de nabespreking, niets laten zien.
        state.evalWhite = fb.whiteScore;
        state.busy = false;
        $('feedback').innerHTML = `<p class="fb-headline">Wedstrijdpartij</p><p>Jij speelde <b class="san">${Coach.fmtSan(entry.san)}</b>. De coach bespreekt je zetten na afloop.</p>`;
        const res = gameResult();
        if (res) { finishGame(res); return; }
        render();
        engineTurn();
        return;
      }
      state.evalWhite = fb.whiteScore;
      if (!['best', 'forced'].includes(fb.cls) && fb.bestMove && !sameMove(fb.bestMove, m) && fb.cls !== 'excellent') {
        state.arrows.push({ from: fb.bestMove.from, to: fb.bestMove.to, color: '#2f9e57' });
      }
      if (['mistake', 'blunder'].includes(fb.cls) && fb.replyMove) {
        state.arrows.push({ from: fb.replyMove.from, to: fb.replyMove.to, color: '#d23c3c' });
      }
      state.busy = false;
      showFeedback(entry);
      const res = gameResult();
      if (res) { finishGame(res); return; }
      if (state.opts.pause && ['mistake', 'blunder', 'miss'].includes(fb.cls)) {
        state.awaiting = true;
        setStatus('Wil je het opnieuw proberen?');
        setActions([
          { text: '↩ Probeer opnieuw', cls: 'primary', onClick: retry },
          { text: 'Doorgaan ▶', onClick: continueGame },
        ]);
        render();
      } else {
        render();
        engineTurn();
      }
    }, err => { if (gen === state.gen) brainError(err); });
  }

  function brainError(err) {
    console.error(err);
    state.busy = false;
    setStatus('Er ging iets mis bij het rekenen. Probeer een nieuwe partij.');
    render();
  }

  function retry() {
    if (!state.awaiting) return;
    state.aids++;
    const e = state.entries.pop();
    state.game.unmake();
    state.keys.pop();
    state.awaiting = false;
    state.arrows = [];
    const prev = state.entries[state.entries.length - 1];
    state.lastMove = prev ? prev.move : null;
    state.shownEntry = -1;
    // evaluatie terug naar de stelling vóór de zet
    if (e.fb) state.evalWhite = state.playerColor === 'w' ? e.fb.bestScore : -e.fb.bestScore;
    $('feedback').innerHTML = `<p class="fb-headline">Probeer het nog eens!</p><div class="tip info">${e.fb ? e.fb.retryHint : ''}</div>`;
    setActions([]);
    setStatus('Jij bent aan zet.');
    render();
  }

  function continueGame() {
    if (!state.awaiting) return;
    state.awaiting = false;
    setActions([]);
    engineTurn();
  }

  function engineTurn() {
    state.busy = true;
    render();
    setStatus('De computer denkt na…', true);
    const gen = state.gen;
    const g0 = state.game;
    Promise.all([Brain.run('choose', g0.fen(), engineConfig(), state.keys.slice()), sleep(350)]).then(([choice]) => {
      if (gen !== state.gen) return;
      const g = state.game;
      const m = toLegal(g, choice);
      if (!m) { state.busy = false; render(); return; }
      const san = g.san(m);
      g.make(m);
      state.keys.push(g.key());
      state.entries.push({ by: 'engine', san, move: m, fb: null });
      state.lastMove = m;
      state.busy = false;
      // pijlen van de vorige analyse blijven niet staan na de zet van de computer
      state.arrows = [];
      const note = `<div class="opp-move">De computer speelde <b class="san">${Coach.fmtSan(san)}</b>${g.inCheck() ? ' — je staat <b>schaak</b>!' : '.'}</div>`;
      $('feedback').insertAdjacentHTML('beforeend', note);
      const res = gameResult();
      if (res) { finishGame(res); return; }
      setStatus('Jij bent aan zet.');
      render();
    }, err => { if (gen === state.gen) brainError(err); });
  }

  function undoMove() {
    if (state.busy) return;
    if (state.awaiting) { retry(); return; }
    if (!state.entries.some(e => e.by === 'user')) return;
    state.gen++;
    Brain.cancel();
    state.aids++;
    while (state.entries.length) {
      const e = state.entries.pop();
      state.game.unmake();
      state.keys.pop();
      if (e.by === 'user') {
        if (e.fb) state.evalWhite = state.playerColor === 'w' ? e.fb.bestScore : -e.fb.bestScore;
        break;
      }
    }
    const prev = state.entries[state.entries.length - 1];
    state.lastMove = prev ? prev.move : null;
    state.result = null;
    state.view = null;
    state.arrows = [];
    state.selected = null;
    state.hintStage = 0;
    state.shownEntry = -1;
    $('feedback').innerHTML = '<p class="fb-headline">Zet teruggenomen.</p><p>Probeer een andere zet.</p>';
    setActions([]);
    setStatus('Jij bent aan zet.');
    render();
  }

  function hint() {
    if (!canInteract()) return;
    if (state.mode.type === 'puzzle') { puzzleHint(); return; }
    const g = state.game;
    if (state.hintStage === 0) {
      state.busy = true;
      render();
      setStatus('Coach zoekt een goede zet…', true);
      const gen = state.gen;
      Brain.run('think', g.fen(), { maxDepth: 8, timeMs: 900, minDepth: 4 }).then(r => {
        if (gen !== state.gen) return;
        state.busy = false;
        const hm = r && toLegal(g, r.move);
        if (!hm) { render(); return; }
        state.hintMove = hm;
        state.hintStage = 1;
        state.hintUsed = true;
        state.aids++;
        const p = g.board[hm.from];
        $('feedback').innerHTML = `<p class="fb-headline">Hint</p><p>Kijk eens naar je <b>${NAME[typeOf(p)]}</b> op <b>${sqName(hm.from)}</b>.</p><p class="note">Klik nog een keer op Hint om de zet te zien.</p>`;
        setStatus('Jij bent aan zet.');
        render();
      }, err => { if (gen === state.gen) brainError(err); });
    } else if (state.hintStage === 1) {
      state.hintStage = 2;
      state.arrows = [{ from: state.hintMove.from, to: state.hintMove.to, color: '#3a7bd5', always: true }];
      const san = g.san(state.hintMove);
      $('feedback').innerHTML = `<p class="fb-headline">Hint</p><p>De beste zet is <b class="san">${Coach.fmtSan(san)}</b>. Probeer te begrijpen waarom!</p>`;
      render();
    }
  }

  // ------------------------------------------------------------ promotie

  function askPromotion(cands) {
    const el = $('promo');
    const color = state.game.turn;
    el.innerHTML = '';
    for (const t of ['q', 'r', 'b', 'n']) {
      const m = cands.find(x => x.promotion === t);
      if (!m) continue;
      const btn = document.createElement('button');
      btn.title = NAME[t];
      btn.innerHTML = pieceHTML(color === 'w' ? t.toUpperCase() : t);
      btn.addEventListener('click', () => { el.hidden = true; doUserMove(m); });
      el.appendChild(btn);
    }
    el.hidden = false;
  }

  function attemptMove(from, to) {
    const cands = movesBetween(from, to);
    if (!cands.length) return false;
    if (cands.length > 1) { state.selected = null; render(); askPromotion(cands); }
    else doUserMove(cands[0]);
    return true;
  }

  // ------------------------------------------------------------ invoer

  let drag = null;

  boardEl.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const sq = squareAt(e.clientX, e.clientY);
    if (sq == null || !canInteract()) return;
    const g = state.game, p = g.board[sq];
    if (state.selected != null && sq !== state.selected && movesBetween(state.selected, sq).length) {
      e.preventDefault();
      attemptMove(state.selected, sq);
      return;
    }
    if (p && colorOf(p) === g.turn) {
      e.preventDefault();
      state.selected = sq;
      render();
      const pcEl = boardEl.querySelector(`.sq[data-sq="${sq}"] .pc`);
      if (pcEl) {
        drag = { from: sq, el: pcEl, x0: e.clientX, y0: e.clientY, moved: false };
        pcEl.classList.add('dragging');
      }
    } else if (state.selected != null) {
      state.selected = null;
      render();
    }
  });

  window.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    drag.el.style.transform = `translate(${dx}px, ${dy}px) scale(1.08)`;
  });

  window.addEventListener('pointerup', e => {
    if (!drag) return;
    const d = drag;
    drag = null;
    const sq = squareAt(e.clientX, e.clientY);
    if (d.moved && sq != null && sq !== d.from && movesBetween(d.from, sq).length) {
      attemptMove(d.from, sq);
    } else {
      d.el.style.transform = '';
      d.el.classList.remove('dragging');
    }
  });

  $('moveList').addEventListener('click', e => {
    const el = e.target.closest('.mv.user');
    if (!el) return;
    const i = Number(el.dataset.i);
    const entry = state.entries[i];
    if (!entry || !entry.fb) return;
    if (state.result) { reviewEntry(i); return; }
    showFeedback(entry); renderMoveList();
  });

  // ------------------------------------------------------------ nabespreking

  const MOMENT_CLASSES = ['blunder', 'mistake', 'miss', 'inaccuracy'];

  function keyMomentsHTML() {
    const list = state.entries.map((e, i) => ({ e, i }))
      .filter(x => x.e.by === 'user' && x.e.fb && MOMENT_CLASSES.includes(x.e.fb.cls));
    if (!state.entries.some(e => e.by === 'user' && e.fb)) return '';
    const items = list.length
      ? list.map(({ e, i }) => `<button class="moment" data-review="${i}" style="--c:${e.fb.color}"><span class="ic">${e.fb.icon}</span>${moveLabel(e)}<span class="moment-label">${e.fb.label}</span></button>`).join('')
      : '<p>Geen fouten of onnauwkeurigheden. Knap gespeeld!</p>';
    const first = state.entries.findIndex(e => e.by === 'user' && e.fb);
    return `<div class="review-box"><h4>Nabespreking</h4>${list.length ? '<p class="note" style="margin:0 0 6px">De belangrijkste momenten:</p>' : ''}<div class="moments">${items}</div>
      <button class="btn" data-review="${first}">Bekijk alle zetten vanaf het begin</button></div>`;
  }

  function userIndices() {
    return state.entries.map((e, i) => (e.by === 'user' && e.fb ? i : -1)).filter(i => i >= 0);
  }

  /** Toon zet i van de speler op het bord: de stelling ervoor, de gespeelde zet en de beste zet. */
  function reviewEntry(i) {
    const e = state.entries[i];
    if (!e || !e.fb) return;
    const g = new Chess(state.startFen || Chess.START_FEN);
    for (let j = 0; j < i; j++) g.make(g.moves().find(x => sameMove(x, state.entries[j].move)));
    const arrows = [{ from: e.move.from, to: e.move.to, color: e.fb.color }];
    if (e.fb.bestMove && !sameMove(e.fb.bestMove, e.move) && !['best', 'forced'].includes(e.fb.cls)) {
      arrows.push({ from: e.fb.bestMove.from, to: e.fb.bestMove.to, color: '#2f9e57' });
    }
    state.view = { game: g, lastMove: i > 0 ? state.entries[i - 1].move : null, arrows };
    state.shownEntry = i;
    const ids = userIndices();
    const k = ids.indexOf(i);
    $('feedback').innerHTML = `<p class="note" style="margin:0 0 8px">Nabespreking · jouw zet ${k + 1} van ${ids.length}. Gekleurde pijl: jouw zet${arrows.length > 1 ? ', groene pijl: de beste zet' : ''}.</p>` + feedbackHTML(e);
    setStatus('Nabespreking');
    setActions([
      { text: 'Vorige', onClick: () => reviewEntry(ids[k - 1]), disabled: k <= 0 },
      { text: 'Volgende', cls: 'primary', onClick: () => reviewEntry(ids[k + 1]), disabled: k >= ids.length - 1 },
      { text: 'Terug naar eindstand', onClick: endReview },
    ]);
    render();
  }

  function endReview() {
    state.view = null;
    state.shownEntry = -1;
    $('feedback').innerHTML = state.endHTML;
    setStatus('Partij afgelopen.');
    setEndActions();
    render();
  }

  $('feedback').addEventListener('click', ev => {
    const b = ev.target.closest('[data-review]');
    if (b && state.result) reviewEntry(Number(b.dataset.review));
  });

  $('btnNew').addEventListener('click', () => newGame());
  $('btnHint').addEventListener('click', hint);
  $('btnUndo').addEventListener('click', undoMove);
  $('btnFlip').addEventListener('click', () => { state.flipped = !state.flipped; render(); });

  // ------------------------------------------------------------ instellingen

  const SETTINGS_KEY = 'schaakcoach-settings';
  function loadSettings() {
    try {
      const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      if (s.color) $('optColor').value = s.color;
      if (s.level) $('optLevel').value = s.level;
      for (const k of ['legal', 'pause', 'eval', 'arrows', 'blind']) if (typeof s[k] === 'boolean') state.opts[k] = s[k];
    } catch (err) { /* negeren */ }
    $('optLegal').checked = state.opts.legal;
    $('optPause').checked = state.opts.pause;
    $('optEval').checked = state.opts.eval;
    $('optArrows').checked = state.opts.arrows;
    syncFeedbackMode();
    state.level = Number($('optLevel').value);
  }
  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(Object.assign({ color: $('optColor').value, level: $('optLevel').value }, state.opts)));
    } catch (err) { /* negeren */ }
  }

  function syncFeedbackMode() {
    $('optFeedback').value = state.opts.blind ? 'after' : 'live';
    document.querySelectorAll('#rmModeSeg button').forEach(b => b.classList.toggle('active', (b.dataset.m === 'after') === state.opts.blind));
  }
  function setFeedbackMode(blind) {
    state.opts.blind = blind;
    saveSettings();
    syncFeedbackMode();
  }
  $('optFeedback').addEventListener('change', () => setFeedbackMode($('optFeedback').value === 'after'));
  document.querySelectorAll('#rmModeSeg button').forEach(b => b.addEventListener('click', () => setFeedbackMode(b.dataset.m === 'after')));

  $('optColor').addEventListener('change', saveSettings);
  $('optLevel').addEventListener('change', () => { state.level = Number($('optLevel').value); saveSettings(); render(); });
  [['optLegal', 'legal'], ['optPause', 'pause'], ['optEval', 'eval'], ['optArrows', 'arrows']].forEach(([id, key]) => {
    $(id).addEventListener('change', () => { state.opts[key] = $(id).checked; saveSettings(); render(); });
  });

  // legenda
  $('legend').innerHTML = ['best', 'excellent', 'good', 'forced', 'miss', 'inaccuracy', 'mistake', 'blunder'].map(k => {
    const c = Coach.CLASSES[k];
    return `<li><span class="ic" style="--c:${c.color}">${c.icon}</span>${c.label}</li>`;
  }).join('');

  /** Start vanuit een eigen stelling (handig om te oefenen of te testen). */
  function loadFen(fen, mode) {
    newGame(mode || { type: 'free' });
    state.gen++;
    Brain.cancel();
    state.game = new Chess(fen);
    state.startFen = fen;
    state.keys = [state.game.key()];
    state.busy = false;
    render();
    if (state.game.turn !== state.playerColor) engineTurn();
  }
  window.schaakcoach = { loadFen };

  // ------------------------------------------------------------ partij bewaren

  const GAME_KEY = 'schaakcoach-game';

  // Tijdstip van de laatste echte verandering (zet, terugnemen, nieuwe partij), voor het delen tussen apparaten.
  let lastSig = null;
  const gameSig = () => `${state.gameId}|${state.entries.map(e => e.san).join(' ')}|${state.result ? 1 : 0}`;
  const syncChanged = opts => { if (window.Sync) Sync.changed(opts); };

  function saveGame() {
    if (!state.game || state.mode.type === 'puzzle') return; // puzzels overschrijven je partij niet
    const sig = gameSig();
    if (sig !== lastSig) {
      if (lastSig !== null) { state.gameUpdatedAt = Date.now(); syncChanged(); }
      lastSig = sig;
    }
    try {
      localStorage.setItem(GAME_KEY, JSON.stringify({
        v: 1,
        startFen: state.startFen,
        playerColor: state.playerColor,
        flipped: state.flipped,
        evalWhite: state.evalWhite,
        mode: state.mode,
        aids: state.aids,
        blind: state.blind,
        gameId: state.gameId,
        updatedAt: state.gameUpdatedAt || 0,
        awaiting: state.awaiting,
        arrows: state.arrows.filter(a => !a.always),
        feedback: state.view ? state.endHTML : $('feedback').innerHTML,
        entries: state.entries.map(e => ({
          by: e.by, san: e.san, hint: !!e.hint, fb: e.fb,
          move: { from: e.move.from, to: e.move.to, promotion: e.move.promotion || '' },
        })),
      }));
    } catch (err) { /* opslag vol of uitgeschakeld: negeren */ }
  }

  /** Zet de bewaarde partij terug. Geeft false als er niets (bruikbaars) bewaard is. */
  function restoreGame() {
    let data;
    try { data = JSON.parse(localStorage.getItem(GAME_KEY) || 'null'); } catch (err) { return false; }
    if (!data || data.v !== 1 || !Array.isArray(data.entries)) return false;

    const game = new Chess(data.startFen || Chess.START_FEN);
    const keys = [game.key()];
    const entries = [];
    let before = null;
    for (const e of data.entries) {
      const m = game.moves().find(x => sameMove(x, e.move));
      if (!m) return false; // beschadigde opslag: begin opnieuw
      before = game.clone();
      game.make(m);
      keys.push(game.key());
      entries.push({ by: e.by, san: e.san, move: m, fb: e.fb || null, hint: e.hint });
    }

    state.gen++;
    Brain.cancel();
    leavePuzzle();
    Object.assign(state, {
      game, keys, entries,
      startFen: data.startFen || Chess.START_FEN,
      playerColor: data.playerColor === 'b' ? 'b' : 'w',
      // roadmap-partij alleen hervatten als het om dezelfde tegenstander gaat (de ladder kan veranderd zijn)
      mode: (data.mode && data.mode.type === 'roadmap' && Roadmap.OPPONENTS[data.mode.idx] && Roadmap.OPPONENTS[data.mode.idx].id === data.mode.id)
        ? { type: 'roadmap', idx: data.mode.idx, id: data.mode.id } : { type: 'free' },
      aids: Number(data.aids) || 0,
      blind: !!data.blind, view: null, endHTML: '', gameId: data.gameId || Date.now().toString(36),
      gameUpdatedAt: Number(data.updatedAt) || 0,
      flipped: !!data.flipped,
      evalWhite: Number(data.evalWhite) || 0,
      arrows: Array.isArray(data.arrows) ? data.arrows : [],
      lastMove: entries.length ? entries[entries.length - 1].move : null,
      selected: null, busy: false, awaiting: false, result: null,
      hintStage: 0, hintMove: null, hintUsed: false, shownEntry: -1,
    });
    $('promo').hidden = true;
    $('feedback').innerHTML = data.feedback || '';
    setActions([]);
    lastSig = gameSig();

    const last = entries[entries.length - 1];
    const res = gameResult();
    if (last && last.by === 'user' && !last.fb) {
      // Pagina gesloten terwijl de coach nog keek: beoordeel de zet alsnog.
      const prevUser = [...entries].slice(0, -1).reverse().find(e => e.by === 'user');
      analyzeUserMove(last, before, prevUser && prevUser.move);
    } else if (res) {
      state.result = res;
      state.endHTML = $('feedback').innerHTML;
      setStatus('Partij afgelopen.');
      setEndActions();
      render();
    } else if (data.awaiting && last && last.by === 'user') {
      state.awaiting = true;
      setStatus('Wil je het opnieuw proberen?');
      setActions([
        { text: '↩ Probeer opnieuw', cls: 'primary', onClick: retry },
        { text: 'Doorgaan ▶', onClick: continueGame },
      ]);
      render();
    } else if (game.turn !== state.playerColor) {
      render();
      engineTurn();
    } else {
      setStatus('Partij hervat — jij bent aan zet.');
      render();
    }
    return true;
  }

  // ------------------------------------------------------------ roadmap-weergave

  function starsHTML(n) {
    return [1, 2, 3].map(k => k <= n ? '★' : '<span class="off">★</span>').join('');
  }

  function renderRoadmap() {
    const prog = Roadmap.load();
    const ops = Roadmap.OPPONENTS;
    const beaten = ops.filter(o => prog[o.id] >= 1).length;
    const cur = Roadmap.currentIndex(prog);
    $('rmCount').textContent = `${beaten} van ${ops.length} verslagen`;
    $('rmBarFill').style.width = (beaten / ops.length * 100) + '%';
    $('rmPath').innerHTML = ops.map((o, i) => {
      const unlocked = Roadmap.isUnlocked(prog, i);
      const stars = prog[o.id] || 0;
      const cls = stars >= 1 ? 'beaten' : (i === cur && unlocked ? 'current' : (unlocked ? '' : 'locked'));
      const playing = state.mode.type === 'roadmap' && state.mode.idx === i && !state.result && state.entries.length;
      const btn = !unlocked
        ? `<span class="rm-lock"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="7" width="11" height="8" rx="1"/><path d="M5 7V5a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="2"/></svg>Versla eerst ${ops[i - 1].name}</span>`
        : `<button class="btn ${cls === 'current' || playing ? 'primary' : ''}" data-play="${i}">${playing ? 'Verder spelen' : stars ? 'Nog eens' : 'Speel'}</button>`;
      const T = Roadmap.tierOf(i);
      const head = (i === 0 || (T > 0 && TIERS[T - 1].last === i - 1))
        ? `<li class="rm-tier t${T}"><span class="rm-tier-mark" aria-hidden="true"></span><span><b>${TIERS[T].name}</b> ${TIERS[T].sub}</span></li>` : '';
      return `${head}<li class="rm-node ${cls}">
        ${avatarHTML(i)}
        <div class="rm-card">
          <h2>${o.name} <span class="rm-rating" title="Geschatte speelsterkte">≈ ${o.rating}</span></h2>
          <div class="rm-side"><span class="stars">${starsHTML(stars)}</span>${btn}</div>
          <p>${o.about}</p>
          <p class="rm-goal"><b>Leerdoel:</b> ${o.goal}</p>
        </div>
      </li>`;
    }).join('');
  }

  function startRoadmap(i) {
    showView('play');
    newGame({ type: 'roadmap', idx: i, id: Roadmap.OPPONENTS[i].id });
  }

  const HASH = { play: '', roadmap: '#roadmap', puzzles: '#puzzels', notation: '#notatie', stats: '#statistiek' };
  function showView(v) {
    $('roadmapView').hidden = v !== 'roadmap';
    $('puzzlesView').hidden = v !== 'puzzles';
    $('statsView').hidden = v !== 'stats';
    $('notationView').hidden = v !== 'notation';
    if (v === 'notation' && window.Notation) Notation.render();
    $('playView').hidden = v !== 'play';
    if (v === 'stats') renderStats();
    try { history.replaceState(null, '', location.pathname + (HASH[v] || '')); } catch (err) { /* negeren */ }
    const tab = v === 'play' && state.mode.type === 'puzzle' ? 'puzzles' : v;
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === tab));
    if (v === 'roadmap') renderRoadmap();
    if (v === 'puzzles') renderPuzzles();
    window.scrollTo(0, 0);
  }

  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    const v = t.dataset.view;
    if (v === 'play' && state.mode.type === 'puzzle') {
      // terug naar je eigen partij
      if (!restoreGame()) newGame({ type: 'free' });
    }
    showView(v);
  }));

  $('rmPath').addEventListener('click', e => {
    const b = e.target.closest('[data-play]');
    if (!b) return;
    const i = Number(b.dataset.play);
    const playing = state.mode.type === 'roadmap' && state.mode.idx === i && !state.result && state.entries.length;
    if (playing) showView('play');
    else startRoadmap(i);
  });

  $('btnFree').addEventListener('click', () => { showView('play'); newGame({ type: 'free' }); });

  let resetArmed = null;
  $('btnResetProgress').addEventListener('click', () => {
    const b = $('btnResetProgress');
    if (!resetArmed) {
      b.textContent = 'Zeker weten? Klik nogmaals';
      b.classList.add('danger');
      resetArmed = setTimeout(() => { resetArmed = null; b.textContent = 'Voortgang wissen'; b.classList.remove('danger'); }, 4000);
      return;
    }
    clearTimeout(resetArmed);
    resetArmed = null;
    b.textContent = 'Voortgang wissen';
    b.classList.remove('danger');
    Roadmap.reset();
    syncChanged({ roadmapReset: true, now: true });
    renderRoadmap();
  });

  // ------------------------------------------------------------ puzzels

  const PUZ = window.PUZZLES || [];
  const THEMES = {
    mate1: { label: 'Mat in 1', goal: 'Zet de koning in één zet mat.' },
    mate2: { label: 'Mat in 2', goal: 'Geef mat in twee zetten. Zoek een zet die de tegenstander geen keus laat, vaak een schaak.' },
    mate3: { label: 'Mat in 3', goal: 'Geef mat in drie zetten. Begin met de meest dwingende zetten: schaakjes.' },
    fork: { label: 'Vork', goal: 'Val met één stuk twee stukken tegelijk aan. De tegenstander kan er maar één redden.' },
    pin: { label: 'Penning', goal: 'Val een stuk aan dat niet weg kan, omdat er een waardevoller stuk achter staat.' },
    skewer: { label: 'Spies', goal: 'Val een waardevol stuk aan. Als het wegloopt, win je het stuk dat erachter staat.' },
    discovered: { label: 'Aftrekaanval', goal: 'Zet een stuk opzij, zodat een stuk erachter ineens aanvalt. Zo dreig je twee dingen tegelijk.' },
    hanging: { label: 'Hangend stuk', goal: 'Er staat een stuk van de tegenstander niet (goed) gedekt. Pak het!' },
    promotion: { label: 'Promotie', goal: 'Breng een pion naar de laatste rij en maak er een dame van.' },
    material: { label: 'Materiaal winnen', goal: 'Vind de combinatie die materiaal wint. Kijk eerst naar schaakjes en slagzetten.' },
  };
  const THEME_ORDER = ['mate1', 'mate2', 'mate3', 'hanging', 'fork', 'pin', 'skewer', 'discovered', 'promotion', 'material'];
  const LEVELS_PZ = { 1: 'Makkelijk', 2: 'Gemiddeld', 3: 'Moeilijk' };
  const PZ_KEY = 'schaakcoach-puzzles';

  function loadPz() {
    try {
      const d = JSON.parse(localStorage.getItem(PZ_KEY) || '{}') || {};
      return { solved: d.solved || {}, streak: d.streak || 0, best: d.best || 0 };
    } catch (err) { return { solved: {}, streak: 0, best: 0 }; }
  }
  function savePz(d) { try { localStorage.setItem(PZ_KEY, JSON.stringify(d)); } catch (err) { /* negeren */ } }

  function fromUci(g, u) {
    return g.moves().find(m => sqName(m.from) === u.slice(0, 2) && sqName(m.to) === u.slice(2, 4) && (m.promotion || '') === (u[4] || ''));
  }

  function leavePuzzle() {
    document.body.classList.remove('puzzle-mode');
    state.puzzle = null;
    if (state.mode.type === 'puzzle') state.mode = { type: 'free' };
  }

  /** Stelling waarin de speler aan zet is (na de eventuele voorafgaande zet). */
  function puzzlePosition(pz) {
    const g = new Chess(pz.fen);
    if (pz.pre) g.make(fromUci(g, pz.pre));
    return g;
  }

  function lvlDots(n) { return [1, 2, 3].map(k => k <= n ? '●' : '<span class="off">●</span>').join(''); }

  function miniBoard(pz) {
    const g = puzzlePosition(pz);
    const flip = g.turn === 'b';
    let h = '';
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const sq = flip ? (7 - r) * 8 + (7 - f) : r * 8 + f;
      const p = g.board[sq];
      const light = ((sq >> 3) + (sq & 7)) % 2 === 0;
      h += `<i class="${light ? 'l' : 'd'}">${p ? `<svg class="${colorOf(p)}" viewBox="0 0 45 45"><use href="#p-${typeOf(p)}"/></svg>` : ''}</i>`;
    }
    return { html: `<div class="mini" aria-hidden="true">${h}</div>`, turn: g.turn };
  }

  state.pzFilter = 'all';

  function filteredPuzzles() {
    const lvl = Number($('pzLevel').value);
    return PUZ.filter(p => (state.pzFilter === 'all' || p.theme === state.pzFilter) && (!lvl || p.level === lvl));
  }

  function renderPuzzles() {
    const prog = loadPz();
    const solvedN = PUZ.filter(p => prog.solved[p.id]).length;
    $('pzCount').textContent = `${solvedN} van ${PUZ.length} opgelost`;
    $('pzBarFill').style.width = (PUZ.length ? solvedN / PUZ.length * 100 : 0) + '%';
    $('pzStreak').textContent = `Reeks zonder fouten: ${prog.streak} · record: ${prog.best}`;
    const counts = {};
    PUZ.forEach(p => { counts[p.theme] = (counts[p.theme] || 0) + 1; });
    $('pzFilters').innerHTML = [`<button class="chip ${state.pzFilter === 'all' ? 'active' : ''}" data-f="all">Alles<span class="n">${PUZ.length}</span></button>`]
      .concat(THEME_ORDER.filter(t => counts[t]).map(t =>
        `<button class="chip ${state.pzFilter === t ? 'active' : ''}" data-f="${t}">${THEMES[t].label}<span class="n">${counts[t]}</span></button>`)).join('');
    const list = filteredPuzzles();
    $('pzGrid').innerHTML = list.length ? list.map(p => {
      const st = prog.solved[p.id];
      const mb = miniBoard(p);
      return `<button class="pz-card ${st ? 's-' + st : ''}" data-pz="${p.id}" aria-label="Puzzel ${p.id}, ${THEMES[p.theme].label}">
        ${mb.html}
        <span class="pz-meta"><b>#${p.id}</b><span class="pz-status">${st ? '✓' : ''}</span></span>
        <span class="pz-meta">${THEMES[p.theme].label}</span>
        <span class="pz-sub"><span>${mb.turn === 'w' ? 'Wit' : 'Zwart'} aan zet</span><span class="lvl-dots" title="${LEVELS_PZ[p.level]}">${lvlDots(p.level)}</span></span>
      </button>`;
    }).join('') : '<p class="pz-empty">Geen puzzels met deze filters.</p>';
  }

  function nextPuzzleId(afterId) {
    const prog = loadPz();
    const list = filteredPuzzles().length ? filteredPuzzles() : PUZ;
    const open = list.filter(p => !prog.solved[p.id]);
    const pool = open.length ? open : list;
    const after = pool.find(p => p.id > (afterId || 0));
    return (after || pool[0] || {}).id;
  }

  function startPuzzle(id) {
    const pz = PUZ.find(p => p.id === id);
    if (!pz) return;
    state.gen++;
    Brain.cancel();
    state.mode = { type: 'puzzle', id };
    state.blind = false;
    state.view = null;
    const g = new Chess(pz.fen);
    Object.assign(state, {
      game: g, startFen: pz.fen, entries: [], keys: [g.key()], lastMove: null, selected: null,
      arrows: [], busy: false, awaiting: false, result: null, evalWhite: 0,
      hintStage: 0, hintMove: null, hintUsed: false, shownEntry: -1,
    });
    state.playerColor = pz.pre ? opp(g.turn) : g.turn;
    state.flipped = state.playerColor === 'b';
    state.puzzle = { pz, ply: 0, onLine: true, done: 0, mistakes: 0, helped: false, gaveUp: false, nextReply: null };
    $('promo').hidden = true;
    document.body.classList.add('puzzle-mode');
    showView('play');
    puzzleIntro();
    setActions(puzzleActions());
    if (pz.pre) {
      state.busy = true;
      render();
      setStatus('De tegenstander zet…', true);
      const gen = state.gen;
      setTimeout(() => {
        if (gen !== state.gen) return;
        playOpponent(fromUci(state.game, pz.pre));
        state.busy = false;
        setStatus('Jij bent aan zet.');
        render();
      }, 700);
    } else {
      setStatus('Jij bent aan zet.');
      render();
    }
  }

  function puzzleIntro(extra) {
    const P = state.puzzle, t = THEMES[P.pz.theme];
    const kleur = state.playerColor === 'w' ? 'Wit' : 'Zwart';
    const left = P.pz.moves - P.done;
    $('feedback').innerHTML = `
      <div class="pz-head"><span class="pz-tag">${t.label}</span><span class="pz-tag">${LEVELS_PZ[P.pz.level]}</span><span class="note" style="margin:0">Puzzel #${P.pz.id}</span></div>
      <p class="fb-headline">${kleur} aan zet${P.pz.moves > 1 ? ` · ${left} ${left === 1 ? 'zet' : 'zetten'} te gaan` : ''}</p>
      <p>${t.goal}</p>${extra || ''}`;
  }

  function puzzleActions() {
    return [
      { text: 'Hint', onClick: () => { if (canInteract()) puzzleHint(); } },
      { text: 'Toon oplossing', onClick: puzzleShowSolution },
      { text: 'Naar puzzels', onClick: () => showView('puzzles') },
    ];
  }

  function playOpponent(m) {
    const g = state.game;
    const san = g.san(m);
    g.make(m);
    state.keys.push(g.key());
    state.entries.push({ by: 'engine', san, move: m, fb: null });
    state.lastMove = m;
  }

  function puzzleMove(m) {
    const g = state.game, P = state.puzzle;
    const before = g.clone();
    const expected = P.onLine ? fromUci(before, P.pz.line[P.ply]) : null;
    const san = g.san(m);
    g.make(m);
    state.keys.push(g.key());
    state.entries.push({ by: 'user', san, move: m, fb: null });
    state.lastMove = m;
    state.selected = null;
    state.arrows = [];
    state.hintStage = 0;
    state.hintMove = null;
    if (expected && sameMove(m, expected)) { render(); puzzleCorrect(false); return; }
    if (!g.moves().length && g.inCheck()) { P.onLine = false; render(); puzzleCorrect(true); return; } // elk mat is goed

    // Afwijkende zet: is die even sterk?
    state.busy = true;
    render();
    setStatus('Even kijken…', true);
    const gen = state.gen;
    Brain.run('puzzleCheck', before.fen(), m, expected, P.pz.moves - P.done).then(({ ok, reply }) => {
      if (gen !== state.gen) return;
      state.busy = false;
      if (ok) { P.onLine = false; P.nextReply = reply; puzzleCorrect(true); }
      else puzzleWrong(reply);
    }, err => { if (gen === state.gen) brainError(err); });
  }

  function puzzleCorrect(alt) {
    const P = state.puzzle, g = state.game;
    P.done++;
    P.ply++;
    if (P.done >= P.pz.moves || !g.moves().length) { puzzleSolved(); return; }
    const left = P.pz.moves - P.done;
    puzzleIntro(`<div class="tip good">✓ ${alt ? 'Ook een sterke zet!' : 'Goed!'} Ga zo door: nog ${left} ${left === 1 ? 'zet' : 'zetten'}.</div>`);
    state.busy = true;
    render();
    setStatus('De tegenstander zet…', true);
    const gen = state.gen;
    (async () => {
      await sleep(500);
      if (gen !== state.gen) return;
      let r = null;
      if (P.onLine) r = fromUci(g, P.pz.line[P.ply]);
      else {
        r = toLegal(g, P.nextReply);
        if (!r) {
          const t = await Brain.run('think', g.fen(), { maxDepth: 5, timeMs: 500, minDepth: 3 });
          if (gen !== state.gen) return;
          r = t && toLegal(g, t.move);
        }
      }
      P.nextReply = null;
      if (r) { playOpponent(r); P.ply++; }
      state.busy = false;
      setStatus('Jij bent aan zet.');
      render();
    })().catch(err => { if (gen === state.gen) brainError(err); });
  }

  function puzzleWrong(reply) {
    const P = state.puzzle, g = state.game;
    P.mistakes++;
    const r = reply ? g.moves().find(x => sameMove(x, reply)) : null;
    let msg = '<div class="tip warn">✗ Dat is niet de oplossing.';
    if (r) {
      msg += ` De tegenstander antwoordt met <b class="san">${Coach.fmtSan(g.san(r))}</b>.`;
      state.arrows = [{ from: r.from, to: r.to, color: '#d23c3c', always: true }];
    }
    msg += ' Probeer het nog eens.</div>';
    puzzleIntro(msg);
    state.busy = true;
    render();
    setStatus('Dat werkt niet…');
    const gen = state.gen;
    setTimeout(() => {
      if (gen !== state.gen) return;
      g.unmake();
      state.keys.pop();
      state.entries.pop();
      const prev = state.entries[state.entries.length - 1];
      state.lastMove = prev ? prev.move : null;
      state.arrows = [];
      state.busy = false;
      setStatus('Probeer het nog eens.');
      render();
    }, 1400);
  }

  async function puzzleTarget() {
    const P = state.puzzle, g = state.game;
    if (P.onLine) return fromUci(g, P.pz.line[P.ply]);
    const t = await Brain.run('think', g.fen(), { maxDepth: 6, timeMs: 600, minDepth: 4 });
    return t && toLegal(g, t.move);
  }

  async function puzzleHint() {
    const P = state.puzzle, g = state.game;
    P.helped = true;
    if (state.hintStage === 0) {
      const gen = state.gen;
      state.busy = true;
      render();
      const hm = await puzzleTarget();
      if (gen !== state.gen) return;
      state.busy = false;
      state.hintMove = hm;
      if (!state.hintMove) { render(); return; }
      state.hintStage = 1;
      const p = g.board[state.hintMove.from];
      puzzleIntro(`<div class="tip info">Kijk eens naar je <b>${NAME[typeOf(p)]}</b> op <b>${sqName(state.hintMove.from)}</b>. Nog een keer op Hint toont de zet.</div>`);
    } else {
      state.hintStage = 2;
      state.arrows = [{ from: state.hintMove.from, to: state.hintMove.to, color: '#3a7bd5', always: true }];
      puzzleIntro(`<div class="tip info">De zet is <b class="san">${Coach.fmtSan(g.san(state.hintMove))}</b>.</div>`);
    }
    render();
  }

  function puzzleShowSolution() {
    const P = state.puzzle;
    if (!P || state.result || state.busy) return;
    P.helped = true;
    P.gaveUp = true;
    state.busy = true;
    state.arrows = [];
    state.hintStage = 0;
    const gen = state.gen;
    const step = async () => {
      if (gen !== state.gen) return;
      const g = state.game;
      const m = await puzzleTarget();
      if (gen !== state.gen) return;
      if (!m) { state.busy = false; puzzleSolved(); return; }
      state.entries.push({ by: 'user', san: g.san(m), move: m, fb: null });
      g.make(m);
      state.keys.push(g.key());
      state.lastMove = m;
      P.done++;
      P.ply++;
      render();
      if (P.done >= P.pz.moves || !g.moves().length) { state.busy = false; puzzleSolved(); return; }
      setTimeout(async () => {
        if (gen !== state.gen) return;
        let t = P.onLine ? fromUci(g, P.pz.line[P.ply]) : null;
        if (!t) {
          const x = await Brain.run('think', g.fen(), { maxDepth: 5, timeMs: 400, minDepth: 3 });
          if (gen !== state.gen) return;
          t = x && toLegal(g, x.move);
        }
        if (t) { playOpponent(t); P.ply++; }
        render();
        setTimeout(step, 700);
      }, 700);
    };
    setStatus('Oplossing…', true);
    setTimeout(step, 300);
  }

  function puzzleSolved() {
    const P = state.puzzle;
    state.result = { type: 'puzzle' };
    const prog = loadPz();
    const clean = !P.gaveUp && P.mistakes === 0 && !P.helped;
    if (!P.gaveUp) {
      const prev = prog.solved[P.pz.id];
      prog.solved[P.pz.id] = (clean || prev === 'clean') ? 'clean' : 'help';
    }
    prog.streak = clean ? prog.streak + 1 : 0;
    prog.best = Math.max(prog.best, prog.streak);
    savePz(prog);
    syncChanged({ now: true });

    const sol = state.entries.filter((e, i) => !(P.pz.pre && i === 0));
    const line = sol.map(e => `<b class="san">${Coach.fmtSan(e.san)}</b>`).join(' ');
    const t = THEMES[P.pz.theme];
    const title = P.gaveUp ? 'Dit was de oplossing' : clean ? 'Opgelost!' : '✓ Opgelost, met wat hulp';
    const streak = clean ? `<p class="note">Reeks zonder fouten: <b>${prog.streak}</b>${prog.streak === prog.best && prog.streak > 1 ? ' — nieuw record!' : ''}</p>` : '';
    $('feedback').innerHTML = `
      <div class="pz-head"><span class="pz-tag">${t.label}</span><span class="pz-tag">${LEVELS_PZ[P.pz.level]}</span><span class="note" style="margin:0">Puzzel #${P.pz.id}</span></div>
      <p class="fb-headline">${title}</p>
      <div class="tip info"><b>${t.label}:</b> ${t.goal}</div>
      <p class="pz-solution">Oplossing: ${line}</p>${streak}`;
    setStatus(P.gaveUp ? 'Bekijk de oplossing en probeer de volgende.' : 'Puzzel opgelost.');
    setActions([
      { text: 'Volgende puzzel ▶', cls: 'primary', onClick: () => startPuzzle(nextPuzzleId(P.pz.id)) },
      { text: 'Opnieuw', onClick: () => startPuzzle(P.pz.id) },
      { text: 'Naar puzzels', onClick: () => showView('puzzles') },
    ]);
    render();
  }

  $('pzFilters').addEventListener('click', e => {
    const c = e.target.closest('[data-f]');
    if (!c) return;
    state.pzFilter = c.dataset.f;
    renderPuzzles();
  });
  $('pzLevel').addEventListener('change', renderPuzzles);
  $('pzGrid').addEventListener('click', e => {
    const c = e.target.closest('[data-pz]');
    if (c) startPuzzle(Number(c.dataset.pz));
  });
  $('btnNextPuzzle').addEventListener('click', () => {
    const cur = state.mode.type === 'puzzle' && state.puzzle && !state.result ? state.puzzle.pz.id : null;
    if (cur) { showView('play'); return; }
    const id = nextPuzzleId(0);
    if (id) startPuzzle(id);
  });


  // ------------------------------------------------------------ partijgeschiedenis en statistiek

  const HISTORY_KEY = 'schaakcoach-history';
  function loadHistory() {
    try { const h = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); return Array.isArray(h) ? h : []; } catch (err) { return []; }
  }
  function recordGame(res, sum, stars) {
    if (state.mode.type === 'puzzle' || !sum.moves) return;
    const motifs = {};
    for (const e of state.entries) if (e.by === 'user' && e.fb && e.fb.motif) motifs[e.fb.motif] = (motifs[e.fb.motif] || 0) + 1;
    const o = roadmapOpp();
    const rec = {
      id: state.gameId, t: Date.now(),
      opp: o ? o.name : `Computer (${levelName()})`, rm: o ? state.mode.idx : null,
      color: state.playerColor,
      result: res.type === 'mate' ? (res.winner === state.playerColor ? 'win' : 'loss') : 'draw',
      acc: Math.round(sum.accuracy), moves: sum.moves, counts: sum.counts, motifs,
      blind: state.blind, aids: state.aids, stars,
    };
    const h = loadHistory().filter(x => x.id !== rec.id);
    h.push(rec);
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(-300))); } catch (err) { /* negeren */ }
    syncChanged({ now: true });
  }

  const MOTIFS = {
    hanging: { label: 'Stuk laten hangen', tip: 'Kijk na elke zet: welk stuk van mij kan de tegenstander slaan?', theme: 'hanging' },
    lostMaterial: { label: 'Materiaal verloren', tip: 'Tel bij een ruil de waarde: wat geef je weg en wat krijg je terug?', theme: 'material' },
    allowedFork: { label: 'Vork toegelaten', tip: 'Let op velden waar een paard twee stukken tegelijk aanvalt.', theme: 'fork' },
    allowedMate: { label: 'Mat toegelaten', tip: 'Houd je koning veilig: welke schaakjes kan de tegenstander geven?', theme: 'mate1' },
    missedMate: { label: 'Mat gemist', tip: 'Bekijk elke zet eerst alle schaakjes die je kunt geven.', theme: 'mate1' },
    missedCapture: { label: 'Gratis materiaal laten liggen', tip: 'Zoek onbeschermde stukken van de tegenstander.', theme: 'hanging' },
    missedFork: { label: 'Vork gemist', tip: 'Zoek zetten die twee stukken tegelijk aanvallen.', theme: 'fork' },
    other: { label: 'Minder goede zet', tip: 'Geen directe tactiek, maar er was een beter plan. Lees de uitleg in de nabespreking.', theme: null },
  };
  const RESULT = { win: 'Gewonnen', loss: 'Verloren', draw: 'Remise' };
  const fmtDate = t => new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' });
  const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

  function renderStats() {
    const H = loadHistory();
    const prog = Roadmap.load();
    const starsTot = Roadmap.OPPONENTS.reduce((n, o) => n + (prog[o.id] || 0), 0);
    const pz = loadPz();
    const solvedN = PUZ.filter(p => pz.solved[p.id]).length;
    const w = H.filter(g => g.result === 'win').length, d = H.filter(g => g.result === 'draw').length, l = H.length - w - d;
    const last10 = H.slice(-10).map(g => g.acc), prev10 = H.slice(-20, -10).map(g => g.acc);
    const delta = prev10.length >= 3 && last10.length ? Math.round(avg(last10) - avg(prev10)) : null;

    const tile = (label, value, sub) => `<div class="st-tile"><div class="st-label">${label}</div><div class="st-value">${value}</div><div class="st-sub">${sub}</div></div>`;
    $('stTiles').innerHTML = [
      tile('Partijen', H.length, H.length ? `${w} gewonnen · ${d} remise · ${l} verloren` : 'Nog geen partijen uitgespeeld'),
      tile('Nauwkeurigheid', last10.length ? Math.round(avg(last10)) + '%' : '–',
        last10.length ? `gemiddeld, laatste ${last10.length} partijen${delta !== null ? ` · <b>${delta >= 0 ? '+' : '−'}${Math.abs(delta)}</b> t.o.v. de 10 daarvoor` : ''}` : 'Speel een partij uit'),
      tile('Roadmap', `${starsTot}<small>/${Roadmap.OPPONENTS.length * 3} ★</small>`, `${Roadmap.OPPONENTS.filter(o => prog[o.id] >= 1).length} van ${Roadmap.OPPONENTS.length} tegenstanders verslagen`),
      tile('Puzzels', `${solvedN}<small>/${PUZ.length}</small>`, `opgelost · beste reeks zonder fouten: ${pz.best}`),
    ].join('');

    // nauwkeurigheid per partij (laatste 30)
    const G = H.slice(-30);
    if (!G.length) {
      $('stAcc').innerHTML = '<p class="st-empty">Speel een partij uit om hier je nauwkeurigheid per partij te zien.</p>';
    } else {
      const W = 640, Hh = 200, padL = 34, padB = 24, padT = 10;
      const bw = (W - padL) / Math.max(G.length, 10);
      const y = v => padT + (Hh - padT - padB) * (1 - v / 100);
      let svg = `<svg class="st-chart" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Nauwkeurigheid per partij, laatste ${G.length} partijen">`;
      for (const v of [0, 50, 100]) svg += `<line class="grid" x1="${padL}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="axis" x="${padL - 6}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`;
      G.forEach((g, i) => {
        const x = padL + i * bw + 1, h = Math.max(2, y(0) - y(g.acc)), wb = Math.max(2, bw - 2);
        const r = Math.min(4, wb / 2);
        const top = y(0) - h;
        const tip = `${fmtDate(g.t)} · ${g.opp} · ${RESULT[g.result]} · ${g.acc}%${g.blind ? ' · wedstrijd' : ''}`;
        svg += `<g class="st-bar" data-tip="${tip}"><rect class="hit" x="${x - 1}" y="${padT}" width="${bw}" height="${Hh - padT - padB}"/>
          <path class="bar" d="M${x},${y(0)} V${top + r} Q${x},${top} ${x + r},${top} H${x + wb - r} Q${x + wb},${top} ${x + wb},${top + r} V${y(0)} Z"/>
          <text class="res ${g.result}" x="${x + wb / 2}" y="${Hh - 6}" text-anchor="middle">${{ win: 'W', loss: 'V', draw: 'R' }[g.result]}</text></g>`;
      });
      svg += '</svg>';
      $('stAcc').innerHTML = svg + '<p class="note">Onder elke staaf: W gewonnen, R remise, V verloren. Beweeg over een staaf voor details.</p>';
    }

    // soorten fouten (laatste 20 partijen)
    const mc = {};
    H.slice(-20).forEach(g => Object.entries(g.motifs || {}).forEach(([k, n]) => { mc[k] = (mc[k] || 0) + n; }));
    const rows = Object.entries(mc).filter(([k]) => MOTIFS[k]).sort((a, b) => b[1] - a[1]);
    const max = rows.length ? rows[0][1] : 1;
    $('stMotifs').innerHTML = rows.length
      ? `<p class="note" style="margin:0 0 10px">Fouten en onnauwkeurigheden in je laatste ${Math.min(20, H.length)} partijen.</p>` + rows.map(([k, n], i) => {
        const M = MOTIFS[k];
        return `<div class="st-row" data-tip="${M.label}: ${n}×">
          <div class="st-row-head"><span>${M.label}</span><b>${n}</b></div>
          <div class="st-track"><div class="st-fill motif" style="width:${n / max * 100}%"></div></div>
          ${i < 3 ? `<p class="st-tip">${M.tip}${M.theme ? ` <button class="st-link" data-theme="${M.theme}">Oefen: ${THEMES[M.theme].label}</button>` : ''}</p>` : ''}
        </div>`;
      }).join('')
      : `<p class="st-empty">${H.length ? 'Geen fouten gevonden in je partijen. Knap!' : 'Nog niets te zien. Na een uitgespeelde partij zie je hier welke soort fouten je het vaakst maakt.'}</p>`;

    // puzzels per thema
    $('stPuzzles').innerHTML = THEME_ORDER.map(t => {
      const all = PUZ.filter(p => p.theme === t);
      if (!all.length) return '';
      const ok = all.filter(p => pz.solved[p.id]).length;
      return `<div class="st-row" data-tip="${THEMES[t].label}: ${ok} van ${all.length} opgelost">
        <div class="st-row-head"><button class="st-link plain" data-theme="${t}">${THEMES[t].label}</button><b>${ok}/${all.length}</b></div>
        <div class="st-track"><div class="st-fill" style="width:${ok / all.length * 100}%"></div></div></div>`;
    }).join('');

    // recente partijen
    $('stGames').innerHTML = H.length ? `<table class="st-table"><thead><tr><th>Datum</th><th>Tegenstander</th><th>Kleur</th><th>Uitslag</th><th>Nauwk.</th><th>Speelwijze</th></tr></thead><tbody>${
      H.slice(-15).reverse().map(g => `<tr><td>${fmtDate(g.t)}</td><td>${g.opp}${g.stars ? ` <span class="stars small">${'★'.repeat(g.stars)}</span>` : ''}</td><td>${g.color === 'w' ? 'Wit' : 'Zwart'}</td>
        <td><span class="res-tag ${g.result}">${RESULT[g.result]}</span></td><td><b>${g.acc}%</b></td><td>${g.blind ? 'Wedstrijd' : 'Met coach'}</td></tr>`).join('')
    }</tbody></table>` : '<p class="st-empty">Nog geen partijen. Ga naar <b>Spelen</b> of de <b>Roadmap</b>.</p>';
  }

  $('statsView').addEventListener('click', e => {
    const b = e.target.closest('[data-theme]');
    if (!b) return;
    state.pzFilter = b.dataset.theme;
    $('pzLevel').value = '0';
    showView('puzzles');
  });

  // zwevende uitleg bij staven en rijen
  const tipEl = document.createElement('div');
  tipEl.className = 'st-tooltip';
  tipEl.hidden = true;
  document.body.appendChild(tipEl);
  $('statsView').addEventListener('pointermove', e => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tipEl.hidden = true; return; }
    tipEl.textContent = t.dataset.tip;
    tipEl.hidden = false;
    const x = Math.min(e.clientX + 14, window.innerWidth - tipEl.offsetWidth - 8);
    tipEl.style.transform = `translate(${x}px, ${e.clientY + 16}px)`;
  });
  $('statsView').addEventListener('pointerleave', () => { tipEl.hidden = true; });

  window.addEventListener('pagehide', saveGame);

  // ------------------------------------------------------------ delen tussen apparaten

  function currentView() {
    return ['roadmap', 'puzzles', 'stats', 'notation'].find(v => !$(v === 'stats' ? 'statsView' : v + 'View').hidden) || 'play';
  }

  let remoteGame = null;
  document.addEventListener('schaakcoach:synced', e => {
    const v = currentView();
    if (v === 'roadmap') renderRoadmap();
    if (v === 'puzzles') renderPuzzles();
    if (v === 'stats') renderStats();
    if (!e.detail.gameChanged) return;
    let g = null;
    try { g = JSON.parse(localStorage.getItem(GAME_KEY) || 'null'); } catch (err) { /* negeren */ }
    // Onze eigen partij weer bewaren; de andere houden we vast tot de speler kiest.
    saveGame();
    if (!g || !Array.isArray(g.entries) || (g.gameId === state.gameId && g.entries.length <= state.entries.length)) return;
    if (state.mode.type === 'puzzle' || state.busy) { remoteGame = g; return; }
    if (!state.entries.length) { loadRemoteGame(g); return; }
    remoteGame = g;
    if (!$('remoteGameTip')) {
      const n = g.entries.length;
      $('feedback').insertAdjacentHTML('afterbegin', `<div class="tip info" id="remoteGameTip">Op je andere apparaat staat een recentere partij (${Math.ceil(n / 2)} ${Math.ceil(n / 2) === 1 ? 'zet' : 'zetten'}). <button class="st-link" id="btnRemoteGame">Daar verder spelen</button></div>`);
    }
  });
  $('feedback').addEventListener('click', e => {
    if (e.target.closest('#btnRemoteGame') && remoteGame) loadRemoteGame(remoteGame);
  });
  function loadRemoteGame(g) {
    remoteGame = null;
    try { localStorage.setItem(GAME_KEY, JSON.stringify(g)); } catch (err) { return; }
    if (restoreGame()) {
      showView('play');
      $('feedback').insertAdjacentHTML('afterbegin', '<div class="tip good">Partij van je andere apparaat geladen.</div>');
    }
  }

  loadSettings();
  if (!restoreGame()) newGame();
  if (window.Sync) Sync.init();
  if (window.Notation) Notation.init();
  const startView = { '#roadmap': 'roadmap', '#puzzels': 'puzzles', '#notatie': 'notation', '#statistiek': 'stats' }[location.hash];
  if (startView) showView(startView);
})();
