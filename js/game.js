/*
 * Game engine (Phaser CE renders; all gameplay runs on our own tile-grid physics).
 * solid = "not floor" in map.grid. Players = AABB vs grid. Bullets = circle vs grid.
 *
 * Combat model (see js/config.js DAMAGE / STATUS for the numbers and docs/NOTES.md for the reasoning):
 *   - one function applies damage (applyHit) and one applies status effects (applyEffect)
 *   - defences (Mirror Aegis, Phase Shift) are resolved in defend() BEFORE damage
 *   - weapons (laser, element orbs) live in a single weapon slot per mage
 */
(function (root) {
  var MD = root.MD, U = MD.util, C = MD.cfg, A = MD.art, FX = MD.fx, AU = MD.audio, IN = MD.input;
  var T = C.TILE, DMG = C.DAMAGE, ST = C.STATUS, E = MD.engine = {};
  var game, L = {}, ready = false;
  var map = null, W = 0, H = 0, mapImage = null, torchGlows = [], torches = [];
  var match = null, R = null;                // match settings/stats; current round
  var players = [], bullets = [], pickups = [], beams = [], texs = [null, null];
  var state = 'boot', paused = false, hudTimer = 0, fpsEl = null;
  E.hooks = {}; E.hudPx = 64; E.state = function () { return state; };
  var settings = C.DEFAULT_SETTINGS, lastStyle = null, lastTheme = null;

  /* ---------------- boot ---------------- */
  var elemTex = null;
  E.boot = function (onProgress, onReady) {
    A.loadSources(function () {
      game = new Phaser.Game({ width: 1024, height: 576, renderer: Phaser.CANVAS, parent: 'arena', antialias: false, transparent: false, enableDebug: false,
        state: {
          create: function () {
            game.scale.scaleMode = Phaser.ScaleManager.SHOW_ALL; game.scale.pageAlignHorizontally = true; game.scale.pageAlignVertically = true;
            game.renderer.renderSession.roundPixels = true; game.stage.backgroundColor = '#120a14';
            game.stage.disableVisibilityChange = false;
            game.onPause.add(function () { if (state === 'playing' || state === 'countdown') E.pause(true); });
            elemTex = A.buildElementTextures(game);
            L.map = game.add.group(); L.decor = game.add.graphics(0, 0); L.shadow = game.add.graphics(0, 0); L.players = game.add.group();
            L.bullets = game.add.group(); L.pickups = game.add.group(); L.beam = game.add.graphics(0, 0); L.torchGlow = game.add.group();
            L.overlay = game.add.graphics(0, 0); L.text = game.add.group(); L.fx = game.add.graphics(0, 0); L.amb = game.add.graphics(0, 0);
            FX.init(game, L.fx, L.amb);
            E.applySettings(); ready = true; state = 'menu'; if (onReady) onReady();
          },
          update: update
        } });
    }, onProgress);
  };
  E.ready = function () { return ready; };
  E.applySettings = function (s) {
    if (s) settings = s;
    FX.configure(settings); AU.setVolumes(settings.master, settings.sfx);
  };
  E.show = function () { game.scale.refresh(); };

  /* ---------------- profiles / textures ---------------- */
  E.setProfiles = function (profiles) {
    for (var s = 0; s < 2; s++) { if (texs[s]) Object.keys(texs[s]).forEach(function (k) { try { texs[s][k].destroy(); } catch (e) { /* ignore */ } }); texs[s] = A.buildPlayerTextures(game, profiles[s]); }
    players.forEach(function (p) { if (p.sprite) { p.tex = texs[p.slot]; p.frameKey = null; } });
  };

  /* ---------------- tile collision ---------------- */
  function solid(tx, ty) { return tx < 0 || ty < 0 || tx >= map.tilesX || ty >= map.tilesY || map.grid[ty][tx] !== 1; }
  function boxHits(x, y, b) {
    var x0 = Math.floor((x - b) / T), x1 = Math.floor((x + b - 0.001) / T), y0 = Math.floor((y - b) / T), y1 = Math.floor((y + b - 0.001) / T);
    for (var ty = y0; ty <= y1; ty++) for (var tx = x0; tx <= x1; tx++) if (solid(tx, ty)) return true;
    return false;
  }
  function circleHits(x, y, r) {
    var x0 = Math.floor((x - r) / T), x1 = Math.floor((x + r) / T), y0 = Math.floor((y - r) / T), y1 = Math.floor((y + r) / T);
    for (var ty = y0; ty <= y1; ty++) for (var tx = x0; tx <= x1; tx++) {
      if (!solid(tx, ty)) continue;
      var nx = U.clamp(x, tx * T, tx * T + T), ny = U.clamp(y, ty * T, ty * T + T), dx = x - nx, dy = y - ny;
      if (dx * dx + dy * dy < r * r) return true;
    }
    return false;
  }
  E.los = function (x1, y1, x2, y2) {
    var d = Math.hypot(x2 - x1, y2 - y1), n = Math.ceil(d / 4);
    for (var i = 1; i < n; i++) { var t = i / n; if (solid(Math.floor((x1 + (x2 - x1) * t) / T), Math.floor((y1 + (y2 - y1) * t) / T))) return false; }
    return true;
  };

  /* ---------------- world size ---------------- */
  function worldFor(size) {
    var base = C.MAP_BASE[size] || C.MAP_BASE.medium, vw = root.innerWidth, vh = root.innerHeight;
    if (vw < 760) base = Math.min(base, 64);
    var tx = base, ty = Math.round(tx / (vw / vh));
    ty = U.clamp(ty, 28, 60); tx -= tx % 2; ty -= ty % 2;
    var scale = Math.min(vw / (tx * T), vh / (ty * T));
    return { tx: tx, ty: ty, top: U.clamp(Math.ceil(E.hudPx / (scale * T)) + 1, 3, 7) };
  }

  /* ---------------- match / round flow ---------------- */
  E.startMatch = function (opts, profiles) {
    E.setProfiles(profiles);
    match = { opts: opts, profiles: profiles, scores: [0, 0], round: 0, stats: [mkStats(), mkStats()], startedAt: Date.now(), over: false, bag: [], lastType: null, history: [] };
    lastStyle = lastTheme = null; E.newRound();
  };
  function mkStats() { return { shots: 0, hits: 0, selfHits: 0, powerups: 0, roundsWon: 0, laserHits: 0, damage: 0 }; }

  E.newRound = function () {
    var tr0 = performance.now(); clearWorld(); var o = match.opts; match.round++;
    var wd = worldFor(o.size); W = wd.tx * T; H = wd.ty * T;
    var style = o.style === 'random' ? pickDifferent(Object.keys(C.MAP_STYLES), lastStyle) : o.style; lastStyle = style;
    var theme = o.theme === 'random' ? pickDifferent(C.THEME_ORDER, lastTheme) : o.theme; lastTheme = theme;
    var seed = U.randSeed();
    map = MD.map.generate({ tilesX: wd.tx, tilesY: wd.ty, style: style, seed: seed, topMargin: wd.top });
    game.scale.setGameSize(W, H); game.world.setBounds(0, 0, W, H); game.stage.backgroundColor = C.THEMES[theme].bg; game.scale.refresh();
    var baked = A.bakeMap(map, theme, seed), bmd = game.make.bitmapData(W, H);
    bmd.ctx.drawImage(baked.canvas, 0, 0); bmd.dirty = true;
    mapImage = game.add.image(0, 0, bmd, null, L.map); mapImage._bmd = bmd;
    torches = baked.torches; torchGlows = torches.map(function (t) {
      var gc = A.glowCanvas(C.THEMES[theme].glow, 96), gb = game.make.bitmapData(96, 96); gb.ctx.drawImage(gc, 0, 0); gb.dirty = true;
      var g = game.add.sprite(t.x, t.y + 4, gb, null, L.torchGlow); g.anchor.set(0.5); g.blendMode = PIXI.blendModes.ADD; g._bmd = gb; g.ph = Math.random() * 6; return g;
    });
    FX.reset(W, H, theme);
    R = { theme: theme, style: style, clock: 0, countdown: 3.4, lastTick: 4, winner: -2, endAt: 0, puTimer: 4000, ending: 0, startedAt: 0, selfHits: [] };   // selfHits: bounce count of every own-bullet hit (0 = spawn bug signature)
    players = [0, 1].map(function (s) { return createPlayer(s, map.spawns[s]); });
    IN.bot[0] = null; IN.bot[1] = null; if (o.mode === 'bot') IN.bot[1] = function () { return botThink(players[1]); };
    state = 'countdown'; paused = false; IN.clearEdges(); IN.setActive(true);
    if (E.hooks.onRoundStart) E.hooks.onRoundStart({ round: match.round, theme: theme, style: style, scores: match.scores.slice(), target: o.rounds });
    pushHud(); E.perf.roundMs = performance.now() - tr0;
  };
  function pickDifferent(list, last) { var l = list.filter(function (x) { return x !== last; }); return U.pick(l.length ? l : list); }

  function clearWorld() {
    players.forEach(function (p) { if (p.sprite) p.sprite.destroy(); }); players = []; rings = [];
    bullets.forEach(function (b) { b.sprite.destroy(); }); bullets = [];
    pickups.forEach(function (p) { p.sprite.destroy(); if (p.bmd) p.bmd.destroy(); }); pickups = []; beams = [];
    torchGlows.forEach(function (g) { g.destroy(); if (g._bmd) g._bmd.destroy(); }); torchGlows = [];
    if (L.text) L.text.children.slice().forEach(function (c) { c.destroy(); });
    if (mapImage) { mapImage.destroy(); if (mapImage._bmd) mapImage._bmd.destroy(); mapImage = null; }
    if (L.beam) { L.beam.clear(); L.overlay.clear(); L.shadow.clear(); L.decor.clear(); L.fx.clear(); L.amb.clear(); }
  }
  E.quitToMenu = function () { clearWorld(); state = 'menu'; paused = false; IN.setActive(false); match = null; };
  E.restartMatch = function () { var m = match; E.startMatch(m.opts, m.profiles); };

  E.pause = function (v) {
    if (state !== 'playing' && state !== 'countdown' && state !== 'ending') return;
    paused = v == null ? !paused : v;
    if (E.hooks.onPause) E.hooks.onPause(paused);
  };
  E.isPaused = function () { return paused; };

  /* ---------------- players ---------------- */
  function createPlayer(slot, sp) {
    var prof = match.profiles[slot], hp = match.opts.hp < 10 ? C.PLAYER.HP : match.opts.hp, p = {
      slot: slot, name: prof.name, x: sp.tx * T + T / 2, y: sp.ty * T + T / 2, vx: 0, vy: 0, face: slot === 0 ? 'right' : 'left', hp: hp, maxHp: hp,
      buffs: {}, shield: 0, ghostCharge: 0, weapon: null, dead: false, deadAt: 0, lastFire: -999, lastWeapon: -9999, animT: 0, shootT: 0, flashT: 0, frameKey: null, tex: texs[slot],
      st: newStatus(), fxT: 0, stepT: 0.2, deniedAt: -1,
      ghostExit: 0, trailT: 0, accent: prof.accent, element: C.ELEMENTS[prof.element] ? prof.element : 'arcane', moving: false, bulletsAlive: 0, spawnT: 0
    };
    p.sprite = game.add.sprite(Math.round(p.x), Math.round(p.y), texs[slot].idle1, null, L.players);
    p.sprite.anchor.set(0.5, A.spriteAnchorY); p.sprite.scale.set(C.SCALE); p.sprite.alpha = 0; p.frameKey = 'idle1';
    FX.burst(p.x, p.y, 18, 90, 0.5, 3, [prof.accent, '#ffffff'], { drag: 0.92 });
    return p;
  }
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0], 'right-up': [1, -1], 'left-up': [-1, -1], 'right-down': [1, 1], 'left-down': [-1, 1] };
  function dirName(dx, dy) {
    if (dx && dy) return (dx > 0 ? 'right' : 'left') + '-' + (dy > 0 ? 'down' : 'up');
    return dx ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  }
  function baseDir(face) { return face.indexOf('right') === 0 ? 'right' : (face.indexOf('left') === 0 ? 'left' : face); }

  function movePlayer(p, dt, vx, vy) {
    var ghost = p.buffs.ghost > 0 || p.ghostExit > 0, B = C.PLAYER.BOX, dx = vx * dt, dy = vy * dt;
    if (ghost) { p.x = U.clamp(p.x + dx, 12, W - 12); p.y = U.clamp(p.y + dy, 12, H - 12); return; }
    if (dx) { p.x += dx; if (boxHits(p.x, p.y, B)) { p.x = dx > 0 ? Math.floor((p.x + B) / T) * T - B - 0.01 : Math.ceil((p.x - B) / T) * T + B + 0.01; } }
    if (dy) { p.y += dy; if (boxHits(p.x, p.y, B)) { p.y = dy > 0 ? Math.floor((p.y + B) / T) * T - B - 0.01 : Math.ceil((p.y - B) / T) * T + B + 0.01; } }
  }
  function inWall(p) { return boxHits(p.x, p.y, C.PLAYER.BOX - 2); }
  function nearestFree(x, y) {
    var tx = Math.floor(x / T), ty = Math.floor(y / T), best = null, bd = 1e9;
    for (var r = 0; r < 40 && !best; r++) for (var j = ty - r; j <= ty + r; j++) for (var i = tx - r; i <= tx + r; i++) {
      if (solid(i, j) || solid(i + 1, j) || solid(i - 1, j) || solid(i, j + 1) || solid(i, j - 1)) continue;
      var d = (i - tx) * (i - tx) + (j - ty) * (j - ty); if (d < bd) { bd = d; best = { x: i * T + T / 2, y: j * T + T / 2 }; }
    }
    return best || { x: W / 2, y: H / 2 };
  }
  function aimVec(p) { var d = DIRS[p.face], l = Math.hypot(d[0], d[1]); return [d[0] / l, d[1] / l]; }
  function foeOf(p) { return players[1 - p.slot]; }

  function thaw(p, byFire) {
    FX.burst(p.x, p.y - 4, 26, 150, 0.6, 3, ['#ffffff', '#bdf1ff', '#a6ecff', '#5fb7e8'], { drag: 0.9, grav: 200 }); addRing(p.x, p.y, '#bdf1ff', 6, 34, 0.35, 2);
    AU.play('thaw', 80); if (byFire) floatText(p.x, p.y - 34, 'THAW', '#ffb070');
  }
  function newStatus() { return { burn: null, stun: 0, stunMax: 0, freeze: 0, freezeMax: 0, ccImm: 0, wet: 0, slow: 0, confuse: 0, knockT: 0, kvx: 0, kvy: 0 }; }
  var rings = [];
  /** expanding (or, with r1 < r0, contracting) ring: used for impacts, teleports, gusts */
  function addRing(x, y, color, r0, r1, life, w) { rings.push({ x: x, y: y, color: U.hexNum(color), r0: r0, r1: r1, t: life, max: life, w: w || 2 }); }

  /* ---------------- per-mage update ---------------- */
  function updateStatus(p, dt) {
    var s = p.st;
    if (s.stun > 0) { s.stun -= dt; if (s.stun <= 0) { s.stun = 0; s.ccImm = ST.ccImmunity; } }
    if (s.freeze > 0) { s.freeze -= dt; if (s.freeze <= 0) { s.freeze = 0; thaw(p, false); s.ccImm = ST.ccImmunity; } }
    if (s.stun <= 0 && s.freeze <= 0 && s.ccImm > 0) s.ccImm -= dt;
    if (s.wet > 0) s.wet -= dt; if (s.slow > 0) s.slow -= dt; if (s.confuse > 0) s.confuse -= dt;
    if (s.burn) {
      s.burn.t -= dt; s.burn.tick -= dt;
      if (s.burn.tick <= 0) { s.burn.tick += ST.burnTick; AU.play('burnTick', 120); dealDamage(p, s.burn.src, DMG.burnTick, p.x, p.y, '#ff9a2e', 'burn'); }
      if (s.burn.t <= 0) s.burn = null;
    }
    // continuous status particles
    p.fxT -= dt;
    if (p.fxT <= 0) {
      p.fxT = 0.06;
      if (s.burn) FX.add(p.x + (Math.random() - 0.5) * 10, p.y + 2, (Math.random() - 0.5) * 12, -40 - Math.random() * 30, 0.4, 3, U.pick(['#ffd24a', '#ff9a2e', '#ff5a1f']), { grav: -30 });
      if (s.wet > 0 && Math.random() < 0.6) FX.add(p.x + (Math.random() - 0.5) * 14, p.y - 6 + Math.random() * 6, 0, 20, 0.5, 2, U.pick(['#9be7ff', '#4cc9ff', '#ffffff']), { grav: 220 });
      if (s.slow > 0 && Math.random() < 0.7) FX.add(p.x + (Math.random() - 0.5) * 12, p.y + 4, 0, 10, 0.55, 3, U.pick(['#8bdc3a', '#d9ff8a', '#3b7d1c']), { grav: 160 });
      if (s.freeze > 0 && Math.random() < 0.5) FX.add(p.x + (Math.random() - 0.5) * 22, p.y + (Math.random() - 0.5) * 26, 0, -6, 0.5, 2, U.pick(['#ffffff', '#bdf1ff', '#a6ecff']), { drag: 0.95 });
      if (s.stun > 0) { var a = Math.random() * 6.28; FX.add(p.x + Math.cos(a) * 12, p.y - 6 + Math.sin(a) * 12, Math.cos(a) * 60, Math.sin(a) * 60, 0.14, 2, U.pick(['#fff7a0', '#ffe94d', '#ffffff']), { drag: 0.8 }); }
    }
  }

  function updatePlayer(p, dt) {
    if (p.dead) return;
    updateStatus(p, dt); if (p.dead) return;
    var inp = IN.read(p.slot), s = p.st, speed = C.PLAYER.SPEED * (p.buffs.speed > 0 ? C.PLAYER.SPEED_BOOST : 1) * (s.slow > 0 ? ST.slowFactor : 1), dx = inp.dx, dy = inp.dy, stunned = s.stun > 0 || s.freeze > 0;
    if (s.confuse > 0) { dx = -dx; dy = -dy; }                                  // Prism: forward is back, left is right
    if (stunned) { dx = dy = 0; }
    p.moving = !!(dx || dy);
    if (p.moving) p.face = dirName(dx, dy);
    var vx = 0, vy = 0;
    if (p.moving) { var k = (dx && dy) ? 0.7071 : 1; vx = dx * speed * k; vy = dy * speed * k; }
    if (s.knockT > 0) { s.knockT -= dt; vx = s.kvx; vy = s.kvy; if (Math.random() < 0.7) FX.add(p.x, p.y, -s.kvx * 0.1, -s.kvy * 0.1, 0.2, 2, '#ffffff', { drag: 0.9 }); }
    p.vx = vx; p.vy = vy;
    movePlayer(p, dt, vx, vy);
    if (p.moving && !stunned) { p.stepT -= dt; if (p.stepT <= 0) { p.stepT = 0.27 / (p.buffs.speed > 0 ? C.PLAYER.SPEED_BOOST : 1); if (!(p.buffs.ghost > 0)) AU.play('footstep'); } }
    // timed buffs
    Object.keys(p.buffs).forEach(function (id) {
      p.buffs[id] -= dt * 1000;
      if (p.buffs[id] <= 0) { delete p.buffs[id]; if (id === 'ghost') { p.ghostCharge = 0; if (inWall(p)) p.ghostExit = 2500; } AU.play('expire', 200); if (E.hooks.onBuffEnd) E.hooks.onBuffEnd(p.slot, id); }
    });
    if (p.ghostExit > 0 && !p.buffs.ghost) {
      p.ghostExit -= dt * 1000; if (!inWall(p)) p.ghostExit = 0;
      else if (p.ghostExit <= 0) { var f = nearestFree(p.x, p.y); FX.burst(p.x, p.y, 14, 80, 0.5, 3, ['#9ad7ff', '#fff']); p.x = f.x; p.y = f.y; FX.burst(p.x, p.y, 14, 80, 0.5, 3, ['#9ad7ff', '#fff']); }
    }
    if (p.buffs.speed > 0 && p.moving) { p.trailT -= dt; if (p.trailT <= 0) { p.trailT = 0.04; FX.add(p.x + (Math.random() - 0.5) * 8, p.y + 6, 0, -10, 0.35, 3, '#ffd24a', {}); } }
    // fire
    var rapid = p.buffs.rapid > 0, want = inp.fireEdge || (rapid && !p.weapon && inp.fire);
    if (want) {
      var blocked = s.wet > 0 || p.buffs.ghost > 0 || p.ghostExit > 0;
      if (stunned) { /* silent: stunned mages cannot act */ }
      else if (blocked) { if (R.clock - p.deniedAt > 0.4) { p.deniedAt = R.clock; AU.play('denied'); if (s.wet > 0) FX.burst(p.x, p.y - 8, 5, 40, 0.3, 2, ['#9be7ff', '#4cc9ff'], { grav: 120 }); } }
      else fire(p, rapid);
    }
    p.animT += dt * 1000;
    if (p.shootT > 0) p.shootT -= dt * 1000;
  }

  function fire(p, rapid) {
    var clock = R.clock * 1000;
    if (p.weapon) { var cd = p.weapon.type === 'laser' ? C.LASER.COOLDOWN : 350; if (clock - p.lastWeapon >= cd) useWeapon(p, clock); return; }
    if (clock - p.lastFire >= (rapid ? C.BULLET.COOLDOWN_RAPID : C.BULLET.COOLDOWN) && p.bulletsAlive < (rapid ? C.BULLET.MAX_RAPID : C.BULLET.MAX)) { p.lastFire = clock; fireOrbs(p); }
  }
  function useWeapon(p, clock) {
    var w = p.weapon, t = w.type; p.lastWeapon = clock; match.stats[p.slot].shots++;
    if (t === 'laser') fireLaser(p); else fireElemental(p, t);
    w.charges--; if (w.charges <= 0) { p.weapon = null; AU.play('weaponEnd', 100); }
    pushHud();
  }

  /* ---------------- orbs ---------------- */
  function fireOrbs(p) {
    var v = aimVec(p), base = Math.atan2(v[1], v[0]), triple = p.buffs.triple > 0, rapid = p.buffs.rapid > 0, big = p.buffs.bigball > 0;
    var dmg = (rapid ? DMG.rapid : (triple ? DMG.triple : DMG.orb)) + (big ? DMG.bigBonus : 0), angles = triple ? [-C.BULLET.SPREAD_DEG, 0, C.BULLET.SPREAD_DEG] : [0];
    angles.forEach(function (a) { if (p.bulletsAlive < (rapid ? C.BULLET.MAX_RAPID : C.BULLET.MAX)) spawnBullet(p, base + a * Math.PI / 180, { kind: big ? 'big' : (rapid ? 'rapid' : (triple ? 'triple' : 'orb')), dmg: dmg, big: big, el: p.element }); });
    p.shootT = 160; match.stats[p.slot].shots++;
    if (rapid) AU.play('shot_rapid', 40); else if (p.element === 'arcane') AU.sample('gun', 0.5); else AU.play('shot_' + p.element, 60);
    if (big) AU.play('shot_big', 60); else if (triple) AU.play('triple', 80);
    FX.elBurst(p.element, p.x + v[0] * C.BULLET.MUZZLE, p.y + v[1] * C.BULLET.MUZZLE, 6, 70);
  }
  function fireElemental(p, el) {
    var v = aimVec(p), ang = Math.atan2(v[1], v[0]);
    spawnBullet(p, ang, { kind: el, dmg: DMG[el], effect: el, el: el, emp: true, slime: el === 'slime' });
    p.shootT = 200; AU.play('cast_' + el); FX.elBurst(el, p.x + v[0] * C.BULLET.MUZZLE, p.y + v[1] * C.BULLET.MUZZLE, 12, 110); FX.shake(0.003, 90);
  }
  function spawnBullet(p, ang, o) {
    var big = !!o.big, r = o.emp ? 5 : (big ? C.BULLET.R_BIG : C.BULLET.R), cx = Math.cos(ang), cy = Math.sin(ang), spd = o.slime ? C.BULLET.SLIME_SPEED : C.BULLET.SPEED;
    var x = p.x + cx * C.BULLET.MUZZLE, y = p.y + cy * C.BULLET.MUZZLE;
    if (circleHits(x, y, r)) { x = p.x; y = p.y; }       // shooter stands at a wall: start at centre, it bounces right away
    var sp = game.add.sprite(x, y, elemTex[o.el][0], null, L.bullets); sp.anchor.set(A.ELEMENT_HEAD.x, A.ELEMENT_HEAD.y); sp.scale.set(o.emp ? 2.2 : (big ? 2.5 : 1.5)); sp.rotation = ang;
    bullets.push({ x: x, y: y, vx: cx * spd, vy: cy * spd, r: r, owner: p, born: R.clock, grace: R.clock + C.BULLET.GRACE / 1000, sprite: sp, trailT: 0, bounces: 0, el: o.el,
      frame: 0, kind: o.kind, dmg: o.dmg, effect: o.effect || null, emp: !!o.emp, reflected: 0, slime: !!o.slime, splat: false });
    p.bulletsAlive++;
  }

  var lastBounceSnd = 0;
  function bounceFx(b, nx, ny) {
    FX.sparks(b.x, b.y, nx, ny, [C.ELEMENTS[b.el].core, C.ELEMENTS[b.el].mid]); b.bounces++;
    AU.sample('bounce', 0.35, 70);
  }
  function moveBullet(b, mx, my) {
    var nx = b.x + mx, ny = b.y + my, rx = false, ry = false;
    if (b.slime) { if (circleHits(nx, ny, b.r)) { b.splat = true; return; } b.x = nx; b.y = ny; return; }   // goo sticks to the wall instead of bouncing
    if (circleHits(nx, b.y, b.r)) { b.vx = -b.vx; rx = true; nx = b.x; }
    if (circleHits(nx, ny, b.r)) {
      if (circleHits(nx, b.y, b.r) === false && circleHits(b.x, ny, b.r) === false && !rx) { b.vx = -b.vx; b.vy = -b.vy; rx = ry = true; ny = b.y; nx = b.x; }
      else { b.vy = -b.vy; ry = true; ny = b.y; }
    }
    if (rx) bounceFx(b, -Math.sign(mx || 1), 0); if (ry) bounceFx(b, 0, -Math.sign(my || 1));
    b.x = nx; b.y = ny;
  }
  function killBullet(i) { var b = bullets[i]; b.owner.bulletsAlive = Math.max(0, b.owner.bulletsAlive - 1); b.sprite.destroy(); bullets.splice(i, 1); }
  function updateBullets(dt) {
    for (var i = bullets.length - 1; i >= 0; i--) {
      var b = bullets[i], sp = Math.hypot(b.vx, b.vy), n = Math.max(1, Math.ceil(sp * dt / 3)), h = dt / n, dead = false;
      for (var s = 0; s < n && !dead; s++) {
        moveBullet(b, b.vx * h, b.vy * h);
        if (b.splat) { FX.elBurst('slime', b.x, b.y, 14, 90); addRing(b.x, b.y, '#8bdc3a', 3, 18, 0.3, 2); AU.play('splat', 60); dead = true; break; }
        for (var k = 0; k < players.length; k++) {
          var q = players[k]; if (q.dead) continue;
          if (b.owner === q && R.clock < b.grace) continue;                       // spawn grace: own bullet cannot hit its shooter
          var dx = q.x - b.x, dy = q.y - b.y, rr = b.r + C.PLAYER.RADIUS;
          if (dx * dx + dy * dy >= rr * rr) continue;
          var res = defend(q, 'bullet', b);
          if (res === 'reflected') break;                                           // bullet flies on, now owned by the mirror holder
          if (res === 'absorbed') { dead = true; break; }
          if (b.owner === q) R.selfHits.push(b.bounces);
          applyHit(q, b.owner, { dmg: b.dmg, effect: b.effect, dx: b.vx, dy: b.vy, x: b.x, y: b.y, el: b.el });
          dead = true; break;
        }
      }
      if (!dead && R.clock - b.born > (b.slime ? 60 : C.BULLET.TTL / 1000)) { FX.elBurst(b.el, b.x, b.y, 8, 50); dead = true; }
      if (dead) { killBullet(i); continue; }
      b.sprite.x = Math.round(b.x); b.sprite.y = Math.round(b.y); b.sprite.rotation = Math.atan2(b.vy, b.vx);
      var fr = Math.floor((R.clock - b.born) * 12) % 4; if (fr !== b.frame) { b.frame = fr; b.sprite.loadTexture(elemTex[b.el][fr]); }
      var left = b.slime ? 99 : C.BULLET.TTL / 1000 - (R.clock - b.born); b.sprite.alpha = left < C.BULLET.FADE_MS / 1000 ? (Math.floor(left * 14) % 2 ? 0.3 : 1) : 1;   // blink before it vanishes
      b.trailT -= dt; if (b.trailT <= 0) { b.trailT = b.emp ? 0.02 : 0.03; FX.trail(b.el, b.x - Math.cos(b.sprite.rotation) * (b.r + 2), b.y - Math.sin(b.sprite.rotation) * (b.r + 2)); }
    }
  }

  /* ---------------- defences ---------------- */
  /**
   * Resolve Mirror Aegis / Phase Shift before damage. kind: 'bullet' | 'beam'.
   * returns 'reflected' (bullet only), 'absorbed', or null (no defence applies).
   */
  function defend(q, kind, b) {
    if (q.shield > 0) {
      q.shield--; var a = C.POWERUPS.shield.color;
      if (kind === 'bullet') {
        var dx = b.x - q.x, dy = b.y - q.y, l = Math.hypot(dx, dy) || 1, sp = Math.hypot(b.vx, b.vy);
        b.vx = dx / l * sp; b.vy = dy / l * sp; b.x = q.x + dx / l * (C.PLAYER.RADIUS + b.r + 3); b.y = q.y + dy / l * (C.PLAYER.RADIUS + b.r + 3);
        b.owner.bulletsAlive = Math.max(0, b.owner.bulletsAlive - 1); b.owner = q; q.bulletsAlive++; b.grace = R.clock + 0.2; b.reflected++; b.born = R.clock;
        AU.play('reflect', 40); FX.burst(b.x, b.y, 12, 120, 0.35, 2, [a, '#ffffff'], { drag: 0.9 }); floatText(q.x, q.y - 22, 'REFLECT', '#5ee6a8');
        if (q.shield === 0) { AU.play('shieldBreak'); FX.burst(q.x, q.y, 20, 120, 0.5, 3, [a, '#ffffff'], { drag: 0.93 }); }
        pushHud(); return 'reflected';
      }
      AU.play('shieldBreak', 40); FX.burst(q.x, q.y, 16, 110, 0.45, 3, [a, '#ffffff'], { drag: 0.93 }); floatText(q.x, q.y - 22, 'BLOCK', '#5ee6a8'); pushHud(); return 'absorbed';
    }
    if (q.ghostCharge > 0 && q.buffs.ghost > 0) {
      q.ghostCharge = 0; AU.play('phaseHit', 60); FX.burst(q.x, q.y, 16, 100, 0.5, 3, ['#9ad7ff', '#ffffff'], { drag: 0.92 }); floatText(q.x, q.y - 22, 'PHASED', '#9ad7ff'); pushHud(); return 'absorbed';
    }
    return null;
  }

  /* ---------------- damage, status, death ---------------- */
  function floatText(x, y, str, color) {
    if (!L.text) return;
    var t = game.add.text(Math.round(x), Math.round(y), str, { font: 'bold 12px monospace', fill: color || '#ffffff', stroke: '#14081c', strokeThickness: 3 }, L.text); t.anchor.set(0.5);
    var tw = game.add.tween(t).to({ y: y - 26, alpha: 0 }, 850, Phaser.Easing.Quadratic.Out, true); tw.onComplete.add(function () { t.destroy(); });
  }
  /** the ONLY place HP is reduced */
  function dealDamage(q, src, amount, x, y, color, tag) {
    if (q.dead || state !== 'playing' || amount <= 0) return;
    q.hp = Math.max(0, q.hp - amount); q.flashT = 140;
    floatText(q.x, q.y - 20, '-' + amount, color || '#ffffff');
    var st = match.stats[src.slot]; if (src === q) match.stats[q.slot].selfHits++; else { if (tag !== 'burn') st.hits++; st.damage += amount; }
    pushHud();
    if (q.hp <= 0) killPlayer(q);
  }
  /** damage + on-hit effect for one attack. h = {dmg, effect, dx, dy, x, y, el} */
  function applyHit(q, src, h) {
    if (q.dead || state !== 'playing') return;
    var el = h.el || src.element, col = C.ELEMENTS[el] ? C.ELEMENTS[el].mid : '#ffffff';
    if (h.dmg > 0) { AU.play('hit', 40); FX.elBurst(el, h.x == null ? q.x : h.x, h.y == null ? q.y : h.y, 18, 150, ['#ff4d6d', '#ffffff']); FX.shake(0.008, 180); }
    dealDamage(q, src, h.dmg, q.x, q.y, col);
    if (!q.dead && h.effect) applyEffect(q, src, h.effect, h);
  }
  /** random far-away free spot for the Void Orb */
  function pickTeleportSpot(q, src) {
    function clear(tx, ty) { for (var j = -1; j <= 1; j++) for (var i = -1; i <= 1; i++) if (solid(tx + i, ty + j)) return false; return true; }
    for (var pass = 0; pass < 3; pass++) {
      var minT = ST.teleportMinFromTarget * (pass === 0 ? 1 : (pass === 1 ? 0.6 : 0.3)), minC = ST.teleportMinFromCaster * (pass === 0 ? 1 : (pass === 1 ? 0.6 : 0.3));
      for (var tries = 0; tries < 120; tries++) {
        var tx = 3 + Math.floor(Math.random() * (map.tilesX - 6)), ty = 3 + Math.floor(Math.random() * (map.tilesY - 6));
        if (!clear(tx, ty)) continue; var x = tx * T + T / 2, y = ty * T + T / 2;
        if (Math.hypot(x - q.x, y - q.y) < minT || (src !== q && Math.hypot(x - src.x, y - src.y) < minC)) continue;
        return { x: x, y: y };
      }
    }
    return null;
  }
  function applyEffect(q, src, eff, h) {
    var s = q.st, hx = h.x == null ? q.x : h.x, hy = h.y == null ? q.y : h.y, cc = s.stun > 0 || s.freeze > 0;
    if (eff === 'fire') {
      if (s.freeze > 0) { s.freeze = 0; s.ccImm = ST.ccImmunity; thaw(q, true); }
      else if (s.wet > 0) { s.wet = Math.max(0, s.wet - 1); AU.play('steam', 100); FX.burst(q.x, q.y - 6, 14, 60, 0.7, 3, ['#dfe9f5', '#ffffff'], { grav: -40, drag: 0.95 }); floatText(q.x, q.y - 34, 'STEAM', '#dfe9f5'); }
      else { s.burn = { t: ST.burnDur, tick: ST.burnTick, src: src }; AU.play('ignite', 100); floatText(q.x, q.y - 34, 'BURN', '#ff9a2e'); FX.burst(q.x, q.y - 4, 18, 90, 0.5, 3, ['#ffd24a', '#ff9a2e', '#ff5a1f'], { grav: -50, drag: 0.92 }); addRing(q.x, q.y, '#ff9a2e', 4, 30, 0.35, 3); }
      if (s.slow > 0) { s.slow = 0; floatText(q.x, q.y - 48, 'BURNED OFF', '#ff9a2e'); }      // fire cleans slime off
    } else if (eff === 'lightning') {
      if (cc || s.ccImm > 0) { floatText(q.x, q.y - 34, 'RESIST', '#ffe94d'); return; }
      var d = s.wet > 0 ? ST.stunWet : ST.stun; s.stun = d; s.stunMax = d; AU.play('stunZap', 100); floatText(q.x, q.y - 34, s.wet > 0 ? 'SHOCK!' : 'STUN', '#ffe94d');
      FX.burst(q.x, q.y - 8, 22, 160, 0.35, 2, ['#ffffff', '#ffe94d'], { drag: 0.85 }); addRing(q.x, q.y, '#ffe94d', 4, 34, 0.25, 3);
    } else if (eff === 'wind') {
      var l = Math.hypot(h.dx, h.dy) || 1; s.kvx = h.dx / l * ST.knockPx / ST.knockT; s.kvy = h.dy / l * ST.knockPx / ST.knockT; s.knockT = ST.knockT; AU.play('knock', 100); floatText(q.x, q.y - 34, 'PUSH', '#bff3e0');
      FX.burst(q.x, q.y, 16, 130, 0.4, 2, ['#ffffff', '#d6fff2', '#9be8cf'], { drag: 0.86 }); addRing(q.x, q.y, '#d6fff2', 4, 40, 0.3, 2); addRing(q.x, q.y, '#ffffff', 2, 26, 0.4, 1);
    } else if (eff === 'water') {
      s.wet = ST.wet; AU.play('wetSplash', 100); floatText(q.x, q.y - 34, 'WET', '#4cc9ff'); FX.burst(q.x, q.y - 6, 20, 120, 0.55, 2, ['#9be7ff', '#4cc9ff', '#ffffff'], { grav: 170 }); addRing(q.x, q.y, '#4cc9ff', 4, 30, 0.35, 2);
      if (s.burn) { s.burn = null; AU.play('steam', 100); floatText(q.x, q.y - 48, 'DOUSED', '#dfe9f5'); }
    } else if (eff === 'ice') {
      if (cc || s.ccImm > 0) { floatText(q.x, q.y - 34, 'RESIST', '#a6ecff'); return; }
      var fd = s.wet > 0 ? ST.freezeWet : ST.freeze; s.freeze = fd; s.freezeMax = fd; s.wet = 0; s.burn = null; AU.play('freeze', 100); floatText(q.x, q.y - 34, 'FROZEN', '#a6ecff');
      FX.burst(q.x, q.y - 6, 22, 120, 0.5, 2, ['#ffffff', '#bdf1ff', '#a6ecff'], { drag: 0.9 }); addRing(q.x, q.y, '#a6ecff', 4, 32, 0.3, 3);
    } else if (eff === 'dark') {
      var dest = pickTeleportSpot(q, src);
      if (dest) {
        addRing(q.x, q.y, '#9b4dff', 38, 2, 0.45, 3); addRing(q.x, q.y, '#2a0d4a', 26, 2, 0.45, 5); FX.burst(q.x, q.y, 26, 120, 0.5, 3, ['#9b4dff', '#2a0d4a', '#e5b3ff'], { drag: 0.9 });
        q.x = dest.x; q.y = dest.y; s.knockT = 0; q.spawnT = 0;                  // re-materialise: fade in
        addRing(q.x, q.y, '#9b4dff', 2, 40, 0.5, 3); addRing(q.x, q.y, '#e5b3ff', 2, 24, 0.5, 1); FX.burst(q.x, q.y, 26, 130, 0.55, 3, ['#9b4dff', '#e5b3ff', '#ffffff'], { drag: 0.9 });
        AU.play('teleport', 100); floatText(q.x, q.y - 34, 'VOID', '#c58bff');
      }
    } else if (eff === 'slime') {
      s.slow = ST.slow; AU.play('slowGoo', 100); floatText(q.x, q.y - 34, 'SLOWED', '#8bdc3a'); FX.burst(q.x, q.y - 2, 22, 100, 0.6, 3, ['#8bdc3a', '#d9ff8a', '#3b7d1c'], { grav: 140, drag: 0.92 }); addRing(q.x, q.y, '#8bdc3a', 4, 28, 0.35, 3);
    } else if (eff === 'light') {
      s.confuse = ST.confuse; AU.play('confuse', 100); floatText(q.x, q.y - 34, 'CONFUSED?', '#ffe9a3');
      FX.burst(q.x, q.y - 10, 24, 140, 0.5, 2, ['#ffffff', '#ffe9a3', '#fff2b8'], { drag: 0.9 }); addRing(q.x, q.y, '#fff2b8', 4, 36, 0.4, 3); addRing(q.x, q.y, '#ffffff', 2, 22, 0.5, 1);
    }
    pushHud();
  }
  E.hitPlayer = function (q, src, x, y, dmg, effect) { applyHit(q, src, { dmg: dmg == null ? DMG.orb : dmg, effect: effect || null, x: x, y: y, dx: 1, dy: 0 }); };

  function killPlayer(q) {
    q.dead = true; q.deadAt = R.clock; q.vx = q.vy = 0; q.buffs = {}; q.shield = 0; q.ghostCharge = 0; q.weapon = null; q.sprite.alpha = 1; q.sprite.tint = 0xffffff;
    q.st = newStatus();
    AU.play('death'); FX.burst(q.x, q.y, 40, 170, 0.9, 4, [q.accent, '#ff4d6d', '#ffffff'], { drag: 0.93, grav: 60 }); FX.shake(0.014, 320);
    if (!R.endAt) R.endAt = R.clock + 0.14;           // short window so near-simultaneous kills become a draw
    pushHud();
  }
  function finishRound() {
    var alive = players.filter(function (p) { return !p.dead; });
    R.winner = alive.length === 1 ? alive[0].slot : -1; state = 'ending'; R.ending = 1.5;
    if (R.winner >= 0) { match.scores[R.winner]++; match.stats[R.winner].roundsWon++; AU.play('roundWin'); } else AU.play('roundDraw');
    // freeze projectiles
    bullets.forEach(function (b) { b.sprite.destroy(); }); bullets = [];
    players.forEach(function (p) { p.bulletsAlive = 0; });
    pushHud();
  }

  /* ---------------- laser (straight, stops at wall or mage, never bounces) ---------------- */
  function rayEnd(x, y, vx, vy, maxLen, step) {
    var len = 0; while (len < maxLen) { var nx = x + vx * step, ny = y + vy * step; if (circleHits(nx, ny, 1)) break; x = nx; y = ny; len += step; } return { x: x, y: y, len: len };
  }
  function fireLaser(p) {
    var v = aimVec(p), ox = p.x + v[0] * C.BULLET.MUZZLE, oy = p.y + v[1] * C.BULLET.MUZZLE, x = ox, y = oy, len = 0, step = C.LASER.STEP, target = null;
    if (circleHits(ox, oy, 1)) { x = p.x; y = p.y; ox = p.x; oy = p.y; }
    else while (len < C.LASER.MAXLEN && !target) {
      var nx = x + v[0] * step, ny = y + v[1] * step; if (circleHits(nx, ny, 1)) break; x = nx; y = ny; len += step;
      for (var i = 0; i < players.length; i++) { var q = players[i]; if (q !== p && !q.dead && Math.hypot(q.x - x, q.y - y) < C.PLAYER.RADIUS + 2) { target = q; break; } }
    }
    var e = C.ELEMENTS[p.element];
    beams.push({ x1: ox, y1: oy, x2: x, y2: y, len: len, ang: Math.atan2(v[1], v[0]), t: C.LASER.LIFE / 1000, max: C.LASER.LIFE / 1000, el: p.element });
    for (var d = 0; d < len && d < 900; d += 16) FX.add(ox + v[0] * d + (Math.random() - 0.5) * 4, oy + v[1] * d + (Math.random() - 0.5) * 4, -v[1] * (Math.random() - 0.5) * 60, v[0] * (Math.random() - 0.5) * 60, 0.35 + Math.random() * 0.2, 2, Math.random() < 0.5 ? e.core : e.mid, { drag: 0.9 });
    FX.elBurst(p.element, ox, oy, 8, 90); FX.elBurst(p.element, x, y, 16, 130);
    if (target) { var res = defend(target, 'beam'); if (!res) { match.stats[p.slot].laserHits++; applyHit(target, p, { dmg: DMG.laser, x: target.x, y: target.y, el: p.element, dx: v[0], dy: v[1] }); } }
    p.shootT = 220; AU.play('laser'); FX.shake(0.005, 140);
  }

  /* ---------------- power-ups: shuffle bag + pity ---------------- */
  /**
   * Next power-up type. Shuffle bag: every type appears once per cycle, so the same type can never repeat until all others have appeared,
   * and the first of a new cycle is never the last of the old one. Pity: an injured mage (<= 35% HP) gets a Vital Heart within the next draw
   * unless one was dealt in the last 3.  A heart is skipped while everybody is healthy.
   */
  function pickType() {
    var ids = Object.keys(C.POWERUPS), hist = match.history, alive = players.filter(function (p) { return !p.dead; });
    var allFull = alive.every(function (p) { return p.hp >= p.maxHp; }), hurt = alive.some(function (p) { return p.hp <= p.maxHp * C.PITY.HEAL_HP_FRAC; });
    if (hurt && hist.slice(-C.PITY.HEAL_LOOKBACK).indexOf('heal') < 0 && match.lastType !== 'heal') return take('heal');
    for (var guard = 0; guard < 40; guard++) {
      if (!match.bag.length) { match.bag = U.shuffle(ids.slice()); if (match.bag[0] === match.lastType && match.bag.length > 1) { var t = match.bag[0]; match.bag[0] = match.bag[match.bag.length - 1]; match.bag[match.bag.length - 1] = t; } }
      var id = match.bag.shift();
      if (id === 'heal' && allFull) continue;                       // not needed right now: skip it for this cycle
      if (id === match.lastType) { match.bag.push(id); continue; }
      return take(id);
    }
    return take(ids[0]);
  }
  function take(id) { var i = match.bag.indexOf(id); if (i >= 0) match.bag.splice(i, 1); match.lastType = id; match.history.push(id); if (match.history.length > 60) match.history.shift(); return id; }
  E.pickType = function () { return pickType(); };

  function updatePowerups(dt) {
    var f = match.opts.powerups; if (f === 'off') return;
    R.puTimer -= dt * 1000;
    if (R.puTimer <= 0) {
      var iv = C.POWER.INTERVAL[f]; R.puTimer = iv[0] + Math.random() * (iv[1] - iv[0]);
      if (pickups.length < C.POWER.MAX_ON_MAP[f]) spawnPickup();
    }
    for (var i = pickups.length - 1; i >= 0; i--) {
      var q = pickups[i]; q.life -= dt * 1000; q.t += dt; q.age += dt;
      q.sprite.y = Math.round(q.y + Math.sin(q.t * 3.2) * 2);
      q.sprite.alpha = Math.min(1, q.age / 0.25) * (q.life < C.POWER.BLINK ? (Math.floor(q.life / 110) % 2 ? 0.25 : 1) : 1);
      var taken = null;
      for (var k = 0; k < players.length; k++) { var p = players[k]; if (!p.dead && Math.hypot(p.x - q.x, p.y - q.y) < C.POWER.PICKUP_R + 7) { taken = p; break; } }
      if (taken) { applyPowerup(taken, q.type); FX.burst(q.x, q.y, 22, 120, 0.55, 3, [C.POWERUPS[q.type].color, '#ffffff'], { drag: 0.92 }); removePickup(i); continue; }
      if (q.life <= 0) { FX.burst(q.x, q.y, 10, 60, 0.4, 2, [C.POWERUPS[q.type].color], {}); AU.play('expire', 300); removePickup(i); }
    }
  }
  function removePickup(i) { var q = pickups[i]; q.sprite.destroy(); if (q.bmd) q.bmd.destroy(); pickups.splice(i, 1); }
  function spawnPickup(forceType) {
    var type = forceType || pickType(), pos = null;
    for (var tries = 0; tries < 60 && !pos; tries++) {
      var tx = 3 + Math.floor(Math.random() * (map.tilesX - 6)), ty = 3 + Math.floor(Math.random() * (map.tilesY - 6));
      if (solid(tx, ty) || solid(tx + 1, ty) || solid(tx - 1, ty) || solid(tx, ty + 1) || solid(tx, ty - 1)) continue;
      var x = tx * T + T / 2, y = ty * T + T / 2;
      if (players.some(function (p) { return !p.dead && Math.hypot(p.x - x, p.y - y) < 90; })) continue;
      if (pickups.some(function (q) { return Math.hypot(q.x - x, q.y - y) < 80; })) continue;
      pos = { x: x, y: y };
    }
    if (!pos) return;
    var bmd = game.make.bitmapData(12, 12); bmd.ctx.drawImage(A.iconCanvas(type, 1), 0, 0); bmd.dirty = true;
    var sp = game.add.sprite(pos.x, pos.y, bmd, null, L.pickups); sp.anchor.set(0.5); sp.scale.set(2); sp.alpha = 0;
    pickups.push({ type: type, x: pos.x, y: pos.y, life: C.POWER.LIFE, t: Math.random() * 6, age: 0, sprite: sp, bmd: bmd });
    AU.play('spawn'); FX.burst(pos.x, pos.y, 14, 70, 0.5, 2, [C.POWERUPS[type].color, '#fff'], { drag: 0.92 });
  }
  function applyPowerup(p, type) {
    var d = C.POWERUPS[type]; match.stats[p.slot].powerups++;
    if (d.kind === 'instant') { var before = p.hp; p.hp = Math.min(p.maxHp, p.hp + DMG.heal); floatText(p.x, p.y - 20, '+' + (p.hp - before), '#5ee6a8'); AU.play('heal'); }
    else if (d.kind === 'buff') {
      p.buffs[type] = d.dur; if (type === 'ghost') p.ghostCharge = C.GHOST.CHARGES;
      AU.play({ speed: 'speed', bigball: 'big', triple: 'triple', ghost: 'ghost', rapid: 'rapid' }[type] || 'pickup');
    } else if (d.kind === 'charge') { p.shield = d.charges; AU.play('shield'); }
    else { p.weapon = { type: type, charges: d.charges }; AU.play('weaponGet'); }
    FX.burst(p.x, p.y, 16, 90, 0.5, 3, [d.color, '#ffffff'], { drag: 0.93 });
    if (E.hooks.onToast) E.hooks.onToast(p.slot, d.name, d.color, type);
    pushHud();
  }
  function drawPickupRings() {
    L.decor.clear();
    pickups.forEach(function (q) {
      var col = U.hexNum(C.POWERUPS[q.type].color), t = q.t, r = 12 + Math.sin(t * 4) * 1.5;
      L.decor.beginFill(col, 0.12); L.decor.drawCircle(q.x, q.y + 1, r * 2.2); L.decor.endFill();
      L.decor.lineStyle(1, col, 0.55 + 0.25 * Math.sin(t * 4)); L.decor.drawCircle(q.x, q.y + 1, r * 2); L.decor.lineStyle(0);
      var frac = q.life / C.POWER.LIFE; // life arc
      L.decor.lineStyle(2, col, 0.9); L.decor.arc(q.x, q.y + 1, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac, false); L.decor.lineStyle(0);
    });
  }

  /* ---------------- bot ---------------- */
  var botMem = { until: 0, dx: 0, dy: 0, path: null, pathT: 0, fireAt: 0 };
  function botThink(p) {
    var out = { dx: 0, dy: 0, fire: false, edge: false }; if (!p || p.dead || state !== 'playing') return out;
    var foe = players[0]; if (!foe || foe.dead) return out; var now = R.clock;
    var ex = foe.x - p.x, ey = foe.y - p.y, dist = Math.hypot(ex, ey), los = E.los(p.x, p.y, foe.x, foe.y);
    if (now < botMem.until) { out.dx = botMem.dx; out.dy = botMem.dy; }
    else {
      botMem.until = now + 0.12 + Math.random() * 0.1;
      var dx = 0, dy = 0;
      // dodge nearby enemy bullets
      var threat = bullets.find(function (b) { return b.owner !== p && Math.hypot(b.x - p.x, b.y - p.y) < 90 && ((b.x - p.x) * b.vx + (b.y - p.y) * b.vy) < 0; });
      if (threat) { var px = -threat.vy, py = threat.vx, sgn = Math.random() < 0.5 ? 1 : -1; dx = Math.sign(Math.round(px * sgn / 100)); dy = Math.sign(Math.round(py * sgn / 100)); }
      else if (los && dist < 520) {
        var ax = Math.abs(ex), ay = Math.abs(ey);
        if (ay < 0.4 * ax) { dx = Math.sign(ex); dy = Math.abs(ey) > 8 ? Math.sign(ey) : 0; }       // roughly horizontal: close in, keep aligned
        else if (ax < 0.4 * ay) { dy = Math.sign(ey); dx = Math.abs(ex) > 8 ? Math.sign(ex) : 0; }
        else if (Math.abs(ax - ay) < 0.35 * Math.max(ax, ay)) { dx = Math.sign(ex); dy = Math.sign(ey); }   // diagonal aligned
        else { if (ax > ay) dy = Math.sign(ey); else dx = Math.sign(ex); }                         // misaligned: step to align
        var fv = DIRS[p.face], fl2 = Math.hypot(fv[0], fv[1]), fcos = (fv[0] * ex + fv[1] * ey) / (fl2 * dist);
        if (fcos > 0.93) { if (dist < 260) { dx = 0; dy = 0; } else { dx = fv[0]; dy = fv[1]; } }   // already facing the enemy: stand and shoot
        else if (dist < 70) { dx = -dx; dy = -dy; }
      } else {
        // chase along tile path
        var path = botPath(p, foe);
        if (path && path.length > 1) {              // path may be a few frames old: aim at the node AFTER the one nearest to the bot
          var bi = 0, bd = 1e9; path.forEach(function (n, k) { var d = Math.hypot(n.x * T + T / 2 - p.x, n.y * T + T / 2 - p.y); if (d < bd) { bd = d; bi = k; } });
          var tn = path[Math.min(bi + 1, path.length - 1)], nx = tn.x * T + T / 2 - p.x, ny = tn.y * T + T / 2 - p.y; dx = Math.abs(nx) > 5 ? Math.sign(nx) : 0; dy = Math.abs(ny) > 5 ? Math.sign(ny) : 0;
        }
      }
      if (botMem.last && Math.hypot(p.x - botMem.last[0], p.y - botMem.last[1]) < 3 && (dx || dy)) { // wedged against a wall: slide sideways for a moment
        var sd = Math.random() < 0.5 ? 1 : -1; var tx = -dy * sd, ty = dx * sd; dx = tx; dy = ty; botMem.until = now + 0.35;
      }
      if (!dx && !dy) { botMem.idle = (botMem.idle || 0) + 1; if (botMem.idle > 8) { var rd = U.pick(Object.keys(DIRS)); dx = DIRS[rd][0]; dy = DIRS[rd][1]; botMem.idle = 0; botMem.until = now + 0.3; } } else botMem.idle = 0;   // never stand still for long
      botMem.last = [p.x, p.y];
      botMem.dx = dx; botMem.dy = dy; out.dx = dx; out.dy = dy;
    }
    // fire when facing the enemy with a clear line
    if (los && dist < 640) {
      var f = DIRS[p.face], fl = Math.hypot(f[0], f[1]), cos = (f[0] * ex + f[1] * ey) / (fl * dist);
      if (cos > 0.93 && now > botMem.fireAt) { out.edge = true; out.fire = true; botMem.fireAt = now + 0.45 + Math.random() * 0.5; }
    }
    return out;
  }
  function roomy(x, y) { for (var j = -1; j <= 1; j++) for (var i = -1; i <= 1; i++) if (solid(x + i, y + j)) return false; return true; }
  function botPath(p, foe, relaxed) {
    var now = R.clock; if (!relaxed && botMem.path && now - botMem.pathT < 0.35) return botMem.path; botMem.pathT = now; var strict = !relaxed;
    var sx = Math.floor(p.x / T), sy = Math.floor(p.y / T), gx = Math.floor(foe.x / T), gy = Math.floor(foe.y / T), Wt = map.tilesX, prev = new Int32Array(Wt * map.tilesY).fill(-2), q = [sy * Wt + sx]; prev[q[0]] = -1;
    for (var h = 0; h < q.length; h++) {
      var c = q[h], cx = c % Wt, cy = (c / Wt) | 0; if (cx === gx && cy === gy) break;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var nx = cx + d[0], ny = cy + d[1]; if (solid(nx, ny) || prev[ny * Wt + nx] !== -2 || (strict && !roomy(nx, ny) && !(nx === gx && ny === gy))) return; prev[ny * Wt + nx] = c; q.push(ny * Wt + nx); });
    }
    var path = [], c2 = gy * Wt + gx; if (prev[c2] === -2) { if (strict) { botMem.strictFail = true; return botPath(p, foe, true); } return (botMem.path = null); }
    while (c2 !== -1) { path.push({ x: c2 % Wt, y: (c2 / Wt) | 0 }); c2 = prev[c2]; } path.reverse(); return (botMem.path = path);
  }

  /* ---------------- HUD snapshot ---------------- */
  function pushHud() { if (E.hooks.onHud) E.hooks.onHud(E.getHud()); }
  E.getHud = function () {
    return { round: match ? match.round : 0, target: match ? match.opts.rounds : 0, scores: match ? match.scores.slice() : [0, 0], theme: R ? R.theme : '', style: R ? R.style : '',
      players: players.map(function (p) {
        var w = p.weapon, st = p.st;
        return { name: p.name, hp: p.hp, maxHp: p.maxHp, shield: p.shield, ghostCharge: p.ghostCharge, dead: p.dead, accent: p.accent, element: p.element,
          weapon: w ? { type: w.type, charges: w.charges, cd: w.type === 'laser' ? Math.min(1, (R.clock * 1000 - p.lastWeapon) / C.LASER.COOLDOWN) : 1 } : null,
          status: { burn: st.burn ? st.burn.t : 0, stun: st.stun, wet: st.wet, freeze: st.freeze, slow: st.slow, confuse: st.confuse },
          ammo: { max: p.buffs.rapid > 0 ? C.BULLET.MAX_RAPID : C.BULLET.MAX, used: p.bulletsAlive },
          buffs: Object.keys(p.buffs).map(function (id) { return { id: id, remain: p.buffs[id], total: C.POWERUPS[id].dur }; }) };
      }) };
  };
  E.getMatch = function () { return match; };

  /* ---------------- per-frame ---------------- */
  function animate(p, dt) {
    var key, t = p.animT, s = p.st;
    if (p.dead) { var dtm = (R.clock - p.deadAt) * 1000; key = dtm < 150 ? 'dead1' : (dtm < 300 ? 'dead2' : 'dead3'); }
    else if (s.freeze > 0) key = 'idle1';                                        // frozen solid: no animation
    else if (p.shootT > 0) key = 'shoot' + baseDir(p.face);
    else if (p.moving) key = 'run' + baseDir(p.face) + (1 + Math.floor(t / 110) % 4);
    else key = 'idle' + (1 + Math.floor(t / 450) % 2);
    if (key !== p.frameKey) { p.frameKey = key; p.sprite.loadTexture(p.tex[key]); }
    var sx = p.x, sy = p.y;
    if (!p.dead) {
      if (s.wet > 0) sx += Math.round(Math.sin(t / 30));                       // shivering
      if (s.stun > 0) { sx += Math.round((Math.random() - 0.5) * 3); sy += Math.round((Math.random() - 0.5) * 2); }
      if (s.confuse > 0) sx += Math.round(Math.sin(t / 110) * 2);               // dizzy sway
    }
    p.sprite.x = Math.round(sx); p.sprite.y = Math.round(sy);
    p.spawnT += dt; var a = Math.min(1, p.spawnT / 0.4), tint = 0xffffff;
    if (!p.dead) {
      if (s.wet > 0) tint = 0x9ccfff;
      if (s.burn) tint = Math.floor(t / 90) % 2 ? 0xffb070 : 0xff8a5a;
      if (s.stun > 0) tint = Math.floor(t / 70) % 2 ? 0xfff7a0 : 0xffffff;
      if (s.slow > 0) tint = 0xc8ff9a;
      if (s.confuse > 0) tint = Math.floor(t / 160) % 2 ? 0xfff2b8 : 0xffffff;
      if (s.freeze > 0) tint = 0x9ee8ff;
    }
    var sq = (!p.dead && s.slow > 0) ? 0.07 * Math.sin(t / 140) : 0; p.sprite.scale.set(C.SCALE * (1 + sq), C.SCALE * (1 - sq));   // slime squish
    if (p.flashT > 0) { p.flashT -= dt * 1000; tint = 0xff8a8a; }
    if (!p.dead && (p.buffs.ghost > 0 || p.ghostExit > 0)) { a = 0.55; if (p.buffs.ghost > 0 && p.buffs.ghost < 3000 && Math.floor(p.buffs.ghost / 120) % 2) a = 0.9; tint = tint === 0xffffff ? 0xcfe8ff : tint; }
    p.sprite.alpha = a; p.sprite.tint = tint;
  }
  function drawOverlays() {
    L.shadow.clear(); L.overlay.clear(); var t = game.time.now / 1000;
    players.forEach(function (p) {
      if (!p.dead || R.clock - p.deadAt < 3) {
        L.shadow.beginFill(0x000000, p.dead ? 0.25 : 0.32); L.shadow.drawEllipse(Math.round(p.x), Math.round(p.y + 9), 22, 8); L.shadow.endFill();
        if (!p.dead && p.st.slow > 0) { L.shadow.beginFill(0x8bdc3a, 0.32); L.shadow.drawEllipse(Math.round(p.x), Math.round(p.y + 10), 28 + Math.sin(t * 4) * 2, 9); L.shadow.endFill(); }
        if (!p.dead && p.st.wet > 0) { L.shadow.beginFill(0x4cc9ff, 0.28); L.shadow.drawEllipse(Math.round(p.x), Math.round(p.y + 10), 30 + Math.sin(t * 5) * 2, 10); L.shadow.endFill(); }
      }
      if (p.dead) return;
      if (p.shield > 0) {                                                      // Mirror Aegis: ring + one dot per remaining reflect
        var rr = 17 + Math.sin(t * 6) * 1; L.overlay.lineStyle(2, 0x5ee6a8, 0.75); L.overlay.drawCircle(p.x, p.y, rr * 2); L.overlay.lineStyle(1, 0xffffff, 0.4); L.overlay.drawCircle(p.x, p.y, rr * 2 - 5); L.overlay.lineStyle(0);
        for (var c = 0; c < p.shield; c++) { var an = t * 2.4 + c * 2.094; L.overlay.beginFill(0xbfffe6, 0.95); L.overlay.drawRect(Math.round(p.x + Math.cos(an) * rr - 1), Math.round(p.y + Math.sin(an) * rr - 1), 3, 3); L.overlay.endFill(); }
      }
      if (p.ghostCharge > 0 && p.buffs.ghost > 0) { L.overlay.lineStyle(1, 0x9ad7ff, 0.55 + 0.25 * Math.sin(t * 8)); L.overlay.drawCircle(p.x, p.y, 30); L.overlay.lineStyle(0); }
      if (p.st.stun > 0) for (var k = 0; k < 3; k++) { var ang = t * 7 + k * 2.094, sx = p.x + Math.cos(ang) * 11, sy = p.y - 21 + Math.sin(ang) * 3.5; L.overlay.beginFill(0xffe94d, 1); L.overlay.drawRect(Math.round(sx) - 1, Math.round(sy) - 3, 2, 6); L.overlay.drawRect(Math.round(sx) - 3, Math.round(sy) - 1, 6, 2); L.overlay.endFill(); }
      if (p.st.stun > 0) for (var za = 0; za < 2; za++) {                      // lightning arcs crawling over the body
        var zx = p.x + (Math.random() - 0.5) * 24, zy = p.y - 14; L.overlay.lineStyle(2, za ? 0xffffff : 0xffe94d, 0.9); L.overlay.moveTo(zx, zy);
        for (var zs = 0; zs < 4; zs++) { zx += (Math.random() - 0.5) * 12; zy += 7 + Math.random() * 3; L.overlay.lineTo(zx, zy); } L.overlay.lineStyle(0);
      }
      if (p.st.confuse > 0) for (var cl = 0; cl < 5; cl++) {                   // dizzy lights circling the head
        var ca = t * 5 + cl * 1.257, cx2 = p.x + Math.cos(ca) * 13, cy2 = p.y - 20 + Math.sin(ca) * 4; L.overlay.beginFill(cl % 2 ? 0xffe9a3 : 0xffffff, 0.95); L.overlay.drawRect(Math.round(cx2) - 1, Math.round(cy2) - 1, 3, 3); L.overlay.endFill();
        L.overlay.beginFill(0xfff2b8, 0.18); L.overlay.drawCircle(cx2, cy2, 6); L.overlay.endFill();
      }
      if (p.st.freeze > 0) {                                                  // ice block
        var fk = Math.min(1, p.st.freeze / 0.3); L.overlay.beginFill(0xa6ecff, 0.38 * fk); L.overlay.drawRect(Math.round(p.x) - 14, Math.round(p.y) - 24, 28, 38); L.overlay.endFill();
        L.overlay.beginFill(0xffffff, 0.22 * fk); L.overlay.drawRect(Math.round(p.x) - 12, Math.round(p.y) - 22, 6, 34); L.overlay.endFill();
        L.overlay.lineStyle(2, 0xdff9ff, 0.9 * fk); L.overlay.drawRect(Math.round(p.x) - 14, Math.round(p.y) - 24, 28, 38);
        L.overlay.lineStyle(1, 0xffffff, 0.8 * fk); L.overlay.moveTo(p.x - 4, p.y - 24); L.overlay.lineTo(p.x + 2, p.y - 12); L.overlay.lineTo(p.x - 3, p.y - 4); L.overlay.moveTo(p.x + 8, p.y + 14); L.overlay.lineTo(p.x + 3, p.y + 4); L.overlay.lineStyle(0);
      }
      if (p.weapon && p.weapon.type === 'laser') {                           // aim line: the beam is straight, so we can show exactly where it will end
        var v = aimVec(p), e0 = C.ELEMENTS[p.element], ox = p.x + v[0] * 22, oy = p.y + v[1] * 22, end = rayEnd(ox, oy, v[0], v[1], 700, 6), pr = Math.min(1, (R.clock * 1000 - p.lastWeapon) / C.LASER.COOLDOWN);
        L.overlay.lineStyle(1, U.hexNum(e0.mid), 0.12 + 0.2 * pr); L.overlay.moveTo(ox, oy); L.overlay.lineTo(end.x, end.y); L.overlay.lineStyle(0);
        if (pr >= 1) { L.overlay.lineStyle(1, U.hexNum(e0.core), 0.7); L.overlay.drawCircle(end.x, end.y, 6 + Math.sin(t * 8) * 1.5); L.overlay.lineStyle(0); }
      }
      if (p.weapon && C.POWERUPS[p.weapon.type].element) {                    // loaded element orb: small orb floating above the head
        var ee = C.ELEMENTS[p.weapon.type], bob = Math.sin(t * 5) * 2; L.overlay.beginFill(U.hexNum(ee.glow), 0.35); L.overlay.drawCircle(p.x, p.y - 30 + bob, 12); L.overlay.endFill(); L.overlay.beginFill(U.hexNum(ee.mid), 1); L.overlay.drawCircle(p.x, p.y - 30 + bob, 6); L.overlay.endFill(); L.overlay.beginFill(U.hexNum(ee.core), 1); L.overlay.drawCircle(p.x - 1, p.y - 31 + bob, 2); L.overlay.endFill();
      }
      if (p.bulletsAlive > 0 && !p.weapon) {                                  // ammo dots under the mage: filled = ready, dim = in flight
        var mx = p.buffs.rapid > 0 ? C.BULLET.MAX_RAPID : C.BULLET.MAX, e1 = C.ELEMENTS[p.element], x0 = p.x - (mx * 3 - 1) / 2;
        for (var j = 0; j < mx; j++) { var ready = j < mx - p.bulletsAlive; L.overlay.beginFill(U.hexNum(ready ? e1.mid : e1.dark), ready ? 0.9 : 0.3); L.overlay.drawRect(Math.round(x0 + j * 3), Math.round(p.y + 20), 2, 2); L.overlay.endFill(); }
      }
    });
    bullets.forEach(function (b) { if (b.emp) { var e = C.ELEMENTS[b.el]; L.overlay.beginFill(U.hexNum(e.glow), 0.22 + 0.08 * Math.sin(t * 20)); L.overlay.drawCircle(b.x, b.y, 15); L.overlay.endFill(); } });
    beams.forEach(function (b) {
      var k = b.t / b.max; if (k <= 0) return;
      var e = C.ELEMENTS[b.el], glow = U.hexNum(e.glow), mid = U.hexNum(e.mid), core = U.hexNum(e.core), dark = U.hexNum(e.dark), w = (0.3 + 0.7 * k) * (1 + 0.07 * Math.sin(t * 70));
      var pts = [[b.x1, b.y1], [b.x2, b.y2]], nx = -Math.sin(b.ang), ny = Math.cos(b.ang);
      if (b.el === 'lightning' && b.len > 24) { pts = [[b.x1, b.y1]]; var n = Math.floor(b.len / 12); for (var i = 1; i < n; i++) { var f = i / n, off = (Math.random() - 0.5) * 10; pts.push([b.x1 + (b.x2 - b.x1) * f + nx * off, b.y1 + (b.y2 - b.y1) * f + ny * off]); } pts.push([b.x2, b.y2]); }
      [[26, dark, 0.10], [18, glow, 0.14], [11, glow, 0.24], [6.5, mid, 0.6], [3, core, 0.95]].forEach(function (L2) {
        L.overlay.lineStyle(L2[0] * w, L2[1], L2[2] * Math.min(1, k * 1.4)); L.overlay.moveTo(pts[0][0], pts[0][1]); for (var j = 1; j < pts.length; j++) L.overlay.lineTo(pts[j][0], pts[j][1]);
      });
      L.overlay.lineStyle(0);
      var ux = Math.cos(b.ang), uy = Math.sin(b.ang);
      for (var d = (t * 520) % 30; d < b.len; d += 30) { L.overlay.beginFill(core, 0.9 * k); L.overlay.drawRect(Math.round(b.x1 + ux * d - 2), Math.round(b.y1 + uy * d - 2), 4, 4); L.overlay.endFill(); }
      L.overlay.beginFill(glow, 0.45 * k); L.overlay.drawCircle(b.x1, b.y1, 8 + 14 * k); L.overlay.endFill(); L.overlay.beginFill(core, 0.8 * k); L.overlay.drawCircle(b.x1, b.y1, 4 + 4 * k); L.overlay.endFill();
      L.overlay.beginFill(glow, 0.4 * k); L.overlay.drawCircle(b.x2, b.y2, 8 + 12 * k); L.overlay.endFill(); L.overlay.lineStyle(2, core, k); L.overlay.drawCircle(b.x2, b.y2, 6 + (1 - k) * 40); L.overlay.lineStyle(0);
    });
    rings.forEach(function (r) { var k = r.t / r.max; if (k <= 0) return; var rr = r.r0 + (r.r1 - r.r0) * (1 - k); L.overlay.lineStyle(r.w, r.color, Math.min(1, k * 1.5)); L.overlay.drawCircle(r.x, r.y, rr * 2); L.overlay.lineStyle(0); });
    torchGlows.forEach(function (g, i) {
      var fl = 0.55 + 0.25 * Math.sin(t * 9 + g.ph) + 0.12 * Math.sin(t * 23 + g.ph * 2); g.alpha = 0.34 * fl; g.scale.set(0.9 + 0.08 * fl);
      var tc = torches[i], h = 3 + Math.round(1.5 * Math.sin(t * 12 + g.ph));
      L.overlay.beginFill(0xff7a1a, 1); L.overlay.drawRect(tc.x - 2, tc.y - h, 4, h + 1); L.overlay.endFill();
      L.overlay.beginFill(0xffd45a, 1); L.overlay.drawRect(tc.x - 1, tc.y - h + 1, 2, h - 1); L.overlay.endFill();
    });
  }

  E.perf = { frames: 0, ms: 0, roundMs: 0 };
  function update() { var t0 = performance.now(); step(); E.perf.ms += performance.now() - t0; E.perf.frames++; }
  function step() {
    if (!ready || state === 'menu' || state === 'boot') return;
    var dt = Math.min(game.time.elapsedMS / 1000, 0.05);
    if (settings.showFps) { fpsEl = fpsEl || document.getElementById('fps'); if (fpsEl) fpsEl.textContent = Math.round(1000 / Math.max(1, game.time.elapsedMS)) + ' fps'; }
    if (paused) return;
    if (state === 'countdown') {
      R.countdown -= dt; var n = Math.ceil(R.countdown);
      if (n !== R.lastTick && n >= 1 && n <= 3) { R.lastTick = n; AU.play('tick'); if (E.hooks.onCountdown) E.hooks.onCountdown(n); }
      if (R.countdown <= 0) { state = 'playing'; AU.play('go'); if (E.hooks.onCountdown) E.hooks.onCountdown(0); IN.clearEdges(); }
      players.forEach(function (p) { p.animT += dt * 1000; animate(p, dt); });
      FX.update(dt); FX.draw(); drawOverlays(); return;
    }
    if (state === 'playing') {
      R.clock += dt;
      players.forEach(function (p) { updatePlayer(p, dt); });
      updateBullets(dt); updatePowerups(dt);
      beams.forEach(function (b) { b.t -= dt; }); beams = beams.filter(function (b) { return b.t > 0; });
      rings.forEach(function (r) { r.t -= dt; }); rings = rings.filter(function (r) { return r.t > 0; });
      if (R.endAt && R.clock >= R.endAt) finishRound();
      hudTimer -= dt; if (hudTimer <= 0) { hudTimer = 0.1; pushHud(); }
    } else if (state === 'ending') {
      R.clock += dt; R.ending -= dt; rings.forEach(function (r) { r.t -= dt; }); rings = rings.filter(function (r) { return r.t > 0; }); beams.forEach(function (b) { b.t -= dt; }); beams = beams.filter(function (b) { return b.t > 0; });
      if (R.ending <= 0) { state = 'roundend'; roundEnded(); }
    }
    players.forEach(function (p) { animate(p, dt); });
    drawPickupRings(); drawOverlays(); FX.update(dt); FX.draw();
  }

  function roundEnded() {
    var o = match.opts, win = R.winner, over = win >= 0 && match.scores[win] >= o.rounds;
    if (over) { match.over = true; AU.play('matchWin'); if (E.hooks.onMatchEnd) E.hooks.onMatchEnd({ winner: win, scores: match.scores.slice(), stats: match.stats, ms: Date.now() - match.startedAt, rounds: match.round, profiles: match.profiles }); }
    else if (E.hooks.onRoundEnd) E.hooks.onRoundEnd({ winner: win, scores: match.scores.slice(), round: match.round, profiles: match.profiles, target: o.rounds });
  }

  /* ---------------- test/debug access ---------------- */
  E.debug = function () { return { beams: beams, botMem: botMem, players: players, bullets: bullets, pickups: pickups, map: map, R: R, match: match, W: W, H: H, game: game, boxHits: boxHits, circleHits: circleHits, spawnPickup: spawnPickup, applyPowerup: applyPowerup, hitPlayer: E.hitPlayer, fireLaser: fireLaser, pickType: pickType }; };
})(window);
