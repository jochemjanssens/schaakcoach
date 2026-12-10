/*
 * Sync: je voortgang delen tussen apparaten (gsm, laptop) via een account.
 *
 * - Inloggen met je e-mailadres: je krijgt een link (en eventueel een code) per mail. Geen wachtwoord.
 * - Opslag: één rij per gebruiker in Supabase (tabel `schaakcoach_progress`, zie supabase/schema.sql).
 *   De tabel heeft een eigen naam, zodat hij in een bestaand Supabase-project naast andere apps past.
 * - Bij elke synchronisatie wordt de voortgang SAMENGEVOEGD: hoogste sterren, alle opgeloste
 *   puzzels, alle partijen. De lopende partij is die waarin het laatst een zet is gedaan.
 * - Zonder instellingen in js/config.js staat dit allemaal uit en werkt de site zoals altijd.
 *
 * Het samenvoegen (merge) is los te testen in node.
 */
(function (root) {
  'use strict';

  const KEYS = {
    roadmap: (root.Roadmap && root.Roadmap.KEY) || 'schaakcoach-roadmap2',
    roadmapReset: 'schaakcoach-roadmap-reset',
    puzzles: 'schaakcoach-puzzles',
    history: 'schaakcoach-history',
    game: 'schaakcoach-game',
    notation: 'schaakcoach-notation',
    meta: 'schaakcoach-sync',
  };
  const HISTORY_MAX = 300;

  // ------------------------------------------------------------ samenvoegen (zonder browser)

  const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});

  function mergeRoadmap(a, b) {
    const ra = Number(a.roadmapReset) || 0, rb = Number(b.roadmapReset) || 0;
    // Wie het laatst de voortgang wiste, wint; anders per tegenstander de meeste sterren.
    if (ra > rb) return { roadmap: { ...obj(a.roadmap) }, roadmapReset: ra };
    if (rb > ra) return { roadmap: { ...obj(b.roadmap) }, roadmapReset: rb };
    const out = { ...obj(a.roadmap) };
    for (const [id, s] of Object.entries(obj(b.roadmap))) out[id] = Math.max(Number(out[id]) || 0, Number(s) || 0);
    return { roadmap: out, roadmapReset: ra };
  }

  function mergePuzzles(a, b, bIsNewer) {
    const pa = obj(a), pb = obj(b);
    const solved = { ...obj(pa.solved) };
    for (const [id, v] of Object.entries(obj(pb.solved))) {
      if (!solved[id] || v === 'clean') solved[id] = v; // 'clean' (zonder hulp) gaat voor 'help'
    }
    const newer = bIsNewer ? pb : pa;
    return {
      solved,
      streak: Number(newer.streak) || 0,
      best: Math.max(Number(pa.best) || 0, Number(pb.best) || 0),
    };
  }

  function mergeHistory(a, b) {
    const byId = new Map();
    for (const g of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
      if (!g || !g.id) continue;
      const cur = byId.get(g.id);
      if (!cur || (Number(g.t) || 0) > (Number(cur.t) || 0)) byId.set(g.id, g);
    }
    return [...byId.values()].sort((x, y) => (Number(x.t) || 0) - (Number(y.t) || 0)).slice(-HISTORY_MAX);
  }

  function mergeNotation(a, b) {
    const pa = obj(a), pb = obj(b);
    const out = { played: Math.max(Number(pa.played) || 0, Number(pb.played) || 0) };
    for (const k of new Set([...Object.keys(pa), ...Object.keys(pb)])) {
      if (k === 'played') continue;
      const x = pa[k], y = pb[k];
      if (!x || !y) { out[k] = x || y; continue; }
      out[k] = (y.score > x.score || (y.score === x.score && y.ms < x.ms)) ? y : x;
    }
    return out;
  }

  function pickGame(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    return (Number(b.updatedAt) || 0) > (Number(a.updatedAt) || 0) ? b : a;
  }

  /** Voeg twee momentopnames samen. Volgorde maakt niet uit, behalve bij een gelijke stand. */
  function merge(local, remote) {
    const a = obj(local), b = obj(remote);
    const bIsNewer = (Number(b.updatedAt) || 0) > (Number(a.updatedAt) || 0);
    const rm = mergeRoadmap(a, b);
    return {
      v: 1,
      roadmap: rm.roadmap,
      roadmapReset: rm.roadmapReset,
      puzzles: mergePuzzles(a.puzzles, b.puzzles, bIsNewer),
      history: mergeHistory(a.history, b.history),
      notation: mergeNotation(a.notation, b.notation),
      game: pickGame(a.game, b.game),
      updatedAt: Math.max(Number(a.updatedAt) || 0, Number(b.updatedAt) || 0),
    };
  }

  /** Zijn twee momentopnames inhoudelijk gelijk (zonder tijdstempel)? */
  function same(a, b) {
    const strip = s => JSON.stringify({ ...obj(s), updatedAt: 0 });
    return strip(a) === strip(b);
  }

  const Merge = { merge, same, mergeRoadmap, mergePuzzles, mergeHistory, mergeNotation, pickGame };

  if (typeof module !== 'undefined' && module.exports) { module.exports = Merge; return; }

  // ------------------------------------------------------------ browser

  const CFG = root.SCHAAKCOACH_CONFIG || {};
  const enabled = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  const TABLE = CFG.table || 'schaakcoach_progress';
  const $ = id => document.getElementById(id);

  const read = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? fallback : v; } catch (err) { return fallback; } };
  const write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (err) { /* negeren */ } };

  function snapshot() {
    return {
      v: 1,
      roadmap: root.Roadmap ? root.Roadmap.clean(read(KEYS.roadmap, {})) : read(KEYS.roadmap, {}),
      roadmapReset: Number(read(KEYS.roadmapReset, 0)) || 0,
      puzzles: read(KEYS.puzzles, { solved: {}, streak: 0, best: 0 }),
      history: read(KEYS.history, []),
      notation: read(KEYS.notation, {}),
      game: read(KEYS.game, null),
      updatedAt: Number(read(KEYS.meta, {}).changedAt) || 0,
    };
  }

  function applyLocal(s) {
    write(KEYS.roadmap, s.roadmap);
    write(KEYS.roadmapReset, s.roadmapReset || 0);
    write(KEYS.puzzles, s.puzzles);
    write(KEYS.history, s.history);
    write(KEYS.notation, s.notation || {});
    if (s.game) write(KEYS.game, s.game);
  }

  let client = null;
  let user = null;
  let state = 'off'; // off | out | syncing | ok | error
  let lastSync = 0;
  let lastError = '';
  let pushTimer = null;
  let running = null;

  function setState(s, err) {
    state = s;
    if (err) lastError = err;
    renderButton();
    renderPanel();
  }

  function loadLib() {
    if (root.supabase) return Promise.resolve(root.supabase);
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js';
      s.crossOrigin = 'anonymous';
      s.onload = () => (root.supabase ? resolve(root.supabase) : reject(new Error('Supabase niet geladen')));
      s.onerror = () => reject(new Error('Kon de inlogmodule niet laden (geen internet?)'));
      document.head.appendChild(s);
    });
  }

  /**
   * Synchroniseer: haal de opgeslagen voortgang op, voeg samen met die van dit apparaat,
   * schrijf het resultaat terug naar beide. Meldt via het event 'schaakcoach:synced' wat er veranderde.
   */
  async function syncNow() {
    if (!client || !user) return;
    if (running) return running;
    running = (async () => {
      setState('syncing');
      try {
        const { data: row, error } = await client.from(TABLE).select('data').eq('user_id', user.id).maybeSingle();
        if (error) throw error;
        const local = snapshot();
        const remote = row && row.data ? row.data : null;
        if (remote && root.Roadmap) remote.roadmap = root.Roadmap.clean(remote.roadmap); // oude ladder weglaten
        const merged = remote ? merge(local, remote) : local;
        merged.updatedAt = Math.max(merged.updatedAt, Date.now());
        if (!remote || !same(remote, merged)) {
          const { error: e2 } = await client.from(TABLE).upsert({ user_id: user.id, data: merged, updated_at: new Date().toISOString() });
          if (e2) throw e2;
        }
        const localChanged = !same(local, merged);
        const gameChanged = JSON.stringify(local.game) !== JSON.stringify(merged.game);
        if (localChanged) applyLocal(merged);
        write(KEYS.meta, { changedAt: merged.updatedAt });
        lastSync = Date.now();
        setState('ok');
        if (localChanged) document.dispatchEvent(new CustomEvent('schaakcoach:synced', { detail: { gameChanged } }));
      } catch (err) {
        console.error(err);
        setState('error', err && err.message ? err.message : String(err));
      } finally {
        running = null;
      }
    })();
    return running;
  }

  /** Iets veranderd aan de voortgang: noteer het tijdstip en synchroniseer even later. */
  function changed(opts) {
    if (opts && opts.roadmapReset) write(KEYS.roadmapReset, Date.now());
    write(KEYS.meta, { changedAt: Date.now() });
    if (!client || !user) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(syncNow, opts && opts.now ? 0 : 1500);
  }

  async function init() {
    renderButton();
    if (!enabled) return;
    try {
      const lib = await loadLib();
      client = lib.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'schaakcoach-auth' },
      });
      const { data } = await client.auth.getSession();
      user = data.session ? data.session.user : null;
      setState(user ? 'ok' : 'out');
      client.auth.onAuthStateChange((ev, session) => {
        const was = user && user.id;
        user = session ? session.user : null;
        setState(user ? (state === 'syncing' ? 'syncing' : 'ok') : 'out');
        if (user && user.id !== was) syncNow();
      });
      if (user) syncNow();
      document.addEventListener('visibilitychange', () => {
        if (!user) return;
        if (document.visibilityState === 'visible') syncNow();
        else if (pushTimer) { clearTimeout(pushTimer); syncNow(); }
      });
      window.addEventListener('online', () => { if (user) syncNow(); });
    } catch (err) {
      setState('error', err.message || String(err));
    }
  }

  // ------------------------------------------------------------ knop en venster

  function renderButton() {
    const b = $('btnAccount');
    if (!b) return;
    b.hidden = !enabled;
    if (!enabled) return;
    const label = user ? (user.email || 'Account').split('@')[0] : 'Inloggen';
    b.querySelector('.acc-label').textContent = label;
    b.dataset.state = state;
    b.title = user ? `Ingelogd als ${user.email}` : 'Log in om je voortgang op al je apparaten te hebben';
  }

  const timeStr = t => new Date(t).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
  let pendingEmail = '';
  let panelMsg = '';

  function renderPanel() {
    const p = $('accountBody');
    if (!p) return;
    if (!user) {
      p.innerHTML = pendingEmail ? `
        <p>We stuurden een mail naar <b>${escapeHtml(pendingEmail)}</b>. Klik op de link in de mail om in te loggen. Staat er een code in de mail, dan kun je die ook hier invullen.</p>
        <form id="accCodeForm" class="acc-form">
          <input id="accCode" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="Code uit de mail" required>
          <button class="btn primary" type="submit">Inloggen</button>
        </form>
        <p class="note">${panelMsg || 'Geen mail? Kijk in je spam, of'} <button class="linkish" id="accRestart" type="button">gebruik een ander adres</button>.</p>` : `
        <p>Log in met je e-mailadres. Dan heb je je sterren, puzzels, statistiek en je lopende partij op al je apparaten, zoals je gsm en je laptop.</p>
        <form id="accEmailForm" class="acc-form">
          <input id="accEmail" type="email" autocomplete="email" placeholder="jij@voorbeeld.nl" required>
          <button class="btn primary" type="submit">Stuur link</button>
        </form>
        <p class="note">${panelMsg || 'Geen wachtwoord nodig: je krijgt een inloglink per mail. Je voortgang op dit apparaat blijft bewaard en wordt samengevoegd.'}</p>`;
      return;
    }
    const status = {
      syncing: 'Bezig met synchroniseren…',
      ok: lastSync ? `Gesynchroniseerd om ${timeStr(lastSync)}.` : 'Ingelogd.',
      error: `Synchroniseren lukte niet: ${escapeHtml(lastError)}`,
    }[state] || '';
    p.innerHTML = `
      <p>Ingelogd als <b>${escapeHtml(user.email || '')}</b>.</p>
      <p class="acc-status" data-state="${state}">${status}</p>
      <p class="note">Je voortgang wordt vanzelf gedeeld: na elke partij en puzzel, en als je de app opent. Op je andere apparaat log je in met hetzelfde e-mailadres.</p>
      <div class="acc-actions">
        <button class="btn" id="accSync" type="button">Nu synchroniseren</button>
        <button class="btn" id="accLogout" type="button">Uitloggen</button>
      </div>`;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  function openPanel() {
    const d = $('accountDialog');
    if (!d) return;
    panelMsg = '';
    renderPanel();
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    const f = d.querySelector('input');
    if (f) f.focus();
  }

  document.addEventListener('click', e => {
    if (e.target.closest('#btnAccount')) { openPanel(); return; }
    if (e.target.closest('#accClose')) { $('accountDialog').close(); return; }
    if (e.target.closest('#accSync')) { syncNow(); return; }
    if (e.target.closest('#accRestart')) { pendingEmail = ''; panelMsg = ''; renderPanel(); return; }
    if (e.target.closest('#accLogout')) {
      client.auth.signOut().then(() => { pendingEmail = ''; setState('out'); });
    }
  });

  document.addEventListener('submit', async e => {
    if (e.target.id === 'accEmailForm') {
      e.preventDefault();
      const email = $('accEmail').value.trim();
      const btn = e.target.querySelector('button');
      btn.disabled = true;
      const redirect = location.origin + location.pathname;
      const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect, shouldCreateUser: true } });
      btn.disabled = false;
      if (error) { panelMsg = `Dat lukte niet: ${escapeHtml(error.message)}`; renderPanel(); return; }
      pendingEmail = email;
      panelMsg = '';
      renderPanel();
      const c = $('accCode'); if (c) c.focus();
    }
    if (e.target.id === 'accCodeForm') {
      e.preventDefault();
      const token = $('accCode').value.replace(/\s/g, '');
      const btn = e.target.querySelector('button');
      btn.disabled = true;
      const { error } = await client.auth.verifyOtp({ email: pendingEmail, token, type: 'email' });
      btn.disabled = false;
      if (error) { panelMsg = 'Die code klopt niet of is verlopen.'; renderPanel(); return; }
      pendingEmail = '';
      panelMsg = '';
      renderPanel();
    }
  });

  root.Sync = Object.assign({ init, changed, syncNow, get enabled() { return enabled; }, get user() { return user; } }, Merge);
})(typeof window !== 'undefined' ? window : globalThis);
