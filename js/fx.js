/* Particles, ambient theme particles, glow sprites, screen shake. Drawn into two Phaser Graphics layers (cheap, pixel-style squares). */
(function (root) {
  var MD = root.MD, U = MD.util, C = MD.cfg, FX = MD.fx = {};
  var game, gfx, ambGfx, parts = [], amb = [], cap = 450, level = 'high', W = 0, H = 0, ambType = 'dust', glowCol = '#fff', shakeOn = true, reduced = false;

  FX.init = function (g, layerFx, layerAmb) { game = g; gfx = layerFx; ambGfx = layerAmb; };
  FX.configure = function (settings) { level = settings.particles; cap = level === 'low' ? 140 : 450; shakeOn = settings.shake && !settings.reducedMotion; reduced = settings.reducedMotion; };
  FX.reset = function (w, h, themeId) {
    parts.length = 0; amb.length = 0; W = w; H = h; var th = C.THEMES[themeId]; ambType = th.ambient; glowCol = th.glow;
    var n = reduced ? 0 : (level === 'low' ? 18 : 48);
    for (var i = 0; i < n; i++) amb.push(newAmb(true));
  };
  function newAmb(init) {
    var p = { x: Math.random() * W, y: Math.random() * H, ph: Math.random() * 6.28, sp: 0.5 + Math.random(), sz: 1 + (Math.random() < 0.3 ? 1 : 0) };
    if (!init) { if (ambType === 'snow') { p.y = -4; } else if (ambType === 'embers' || ambType === 'spores') { p.y = H + 4; } }
    return p;
  }
  /** add one particle */
  FX.add = function (x, y, vx, vy, life, size, color, opts) {
    if (parts.length >= cap) return; opts = opts || {};
    parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, size: size, color: color, grav: opts.grav || 0, drag: opts.drag == null ? 1 : opts.drag, shrink: opts.shrink !== false });
  };
  FX.burst = function (x, y, n, speed, life, size, colors, opts) {
    if (reduced) n = Math.ceil(n / 3);
    for (var i = 0; i < n; i++) {
      var a = Math.random() * 6.283, s = speed * (0.3 + Math.random() * 0.7);
      FX.add(x, y, Math.cos(a) * s, Math.sin(a) * s, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8), U.pick(colors), opts);
    }
  };
  FX.sparks = function (x, y, nx, ny, cols) { // wall-bounce sparks, thrown away from the wall. cols = [colourA, colourB]
    for (var i = 0; i < 6; i++) { var a = Math.atan2(ny, nx) + (Math.random() - 0.5) * 2.2, s = 40 + Math.random() * 80;
      FX.add(x, y, Math.cos(a) * s, Math.sin(a) * s, 0.25 + Math.random() * 0.2, 2, cols[i % 2], { drag: 0.9 }); }
  };
  /** one trail particle for a spell element (look defined in CFG.ELEMENTS[id].trail) */
  FX.trail = function (el, x, y) {
    var t = C.ELEMENTS[el].trail, sp = t.spread || 14;
    FX.add(x + (Math.random() - 0.5) * 3, y + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * sp, t.vy + (Math.random() - 0.5) * sp * 0.5, t.life * (0.7 + Math.random() * 0.6), t.size * (0.7 + Math.random() * 0.6), U.pick(t.c), { grav: t.grav, drag: t.drag });
  };
  FX.elBurst = function (el, x, y, n, speed, extra) {
    var e = C.ELEMENTS[el], cols = [e.core, e.mid, e.dark, e.glow].concat(extra || []), g = (el === 'earth' || el === 'water' || el === 'poison') ? 110 : (el === 'fire' ? -40 : 0);
    FX.burst(x, y, n, speed, 0.5, 3, cols, { drag: 0.92, grav: g });
  };
  FX.shake = function (power, ms) { if (shakeOn && game && game.camera) game.camera.shake(power, ms, true, Phaser.Camera.SHAKE_BOTH, true); };
  FX.update = function (dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i]; p.life -= dt; if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.vy += p.grav * dt; var d = Math.pow(p.drag, dt * 60); p.vx *= d; p.vy *= d; p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (i = 0; i < amb.length; i++) {
      var a = amb[i], t = game.time.now / 1000;
      switch (ambType) {
        case 'snow': a.y += 14 * a.sp * dt; a.x += Math.sin(t + a.ph) * 8 * dt; if (a.y > H + 4) { a.y = -4; a.x = Math.random() * W; } break;
        case 'embers': a.y -= 22 * a.sp * dt; a.x += Math.sin(t * 1.5 + a.ph) * 12 * dt; if (a.y < -4) { a.y = H + 4; a.x = Math.random() * W; } break;
        case 'spores': a.y -= 8 * a.sp * dt; a.x += Math.sin(t * 0.8 + a.ph) * 10 * dt; if (a.y < -4) { a.y = H + 4; a.x = Math.random() * W; } break;
        default: a.x += Math.sin(t * 0.4 + a.ph) * 6 * dt + 3 * dt; a.y += Math.cos(t * 0.3 + a.ph) * 5 * dt; if (a.x > W + 4) a.x = -4;
      }
    }
  };
  FX.draw = function () {
    gfx.clear();
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], k = p.life / p.max, s = Math.max(1, Math.round(p.shrink ? p.size * (0.4 + 0.6 * k) : p.size));
      gfx.beginFill(U.hexNum(p.color), Math.min(1, k * 1.6)); gfx.drawRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s); gfx.endFill();
    }
    ambGfx.clear(); var t = game.time.now / 1000;
    for (i = 0; i < amb.length; i++) {
      var a = amb[i], al = 0.5, col = '#ffffff';
      if (ambType === 'snow') { al = 0.7; } else if (ambType === 'embers') { col = Math.sin(t * 6 + a.ph) > 0 ? '#ffb15a' : '#ff6a2f'; al = 0.8; }
      else if (ambType === 'fireflies') { col = '#d8ff7a'; al = 0.25 + 0.75 * Math.max(0, Math.sin(t * 2 + a.ph)); }
      else if (ambType === 'sparkles') { col = '#e8b6ff'; al = Math.max(0, Math.sin(t * 3 + a.ph)); }
      else if (ambType === 'spores') { col = '#d0ff6a'; al = 0.45; } else { col = '#e8dccf'; al = 0.28; }
      ambGfx.beginFill(U.hexNum(col), al); ambGfx.drawRect(Math.round(a.x), Math.round(a.y), a.sz, a.sz); ambGfx.endFill();
    }
  };
})(window);
