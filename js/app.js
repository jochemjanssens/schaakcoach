/* Interface: bord, invoer, coachpaneel en spelverloop. */
(function () {
  'use strict';

  const { sqName, colorOf, typeOf, opp, sameMove } = Chess.util;
  const FILL = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  const LINE = { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' };
  const VS = '︎';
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
    opts: { legal: true, pause: true, eval: true, arrows: true },
  };

  // ------------------------------------------------------------ helpers

  function pieceHTML(p) {
    const t = typeOf(p);
    if (colorOf(p) === 'w') return `<span class="pc w"><span class="fill">${FILL[t]}${VS}</span><span class="line">${LINE[t]}${VS}</span></span>`;
    return `<span class="pc b"><span class="fill">${FILL[t]}${VS}</span></span>`;
  }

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

  function levelName() { return Engine.LEVELS[state.level].name; }
  function roadmapOpp() { return state.mode.type === 'roadmap' ? Roadmap.OPPONENTS[state.mode.idx] : null; }
  function opponentLabel() {
    const o = roadmapOpp();
    return o ? `${o.name} (niveau ${state.mode.idx + 1})` : `Computer (${levelName()})`;
  }
  function engineConfig() { const o = roadmapOpp(); return o ? o.cfg : state.level; }
  function avatarHTML(i) {
    const o = Roadmap.OPPONENTS[i];
    return `<span class="rm-avatar">${o.glyph}${VS}<span class="lvl">${i + 1}</span></span>`;
  }

  // ------------------------------------------------------------ render

  function render() {
    const g = state.game;
    const targets = new Set();
    if (state.selected != null && state.opts.legal) {
      for (const m of legalMoves()) if (m.from === state.selected) targets.add(m.to);
    }
    const checkSq = g.inCheck() ? g.kings[g.turn] : -1;
    let html = '';
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const sq = displayToSq(row, col);
        const light = ((sq >> 3) + (sq & 7)) % 2 === 0;
        const cls = ['sq', light ? 'light' : 'dark'];
        if (state.lastMove && (state.lastMove.from === sq || state.lastMove.to === sq)) cls.push('last');
        if (state.selected === sq) cls.push('sel');
        if (state.hintStage === 1 && state.hintMove && state.hintMove.from === sq) cls.push('hint');
        if (sq === checkSq) cls.push('check');
        const p = g.board[sq];
        let inner = p ? pieceHTML(p) : '';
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
    $('optLevel').disabled = !!o;
    $('levelNote').textContent = o
      ? `Je speelt de roadmap tegen ${o.name}. Vrij spelen op eigen niveau kan via Roadmap.`
      : 'Kleur wordt toegepast bij een nieuwe partij.';
    saveGame();
  }

  function renderArrows() {
    const list = state.opts.arrows ? state.arrows : state.arrows.filter(a => a.always);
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
    for (const p of state.game.board) if (p && colorOf(p) === color && typeOf(p) !== 'k') cnt[typeOf(p)]++;
    const out = [];
    let value = 0;
    const V = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    for (const t of ['q', 'r', 'b', 'n', 'p']) {
      const missing = Math.max(0, start[t] - cnt[t]);
      for (let i = 0; i < missing; i++) out.push(FILL[t] + VS);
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
    bar.classList.toggle('hidden', !state.opts.eval);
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
    let html = '';
    for (let i = 0; i < state.entries.length; i += 2) {
      html += `<div class="mrow"><span class="num">${i / 2 + 1}.</span>${cell(i)}${cell(i + 1)}</div>`;
    }
    el.innerHTML = html;
    el.scrollTop = el.scrollHeight;

    function cell(i) {
      const e = state.entries[i];
      if (!e) return '<span></span>';
      const fb = e.fb;
      const icon = fb ? `<span class="ic" style="background:${fb.color}" title="${fb.label}">${fb.icon}</span>` : '';
      const cls = ['mv', e.by === 'user' ? 'user' : '', i === state.shownEntry ? 'active' : ''].join(' ');
      return `<span><span class="${cls}" data-i="${i}">${Coach.dutchSan(e.san)}${icon}</span></span>`;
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
      btn.addEventListener('click', b.onClick);
      el.appendChild(btn);
    }
  }

  function feedbackHTML(e) {
    const fb = e.fb;
    let html = `<div class="fb-badge" style="--c:${fb.color}"><span class="fb-icon">${fb.icon}</span>${fb.label}<span class="fb-move">${moveLabel(e)}</span></div>`;
    html += `<p class="fb-headline">${fb.headline}</p>`;
    if (fb.details.length) html += `<ul class="fb-details">${fb.details.map(d => `<li>${d}</li>`).join('')}</ul>`;
    for (const t of fb.tips) html += `<div class="tip ${t.kind}">${t.kind === 'good' ? '👍' : '💡'} ${t.text}</div>`;
    if (!fb.gameOver) html += `<div class="fb-eval">Stelling na je zet: <b>${fb.evalText}</b> — ${fb.evalWords}.</div>`;
    return html;
  }

  function moveLabel(e) {
    const idx = state.entries.indexOf(e);
    const n = Math.floor(idx / 2) + 1;
    return `${n}.${idx % 2 ? '..' : ''} ${Coach.dutchSan(e.san)}`;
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
        <div class="vs-card">${avatarHTML(state.mode.idx)}<div><p class="fb-headline" style="margin:0">${o.name}</p><div class="note" style="margin:0">Roadmap · niveau ${state.mode.idx + 1} van ${Roadmap.OPPONENTS.length} · jij speelt ${kleur}</div></div></div>
        <p>${o.about}</p>
        <div class="tip info">🎯 <b>Leerdoel:</b> ${o.goal}</div>
        <p class="note">Win om de volgende tegenstander vrij te spelen. Na elke zet krijg je zoals altijd uitleg van de coach.</p>`;
      setActions([]);
      return;
    }
    $('feedback').innerHTML = `
      <p class="fb-headline">Welkom! Jij speelt met ${kleur}.</p>
      <p>Doe een zet door een stuk te slepen of door erop te klikken. Na elke zet vertel ik je hoe goed die was en <i>waarom</i>.</p>
      <div class="tip info">💡 ${state.playerColor === 'w'
        ? 'Een goed begin: zet een pion naar het centrum, zoals <b class="san">e4</b> of <b class="san">d4</b>.'
        : 'Bezet zelf ook het centrum, bijvoorbeeld met <b class="san">e5</b> of <b class="san">d5</b>, en ontwikkel je paarden en lopers.'}</div>
      <div class="tip info">🧭 Vast? Klik op <b>Hint</b>. Een fout gemaakt? Je mag het opnieuw proberen.</div>`;
    setActions([]);
  }

  // ------------------------------------------------------------ spelverloop

  function newGame(mode) {
    state.gen++;
    if (mode && mode.type) state.mode = mode;
    state.aids = 0;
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
      title = won ? '🏆 Gewonnen met schaakmat!' : 'Schaakmat — de computer wint.';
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
      .map(k => `<tr><td><span class="ic" style="background:${Coach.CLASSES[k].color};color:#fff;border-radius:999px;padding:0 6px;font-size:11px;font-weight:800">${Coach.CLASSES[k].icon}</span> ${Coach.CLASSES[k].label}</td><td>${sum.counts[k]}</td></tr>`).join('');
    let rmHTML = '';
    const o = roadmapOpp();
    if (o) {
      const won = res.type === 'mate' && res.winner === state.playerColor;
      if (won) {
        const stars = Roadmap.starsFor(sum.accuracy, state.aids > 0);
        const r = Roadmap.recordWin(state.mode.idx, stars);
        state.roadmapResult = r;
        const next = Roadmap.OPPONENTS[state.mode.idx + 1];
        rmHTML = `<div class="tip good"><span class="stars">${starsHTML(stars)}</span><br>Je hebt <b>${o.name}</b> verslagen!${
          next ? (r.unlockedNext ? ` Nieuwe tegenstander vrijgespeeld: <b>${next.name}</b>.` : '') : ' Je hebt de hele roadmap uitgespeeld. 🏆'}${
          stars < 3 ? `<br><span class="note">${stars === 1 ? 'Meer sterren? Speel nauwkeuriger (70% voor ★★).' : 'Voor ★★★: 85% nauwkeurigheid zonder hints of terugnemen.'}</span>` : ''}</div>`;
      } else {
        rmHTML = `<div class="tip warn">Nog niet gelukt tegen <b>${o.name}</b>. Probeer het opnieuw — denk aan het leerdoel: ${o.goal}</div>`;
      }
    }
    const html = `<div class="opp-move">
        <p class="fb-headline">${title}</p><p>${text}</p>${rmHTML}
        ${sum.moves ? `<div class="summary"><div>Jouw nauwkeurigheid</div><div class="acc">${sum.accuracy.toFixed(0)}%</div><table>${rows}</table></div>` : ''}
        <p class="note">Klik op een van jouw zetten in de lijst om de uitleg terug te lezen.</p>
      </div>`;
    $('feedback').insertAdjacentHTML('beforeend', html);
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
    setStatus('Coach bekijkt je zet…', true);
    const gen = state.gen;
    setTimeout(() => {
      if (gen !== state.gen) return;
      const fb = Coach.analyze(before, m, { prevUserMove, hintUsed: entry.hint });
      entry.fb = fb;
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
    }, 40);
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
    $('feedback').innerHTML = `<p class="fb-headline">Probeer het nog eens!</p><div class="tip info">💡 ${e.fb ? e.fb.retryHint : ''}</div>`;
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
    setTimeout(() => {
      if (gen !== state.gen) return;
      const g = state.game;
      const choice = Engine.chooseMove(g, engineConfig(), state.keys);
      const m = g.moves().find(x => sameMove(x, choice));
      if (!m) { state.busy = false; render(); return; }
      const san = g.san(m);
      g.make(m);
      state.keys.push(g.key());
      state.entries.push({ by: 'engine', san, move: m, fb: null });
      state.lastMove = m;
      state.busy = false;
      // pijlen van de vorige analyse blijven niet staan na de zet van de computer
      state.arrows = [];
      const note = `<div class="opp-move">De computer speelde <b class="san">${Coach.dutchSan(san)}</b>${g.inCheck() ? ' — je staat <b>schaak</b>!' : '.'}</div>`;
      $('feedback').insertAdjacentHTML('beforeend', note);
      const res = gameResult();
      if (res) { finishGame(res); return; }
      setStatus('Jij bent aan zet.');
      render();
    }, 350);
  }

  function undoMove() {
    if (state.busy) return;
    if (state.awaiting) { retry(); return; }
    if (!state.entries.some(e => e.by === 'user')) return;
    state.gen++;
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
    const g = state.game;
    if (state.hintStage === 0) {
      state.busy = true;
      render();
      setStatus('Coach zoekt een goede zet…', true);
      const gen = state.gen;
      setTimeout(() => {
        if (gen !== state.gen) return;
        const r = Engine.think(g, { maxDepth: 8, timeMs: 900, minDepth: 4 });
        state.busy = false;
        if (!r) { render(); return; }
        state.hintMove = r.move;
        state.hintStage = 1;
        state.hintUsed = true;
        state.aids++;
        const p = g.board[r.move.from];
        $('feedback').innerHTML = `<p class="fb-headline">💡 Hint</p><p>Kijk eens naar je <b>${NAME[typeOf(p)]}</b> op <b>${sqName(r.move.from)}</b>.</p><p class="note">Klik nog een keer op Hint om de zet te zien.</p>`;
        setStatus('Jij bent aan zet.');
        render();
      }, 40);
    } else if (state.hintStage === 1) {
      state.hintStage = 2;
      state.arrows = [{ from: state.hintMove.from, to: state.hintMove.to, color: '#3a7bd5', always: true }];
      const san = g.san(state.hintMove);
      $('feedback').innerHTML = `<p class="fb-headline">💡 Hint</p><p>De beste zet is <b class="san">${Coach.dutchSan(san)}</b>. Probeer te begrijpen waarom!</p>`;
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
    const entry = state.entries[Number(el.dataset.i)];
    if (entry && entry.fb) { showFeedback(entry); renderMoveList(); }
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
      for (const k of ['legal', 'pause', 'eval', 'arrows']) if (typeof s[k] === 'boolean') state.opts[k] = s[k];
    } catch (err) { /* negeren */ }
    $('optLegal').checked = state.opts.legal;
    $('optPause').checked = state.opts.pause;
    $('optEval').checked = state.opts.eval;
    $('optArrows').checked = state.opts.arrows;
    state.level = Number($('optLevel').value);
  }
  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(Object.assign({ color: $('optColor').value, level: $('optLevel').value }, state.opts)));
    } catch (err) { /* negeren */ }
  }

  $('optColor').addEventListener('change', saveSettings);
  $('optLevel').addEventListener('change', () => { state.level = Number($('optLevel').value); saveSettings(); render(); });
  [['optLegal', 'legal'], ['optPause', 'pause'], ['optEval', 'eval'], ['optArrows', 'arrows']].forEach(([id, key]) => {
    $(id).addEventListener('change', () => { state.opts[key] = $(id).checked; saveSettings(); render(); });
  });

  // legenda
  $('legend').innerHTML = ['best', 'excellent', 'good', 'forced', 'miss', 'inaccuracy', 'mistake', 'blunder'].map(k => {
    const c = Coach.CLASSES[k];
    return `<li><span class="ic" style="background:${c.color};color:#fff;border-radius:999px;min-width:22px;text-align:center;font-size:11px;font-weight:800;padding:1px 4px">${c.icon}</span>${c.label}</li>`;
  }).join('');

  /** Start vanuit een eigen stelling (handig om te oefenen of te testen). */
  function loadFen(fen, mode) {
    newGame(mode || { type: 'free' });
    state.gen++;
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

  function saveGame() {
    if (!state.game) return;
    try {
      localStorage.setItem(GAME_KEY, JSON.stringify({
        v: 1,
        startFen: state.startFen,
        playerColor: state.playerColor,
        flipped: state.flipped,
        evalWhite: state.evalWhite,
        mode: state.mode,
        aids: state.aids,
        awaiting: state.awaiting,
        arrows: state.arrows.filter(a => !a.always),
        feedback: $('feedback').innerHTML,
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
    Object.assign(state, {
      game, keys, entries,
      startFen: data.startFen || Chess.START_FEN,
      playerColor: data.playerColor === 'b' ? 'b' : 'w',
      mode: (data.mode && data.mode.type === 'roadmap' && Roadmap.OPPONENTS[data.mode.idx]) ? { type: 'roadmap', idx: data.mode.idx } : { type: 'free' },
      aids: Number(data.aids) || 0,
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

    const last = entries[entries.length - 1];
    const res = gameResult();
    if (last && last.by === 'user' && !last.fb) {
      // Pagina gesloten terwijl de coach nog keek: beoordeel de zet alsnog.
      const prevUser = [...entries].slice(0, -1).reverse().find(e => e.by === 'user');
      analyzeUserMove(last, before, prevUser && prevUser.move);
    } else if (res) {
      state.result = res;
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
        ? `<span class="rm-lock">🔒 Versla eerst ${ops[i - 1].name}</span>`
        : `<button class="btn ${cls === 'current' || playing ? 'primary' : ''}" data-play="${i}">${playing ? 'Verder spelen' : stars ? 'Nog eens' : 'Speel'}</button>`;
      return `<li class="rm-node ${cls}">
        ${avatarHTML(i)}
        <div class="rm-card">
          <h2>${o.name}</h2>
          <div class="rm-side"><span class="stars">${starsHTML(stars)}</span>${btn}</div>
          <p>${o.about}</p>
          <p class="rm-goal"><b>Leerdoel:</b> ${o.goal}</p>
        </div>
      </li>`;
    }).join('');
  }

  function startRoadmap(i) {
    showView('play');
    newGame({ type: 'roadmap', idx: i });
  }

  function showView(v) {
    $('roadmapView').hidden = v !== 'roadmap';
    $('playView').hidden = v !== 'play';
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.view === v));
    if (v === 'roadmap') renderRoadmap();
    window.scrollTo(0, 0);
  }

  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => showView(t.dataset.view)));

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
    renderRoadmap();
  });

  window.addEventListener('pagehide', saveGame);

  loadSettings();
  if (!restoreGame()) newGame();
})();
