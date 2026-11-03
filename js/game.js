/*
 * Game engine (Phaser CE renders; all gameplay runs on our own tile-grid physics).
 * Why not Arcade physics: tile sprites + Arcade overlap rules caused the self-hit bug and ~700 collidable sprites per map.
 * Here: solid = "not floor" in map.grid. Players = AABB vs grid. Bullets = circle vs grid with axis reflection.
 */
(function (root) {
  var MD = root.MD, U = MD.util, C = MD.cfg, A = MD.art, FX = MD.fx, AU = MD.audio, IN = MD.input;
  var T = C.TILE, E = MD.engine = {};
  var game, L = {}, ready = false;
  var map = null, W = 0, H = 0, mapImage = null, torchGlows = [], torches = [];
  var match = null, R = null;                // match settings/stats; current round
  var players = [], bullets = [], pickups = [], beams = [], texs = [null, null];
  var state = 'boot', paused = false, hudTimer = 0, fpsEl = null;
  E.hooks = {}; E.hudPx = 64; E.state = function () { return state; };
  var settings = C.DEFAULT_SETTINGS, lastStyle = null, lastTheme = null;

  /* ---------------- boot ---------------- */
  var texBullet = null;
  E.boot = function (onProgress, onReady) {
    A.loadSources(function () {
      game = new Phaser.Game({ width: 1024, height: 576, renderer: Phaser.CANVAS, parent: 'arena', antialias: false, transparent: false, enableDebug: false,
        state: {
          create: function () {
            game.scale.scaleMode = Phaser.ScaleManager.SHOW_ALL; game.scale.pageAlignHorizontally = true; game.scale.pageAlignVertically = true;
            game.renderer.renderSession.roundPixels = true; game.stage.backgroundColor = '#120a14';
            game.stage.disableVisibilityChange = false;
            game.onPause.add(function () { if (state === 'playing' || state === 'countdown') E.pause(true); });
            texBullet = game.make.bitmapData(8, 8); texBullet.ctx.drawImage(A.src.bullet, 0, 0); texBullet.dirty = true;
            L.map = game.add.group(); L.decor = game.add.graphics(0, 0); L.shadow = game.add.graphics(0, 0); L.players = game.add.group();
            L.bullets = game.add.group(); L.pickups = game.add.group(); L.beam = game.add.graphics(0, 0); L.torchGlow = game.add.group();
            L.overlay = game.add.graphics(0, 0); L.fx = game.add.graphics(0, 0); L.amb = game.add.graphics(0, 0);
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
    var base = { small: 48, medium: 64, large: 80 }[size] || 64, vw = root.innerWidth, vh = root.innerHeight;
    if (vw < 760) base = Math.min(base, 56);
    var tx = base, ty = Math.round(tx / (vw / vh));
    ty = U.clamp(ty, 28, 60); tx -= tx % 2; ty -= ty % 2;
    var scale = Math.min(vw / (tx * T), vh / (ty * T));
    return { tx: tx, ty: ty, top: U.clamp(Math.ceil(E.hudPx / (scale * T)) + 1, 3, 7) };
  }

  /* ---------------- match / round flow ---------------- */
  E.startMatch = function (opts, profiles) {
    E.setProfiles(profiles);
    match = { opts: opts, profiles: profiles, scores: [0, 0], round: 0, stats: [mkStats(), mkStats()], startedAt: Date.now(), over: false };
    lastStyle = lastTheme = null; E.newRound();
  };
  function mkStats() { return { shots: 0, hits: 0, selfHits: 0, powerups: 0, roundsWon: 0, laserHits: 0 }; }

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
    players.forEach(function (p) { if (p.sprite) p.sprite.destroy(); }); players = [];
    bullets.forEach(function (b) { b.sprite.destroy(); }); bullets = [];
    pickups.forEach(function (p) { p.sprite.destroy(); if (p.bmd) p.bmd.destroy(); }); pickups = []; beams = [];
    torchGlows.forEach(function (g) { g.destroy(); if (g._bmd) g._bmd.destroy(); }); torchGlows = [];
    if (mapImage) { mapImage.destroy(); if (mapImage._bmd) mapImage._bmd.destroy(); mapImage = null; }
    L.beam.clear(); L.overlay.clear(); L.shadow.clear(); L.decor.clear(); L.fx.clear(); L.amb.clear();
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
    var prof = match.profiles[slot], p = {
      slot: slot, name: prof.name, x: sp.tx * T + T / 2, y: sp.ty * T + T / 2, vx: 0, vy: 0, face: slot === 0 ? 'right' : 'left', hp: match.opts.hp, maxHp: match.opts.hp,
      buffs: {}, shield: false, dead: false, deadAt: 0, lastFire: -999, lastLaser: -999, anim: 0, animT: 0, shootT: 0, flashT: 0, frameKey: null, tex: texs[slot],
      ghostExit: 0, trailT: 0, accent: prof.accent, moving: false, bulletsAlive: 0, spawnT: 0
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

  function movePlayer(p, dt) {
    var ghost = p.buffs.ghost > 0 || p.ghostExit > 0, B = C.PLAYER.BOX, dx = p.vx * dt, dy = p.vy * dt;
    if (ghost) { p.x = U.clamp(p.x + dx, 12, W - 12); p.y = U.clamp(p.y + dy, 12, H - 12); return; }
    if (dx) { p.x += dx; if (boxHits(p.x, p.y, B)) { p.x = dx > 0 ? Math.floor((p.x + B) / T) * T - B - 0.01 : Math.ceil((p.x - B) / T) * T + B + 0.01; } }
    if (dy) { p.y += dy; if (boxHits(p.x, p.y, B)) { p.y = dy > 0 ? Math.floor((p.y + B) / T) * T - B - 0.01 : Math.ceil((p.y + B * -1) / T) * T + B + 0.01; } }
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

  function updatePlayer(p, dt) {
    if (p.dead) return;
    var inp = IN.read(p.slot), speed = C.PLAYER.SPEED * (p.buffs.speed > 0 ? C.PLAYER.SPEED_BOOST : 1), dx = inp.dx, dy = inp.dy;
    p.moving = !!(dx || dy);
    if (p.moving) { var k = (dx && dy) ? 0.7071 : 1; p.vx = dx * speed * k; p.vy = dy * speed * k; p.face = dirName(dx, dy); } else { p.vx = p.vy = 0; }
    movePlayer(p, dt);
    // buffs
    Object.keys(p.buffs).forEach(function (id) {
      p.buffs[id] -= dt * 1000;
      if (p.buffs[id] <= 0) { delete p.buffs[id]; if (id === 'shield') p.shield = false; if (id === 'ghost' && inWall(p)) { p.ghostExit = 2500; } AU.play('expire', 200); if (E.hooks.onBuffEnd) E.hooks.onBuffEnd(p.slot, id); }
    });
    if (p.ghostExit > 0) {
      if (!p.buffs.ghost) { p.ghostExit -= dt * 1000; if (!inWall(p)) p.ghostExit = 0; else if (p.ghostExit <= 0) { var f = nearestFree(p.x, p.y); FX.burst(p.x, p.y, 14, 80, 0.5, 3, ['#9ad7ff', '#fff']); p.x = f.x; p.y = f.y; FX.burst(p.x, p.y, 14, 80, 0.5, 3, ['#9ad7ff', '#fff']); } }
    }
    if (p.buffs.speed > 0 && p.moving) { p.trailT -= dt; if (p.trailT <= 0) { p.trailT = 0.04; FX.add(p.x + (Math.random() - 0.5) * 8, p.y + 6, 0, -10, 0.35, 3, '#ffd24a', {}); } }
    // fire
    var rapid = p.buffs.rapid > 0, laser = p.buffs.laser > 0, want = inp.fireEdge || (rapid && inp.fire);
    if (want && !(p.buffs.ghost > 0 && inWall(p))) {
      var clock = R.clock * 1000;
      if (laser) { if (clock - p.lastLaser >= C.LASER.COOLDOWN) { p.lastLaser = clock; fireLaser(p); } }
      else if (clock - p.lastFire >= (rapid ? C.BULLET.COOLDOWN_RAPID : C.BULLET.COOLDOWN) && p.bulletsAlive < (rapid ? C.BULLET.MAX_RAPID : C.BULLET.MAX)) { p.lastFire = clock; fireBullets(p); }
    }
    // animation
    p.animT += dt * 1000;
    if (p.shootT > 0) p.shootT -= dt * 1000;
  }

  function aimVec(p) { var d = DIRS[p.face], l = Math.hypot(d[0], d[1]); return [d[0] / l, d[1] / l]; }
  function fireBullets(p) {
    var v = aimVec(p), base = Math.atan2(v[1], v[0]), angles = p.buffs.triple > 0 ? [-C.BULLET.SPREAD_DEG, 0, C.BULLET.SPREAD_DEG] : [0];
    angles.forEach(function (a) { if (p.bulletsAlive < (p.buffs.rapid > 0 ? C.BULLET.MAX_RAPID : C.BULLET.MAX)) spawnBullet(p, base + a * Math.PI / 180); });
    p.shootT = 160; match.stats[p.slot].shots++;
    AU.sample('gun', 0.5);
    FX.burst(p.x + v[0] * C.BULLET.MUZZLE, p.y + v[1] * C.BULLET.MUZZLE, 5, 70, 0.2, 2, [p.accent, '#ffffff'], { drag: 0.9 });
  }
  function spawnBullet(p, ang) {
    var big = p.buffs.bigball > 0, r = big ? C.BULLET.R_BIG : C.BULLET.R, cx = Math.cos(ang), cy = Math.sin(ang);
    var x = p.x + cx * C.BULLET.MUZZLE, y = p.y + cy * C.BULLET.MUZZLE;
    if (circleHits(x, y, r)) { x = p.x; y = p.y; }       // shooter stands at a wall: start at centre, it bounces right away
    var sp = game.add.sprite(x, y, texBullet, null, L.bullets); sp.anchor.set(0.5); sp.scale.set(big ? 2.2 : 1.2); sp.tint = U.hexNum(p.accent);
    bullets.push({ x: x, y: y, vx: cx * C.BULLET.SPEED, vy: cy * C.BULLET.SPEED, r: r, owner: p, born: R.clock, grace: R.clock + C.BULLET.GRACE / 1000, sprite: sp, trailT: 0, bounces: 0 });
    p.bulletsAlive++;
  }

  /* ---------------- bullets ---------------- */
  var lastBounceSnd = 0;
  function bounceFx(b, nx, ny) {
    FX.sparks(b.x, b.y, nx, ny, b.owner.accent); b.bounces++;
    AU.sample('bounce', 0.35, 70);
  }
  function moveBullet(b, mx, my) {
    var nx = b.x + mx, ny = b.y + my, rx = false, ry = false;
    if (circleHits(nx, b.y, b.r)) { b.vx = -b.vx; rx = true; nx = b.x; }
    if (circleHits(nx, ny, b.r)) {
      if (circleHits(nx, b.y, b.r) === false && circleHits(b.x, ny, b.r) === false && !rx) { b.vx = -b.vx; b.vy = -b.vy; rx = ry = true; ny = b.y; nx = b.x; }
      else { b.vy = -b.vy; ry = true; ny = b.y; }
    }
    if (rx) bounceFx(b, -Math.sign(mx || 1), 0); if (ry) bounceFx(b, 0, -Math.sign(my || 1));
    b.x = nx; b.y = ny;
  }
  function updateBullets(dt) {
    for (var i = bullets.length - 1; i >= 0; i--) {
      var b = bullets[i], sp = Math.hypot(b.vx, b.vy), n = Math.max(1, Math.ceil(sp * dt / 3)), h = dt / n, dead = false;
      for (var s = 0; s < n && !dead; s++) {
        moveBullet(b, b.vx * h, b.vy * h);
        for (var k = 0; k < players.length; k++) {
          var q = players[k]; if (q.dead) continue;
          if (b.owner === q && R.clock < b.grace) continue;                       // spawn grace: own bullet cannot hit its shooter
          var dx = q.x - b.x, dy = q.y - b.y, rr = b.r + C.PLAYER.RADIUS;
          if (dx * dx + dy * dy < rr * rr) { if (b.owner === q) R.selfHits.push(b.bounces); hitPlayer(q, b.owner, b.x, b.y); dead = true; break; }
        }
      }
      if (!dead && R.clock - b.born > C.BULLET.TTL / 1000) { FX.burst(b.x, b.y, 6, 40, 0.3, 2, [b.owner.accent], {}); dead = true; }
      if (dead) { b.owner.bulletsAlive = Math.max(0, b.owner.bulletsAlive - 1); b.sprite.destroy(); bullets.splice(i, 1); continue; }
      b.sprite.x = Math.round(b.x); b.sprite.y = Math.round(b.y);
      b.trailT -= dt; if (b.trailT <= 0) { b.trailT = 0.035; FX.add(b.x, b.y, 0, 0, 0.28, b.r > 5 ? 5 : 3, b.owner.accent, {}); }
    }
  }

  /* ---------------- laser ---------------- */
  function fireLaser(p) {
    var v = aimVec(p), x = p.x + v[0] * C.BULLET.MUZZLE, y = p.y + v[1] * C.BULLET.MUZZLE, vx = v[0], vy = v[1], pts = [[p.x, p.y], [x, y]], segs = [], bounces = 0, len = 0, step = C.LASER.STEP;
    var segStart = [p.x, p.y];
    while (len < C.LASER.MAXLEN && bounces <= C.LASER.BOUNCES) {
      var nx = x + vx * step, ny = y + vy * step; len += step;
      if (circleHits(nx, ny, 1)) {
        var hx = circleHits(nx, y, 1), hy = circleHits(x, ny, 1);
        segs.push([segStart[0], segStart[1], x, y, bounces]); pts.push([x, y]); FX.burst(x, y, 6, 90, 0.3, 2, [p.accent, '#fff'], {}); bounces++;
        if (hx || !hy) vx = -vx; if (hy || !hx) vy = -vy; if (!hx && !hy) { vx = -vx; vy = -vy; }
        segStart = [x, y]; continue;
      }
      x = nx; y = ny;
    }
    segs.push([segStart[0], segStart[1], x, y, bounces]); pts.push([x, y]);
    beams.push({ pts: pts, t: C.LASER.LIFE / 1000, max: C.LASER.LIFE / 1000, color: U.hexNum(p.accent) });
    players.forEach(function (q) {
      if (q.dead) return;
      for (var i = 0; i < segs.length; i++) {
        var s = segs[i]; if (q === p && i === 0) continue;
        if (distSeg(q.x, q.y, s[0], s[1], s[2], s[3]) < C.PLAYER.RADIUS + 2) { match.stats[p.slot].laserHits++; hitPlayer(q, p, q.x, q.y); break; }
      }
    });
    p.shootT = 220; match.stats[p.slot].shots++; AU.play('laser'); FX.shake(0.004, 120);
  }
  function distSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? U.clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  /* ---------------- damage / death ---------------- */
  function hitPlayer(q, src, x, y) {
    if (q.dead || state !== 'playing') return;
    if (q.shield) { q.shield = false; delete q.buffs.shield; AU.play('shieldBreak'); FX.burst(q.x, q.y, 22, 130, 0.5, 3, ['#5ee6a8', '#ffffff'], { drag: 0.93 }); FX.shake(0.004, 100); pushHud(); return; }
    q.hp--; q.flashT = 140; AU.play('hit', 40); FX.burst(x, y, 16, 140, 0.5, 3, ['#ff4d6d', '#ffffff', '#ffd24a'], { drag: 0.92 }); FX.shake(0.008, 180);
    if (src === q) match.stats[q.slot].selfHits++; else match.stats[src.slot].hits++;
    pushHud();
    if (q.hp <= 0) killPlayer(q);
  }
  function killPlayer(q) {
    q.dead = true; q.deadAt = R.clock; q.vx = q.vy = 0; q.buffs = {}; q.shield = false; q.sprite.alpha = 1; q.sprite.tint = 0xffffff;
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

  /* ---------------- power-ups ---------------- */
  function pickType() {
    var allFull = players.every(function (p) { return p.dead || p.hp >= p.maxHp; }), bag = [];
    Object.keys(C.POWERUPS).forEach(function (id) {
      if (id === 'heal' && allFull) return; var w = C.POWERUPS[id].weight; if (pickups.some(function (q) { return q.type === id; })) w = Math.max(1, w - 2);
      for (var i = 0; i < w; i++) bag.push(id);
    });
    return U.pick(bag);
  }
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
  function spawnPickup() {
    var type = pickType(), pos = null;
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
    if (type === 'heal') { if (p.hp < p.maxHp) p.hp++; AU.play('heal'); }
    else {
      p.buffs[type] = d.dur; if (type === 'shield') p.shield = true;
      AU.play({ speed: 'speed', bigball: 'big', triple: 'triple', laser: 'pickup', ghost: 'ghost', shield: 'shield', rapid: 'rapid' }[type] || 'pickup');
    }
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
        return { name: p.name, hp: p.hp, maxHp: p.maxHp, shield: p.shield, dead: p.dead, accent: p.accent,
          buffs: Object.keys(p.buffs).map(function (id) { return { id: id, remain: p.buffs[id], total: C.POWERUPS[id].dur }; }) };
      }) };
  };
  E.getMatch = function () { return match; };

  /* ---------------- per-frame ---------------- */
  function animate(p, dt) {
    var key, t = p.animT;
    if (p.dead) { var dtm = (R.clock - p.deadAt) * 1000; key = dtm < 150 ? 'dead1' : (dtm < 300 ? 'dead2' : 'dead3'); }
    else if (p.shootT > 0) key = 'shoot' + baseDir(p.face);
    else if (p.moving) key = 'run' + baseDir(p.face) + (1 + Math.floor(t / 110) % 4);
    else key = 'idle' + (1 + Math.floor(t / 450) % 2);
    if (key !== p.frameKey) { p.frameKey = key; p.sprite.loadTexture(p.tex[key]); }
    p.sprite.x = Math.round(p.x); p.sprite.y = Math.round(p.y);
    p.spawnT += dt; var a = Math.min(1, p.spawnT / 0.4), tint = 0xffffff;
    if (p.flashT > 0) { p.flashT -= dt * 1000; tint = 0xff8a8a; }
    if (!p.dead && (p.buffs.ghost > 0 || p.ghostExit > 0)) { a = 0.55; if (p.buffs.ghost > 0 && p.buffs.ghost < 3000 && Math.floor(p.buffs.ghost / 120) % 2) a = 0.9; tint = tint === 0xffffff ? 0xcfe8ff : tint; }
    p.sprite.alpha = a; p.sprite.tint = tint;
  }
  function drawOverlays() {
    L.shadow.clear(); L.overlay.clear(); var t = game.time.now / 1000;
    players.forEach(function (p) {
      if (!p.dead || R.clock - p.deadAt < 3) { L.shadow.beginFill(0x000000, p.dead ? 0.25 : 0.32); L.shadow.drawEllipse(Math.round(p.x), Math.round(p.y + 9), 22, 8); L.shadow.endFill(); }
      if (p.shield && !p.dead) { var rr = 17 + Math.sin(t * 6) * 1; L.overlay.lineStyle(2, 0x5ee6a8, 0.75); L.overlay.drawCircle(p.x, p.y, rr * 2); L.overlay.lineStyle(1, 0xffffff, 0.4); L.overlay.drawCircle(p.x, p.y, rr * 2 - 5); L.overlay.lineStyle(0); }
      if (p.buffs.laser > 0 && !p.dead) { var v = aimVec(p); L.overlay.lineStyle(1, U.hexNum(p.accent), 0.28); L.overlay.moveTo(p.x + v[0] * 22, p.y + v[1] * 22); L.overlay.lineTo(p.x + v[0] * 70, p.y + v[1] * 70); L.overlay.lineStyle(0); }
    });
    beams.forEach(function (b) {
      var k = b.t / b.max; if (k <= 0) return;
      [[8, 0.18], [4, 0.45], [1.5, 1]].forEach(function (s, i) {
        L.overlay.lineStyle(s[0] * (0.5 + 0.5 * k), i === 2 ? 0xffffff : b.color, s[1] * k); L.overlay.moveTo(b.pts[0][0], b.pts[0][1]);
        for (var i2 = 1; i2 < b.pts.length; i2++) L.overlay.lineTo(b.pts[i2][0], b.pts[i2][1]);
      }); L.overlay.lineStyle(0);
    });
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
      if (R.endAt && R.clock >= R.endAt) finishRound();
      hudTimer -= dt; if (hudTimer <= 0) { hudTimer = 0.1; pushHud(); }
    } else if (state === 'ending') {
      R.clock += dt; R.ending -= dt; beams.forEach(function (b) { b.t -= dt; }); beams = beams.filter(function (b) { return b.t > 0; });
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
  E.debug = function () { return { botMem: botMem, players: players, bullets: bullets, pickups: pickups, map: map, R: R, match: match, W: W, H: H, game: game, boxHits: boxHits, circleHits: circleHits, spawnPickup: spawnPickup, applyPowerup: applyPowerup, hitPlayer: hitPlayer, fireLaser: fireLaser }; };
})(window);
