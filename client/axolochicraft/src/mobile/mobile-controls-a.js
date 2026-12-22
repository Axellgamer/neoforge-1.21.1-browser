// AxolochiCraft mobile touch controls. Injected only into the mobile build.
(function () {
  if (!('ontouchstart' in window) && !(navigator.maxTouchPoints > 0)) return;
  var css = 'html,body{height:100%;}canvas#game{position:fixed;inset:0;width:100%;height:100%;height:100dvh;}#axc-mobile{position:fixed;inset:0;z-index:9999;pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);box-sizing:border-box;}' +
    '#axc-fsbtn{position:fixed;right:calc(128px + env(safe-area-inset-right));top:calc(12px + env(safe-area-inset-top));z-index:10000;padding:8px 12px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;border:1px solid rgba(255,255,255,.4);font:700 12px system-ui,sans-serif;pointer-events:auto;touch-action:none;}' +
    '#axc-nextbtn{position:fixed;right:calc(64px + env(safe-area-inset-right));top:calc(12px + env(safe-area-inset-top));z-index:10000;padding:8px 12px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;border:1px solid rgba(255,255,255,.4);font:700 12px system-ui,sans-serif;pointer-events:auto;touch-action:none;}' +
    '#axc-kbbtn{position:fixed;right:calc(12px + env(safe-area-inset-right));top:calc(12px + env(safe-area-inset-top));z-index:10000;padding:8px 12px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;border:1px solid rgba(255,255,255,.4);font:700 12px system-ui,sans-serif;pointer-events:auto;touch-action:none;}' +
    '#axc-escbtn{position:fixed;right:calc(192px + env(safe-area-inset-right));top:calc(12px + env(safe-area-inset-top));z-index:10000;padding:8px 12px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;border:1px solid rgba(255,255,255,.4);font:700 12px system-ui,sans-serif;pointer-events:auto;touch-action:none;}' +
    '#axc-mobile .axc-btn{position:absolute;width:62px;height:62px;border-radius:50%;background:rgba(255,255,255,.18);border:2px solid rgba(255,255,255,.35);color:#fff;font:700 11px/1 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;pointer-events:auto;touch-action:none;}' +
    '#axc-mobile .axc-btn:active{background:rgba(255,255,255,.4);}' +
    '#axc-mobile .axc-joy{position:absolute;left:20px;bottom:80px;width:124px;height:124px;border-radius:50%;background:rgba(255,255,255,.12);border:2px solid rgba(255,255,255,.25);pointer-events:auto;touch-action:none;}' +
    '#axc-mobile .axc-joy-knob{position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px;border-radius:50%;background:rgba(255,255,255,.45);pointer-events:none;transform:translate(0,0);}' +
    '#axc-mobile .axc-look{position:absolute;right:0;top:0;width:58%;height:72%;pointer-events:auto;touch-action:none;}' +
    '#axc-mobile .b-jump{right:20px;bottom:160px;}#axc-mobile .b-sneak{right:20px;bottom:80px;}' +
    '#axc-mobile .b-mine{right:96px;bottom:110px;}#axc-mobile .b-place{right:172px;bottom:110px;}' +
    '#axc-mobile .b-inv{right:20px;bottom:250px;}#axc-mobile .b-chat{right:96px;bottom:250px;}' +
    '#axc-mobile .b-drop{right:172px;bottom:250px;}#axc-mobile .b-pause{left:20px;top:20px;}#axc-mobile .b-fs{left:96px;top:20px;}#axc-mobile .b-kb{left:172px;top:20px;}';
  var style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
  var vp = document.querySelector('meta[name=viewport]');
  if (!vp) { vp = document.createElement('meta'); vp.name = 'viewport'; document.head.appendChild(vp); }
  vp.content = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';

  var root = document.createElement('div'); root.id = 'axc-mobile'; root.style.display = 'none';
  root.innerHTML =
    '<div class="axc-joy" id="axc-joy"><div class="axc-joy-knob" id="axc-joy-knob"></div></div>' +
    '<div class="axc-look" id="axc-look"></div>' +
    '<div class="axc-btn b-jump" data-key="Space">Jump</div>' +
    '<div class="axc-btn b-sneak" data-key="ShiftLeft">Sneak</div>' +
    '<div class="axc-btn b-mine" data-key="Mine">Mine</div>' +
    '<div class="axc-btn b-place" data-key="Place">Place</div>' +
    '<div class="axc-btn b-inv" data-key="KeyE">Inv</div>' +
    '<div class="axc-btn b-chat" data-key="KeyT">Chat</div>' +
    '<div class="axc-btn b-drop" data-key="KeyQ">Drop</div>' +
    '<div class="axc-btn b-pause" data-key="Escape">Esc</div>' +
    '<div class="axc-btn b-fs" data-key="Fullscreen">FS</div>' +
    '<div class="axc-btn b-kb" data-key="Kb">Kb</div>';
  document.body.appendChild(root);

  // Floating fullscreen button (visible on start screen / menus).
  var fsBtn = document.createElement('button');
  fsBtn.id = 'axc-fsbtn'; fsBtn.type = 'button'; fsBtn.textContent = 'Fullscreen';
  document.body.appendChild(fsBtn);

  // Floating keyboard button (visible on start screen / menus and in game).
  var kbBtn = document.createElement('button');
  kbBtn.id = 'axc-kbbtn'; kbBtn.type = 'button'; kbBtn.textContent = 'Kb';
  document.body.appendChild(kbBtn);
  function onKbBtnTap(e){ if(e){ e.preventDefault(); e.stopPropagation(); } if(window.__axcFocusKb) window.__axcFocusKb(); }
  kbBtn.addEventListener('touchstart', onKbBtnTap, { passive: false });
  kbBtn.addEventListener('click', onKbBtnTap);

  // Floating Next button: sends Tab so selection can move between text fields.
  var nextBtn = document.createElement('button');
  nextBtn.id = 'axc-nextbtn'; nextBtn.type = 'button'; nextBtn.textContent = 'Next';
  document.body.appendChild(nextBtn);
  function sendTab(){ if(!window.EP) return; EP.q.push([1,258,0,1,0]); EP.q.push([1,258,0,0,0]); }
  window.__axcSendTab = sendTab;
  function onNextBtnTap(e){ if(e){ e.preventDefault(); e.stopPropagation(); } sendTab(); }
  nextBtn.addEventListener('touchstart', onNextBtnTap, { passive: false });
  nextBtn.addEventListener('click', onNextBtnTap);

  // Floating Esc button: sends one Escape key press to close menus/screens.
  var escBtn = document.createElement('button');
  escBtn.id = 'axc-escbtn'; escBtn.type = 'button'; escBtn.textContent = 'Esc';
  document.body.appendChild(escBtn);
  function sendEsc(){ if(!window.EP) return; EP.q.push([1,256,0,1,0]); EP.q.push([1,256,0,0,0]); if(window.__axcBlurKb) window.__axcBlurKb(); }
  window.__axcSendEsc = sendEsc;
  function onEscBtnTap(e){ if(e){ e.preventDefault(); e.stopPropagation(); } sendEsc(); }
  escBtn.addEventListener('touchstart', onEscBtnTap, { passive: false });
  escBtn.addEventListener('click', onEscBtnTap);

  // Hidden typing bridge for the Android soft keyboard.
  var kb = document.createElement('textarea');
  kb.id = 'axc-kb';
  kb.setAttribute('autocomplete','off');
  kb.setAttribute('autocorrect','off');
  kb.setAttribute('autocapitalize','none');
  kb.setAttribute('spellcheck','false');
  kb.style.cssText = 'position:fixed;left:-10px;top:-10px;width:1px;height:1px;opacity:0;border:0;padding:0;margin:0;pointer-events:none;font-size:16px;z-index:1;';
  document.body.appendChild(kb);
  function sendBackspace(n){ n=n||1; for(var i=0;i<n;i++){ if(!window.EP) return; EP.q.push([1,259,0,1,0]); EP.q.push([1,259,0,0,0]); } }
  function sendChars(s){ if(!window.EP) return; for(var i=0;i<s.length;i++){ var cp=s.codePointAt(i); if(cp>0xFFFF) i++; EP.q.push([2,cp,0,0,0]); } }
  function focusKb(){ try { kb.focus(); } catch(e){} }
  function blurKb(){ try { kb.blur(); } catch(e){} }
  window.__axcFocusKb = focusKb;
  window.__axcBlurKb = blurKb;
  kb.addEventListener('beforeinput', function(e){
    if(!window.EP) return;
    if(e.inputType === 'deleteContentBackward' || e.inputType === 'deleteContentForward'){ sendBackspace(1); }
    else if(e.inputType === 'insertLineBreak'){ EP.q.push([1,257,0,1,0]); EP.q.push([1,257,0,0,0]); if(e.preventDefault) e.preventDefault(); }
  });
  kb.addEventListener('input', function(e){
    if(!window.EP) return;
    var v = kb.value;
    if(v && v.length > 0){ sendChars(v); kb.value = ''; }
  });
  kb.addEventListener('keydown', function(e){
    if(!window.EP) return;
    if(e.key === 'Enter'){ EP.q.push([1,257,0,1,0]); EP.q.push([1,257,0,0,0]); if(e.preventDefault) e.preventDefault(); }
    else if(e.key === 'Tab'){ EP.q.push([1,258,0,1,0]); EP.q.push([1,258,0,0,0]); if(e.preventDefault) e.preventDefault(); }
    else if(e.key === 'Escape'){ EP.q.push([1,256,0,1,0]); EP.q.push([1,256,0,0,0]); kb.blur(); if(e.preventDefault) e.preventDefault(); }
    else if(e.key === 'Backspace'){ sendBackspace(1); if(e.preventDefault) e.preventDefault(); }
  });
  function tryFullscreen(){
    var el = document.documentElement;
    var req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (!req){ try { alert('Fullscreen is not supported in this browser.'); } catch (e) {} return; }
    try { var p = req.call(el); if (p && typeof p.catch === 'function') p.catch(function (e){ try { alert('Fullscreen was refused: ' + (e && e.message ? e.message : e)); } catch (x) {} }); } catch (e){ try { alert('Fullscreen was refused: ' + e); } catch (x) {} }
  }
  function onFsTap(e){ if (e) { e.preventDefault(); e.stopPropagation(); } tryFullscreen(); }
  fsBtn.addEventListener('touchstart', onFsTap, { passive: false });
  fsBtn.addEventListener('click', onFsTap);
  window.__axcTryFullscreen = tryFullscreen;

  // Keep canvas sized to the visible viewport (bars / keyboard).
  var gameCanvas = document.getElementById('game');
  function syncViewport(){
    var vv = window.visualViewport;
    var w = vv ? vv.width : window.innerWidth;
    var h = vv ? vv.height : window.innerHeight;
    if (gameCanvas){ gameCanvas.style.width = Math.round(w) + 'px'; gameCanvas.style.height = Math.round(h) + 'px'; }
  }
  if (window.visualViewport){ window.visualViewport.addEventListener('resize', syncViewport); window.visualViewport.addEventListener('scroll', syncViewport); }
  window.addEventListener('resize', syncViewport);
  syncViewport();

  // The soft keyboard opens only from the Kb button.
  // Canvas and menu text-field taps stay normal clicks so Minecraft can select a field.
  // (Auto-focusing the hidden textarea on every tap opened the keyboard everywhere.)

  // Show/hide floating FS button based on pointer lock (start screen vs in-game).
  function updateFsBtn(){ fsBtn.style.display = document.pointerLockElement ? 'none' : 'block'; }
  document.addEventListener('pointerlockchange', updateFsBtn); updateFsBtn();

  function whenEP(cb){ if (window.EP) cb(); else setTimeout(function(){ whenEP(cb); }, 100); }
  whenEP(function () {
    var EP = window.EP;
    var KEYMAP = { Space:32, ShiftLeft:340 , KeyE:69, KeyT:84, Escape:256, KeyQ:81, KeyW:87, KeyA:65, KeyS:83, KeyD:68 };
    function keyDown(code){ var k=KEYMAP[code]; if (k==null) return; EP.q.push([1,k,0,1,0]); EP.keys[k]=true; }
    function keyUp(code){ var k=KEYMAP[code]; if (k==null) return; EP.q.push([1,k,0,0,0]); EP.keys[k]=false; }
    var held = {};
    function setKey(code, on){ if (held[code]===on) return; held[code]=on; if (on) keyDown(code); else keyUp(code); }

    var origGrab = EP.setGrab;
    EP.setGrab = function (g){ try { origGrab(g); } catch (e){} root.style.display = g ? 'block' : 'none'; };

    // joystick
    var joy = document.getElementById('axc-joy');
    var knob = document.getElementById('axc-joy-knob');
