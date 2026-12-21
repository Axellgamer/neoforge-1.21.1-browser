// eagler-platform.js - the browser side of the Eagler 1.21.1 port ("EP").
// The Java side (fake LWJGL in eagler.platform / org.lwjgl.*) calls these functions through @JSBody.
// Pointers are int addresses into the wasm linear memory (EP.mem, set from installImports).
(function () {
  'use strict';
  const EP = {};
  globalThis.EP = EP;
  // 9r: switches from the start-up settings screen (works when the page has no query string, e.g. opened as data:text/html)
  EP.qs = () => (typeof location !== 'undefined' && location.search ? location.search : '') + '&' + ((typeof self !== 'undefined' && self.__EAGLER_FLAGS) || '');

  // ------------------------------------------------------------------ crash overlay
  // A crash in the game (or its server worker) otherwise just freezes the page ("Saving world"). Show what the console
  // got, so it can be copied and sent. Page only (workers relay their console output here).
  try { Error.stackTraceLimit = 80; } catch (x) { }
  if (typeof document !== 'undefined') {
    const buf = []; let timer = 0, box = null, from = -1;
    // 9l: debug only - open the page with ?errorbox (or #errorbox) to see the red box with the error text
    let ERRBOX = false;
    try { ERRBOX = /[?&#]errorbox\b/.test(location.search + location.hash) || localStorage.getItem('eagler-errorbox') === '1'; } catch (x) { }
    const PAT = /\[Eagler\]|Reported exception|Exception in server tick|unexpected exception|RuntimeError|Crash report|\bCRASH\b|OutOfMemory|StackOverflow|unreachable|Mixin application failed|worker failed|memory access out of bounds|dereferencing a null/i;
    const show = () => {
      timer = 0;
      if (box) box.remove();
      box = document.createElement('div');
      box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;max-height:45vh;overflow:auto;z-index:2147483647;background:#300d;color:#fdd;font:12px/1.35 monospace;padding:8px;border:1px solid #f66;white-space:pre-wrap;user-select:text';
      const head = document.createElement('div');
      head.textContent = 'The game reported an error (select and copy the text below, or press Esc here to hide it).';
      head.style.cssText = 'font-weight:bold;margin-bottom:4px';
      const body = document.createElement('div');
      const st = Math.max(0, from < 0 ? buf.length - 25 : from);
      body.textContent = buf.slice(st, st + 25).map((l) => String(l).slice(0, 6000)).join('\n');
      const btn = document.createElement('button');
      btn.textContent = 'Close'; btn.style.cssText = 'float:right;margin-left:8px';
      btn.onclick = () => { box.remove(); box = null; buf.length = 0; from = -1; };
      box.append(btn, head, body);
      document.body.appendChild(box);
    };
    const note = (t) => {
      if (t.indexOf('itemHas BELT_FIRST_SHAFT=false') >= 0) return;
      buf.push(t);
      if (buf.length > 80) { buf.shift(); if (from > 0) from--; }
      if (ERRBOX && PAT.test(t) && !timer) { if (from < 0) from = buf.length - 1; timer = setTimeout(show, 1500); }
    };
    const orig = console.error;
    console.error = function () { orig.apply(console, arguments); try { note(Array.prototype.join.call(arguments, ' ')); } catch (e) { } };
    window.addEventListener('error', (e) => { try { note('RuntimeError? ' + (e.message || e.error)); } catch (x) { } });
    window.addEventListener('unhandledrejection', (e) => { try { note('RuntimeError? unhandled ' + (e.reason && e.reason.stack || e.reason)); } catch (x) { } });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box && e.target === box) { box.remove(); box = null; } });
    EP.testOverlay = () => console.error('Reported exception thrown! (test)');
  }

  // ------------------------------------------------------------------ memory
  EP.mem = null;
  let memBuf = null, U8 = null, I32 = null, U32 = null, F32 = null, U16 = null, I16 = null, I8 = null;
  function views() {
    if (memBuf !== EP.mem.buffer) {
      memBuf = EP.mem.buffer;
      U8 = new Uint8Array(memBuf); I8 = new Int8Array(memBuf);
      U16 = new Uint16Array(memBuf); I16 = new Int16Array(memBuf);
      I32 = new Int32Array(memBuf); U32 = new Uint32Array(memBuf); F32 = new Float32Array(memBuf);
    }
  }
  // typed view + element offset for a GL pixel/data type at address ptr
  function viewFor(type, ptr) {
    views();
    switch (type) {
      case 0x1406: return [F32, ptr >> 2];            // FLOAT
      case 0x1405: case 0x8368: case 0x84FA: return [U32, ptr >> 2]; // UNSIGNED_INT, _2_10_10_10_REV, _24_8
      case 0x1404: return [I32, ptr >> 2];            // INT
      case 0x1403: case 0x8363: case 0x8033: case 0x8034: case 0x140B: return [U16, ptr >> 1]; // USHORT, 565, 4444, 5551, HALF
      case 0x1402: return [I16, ptr >> 1];            // SHORT
      case 0x1400: return [I8, ptr];                  // BYTE
      default: return [U8, ptr];                      // UNSIGNED_BYTE etc.
    }
  }
  function cstr(ptr, len) {
    views();
    let end = ptr;
    if (len >= 0) end = ptr + len; else while (U8[end]) end++;
    return new TextDecoder().decode(U8.subarray(ptr, end));
  }

  // ------------------------------------------------------------------ scheduler
  // TeaVM schedules every green-thread handoff with setTimeout, which browsers clamp to >= 4 ms once nested.
  // Minecraft's chunk system does thousands of handoffs, so zero-delay events go through a MessageChannel
  // (not clamped); real timers still use setTimeout.
  EP.installFastScheduler = function (imp) {
    const a = imp.teavmAsync;
    if (!a || a.__eagler) return;
    const origOffer = a.offer, origKill = a.kill;
    const queue = [], cancelled = new Set();
    let nextId = -1, scheduled = false;
    const ch = new MessageChannel();
    // MessageChannel tasks can starve the browser's timer queue (a 5 ms setTimeout was measured at 1-15 s while
    // the game ran), which delays Thread.sleep, network timers and anything else on setTimeout. So at least once per
    // 16 ms the next batch goes through setTimeout(0): every timer that is already due runs before it.
    let lastYield = performance.now();
    const run = (fromTimer) => {
      scheduled = false;
      if (fromTimer) lastYield = performance.now();
      const batch = queue.splice(0, queue.length);
      for (let i = 0; i < batch.length; i++) {
        const [id, inst, fn] = batch[i];
        if (cancelled.delete(id)) continue;
        try { fn(inst); } catch (e) {
          // keep the remaining events; report the error asynchronously
          queue.unshift(...batch.slice(i + 1));
          if (!scheduled) schedule();
          throw e;
        }
      }
    };
    const runTimer = () => run(true);
    ch.port1.onmessage = () => run(false);
    function schedule() {
      scheduled = true;
      if (performance.now() - lastYield > 16) setTimeout(runTimer, 0); else ch.port2.postMessage(0);
    }
    a.offer = function (inst, fn, time) {
      if (time - Date.now() > 0) return origOffer(inst, fn, time);
      const id = nextId--;
      queue.push([id, inst, fn]);
      if (!scheduled) schedule();
      return id;
    };
    a.kill = function (id) { if (typeof id === 'number' && id < 0) cancelled.add(id); else origKill(id); };
    a.__eagler = true;
  };

  // ------------------------------------------------------------------ Rust noise (NormalNoise.getValue)
  // rustnoise/src/lib.rs compiled to wasm (4.6 KB, no imports). Same IEEE-754 double operations in the same order as the
  // Java code, so the results are identical bit for bit (verified against the vanilla classes on a JVM, see the docs).
  // Modes: ?rn=0 off, ?rncheck runs Rust and Java and counts differences. Only where a synchronous compile is allowed
  // (workers); on the page's main thread the Java code is used.
  EP.rn = (function () {
    const B64 = 'AGFzbQEAAAABHARgAAF/YAd/f39/f3x8AGAEf3x8fAF8YAF/AX8DBwYAAAECAwAFBAEAkwIGCQF/AUGAgMAACwdVBwZtZW1vcnkCAAhoZWFwX3B0cgAACWhlYXBfc2l6ZQABC25vaXNlX2JhdGNoAAIMbm9ybWFsX3ZhbHVlAAMIcmVnaXN0ZXIABAlzdGFnZV9wdHIABQqgHwYIAEHAgcCAAAsHAEGAgIAEC68IBwR8AX8CfAF/AXwDfwV8AkAgA0UNACABKwMQIQcgASsDCCEIIAErAwAhCQNAIAkgAisDAKAiCvwCIgEgCiABt2NrIQsgByACQRBqKwMAoCIM/AIiASAMIAG3Y2shASAIIAJBCGorAwCgIg0gDfwCIg4gDSAOt2NrIg63oSENRAAAAAAAAAAAIQ8CQCAFRAAAAAAAAAAAYQ0AIAUgBiANIAYgDWMbIA0gBkQAAAAAAAAAAGYbIAWjRAAAAKDy13o+oCIP/AIiECAPIBC3Y2u3oiEPCyAEIAogC7ehIgogACABIAAgDiAAIAtB/wFxai0AAGoiEUH/AXFqLQAAaiISQf8BcWotAABBD3FBDGwiECgCgIDAgAC3oiANIA+hIg8gECgChIDAgAC3oqAgDCABt6EiDCAQKAKIgMCAALeioCITIAogCiAKoqIgCiAKRAAAAAAAABhAokQAAAAAAAAuwKCiRAAAAAAAACRAoKIiFCAKRAAAAAAAAPC/oCIVIAAgASAAIA4gACALQQFqQf8BcWotAABqIg5B/wFxai0AAGoiEEH/AXFqLQAAQQ9xQQxsIgsoAoCAwIAAt6IgDyALKAKEgMCAALeioCAMIAsoAoiAwIAAt6KgIBOhoqAiEyANIA0gDaKiIA0gDUQAAAAAAAAYQKJEAAAAAAAALsCgokQAAAAAAAAkQKCiIhYgCiAAIAEgACARQQFqQf8BcWotAABqIhFB/wFxai0AAEEPcUEMbCILKAKAgMCAALeiIA9EAAAAAAAA8L+gIg0gCygChIDAgAC3oqAgDCALKAKIgMCAALeioCIXIBQgFSAAIAEgACAOQQFqQf8BcWotAABqIgtB/wFxai0AAEEPcUEMbCIBKAKAgMCAALeiIA0gASgChIDAgAC3oqAgDCABKAKIgMCAALeioCAXoaKgIBOhoqAiEyAMIAwgDKKiIAwgDEQAAAAAAAAYQKJEAAAAAAAALsCgokQAAAAAAAAkQKCiIAogACASQQFqQf8BcWotAABBD3FBDGwiASgCgIDAgAC3oiAPIAEoAoSAwIAAt6KgIAxEAAAAAAAA8L+gIgwgASgCiIDAgAC3oqAiFyAUIBUgACAQQQFqQf8BcWotAABBD3FBDGwiASgCgIDAgAC3oiAPIAEoAoSAwIAAt6KgIAwgASgCiIDAgAC3oqAgF6GioCIPIBYgCiAAIBFBAWpB/wFxai0AAEEPcUEMbCIBKAKAgMCAALeiIA0gASgChIDAgAC3oqAgDCABKAKIgMCAALeioCIKIBQgFSAAIAtBAWpB/wFxai0AAEEPcUEMbCIBKAKAgMCAALeiIA0gASgChIDAgAC3oqAgDCABKAKIgMCAALeioCAKoaKgIA+hoqAgE6GioDkDACACQRhqIQIgBEEIaiEEIANBf2oiAw0ACwsL7hUOAX8BfAJ/A3wBfwF8AX4BfAJ/AXwBfwN8A38FfCAAQbiBwIQAaiEERAAAAAAAAAAAIQUCQAJAIABBwIHAhABqIgYoAAAiBw0AIABB2IHAhABqIQBEAAAAAAAAAAAhCAwBCyAGKwAIIQkgBisAECEKRAAAAAAAAAAAIQggByELIAYhAANAAkAgAEEYaigAAEUNACADIAmiIgwgDEQAAAAAAABgPqJEAAAAAAAA4D+gIgz8BiINIAwgDbljrX25RAAAAAAAAIBBoqEgAEE4aisAAKAiDvwCIg8gDiAPt2NrIQ8gASAJoiIMIAxEAAAAAAAAYD6iRAAAAAAAAOA/oCIM/AYiDSAMIA25Y619uUQAAAAAAACAQaKhIABBKGorAACgIgz8AiIQIAwgELdjayEQIAIgCaIiESARRAAAAAAAAGA+okQAAAAAAADgP6AiEfwGIg0gESANuWOtfblEAAAAAAAAgEGioSAAQTBqKwAAoCIRIBH8AiISIBEgErdjayISt6EhEUQAAAAAAAAAACETIABBIGorAAAhFAJAIAlEAAAAAAAAAACiIhVEAAAAAAAAAABhDQAgFSARIBWjRAAAAKDy13o+oCIT/AIiFiATIBa3Y2u3oiETCyAIIAogFCAMIBC3oSIMIAAgDyAAIBIgACAQQf8BcWpBwABqLQAAaiIXQf8BcWpBwABqLQAAaiIYQf8BcWpBwABqLQAAQQ9xQQxsIhYoAoCAwIAAt6IgESAToSITIBYoAoSAwIAAt6KgIA4gD7ehIg4gFigCiIDAgAC3oqAiGSAMIAwgDKKiIAwgDEQAAAAAAAAYQKJEAAAAAAAALsCgokQAAAAAAAAkQKCiIhUgDEQAAAAAAADwv6AiGiAAIA8gACASIAAgEEEBakH/AXFqQcAAai0AAGoiEkH/AXFqQcAAai0AAGoiFkH/AXFqQcAAai0AAEEPcUEMbCIQKAKAgMCAALeiIBMgECgChIDAgAC3oqAgDiAQKAKIgMCAALeioCAZoaKgIhkgESARIBGioiARIBFEAAAAAAAAGECiRAAAAAAAAC7AoKJEAAAAAAAAJECgoiIbIAwgACAPIAAgF0EBakH/AXFqQcAAai0AAGoiF0H/AXFqQcAAai0AAEEPcUEMbCIQKAKAgMCAALeiIBNEAAAAAAAA8L+gIhEgECgChIDAgAC3oqAgDiAQKAKIgMCAALeioCIcIBUgGiAAIA8gACASQQFqQf8BcWpBwABqLQAAaiIQQf8BcWpBwABqLQAAQQ9xQQxsIg8oAoCAwIAAt6IgESAPKAKEgMCAALeioCAOIA8oAoiAwIAAt6KgIByhoqAgGaGioCIZIA4gDiAOoqIgDiAORAAAAAAAABhAokQAAAAAAAAuwKCiRAAAAAAAACRAoKIgDCAAIBhBAWpB/wFxakHAAGotAABBD3FBDGwiDygCgIDAgAC3oiATIA8oAoSAwIAAt6KgIA5EAAAAAAAA8L+gIg4gDygCiIDAgAC3oqAiHCAVIBogACAWQQFqQf8BcWpBwABqLQAAQQ9xQQxsIg8oAoCAwIAAt6IgEyAPKAKEgMCAALeioCAOIA8oAoiAwIAAt6KgIByhoqAiEyAbIAwgACAXQQFqQf8BcWpBwABqLQAAQQ9xQQxsIg8oAoCAwIAAt6IgESAPKAKEgMCAALeioCAOIA8oAoiAwIAAt6KgIgwgFSAaIAAgEEEBakH/AXFqQcAAai0AAEEPcUEMbCIPKAKAgMCAALeiIBEgDygChIDAgAC3oqAgDiAPKAKIgMCAALeioCAMoaKgIBOhoqAgGaGioKKioCEICyAAQagCaiEAIApEAAAAAAAA4D+iIQogCSAJoCEJIAtBf2oiCw0ACyAGIAdBqAJsakEYaiEACyAEKwAAIR0CQCAAKAAAIgtFDQAgA0T+KIFrP0rwP6IhAyACRP4ogWs/SvA/oiECIAFE/iiBaz9K8D+iIQEgACsACCEJIAArABAhCkQAAAAAAAAAACEFA0ACQCAAQRhqKAAARQ0AIAMgCaIiDCAMRAAAAAAAAGA+okQAAAAAAADgP6AiDPwGIg0gDCANuWOtfblEAAAAAAAAgEGioSAAQThqKwAAoCIO/AIiDyAOIA+3Y2shDyABIAmiIgwgDEQAAAAAAABgPqJEAAAAAAAA4D+gIgz8BiINIAwgDbljrX25RAAAAAAAAIBBoqEgAEEoaisAAKAiDPwCIhAgDCAQt2NrIRAgAiAJoiIRIBFEAAAAAAAAYD6iRAAAAAAAAOA/oCIR/AYiDSARIA25Y619uUQAAAAAAACAQaKhIABBMGorAACgIhEgEfwCIhIgESASt2NrIhK3oSERRAAAAAAAAAAAIRMgAEEgaisAACEUAkAgCUQAAAAAAAAAAKIiFUQAAAAAAAAAAGENACAVIBEgFaNEAAAAoPLXej6gIhP8AiIWIBMgFrdja7eiIRMLIAUgCiAUIAwgELehIgwgACAPIAAgEiAAIBBB/wFxakHAAGotAABqIhdB/wFxakHAAGotAABqIhhB/wFxakHAAGotAABBD3FBDGwiFigCgIDAgAC3oiARIBOhIhMgFigChIDAgAC3oqAgDiAPt6EiDiAWKAKIgMCAALeioCIZIAwgDCAMoqIgDCAMRAAAAAAAABhAokQAAAAAAAAuwKCiRAAAAAAAACRAoKIiFSAMRAAAAAAAAPC/oCIaIAAgDyAAIBIgACAQQQFqQf8BcWpBwABqLQAAaiISQf8BcWpBwABqLQAAaiIWQf8BcWpBwABqLQAAQQ9xQQxsIhAoAoCAwIAAt6IgEyAQKAKEgMCAALeioCAOIBAoAoiAwIAAt6KgIBmhoqAiGSARIBEgEaKiIBEgEUQAAAAAAAAYQKJEAAAAAAAALsCgokQAAAAAAAAkQKCiIhsgDCAAIA8gACAXQQFqQf8BcWpBwABqLQAAaiIXQf8BcWpBwABqLQAAQQ9xQQxsIhAoAoCAwIAAt6IgE0QAAAAAAADwv6AiESAQKAKEgMCAALeioCAOIBAoAoiAwIAAt6KgIhwgFSAaIAAgDyAAIBJBAWpB/wFxakHAAGotAABqIhBB/wFxakHAAGotAABBD3FBDGwiDygCgIDAgAC3oiARIA8oAoSAwIAAt6KgIA4gDygCiIDAgAC3oqAgHKGioCAZoaKgIhkgDiAOIA6ioiAOIA5EAAAAAAAAGECiRAAAAAAAAC7AoKJEAAAAAAAAJECgoiAMIAAgGEEBakH/AXFqQcAAai0AAEEPcUEMbCIPKAKAgMCAALeiIBMgDygChIDAgAC3oqAgDkQAAAAAAADwv6AiDiAPKAKIgMCAALeioCIcIBUgGiAAIBZBAWpB/wFxakHAAGotAABBD3FBDGwiDygCgIDAgAC3oiATIA8oAoSAwIAAt6KgIA4gDygCiIDAgAC3oqAgHKGioCITIBsgDCAAIBdBAWpB/wFxakHAAGotAABBD3FBDGwiDygCgIDAgAC3oiARIA8oAoSAwIAAt6KgIA4gDygCiIDAgAC3oqAiDCAVIBogACAQQQFqQf8BcWpBwABqLQAAQQ9xQQxsIg8oAoCAwIAAt6IgESAPKAKEgMCAALeioCAOIA8oAoiAwIAAt6KgIAyhoqAgE6GioCAZoaKgoqKgIQULIABBqAJqIQAgCkQAAAAAAADgP6IhCiAJIAmgIQkgC0F/aiILDQALCyAdIAggBaCiC2MBA39BACEBAkAgAEGAgAhLDQBBACgCwIHIiABBB2pBeHEiAiAAaiIDQYCAgARLDQACQCAARQ0AIAJBwIHAhABqQcCBwIgAIAD8CgAAC0EAIAM2AsCByIgAIAJBCGohAQsgAQsIAEHAgcCIAAsLygEBAEGAgMAAC8ABAQAAAAEAAAAAAAAA/////wEAAAAAAAAAAQAAAP////8AAAAA//////////8AAAAAAQAAAAAAAAABAAAA/////wAAAAABAAAAAQAAAAAAAAD//////////wAAAAD/////AAAAAAEAAAABAAAAAAAAAP////8BAAAAAAAAAAEAAAD/////AAAAAP//////////AQAAAAEAAAAAAAAAAAAAAP////8BAAAA/////wEAAAAAAAAAAAAAAP//////////AH4EbmFtZQAPDnJ1c3Rub2lzZS53YXNtAUYGAAhoZWFwX3B0cgEJaGVhcF9zaXplAgtub2lzZV9iYXRjaAMMbm9ybWFsX3ZhbHVlBAhyZWdpc3RlcgUJc3RhZ2VfcHRyBxIBAA9fX3N0YWNrX3BvaW50ZXIJCgEABy5yb2RhdGEATQlwcm9kdWNlcnMCCGxhbmd1YWdlAQRSdXN0AAxwcm9jZXNzZWQtYnkBBXJ1c3RjHTEuOTcuMCAoMmQ4MTQ0Yjc4IDIwMjYtMDctMDcpAJQBD3RhcmdldF9mZWF0dXJlcwgrC2J1bGstbWVtb3J5Kw9idWxrLW1lbW9yeS1vcHQrFmNhbGwtaW5kaXJlY3Qtb3ZlcmxvbmcrCm11bHRpdmFsdWUrD211dGFibGUtZ2xvYmFscysTbm9udHJhcHBpbmctZnB0b2ludCsPcmVmZXJlbmNlLXR5cGVzKwhzaWduLWV4dA==';
    try {
      const mode = (typeof self.__RN_MODE === 'number') ? self.__RN_MODE
        : (/[?&]rn=0/.test(self.location ? self.location.search : '') ? 0 : /[?&]rncheck/.test(self.location ? self.location.search : '') ? 2 : 1);
      if (mode === 0) return { ok: false };
      const bin = atob(B64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const X = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
      const stage = X.stage_ptr();
      return {
        ok: true, mode,
        reg(blob, n) { new Int8Array(X.memory.buffer, stage, n).set(blob); return X.register(n); },
        v: X.normal_value,
      };
    } catch (e) { return { ok: false, err: String(e) }; }
  })();

  // ------------------------------------------------------------------ resources
  // res.pack: [u32 jsonLength][json {path: [offset, length]}][data]; offsets relative to the data start.
  let packBytes = null, packIndex = null, packDataStart = 0, packList = null;
  EP.loadPack = async function (url, onProgress) {
    const resp = await fetch(url);
    const total = +resp.headers.get('content-length') || 0;
    const reader = resp.body.getReader();
    const chunks = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      if (onProgress) onProgress(got, total);
    }
    const bytes = new Uint8Array(got);
    let o = 0; for (const c of chunks) { bytes.set(c, o); o += c.length; }
    EP.setPack(bytes);
  };
  EP.setPack = function (bytes) {
    packBytes = bytes;
    const jl = new DataView(packBytes.buffer).getUint32(0, true);
    packIndex = JSON.parse(new TextDecoder().decode(packBytes.subarray(4, 4 + jl)));
    packDataStart = 4 + jl;
    packList = Object.keys(packIndex).join('\n');
    packOff = null;
  };
  // 9r: files of mods turned off in the start-up menu (entries [offset, length, "modA,modB"] from tools9r/pack_owners.py)
  // are hidden once self.__EAGLER_MODS_OFF is known; a file several mods ship stays while any of them is on
  let packOff = null;
  const packFilter = () => {
    const off = typeof self.__EAGLER_MODS_OFF === 'string' ? self.__EAGLER_MODS_OFF : '';
    if (off === packOff || !packIndex) return;
    packOff = off;
    if (!off) return;
    const offSet = new Set(off.split(','));
    let n = 0;
    for (const k of Object.keys(packIndex)) {
      const e = packIndex[k];
      if (e.length > 2 && e[2].split(',').every((m) => offSet.has(m))) { delete packIndex[k]; n++; }
    }
    packList = Object.keys(packIndex).join('\n');
    console.log('[EP] hid ' + n + ' resource files of mods turned off');
  };
  EP.res = function (name) {
    if (!packIndex) return null;
    packFilter();
    const e = packIndex[name.replace(/^\/+/, '')];
    if (!e) return null;
    return new Int8Array(packBytes.buffer, packDataStart + e[0], e[1]);
  };
  EP.resIndex = function () { packFilter(); return packList || ''; };
  // Lazily fetched resources (the game's asset index: sounds, music, languages): lazy.json maps a pack path to
  // [size, sha1]; the bytes are fetched from objects/<h2>/<sha1> the first time the game opens the file.
  let lazyIndex = {}, lazyList = '';
  EP.loadLazyIndex = async function (url) {
    try {
      if (typeof url === 'string') { const r = await fetch(url); if (!r.ok) return; lazyIndex = await r.json(); }
      else lazyIndex = url;
      // the asset index wins over the client jar (the jar's title panorama, for example, is a 1x1 placeholder)
      lazyList = Object.keys(lazyIndex).join('\n');
    } catch (e) { console.warn('[EP] no lazy index', e); }
  };
  EP.lazyBase = 'objects/';
  EP.lazyPackBase = 'packs/';
  EP.lazyIndexList = () => lazyList;
  EP.lazySize = (name) => { const e = lazyIndex[name.replace(/^\/+/, '')]; return e ? e[0] : -1; };
  // entries are [size, sha1] (served from objects/<h2>/<sha1>) or [size, sha1, pack, offset] (a slice of packs/<pack>)
  const packCache = new Map(), objCache = new Map();
  // base64 -> bytes without fetch('data:...') (blocked by the artifact frame's content security policy)
  EP.b64 = function (t) {
    t = t.replace(/\s+/g, '');
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(t);
    const out = new Uint8Array(Math.floor(t.length * 3 / 4) - (t.endsWith('==') ? 2 : t.endsWith('=') ? 1 : 0));
    const CH = 1 << 20; let o = 0; // 1M chars (multiple of 4) per atob call
    for (let i = 0; i < t.length; i += CH) {
      const s = atob(t.slice(i, i + CH));
      for (let j = 0; j < s.length; j++) out[o++] = s.charCodeAt(j);
    }
    return out;
  };
  // .txt files hold base64 (hosts that only serve text and media types)
  function fetchBytes(url) {
    return fetch(url).then((r) => { if (!r.ok) throw new Error(url + ': ' + r.status); return url.endsWith('.txt') ? r.text() : r.arrayBuffer(); })
      .then((d) => typeof d === 'string' ? EP.b64(d).buffer : d);
  }
  EP.fetchBytes = fetchBytes;
  EP.fetchLazy = function (name) {
    const e = lazyIndex[name.replace(/^\/+/, '')];
    if (!e) return Promise.resolve(null);
    if (e[2] === 'E' && EP.embeddedBlob) return EP.embeddedBlob.slice(e[3], e[3] + e[0]).arrayBuffer().then((b) => new Int8Array(b), () => null);
    if (EP.soundsBlob && e.length > 4) { // single-file build: slices of the sounds.bin the player picked
      return EP.soundsBlob.slice(e[4], e[4] + e[0]).arrayBuffer().then((b) => new Int8Array(b), () => null);
    }
    if (EP.lazyPackBase === null) return Promise.resolve(null); // no sound files available
    if (e[2]) {
      let p = packCache.get(e[2]);
      if (!p) {
        p = EP.cachedBytes('pack/' + e[2], () => fetchBytes(EP.lazyPackBase + e[2]));
        packCache.set(e[2], p);
        p.catch(() => packCache.delete(e[2]));
        while (packCache.size > 12) packCache.delete(packCache.keys().next().value); // decoded sounds are cached by the game
      }
      return p.then((b) => new Int8Array(b, e[3], e[0]), () => null);
    }
    let p = objCache.get(e[1]);
    if (!p) { p = fetchBytes(EP.lazyBase + e[1].slice(0, 2) + '/' + e[1]).then((b) => new Int8Array(b), () => null); objCache.set(e[1], p); }
    p.then(() => objCache.delete(e[1]));
    return p;
  };


  EP.getPackBytes = () => packBytes;

  // ------------------------------------------------------------------ IndexedDB
  // "fs": the game folder (/mc: options, worlds, servers...) - Java's eagler.fs.Persist restores it at start and
  // writes changed files back. "cache": downloaded game files (hosted build), keyed by build id, so a second start
  // needs no download.
  let dbP = null;
  function idb() {
    if (!dbP) dbP = new Promise((ok, fail) => {
      if (typeof indexedDB === 'undefined') { fail(new Error('no IndexedDB')); return; }
      const r = indexedDB.open('eagler-1.21.1-data', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('fs'); r.result.createObjectStore('cache'); };
      r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error);
    });
    return dbP;
  }
  const req = (q) => new Promise((ok, fail) => { q.onsuccess = () => ok(q.result); q.onerror = () => fail(q.error); });
  const done = (t) => new Promise((ok, fail) => { t.oncomplete = ok; t.onerror = () => fail(t.error); t.onabort = () => fail(t.error); });
  EP.idb = {
    // [path0, bytes0, path1, bytes1, ...] of the stored game folder
    async loadAll() {
      try {
        const d = await idb(); const st = d.transaction('fs').objectStore('fs');
        const [keys, vals] = await Promise.all([req(st.getAllKeys()), req(st.getAll())]);
        const out = []; for (let i = 0; i < keys.length; i++) out.push(keys[i], new Int8Array(vals[i]));
        return out;
      } catch (e) { console.warn('[EP] saved files unavailable', e); return []; }
    },
    // ops: [['put', path, Int8Array] | ['del', path]]; 'del' removes path and everything under path + '/'
    async apply(ops) {
      let d;
      try { d = await idb(); } catch (e) { if (!this.warned) { this.warned = true; console.warn('[EP] no IndexedDB here: worlds are not kept', e); } return; }
      const t = d.transaction('fs', 'readwrite'); const st = t.objectStore('fs');
      for (const [op, path, data] of ops) {
        if (op === 'put') st.put(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), path);
        else { st.delete(path); st.delete(IDBKeyRange.bound(path + '/', path + '/\uffff')); }
      }
      await done(t);
    },
    async cacheGet(key) { try { const d = await idb(); return (await req(d.transaction('cache').objectStore('cache').get(key))) || null; } catch (e) { return null; } },
    async cachePut(key, val) { try { const d = await idb(); const t = d.transaction('cache', 'readwrite'); t.objectStore('cache').put(val, key); await done(t); } catch (e) { console.warn('[EP] cache write failed', e); } },
    // drop cached files of other builds
    async cacheKeep(build) {
      try {
        const d = await idb(); const t = d.transaction('cache', 'readwrite'); const st = t.objectStore('cache');
        for (const k of await req(st.getAllKeys())) if (!String(k).startsWith(build + ':')) st.delete(k);
        await done(t);
      } catch (e) { }
    },
  };
  // Hosted build: fetch through the cache (value: ArrayBuffer of the decoded file).
  EP.cacheBuild = null;
  EP.cachedBytes = async function (name, produce) {
    if (!EP.cacheBuild) return produce();
    const key = EP.cacheBuild + ':' + name;
    const hit = await EP.idb.cacheGet(key);
    if (hit) return hit;
    const b = await produce();
    EP.idb.cachePut(key, b);
    return b;
  };
  // Java side (eagler.fs.Persist)
  EP.persistLoad = function (cb) { EP.idb.loadAll().then((a) => { EP.__restored = a; cb(a.length >> 1); }, () => { EP.__restored = []; cb(0); }); };
  EP.persistPath = (i) => EP.__restored[i * 2];
  EP.persistData = (i) => EP.__restored[i * 2 + 1];
  EP.persistDone = () => { EP.__restored = null; };
  let persistOps = [];
  EP.persistPut = (path, data) => { persistOps.push(['put', path, data]); };
  EP.persistDel = (path) => { persistOps.push(['del', path]); };
  EP.persistCommit = function (cb) {
    const ops = persistOps; persistOps = [];
    if (!ops.length) { cb(true); return; }
    EP.idb.apply(ops).then(() => cb(true), (e) => { console.warn('[EP] saving files failed', e); cb(false); });
  };

  // ------------------------------------------------------------------ integrated server worker
  // The page and the server worker run the same compiled module; EP.sp carries {t, s, d} messages between them
  // (Java side: eagler.sp.SP). Without a worker (?singlethread) the integrated server runs in the page.
  const makeChannel = () => ({
    port: null, isWorker: false, inbox: [], waiter: null,
    available() { return !!this.port; },
    deliver(m) { const w = this.waiter; if (w) { this.waiter = null; Promise.resolve().then(() => w(m)); } else this.inbox.push(m); },
    take(cb) { if (this.inbox.length) { const m = this.inbox.shift(); Promise.resolve().then(() => cb(m)); } else this.waiter = cb; },
    post(m, transfer) { if (this.port) this.port.postMessage(m, transfer || []); },
  });
  EP.sp = makeChannel();
  // chunk meshing worker (Java side: eagler.mesh.MC)
  EP.mc = makeChannel();
  // ------------------------------------------------------------------ multiplayer: TCP streams over Wisp
  // Java servers are reached through a Wisp server (https://github.com/MercuryWorkshop/wisp-protocol): one WebSocket
  // carries many TCP streams (CONNECT 0x01, DATA 0x02, CONTINUE 0x03, CLOSE 0x04; stream 0 = the connection itself).
  // Same default and the same stored setting as Wispcraft in the 26.2 build. Java side: eagler.net.Wisp.
  // Messages to Java: {t:'data', id, d} and {t:'close', id, s: reason text}.
  EP.net = (function () {
    const DEFAULT_URL = 'wss://anura.pro/';
    const ch = {
      inbox: [], waiter: null,
      deliver(m) { const w = this.waiter; if (w) { this.waiter = null; Promise.resolve().then(() => w(m)); } else this.inbox.push(m); },
      take(cb) { if (this.inbox.length) { const m = this.inbox.shift(); Promise.resolve().then(() => cb(m)); } else this.waiter = cb; },
    };
    const REASONS = { 1: 'unknown reason', 2: 'closed', 3: 'connection broke', 0x41: 'invalid request', 0x42: 'server not found or unreachable',
      0x43: 'timed out', 0x44: 'connection refused', 0x47: 'data transfer timed out', 0x48: 'connection blocked by the Wisp server',
      0x49: 'too much traffic', 0x50: 'blocked by the Wisp server', 0x51: 'blocked by the Wisp server', 0x52: 'the Wisp server stopped' };
    let sock = null, ready = null, bufMax = 128, nextId = 1;
    const streams = new Map();
    function setting() {
      let u = '';
      try { u = new URLSearchParams(location.search).get('wisp') || ''; } catch (e) { }
      try { if (!u) u = localStorage.getItem('wispcraft_wispurl') || ''; } catch (e) { }
      return u || DEFAULT_URL;
    }
    function normalize(u) {
      const x = new URL(u);
      if (x.protocol === 'http:') x.protocol = 'ws:'; else if (x.protocol === 'https:') x.protocol = 'wss:';
      if (!x.pathname.endsWith('/')) x.pathname += '/';
      return x.href;
    }
    function frame(type, id, payload) {
      const n = payload ? payload.length : 0;
      const b = new Uint8Array(5 + n);
      b[0] = type; new DataView(b.buffer).setUint32(1, id, true);
      if (n) b.set(payload, 5);
      return b;
    }
    function failAll(text) {
      for (const [id, s] of streams) if (!s.closed && !s.custom) { s.closed = true; ch.deliver({ t: 'close', id, s: text }); }
      for (const [id, s] of streams) if (!s.custom) streams.delete(id);
    }
    function connectWs() {
      if (ready) return ready;
      ready = new Promise((resolve, reject) => {
        let s, done = false, timer = 0;
        try { s = new WebSocket(normalize(setting())); } catch (e) { reject(e); return; }
        s.binaryType = 'arraybuffer';
        const fin = () => { if (!done) { done = true; clearTimeout(timer); resolve(s); } };
        s.onopen = () => { timer = setTimeout(fin, 1500); };   // a Wisp server sends CONTINUE for stream 0 at once
        s.onerror = () => { if (!done) { done = true; clearTimeout(timer); reject(new Error('the Wisp server could not be reached')); } };
        s.onclose = () => {
          if (!done) { done = true; clearTimeout(timer); reject(new Error('the Wisp server closed the connection')); }
          if (sock === s) { sock = null; ready = null; failAll('the Wisp connection was lost'); }
        };
        s.onmessage = (ev) => {
          const buf = ev.data;
          if (!(buf instanceof ArrayBuffer) || buf.byteLength < 5) return;
          const dv = new DataView(buf);
          const type = dv.getUint8(0), id = dv.getUint32(1, true);
          if (type === 3 && buf.byteLength >= 9) {
            const n = dv.getUint32(5, true);
            if (id === 0) { bufMax = n; fin(); return; }
            const st = streams.get(id); if (st) { st.credits = n; pump(st); }
          } else if (type === 2) {
            if (streams.has(id)) ch.deliver({ t: 'data', id, d: new Int8Array(buf.slice(5)) });
          } else if (type === 4) {
            const st = streams.get(id);
            if (st) {
              st.closed = true; streams.delete(id);
              const r = buf.byteLength > 5 ? dv.getUint8(5) : 2;
              ch.deliver({ t: 'close', id, s: REASONS[r] || ('error ' + r) });
            }
          }
        };
        sock = s;
      });
      ready.catch(() => { ready = null; sock = null; });
      return ready;
    }
    function pump(st) {
      if (!st.started || !sock || sock.readyState !== 1) return;
      while (st.queue.length && st.credits > 0) {
        const d = st.queue.shift();
        sock.send(frame(2, st.id, d));
        st.credits--;
      }
    }
    return {
      take(cb) { ch.take(cb); },
      emit(m) { ch.deliver(m); },
      available() { return true; },
      dbg() { return JSON.stringify({ inbox: ch.inbox.length, waiter: !!ch.waiter, streams: streams.size, sock: !!sock }); },
      url() { try { return normalize(setting()); } catch (e) { return setting(); } },
      setUrl(u) {
        const n = normalize(u);                // throws on garbage
        try { localStorage.setItem('wispcraft_wispurl', n); } catch (e) { }
        if (sock) { try { sock.close(); } catch (e) { } }
        sock = null; ready = null;
        if (EP.epoxyReset) EP.epoxyReset();
        return n;
      },
      // wss:// (EaglerX) and lan://CODE streams: kinds from eagler-net.js (EP.netKinds)
      openUrl(url) {
        const id = nextId++;
        const k = /^lan:\/\//i.test(url) ? 'lan' : 'eag';
        const st = { id, custom: true, closed: false, impl: null };
        streams.set(id, st);
        const kind = EP.netKinds && EP.netKinds[k];
        if (!kind) { Promise.resolve().then(() => { streams.delete(id); ch.deliver({ t: 'close', id, s: 'this kind of address is not supported here' }); }); return id; }
        st.impl = kind(id, url, (m) => { if (m.t === 'close') streams.delete(id); if (!st.closed || m.t === 'close') ch.deliver(m); });
        return id;
      },
      open(host, port) {
        const id = nextId++;
        const st = { id, credits: 0, queue: [], started: false, closed: false };
        streams.set(id, st);
        connectWs().then((s) => {
          if (st.closed) return;
          const h = new TextEncoder().encode(host);
          const p = new Uint8Array(3 + h.length);
          p[0] = 1; new DataView(p.buffer).setUint16(1, port, true); p.set(h, 3);
          s.send(frame(1, id, p));
          st.credits = bufMax; st.started = true;
          pump(st);
        }, (e) => {
          if (!st.closed) { st.closed = true; streams.delete(id); ch.deliver({ t: 'close', id, s: String(e && e.message || e) }); }
        });
        return id;
      },
      send(id, data) {
        const st = streams.get(id);
        if (!st || st.closed) return;
        if (st.custom) { st.impl.send(data); return; }
        st.queue.push(new Uint8Array(data.buffer, data.byteOffset, data.length));
        pump(st);
      },
      close(id) {
        const st = streams.get(id);
        if (!st) return;
        st.closed = true; streams.delete(id);
        if (st.custom) { try { st.impl.close(); } catch (e) { } return; }
        if (st.started && sock && sock.readyState === 1) sock.send(frame(4, id, new Uint8Array([2])));
      },
    };
  })();
  // ==== eagler-net.js (begin) - inserted into eagler-platform.js by tools9n/platform9n.py; edit this file, not the copy
  // Extra stream kinds for EP.net (Java: eagler.net.Wisp.openUrl), HTTPS through Wisp (epoxy-tls), Microsoft accounts
  // and LAN worlds over WebRTC with Eaglercraft relays. Specs used (not guessed):
  //  - EaglerX handshake v5: lax1dude/eaglerxserver core/.../handshake (HandshakerV1..V5, WebSocketEaglerInitialHandler,
  //    VanillaInitializer: the server sends LoginAcknowledged itself for protocol >= 764; one packet per WS frame).
  //  - Relay protocol v1: EaglercraftX 1.8 src/protocol-relay (RelayPacket00..FF), LANClientNetworkManager,
  //    LANServerController, PlatformWebRTC (description = JSON of the RTCSessionDescription, candidates = JSON array of
  //    {sdpMLineIndex, candidate}), relay server semantics from EaglerRelayJS (type 1 host, 2 client).
  //  - Microsoft login: Wispcraft src/auth.ts (device code, Xbox, XSTS, login_with_xbox, session join).
  (function () {
    if (typeof EP === 'undefined' || !EP.net) return;
    const isPage = typeof window !== 'undefined' && typeof document !== 'undefined';
    const enc = new TextEncoder(), dec = new TextDecoder();
    const MC_PROTOCOL = 767, MC_NAME = '1.21.1';

    function concat(parts) {
      let n = 0; for (const p of parts) n += p.length;
      const out = new Uint8Array(n); let o = 0;
      for (const p of parts) { out.set(p, o); o += p.length; }
      return out;
    }
    function varint(n) { const a = []; n >>>= 0; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; a.push(b); } while (n); return Uint8Array.from(a); }
    function mcString(s) { const b = enc.encode(s); return concat([varint(b.length), b]); }
    // reads Minecraft (varint) and Eagler (fixed size, big endian) fields
    class Reader {
      constructor(b) { this.b = b; this.o = 0; this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength); }
      left() { return this.b.length - this.o; }
      need(n) { if (this.o + n > this.b.length) throw new Error('short packet'); }
      u8() { this.need(1); return this.b[this.o++]; }
      u16() { this.need(2); const v = this.dv.getUint16(this.o); this.o += 2; return v; }
      bytes(n) { this.need(n); const v = this.b.subarray(this.o, this.o + n); this.o += n; return v; }
      varint() { let v = 0, s = 0, x; do { x = this.u8(); v |= (x & 0x7f) << s; s += 7; if (s > 35) throw new Error('varint too long'); } while (x & 0x80); return v; }
      mcString() { return dec.decode(this.bytes(this.varint())); }
      ascii(n) { let s = ''; const b = this.bytes(n); for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return s; }
      ascii8() { return this.ascii(this.u8()); }
      ascii16() { return this.ascii(this.u16()); }
    }
    // Minecraft TCP framing: varint length + packet
    class Deframer {
      constructor() { this.buf = new Uint8Array(0); }
      push(d) { this.buf = this.buf.length ? concat([this.buf, d]) : d; }
      next() {
        let v = 0, s = 0, i = 0, x;
        do { if (i >= this.buf.length) return null; x = this.buf[i++]; v |= (x & 0x7f) << s; s += 7; if (s > 35) throw new Error('bad frame'); } while (x & 0x80);
        if (this.buf.length < i + v) return null;
        const p = this.buf.slice(i, i + v);
        this.buf = this.buf.subarray(i + v);
        return p;
      }
    }
    const frame = (payload) => concat([varint(payload.length), payload]);
    const textJson = (msg) => (typeof msg === 'string' && msg.trim().startsWith('{')) ? msg : JSON.stringify({ text: String(msg) });

    // ---------------------------------------------------------------- EP.net: custom stream kinds
    const kinds = {};
    EP.netKinds = kinds;

    // ---------------------------------------------------------------- wss:// - EaglerX servers
    // The client's normal TCP pipeline (handshake, login, then configuration/play packets) is translated here:
    // status = "Accept: MOTD" query; login = EaglerX v5 handshake, then raw packets, one per WebSocket frame.
    kinds.eag = function (id, url, emit) {
      const df = new Deframer();
      let state = 'hs', ws = null, closed = false, motd = null, icon = null, wantStatus = false, name = 'Player', ver5 = true;
      const toClient = (payload) => { if (!closed) emit({ t: 'data', id, d: new Int8Array(frame(payload)) }); };
      const closeStream = (why) => { if (closed) return; closed = true; try { ws && ws.close(); } catch (e) { } emit({ t: 'close', id, s: why || 'closed' }); };
      const loginFail = (msg) => {   // login disconnect packet, so the client shows the reason
        if (closed) return;
        toClient(concat([varint(0x00), mcString(textJson(msg))]));
        setTimeout(() => closeStream(typeof msg === 'string' ? msg : 'disconnected'), 100);
      };
      const openWs = (onOpen) => {
        try { ws = new WebSocket(url); } catch (e) { loginFail('Invalid server address: ' + url); return; }
        ws.binaryType = 'arraybuffer';
        ws.onopen = onOpen;
        ws.onerror = () => { if (state === 'play') closeStream('connection lost'); else if (state === 'status') closeStream('could not reach ' + url); else loginFail('Could not connect to ' + url); };
        ws.onclose = (ev) => { if (state === 'play') closeStream('the server closed the connection'); else if (!closed) { if (state === 'status') closeStream('closed'); else loginFail('The server closed the connection' + (ev && ev.reason ? ': ' + ev.reason : '')); } };
        ws.onmessage = (ev) => { try { fromServer(ev.data); } catch (e) { console.warn('[eaglerx]', e); loginFail('Protocol error: ' + (e && e.message || e)); } };
      };
      function statusReply() {
        if (!motd || !wantStatus) return;
        wantStatus = false;
        const d = motd.data || {};
        const lines = Array.isArray(d.motd) ? d.motd : [];
        const j = {
          version: { name: (motd.brand ? motd.brand + ' ' : '') + (motd.vers || 'EaglerX'), protocol: MC_PROTOCOL },
          players: { max: d.max | 0, online: d.online | 0, sample: (Array.isArray(d.players) ? d.players : []).map((n) => ({ name: String(n), id: '00000000-0000-0000-0000-000000000000' })) },
          description: { text: lines.join('\n') },
        };
        if (icon) j.favicon = icon;
        toClient(concat([varint(0x00), mcString(JSON.stringify(j))]));
      }
      function iconToPng(px) {   // 64x64 RGBA -> data URL
        try {
          const c = new OffscreenCanvas(64, 64), g = c.getContext('2d');
          g.putImageData(new ImageData(new Uint8ClampedArray(px.buffer, px.byteOffset, 16384), 64, 64), 0, 0);
          return c.convertToBlob({ type: 'image/png' }).then((b) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }));
        } catch (e) { return Promise.resolve(null); }
      }
      function fromServer(data) {
        if (state === 'status') {
          if (typeof data === 'string') {
            const j = JSON.parse(data);
            if (j.type && String(j.type).toLowerCase() !== 'motd') return;
            motd = j;
            if (j.data && j.data.icon) { setTimeout(() => statusReply(), 600); } else statusReply();
          } else if (data instanceof ArrayBuffer && data.byteLength === 16384 && motd) {
            iconToPng(new Uint8Array(data)).then((u) => { icon = u; statusReply(); });
          }
          return;
        }
        if (typeof data === 'string') return;
        const b = new Uint8Array(data);
        if (state === 'play') { toClient(b); return; }
        if (state === 'finish') { if (b.length === 1 && b[0] === 0x09) { state = 'play'; return; } state = 'play'; toClient(b); return; }
        const r = new Reader(b);
        const t = r.u8();
        if (t === 0xFF) {   // error: code, then a u16 (v3+) or u8 length message
          r.u8();
          let msg = '';
          if (r.left() >= 2 && r.dv.getUint16(r.o) === r.left() - 2) msg = dec.decode(r.bytes(r.u16()));
          else if (r.left() >= 1) msg = dec.decode(r.bytes(Math.min(r.u8(), r.left())));
          loginFail(msg || 'The server refused the connection');
          return;
        }
        if (state === 'version') {
          if (t === 0x03) {   // version mismatch: eagler protocols, then minecraft protocol range
            const n = r.u16(); const ep = []; for (let i = 0; i < n; i++) ep.push(r.u16());
            const m = r.u16(); const mp = []; for (let i = 0; i < m; i++) mp.push(r.u16());
            const why = r.left() ? r.ascii8() : '';
            loginFail('This EaglerX server does not accept Minecraft ' + MC_NAME + ' (protocol ' + MC_PROTOCOL + '). ' +
              'Server: EaglerX handshake ' + ep.join('/') + ', Minecraft protocols ' + mp.join('-') + (why ? ' (' + why + ')' : ''));
            return;
          }
          if (t !== 0x02) throw new Error('unexpected packet 0x' + t.toString(16));
          const eproto = r.u16(); r.u16(); r.ascii8(); r.ascii8();
          const authMethod = r.u8(); r.bytes(r.u16());
          ver5 = eproto >= 5;
          if (authMethod !== 0) { loginFail('This EaglerX server needs a password login, which this client does not support yet.'); return; }
          const nm = enc.encode(name);
          const parts = [Uint8Array.of(0x04, nm.length), nm, Uint8Array.of(0), Uint8Array.of(0), Uint8Array.of(0), Uint8Array.of(0)];
          if (ver5) parts.push(varint(0), Uint8Array.of(0));   // no capabilities, no extended capabilities
          ws.send(concat(parts));
          state = 'login';
          return;
        }
        if (state === 'login') {
          if (t === 0x05) {   // allow login: username, uuid
            const nm = r.ascii8(); const uuid = r.bytes(16);
            toClient(concat([varint(0x02), uuid, mcString(nm), varint(0), Uint8Array.of(0)]));
            state = 'ack';
            return;
          }
          if (t === 0x06) { loginFail(dec.decode(r.bytes(r.u16()))); return; }
          if (t === 0x0A) { loginFail('The server redirects to ' + dec.decode(r.bytes(r.u16()))); return; }
          throw new Error('unexpected packet 0x' + t.toString(16));
        }
      }
      function fromClient(p) {
        const r = new Reader(p);
        if (state === 'hs') {
          if (r.varint() !== 0x00) throw new Error('expected a handshake');
          r.varint(); r.mcString(); r.u16();
          const next = r.varint();
          if (next === 1) {
            state = 'status';
            openWs(() => ws.send('Accept: MOTD'));
          } else state = 'hello';
          return;
        }
        if (state === 'status') {
          const pid = r.varint();
          if (pid === 0x00) { wantStatus = true; statusReply(); }
          else if (pid === 0x01) { toClient(p); setTimeout(() => closeStream('done'), 50); }
          return;
        }
        if (state === 'hello') {
          if (r.varint() !== 0x00) throw new Error('expected login start');
          name = r.mcString();
          state = 'version';
          openWs(() => {
            const brand = enc.encode('IdeunClient'), vs = enc.encode(MC_NAME + ' ' + (EP.clientVersion || 'v1.0')), un = enc.encode(name);
            ws.send(concat([Uint8Array.of(0x01, 0x02, 0x00, 0x01, 0x00, 0x05, 0x00, 0x01, (MC_PROTOCOL >> 8) & 255, MC_PROTOCOL & 255, brand.length), brand,
              Uint8Array.of(vs.length), vs, Uint8Array.of(0, un.length), un]));
          });
          return;
        }
        if (state === 'ack') {
          if (r.varint() === 0x03) { ws.send(Uint8Array.of(0x08)); state = 'finish'; }   // the server acknowledges the login itself
          return;
        }
        if (state === 'finish' || state === 'play') { if (ws && ws.readyState === 1) ws.send(p); }
      }
      return {
        send(d) {
          if (closed) return;
          df.push(new Uint8Array(d.buffer, d.byteOffset, d.length).slice());
          try { let p; while ((p = df.next()) !== null) fromClient(p); }
          catch (e) { console.warn('[eaglerx]', e); loginFail('Protocol error: ' + (e && e.message || e)); }
        },
        close() { closed = true; try { ws && ws.close(); } catch (e) { } },
      };
    };

    // ---------------------------------------------------------------- relays (Eaglercraft LAN relay protocol v1)
    const DEFAULT_RELAYS = ['wss://relay.deev.is/', 'wss://relay.lax1dude.net/', 'wss://relay.shhnowisnottheti.me/'];
    function relayList() {
      try { const j = JSON.parse(localStorage.getItem('ideun_relays') || 'null'); if (Array.isArray(j) && j.length) return j.map(String); } catch (e) { }
      return DEFAULT_RELAYS.slice();
    }
    const ascii8 = (s) => { s = s || ''; const a = [s.length]; for (let i = 0; i < s.length; i++) a.push(s.charCodeAt(i) & 255); return Uint8Array.from(a); };
    const bytes16 = (s) => { const a = [(s.length >>> 8) & 255, s.length & 255]; for (let i = 0; i < s.length; i++) a.push(s.charCodeAt(i) & 255); return Uint8Array.from(a); };
    const RP = {
      handshake: (type, code) => concat([Uint8Array.of(0x00, type, 1), ascii8(code)]),
      candidate: (peer, json) => concat([Uint8Array.of(0x03), ascii8(peer), bytes16(json)]),
      description: (peer, json) => concat([Uint8Array.of(0x04), ascii8(peer), bytes16(json)]),
      success: (peer) => concat([Uint8Array.of(0x05), ascii8(peer)]),
      failure: (peer) => concat([Uint8Array.of(0x06), ascii8(peer)]),
      parse(buf) {
        const r = new Reader(new Uint8Array(buf)); const id = r.u8(); const p = { id };
        switch (id) {
          case 0x00: p.type = r.u8(); p.version = r.u8(); p.code = r.ascii8(); break;
          case 0x01: {
            const n = r.u16(); p.servers = [];
            for (let i = 0; i < n; i++) { const t = String.fromCharCode(r.u8()); const addr = r.ascii16(); const user = r.ascii8(); const pass = r.ascii8(); p.servers.push({ t, addr, user, pass }); }
            break;
          }
          case 0x02: case 0x05: case 0x06: p.peer = r.ascii8(); break;
          case 0x03: case 0x04: p.peer = r.ascii8(); p.data = r.ascii16(); break;
          case 0xFE: p.peer = r.ascii8(); p.code = r.u8(); p.reason = r.ascii16(); break;
          case 0xFF: p.code = r.left() >= 1 ? r.u8() : 0; p.reason = r.left() >= 2 ? r.ascii16() : ''; break;
          default: break;
        }
        return p;
      },
    };
    const iceConfig = (servers) => ({ iceServers: (servers || []).map((s) => (s.t === 'T' || s.user) ? { urls: s.addr, username: s.user, credential: s.pass } : { urls: s.addr }) });
    // collects ICE candidates like PlatformWebRTC: sent once gathering is done (or nothing new for 2 s, at most 3 rounds)
    function gatherCandidates(pc, done) {
      const list = []; let sent = false, last = -1, rounds = 0, timer = 0;
      const finish = () => { if (!sent) { sent = true; clearTimeout(timer); done(JSON.stringify(list)); } };
      const tick = () => { if (list.length !== last && ++rounds < 3) { last = list.length; timer = setTimeout(tick, 2000); } else finish(); };
      setTimeout(finish, 5000); // 9v: the relay drops a player that is not connected after ~15 s; never wait longer than 5 s for candidates
      pc.addEventListener('icecandidate', (e) => {
        if (!e.candidate) { finish(); return; }
        list.push({ sdpMLineIndex: String(e.candidate.sdpMLineIndex == null ? 0 : e.candidate.sdpMLineIndex), candidate: e.candidate.candidate });
        if (!timer) timer = setTimeout(tick, 2000);
      });
    }
    function addCandidates(pc, json) {
      for (const c of JSON.parse(json)) pc.addIceCandidate(new RTCIceCandidate({ sdpMLineIndex: Number(c.sdpMLineIndex) || 0, candidate: c.candidate })).catch((e) => console.warn('[lan] candidate', e));
    }
    // a reliable data channel used as a byte stream (chunks of 16 KiB, with back pressure)
    function channelWriter(dc) {
      const q = []; dc.bufferedAmountLowThreshold = 262144;
      const flush = () => { while (q.length && dc.readyState === 'open' && dc.bufferedAmount < 1048576) dc.send(q.shift()); };
      dc.addEventListener('bufferedamountlow', flush);
      return (u8) => { for (let o = 0; o < u8.length; o += 16384) q.push(u8.slice(o, Math.min(u8.length, o + 16384))); flush(); };
    }

    // ---------------------------------------------------------------- lan://CODE - join a LAN world (page only)
    const liveLan = new Set();
    kinds.lan = function (id, url, emit) {
      const code = url.replace(/^lan:\/\//i, '').replace(/\/+$/, '').trim();
      let closed = false, dc = null, write = null, pc = null, relay = null;
      const pending = [];
      const self = {};
      liveLan.add(self);
      const fail = (why) => { liveLan.delete(self); if (closed) return; closed = true; try { relay && relay.close(); } catch (e) { } try { pc && pc.close(); } catch (e) { } emit({ t: 'close', id, s: why }); };
      const relays = relayList();
      let lastError = 'no relay could be reached';
      function tryRelay(i) {
        if (closed) return;
        if (i >= relays.length) { fail('LAN world "' + code + '" not found: ' + lastError); return; }
        let ws, stage = 'hs', servers = null;
        try { ws = new WebSocket(relays[i]); } catch (e) { lastError = String(e); tryRelay(i + 1); return; }
        relay = ws; ws.binaryType = 'arraybuffer';
        let moved = false;
        const next = (why) => { if (moved) return; moved = true; lastError = why; try { ws.close(); } catch (e) { } if (stage !== 'done') tryRelay(i + 1); };
        ws.onopen = () => ws.send(RP.handshake(2, code));
        ws.onerror = () => next('relay ' + relays[i] + ' could not be reached');
        ws.onclose = () => { if (stage !== 'done') next('relay ' + relays[i] + ' closed the connection'); };
        ws.onmessage = (ev) => {
          if (!(ev.data instanceof ArrayBuffer)) return;
          let p; try { p = RP.parse(ev.data); } catch (e) { next('bad relay packet'); return; }
          if (p.id === 0xFF) { next(p.reason || ('relay error ' + p.code)); return; }
          if (p.id === 0x00 && stage === 'hs') { stage = 'ice'; return; }
          if (p.id === 0x01 && stage === 'ice') {
            servers = p.servers; stage = 'offer';
            pc = new RTCPeerConnection(iceConfig(servers));
            dc = pc.createDataChannel('lan');
            dc.binaryType = 'arraybuffer';
            write = channelWriter(dc);
            dc.onopen = () => {
              if (stage === 'done') return;
              ws.send(RP.success(''));
              stage = 'done'; try { ws.close(); } catch (e) { }
              for (const d of pending.splice(0)) write(d);
            };
            dc.onmessage = (e) => { if (!closed) emit({ t: 'data', id, d: new Int8Array(e.data) }); };
            dc.onclose = () => fail('the LAN host closed the connection');
            pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => {
              ws.send(RP.description('', JSON.stringify(pc.localDescription)));
              stage = 'answer';
            }).catch((e) => fail('WebRTC error: ' + e));
            return;
          }
          if (p.id === 0x04 && stage === 'answer') {
            stage = 'cand';
            gatherCandidates(pc, (json) => ws.send(RP.candidate('', json)));
            pc.setRemoteDescription(JSON.parse(p.data)).catch((e) => fail('WebRTC error: ' + e));
            return;
          }
          if (p.id === 0x03 && stage === 'cand') {
            addCandidates(pc, p.data);
            setTimeout(() => { if (stage !== 'done') { try { ws.send(RP.failure('')); } catch (e) { } fail('could not open a connection to the LAN host (WebRTC)'); } }, 15000);
          }
        };
      }
      if (typeof RTCPeerConnection === 'undefined') setTimeout(() => fail('WebRTC is not available'), 0);
      else tryRelay(0);
      return Object.assign(self, {
        get pc() { return pc; }, get dc() { return dc; },
        send(d) { const u = new Uint8Array(d.buffer, d.byteOffset, d.length).slice(); if (dc && dc.readyState === 'open') write(u); else pending.push(u); },
        close() { liveLan.delete(self); closed = true; try { dc && dc.close(); } catch (e) { } try { pc && pc.close(); } catch (e) { } try { relay && relay.close(); } catch (e) { } },
      });
    };

    // ---------------------------------------------------------------- LAN host (page): relay + WebRTC peers <-> server worker
    EP.lan = (function () {
      let ws = null, code = null, relayUrl = null, servers = [], open = false;
      const peers = new Map();
      const toWorker = (m, tr) => { try { EP.sp.post(m, tr); } catch (e) { console.warn('[lan]', e); } };
      function dropPeer(id, tell) {
        const p = peers.get(id); if (!p) return;
        peers.delete(id);
        try { p.dc && p.dc.close(); } catch (e) { } try { p.pc.close(); } catch (e) { }
        if (tell && p.linked) toWorker({ t: 'lanclose', s: id });
      }
      function onRelay(p) {
        console.log('[lan] relay packet 0x' + p.id.toString(16) + (p.peer ? ' from ' + p.peer : '') + (p.reason ? ': ' + p.reason : ''));
        if (p.id === 0x02) {
          if (peers.has(p.peer)) return;
          const pc = new RTCPeerConnection(iceConfig(servers));
          const peer = { pc, dc: null, write: null, linked: false };
          peers.set(p.peer, peer);
          pc.ondatachannel = (e) => {
            const dc = e.channel; peer.dc = dc; dc.binaryType = 'arraybuffer'; peer.write = channelWriter(dc);
            const up = () => { if (!peer.linked) { peer.linked = true; toWorker({ t: 'lanopen', s: p.peer }); console.log('[lan] player connected: ' + p.peer); } };
            if (dc.readyState === 'open') up(); else dc.onopen = up;
            dc.onmessage = (ev) => { const d = new Int8Array(ev.data); toWorker({ t: 'lannet', s: p.peer, d }, [d.buffer]); };
            dc.onclose = () => dropPeer(p.peer, true);
          };
        } else if (p.id === 0x04) {
          const peer = peers.get(p.peer); if (!peer) return;
          peer.pc.setRemoteDescription(JSON.parse(p.data)).then(() => peer.pc.createAnswer()).then((a) => peer.pc.setLocalDescription(a)).then(() => {
            // 9v: the relay wants the host's candidates only after the client's (EaglercraftX LANClientPeer order);
            // sending them first gets the player kicked ("client is in state RECIEVED_DESCRIPTION ...")
            gatherCandidates(peer.pc, (json) => { peer.localCands = json; if (peer.gotRemote) sendCands(p.peer, peer); });
            ws.send(RP.description(p.peer, JSON.stringify(peer.pc.localDescription)));
          }).catch((e) => { console.warn('[lan] description', e); dropPeer(p.peer, false); });
        } else if (p.id === 0x03) {
          const peer = peers.get(p.peer); if (peer) { addCandidates(peer.pc, p.data); peer.gotRemote = true; if (peer.localCands) sendCands(p.peer, peer); }
        } else if (p.id === 0x06 || p.id === 0xFE) {
          dropPeer(p.peer, true);
        } else if (p.id === 0xFF) {
          console.warn('[lan] relay error ' + p.code + ': ' + p.reason);
        }
      }
      function sendCands(id, peer) { if (peer.candsSent) return; peer.candsSent = true; console.log('[lan] sending host candidates to ' + id); if (ws && ws.readyState === 1) ws.send(RP.candidate(id, peer.localCands)); }
      function connect(url, worldName) {
        return new Promise((resolve, reject) => {
          let s, stage = 'hs';
          try { s = new WebSocket(url); } catch (e) { reject(e); return; }
          s.binaryType = 'arraybuffer';
          const timer = setTimeout(() => { if (stage !== 'up') { reject(new Error('relay timed out')); try { s.close(); } catch (e) { } } }, 8000);
          s.onopen = () => s.send(RP.handshake(1, String(worldName || 'World').replace(/[^\x20-\x7e]/g, '?').slice(0, 200) + ';0'));
          s.onerror = () => { if (stage !== 'up') { clearTimeout(timer); reject(new Error('could not reach ' + url)); } };
          s.onclose = () => {
            if (stage !== 'up') { clearTimeout(timer); reject(new Error(url + ' closed the connection')); return; }
            if (ws === s) { ws = null; console.warn('[lan] the relay connection was lost; players already in stay connected'); }
          };
          s.onmessage = (ev) => {
            if (!(ev.data instanceof ArrayBuffer)) return;
            const p = RP.parse(ev.data);
            if (stage === 'hs') {
              if (p.id === 0xFF) { clearTimeout(timer); reject(new Error(p.reason || 'relay error')); return; }
              if (p.id === 0x00) { code = p.code; stage = 'ice'; }
              return;
            }
            if (stage === 'ice' && p.id === 0x01) { servers = p.servers; stage = 'up'; clearTimeout(timer); resolve(s); return; }
            if (stage === 'up') onRelay(p);
          };
        });
      }
      return {
        relays: relayList,
        setRelays(list) { localStorage.setItem('ideun_relays', JSON.stringify(list)); },
        isOpen: () => open,
        async host(worldName) {
          if (open) return JSON.stringify({ code, relay: relayUrl });
          if (typeof RTCPeerConnection === 'undefined') throw new Error('WebRTC is not available in this browser');
          const list = relayList(), errors = [];
          for (const url of list) {
            try { ws = await connect(url, worldName); relayUrl = url; open = true; return JSON.stringify({ code, relay: url }); }
            catch (e) { errors.push(String(e && e.message || e)); }
          }
          throw new Error('no relay worked: ' + errors.join('; '));
        },
        close() {
          open = false;
          try { ws && ws.close(); } catch (e) { } ws = null; code = null;
          for (const id of [...peers.keys()]) dropPeer(id, true);
        },
        fromWorker(m) {
          const p = peers.get(m.s);
          if (m.t === 'lannet') { if (p && p.write) p.write(new Uint8Array(m.d.buffer, m.d.byteOffset, m.d.length)); }
          else if (m.t === 'lanclose') { if (p) { p.linked = false; dropPeer(m.s, false); } }
        },
        peerCount: () => peers.size,
      };
    })();

    // ---------------------------------------------------------------- HTTPS through Wisp (epoxy-tls, loaded on first use)
    // Microsoft/Xbox/Mojang endpoints send no CORS headers, so the page cannot fetch them directly; epoxy runs TLS in
    // wasm over a Wisp TCP stream (same as Wispcraft). EP.epoxySource() gives {js, wasm} (embedded by the page build).
    if (isPage && !EP.epoxySource) {
      EP.epoxySource = async () => {
        const get = async (id) => {
          const el = document.getElementById(id);
          if (!el) throw new Error('HTTPS over Wisp (epoxy) is not part of this build');
          return new Uint8Array(await new Response(new Blob([EP.b64(el.textContent)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
        };
        return { js: new TextDecoder().decode(await get('d-epoxyjs')), wasm: await get('d-epoxywasm') };
      };
    }
    let epoxyP = null;
    EP.epoxy = function () {
      if (epoxyP) return epoxyP;
      epoxyP = (async () => {
        if (!EP.epoxySource) throw new Error('HTTPS over Wisp (epoxy) is not part of this build');
        const src = await EP.epoxySource();
        const u = URL.createObjectURL(new Blob([src.js], { type: 'text/javascript' }));
        const mod = await import(u);
        await mod.default({ module_or_path: src.wasm });
        const opts = new mod.EpoxyClientOptions();
        opts.wisp_v2 = false; opts.udp_extension_required = false;
        return new mod.EpoxyClient(EP.net.url(), opts);
      })();
      epoxyP.catch(() => { epoxyP = null; });
      return epoxyP;
    };
    EP.epoxyReset = () => { epoxyP = null; };
    EP.httpFetch = async (url, opts) => (EP.httpFetchOverride ? EP.httpFetchOverride(url, opts) : (await EP.epoxy()).fetch(url, opts || {}));

    // ---------------------------------------------------------------- Microsoft accounts (online-mode servers)
    EP.auth = (function () {
      const CLIENT_ID = 'c36a9fb6-4f2a-41ff-90bd-ae7cc92031eb', SCOPE = 'XboxLive.signin offline_access';
      const KEY = 'ideun_accounts', SEL = 'ideun_account';
      const form = (o) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o).toString() });
      const jpost = (o, extra) => ({ method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', Accept: 'application/json' }, extra || {}), body: JSON.stringify(o) });
      const load = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
      const save = (a) => localStorage.setItem(KEY, JSON.stringify(a));
      const XERR = { 2148916227: 'this account is banned from Xbox', 2148916233: 'this account has no Xbox profile (sign in once at xbox.com)',
        2148916235: 'Xbox Live is not available in this account\'s country', 2148916236: 'this account needs adult verification',
        2148916237: 'this account needs adult verification', 2148916238: 'this account is under 18 and must be added to a family' };
      async function json(res) { const t = await res.text(); try { return JSON.parse(t); } catch (e) { throw new Error('bad reply (' + res.status + '): ' + t.slice(0, 120)); } }
      async function minecraftLogin(msAccess) {
        const xbl = await json(await EP.httpFetch('https://user.auth.xboxlive.com/user/authenticate', jpost({
          Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: 'd=' + msAccess }, RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT' })));
        if (!xbl.Token) throw new Error('Xbox Live did not return a token');
        const xsts = await json(await EP.httpFetch('https://xsts.auth.xboxlive.com/xsts/authorize', jpost({
          Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.Token] }, RelyingParty: 'rp://api.minecraftservices.com/', TokenType: 'JWT' })));
        if (xsts.XErr) throw new Error(XERR[xsts.XErr] || ('XSTS error ' + xsts.XErr));
        const uhs = xsts.DisplayClaims && xsts.DisplayClaims.xui && xsts.DisplayClaims.xui[0] && xsts.DisplayClaims.xui[0].uhs;
        if (!xsts.Token || !uhs) throw new Error('XSTS did not return a token');
        const mc = await json(await EP.httpFetch('https://api.minecraftservices.com/authentication/login_with_xbox', jpost({ identityToken: 'XBL3.0 x=' + uhs + ';' + xsts.Token })));
        if (!mc.access_token) throw new Error('Minecraft did not return a token');
        const prof = await json(await EP.httpFetch('https://api.minecraftservices.com/minecraft/profile', { headers: { Authorization: 'Bearer ' + mc.access_token } }));
        if (!prof.id || !prof.name) throw new Error('this Microsoft account does not own Minecraft: Java Edition');
        return { mc: mc.access_token, mcExp: Date.now() + (mc.expires_in || 86400) * 1000, id: prof.id, name: prof.name };
      }
      const dashed = (id) => id.replace(/-/g, '').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
      function store(acc) {
        const a = load().filter((x) => x.uuid !== acc.uuid); a.push(acc); save(a);
        localStorage.setItem(SEL, acc.uuid);
      }
      let flow = { state: 'idle' };
      async function deviceLogin() {
        const dc = await json(await EP.httpFetch('https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode', form({ client_id: CLIENT_ID, scope: SCOPE })));
        if (!dc.device_code || !dc.user_code) throw new Error('Microsoft did not return a sign-in code');
        flow = { state: 'waiting', code: dc.user_code, url: dc.verification_uri || 'https://www.microsoft.com/link', link: 'https://www.microsoft.com/link?otc=' + dc.user_code };
        const myFlow = flow;
        (async () => {
          try {
            const until = Date.now() + (dc.expires_in || 900) * 1000;
            let tok = null;
            while (!tok) {
              if (flow !== myFlow) return;
              if (Date.now() > until) throw new Error('the sign-in code expired');
              await new Promise((r) => setTimeout(r, (dc.interval || 5) * 1000));
              const t = await json(await EP.httpFetch('https://login.microsoftonline.com/consumers/oauth2/v2.0/token', form({
                client_id: CLIENT_ID, grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: dc.device_code })));
              if (t.access_token) tok = t;
              else if (t.error !== 'authorization_pending' && t.error !== 'slow_down') throw new Error(t.error_description || t.error || 'sign-in failed');
            }
            flow = Object.assign({}, myFlow, { state: 'minecraft' });
            const m = await minecraftLogin(tok.access_token);
            const acc = { uuid: dashed(m.id), name: m.name, ms: tok.refresh_token || '', mc: m.mc, mcExp: m.mcExp };
            store(acc);
            flow = { state: 'done', name: acc.name, uuid: acc.uuid };
          } catch (e) { if (flow === myFlow || flow.state === 'minecraft') flow = { state: 'error', msg: String(e && e.message || e) }; }
        })();
        return flow;
      }
      async function token(uuid) {
        const a = load(); const acc = a.find((x) => x.uuid === uuid);
        if (!acc) throw new Error('this account is not signed in');
        if (acc.mc && acc.mcExp > Date.now() + 120000) return acc;
        if (!acc.ms) throw new Error('the sign-in expired; add the account again');
        const t = await json(await EP.httpFetch('https://login.microsoftonline.com/consumers/oauth2/v2.0/token', form({
          client_id: CLIENT_ID, grant_type: 'refresh_token', refresh_token: acc.ms, scope: SCOPE })));
        if (!t.access_token) throw new Error('the sign-in expired; add the account again (' + (t.error || 'no token') + ')');
        const m = await minecraftLogin(t.access_token);
        acc.ms = t.refresh_token || acc.ms; acc.mc = m.mc; acc.mcExp = m.mcExp; acc.name = m.name;
        save(a);
        return acc;
      }
      const isoMs = (s) => { const v = Date.parse(s); return isNaN(v) ? 0 : v; };
      return {
        list: () => JSON.stringify(load().map((x) => ({ uuid: x.uuid, name: x.name }))),
        selected() { const u = localStorage.getItem(SEL) || ''; const acc = load().find((x) => x.uuid === u); return acc ? JSON.stringify({ uuid: acc.uuid, name: acc.name }) : ''; },
        select(uuid) { if (uuid) localStorage.setItem(SEL, uuid); else localStorage.removeItem(SEL); return ''; },
        remove(uuid) { save(load().filter((x) => x.uuid !== uuid)); if (localStorage.getItem(SEL) === uuid) localStorage.removeItem(SEL); return ''; },
        async start() { flow = { state: 'starting' }; try { await deviceLogin(); } catch (e) { flow = { state: 'error', msg: String(e && e.message || e) }; } return JSON.stringify(flow); },
        status: () => JSON.stringify(flow),
        cancel() { flow = { state: 'idle' }; return ''; },
        async join(arg) {   // "uuid,serverHash"
          const i = arg.indexOf(','); const uuid = arg.slice(0, i), hash = arg.slice(i + 1);
          const acc = await token(uuid);
          const res = await EP.httpFetch('https://sessionserver.mojang.com/session/minecraft/join', jpost({ accessToken: acc.mc, selectedProfile: uuid.replace(/-/g, ''), serverId: hash }));
          if (res.status === 204 || res.status === 200) return '';
          const t = await res.text();
          let msg = 'session server error ' + res.status;
          try { const j = JSON.parse(t); if (j.errorMessage || j.error) msg = j.errorMessage || j.error; } catch (e) { }
          throw new Error(msg);
        },
        async certs(uuid) {   // chat signing keys: PEM keys, signature, times in ms
          const acc = await token(uuid);
          const j = await json(await EP.httpFetch('https://api.minecraftservices.com/player/certificates', { method: 'POST', headers: { Authorization: 'Bearer ' + acc.mc } }));
          if (!j.keyPair) throw new Error('no key pair');
          return JSON.stringify({ priv: j.keyPair.privateKey, pub: j.keyPair.publicKey, sig: j.publicKeySignatureV2 || j.publicKeySignature,
            expires: isoMs(j.expiresAt), refresh: isoMs(j.refreshedAfter) });
        },
      };
    })();

    // ---------------------------------------------------------------- Java -> JS async calls (eagler.net.Js.call)
    EP.api = {
      authList: () => EP.auth.list(), authSelected: () => EP.auth.selected(), authSelect: (u) => EP.auth.select(u), authRemove: (u) => EP.auth.remove(u),
      authStart: () => EP.auth.start(), authStatus: () => EP.auth.status(), authCancel: () => EP.auth.cancel(),
      join: (a) => EP.auth.join(a), certs: (u) => EP.auth.certs(u),
      lanHost: (name) => EP.lan.host(name), lanClose: () => { EP.lan.close(); return ''; },
      openLink: (u) => { try { window.open(u, '_blank', 'noopener'); } catch (e) { } return ''; },
      relays: () => JSON.stringify(relayList()),
    };
    EP.call = (name, arg) => Promise.resolve().then(() => {
      const f = EP.api[name];
      if (!f) throw new Error('unknown call ' + name);
      return f(arg);
    });
    EP.__rp = RP;   // for tests
  })();
  // ==== eagler-net.js (end)
  // Page hidden (tab switched, preview closed, Chromebook lid): ask the server to save, so the world in IndexedDB is
  // at most a moment old if the page is then thrown away.
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && EP.sp.port) EP.sp.post({ t: 'save', s: '' });
  });
  const WORKER_BOOT = `(function () {
  'use strict';
  let ch = null;
  for (const k of ['log', 'info', 'warn', 'error']) {
    console[k] = function () { try { self.postMessage({ log: k, text: Array.prototype.join.call(arguments, ' ') }); } catch (e) { } };
  }
  try { Error.stackTraceLimit = 80; } catch (x) { }
  // a wasm trap (e.g. 'dereferencing a null pointer') only reaches the page as a bare message: send the stack too (function names in named builds)
  self.addEventListener('error', (e) => { try { console.error('Uncaught RuntimeError in worker: ' + (e.error && e.error.stack || e.message)); } catch (x) { } });
  self.addEventListener('unhandledrejection', (e) => { try { console.error('Uncaught RuntimeError in worker (promise): ' + (e.reason && e.reason.stack || e.reason)); } catch (x) { } });
  self.onmessage = async function (ev) {
    const d = ev.data;
    if (d && d.eaglerBoot) {
      try {
        ch = d.eaglerBoot.kind === 'mesh' ? EP.mc : EP.sp;
        ch.isWorker = true; ch.port = self;
        if (d.eaglerBoot.pack) EP.setPack(new Uint8Array(d.eaglerBoot.pack));
        if (d.eaglerBoot.lazy) await EP.loadLazyIndex(d.eaglerBoot.lazy);
        const t = await TeaVM.wasmGC.load(d.eaglerBoot.module, { installImports(imp) {
          EP.mem = imp.env.memory; EP.installFastScheduler(imp); imp.teavmDebug = { suspend() { } };
        } });
        t.exports.main([d.eaglerBoot.kind === 'mesh' ? '_mesh_' : '_server_']);
      } catch (e) { console.error('worker failed to start: ' + (e && e.stack || e)); }
      return;
    }
    if (ch) ch.deliver(d);
  };
})();`;
  // label: log prefix; kind: what the worker boots as ('server' or 'mesh'); onData gets the worker's own messages
  function bootWorker(label, kind, module, runtimeText, platformText, pack, onData) {
    const rnMode = /[?&]rn=0/.test(location.search) ? 0 : /[?&]rncheck/.test(location.search) ? 2 : 1;
    const url = URL.createObjectURL(new Blob(['self.__RN_MODE=' + rnMode + ';\nself.__EAGLER_MODS_OFF=' + JSON.stringify(self.__EAGLER_MODS_OFF || '') + ';\nself.__EAGLER_FLAGS=' + JSON.stringify(self.__EAGLER_FLAGS || '') + ';\n', runtimeText, '\n;\n', platformText, '\n;\n', WORKER_BOOT], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = (ev) => {
      const d = ev.data;
      if (d && d.log) { (console[d.log] || console.log)('[' + label + '] ' + d.text); return; }
      onData(d);
    };
    w.onerror = (e) => console.error('[' + label + ' worker] ' + (e.message || e));
    w.postMessage({ eaglerBoot: { kind, module, pack } });
    return w;
  }
  function startWorker(kind, ch, module, runtimeText, platformText, pack) {
    ch.port = bootWorker(kind, kind, module, runtimeText, platformText, pack, (d) => {
      if (d && (d.t === 'lannet' || d.t === 'lanclose') && EP.lan) { EP.lan.fromWorker(d); return; }
      ch.deliver(d);
    });
  }
  // Several meshing workers: EP.mc.port becomes a distributor. 'mesh' requests go to the worker with the fewest requests
  // in flight (the response carries the request id in .s); everything else (the block model table ...) is copied to all.
  EP.meshDone = 0;
  function startMeshWorkers(module, runtimeText, platformText, pack) {
    const m = /[?&]meshworkers=(\d+)/.exec(EP.qs());
    const hc = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
    // Every worker is one more copy of the game (about 400 MB), and a tab that outgrows the device is killed without
    // warning. So the automatic count follows memory first, cores second: 8 GB or more -> up to 2, 4 GB -> 1, less -> none
    // (meshing in the page, like ?nomeshworker). ?meshworkers=N still overrides.
    const dm = (typeof navigator !== 'undefined' && navigator.deviceMemory) || 4;
    const auto = dm >= 8 ? Math.max(1, Math.min(2, hc - 2)) : dm >= 4 ? 1 : 0;
    const n = Math.max(0, Math.min(8, m ? +m[1] : auto));
    EP.meshWorkers = n;
    if (n === 0) { console.log('[EP] chunk meshing in the page (low memory: ' + dm + ' GB)'); return; }
    const workers = [], load = [], owner = new Map();
    for (let i = 0; i < n; i++) {
      load.push(0);
      workers.push(bootWorker('mesh' + (i + 1), 'mesh', module, runtimeText, platformText, pack, (d) => {
        if (d && d.t === 'mesh') { // a finished section
          if (owner.delete(d.s)) { load[i]--; EP.meshDone++; }
        }
        EP.mc.deliver(d);
      }));
    }
    console.log('[EP] chunk meshing workers: ' + n);
    EP.mc.port = {
      postMessage(msg, transfer) {
        if (msg && msg.t === 'mesh') {
          let b = 0;
          for (let i = 1; i < n; i++) if (load[i] < load[b]) b = i;
          load[b]++; owner.set(msg.s, b);
          workers[b].postMessage(msg, transfer || []);
        } else {
          for (const w of workers) w.postMessage(msg);
        }
      },
    };
  }
  EP.startServerWorker = function (module, runtimeText, platformText) {
    if (/[?&]singlethread/.test(EP.qs()) || typeof Worker === 'undefined') return false;
    try {
      startWorker('server', EP.sp, module, runtimeText, platformText, packBytes);
      // chunk meshes are built in a second worker (?nomeshworker: in the page, as in vanilla)
      if (!/[?&]nomeshworker/.test(EP.qs())) {
        try { startMeshWorkers(module, runtimeText, platformText, packBytes); } catch (e) { console.warn('[EP] no mesh worker', e); }
      }
      return true;
    } catch (e) {
      console.warn('[EP] no server worker, the integrated server runs in the page', e);
      return false;
    }
  };

  // ------------------------------------------------------------------ canvas / window
  let canvas = null, gl = null;
  EP.focused = true;
  EP.init = function () {
    if (gl) return 1;
    canvas = document.getElementById('game') || document.createElement('canvas');
    if (!canvas.parentNode) { canvas.id = 'game'; document.body.appendChild(canvas); }
    resize();
    gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: true,
      premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) { alert('WebGL2 is not available'); return 0; }
    EP.gl = gl;
    if (!/nostatecache/.test(EP.qs())) installStateCache(gl);
    trackAttribPointers(gl);
    heapInit();
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    EP.anisotropic = gl.getExtension('EXT_texture_filter_anisotropic');
    installInput();
    window.addEventListener('resize', resize);
    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
    return 1;
  };
  // render at CSS pixel resolution by default; ?hidpi renders at full device resolution
  EP.pixelScale = () => /[?&]hidpi/.test(location.search) ? (window.devicePixelRatio || 1) : Math.min(1, window.devicePixelRatio || 1);
  function resize() {
    const dpr = EP.pixelScale(), r = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor((r.width || window.innerWidth) * dpr)), h = Math.max(1, Math.floor((r.height || window.innerHeight) * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  EP.fbWidth = () => canvas ? canvas.width : 854;
  EP.fbHeight = () => canvas ? canvas.height : 480;
  EP.setFullscreen = function (fs) {
    try { if (fs && !document.fullscreenElement) document.documentElement.requestFullscreen(); else if (!fs && document.fullscreenElement) document.exitFullscreen(); } catch (e) { }
  };
  EP.clipboard = '';
  EP.setClipboard = function (t) { EP.clipboard = t; try { navigator.clipboard.writeText(t); } catch (e) { } };

  // ------------------------------------------------------------------ input
  EP.q = []; EP.keys = {}; EP.buttons = {}; EP.mx = 0; EP.my = 0;
  let grabbed = false;
  EP.setGrab = function (g) {
    grabbed = !!g;
    // pointer lock needs a user gesture; if this call comes later than the click, the next mousedown requests it
    try {
      if (g) lockNow();
      else if (document.pointerLockElement) document.exitPointerLock();
    } catch (e) { }
    // 9v: closing a screen should hide the pointer at once; the browser refuses a lock right after Esc left one, so retry
    // while the key/click that closed the screen still counts as a user gesture (~5 s)
    if (g) for (const ms of [150, 500, 1100, 2000, 3500]) setTimeout(() => { if (grabbed && !document.pointerLockElement) lockNow(); }, ms);
  };
  function lockNow() { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { }); } catch (e) { } }
  const KEYS = {
    Space: 32, Quote: 39, Comma: 44, Minus: 45, Period: 46, Slash: 47, Semicolon: 59, Equal: 61,
    BracketLeft: 91, Backslash: 92, BracketRight: 93, Backquote: 96, Escape: 256, Enter: 257, Tab: 258,
    Backspace: 259, Insert: 260, Delete: 261, ArrowRight: 262, ArrowLeft: 263, ArrowDown: 264, ArrowUp: 265,
    PageUp: 266, PageDown: 267, Home: 268, End: 269, CapsLock: 280, ScrollLock: 281, NumLock: 282,
    PrintScreen: 283, Pause: 284, NumpadDecimal: 330, NumpadDivide: 331, NumpadMultiply: 332,
    NumpadSubtract: 333, NumpadAdd: 334, NumpadEnter: 335, NumpadEqual: 336, ShiftLeft: 340,
    ControlLeft: 341, AltLeft: 342, MetaLeft: 343, ShiftRight: 344, ControlRight: 345, AltRight: 346,
    MetaRight: 347, ContextMenu: 348,
  };
  for (let i = 0; i < 26; i++) KEYS['Key' + String.fromCharCode(65 + i)] = 65 + i;
  for (let i = 0; i < 10; i++) { KEYS['Digit' + i] = 48 + i; KEYS['Numpad' + i] = 320 + i; }
  for (let i = 1; i <= 25; i++) KEYS['F' + i] = 289 + i;
  function mods(e) { return (e.shiftKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.altKey ? 4 : 0) | (e.metaKey ? 8 : 0); }
  function installInput() {
    // 9v: Chromebook keyboards: F + 1..0/-/= = F1..F12 (F alone still works: in game it is sent on release if no number
    // followed), and ` = Esc while playing (in screens Java treats ` like Esc unless a text box has focus)
    const FCHORD = { Digit1: 'F1', Digit2: 'F2', Digit3: 'F3', Digit4: 'F4', Digit5: 'F5', Digit6: 'F6', Digit7: 'F7', Digit8: 'F8', Digit9: 'F9', Digit0: 'F10', Minus: 'F11', Equal: 'F12' };
    let fDown = false, fHeld = false, fUsed = false; const chordMap = {};
    window.addEventListener('keydown', (e) => {
      if (grabbed && !document.pointerLockElement && e.code !== 'Escape') lockNow();
      if (e.code === 'KeyF' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.repeat && fHeld) { e.preventDefault(); return; }
        fDown = true;
        if (document.pointerLockElement) { fHeld = true; fUsed = false; e.preventDefault(); return; }
      } else if (fDown && FCHORD[e.code]) {
        fUsed = true; chordMap[e.code] = FCHORD[e.code];
        const k = KEYS[FCHORD[e.code]]; EP.q.push([1, k, 0, e.repeat ? 2 : 1, mods(e)]); EP.keys[k] = true;
        e.preventDefault(); return;
      } else if (e.code === 'Backquote' && document.pointerLockElement) {
        EP.q.push([1, 256, 0, 1, mods(e)]); EP.q.push([1, 256, 0, 0, mods(e)]); e.preventDefault(); return;
      }
      if (fHeld && e.code !== 'KeyF') { fHeld = false; if (!fUsed) { EP.q.push([1, 70, 0, 1, 0]); EP.q.push([2, 102, 0, 0, 0]); EP.keys[70] = true; } }
      const k = KEYS[e.code] ?? -1;
      EP.q.push([1, k, 0, e.repeat ? 2 : 1, mods(e)]);
      if (k >= 0) EP.keys[k] = true;
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) EP.q.push([2, e.key.codePointAt(0), mods(e), 0, 0]);
      if (k !== -1 && !(e.ctrlKey && (e.code === 'KeyV' || e.code === 'KeyC'))) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      if (chordMap[e.code]) { const k = KEYS[chordMap[e.code]]; delete chordMap[e.code]; EP.q.push([1, k, 0, 0, mods(e)]); EP.keys[k] = false; e.preventDefault(); return; }
      if (e.code === 'KeyF') {
        fDown = false;
        if (fHeld) { fHeld = false; if (!fUsed) { EP.q.push([1, 70, 0, 1, 0]); EP.q.push([1, 70, 0, 0, 0]); } else EP.keys[70] = false; e.preventDefault(); return; }
      }
      if (e.code === 'Backquote' && document.pointerLockElement) { e.preventDefault(); return; }
      const k = KEYS[e.code] ?? -1;
      EP.q.push([1, k, 0, 0, mods(e)]);
      if (k >= 0) EP.keys[k] = false;
      e.preventDefault();
    });
    const btn = (b) => b === 1 ? 2 : b === 2 ? 1 : b; // browser middle/right -> GLFW right/middle
    canvas.addEventListener('mousedown', (e) => { if (grabbed && !document.pointerLockElement) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { }); } catch (x) { } } EP.buttons[btn(e.button)] = true; EP.q.push([3, btn(e.button), 1, mods(e), 0]); });
    window.addEventListener('mouseup', (e) => { EP.buttons[btn(e.button)] = false; EP.q.push([3, btn(e.button), 0, mods(e), 0]); });
    const toCanvas = (e) => {
      const r = canvas.getBoundingClientRect();
      const sx = r.width ? canvas.width / r.width : 1, sy = r.height ? canvas.height / r.height : 1;
      return [(e.clientX - r.left) * sx, (e.clientY - r.top) * sy, sx, sy];
    };
    window.addEventListener('mousemove', (e) => {
      const [x, y, sx, sy] = toCanvas(e);
      if (document.pointerLockElement) { EP.mx += e.movementX * sx; EP.my += e.movementY * sy; }
      else { EP.mx = x; EP.my = y; }
      EP.q.push([4, EP.mx, EP.my, 0, 0]);
    });
    // a click without a preceding mousemove (touchpad tap, touch screen) must still land where it was made
    const syncPos = (e) => {
      if (document.pointerLockElement) return;
      const [x, y] = toCanvas(e);
      if (x !== EP.mx || y !== EP.my) { EP.mx = x; EP.my = y; EP.q.push([4, x, y, 0, 0]); }
    };
    canvas.addEventListener('mousedown', syncPos, true);
    canvas.addEventListener('wheel', (e) => { EP.q.push([5, -e.deltaX / 100, -Math.sign(e.deltaY), 0, 0]); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('focus', () => { EP.focused = true; EP.q.push([7, 1, 0, 0, 0]); });
    window.addEventListener('blur', () => { EP.focused = false; EP.keys = {}; EP.q.push([7, 0, 0, 0, 0]); });
    canvas.addEventListener('mouseenter', () => EP.q.push([9, 1, 0, 0, 0]));
    canvas.addEventListener('mouseleave', () => EP.q.push([9, 0, 0, 0, 0]));
    window.addEventListener('paste', (e) => { EP.clipboard = e.clipboardData.getData('text'); });
  }

  // ------------------------------------------------------------------ GL object tables
  function table() { return { next: 1, map: new Map() }; }
  const T = { tex: table(), buf: table(), prog: table(), shader: table(), vao: table(), fbo: table(), rb: table(), query: table() };
  function add(t, obj) { const id = t.next++; t.map.set(id, obj); return id; }
  function get(t, id) { return id ? (t.map.get(id) || null) : null; }
  function del(t, id, fn) { const o = t.map.get(id); if (o) { fn.call(gl, o); t.map.delete(id); } }

  EP.gl_genTexture = () => add(T.tex, gl.createTexture());
  EP.gl_genBuffer = () => add(T.buf, gl.createBuffer());
  EP.gl_genVertexArray = () => add(T.vao, gl.createVertexArray());
  EP.gl_genFramebuffer = () => add(T.fbo, gl.createFramebuffer());
  EP.gl_genRenderbuffer = () => add(T.rb, gl.createRenderbuffer());
  EP.gl_genQuery = () => add(T.query, gl.createQuery());
  EP.gl_createProgram = () => { const p = gl.createProgram(); const id = add(T.prog, p); p.__id = id; p.__locs = [null]; p.__locByName = new Map(); return id; };
  EP.gl_createShader = (type) => add(T.shader, gl.createShader(type));
  EP.gl_deleteTexture = (id) => { del(T.tex, id, gl.deleteTexture); texInfo.delete(id); };
  EP.gl_deleteBuffer = (id) => del(T.buf, id, gl.deleteBuffer);
  EP.gl_deleteVertexArray = (id) => del(T.vao, id, gl.deleteVertexArray);
  EP.gl_deleteFramebuffer = (id) => del(T.fbo, id, gl.deleteFramebuffer);
  EP.gl_deleteRenderbuffer = (id) => del(T.rb, id, gl.deleteRenderbuffer);
  EP.gl_deleteQuery = (id) => del(T.query, id, gl.deleteQuery);
  EP.gl_deleteProgram = (id) => del(T.prog, id, gl.deleteProgram);
  EP.gl_deleteShader = (id) => del(T.shader, id, gl.deleteShader);

  // ------------------------------------------------------------------ state / queries
  const CAPS = new Set([0x0BE2, 0x0B44, 0x0B71, 0x0B90, 0x0C11, 0x8037, 0x809E, 0x80A0, 0x0BD0, 0x8C89]);
  EP.gl_enable = (cap) => { if (CAPS.has(cap)) gl.enable(cap); };
  EP.gl_disable = (cap) => { if (CAPS.has(cap)) gl.disable(cap); };

  EP.gl_getString = function (name) {
    switch (name) {
      case 0x1F00: return 'Eagler (WebGL2)';                       // VENDOR
      case 0x1F01: return gl.getParameter(gl.RENDERER) || 'WebGL2'; // RENDERER
      case 0x1F02: return '3.2.0 Eagler WebGL2 bridge';             // VERSION
      case 0x8B8C: return '1.50 Eagler';                            // SHADING_LANGUAGE_VERSION
      case 0x1F03: return '';                                        // EXTENSIONS
      default: return '';
    }
  };
  EP.gl_getInteger = function (pname) {
    switch (pname) {
      case 0x821B: return 3;   // MAJOR_VERSION
      case 0x821C: return 2;   // MINOR_VERSION
      case 0x821D: return 0;   // NUM_EXTENSIONS
      case 0x84FF: return EP.anisotropic ? gl.getParameter(EP.anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
    }
    try {
      const v = gl.getParameter(pname);
      if (v === null || v === undefined) return 0;
      if (typeof v === 'boolean') return v ? 1 : 0;
      if (typeof v === 'number') return v | 0;
      if (v instanceof WebGLTexture) return [...T.tex.map].find((e) => e[1] === v)?.[0] || 0;
      if (v instanceof WebGLFramebuffer) return [...T.fbo.map].find((e) => e[1] === v)?.[0] || 0;
      if (v instanceof WebGLBuffer) return [...T.buf.map].find((e) => e[1] === v)?.[0] || 0;
      if (v instanceof WebGLProgram) return v.__id || 0;
      if (v.length !== undefined) return v[0] | 0;
    } catch (e) { }
    return 0;
  };

  // ------------------------------------------------------------------ textures
  const texInfo = new Map(); // id -> {w,h,ifmt} for level 0 (WebGL has no glGetTexLevelParameter)
  const boundTex = {};       // unit/target -> id (only 2D tracked)
  let activeUnit = 0, proxy = { w: 0, h: 0, ifmt: 0 };
  const origActive = null;
  EP.gl_bindTexture = (target, id) => { boundTex[target] = id; gl.bindTexture(target, get(T.tex, id)); };
  function sizedFormat(ifmt, format, type) {
    if (ifmt === 0x1902 || ifmt === 0x81A5 || ifmt === 0x81A6 || ifmt === 0x81A7) { // DEPTH_COMPONENT(16/24/32)
      if (type === 0x1406) return 0x8CAC;   // DEPTH_COMPONENT32F
      if (ifmt === 0x81A5) return 0x81A5;   // DEPTH_COMPONENT16
      return 0x81A6;                        // DEPTH_COMPONENT24
    }
    if (ifmt === 0x1908 && type === 0x1401) return 0x8058; // RGBA + UBYTE -> RGBA8
    if (ifmt === 0x1907 && type === 0x1401) return 0x8051; // RGB -> RGB8
    if (ifmt === 0x1903 && type === 0x1401) return 0x8229; // RED -> R8
    if (ifmt === 0x8227 && type === 0x1401) return 0x822B; // RG -> RG8
    return ifmt;
  }
  function fixType(format, type) {
    if (type === 0x8367 || type === 0x8035) return 0x1401; // UNSIGNED_INT_8_8_8_8(_REV) -> UBYTE (little endian RGBA)
    if ((format === 0x1902) && type === 0x1405) return 0x1405;
    return type;
  }
  EP.gl_texImage2D = function (target, level, ifmt, w, h, border, format, type, ptr) {
    if (target === 0x8064) { // PROXY_TEXTURE_2D
      const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      proxy = (w <= max && h <= max) ? { w, h, ifmt } : { w: 0, h: 0, ifmt: 0 };
      return;
    }
    if (format === 0x80E1) format = 0x1908; // BGRA -> RGBA (best effort)
    type = fixType(format, type);
    const sized = sizedFormat(ifmt, format, type);
    if (sized === 0x8CAC) type = 0x1406;
    if (sized === 0x81A6 && type !== 0x1405) type = 0x1405;
    if (sized === 0x81A5 && type !== 0x1403 && type !== 0x1405) type = 0x1403;
    if (level === 0) texInfo.set(boundTex[target], { w, h, ifmt });
    if (ptr) { const [v, off] = viewFor(type, ptr); gl.texImage2D(target, level, sized, w, h, border, format, type, v, off); }
    else gl.texImage2D(target, level, sized, w, h, border, format, type, null);
  };
  EP.gl_texSubImage2D = function (target, level, x, y, w, h, format, type, ptr) {
    if (format === 0x80E1) format = 0x1908;
    type = fixType(format, type);
    const [v, off] = viewFor(type, ptr);
    gl.texSubImage2D(target, level, x, y, w, h, format, type, v, off);
  };
  EP.gl_getTexLevelParameteri = function (target, level, pname) {
    const info = target === 0x8064 ? proxy : (texInfo.get(boundTex[target]) || { w: 0, h: 0, ifmt: 0 });
    const s = Math.max(1, 1 << level);
    if (pname === 0x1000) return info.w ? Math.max(1, info.w / s | 0) : 0; // WIDTH
    if (pname === 0x1001) return info.h ? Math.max(1, info.h / s | 0) : 0; // HEIGHT
    if (pname === 0x1003) return info.ifmt;                                 // INTERNAL_FORMAT
    return 0;
  };
  const TEXPARAMS = new Set([0x2800, 0x2801, 0x2802, 0x2803, 0x8072, 0x813A, 0x813B, 0x813C, 0x813D, 0x884C, 0x884D]);
  EP.gl_texParameteri = (t, p, v) => {
    if (p === 0x84FE) { if (EP.anisotropic) gl.texParameterf(t, p, v); return; }
    if (TEXPARAMS.has(p)) gl.texParameteri(t, p, v === 0x812D ? 0x812F : v); // CLAMP_TO_BORDER -> EDGE
  };
  EP.gl_texParameterf = (t, p, v) => {
    if (p === 0x84FE) { if (EP.anisotropic) gl.texParameterf(t, p, v); return; }
    if (p === 0x8501) return; // TEXTURE_LOD_BIAS: not in WebGL
    if (TEXPARAMS.has(p)) gl.texParameterf(t, p, v);
  };
  const PIXELSTORE = new Set([0x0CF5, 0x0CF2, 0x0CF3, 0x0CF4, 0x0D05, 0x0D02, 0x0D03, 0x0D04, 0x806E, 0x806D]);
  EP.gl_pixelStorei = (p, v) => { if (PIXELSTORE.has(p)) gl.pixelStorei(p, v); };
  EP.gl_readPixels = function (x, y, w, h, format, type, ptr) {
    if (format === 0x80E1) format = 0x1908;
    type = fixType(format, type);
    const [v, off] = viewFor(type, ptr);
    gl.readPixels(x, y, w, h, format, type, v, off);
  };
  let tmpFbo = null;
  EP.gl_getTexImage = function (target, level, format, type, ptr) {
    const info = texInfo.get(boundTex[target]); if (!info) return;
    const w = Math.max(1, info.w >> level), h = Math.max(1, info.h >> level);
    if (!tmpFbo) tmpFbo = gl.createFramebuffer();
    const prev = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tmpFbo);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, target, get(T.tex, boundTex[target]), level);
    EP.gl_readPixels(0, 0, w, h, format, type, ptr);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prev);
  };

  // ------------------------------------------------------------------ buffers
  EP.gl_bindBuffer = (target, id) => gl.bindBuffer(target, get(T.buf, id));
  EP.gl_bufferDataSize = (target, size, usage) => gl.bufferData(target, size, usage);
  EP.gl_bufferData = (target, ptr, size, usage) => { views(); gl.bufferData(target, U8, usage, ptr, size); };
  EP.gl_bufferSubData = (target, offset, ptr, size) => { views(); gl.bufferSubData(target, offset, U8, ptr, size); };
  EP.gl_bufferSize = (target) => gl.getBufferParameter(target, gl.BUFFER_SIZE) | 0;
  const mapped = {};
  EP.gl_mapBegin = (target, addr, size) => { mapped[target] = [addr, size]; };
  EP.gl_unmapBuffer = (target) => { const m = mapped[target]; if (m) { views(); gl.bufferSubData(target, 0, U8, m[0], m[1]); delete mapped[target]; } return 1; };
  EP.gl_bindVertexArray = (id) => gl.bindVertexArray(get(T.vao, id));
  EP.gl_drawArrays = (mode, first, count) => { fixPointerKinds(); fixGenericAttribs(); gl.drawArrays(mode, first, count); };
  EP.gl_drawElements = (mode, count, type, offset) => { fixPointerKinds(); fixGenericAttribs(); gl.drawElements(mode, count, type, offset); };

  // ------------------------------------------------------------------ framebuffers
  EP.gl_bindFramebuffer = (target, id) => gl.bindFramebuffer(target, get(T.fbo, id));
  EP.gl_bindRenderbuffer = (target, id) => gl.bindRenderbuffer(target, get(T.rb, id));
  EP.gl_framebufferTexture2D = (target, att, textarget, tex, level) => gl.framebufferTexture2D(target, att, textarget, get(T.tex, tex), level);
  EP.gl_framebufferRenderbuffer = (target, att, rbt, rb) => gl.framebufferRenderbuffer(target, att, rbt, get(T.rb, rb));
  EP.gl_rbFormat = (f) => f === 0x1902 ? 0x81A6 : f === 0x84F9 ? 0x88F0 : f === 0x1908 ? 0x8058 : f;

  // ------------------------------------------------------------------ queries
  EP.gl_beginQuery = (target, id) => { try { gl.beginQuery(target, get(T.query, id)); } catch (e) { } };
  EP.gl_getQueryObjecti = (id, pname) => {
    const q = get(T.query, id); if (!q) return 0;
    if (pname === 0x8867) return gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) ? 1 : 0;
    return gl.getQueryParameter(q, gl.QUERY_RESULT) | 0;
  };

  // ------------------------------------------------------------------ chunk heap
  // Opaque chunk layers: every section's vertices in one buffer per layer (allocated in 4-vertex units), drawn with
  // one WEBGL_multi_draw call per layer (?noheap: vanilla, one buffer and draw per section).
  const HEAP_STRIDE = 32; // DefaultVertexFormat.BLOCK
  const HEAP_ZERO3 = new Float32Array(3);
  let heapMulti = null, heapBatch = 0, heapIndex = null, heapIndexVerts = 0;
  const heaps = [], heapSlots = new Map();
  EP.heapAvailable = () => !!gl && !/[?&]noheap/.test(EP.qs());
  function heapInit() {
    if (heapMulti !== null) return;
    heapMulti = gl.getExtension('WEBGL_multi_draw') || false;
    const maxVec = gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) | 0;
    heapBatch = Math.min(256, maxVec - 128);
    if (heapBatch < 16) heapMulti = false;
    if (/[?&]nomultidraw/.test(EP.qs())) heapMulti = false;
    console.log('[EP] chunk heap: ' + (heapMulti ? 'multi-draw, ' + heapBatch + ' sections per call' : 'one draw per section'));
  }
  function heapOf(layer) {
    let h = heaps[layer];
    if (!h) {
      h = heaps[layer] = { buf: gl.createBuffer(), cap: 0, free: [], ver: 0 };
      heapGrow(h, 1 << 22);
    }
    return h;
  }
  function heapGrow(h, need) {
    let cap = Math.max(h.cap * 2, 1 << 22);
    while (cap - h.cap < need) cap *= 2;
    const nb = gl.createBuffer();
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, nb);
    gl.bufferData(gl.COPY_WRITE_BUFFER, cap, gl.STATIC_DRAW);
    if (h.cap > 0) {
      gl.bindBuffer(gl.COPY_READ_BUFFER, h.buf);
      gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, h.cap);
      gl.bindBuffer(gl.COPY_READ_BUFFER, null);
      gl.deleteBuffer(h.buf);
    }
    gl.bindBuffer(gl.COPY_WRITE_BUFFER, null);
    heapFreeRange(h, h.cap, cap - h.cap);
    h.buf = nb; h.cap = cap; h.ver++;
    heapIndices(cap / HEAP_STRIDE);
  }
  // sequential quad indices (0 1 2 2 3 0 ...) covering every vertex of the largest heap
  function heapIndices(verts) {
    if (verts <= heapIndexVerts) return;
    const quads = verts / 4, idx = new Uint32Array(quads * 6);
    for (let q = 0, v = 0, i = 0; q < quads; q++, v += 4) { idx[i++] = v; idx[i++] = v + 1; idx[i++] = v + 2; idx[i++] = v + 2; idx[i++] = v + 3; idx[i++] = v; }
    if (!heapIndex) heapIndex = gl.createBuffer();
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, heapIndex);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    heapIndexVerts = verts;
  }
  function heapFreeRange(h, off, size) {
    if (size <= 0) return;
    const f = h.free; let i = 0;
    while (i < f.length && f[i][0] < off) i++;
    f.splice(i, 0, [off, size]);
    if (i + 1 < f.length && f[i][0] + f[i][1] === f[i + 1][0]) { f[i][1] += f[i + 1][1]; f.splice(i + 1, 1); }
    if (i > 0 && f[i - 1][0] + f[i - 1][1] === f[i][0]) { f[i - 1][1] += f[i][1]; f.splice(i, 1); }
  }
  function heapAlloc(h, size) {
    for (;;) {
      const f = h.free;
      for (let i = 0; i < f.length; i++) {
        if (f[i][1] >= size) {
          const off = f[i][0];
          if (f[i][1] === size) f.splice(i, 1); else { f[i][0] += size; f[i][1] -= size; }
          return off;
        }
      }
      heapGrow(h, size);
    }
  }
  EP.heapFree = function (key) {
    const s = heapSlots.get(key); if (!s) return;
    heapSlots.delete(key);
    heapFreeRange(heaps[s.layer], s.off, s.size);
  };
  // Face groups (as in Sodium): the quads of a section are stored grouped by the axis their geometric normal points
  // along, so a draw can leave out groups that face away from the camera. Those faces are back faces the GPU would
  // cull anyway (chunk layers draw with culling on), so the picture does not change; only less is sent to the GPU.
  // Group order: 0 any direction, 1 -X, 2 +X, 3 -Y, 4 +Y, 5 -Z, 6 +Z. Each group keeps its farthest plane along the axis.
  const heapNoFaces = /[?&]nofacecull/.test(EP.qs());
  let heapScratch = new Uint32Array(1 << 14), heapGroupOf = new Uint8Array(4096), heapPlaneOf = new Float32Array(4096);
  function heapGroup(f, q) { // f: Float32Array over the section's vertices; returns the group, sets heapGroup.plane
    const b = q * 32; // 4 vertices x 8 floats (32-byte stride)
    const x0 = f[b], y0 = f[b + 1], z0 = f[b + 2], x1 = f[b + 8], y1 = f[b + 9], z1 = f[b + 10], x2 = f[b + 16], y2 = f[b + 17], z2 = f[b + 18];
    const x3 = f[b + 24], y3 = f[b + 25], z3 = f[b + 26];
    const ax = x1 - x0, ay = y1 - y0, az = z1 - z0, bx = x2 - x0, by = y2 - y0, bz = z2 - z0;
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const E = 1e-6 * (Math.abs(nx) + Math.abs(ny) + Math.abs(nz));
    if (E === 0) return 0;
    if (Math.abs(ny) <= E && Math.abs(nz) <= E && x0 === x1 && x0 === x2 && x0 === x3) { heapGroup.plane = x0; return nx > 0 ? 2 : 1; }
    if (Math.abs(nx) <= E && Math.abs(nz) <= E && y0 === y1 && y0 === y2 && y0 === y3) { heapGroup.plane = y0; return ny > 0 ? 4 : 3; }
    if (Math.abs(nx) <= E && Math.abs(ny) <= E && z0 === z1 && z0 === z2 && z0 === z3) { heapGroup.plane = z0; return nz > 0 ? 6 : 5; }
    return 0;
  }
  EP.heapUpload = function (layer, key, ptr, size, verts) {
    heapInit();
    EP.heapFree(key);
    if (verts <= 0 || size <= 0) return;
    const h = heapOf(layer);
    const alloc = Math.ceil(size / (HEAP_STRIDE * 4)) * HEAP_STRIDE * 4; // whole quads, so indices line up
    const off = heapAlloc(h, alloc);
    views();
    const quads = verts >> 2;
    let groups = null, data = U8.subarray(ptr, ptr + size);
    if (!heapNoFaces && size === quads * 128 && (ptr & 3) === 0) {
      const f = new Float32Array(U8.buffer, U8.byteOffset + ptr, size >> 2), src = new Uint32Array(U8.buffer, U8.byteOffset + ptr, size >> 2);
      if (heapGroupOf.length < quads) { heapGroupOf = new Uint8Array(quads * 2); heapPlaneOf = new Float32Array(quads * 2); }
      const g = heapGroupOf, plane = heapPlaneOf, count = [0, 0, 0, 0, 0, 0, 0];
      for (let q = 0; q < quads; q++) { const k = heapGroup(f, q); g[q] = k; plane[q] = heapGroup.plane; count[k]++; }
      if (count[0] !== quads) {
        if (heapScratch.length < (size >> 2)) heapScratch = new Uint32Array(size);
        const dst = heapScratch;
        groups = [];
        const pos = [0, 0, 0, 0, 0, 0, 0];
        for (let k = 0, first = 0; k < 7; k++) {
          pos[k] = first;
          groups.push({ first, count: count[k], plane: (k & 1) ? -Infinity : Infinity }); // -axis groups: max plane, +axis: min
          first += count[k];
        }
        for (let q = 0; q < quads; q++) {
          const k = g[q];
          const o = (pos[k]++) * 32, i = q * 32;
          for (let j = 0; j < 32; j++) dst[o + j] = src[i + j];
          if (k) { const gr = groups[k]; gr.plane = (k & 1) ? Math.max(gr.plane, plane[q]) : Math.min(gr.plane, plane[q]); }
        }
        data = new Uint8Array(dst.buffer, 0, size);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, h.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, off, data);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    heapSlots.set(key, { layer, off, size: alloc, verts, groups });
  };
  const HEAP_ATTRIBS = [ // name, size, type, normalized, integer, offset
    ['Position', 3, 0x1406, false, false, 0], ['Color', 4, 0x1401, true, false, 12], ['UV0', 2, 0x1406, false, false, 16],
    ['UV2', 2, 0x1402, false, true, 24], ['Normal', 3, 0x1400, true, false, 28]];
  function heapVao(h, layer, p) {
    const c = p.__heap || (p.__heap = []);
    let e = c[layer];
    if (e && e.ver === h.ver) return e.vao;
    if (e) gl.deleteVertexArray(e.vao);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, h.buf);
    for (const [name, n, type, norm, int, off] of HEAP_ATTRIBS) {
      const loc = gl.getAttribLocation(p, name);
      if (loc < 0) continue;
      gl.enableVertexAttribArray(loc);
      if (int) gl.vertexAttribIPointer(loc, n, type, HEAP_STRIDE, off); else gl.vertexAttribPointer(loc, n, type, norm, HEAP_STRIDE, off);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, heapIndex);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    c[layer] = { vao, ver: h.ver };
    return vao;
  }
  let heapCounts = new Int32Array(1024), heapOffsets = new Int32Array(1024), heapXyz = new Float32Array(3072);
  EP.heapDraw = function (layer, keys, xyz, n) {
    const h = heaps[layer], p = curProg;
    if (!h || !p || !n) return;
    if (heapCounts.length < n * 4) { heapCounts = new Int32Array(n * 8); heapOffsets = new Int32Array(n * 8); heapXyz = new Float32Array(n * 24); }
    let m = 0;
    const emit = (first, cnt, x, y, z) => { // quads [first, first+cnt) of the heap, 6 indices each (uint32 offsets)
      heapCounts[m] = cnt * 6; heapOffsets[m] = first * 24;
      heapXyz[m * 3] = x; heapXyz[m * 3 + 1] = y; heapXyz[m * 3 + 2] = z; m++;
    };
    for (let i = 0; i < n; i++) {
      const s = heapSlots.get(keys[i]);
      if (!s) continue;
      const G = s.groups, base = s.off / HEAP_STRIDE / 4, x = xyz[i * 3], y = xyz[i * 3 + 1], z = xyz[i * 3 + 2];
      if (!G) { emit(base, s.verts >> 2, x, y, z); continue; }
      // camera relative to the section origin (xyz = origin - camera)
      const cx = -x, cy = -y, cz = -z, e = 1e-3;
      let runFirst = -1, runEnd = 0;
      for (let k = 0; k < 7; k++) {
        const g = G[k];
        if (!g.count) continue;
        let vis = true;
        if (k) {
          const c = k <= 2 ? cx : k <= 4 ? cy : cz;
          vis = (k & 1) ? c < g.plane + e : c > g.plane - e; // -axis faces are seen from below their plane, +axis from above
        }
        if (!vis) continue;
        if (runFirst >= 0 && g.first === runEnd) { runEnd += g.count; continue; }
        if (runFirst >= 0) emit(base + runFirst, runEnd - runFirst, x, y, z);
        runFirst = g.first; runEnd = g.first + g.count;
      }
      if (runFirst >= 0) emit(base + runFirst, runEnd - runFirst, x, y, z);
    }
    xyz = heapXyz;
    if (!m) return;
    gl.bindVertexArray(heapVao(h, layer, p));
    const L = p.__heapLoc || (p.__heapLoc = { eo: gl.getUniformLocation(p, 'EaglerOffsets'), em: gl.getUniformLocation(p, 'EaglerMulti'),
      co: gl.getUniformLocation(p, 'ChunkOffset') });
    if (heapMulti && L.eo && L.em) {
      gl.uniform1i(L.em, 1);
      for (let i = 0; i < m; i += heapBatch) {
        const k = Math.min(heapBatch, m - i);
        gl.uniform3fv(L.eo, xyz, i * 3, k * 3);
        heapMulti.multiDrawElementsWEBGL(gl.TRIANGLES, heapCounts, i, gl.UNSIGNED_INT, heapOffsets, i, k);
      }
      gl.uniform1i(L.em, 0);
    } else {
      for (let i = 0; i < m; i++) {
        if (L.co) gl.uniform3fv(L.co, xyz, i * 3, 3);
        gl.drawElements(gl.TRIANGLES, heapCounts[i], gl.UNSIGNED_INT, heapOffsets[i]);
      }
      // 9r: put ChunkOffset back to 0. Java's Uniform object holds its own WebGLUniformLocation, so the uniform cache
      // (installStateCache) would skip Java's own set(0,0,0) and later block-shader draws outside the terrain pass
      // (Create contraptions / kinetic parts, Sable sub-levels...) would keep the last section's offset and vanish.
      if (L.co) gl.uniform3fv(L.co, HEAP_ZERO3, 0, 3);
    }
    gl.bindVertexArray(null);
  };

  // ------------------------------------------------------------------ shaders
  // Minecraft's core shaders are GLSL 150 (desktop). Translate to GLSL ES 3.00.
  function translateShader(src, type) {
    let s = src.replace(/^[ \t]*#version[^\n]*$/mg, '');
    const header = ['#version 300 es', 'precision highp float;', 'precision highp int;',
      'precision highp sampler2D;', 'precision highp sampler2DShadow;', 'precision highp isampler2D;', 'precision highp usampler2D;'];
    // desktop-only bits
    s = s.replace(/\btexture2D\b/g, 'texture');
    s = s.replace(/\bnoperspective\b/g, '');
    s = fixImplicitIntToFloat(s);
    // chunk heap (ChunkHeap / EP.heapDraw): with a multi-draw, each draw takes its section offset from an array
    if (type === gl.VERTEX_SHADER && heapMulti && /uniform\s+vec3\s+ChunkOffset\s*;/.test(s)) {
      header.splice(1, 0, '#extension GL_ANGLE_multi_draw : require');
      s = s.replace(/uniform\s+vec3\s+ChunkOffset\s*;/, '@@EAGLER_CHUNK_OFFSET@@');
      s = s.replace(/\bChunkOffset\b/g, 'eaglerChunkOffset()');
      s = s.replace('@@EAGLER_CHUNK_OFFSET@@', 'uniform vec3 ChunkOffset;\nuniform vec3 EaglerOffsets[' + heapBatch + '];\nuniform int EaglerMulti;\n'
        + 'vec3 eaglerChunkOffset() { return EaglerMulti != 0 ? EaglerOffsets[gl_DrawID] : ChunkOffset; }');
    }
    return header.join('\n') + '\n' + s;
  }
  // GLSL 1.50 converts int -> float implicitly (e.g. `ivec2 uv; uv / 256.0`); GLSL ES 3.00 does not.
  // Wrap identifiers declared as int/ivecN where they meet a float literal in arithmetic.
  function fixImplicitIntToFloat(s) {
    const intVars = new Map();
    for (const m of s.matchAll(/\b(int|ivec[234])\s+([A-Za-z_]\w*)\s*(?=[;,)=\[])/g)) intVars.set(m[2], m[1]);
    if (intVars.size === 0) return s;
    const conv = (t) => t === 'int' ? 'float' : 'vec' + t.slice(4);
    const FL = '(\\d+\\.\\d*(?:[eE][-+]?\\d+)?|\\.\\d+(?:[eE][-+]?\\d+)?)';
    for (const [name, t] of intVars) {
      const after = new RegExp('(^|[^\\w.])' + name + '(\\s*[-+*/]\\s*)' + FL, 'g');
      s = s.replace(after, (m, pre, op, lit) => pre + conv(t) + '(' + name + ')' + op + lit);
      const before = new RegExp(FL + '(\\s*[-+*/]\\s*)' + name + '(?![\\w.\\[])', 'g');
      s = s.replace(before, (m, lit, op) => lit + op + conv(t) + '(' + name + ')');
    }
    // plain assignment of an int-typed variable to a float-typed one: `texCoord2 = UV2;`
    const floatVars = new Map();
    for (const m of s.matchAll(/\b(float|vec[234])\s+([A-Za-z_]\w*)\s*(?=[;,)=\[])/g)) floatVars.set(m[2], m[1]);
    s = s.replace(/(^|[^\w.])([A-Za-z_]\w*)(\s*=\s*)([A-Za-z_]\w*)(\s*;)/gm, (m, pre, dst, eq, src, end) => {
      const dt = floatVars.get(dst), st = intVars.get(src);
      if (dt && st && conv(st) === dt) return pre + dst + eq + dt + '(' + src + ')' + end;
      return m;
    });
    // 9p: a float-typed variable (or its swizzle) next to an integer literal: `sourceColor.r * 255` (Create Big Cannons smoke)
    for (const name of floatVars.keys()) {
      const a2 = new RegExp('(^|[^\\w.])(' + name + '(?:\\.[xyzwrgba]{1,4})?)(\\s*[-+*/]\\s*)(\\d+)(?![\\w.])', 'g');
      s = s.replace(a2, (m, pre, v, op, n) => pre + v + op + n + '.0');
      const b2 = new RegExp('(^|[^\\w.])(\\d+)(\\s*[-+*/]\\s*)(' + name + ')(?![\\w\\[])', 'g');
      s = s.replace(b2, (m, pre, n, op, v) => pre + n + '.0' + op + v);
    }
    return s;
  }
  EP.translateShader = translateShader;
  EP.gl_shaderSourceStr = (id, src) => { const sh = get(T.shader, id); sh.__src = src; gl.shaderSource(sh, translateShader(src, gl.getShaderParameter(sh, gl.SHADER_TYPE))); };
  EP.gl_shaderSource = (id, count, stringsPtr, lengthPtr) => {
    views(); let src = '';
    for (let i = 0; i < count; i++) {
      const p = Number(new BigUint64Array(memBuf, stringsPtr + i * 8, 1)[0]);
      const len = lengthPtr ? I32[(lengthPtr >> 2) + i] : -1;
      src += cstr(p, len);
    }
    EP.gl_shaderSourceStr(id, src);
  };
  EP.gl_compileShader = (id) => {
    const sh = get(T.shader, id); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) console.warn('[EP] shader compile failed:', gl.getShaderInfoLog(sh), '\n', sh.__src);
  };
  EP.gl_getShaderi = (id, pname) => {
    const sh = get(T.shader, id);
    if (pname === 0x8B84) return (gl.getShaderInfoLog(sh) || '').length + 1; // INFO_LOG_LENGTH
    if (pname === 0x8B88) return (sh.__src || '').length + 1;              // SHADER_SOURCE_LENGTH
    const v = gl.getShaderParameter(sh, pname); return typeof v === 'boolean' ? (v ? 1 : 0) : (v | 0);
  };
  EP.gl_getShaderInfoLog = (id) => gl.getShaderInfoLog(get(T.shader, id)) || '';
  EP.gl_attachShader = (p, s) => gl.attachShader(get(T.prog, p), get(T.shader, s));
  EP.gl_bindAttribLocation = (p, i, name) => gl.bindAttribLocation(get(T.prog, p), i, name);
  EP.gl_linkProgram = (id) => {
    const p = get(T.prog, id); gl.linkProgram(p);
    p.__locs = [null]; p.__locByName = new Map();
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn('[EP] program link failed:', gl.getProgramInfoLog(p)); return; }
    // attribute kinds (0 float, 1 int, 2 uint): WebGL requires the generic value of a disabled attribute array to
    // match the shader input type (desktop GL does not), see fixGenericAttribs
    p.__attrKinds = [];
    const n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
    for (let i = 0; i < n; i++) {
      const a = gl.getActiveAttrib(p, i); if (!a || a.name.startsWith('gl_')) continue;
      const loc = gl.getAttribLocation(p, a.name); if (loc < 0) continue;
      const t = a.type;
      const kind = (t === 0x1404 || (t >= 0x8B53 && t <= 0x8B55)) ? 1 : (t === 0x1405 || (t >= 0x8DC6 && t <= 0x8DC8)) ? 2 : 0;
      p.__attrKinds.push([loc, kind]);
    }
  };
  // WebGL fails a draw when an enabled attribute array's pointer kind (float / integer) differs from the shader input
  // type (desktop GL converts): e.g. rendertype_item_entity_translucent_cull reads `in vec2 UV1` while the vertex
  // format sets UV1 with glVertexAttribIPointer. Pointer settings are recorded per VAO and re-issued in the kind the
  // current program wants just before each draw.
  const vaoState = new Map(); // VAO object (null = default) -> Map(location -> {size, type, normalized, stride, offset, buf, int})
  let curVao = null, curArrayBuf = null, rawVP = null, rawVIP = null, rawBB = null;
  // Redundant-state filter (session 7d). Minecraft re-issues a lot of state that is already set; WebGL calls that
  // would not change anything are dropped here. Objects keep their own caches (texture params on the texture, last
  // uniform value on the location), so deleting and recreating stays correct. ?nostatecache turns it off.
  function installStateCache(g) {
    const wrap = (name, fn) => { const orig = g[name].bind(g); g[name] = fn(orig); };
    let unit = 0x84C0; const texBind = new Map(); // unit*65536+target -> texture
    const boundTex = (target) => texBind.get(unit * 65536 + target);
    wrap('activeTexture', (o) => (u) => { if (u !== unit) { unit = u; o(u); } });
    wrap('bindTexture', (o) => (t, tex) => { const k = unit * 65536 + t; if (texBind.get(k) !== tex || tex === undefined) { texBind.set(k, tex); o(t, tex); } });
    wrap('deleteTexture', (o) => (tex) => { for (const [k, v] of texBind) if (v === tex) texBind.set(k, null); o(tex); });
    for (const name of ['texParameteri', 'texParameterf']) {
      wrap(name, (o) => (t, p, v) => {
        const tex = boundTex(t);
        if (tex) { const c = tex.__p || (tex.__p = {}); if (c[p] === v) return; c[p] = v; }
        o(t, p, v);
      });
    }
    const pixelStore = {};
    wrap('pixelStorei', (o) => (p, v) => { if (pixelStore[p] !== v) { pixelStore[p] = v; o(p, v); } });
    let prog;
    wrap('useProgram', (o) => (p) => { if (p !== prog) { prog = p; o(p); } });
    wrap('deleteProgram', (o) => (p) => { if (p === prog) prog = undefined; o(p); });
    wrap('linkProgram', (o) => (p) => { if (p === prog) prog = undefined; o(p); });
    let vao;
    wrap('bindVertexArray', (o) => (v) => { if (v !== vao) { vao = v; o(v); } });
    wrap('deleteVertexArray', (o) => (v) => { if (v === vao) vao = undefined; o(v); });
    const caps = new Map();
    wrap('enable', (o) => (c) => { if (caps.get(c) !== true) { caps.set(c, true); o(c); } });
    wrap('disable', (o) => (c) => { if (caps.get(c) !== false) { caps.set(c, false); o(c); } });
    const last = {};
    for (const name of ['blendFunc', 'blendFuncSeparate', 'blendEquation', 'blendEquationSeparate', 'depthFunc', 'depthMask',
      'colorMask', 'viewport', 'cullFace', 'frontFace', 'polygonOffset', 'clearColor', 'clearDepth', 'lineWidth', 'scissor', 'stencilMask']) {
      wrap(name, (o) => function () {
        const key = Array.prototype.join.call(arguments, ',');
        if (last[name] !== key) { last[name] = key; o.apply(null, arguments); }
      });
    }
    for (const name of ['uniform1i', 'uniform1f']) {
      wrap(name, (o) => (l, v) => { if (!l) return; if (l.__v !== v) { l.__v = v; o(l, v); } });
    }
    const same = (l, data, off, len) => {
      const c = l.__a;
      if (c && c.length === len) {
        for (let i = 0; i < len; i++) if (c[i] !== data[off + i]) { c.set(data.subarray(off, off + len)); return false; }
        return true;
      }
      l.__a = data.slice(off, off + len); return false;
    };
    for (const name of ['uniform1fv', 'uniform2fv', 'uniform3fv', 'uniform4fv', 'uniform1iv', 'uniform2iv', 'uniform3iv', 'uniform4iv']) {
      wrap(name, (o) => (l, data, off, len) => {
        if (!l) return;
        if (off === undefined) { o(l, data); return; }
        if (same(l, data, off, len)) return;
        o(l, data, off, len);
      });
    }
    for (const name of ['uniformMatrix2fv', 'uniformMatrix3fv', 'uniformMatrix4fv']) {
      wrap(name, (o) => (l, tr, data, off, len) => {
        if (!l) return;
        if (off === undefined) { o(l, tr, data); return; }
        if (same(l, data, off, len) && l.__t === tr) return;
        l.__t = tr; o(l, tr, data, off, len);
      });
    }
  }

  function trackAttribPointers(g) {
    rawVP = g.vertexAttribPointer.bind(g); rawVIP = g.vertexAttribIPointer.bind(g); rawBB = g.bindBuffer.bind(g);
    const bv = g.bindVertexArray.bind(g), dv = g.deleteVertexArray.bind(g);
    const st = () => { let m = vaoState.get(curVao); if (!m) vaoState.set(curVao, m = new Map()); return m; };
    g.vertexAttribPointer = (i, size, type, normalized, stride, offset) => { st().set(i, { size, type, normalized, stride, offset, buf: curArrayBuf, int: false }); rawVP(i, size, type, normalized, stride, offset); };
    g.vertexAttribIPointer = (i, size, type, stride, offset) => { st().set(i, { size, type, normalized: false, stride, offset, buf: curArrayBuf, int: true }); rawVIP(i, size, type, stride, offset); };
    g.bindBuffer = (t, b) => { if (t === g.ARRAY_BUFFER) curArrayBuf = b; rawBB(t, b); };
    g.bindVertexArray = (v) => { curVao = v; bv(v); };
    g.deleteVertexArray = (v) => { vaoState.delete(v); dv(v); };
  }
  function fixPointerKinds() {
    const k = curProg && curProg.__attrKinds; if (!k) return;
    const m = vaoState.get(curVao); if (!m) return;
    let touched = false;
    for (let i = 0; i < k.length; i++) {
      const loc = k[i][0], r = m.get(loc); if (!r) continue;
      const wantInt = k[i][1] !== 0;
      if (r.int === wantInt) continue;
      if (wantInt && !(r.type >= 0x1400 && r.type <= 0x1405)) continue; // only integer types can be read as integers
      rawBB(gl.ARRAY_BUFFER, r.buf); touched = true;
      if (wantInt) rawVIP(loc, r.size, r.type, r.stride, r.offset); else rawVP(loc, r.size, r.type, false, r.stride, r.offset);
      r.int = wantInt;
    }
    if (touched) rawBB(gl.ARRAY_BUFFER, curArrayBuf);
  }
  const genericKind = [];
  function fixGenericAttribs() {
    const k = curProg && curProg.__attrKinds; if (!k) return;
    for (let i = 0; i < k.length; i++) {
      const loc = k[i][0], kind = k[i][1];
      if ((genericKind[loc] | 0) === kind) continue;
      genericKind[loc] = kind;
      if (kind === 1) gl.vertexAttribI4i(loc, 0, 0, 0, 0);
      else if (kind === 2) gl.vertexAttribI4ui(loc, 0, 0, 0, 0);
      else gl.vertexAttrib4f(loc, 0, 0, 0, 1);
    }
  }
  EP.gl_getProgrami = (id, pname) => {
    const p = get(T.prog, id);
    if (pname === 0x8B84) return (gl.getProgramInfoLog(p) || '').length + 1;
    const v = gl.getProgramParameter(p, pname); return typeof v === 'boolean' ? (v ? 1 : 0) : (v | 0);
  };
  EP.gl_getProgramInfoLog = (id) => gl.getProgramInfoLog(get(T.prog, id)) || '';
  let curProg = null;
  EP.gl_useProgram = (id) => { curProg = get(T.prog, id); gl.useProgram(curProg); };
  EP.gl_getAttribLocation = (id, name) => gl.getAttribLocation(get(T.prog, id), name);
  EP.gl_getUniformLocation = (id, name) => {
    const p = get(T.prog, id); if (!p) return -1;
    if (p.__locByName.has(name)) return p.__locByName.get(name);
    const loc = gl.getUniformLocation(p, name);
    let r = -1;
    if (loc) { r = p.__locs.length; p.__locs.push(loc); }
    p.__locByName.set(name, r);
    return r;
  };
  function uloc(l) { return (curProg && l > 0) ? curProg.__locs[l] : null; }
  EP.gl_uniform1i = (l, v) => { const u = uloc(l); if (u) gl.uniform1i(u, v); };
  EP.gl_uniform1f = (l, v) => { const u = uloc(l); if (u) gl.uniform1f(u, v); };
  const UF = [null, 'uniform1fv', 'uniform2fv', 'uniform3fv', 'uniform4fv'];
  const UI = [null, 'uniform1iv', 'uniform2iv', 'uniform3iv', 'uniform4iv'];
  const UM = [null, null, 'uniformMatrix2fv', 'uniformMatrix3fv', 'uniformMatrix4fv'];
  EP.gl_uniformfv = (n, l, count, ptr) => { const u = uloc(l); if (!u) return; views(); gl[UF[n]](u, F32, ptr >> 2, n * count); };
  EP.gl_uniformiv = (n, l, count, ptr) => { const u = uloc(l); if (!u) return; views(); gl[UI[n]](u, I32, ptr >> 2, n * count); };
  EP.gl_uniformMatrixfv = (n, l, count, tr, ptr) => { const u = uloc(l); if (!u) return; views(); gl[UM[n]](u, !!tr, F32, ptr >> 2, n * n * count); };

  // ------------------------------------------------------------------ audio: OpenAL 1.1 subset on Web Audio
  // Minecraft decodes Ogg Vorbis itself (JOrbis) and hands PCM to OpenAL; sources are static (one buffer,
  // optional looping) or streaming (buffer queue). Distance attenuation is OpenAL's linear-clamped model, which
  // PannerNode's 'linear' model reproduces with the same refDistance/maxDistance/rolloffFactor.
  EP.al = (function () {
    let ctx = null, master = null;
    const bufs = new Map(), srcs = new Map();
    let nextBuf = 1, nextSrc = 1;
    const INITIAL = 0x1011, PLAYING = 0x1012, PAUSED = 0x1013, STOPPED = 0x1014;
    function audio() {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
        master = ctx.createGain(); master.connect(ctx.destination);
        // browsers start audio suspended until a user gesture
        const resume = () => { if (ctx.state !== 'running') ctx.resume(); };
        for (const ev of ['mousedown', 'keydown', 'touchstart', 'pointerdown']) window.addEventListener(ev, resume, true);
      }
      return ctx;
    }
    function src(id) { return srcs.get(id); }
    function route(s) { // relative sources (UI, music) are not spatialized
      try { s.gain.disconnect(); s.panner.disconnect(); } catch (e) { }
      if (s.relative) s.gain.connect(master);
      else { s.gain.connect(s.panner); s.panner.connect(master); }
    }
    function setPos(s) {
      const p = s.panner, [x, y, z] = s.pos;
      if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    }
    function stopNodes(s) {
      for (const q of s.playing) { q.node.onended = null; try { q.node.stop(); } catch (e) { } try { q.node.disconnect(); } catch (e) { } }
      s.playing = [];
    }
    function startNode(s, b, when, offset) {
      const n = ctx.createBufferSource();
      n.buffer = b.ab; n.playbackRate.value = s.pitch; n.loop = s.looping && !s.streaming;
      n.connect(s.gain);
      n.start(when, offset || 0);
      const rec = { node: n, buf: b, start: when, end: n.loop ? Infinity : when + (b.ab.duration - (offset || 0)) / s.pitch };
      n.onended = () => { const i = s.playing.indexOf(rec); if (i >= 0) s.playing.splice(i, 1); if (!s.playing.length && s.state === PLAYING) s.state = STOPPED; };
      s.playing.push(rec);
      return rec;
    }
    function scheduleQueue(s) { // streaming: play the queued, not yet scheduled buffers back to back
      let t = Math.max(ctx.currentTime, s.queueEnd || 0);
      for (const q of s.queue) {
        if (q.scheduled || !bufs.get(q.id)) continue;
        const b = bufs.get(q.id); if (!b.ab) { q.scheduled = true; q.end = t; continue; }
        const rec = startNode(s, b, t, 0);
        q.scheduled = true; q.end = rec.end; t = rec.end;
      }
      s.queueEnd = t;
    }
    return {
      open() { try { audio(); return true; } catch (e) { console.warn('[EP] no Web Audio', e); return false; } },
      genBuffer() { const id = nextBuf++; bufs.set(id, { ab: null }); return id; },
      deleteBuffer(id) { bufs.delete(id); },
      bufferData(id, format, ptr, size, freq) {
        const b = bufs.get(id); if (!b) return;
        views();
        const stereo = format === 0x1102 || format === 0x1103, sixteen = format === 0x1101 || format === 0x1103;
        const ch = stereo ? 2 : 1, frames = Math.floor(size / ((sixteen ? 2 : 1) * ch));
        if (frames <= 0) { b.ab = null; return; }
        const ab = audio().createBuffer(ch, frames, Math.max(3000, Math.min(768000, freq)));
        if (sixteen) {
          const v = (ptr & 1) ? new Int16Array(U8.slice(ptr, ptr + frames * ch * 2).buffer) : new Int16Array(memBuf, ptr, frames * ch);
          for (let c = 0; c < ch; c++) { const out = ab.getChannelData(c); for (let i = 0; i < frames; i++) out[i] = v[i * ch + c] / 32768; }
        } else {
          for (let c = 0; c < ch; c++) { const out = ab.getChannelData(c); for (let i = 0; i < frames; i++) out[i] = (U8[ptr + i * ch + c] - 128) / 128; }
        }
        b.ab = ab;
      },
      genSource() {
        audio();
        const id = nextSrc++;
        const s = { gain: ctx.createGain(), panner: ctx.createPanner(), relative: false, looping: false, pitch: 1, pos: [0, 0, 0],
          buffer: 0, queue: [], playing: [], state: INITIAL, streaming: false, queueEnd: 0, pausedAt: 0, startedAt: 0 };
        s.panner.panningModel = 'equalpower'; s.panner.distanceModel = 'linear';
        s.panner.refDistance = 0; s.panner.maxDistance = 10000; s.panner.rolloffFactor = 1;
        route(s); srcs.set(id, s); return id;
      },
      deleteSource(id) { const s = src(id); if (!s) return; stopNodes(s); try { s.gain.disconnect(); s.panner.disconnect(); } catch (e) { } srcs.delete(id); },
      sourcei(id, p, v) {
        const s = src(id); if (!s) return;
        if (p === 0x1009) { stopNodes(s); s.buffer = v; s.queue = []; s.streaming = false; s.queueEnd = 0; }  // AL_BUFFER
        else if (p === 0x1007) { s.looping = !!v; for (const q of s.playing) if (!s.streaming) q.node.loop = s.looping; } // AL_LOOPING
        else if (p === 0x202) { s.relative = !!v; route(s); }                                                     // AL_SOURCE_RELATIVE
        // AL_DISTANCE_MODEL (0xD000): Minecraft uses linear (0xD003) or none; the panner is always linear
        else if (p === 0xD000) { if (v === 0) { s.panner.rolloffFactor = 0; } }
      },
      sourcef(id, p, v) {
        const s = src(id); if (!s) return;
        if (p === 0x100A) s.gain.gain.value = v;                                                // AL_GAIN
        else if (p === 0x1003) { s.pitch = Math.max(0.01, v); for (const q of s.playing) q.node.playbackRate.value = s.pitch; } // AL_PITCH
        else if (p === 0x1023) s.panner.maxDistance = Math.max(0.0001, v);                      // AL_MAX_DISTANCE
        else if (p === 0x1021) s.panner.rolloffFactor = Math.max(0, v);                         // AL_ROLLOFF_FACTOR
        else if (p === 0x1020) s.panner.refDistance = Math.max(0, v);                           // AL_REFERENCE_DISTANCE
      },
      source3f(id, p, x, y, z) { const s = src(id); if (!s) return; if (p === 0x1004) { s.pos = [x, y, z]; setPos(s); } },
      getSourcei(id, p) {
        const s = src(id); if (!s) return 0;
        if (p === 0x1010) { // AL_SOURCE_STATE
          if (s.state === PLAYING && ctx) {
            if (s.streaming) { if (ctx.currentTime >= s.queueEnd && s.queue.every((q) => q.scheduled)) s.state = STOPPED; }
            else if (!s.playing.length) s.state = STOPPED;
          }
          return s.state;
        }
        if (p === 0x1015) return s.queue.length;                                                // AL_BUFFERS_QUEUED
        if (p === 0x1016) { // AL_BUFFERS_PROCESSED
          if (!ctx) return 0;
          let n = 0;
          for (const q of s.queue) { if (q.scheduled && q.end <= ctx.currentTime) n++; else break; }
          if (s.state === STOPPED) n = s.queue.length;
          return n;
        }
        if (p === 0x1009) return s.buffer;
        return 0;
      },
      play(id) {
        const s = src(id); if (!s) return;
        audio();
        if (s.state === PLAYING) { stopNodes(s); s.queue.forEach((q) => { q.scheduled = false; }); s.queueEnd = 0; }
        if (s.streaming) { s.state = PLAYING; scheduleQueue(s); return; }
        const b = bufs.get(s.buffer);
        if (!b || !b.ab) { s.state = STOPPED; return; }
        const off = s.state === PAUSED ? s.pausedAt : 0;
        s.state = PLAYING; s.startedAt = ctx.currentTime - off / s.pitch;
        startNode(s, b, ctx.currentTime, off % b.ab.duration);
      },
      pause(id) {
        const s = src(id); if (!s || s.state !== PLAYING) return;
        if (!s.streaming) { const b = bufs.get(s.buffer); s.pausedAt = b && b.ab ? ((ctx.currentTime - s.startedAt) * s.pitch) % b.ab.duration : 0; }
        else { // drop finished buffers' schedule; unfinished ones restart from their beginning on resume
          for (const q of s.queue) if (!(q.scheduled && q.end <= ctx.currentTime)) q.scheduled = false;
          s.queueEnd = 0;
        }
        stopNodes(s); s.state = PAUSED;
      },
      stop(id) {
        const s = src(id); if (!s) return;
        stopNodes(s); if (s.state !== INITIAL) s.state = STOPPED;
        for (const q of s.queue) { q.scheduled = true; q.end = 0; } // all queued buffers count as processed
        s.queueEnd = 0; s.pausedAt = 0;
      },
      queue(id, bufId) {
        const s = src(id); if (!s) return;
        if (!s.streaming) { stopNodes(s); s.streaming = true; s.buffer = 0; }
        s.queue.push({ id: bufId, scheduled: false, end: 0 });
        if (s.state === PLAYING) scheduleQueue(s);
      },
      unqueue(id) {
        const s = src(id); if (!s || !s.queue.length) return 0;
        const q = s.queue[0];
        if (s.state === PLAYING && !(q.scheduled && q.end <= ctx.currentTime)) return 0;
        s.queue.shift(); return q.id;
      },
      listenerf(p, v) { if (p === 0x100A) { audio(); master.gain.value = v; } },
      listener3f(p, x, y, z) {
        if (p !== 0x1004) return; const l = audio().listener;
        if (l.positionX) { l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z; } else l.setPosition(x, y, z);
      },
      orientation(fx, fy, fz, ux, uy, uz) {
        const l = audio().listener;
        if (l.forwardX) { l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz; l.upX.value = ux; l.upY.value = uy; l.upZ.value = uz; }
        else l.setOrientation(fx, fy, fz, ux, uy, uz);
      },
      distanceModel() { },
      stats() { return { buffers: bufs.size, sources: srcs.size, playing: [...srcs.values()].filter((s) => s.state === PLAYING).length, ctx: ctx && ctx.state }; },
    };
  })();

})();
