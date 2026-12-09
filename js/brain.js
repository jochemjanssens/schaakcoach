/*
 * Brain: al het rekenwerk (engine en coach) in een Web Worker, zodat de pagina
 * niet bevriest terwijl de computer nadenkt.
 *
 * Hetzelfde bestand draait op twee plekken:
 *  - in de pagina: maakt de worker aan en biedt Brain.run(op, ...args) -> Promise
 *  - in de worker: laadt chess/engine/coach en voert de opdrachten uit
 * Lukt een worker niet (bijvoorbeeld bij openen via file://), dan rekent de
 * pagina zelf, net als vroeger.
 */
(function (root) {
  'use strict';

  const inWorker = typeof document === 'undefined' && typeof importScripts === 'function';
  if (inWorker) importScripts('chess.js', 'engine.js', 'coach.js');

  const isMate = s => Math.abs(s) > root.Engine.MATE - 1000;
  const mateIn = s => Math.ceil((root.Engine.MATE - Math.abs(s)) / 2);
  const legal = (g, m) => m && g.moves().find(x => root.Chess.util.sameMove(x, m));

  // Opdrachten. Stellingen gaan als FEN heen en weer, zetten als gewone objecten.
  const OPS = {
    /** Zet van de computertegenstander. */
    choose(fen, cfg, keys) {
      return root.Engine.chooseMove(new root.Chess(fen), cfg, keys);
    },
    /** Beoordeling van een zet van de speler. */
    analyze(fen, move, ctx) {
      const g = new root.Chess(fen);
      return root.Coach.analyze(g, legal(g, move), ctx);
    },
    /** Beste zet zoeken. */
    think(fen, opts) {
      return root.Engine.think(new root.Chess(fen), opts);
    },
    /** Is een afwijkende zet in een puzzel even sterk als de oplossing? */
    puzzleCheck(fen, move, expected, left) {
      const g = new root.Chess(fen);
      const best = root.Engine.think(g, { maxDepth: 6, timeMs: 600, minDepth: 4 });
      const d = Math.max(3, best.depth - 1);
      const mine = root.Engine.evalAfterMove(g, legal(g, move), d);
      let ref = best.score;
      if (expected) ref = Math.max(ref, root.Engine.evalAfterMove(g, legal(g, expected), d).score);
      const ok = isMate(ref) && ref > 0
        ? isMate(mine.score) && mine.score > 0 && mateIn(mine.score) <= left
        : mine.score >= ref - 60 && mine.score >= 150;
      return { ok, reply: mine.reply[0] || null };
    },
  };

  if (inWorker) {
    root.onmessage = e => {
      const { id, op, args } = e.data;
      try { root.postMessage({ id, result: OPS[op](...args) }); }
      catch (err) { root.postMessage({ id, error: String(err && err.stack || err) }); }
    };
    return;
  }

  // ------------------------------------------------------------ pagina-kant
  const SCRIPT = document.currentScript && document.currentScript.src;
  let worker = null;
  let local = !SCRIPT || typeof Worker === 'undefined';
  let seq = 0;
  const pending = new Map(); // id -> { op, args, resolve, reject }

  function runLocal(job) {
    // Even wachten zodat de pagina eerst een "denkt na"-melding kan tonen.
    setTimeout(() => {
      try { job.resolve(OPS[job.op](...job.args)); } catch (err) { job.reject(err); }
    }, 30);
  }

  function fallBack() {
    local = true;
    if (worker) { try { worker.terminate(); } catch (err) { /* negeren */ } }
    worker = null;
    const jobs = [...pending.values()];
    pending.clear();
    jobs.forEach(runLocal);
  }

  function start() {
    if (local) return;
    try {
      worker = new Worker(SCRIPT);
    } catch (err) { fallBack(); return; }
    worker.onmessage = e => {
      const job = pending.get(e.data.id);
      if (!job) return;
      pending.delete(e.data.id);
      if (e.data.error) job.reject(new Error(e.data.error));
      else job.resolve(e.data.result);
    };
    worker.onerror = ev => { if (ev && ev.preventDefault) ev.preventDefault(); fallBack(); };
  }

  /** Voer een opdracht uit; geeft een Promise met het resultaat. */
  function run(op, ...args) {
    return new Promise((resolve, reject) => {
      const job = { op, args, resolve, reject };
      if (local) { runLocal(job); return; }
      if (!worker) start();
      if (local) { runLocal(job); return; }
      const id = ++seq;
      pending.set(id, job);
      worker.postMessage({ id, op, args });
    });
  }

  /** Stop lopend rekenwerk (bijvoorbeeld bij een nieuwe partij). Openstaande resultaten vervallen. */
  function cancel() {
    if (local || !worker || !pending.size) return;
    worker.terminate();
    worker = null;
    pending.clear();
    start();
  }

  root.Brain = { run, cancel, get usesWorker() { return !local && !!worker; } };
  start();
})(typeof window !== 'undefined' ? window : self);
