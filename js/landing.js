/* Startpagina: voorbeeldbord, tegenstanders en een persoonlijke knop voor wie terugkomt. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const TYPE = { k: 'k', q: 'q', r: 'r', b: 'b', n: 'n', p: 'p' };
  const sq = n => (8 - Number(n[1])) * 8 + 'abcdefgh'.indexOf(n[0]);
  const piece = (t, c) => `<svg class="pc ${c}" viewBox="0 0 45 45" aria-hidden="true"><use href="#p-${t}"/></svg>`;

  // Voorbeeld: 1.e4 e5 2.Nf3 Nc6 en wit speelt 3.Nxe5?? (de pion is gedekt).
  const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R';
  const board = [];
  for (const ch of FEN.replace(/\//g, '')) {
    if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) board.push(null);
    else board.push(ch);
  }
  let html = '';
  board.forEach((p, i) => {
    const light = ((i >> 3) + (i & 7)) % 2 === 0;
    const hl = i === sq('f3') || i === sq('e5') ? ' last' : '';
    html += `<div class="sq ${light ? 'light' : 'dark'}${hl}">${p ? piece(TYPE[p.toLowerCase()], p < 'a' ? 'w' : 'b') : ''}</div>`;
  });
  $('ldBoard').innerHTML = html;

  function arrow(from, to, color) {
    const a = sq(from), b = sq(to);
    const x1 = (a & 7) + 0.5, y1 = (a >> 3) + 0.5, x2 = (b & 7) + 0.5, y2 = (b >> 3) + 0.5;
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, px = -uy, py = ux;
    const tx = x2 - ux * 0.08, ty = y2 - uy * 0.08, bx = tx - ux * 0.38, by = ty - uy * 0.38, w = 0.22;
    return `<g opacity="0.85" fill="${color}" stroke="${color}"><line x1="${x1 + ux * 0.18}" y1="${y1 + uy * 0.18}" x2="${bx}" y2="${by}" stroke-width="0.16" stroke-linecap="round"/>
      <polygon points="${tx},${ty} ${bx + px * w},${by + py * w} ${bx - px * w},${by - py * w}" stroke="none"/></g>`;
  }
  $('ldArrows').innerHTML = arrow('f3', 'e5', '#e5322d') + arrow('f1', 'b5', '#2f9e57');

  // De tegenstanders van de roadmap
  const GLYPH = { '♟': 'p', '♝': 'b', '♞': 'n', '♜': 'r', '♛': 'q', '♚': 'k', '♖': 'r', '♕': 'q', '♔': 'k' };
  const tierOf = i => (window.Roadmap ? Roadmap.tierOf(i) : 0);
  const prog = window.Roadmap ? Roadmap.load() : {};
  $('ldOpps').innerHTML = (window.Roadmap ? Roadmap.OPPONENTS : []).map((o, i) => `
    <li class="${prog[o.id] >= 1 ? 'beaten' : ''}">
      <span class="rm-avatar t${tierOf(i)}">${piece(GLYPH[o.glyph] || 'p', 'w').replace('class="pc w"', 'class="av"')}<span class="lvl">${i + 1}</span></span>
      <span class="ld-opp-name">${o.name}</span>
    </li>`).join('');

  // Terugkerende speler: persoonlijke knop
  try {
    const game = JSON.parse(localStorage.getItem('schaakcoach-game') || 'null');
    const hist = JSON.parse(localStorage.getItem('schaakcoach-history') || '[]');
    const stars = Object.values(prog).reduce((a, b) => a + (Number(b) || 0), 0);
    if (game && Array.isArray(game.entries) && game.entries.length) {
      $('ldPrimary').textContent = 'Verder met je partij';
    }
    if (hist.length || stars) {
      const w = $('ldWelcome');
      w.hidden = false;
      w.innerHTML = `Welkom terug! ${hist.length} ${hist.length === 1 ? 'partij' : 'partijen'} gespeeld, ${stars} ${stars === 1 ? 'ster' : 'sterren'} op de roadmap. <a href="app.html#statistiek">Bekijk je statistiek</a>`;
    }
  } catch (err) { /* geen opslag: gewone startpagina */ }
})();
