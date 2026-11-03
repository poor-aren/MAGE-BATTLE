/* DOM UI: menus, customisation, settings, HUD, overlays, touch controls. Talks to the engine only through MD.engine and its hooks. */
(function (root) {
  var MD = root.MD, U = MD.util, C = MD.cfg, A = MD.art, E = MD.engine, AU = MD.audio, IN = MD.input, S = MD.store, UI = MD.ui = {};
  var doc = root.document, settings, profiles, matchOpts, current = 'loading', returnTo = 'menu', advTimer = null, bgRun = false, heroRun = false, custRun = false, confRun = false, lastMute = 0.8;
  function $(id) { return doc.getElementById(id); }
  function el(tag, cls, html) { var e = doc.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sfx(n) { AU.play(n, 30); }

  /* ================= init ================= */
  UI.init = function () {
    settings = S.getMerged('settings', C.DEFAULT_SETTINGS); profiles = S.getMerged('profiles', { list: C.DEFAULT_PROFILES }).list; matchOpts = S.getMerged('match', C.DEFAULT_MATCH);
    profiles.forEach(function (pr, i) { if (C.ELEMENT_RENAMES[pr.element]) pr.element = C.ELEMENT_RENAMES[pr.element]; if (!C.ELEMENTS[pr.element]) pr.element = C.DEFAULT_PROFILES[i].element; });
    if ([30, 40, 50].indexOf(matchOpts.hp) < 0) matchOpts.hp = C.PLAYER.HP;   // old saves stored hearts (3-5) or the 20-HP default
    $('ver').textContent = C.VERSION; doc.body.classList.toggle('reduced', !!settings.reducedMotion);
    doc.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-go]'); AU.resume();
      if (b) { sfx(b.dataset.go === 'menu' || b.dataset.go === 'back' ? 'back' : 'click'); go(b.dataset.go); }
    });
    doc.addEventListener('pointerover', function (e) { if (e.target.closest && e.target.closest('.btn, .card, .seg button')) sfx('hover'); });
    $('btn-start').onclick = function () { sfx('click'); startMatch(); };
    $('btn-fs').onclick = toggleFullscreen; $('btn-mute').onclick = toggleMute; $('btn-hud-pause').onclick = function () { E.pause(true); };
    $('p-resume').onclick = function () { E.pause(false); }; $('p-restart').onclick = function () { hideOv('ov-pause'); beginMatchUi(); E.restartMatch(); };
    $('p-settings').onclick = function () { returnTo = 'pause'; hideOv('ov-pause'); go('settings', true); };
    $('p-quit').onclick = quitToMenu;
    IN.onPause = function () { if (!$('screen-settings').classList.contains('hidden') && returnTo === 'pause') { go('back'); return; } if (inMatch()) E.pause(); else if (current !== 'menu' && current !== 'loading') go(current === 'settings' ? 'back' : 'menu'); };
    IN.onAdvance = function (e) {
      if (!$('ov-match').classList.contains('hidden')) { rematch(); } else if (!$('ov-round').classList.contains('hidden')) { nextRound(); }
      else if (current === 'menu') { if (!(e.target.closest && e.target.closest('.btn'))) go('setup'); }
    };
    IN.onBlur = function () { if (inMatch() && !E.isPaused()) E.pause(true); };
    doc.addEventListener('keydown', menuNav);
    root.addEventListener('resize', checkRotate); root.addEventListener('orientationchange', checkRotate);
    setHeartVars(); initTouch(); hookEngine(); startBg(); applyMqtt(); checkRotate();
    doc.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    $('screen-loading').classList.remove('hidden');
  };
  UI.ready = function () { E.setProfiles(profiles); go('menu'); startHero(); sfxMuteIcon(); };
  UI.setProgress = function (p) { $('loadfill').style.width = Math.round(p) + '%'; $('loadtext').textContent = 'Summoning assets… ' + Math.round(p) + '%'; };

  function setHeartVars() {
    doc.documentElement.style.setProperty('--heart-full', 'url(' + A.heartDataUrl(true) + ')'); doc.documentElement.style.setProperty('--heart-empty', 'url(' + A.heartDataUrl(false) + ')');
  }
  function inMatch() { var s = E.state(); return s === 'playing' || s === 'countdown' || s === 'ending'; }
  function checkRotate() { var bad = U.isTouch() && root.innerHeight > root.innerWidth * 1.1; $('rotate').classList.toggle('hidden', !bad); if (bad && inMatch() && !E.isPaused()) E.pause(true); }
  function toggleFullscreen() {
    try { if (!doc.fullscreenElement) { var r = (doc.documentElement.requestFullscreen || doc.documentElement.webkitRequestFullscreen).call(doc.documentElement); if (r && r.then && root.screen.orientation && root.screen.orientation.lock) r.then(function () { return root.screen.orientation.lock('landscape'); }).catch(function () { /* not supported */ }); } else doc.exitFullscreen(); } catch (e) { /* ignore */ }
  }
  function toggleMute() { if (settings.master > 0) { lastMute = settings.master; settings.master = 0; } else settings.master = lastMute || 0.8; save(); E.applySettings(settings); sfxMuteIcon(); if (current === 'settings') buildSettings(); }
  function sfxMuteIcon() { $('btn-mute').textContent = settings.master > 0 ? '🔊' : '🔇'; }
  function save() { S.set('settings', settings); }
  function saveProfiles() { S.set('profiles', { list: profiles }); }
  function saveMatch() { S.set('match', matchOpts); }

  /* ================= navigation ================= */
  var SCREENS = ['loading', 'menu', 'setup', 'custom', 'settings', 'howto'];
  function go(name, keepReturn) {
    if (name === 'back') { if (returnTo === 'pause') { returnTo = 'menu'; hide('settings'); showOv('ov-pause'); return; } name = 'menu'; }
    if (name === 'menu' && inMatch() === false && E.state() !== 'menu' && E.state() !== 'boot') { /* leaving a finished match */ }
    if (!keepReturn && name !== 'settings') returnTo = 'menu';
    SCREENS.forEach(function (s) { $('screen-' + s).classList.add('hidden'); });
    $('screen-' + name).classList.remove('hidden'); current = name;
    if (name === 'setup') buildSetup(); if (name === 'custom') buildCustom(); if (name === 'settings') buildSettings(); if (name === 'howto') buildHowto();
    var menuLike = !(returnTo === 'pause' && name === 'settings');
    $('bg').style.display = menuLike ? '' : 'none'; if (menuLike) startBg();
    setTimeout(function () { var f = $('screen-' + name).querySelector('.btn.primary, .btn, button'); if (f && name !== 'custom') f.focus({ preventScroll: true }); }, 30);
  }
  function hide(name) { $('screen-' + name).classList.add('hidden'); }
  function showOv(id) { $(id).classList.remove('hidden'); var b = $(id).querySelector('.btn'); if (b) b.focus(); }
  function hideOv(id) { $(id).classList.add('hidden'); }
  function menuNav(e) {
    if (inMatch() || e.target.tagName === 'INPUT' && e.target.type === 'text') return;
    if (e.code !== 'ArrowDown' && e.code !== 'ArrowUp') return;
    var scope = ['ov-match', 'ov-round', 'ov-pause'].map($).find(function (o) { return !o.classList.contains('hidden'); }) || $('screen-' + current); if (!scope) return;
    var list = Array.prototype.slice.call(scope.querySelectorAll('.btn, .card, .seg button, .toggle, .acc-pick button')).filter(function (b) { return b.offsetParent; });
    if (!list.length) return; var i = list.indexOf(doc.activeElement); i = e.code === 'ArrowDown' ? (i + 1) % list.length : (i <= 0 ? list.length - 1 : i - 1);
    list[i].focus(); e.preventDefault();
  }

  /* ================= match setup ================= */
  var built = { setup: false };
  function seg(id, opts, key, fmt) {
    var box = $(id); box.innerHTML = '';
    opts.forEach(function (o) {
      var b = el('button', matchOpts[key] === o.v ? 'on' : '', o.l); b.type = 'button';
      b.onclick = function () { matchOpts[key] = o.v; saveMatch(); sfx('click'); Array.prototype.forEach.call(box.children, function (c) { c.classList.remove('on'); }); b.classList.add('on'); };
      box.appendChild(b);
    });
  }
  function mapPreview(style, seed) {
    var c = doc.createElement('canvas'); c.width = 64; c.height = 36; var x = c.getContext('2d'), m = MD.map.generate({ tilesX: 64, tilesY: 36, style: style, seed: seed });
    x.fillStyle = '#1b1022'; x.fillRect(0, 0, 64, 36);
    for (var y = 0; y < 36; y++) for (var i = 0; i < 64; i++) if (m.grid[y][i]) { x.fillStyle = ((i + y) & 1) ? '#7a6470' : '#6f5a66'; x.fillRect(i, y, 1, 1); }
    x.fillStyle = '#ff6b8a'; x.fillRect(m.spawns[0].tx - 1, m.spawns[0].ty - 1, 3, 3); x.fillStyle = '#6fd8ff'; x.fillRect(m.spawns[1].tx - 1, m.spawns[1].ty - 1, 3, 3);
    return c;
  }
  function buildSetup() {
    seg('seg-mode', [{ v: '2p', l: '2 PLAYERS' }, { v: 'bot', l: 'VS BOT' }], 'mode');
    seg('seg-rounds', [{ v: 3, l: '3' }, { v: 5, l: '5' }, { v: 7, l: '7' }], 'rounds'); seg('seg-hp', [{ v: 30, l: '30' }, { v: 40, l: '40' }, { v: 50, l: '50' }], 'hp');
    seg('seg-powerups', [{ v: 'off', l: 'OFF' }, { v: 'low', l: 'LOW' }, { v: 'normal', l: 'NORM' }, { v: 'high', l: 'HIGH' }], 'powerups');
    seg('seg-size', [{ v: 'small', l: 'S' }, { v: 'medium', l: 'M' }, { v: 'large', l: 'L' }], 'size');
    var cs = $('cards-style'); cs.innerHTML = '';
    var styles = [['random', 'Random']].concat(Object.keys(C.MAP_STYLES).map(function (k) { return [k, C.MAP_STYLES[k]]; }));
    styles.forEach(function (s, idx) {
      var b = el('button', 'card' + (matchOpts.style === s[0] ? ' on' : '')); b.type = 'button';
      if (s[0] === 'random') b.appendChild(el('div', 'sw dice', '🎲')); else b.appendChild(mapPreview(s[0], 4242 + idx * 11));
      b.appendChild(el('span', '', s[1])); b.onclick = function () { matchOpts.style = s[0]; saveMatch(); sfx('click'); Array.prototype.forEach.call(cs.children, function (c) { c.classList.remove('on'); }); b.classList.add('on'); }; cs.appendChild(b);
    });
    var ct = $('cards-theme'); ct.innerHTML = '';
    [['random', 'Random']].concat(C.THEME_ORDER.map(function (k) { return [k, C.THEMES[k].name]; })).forEach(function (t) {
      var b = el('button', 'card' + (matchOpts.theme === t[0] ? ' on' : '')); b.type = 'button';
      if (t[0] === 'random') b.appendChild(el('div', 'sw dice', '🎲')); else b.appendChild(themePreview(t[0]));
      b.appendChild(el('span', '', t[1])); b.onclick = function () { matchOpts.theme = t[0]; saveMatch(); sfx('click'); Array.prototype.forEach.call(ct.children, function (c) { c.classList.remove('on'); }); b.classList.add('on'); }; ct.appendChild(b);
    });
  }
  function themePreview(id) {
    var tt = A.themeTiles(id), c = doc.createElement('canvas'); c.width = 64; c.height = 36; var x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    x.fillStyle = C.THEMES[id].bg; x.fillRect(0, 0, 64, 36);
    for (var i = 0; i < 4; i++) { x.drawImage(tt.wall.edgeatas, i * 16, 0); for (var j = 1; j < 3; j++) x.drawImage(tt.floor[(i * 3 + j * 5) % 8], i * 16, j * 16 - 4 + 4 * (j === 1 ? 0 : 0)); }
    x.fillStyle = C.THEMES[id].glow; x.globalAlpha = 0.25; x.fillRect(0, 0, 64, 36); x.globalAlpha = 1; return c;
  }

  function beginMatchUi() {
    $('arena').classList.add('on'); $('vignette').classList.add('on'); $('hud').classList.remove('hidden'); $('bg').style.display = 'none'; bgRun = false; heroRun = false; custRun = false;
    SCREENS.forEach(function (s) { hide(s); }); hideOv('ov-round'); hideOv('ov-match'); hideOv('ov-pause'); clearTimeout(advTimer); confRun = false;
    buildHud(); E.show(); E.hudPx = Math.max(52, $('hud').offsetHeight + 30); doc.documentElement.style.setProperty('--hudpx', E.hudPx + 'px'); IN.setActive(true);
    var touch = U.isTouch(); $('touch').classList.toggle('hidden', !touch); $('touch').classList.toggle('solo', matchOpts.mode === 'bot');
    if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur();
  }
  function startMatch() {
    AU.resume(); sfx('click'); saveMatch(); applyMqtt(); beginMatchUi(); current = 'game';
    E.startMatch(JSON.parse(JSON.stringify(matchOpts)), profiles.map(function (p, i) { return matchOpts.mode === 'bot' && i === 1 ? Object.assign({}, p, { name: 'BOT' }) : p; }));
  }
  function nextRound() { clearTimeout(advTimer); hideOv('ov-round'); E.newRound(); }
  function rematch() { hideOv('ov-match'); confRun = false; beginMatchUi(); E.restartMatch(); }
  function quitToMenu() {
    clearTimeout(advTimer); confRun = false; ['ov-pause', 'ov-round', 'ov-match'].forEach(hideOv); E.quitToMenu(); IN.setActive(false);
    $('arena').classList.remove('on'); $('vignette').classList.remove('on'); $('hud').classList.add('hidden'); $('touch').classList.add('hidden'); $('banner').innerHTML = ''; $('toasts').innerHTML = '';
    go('menu'); startHero();
  }

  /* ================= HUD ================= */
  var hudRefs = [], iconUrls = {};
  function icon(id) { return iconUrls[id] || (iconUrls[id] = A.iconDataUrl(id, 3)); }
  function portrait(profile, w, h) {
    var c = doc.createElement('canvas'), x; c.width = 16; c.height = 18; x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(A.frameCanvas('idle1', profile), 0, 0, 16, 18, 0, 0, 16, 18);
    if (w) { c.style.width = w + 'px'; c.style.height = h + 'px'; } return c;
  }
  function buildHud() {
    var root_ = doc.documentElement; root_.style.setProperty('--p1', profiles[0].accent); root_.style.setProperty('--p2', profiles[1].accent);
    hudRefs = [];
    [0, 1].forEach(function (s) {
      var card = $('hud-p' + (s + 1)); card.innerHTML = ''; card.style.setProperty('--pc', profiles[s].accent);
      var pf = el('div', 'pf'); pf.appendChild(portrait(profiles[s])); var info = el('div', 'info'), nm = el('div', 'nm'); nm.textContent = (matchOpts.mode === 'bot' && s === 1) ? 'BOT' : profiles[s].name;
      var hp = el('div', 'hpbar', '<i></i><b></b>'), ammo = el('div', 'ammo'), pips = el('div', 'pips'), lcd = el('div', 'lcd', '<i></i>'), num = el('b', 'ammo-n'), chips = el('div', 'chips');
      card.style.setProperty('--el', C.ELEMENTS[profiles[s].element].mid); lcd.style.display = 'none'; ammo.appendChild(pips); ammo.appendChild(lcd); ammo.appendChild(num);
      info.appendChild(nm); info.appendChild(hp); info.appendChild(ammo); info.appendChild(chips); card.appendChild(pf); card.appendChild(info);
      hudRefs[s] = { hp: hp, hpv: -1, hpMax: 0, chips: chips, chipMap: {}, pips: pips, lcd: lcd, num: num, pipMax: 0, used: -1 };
    });
    $('sc1').textContent = '0'; $('sc2').textContent = '0'; $('hud-first').textContent = 'FIRST TO ' + matchOpts.rounds; $('toasts').innerHTML = '';
  }
  var STATUS_COL = { burn: '#ff9a2e', stun: '#ffe94d', wet: '#4cc9ff', freeze: '#a6ecff', slow: '#8bdc3a', confuse: '#ffe9a3' }, STATUS_MAX = { burn: 4, stun: 1.8, wet: 3, freeze: 2.5, slow: 5, confuse: 3 };
  function updateHud(h) {
    h.players.forEach(function (p, s) {
      var r = hudRefs[s]; if (!r) return;
      // HP bar
      if (r.hpv !== p.hp || r.hpMax !== p.maxHp) {
        var f = p.hp / p.maxHp, bar = r.hp; bar.firstChild.style.width = Math.round(f * 100) + '%'; bar.lastChild.textContent = p.hp + ' / ' + p.maxHp;
        bar.className = 'hpbar ' + (f > 0.5 ? 'ok' : (f > 0.25 ? 'mid' : 'low')); if (r.hpv > p.hp) { bar.classList.add('hit'); setTimeout(function () { bar.classList.remove('hit'); }, 260); }
        r.hpv = p.hp; r.hpMax = p.maxHp;
      }
      // orb ammo / weapon cooldown
      var a = p.ammo;
      if (r.pipMax !== a.max) { r.pips.innerHTML = ''; for (var q = 0; q < a.max; q++) r.pips.appendChild(el('span', 'pip')); r.pipMax = a.max; r.used = -1; }
      if (r.used !== a.used) { Array.prototype.forEach.call(r.pips.children, function (pp, i) { pp.classList.toggle('off', i >= a.max - a.used); }); r.used = a.used; r.num.textContent = (a.max - a.used) + '/' + a.max; }
      var lz = p.weapon && p.weapon.type === 'laser'; r.pips.style.display = p.weapon ? 'none' : ''; r.lcd.style.display = lz ? '' : 'none';
      if (p.weapon) { r.num.textContent = lz ? (p.weapon.cd >= 1 ? 'LASER READY' : 'CHARGING') : 'LOADED'; if (lz) { r.lcd.firstChild.style.setProperty('--w', Math.round(p.weapon.cd * 100) + '%'); r.lcd.classList.toggle('ready', p.weapon.cd >= 1); } }
      // chips: weapon slot, mirror charges, timed buffs, status effects
      var want = [];
      if (p.weapon) { var wd = C.POWERUPS[p.weapon.type]; want.push({ key: 'w:' + p.weapon.type, icon: p.weapon.type, label: '×' + p.weapon.charges, color: wd.color, frac: p.weapon.charges / wd.charges, title: wd.name }); }
      if (p.shield > 0) want.push({ key: 's', icon: 'shield', label: '×' + p.shield, color: C.POWERUPS.shield.color, frac: p.shield / C.SHIELD.CHARGES, title: C.POWERUPS.shield.name });
      p.buffs.forEach(function (b) { want.push({ key: 'b:' + b.id, icon: b.id, label: Math.ceil(b.remain / 1000) + 's', color: C.POWERUPS[b.id].color, frac: b.remain / b.total, low: b.remain < 3000, title: C.POWERUPS[b.id].name }); if (b.id === 'ghost' && p.ghostCharge > 0) want.push({ key: 'gs', icon: 'shield', label: '1 hit', color: '#9ad7ff', frac: 1, title: 'Immune to the next hit' }); });
      ['burn', 'stun', 'freeze', 'wet', 'slow', 'confuse'].forEach(function (k) { var v = p.status[k]; if (v > 0) want.push({ key: 'st:' + k, icon: k, label: v.toFixed(1) + 's', color: STATUS_COL[k], frac: Math.min(1, v / STATUS_MAX[k]), low: false, title: k.toUpperCase(), status: true }); });
      var seen = {};
      want.forEach(function (w) {
        seen[w.key] = 1; var ch = r.chipMap[w.key];
        if (!ch) { ch = el('div', 'chip' + (w.status ? ' status' : '')); var im = el('img'); im.src = icon(w.icon); im.alt = w.title; ch.title = w.title; var t = el('b'); ch.appendChild(im); ch.appendChild(t); ch.appendChild(el('i')); r.chips.appendChild(ch); r.chipMap[w.key] = ch; ch._t = t; }
        ch.style.setProperty('--c', w.color); ch._t.textContent = w.label; ch.style.setProperty('--w', Math.max(0, Math.min(100, w.frac * 100)) + '%'); ch.classList.toggle('low', !!w.low);
      });
      Object.keys(r.chipMap).forEach(function (k) { if (!seen[k]) { r.chipMap[k].remove(); delete r.chipMap[k]; } });
    });
    [['sc1', 0], ['sc2', 1]].forEach(function (q) { var n = $(q[0]); if (n.textContent !== String(h.scores[q[1]])) { n.textContent = h.scores[q[1]]; n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); } });
    $('hud-round').textContent = 'ROUND ' + h.round;
  }
  function banner(text, cls, sub) { var b = $('banner'); b.innerHTML = ''; var d = el('div', 'big' + (cls ? ' ' + cls : '')); d.textContent = text; b.appendChild(d); if (sub) { var s = el('div', 'sub'); s.textContent = sub; b.appendChild(s); } }
  function toast(slot, text, color, type) {
    var side = slot === 0 ? 'l' : 'r', n = $('toasts').querySelectorAll('.toast.' + side).length, t = el('div', 'toast ' + side); t.style.setProperty('--c', color); t.style.marginTop = (n * 38) + 'px'; var im = el('img'); im.src = icon(type); t.appendChild(im); var sp = el('span'); sp.textContent = text.toUpperCase(); t.appendChild(sp); $('toasts').appendChild(t); setTimeout(function () { t.remove(); }, 1950);
  }

  function hookEngine() {
    var H = E.hooks;
    H.onRoundStart = function (i) { banner('ROUND ' + i.round, '', C.THEMES[i.theme].name.toUpperCase() + ' · ' + C.MAP_STYLES[i.style].toUpperCase()); $('hud-round').textContent = 'ROUND ' + i.round; };
    H.onCountdown = function (n) { if (n > 0) banner(String(n)); else { banner('FIGHT!', 'fight'); sfx('go'); } };
    H.onHud = updateHud; H.onToast = toast;
    H.onPause = function (p) { if (p) { sfx('pause'); showOv('ov-pause'); } else hideOv('ov-pause'); };
    H.onRoundEnd = function (i) {
      var p = $('round-panel'); p.innerHTML = ''; var w = i.winner, who = el('div', 'who');
      p.appendChild(el('h3', '', 'ROUND ' + i.round + ' COMPLETE'));
      if (w >= 0) { p.style.setProperty('--pc', i.profiles[w].accent); who.appendChild(portrait(i.profiles[w], 96, 108)); var nm = el('div', 'winname'); nm.textContent = (matchOpts.mode === 'bot' && w === 1 ? 'BOT' : i.profiles[w].name) + ' SCORES!'; who.appendChild(nm); }
      else { p.style.setProperty('--pc', '#c8b6ff'); who.appendChild(el('div', 'winname', 'DRAW')); who.appendChild(el('div', 'hint', 'Both mages fell together')); }
      p.appendChild(who); var sc = el('div', 'scoreline'); sc.innerHTML = '<span style="color:' + esc(i.profiles[0].accent) + '">' + i.scores[0] + '</span> <span style="color:#a994ae">:</span> <span style="color:' + esc(i.profiles[1].accent) + '">' + i.scores[1] + '</span>'; p.appendChild(sc);
      var adv = el('div', 'adv', '<i></i>'); p.appendChild(adv); var hint = el('div', 'hint', 'Next round starting… press <kbd>Enter</kbd> to skip'); p.appendChild(hint);
      var btn = el('button', 'btn primary', 'NEXT ROUND'); btn.onclick = nextRound; p.appendChild(btn); showOv('ov-round'); clearTimeout(advTimer); advTimer = setTimeout(nextRound, 3600);
    };
    H.onMatchEnd = function (i) { buildMatchEnd(i); };
  }

  function buildMatchEnd(i) {
    var w = i.winner, prof = i.profiles[w], p = $('match-panel'); p.innerHTML = ''; p.style.setProperty('--pc', prof.accent);
    var wn = (matchOpts.mode === 'bot' && w === 1) ? 'BOT' : prof.name;
    p.appendChild(el('div', 'victory', 'VICTORY')); var champ = el('div', 'champ'); champ.appendChild(portrait(prof, 104, 118)); var nm = el('div', 'nm'); nm.textContent = wn; champ.appendChild(nm); p.appendChild(champ);
    p.appendChild(el('div', 'final', '<span style="color:' + esc(i.profiles[0].accent) + '">' + i.scores[0] + '</span> <span style="color:#a994ae">:</span> <span style="color:' + esc(i.profiles[1].accent) + '">' + i.scores[1] + '</span>'));
    var s = i.stats, acc = function (x) { return x.shots ? Math.round(x.hits / x.shots * 100) + '%' : '—'; };
    var rows = [['Rounds won', s[0].roundsWon, s[1].roundsWon], ['Orbs cast', s[0].shots, s[1].shots], ['Direct hits', s[0].hits, s[1].hits], ['Damage dealt', s[0].damage, s[1].damage], ['Accuracy', acc(s[0]), acc(s[1])], ['Power-ups', s[0].powerups, s[1].powerups], ['Own-goals', s[0].selfHits, s[1].selfHits]];
    var t = '<table class="stats"><tr><th></th><th>' + esc(profiles[0].name) + '</th><th>' + esc(matchOpts.mode === 'bot' ? 'BOT' : profiles[1].name) + '</th></tr>';
    rows.forEach(function (r) { var a = parseFloat(r[1]), b = parseFloat(r[2]), good = r[0] === 'Own-goals' ? -1 : 1; t += '<tr><td>' + r[0] + '</td><td class="' + (a * good > b * good ? 'win' : '') + '">' + r[1] + '</td><td class="' + (b * good > a * good ? 'win' : '') + '">' + r[2] + '</td></tr>'; });
    p.appendChild(el('div', '', t + '</table>')); p.appendChild(el('div', 'hint', i.rounds + ' rounds · ' + U.fmtTime(i.ms)));
    var act = el('div', 'match-actions'), a1 = el('button', 'btn primary', 'REMATCH'), a2 = el('button', 'btn', 'CUSTOMIZE'), a3 = el('button', 'btn', 'MAIN MENU');
    a1.onclick = rematch; a2.onclick = function () { quitToMenu(); go('custom'); }; a3.onclick = quitToMenu; [a1, a2, a3].forEach(function (b) { act.appendChild(b); }); p.appendChild(act);
    showOv('ov-match'); startConfetti(prof.accent);
  }
  function startConfetti(accent) {
    var c = $('confetti'), x = c.getContext('2d'), ps = [], cols = [accent, '#ffd24a', '#ffffff', '#c77dff', '#43d9ff', '#ff5470']; c.width = root.innerWidth; c.height = root.innerHeight; confRun = true;
    for (var i = 0; i < 150; i++) ps.push({ x: Math.random() * c.width, y: -Math.random() * c.height, vy: 60 + Math.random() * 140, vx: (Math.random() - 0.5) * 60, s: 3 + Math.random() * 5, c: U.pick(cols), r: Math.random() * 6 });
    var last = performance.now();
    (function tick(now) { if (!confRun) { x.clearRect(0, 0, c.width, c.height); return; } var dt = Math.min(0.05, (now - last) / 1000); last = now; x.clearRect(0, 0, c.width, c.height);
      ps.forEach(function (p) { p.y += p.vy * dt; p.x += (p.vx + Math.sin(p.y / 30 + p.r) * 30) * dt; if (p.y > c.height + 10) { p.y = -10; p.x = Math.random() * c.width; } x.fillStyle = p.c; x.fillRect(Math.round(p.x), Math.round(p.y), p.s, p.s); });
      requestAnimationFrame(tick); })(last);
  }

  /* ================= customise ================= */
  function bodyColor(b) { return b && b.h != null ? U.hsl(b.h, b.s == null ? 0.55 : b.s, 0.6) : '#ad99ac'; }
  function buildCustom() {
    var g = $('custom-grid'); g.innerHTML = ''; custPrev = [];
    [0, 1].forEach(function (s) {
      var pr = profiles[s], card = el('div', 'pcard'); card.style.setProperty('--acc', pr.accent);
      var prev = el('div', 'prev'), cv = doc.createElement('canvas'); cv.width = 24; cv.height = 30; prev.appendChild(cv);
      var rnd = el('button', 'btn', '🎲 RANDOM'); rnd.type = 'button'; rnd.style.fontSize = '10px'; rnd.style.minHeight = '32px'; prev.appendChild(rnd);
      var form = el('div'), h3 = el('h3', '', 'MAGE ' + (s ? 'II' : 'I')); form.appendChild(h3);
      var name = el('input'); name.type = 'text'; name.maxLength = 10; name.value = pr.name; name.setAttribute('aria-label', 'Name'); name.oninput = function () { pr.name = name.value.toUpperCase().slice(0, 10) || ('MAGE ' + (s ? 'II' : 'I')); saveProfiles(); }; form.appendChild(name);
      var gB = el('div', 'group', '<label>BODY COLOUR</label>'), sw = el('div', 'swatches'); gB.appendChild(sw);
      var hue = el('input', 'hue'); hue.type = 'range'; hue.min = 0; hue.max = 360; hue.value = pr.body && pr.body.h != null ? pr.body.h : 0; hue.setAttribute('aria-label', 'Hue'); hue.style.marginTop = '8px';
      var sat = el('input'); sat.type = 'range'; sat.min = 10; sat.max = 90; sat.value = Math.round((pr.body && pr.body.s != null ? pr.body.s : 0.55) * 100); sat.setAttribute('aria-label', 'Saturation'); sat.style.marginTop = '8px'; gB.appendChild(hue); gB.appendChild(sat); form.appendChild(gB);
      var gA = el('div', 'group', '<label>ACCENT (HAT · ORBS · HUD)</label>'), sa = el('div', 'swatches'); gA.appendChild(sa); form.appendChild(gA);
      var gE = el('div', 'group', '<label>ORB SKIN (LOOK ONLY)</label>'), eg = el('div', 'elgrid'), en = el('b', 'elname'), sc = doc.createElement('canvas'); sc.width = 76; sc.height = 14; sc.className = 'spellprev';
      gE.appendChild(eg); gE.appendChild(sc); gE.appendChild(en); form.appendChild(gE);
      var gC = el('div', 'group', '<label>ACCESSORY</label>'), ap = el('div', 'acc-pick'), l = el('button', '', '◀'), r = el('button', '', '▶'), an = el('b'); l.type = r.type = 'button'; ap.appendChild(l); ap.appendChild(an); ap.appendChild(r); gC.appendChild(ap); form.appendChild(gC);
      function refresh() {
        card.style.setProperty('--acc', pr.accent);
        sw.innerHTML = ''; C.BODY_PRESETS.forEach(function (bp) {
          var b = el('button', (pr.body && ((bp.h == null && pr.body.h == null) || pr.body.id === bp.id)) ? 'on' : ''); b.type = 'button'; b.title = bp.name; b.style.background = bodyColor(bp.h == null ? null : { h: bp.h, s: bp.s });
          b.onclick = function () { pr.body = bp.h == null ? { id: 'classic', h: null } : { id: bp.id, h: bp.h, s: bp.s }; if (bp.h != null) { hue.value = bp.h; sat.value = Math.round(bp.s * 100); } sfx('click'); saveProfiles(); refresh(); }; sw.appendChild(b);
        });
        sa.innerHTML = ''; C.ACCENTS.forEach(function (ac) { var b = el('button', pr.accent === ac ? 'on' : ''); b.type = 'button'; b.style.background = ac; b.onclick = function () { pr.accent = ac; sfx('click'); saveProfiles(); refresh(); }; sa.appendChild(b); });
        eg.innerHTML = ''; C.ELEMENT_ORDER.forEach(function (id) {
          var b = el('button', pr.element === id ? 'on' : ''); b.type = 'button'; b.title = C.ELEMENTS[id].name; b.setAttribute('aria-label', C.ELEMENTS[id].name); b.appendChild(A.elementFrame(id, 0).cloneNode ? cloneFrame(id) : el('span'));
          b.onclick = function () { pr.element = id; sfx('click'); saveProfiles(); refresh(); }; eg.appendChild(b);
        });
        en.textContent = C.ELEMENTS[pr.element].name.toUpperCase(); en.style.color = C.ELEMENTS[pr.element].mid;
        var acc = C.ACCESSORIES.filter(function (a) { return a.id === pr.accessory; })[0] || C.ACCESSORIES[0]; an.textContent = acc.name; h3.style.color = pr.accent;
      }
      function cycle(d) { var i = C.ACCESSORIES.findIndex(function (a) { return a.id === pr.accessory; }); i = (i + d + C.ACCESSORIES.length) % C.ACCESSORIES.length; pr.accessory = C.ACCESSORIES[i].id; sfx('click'); saveProfiles(); refresh(); }
      l.onclick = function () { cycle(-1); }; r.onclick = function () { cycle(1); };
      function custom() { pr.body = { id: 'custom', h: +hue.value, s: sat.value / 100 }; saveProfiles(); refresh(); }
      hue.oninput = custom; sat.oninput = custom;
      rnd.onclick = function () { pr.body = { id: 'custom', h: Math.floor(Math.random() * 360), s: 0.4 + Math.random() * 0.25 }; hue.value = pr.body.h; sat.value = Math.round(pr.body.s * 100); pr.accent = U.pick(C.ACCENTS); pr.accessory = U.pick(C.ACCESSORIES.slice(1)).id; pr.element = U.pick(C.ELEMENT_ORDER); sfx('pickup'); saveProfiles(); refresh(); };
      card.appendChild(prev); card.appendChild(form); g.appendChild(card); refresh(); custPrev.push({ cv: cv, pr: pr, sc: sc });
    });
    custRun = true; startCustomLoop();
  }
  var custPrev = [];
  function cloneFrame(id) { var src = A.elementFrame(id, 0), c = doc.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); return c; }
  var SEQ = [['idle', 1200], ['runright', 1100], ['shootright', 300], ['runleft', 1100], ['shootleft', 300], ['rundown', 1100], ['runup', 1100]];
  function startCustomLoop() {
    var t0 = performance.now(); if (startCustomLoop.on) return; startCustomLoop.on = true;
    (function tick(now) {
      if (!custRun || current !== 'custom') { startCustomLoop.on = false; return; }
      var t = Math.max(0, now - t0) % SEQ.reduce(function (a, s) { return a + s[1]; }, 0), acc = 0, cur = SEQ[0], local = t;
      for (var i = 0; i < SEQ.length; i++) { if (t < acc + SEQ[i][1]) { cur = SEQ[i]; local = t - acc; break; } acc += SEQ[i][1]; }
      var key = cur[0] === 'idle' ? 'idle' + (1 + Math.floor(local / 450) % 2) : (cur[0].indexOf('shoot') === 0 ? cur[0] : cur[0] + (1 + Math.floor(local / 110) % 4));
      custPrev.forEach(function (c) { var x = c.cv.getContext('2d'); x.clearRect(0, 0, 24, 30); x.imageSmoothingEnabled = false;
        x.fillStyle = 'rgba(0,0,0,.28)'; x.beginPath(); x.ellipse(12, 26, 6, 2, 0, 0, 7); x.fill(); x.drawImage(A.frameCanvas(key, c.pr), 4, 3);
        var sx = c.sc.getContext('2d'); sx.clearRect(0, 0, 76, 14); sx.imageSmoothingEnabled = false; var px = Math.round(((now / 14) % 110) - 20); sx.drawImage(A.elementFrame(c.pr.element, Math.floor(now / 85) % 4), px, 1);
        sx.globalAlpha = 0.25; sx.fillStyle = C.ELEMENTS[c.pr.element].mid; sx.fillRect(0, 13, 76, 1); sx.globalAlpha = 1; });
      requestAnimationFrame(tick);
    })(t0);
  }

  /* ================= settings ================= */
  function buildSettings() {
    var b = $('settings-body'); b.innerHTML = '';
    function row(label, ctrl, hint) { var r = el('div', 'row'), l = el('span'); l.innerHTML = label + (hint ? '<small>' + hint + '</small>' : ''); r.appendChild(l); r.appendChild(ctrl); b.appendChild(r); return r; }
    function slider(key, after) { var s = el('input'); s.type = 'range'; s.min = 0; s.max = 100; s.value = Math.round(settings[key] * 100); s.oninput = function () { settings[key] = s.value / 100; save(); E.applySettings(settings); sfxMuteIcon(); if (after) after(); }; s.onchange = function () { AU.resume(); sfx('click'); }; return s; }
    function toggle(get, set) { var t = el('button', 'toggle' + (get() ? ' on' : '')); t.type = 'button'; t.setAttribute('role', 'switch'); t.setAttribute('aria-checked', get()); t.onclick = function () { set(!get()); t.classList.toggle('on', get()); t.setAttribute('aria-checked', get()); save(); E.applySettings(settings); sfx('click'); }; return t; }
    b.appendChild(el('h4', '', 'AUDIO')); row('Master volume', slider('master')); row('Effects volume', slider('sfx'));
    b.appendChild(el('h4', '', 'VISUAL'));
    row('Screen shake', toggle(function () { return settings.shake; }, function (v) { settings.shake = v; }));
    var pq = el('div', 'seg'); [['low', 'LOW'], ['high', 'HIGH']].forEach(function (o) { var q = el('button', settings.particles === o[0] ? 'on' : '', o[1]); q.type = 'button'; q.onclick = function () { settings.particles = o[0]; save(); E.applySettings(settings); Array.prototype.forEach.call(pq.children, function (c) { c.classList.remove('on'); }); q.classList.add('on'); sfx('click'); }; pq.appendChild(q); });
    row('Particle detail', pq);
    row('Reduce motion', toggle(function () { return settings.reducedMotion; }, function (v) { settings.reducedMotion = v; doc.body.classList.toggle('reduced', v); }), 'Fewer particles and animations');
    row('Show FPS', toggle(function () { return settings.showFps; }, function (v) { settings.showFps = v; $('fps').textContent = ''; }));
    var fs = el('button', 'btn', 'TOGGLE FULLSCREEN'); fs.style.fontSize = '11px'; fs.onclick = toggleFullscreen; row('Fullscreen', fs);
    b.appendChild(el('h4', '', 'REMOTE CONTROLLERS (ESP32 · MQTT)'));
    var m = settings.mqtt;
    row('Enable MQTT', toggle(function () { return m.enabled; }, function (v) { m.enabled = v; save(); applyMqtt(); setTimeout(updateMqttStatus, 300); }), 'Off by default');
    function field(key, type) { var i = el('input'); i.type = type || 'text'; i.value = m[key]; i.onchange = function () { m[key] = type === 'number' ? Number(i.value) : i.value.trim(); save(); applyMqtt(); }; return i; }
    row('Broker host', field('host')); row('WebSocket port', field('port', 'number'));
    row('Use TLS (wss)', toggle(function () { return m.ssl; }, function (v) { m.ssl = v; save(); applyMqtt(); }), 'Required when the game is served over HTTPS');
    row('Topic · Mage I', field('topic1')); row('Topic · Mage II', field('topic2')); row('Stale timeout (ms)', field('stale', 'number'), '0 = hold last direction until the next message');
    var st = el('div', 'row'); st.id = 'mqtt-status'; st.innerHTML = '<span><i class="status-dot"></i>Status</span><b id="mqtt-st">off</b>'; b.appendChild(st);
    b.appendChild(el('div', 'warn', '⚠ <b>test.mosquitto.org is a public broker.</b> Anyone can publish to your topics and steer your mage. For anything serious use your own broker, TLS and unique topic names.'));
    b.appendChild(el('h4', '', 'DATA')); var rs = el('button', 'btn danger', 'RESET ALL SAVED DATA'); rs.style.fontSize = '11px'; rs.onclick = function () { if (root.confirm('Reset profiles, settings and match options?')) { S.clearAll(); root.location.reload(); } }; row('Saved data', rs);
    updateMqttStatus();
  }
  function updateMqttStatus() { var s = $('mqtt-st'); if (!s) return; var v = MD.mqtt.status(); s.textContent = v; var d = s.parentNode.querySelector('.status-dot'); if (d) d.classList.toggle('ok', v === 'connected'); }
  function applyMqtt() {
    var m = settings.mqtt; if (!m.enabled) { MD.mqtt.disconnect(); return; }
    function go_() { MD.mqtt.connect(m); }
    if (root.Paho) go_(); else { var s = doc.createElement('script'); s.src = 'js/vendor/paho-mqtt.min.js'; s.onload = go_; s.onerror = function () { updateMqttStatus(); }; doc.head.appendChild(s); }
  }
  MD.mqtt.onStatus(updateMqttStatus);

  /* ================= how to play ================= */
  function buildHowto() {
    var b = $('howto-body'); b.innerHTML = '';
    function pad(k) { var l = k.label; return '<div class="kgrid"><span></span><span class="k">' + l.up + '</span><span></span><span class="k">' + l.left + '</span><span class="k">' + l.down + '</span><span class="k">' + l.right + '</span><span class="k fire">FIRE · ' + l.fire + '</span></div>'; }
    var keys = el('div', 'full'); keys.innerHTML = '<h4>CONTROLS</h4><div class="keys"><div><h5 style="color:' + esc(profiles[0].accent) + '">' + esc(profiles[0].name) + '</h5>' + pad(C.KEYS[0]) + '</div><div><h5 style="color:' + esc(profiles[1].accent) + '">' + esc(profiles[1].name) + '</h5>' + pad(C.KEYS[1]) + '</div></div><p style="text-align:center;margin-top:8px"><kbd>Esc</kbd> / <kbd>P</kbd> pause · <kbd>Enter</kbd> continue · on touch screens use the on-screen stick and FIRE button</p>'; b.appendChild(keys);
    var rules = el('div'); rules.innerHTML = '<h4>RULES</h4><ul><li>Cast orbs in the direction you face (8 directions).</li><li>Orbs bounce off walls and vanish after 5 seconds. <b>Your own orbs can hurt you</b> after the first moment, so watch the ricochets.</li><li>Everyone starts with 30 HP. A plain orb does 5 and you can only have 5 in the air at once: the counter under the HP bar shows how many you have left. Orbs return when they hit or vanish (after 10 seconds).</li><li>Weapons (laser, element orbs) fill one weapon slot: a new one replaces the old one, and the HUD shows what is loaded.</li><li>Reach 0 HP and the round is lost. First to the target score wins the duel.</li><li>Power-ups appear on the map for 10 seconds. Timed buffs last 10 seconds; weapons and the Mirror Aegis last until used up.</li><li>Orb skins in Customize are cosmetic. Element POWER-UPS are real, one shot each: Fire burns, Thunder stuns 1 s, Gale pushes back, Aqua soaks (no shooting for 3 s), Frost freezes solid for 2 s, Void teleports the target far away, Slime is a slow orb that sticks until it hits something and slows for 5 s, Prism confuses (controls inverted for 3 s). Combos: Aqua douses Fire, Fire thaws Frost and burns off Slime, Thunder and Frost last longer on a wet mage. Stun and freeze never chain: 1.5 s immunity afterwards.</li></ul>'; b.appendChild(rules);
    var modes = el('div'); modes.innerHTML = '<h4>TIPS</h4><ul><li>Corridors are 3 tiles wide: use the corners to bank shots.</li><li>Mirror Aegis reflects the next 3 orbs back at the shooter, then disappears. Lasers just break one charge.</li><li>Phase Shift (10 s) lets you cross walls and ignores your first hit, but you cannot shoot while it lasts. If it ends inside a wall you are pushed out.</li><li>The laser has 3 charges and is a straight beam: it stops at the first wall or mage and never bounces. A faint line shows where it will go.</li><li>Power-ups never repeat back-to-back, and a badly hurt mage is soon offered a Vital Heart.</li></ul>'; b.appendChild(modes);
    var pu = el('div', 'full'); pu.innerHTML = '<h4>POWER-UPS</h4>'; var list = el('div', 'pu-list');
    Object.keys(C.POWERUPS).forEach(function (id) { var d = C.POWERUPS[id], it = el('div', 'pu'); it.style.setProperty('--c', d.color); it.innerHTML = '<img alt="" src="' + icon(id) + '"><div><b>' + esc(d.name) + '</b><span>' + esc(d.desc) + (d.dur ? ' · ' + (d.dur / 1000) + 's' : '') + '</span></div>'; list.appendChild(it); });
    pu.appendChild(list); b.appendChild(pu);
  }

  /* ================= touch controls ================= */
  function initTouch() {
    [0, 1].forEach(function (s) {
      var st = $('stick-' + s), knob = st.firstElementChild, id = null;
      function set(e) { var r = st.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, dx = (e.clientX - cx) / (r.width / 2), dy = (e.clientY - cy) / (r.height / 2), l = Math.hypot(dx, dy) || 1, k = Math.min(1, l);
        IN.touch[s].x = dx / l * k; IN.touch[s].y = dy / l * k; knob.style.transform = 'translate(' + (dx / l * k * r.width * 0.28) + 'px,' + (dy / l * k * r.height * 0.28) + 'px)'; }
      function end() { id = null; IN.touch[s].x = 0; IN.touch[s].y = 0; knob.style.transform = ''; }
      st.addEventListener('pointerdown', function (e) { id = e.pointerId; st.setPointerCapture(id); set(e); e.preventDefault(); });
      st.addEventListener('pointermove', function (e) { if (e.pointerId === id) set(e); });
      st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
      var f = $('fire-' + s);
      f.addEventListener('pointerdown', function (e) { IN.touch[s].fire = true; IN.touch[s].edge = true; f.setPointerCapture(e.pointerId); e.preventDefault(); AU.resume(); });
      f.addEventListener('pointerup', function () { IN.touch[s].fire = false; }); f.addEventListener('pointercancel', function () { IN.touch[s].fire = false; });
    });
  }

  /* ================= animated backgrounds ================= */
  function startBg() {
    if (bgRun) return; bgRun = true; var c = $('bg'), x = c.getContext('2d'), ps = [], last = performance.now();
    function size() { c.width = root.innerWidth; c.height = root.innerHeight; } size(); root.addEventListener('resize', size);
    for (var i = 0; i < 70; i++) ps.push({ x: Math.random(), y: Math.random(), s: 1 + Math.random() * 3, v: 0.01 + Math.random() * 0.04, ph: Math.random() * 6, c: Math.random() < 0.35 ? '#ffd27a' : (Math.random() < 0.5 ? '#a78bfa' : '#7c5cff') });
    (function tick(now) {
      if (!bgRun || $('bg').style.display === 'none') { bgRun = false; return; }
      var dt = Math.min(0.05, (now - last) / 1000); last = now; x.clearRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'lighter';
      ps.forEach(function (p) { p.y -= p.v * dt * (settings.reducedMotion ? 0.2 : 1); p.x += Math.sin(now / 1500 + p.ph) * 0.0004; if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        var a = 0.25 + 0.35 * Math.abs(Math.sin(now / 900 + p.ph)), px = p.x * c.width, py = p.y * c.height, g = x.createRadialGradient(px, py, 0, px, py, p.s * 7);
        g.addColorStop(0, p.c); g.addColorStop(1, 'rgba(0,0,0,0)'); x.globalAlpha = a * 0.5; x.fillStyle = g; x.fillRect(px - p.s * 7, py - p.s * 7, p.s * 14, p.s * 14); x.globalAlpha = a; x.fillStyle = p.c; x.fillRect(Math.round(px), Math.round(py), p.s, p.s); });
      x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; requestAnimationFrame(tick);
    })(last);
  }
  function startHero() {
    if (heroRun) return; heroRun = true; var c = $('hero'), x = c.getContext('2d'), W = 120, H = 50; c.width = W; c.height = H; var t0 = performance.now(), orbs = [], sparks = [], nextShot = 1200, side = 0;
    (function tick(now) {
      if (!heroRun || current !== 'menu') { heroRun = false; return; }
      var t = Math.max(0, now - t0); x.clearRect(0, 0, W, H); x.imageSmoothingEnabled = false;
      var g = x.createRadialGradient(60, 44, 2, 60, 44, 48); g.addColorStop(0, 'rgba(167,139,250,.35)'); g.addColorStop(1, 'rgba(167,139,250,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.strokeStyle = 'rgba(233,196,106,.35)'; x.beginPath(); x.ellipse(60, 44, 50, 5, 0, 0, 7); x.stroke(); x.strokeStyle = 'rgba(167,139,250,.35)'; x.beginPath(); x.ellipse(60, 44, 36, 3.5, 0, 0, 7); x.stroke();
      if (t > nextShot) { nextShot = t + 1800; var from = side; side = 1 - side; orbs.push({ x: from ? 92 : 28, dir: from ? -1 : 1, from: from, born: t }); }
      var shoot = [0, 1].map(function (s) { return orbs.some(function (o) { return o.from === s && t - o.born < 220; }); });
      [0, 1].forEach(function (s) { var key = shoot[s] ? (s ? 'shootleft' : 'shootright') : 'idle' + (1 + Math.floor(t / 450) % 2); var fc = A.frameCanvas(key, profiles[s]); x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); x.ellipse(s ? 96 : 24, 44, 8, 2, 0, 0, 7); x.fill(); x.drawImage(fc, s ? 88 : 16, 14 + Math.round(Math.sin(t / 400 + s) * 0.6)); });
      for (var i = orbs.length - 1; i >= 0; i--) { var o = orbs[i]; o.x += o.dir * 0.9; var hit = (o.dir > 0 && o.x > 86) || (o.dir < 0 && o.x < 34);
        x.fillStyle = profiles[o.from].accent; x.fillRect(Math.round(o.x), 32, 3, 3); x.globalAlpha = 0.4; x.fillRect(Math.round(o.x - o.dir * 3), 33, 2, 1); x.globalAlpha = 1;
        if (hit) { for (var k = 0; k < 8; k++) sparks.push({ x: o.x, y: 33, vx: (Math.random() - 0.5) * 1.6, vy: -Math.random() * 1.4, l: 1, c: profiles[o.from].accent }); orbs.splice(i, 1); } }
      for (i = sparks.length - 1; i >= 0; i--) { var sp = sparks[i]; sp.x += sp.vx; sp.y += sp.vy; sp.vy += 0.06; sp.l -= 0.04; if (sp.l <= 0) { sparks.splice(i, 1); continue; } x.globalAlpha = sp.l; x.fillStyle = sp.c; x.fillRect(Math.round(sp.x), Math.round(sp.y), 1, 1); } x.globalAlpha = 1;
      requestAnimationFrame(tick);
    })(t0);
  }

  UI.profiles = function () { return profiles; }; UI.settings = function () { return settings; }; UI.matchOpts = function () { return matchOpts; }; UI.go = go; UI.startMatch = startMatch; UI.settingsApply = function () { E.applySettings(settings); };
})(window);
