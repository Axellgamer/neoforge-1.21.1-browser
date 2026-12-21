
(() => {
  'use strict';
  const KEY = 'eagler-lastrun', RELOADS = 'eagler-reloads';
  const dm = navigator.deviceMemory || 0, hc = navigator.hardwareConcurrency || 0, MB = (x) => Math.round(x / 1048576);
  const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };
  let note = null, noteTimer = 0;
  function say(text, ms) { // one small line at the top; never blocks the mouse
    if (!note) {
      note = document.createElement('div');
      note.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);max-width:90vw;z-index:2147483647;background:#000c;color:#fc8;font:13px/1.4 system-ui,sans-serif;padding:6px 12px;border:1px solid #a63;border-radius:4px;pointer-events:none;text-align:center';
      document.body.appendChild(note);
    }
    note.textContent = text; note.style.display = 'block';
    clearTimeout(noteTimer); if (ms) noteTimer = setTimeout(() => { note.style.display = 'none'; }, ms);
  }
  let lastSave = 0;
  function saveWorld() { // ask the server worker to write the world to IndexedDB (at most every 20 s)
    const now = Date.now(); if (now - lastSave < 20000) return; lastSave = now;
    try { if (window.EP && EP.sp && EP.sp.port) EP.sp.post({ t: 'save', s: '' }); } catch (e) { }
  }

  // What the previous run left behind: if it did not end through pagehide, the browser or system killed it.
  let prev = null; try { prev = JSON.parse(ls.get(KEY) || 'null'); } catch (e) { }
  if (prev && !prev.clean) {
    const why = prev.fatal ? 'internal error: ' + String(prev.fatal).slice(0, 140)
      : prev.hidden ? 'the tab was in the background (the browser probably discarded it to free memory)'
      : prev.limit && prev.used / prev.limit > 0.8 ? 'the JavaScript heap was nearly full'
      : 'the tab was closed by the browser or system, most likely out of memory';
    const info = 'heap ' + prev.used + '/' + prev.limit + ' MB, ' + (prev.dm || '?') + ' GB device, ' + prev.workers + ' mesh worker(s), up ' + Math.round(prev.up / 60) + ' min';
    console.warn('[guard] last run ended unexpectedly: ' + why + ' (' + info + ')');
    window.eaglerLastRun = prev;
    say('Last session ended unexpectedly: ' + why + '. (' + info + ')', 25000);
  }
  const t0 = Date.now();
  const rec = { clean: false, fatal: '', hidden: false, used: 0, limit: 0, dm, hc, workers: 0, up: 0, t: 0 };
  function write() {
    const m = performance.memory;
    if (m) { rec.used = MB(m.usedJSHeapSize); rec.limit = MB(m.jsHeapSizeLimit); }
    rec.hidden = document.visibilityState === 'hidden'; rec.workers = (window.EP && EP.meshWorkers) || 0;
    rec.up = (Date.now() - t0) / 1000; rec.t = Date.now();
    ls.set(KEY, JSON.stringify(rec));
  }
  write(); setInterval(() => {
    write();
    if (rec.limit && rec.used / rec.limit > 0.85) { saveWorld(); say('Memory is almost full (' + rec.used + ' of ' + rec.limit + ' MB). Lower the Render Distance in Options or reload soon.', 15000); }
  }, 5000);
  window.addEventListener('pagehide', () => { rec.clean = true; write(); });

  // A fatal error: remember it (shown after the next start) and tell the player once. Normal boot noise does not match.
  const FATAL = /Uncaught RuntimeError|worker failed to start|\[(?:server|mesh\d+) worker\]|\[Boot\] CRASH|OutOfMemory|memory access out of bounds|dereferencing a null pointer|RuntimeError: unreachable/;
  let told = 0;
  function fatal(text) {
    rec.fatal = String(text).split('\n')[0]; write(); saveWorld();
    if (Date.now() - told > 30000) { told = Date.now(); say('The game hit an internal error. If it freezes, reload the page.', 12000); }
  }
  const orig = console.error;
  console.error = function () { orig.apply(console, arguments); try { const t = Array.prototype.join.call(arguments, ' '); if (FATAL.test(t)) fatal(t); } catch (e) { } };
  window.addEventListener('error', (e) => { try { const t = String(e.message || e.error); if (/RuntimeError|out of memory|memory access|unreachable|null pointer/i.test(t)) fatal(t); } catch (x) { } });
  window.addEventListener('unhandledrejection', (e) => { try { const t = String(e.reason && e.reason.message || e.reason); if (/RuntimeError|out of memory|memory access|unreachable|null pointer/i.test(t)) fatal(t); } catch (x) { } });

  // The GPU lost the WebGL context (out of GPU memory, driver reset): the picture stays dead, so save and reload.
  const cv = document.getElementById('game');
  if (cv) {
    const reload = () => {
      let r = []; try { r = JSON.parse(sessionStorage.getItem(RELOADS) || '[]').filter((x) => Date.now() - x < 90000); } catch (e) { }
      if (r.length >= 2) { say('Graphics keep failing. Close other tabs or lower the Render Distance, then reload.', 0); return; }
      r.push(Date.now()); try { sessionStorage.setItem(RELOADS, JSON.stringify(r)); } catch (e) { }
      location.reload();
    };
    cv.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); rec.fatal = 'webgl context lost'; write(); saveWorld();
      say('The graphics context was lost (GPU memory ran out or the driver reset). Saving and reloading...', 0);
      setTimeout(reload, 5000);
    }, false);
  }
})();
