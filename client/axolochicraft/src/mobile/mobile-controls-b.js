    var joyTouch = null, joyR = 48;
    function setJoy(dx, dy){
      var len = Math.hypot(dx,dy); var r = Math.min(len, joyR);
      var ang = Math.atan2(dy,dx);
      var kx = len ? (Math.cos(ang)*r/joyR) : 0;
      var ky = len ? (Math.sin(ang)*r/joyR) : 0;
      knob.style.transform = 'translate(' + (Math.cos(ang)*r) + 'px,' + (Math.sin(ang)*r) + 'px)';
      var thr = 0.35;
      setKey('KeyW', ky < -thr); setKey('KeyS', ky > thr);
      setKey('KeyA', kx < -thr); setKey('KeyD', kx > thr);
    }
    function endJoy(){ if (joyTouch===null) return; joyTouch=null; knob.style.transform='translate(0,0)'; setKey('KeyW',false); setKey('KeyS',false); setKey('KeyA',false); setKey('KeyD',false); }
    joy.addEventListener('touchstart', function (e){ e.preventDefault(); if (joyTouch!==null) return; var t=e.changedTouches[0]; joyTouch=t.identifier; var r=joy.getBoundingClientRect(); setJoy(t.clientX-r.left-r.width/2, t.clientY-r.top-r.height/2); }, {passive:false});
    joy.addEventListener('touchmove', function (e){ e.preventDefault(); for (var i=0;i<e.changedTouches.length;i++){ var t=e.changedTouches[i]; if (t.identifier!==joyTouch) continue; var r=joy.getBoundingClientRect(); setJoy(t.clientX-r.left-r.width/2, t.clientY-r.top-r.height/2); } }, {passive:false});
    joy.addEventListener('touchend', function (e){ e.preventDefault(); for (var i=0;i<e.changedTouches.length;i++) if (e.changedTouches[i].identifier===joyTouch) endJoy(); }, {passive:false});
    joy.addEventListener('touchcancel', endJoy);

    // look drag
    var look = document.getElementById('axc-look');
    var lookTouch = null, lastPos = null;
    look.addEventListener('touchstart', function (e){ e.preventDefault(); var t=e.changedTouches[0]; lookTouch=t.identifier; lastPos={x:t.clientX,y:t.clientY}; }, {passive:false});
    look.addEventListener('touchmove', function (e){ e.preventDefault(); for (var i=0;i<e.changedTouches.length;i++){ var t=e.changedTouches[i]; if (t.identifier!==lookTouch) continue; var dx=t.clientX-lastPos.x; var dy=t.clientY-lastPos.y; lastPos={x:t.clientX,y:t.clientY}; var ev = new MouseEvent('mousemove', {clientX:0,clientY:0,movementX:dx,movementY:dy,bubbles:true}); ev._syntheticLook = true; window.dispatchEvent(ev); } }, {passive:false});
    look.addEventListener('touchend', function (e){ for (var i=0;i<e.changedTouches.length;i++) if (e.changedTouches[i].identifier===lookTouch){ lookTouch=null; lastPos=null; } }, {passive:false});

    // buttons
    function safeKeyUp(code){ var k=KEYMAP[code]; if (k==null) return; if (!EP.keys[k]) return; EP.q.push([1,k,0,0,0]); EP.keys[k]=false; }
    root.querySelectorAll('.axc-btn').forEach(function (btn){
      var code = btn.dataset.key;
      var tid = null;
      btn.addEventListener('touchstart', function (e){
        e.preventDefault(); e.stopPropagation();
        if (tid !== null) return;
        tid = e.changedTouches[0].identifier;
        if (code === 'Mine') { EP.buttons[0]=true; EP.q.push([3,0,1,0,0]); }
        else if (code === 'Place') { EP.q.push([3,1,1,0,0]); setTimeout(function(){ EP.q.push([3,1,0,0,0]); }, 60); }
        else if (code === 'Fullscreen') { if (window.__axcTryFullscreen) window.__axcTryFullscreen(); }
        else if (code === 'Kb') { if (window.__axcFocusKb) window.__axcFocusKb(); }
        else {
          keyDown(code);
          if (code === 'KeyT') { setTimeout(function(){ if (window.__axcFocusKb) window.__axcFocusKb(); }, 120); }
          // Safety net: never leave menu keys held even if touchend is missed.
          if (code === 'KeyE' || code === 'KeyQ' || code === 'KeyT') {
            setTimeout(function(){ safeKeyUp(code); }, 300);
          }
          if (code === 'Space') {
            setTimeout(function(){ safeKeyUp(code); }, 90);
          }
        }
      }, {passive:false});
      btn.addEventListener('touchend', function (e){
        e.preventDefault();
        if (code === 'Mine') { EP.buttons[0]=false; EP.q.push([3,0,0,0,0]); }
        else if (code === 'Space' || code === 'ShiftLeft' || code === 'KeyE' || code === 'KeyQ' || code === 'KeyT') { safeKeyUp(code); }
        tid = null;
      }, {passive:false});
      btn.addEventListener('touchcancel', function (e){ safeKeyUp(code); tid = null; }, {passive:false});
    });

    root.addEventListener('touchmove', function (e){ e.preventDefault(); }, {passive:false});
    window.__axcMobile = { show: function(){ root.style.display='block'; }, hide: function(){ root.style.display='none'; } };
  });
})();
