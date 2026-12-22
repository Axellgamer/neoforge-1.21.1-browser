
(function () {
  // keep in step with modgate/mods.txt + deps.txt (bit order does not matter here, ids do)
  const MODS = [
    ['lithium', 'Lithium', 'Server/game logic optimizations (vanilla behaviour)', []],
    ['flywheel', 'Flywheel', 'Rendering library for Create', []],
    ['ponder', 'Ponder', 'Create\'s animated guides', ['flywheel']],
    ['create', 'Create', 'Machines, belts, contraptions', ['flywheel', 'ponder']],
    ['veil', 'Veil', 'Library for Sable', []],
    ['sable', 'Sable', 'Physics sub-levels (moving structures)', ['veil']],
    ['simulated', 'Create Simulated', 'Physics assembler and parts', ['create', 'flywheel', 'sable']],
    ['offroad', 'Create Offroad', 'Wheels and vehicles', ['create', 'sable', 'simulated']],
    ['aeronautics', 'Create Aeronautics', 'Balloons, propellers, airships', ['create', 'sable', 'simulated']],
    ['ritchiesprojectilelib', 'Ritchie\'s Projectile Library', 'Library for Create Big Cannons', []],
    ['createbigcannons', 'Create Big Cannons', 'Cannons and munitions', ['create', 'ritchiesprojectilelib']],
    ['createpropulsion', 'Create Propulsion', 'Thrusters, wings, fuels', ['create', 'sable', 'simulated', 'aeronautics']],
    ['create_connected', 'Create: Connected', 'Extra gearboxes, clutches, copycats, vessels', ['create', 'flywheel', 'ponder']],
    ['cbc_at', 'CBC: Advanced Technologies', 'Twin / heavy autocannons, flak, muzzle brakes', ['createbigcannons', 'create', 'ritchiesprojectilelib']],
    ['cbcmodernwarfare', 'CBC Neo Warfare', 'Modern cannons and munitions for CBC', ['createbigcannons', 'create', 'ritchiesprojectilelib']],
    ['cbc_more_content', 'Create Warnautics', 'Aerial bombs, mines, sea torpedoes', ['createbigcannons', 'create', 'ritchiesprojectilelib']],
    ['aeroworks', 'Create: Aeroworks', 'Flight consoles, instruments for Sable craft', ['create', 'sable']],
    ['copycats', 'Create: Copycats+', 'More copycat block shapes', ['create']],
  ];
  const FLAGS = [
    ['noentitycull', 'Entity culling', 'Hide entities behind terrain'],
    ['nomultidraw', 'Multi-draw', 'Draw many chunk sections per call'],
    ['noheap', 'Chunk heap', 'One big buffer for terrain'],
  ];
  // 9u: every mod can be turned off (all off = vanilla). Opened from the title screen "Mods" button (ModGate.openMenu);
  // the choice applies after the page reloads. Kept in localStorage, and in the URL hash when localStorage is not usable.
  const LOCKED = new Set();
  const KEY = 'eagler-modmenu';
  let saved = { off: [], flags: [] };
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v && Array.isArray(v.off)) saved = v; } catch (e) { }
  try {
    const m = /[#&]eaglermods=([^&]*)/.exec(location.hash || '');
    if (m) { const [o, f] = decodeURIComponent(m[1]).split(';'); saved = { off: (o || '').split(',').filter(Boolean), flags: (f || '').split('&').filter(Boolean) }; }
  } catch (e) { }
  const ids = new Set(MODS.map((m) => m[0]));
  saved.off = (saved.off || []).filter((id) => ids.has(id));
  self.__EAGLER_MODS_OFF = saved.off.join(',');
  // keep flags forced by the build (e.g. Chromebook nomeshworker/singlethread) ahead of the saved user flags
  const _forced = (typeof self.__EAGLER_FLAGS === 'string' ? self.__EAGLER_FLAGS : '');
  self.__EAGLER_FLAGS = [_forced, (saved.flags || []).join('&')].filter(Boolean).join('&');
  if (saved.off.length || (saved.flags || []).length) console.log('[modmenu] mods off: ' + (saved.off.join(',') || '-') + ', flags: ' + ((saved.flags || []).join('&') || '-'));

  function save(o, fl) {
    let ok = false;
    try { localStorage.setItem(KEY, JSON.stringify({ off: o, flags: fl })); ok = JSON.parse(localStorage.getItem(KEY)).off.length === o.length; } catch (e) { }
    let h = (location.hash || '').replace(/[#&]?eaglermods=[^&]*/, '').replace(/^#?&?/, '');
    if (!ok && (o.length || fl.length)) h = (h ? h + '&' : '') + 'eaglermods=' + encodeURIComponent(o.join(',') + ';' + fl.join('&'));
    if (saved.off.length || (saved.flags || []).length) console.log('[modmenu] mods off: ' + (saved.off.join(',') || '-') + ', flags: ' + ((saved.flags || []).join('&') || '-'));
    let h = (location.hash || '').replace(/[#&]?eaglermods=[^&]*/, '').replace(/^#?&?/, '');
    if (!ok && (o.length || fl.length)) h = (h ? h + '&' : '') + 'eaglermods=' + encodeURIComponent(o.join(',') + ';' + fl.join('&'));
    try { history.replaceState(null, '', location.pathname + location.search + (h ? '#' + h : '')); } catch (e) { location.hash = h; }
  }

  window.EaglerModMenu = function (go, ingame) {
    if (document.getElementById('eagler-modmenu-box')) return;
    const off = new Set(saved.off || []), flags = new Set(saved.flags || []);
    const box = document.createElement('div');
    box.id = 'eagler-modmenu-box';
    box.style.cssText = 'position:fixed;inset:0;z-index:100000;background:#1b1b1f;color:#eee;font:14px system-ui,sans-serif;overflow:auto;';
    for (const t of ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'wheel', 'contextmenu']) box.addEventListener(t, (e) => e.stopPropagation());
    const wrap = document.createElement('div');
    wrap.style.cssText = 'max-width:560px;margin:24px auto;padding:0 16px;';
    box.appendChild(wrap);
    const h = (t, tag, css) => { const e = document.createElement(tag || 'div'); e.textContent = t; if (css) e.style.cssText = css; return e; };
    h('Mods', 'h2', 'margin:0 0 4px;font-size:22px');
    h('Turn mods on or off. Changes apply when the game restarts (the page reloads). Blocks and items of a mod that is off disappear from worlds that used them. All off = vanilla Minecraft.', 'div', 'color:#aaa;margin-bottom:12px');
    const rows = {};
    const deps = (id) => (MODS.find((m) => m[0] === id) || [0, 0, 0, []])[3];
    const refresh = () => { for (const [id] of MODS) rows[id].checked = !off.has(id); };
    function setOn(id, on) {
      if (on) { off.delete(id); for (const d of deps(id)) setOn(d, true); }
      else { off.add(id); for (const [m, , , ds] of MODS) if (ds.includes(id) && !off.has(m)) setOn(m, false); }
    }
    for (const [id, name, desc, ds] of MODS) {
      const row = document.createElement('label');
      row.style.cssText = 'display:flex;gap:10px;align-items:flex-start;padding:8px 10px;margin:4px 0;background:#26262b;border-radius:6px;cursor:pointer';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.style.cssText = 'width:18px;height:18px;margin-top:2px';
      cb.onchange = () => { setOn(id, cb.checked); refresh(); };
      rows[id] = cb;
      const tx = document.createElement('div');
      tx.innerHTML = '<b></b><div style="color:#aaa;font-size:12px"></div>';
      tx.firstChild.textContent = name;
      tx.lastChild.textContent = desc + (ds.length ? ' (needs ' + ds.map((d) => (MODS.find((m) => m[0] === d) || [d, d])[1]).join(', ') + ')' : '');
      row.append(cb, tx); wrap.appendChild(row);
    }
    h('Rendering (for testing display problems)', 'h3', 'margin:18px 0 4px;font-size:16px');
    const frows = {};
    for (const [f, name, desc] of FLAGS) {
      const row = document.createElement('label');
      row.style.cssText = 'display:flex;gap:10px;align-items:flex-start;padding:8px 10px;margin:4px 0;background:#26262b;border-radius:6px;cursor:pointer';
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.style.cssText = 'width:18px;height:18px;margin-top:2px';
      cb.checked = !flags.has(f);
      cb.onchange = () => { if (cb.checked) flags.delete(f); else flags.add(f); };
      frows[f] = cb;
      const tx = document.createElement('div');
      tx.innerHTML = '<b></b><div style="color:#aaa;font-size:12px"></div>';
      tx.firstChild.textContent = name; tx.lastChild.textContent = desc;
      row.append(cb, tx); wrap.appendChild(row);
    }
    const bar = document.createElement('div'); bar.style.cssText = 'display:flex;gap:10px;margin:18px 0 30px;flex-wrap:wrap';
    const btn = (t, bg) => { const b = document.createElement('button'); b.textContent = t; b.style.cssText = 'flex:1;min-width:110px;padding:12px;font:bold 16px system-ui,sans-serif;border:0;border-radius:6px;cursor:pointer;color:#fff;background:' + bg; bar.appendChild(b); return b; };
    const start = btn(ingame ? 'Apply & restart' : 'Start', '#3a7d3a');
    const start = btn(ingame ? 'Apply & restart' : 'Start', '#3a7d3a');
    const all = btn('All on', '#444');
    const none = btn('All off (vanilla)', '#444');
    const cancel = ingame ? btn('Cancel', '#5a3030') : null;
    wrap.appendChild(bar);
    all.onclick = () => { off.clear(); flags.clear(); refresh(); for (const f in frows) frows[f].checked = true; };
    none.onclick = () => { for (const [id] of MODS) off.add(id); refresh(); };
    refresh();
    document.body.appendChild(box);
    const close = () => { document.removeEventListener('keydown', onKey, true); box.remove(); };
    const begin = () => {
      const o = MODS.map((m) => m[0]).filter((id) => off.has(id));
      const fl = FLAGS.map((x) => x[0]).filter((f) => flags.has(f));
      save(o, fl);
      close();
      if (ingame) { location.reload(); return; }
      saved = { off: o, flags: fl };
      self.__EAGLER_MODS_OFF = o.join(',');
      const _forced2 = _forced;
      self.__EAGLER_FLAGS = [_forced2, fl.join('&')].filter(Boolean).join('&');
      go();
    };
    const onKey = (e) => { if (e.key === 'Enter') { e.preventDefault(); begin(); } else if (e.key === 'Escape' && ingame) { e.preventDefault(); close(); } };
    document.addEventListener('keydown', onKey, true);
    start.onclick = begin;
    if (cancel) cancel.onclick = close;
    start.focus();
  };
})();
