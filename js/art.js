/*
 * Art pipeline. Everything visual that is not a raw PNG is built here at runtime:
 *   - palette swap of the original 16x16 art (map themes + character colours)
 *   - accessories (hats etc.) composited on every character frame
 *   - power-up icons, hearts
 *   - map baking: the whole arena is drawn ONCE into a single bitmap (instead of ~3900 sprites)
 * No extra image files are needed.
 */
(function (root) {
  var MD = root.MD, U = MD.util, C = MD.cfg;
  var A = MD.art = {};
  var T = C.TILE, PAD = C.SPRITE_TOP_PAD;

  var SRC = {};   // key -> HTMLImageElement (from Phaser cache)
  var FLOOR_KEYS = ['floor1', 'floor2', 'floor3', 'floor4', 'floor5', 'floor6', 'floor7', 'floor8'];
  var WALL_KEYS = ['edgekanan', 'edgekiri', 'edgebawah', 'edgeatas', 'Cornerinnerkiriatas', 'Cornerinnerkananatas', 'cornerkananbawah',
    'cornerkiribawah', 'cornkanan', 'cornkiri', 'edgeataskanan', 'edgeataskiri'];
  var FRAMES = ['idle1', 'idle2', 'rundown1', 'rundown2', 'rundown3', 'rundown4', 'runup1', 'runup2', 'runup3', 'runup4',
    'runleft1', 'runleft2', 'runleft3', 'runleft4', 'runright1', 'runright2', 'runright3', 'runright4',
    'shootup', 'shootdown', 'shootleft', 'shootright', 'dead1', 'dead2', 'dead3'];
  A.FRAMES = FRAMES;
  A.IMAGE_KEYS = FLOOR_KEYS.concat(WALL_KEYS, FRAMES, ['bullet']);

  var ORIG_BODY = ['#ad99ac', '#9b869c', '#877688'], ORIG_OUT = '#3d253b';

  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d'); x.imageSmoothingEnabled = false; return c; }
  function key3(r, g, b) { return (r << 16) | (g << 8) | b; }

  /** Decode the inlined PNGs (js/assets-inline.js) into Image objects. cb() when all are ready. */
  A.loadSources = function (cb, onProgress) {
    var keys = A.IMAGE_KEYS, left = keys.length, data = root.INLINE_ASSETS.img;
    keys.forEach(function (k) {
      var im = new Image();
      im.onload = function () { SRC[k] = im; left--; if (onProgress) onProgress(100 * (keys.length - left) / keys.length); if (!left) cb(); };
      im.onerror = function () { throw new Error('art: cannot decode inline asset ' + k); };
      im.src = data[k];
    });
    A.src = SRC;
  };

  /** Recolour a canvas in place. map: Map(key3 -> [r,g,b]) ; unknown colours are kept. */
  function recolor(canvas, map) {
    var ctx = canvas.getContext('2d'), id = ctx.getImageData(0, 0, canvas.width, canvas.height), d = id.data;
    for (var i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      var m = map.get(key3(d[i], d[i + 1], d[i + 2]));
      if (m) { d[i] = m[0]; d[i + 1] = m[1]; d[i + 2] = m[2]; }
    }
    ctx.putImageData(id, 0, 0);
    return canvas;
  }
  function srcCanvas(key) { var s = SRC[key], c = mk(s.width, s.height); c.getContext('2d').drawImage(s, 0, 0); return c; }

  /* ================= Map themes ================= */
  var ORIG_FLOOR = ['#493737', '#361717', '#705c5c', '#625050'];
  var ORIG_WALL = ['#33142b', '#493743', '#39182f', '#b1a9af', '#968892', '#8a7b85', '#7c6e79', '#402b39'];
  var themeCache = {};

  function themeColor(hex, spec, isBgColor, theme) {
    if (isBgColor) return U.hexToRgb(theme.bg);
    var c = U.hexToRgb(hex), hsl = U.rgbToHsl(c[0], c[1], c[2]);
    var s = U.lerp(hsl[1], spec.s, 0.75) * (hsl[2] > 0.55 ? 0.55 : 1);
    var l = U.clamp(hsl[2] + spec.l, 0, 1);
    return U.hslToRgb(spec.h, U.clamp(s, 0, 1), l);
  }

  /** {floor:[canvas x8], wall:{key:canvas}} recoloured for a theme (cached). */
  A.themeTiles = function (themeId) {
    if (themeCache[themeId]) return themeCache[themeId];
    var th = C.THEMES[themeId], map = new Map();
    if (th.floor) ORIG_FLOOR.forEach(function (h) { var c = U.hexToRgb(h); map.set(key3(c[0], c[1], c[2]), themeColor(h, th.floor, false, th)); });
    if (th.wall) ORIG_WALL.forEach(function (h) { var c = U.hexToRgb(h); map.set(key3(c[0], c[1], c[2]), themeColor(h, th.wall, h === '#493743', th)); });
    var out = { floor: FLOOR_KEYS.map(function (k) { return recolor(srcCanvas(k), map); }), wall: {}, theme: th };
    WALL_KEYS.forEach(function (k) { out.wall[k] = recolor(srcCanvas(k), map); });
    themeCache[themeId] = out;
    return out;
  };

  /* ================= Map baking ================= */
  function darken(ctx, x, y, w, h, a) { ctx.fillStyle = 'rgba(0,0,0,' + a + ')'; ctx.fillRect(x, y, w, h); }

  /**
   * Bake a map into one canvas. Returns { canvas, torches:[{x,y}] }.
   * Tile choice = lookup in AUTOTILE13/AUTOTILE9, which were derived from the original renderer (tools/derive-autotile.js).
   */
  A.bakeMap = function (map, themeId, seed) {
    var W = map.tilesX, H = map.tilesY, g = map.grid, tiles = A.themeTiles(themeId), th = tiles.theme;
    var canvas = mk(W * T, H * T), ctx = canvas.getContext('2d'), rnd = U.rng(seed ^ 0x9e3779b9);
    ctx.fillStyle = th.bg; ctx.fillRect(0, 0, W * T, H * T);
    var fl = function (i, j) { return (i >= 0 && i < H && j >= 0 && j < W && g[i][j] === 1) ? 1 : 0; };
    var A13 = root.AUTOTILE13, A9 = root.AUTOTILE9, torchCand = [];
    var floorDark = U.rgbToHsl.apply(null, U.hexToRgb(ORIG_FLOOR[0]));
    for (var i = 0; i < H; i++) for (var j = 0; j < W; j++) {
      var x = j * T, y = i * T;
      if (g[i][j] === 1) ctx.drawImage(tiles.floor[Math.floor(rnd() * 8)], x, y);
      var mask = 0, b = 0;
      for (var di = -1; di <= 1; di++) for (var dj = -1; dj <= 1; dj++) mask |= fl(i + di, j + dj) << b++;
      var stack = A13[mask | (fl(i - 2, j) << 9) | (fl(i + 2, j) << 10) | (fl(i, j - 2) << 11) | (fl(i, j + 2) << 12)] || A9[mask] || [];
      for (var s = 0; s < stack.length; s++) ctx.drawImage(tiles.wall[stack[s]], x, y);
      if (stack.length && stack.indexOf('edgeatas') >= 0 && !fl(i, j) && stack.length <= 3) torchCand.push({ i: i, j: j });
    }
    // ambient occlusion on floor next to walls (cheap depth)
    for (i = 0; i < H; i++) for (j = 0; j < W; j++) {
      if (g[i][j] !== 1) continue;
      var px = j * T, py = i * T;
      if (!fl(i - 1, j)) { darken(ctx, px, py, T, 1, 0.34); darken(ctx, px, py + 1, T, 2, 0.22); darken(ctx, px, py + 3, T, 2, 0.12); darken(ctx, px, py + 5, T, 2, 0.05); }
      if (!fl(i, j - 1)) { darken(ctx, px, py, 2, T, 0.2); darken(ctx, px + 2, py, 2, T, 0.09); }
      if (!fl(i, j + 1)) { darken(ctx, px + T - 2, py, 2, T, 0.2); darken(ctx, px + T - 4, py, 2, T, 0.09); }
      if (!fl(i + 1, j)) { darken(ctx, px, py + T - 2, T, 2, 0.16); darken(ctx, px, py + T - 4, T, 2, 0.07); }
    }
    // floor decals: tiny pebbles / cracks / moss specks
    var dl = U.hslToRgb(U.rgbToHsl.apply(null, [73, 55, 55])[0], 0.1, 0.1), dh = U.hexToRgb(th.glow);
    for (i = 1; i < H - 1; i++) for (j = 1; j < W - 1; j++) {
      if (g[i][j] !== 1 || rnd() > 0.045) continue;
      var dx = j * T + 2 + Math.floor(rnd() * 10), dy = i * T + 2 + Math.floor(rnd() * 10), kind = rnd();
      if (kind < 0.5) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(dx, dy, 2, 1); ctx.fillStyle = 'rgba(255,255,255,.10)'; ctx.fillRect(dx, dy - 1, 1, 1); }
      else if (kind < 0.8) { ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(dx, dy, 1, 3); ctx.fillRect(dx + 1, dy + 2, 2, 1); }
      else { ctx.fillStyle = 'rgba(' + dh[0] + ',' + dh[1] + ',' + dh[2] + ',.16)'; ctx.fillRect(dx, dy, 1, 1); ctx.fillRect(dx + 2, dy + 1, 1, 1); }
    }
    // torches: only on flat brick runs, well spaced
    var torches = [], tr = U.rng(seed ^ 0x51ed270b);
    U.shuffle(torchCand, tr);
    torchCand.forEach(function (c) {
      if (torches.length >= 10) return;
      if (torches.some(function (t) { return Math.abs(t.j - c.j) + Math.abs(t.i - c.i) < 9; })) return;
      var run = [A13, A9], okL = fl(c.i + 1, c.j) && fl(c.i + 1, c.j - 1) && fl(c.i + 1, c.j + 1);
      if (!okL) return;
      torches.push({ i: c.i, j: c.j, x: c.j * T + 8, y: c.i * T + 10 });
      // bracket baked into the map
      ctx.fillStyle = '#1c1018'; ctx.fillRect(c.j * T + 6, c.i * T + 9, 4, 4);
      ctx.fillStyle = '#6b5a52'; ctx.fillRect(c.j * T + 7, c.i * T + 10, 2, 2);
    });
    return { canvas: canvas, torches: torches };
  };

  /* ================= Characters ================= */
  function bodyColors(profile) {
    var b = profile.body;
    if (!b || b.h == null) return null;
    var s = b.s == null ? 0.55 : b.s;
    return {
      main: U.hslToRgb(b.h, s, 0.68), mid: U.hslToRgb(b.h, s * 0.95, 0.58), dark: U.hslToRgb(b.h, s * 0.9, 0.46),
      out: U.hslToRgb(b.h, s * 0.55, 0.17)
    };
  }

  // Accessory patterns: letters = a accent, A accent light, d accent dark, y gold, Y pale gold, w bone, W bone dark, r gem.
  // row = pattern row aligned to the head-top row (can be outside the pattern to float / sit lower).
  var ACC = {
    wizard: { row: 8, rows: [
      '.....aa.....', '....aaaa....', '....aaaa....', '...aaAaaa...', '...aaaaaa...', '..yyyyyyyy..', '..aaaaaaaa..', '.aaaAaaaaaa.', 'dddddddddddd'] },
    crown: { row: 4, rows: ['y..yy..y', 'yy.yy.yy', 'yyyyyyyy', 'yYyrryYy', 'dddddddd'] },
    horns: { row: 3, rows: ['w..........w', 'ww........ww', '.Ww......wW.', '..WW....WW..'] },
    halo: { row: 3, rows: ['..yyyyyy..', '.yY....Yy.', '..yyyyyy..'] },
    headband: { row: -1, rows: ['AAAAAAAA', 'aaaaaaaa'] },
    ears: { row: 2, rows: ['a........a', 'aa......aa', 'aAa....aAa'] }
  };
  function accColor(ch, accent) {
    var c = U.hexToRgb(accent), h = U.rgbToHsl(c[0], c[1], c[2]);
    switch (ch) {
      case 'a': return c;
      case 'A': return U.hslToRgb(h[0], h[1], Math.min(0.92, h[2] + 0.18));
      case 'd': return U.hslToRgb(h[0], h[1], Math.max(0.12, h[2] - 0.2));
      case 'y': return [255, 210, 74]; case 'Y': return [255, 241, 168];
      case 'w': return [243, 236, 214]; case 'W': return [196, 186, 158];
      case 'r': return [255, 77, 109];
    }
    return null;
  }
  /** first opaque row and horizontal centre of that row in a source frame */
  function headInfo(img) {
    var c = mk(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0);
    var d = x.getImageData(0, 0, c.width, c.height).data;
    for (var y = 0; y < c.height; y++) {
      var mn = 99, mx = -1;
      for (var xx = 0; xx < c.width; xx++) if (d[(y * c.width + xx) * 4 + 3] > 0) { if (xx < mn) mn = xx; if (xx > mx) mx = xx; }
      if (mx >= 0) return { y0: y, cx: (mn + mx) / 2 };
    }
    return { y0: 1, cx: 7.5 };
  }
  var headCache = {};

  /** Canvas (16 x 16+PAD) of one character frame, recoloured and with accessory. */
  A.frameCanvas = function (frame, profile) {
    var ck = frame + '|' + JSON.stringify([profile.body, profile.accent, profile.accessory]);
    A._fc = A._fc || {};
    if (A._fc[ck]) return A._fc[ck];
    var c = mk(16, 16 + PAD), ctx = c.getContext('2d');
    ctx.drawImage(SRC[frame], 0, PAD);
    var bc = bodyColors(profile), outRgb = U.hexToRgb(ORIG_OUT);
    if (bc) {
      var map = new Map();
      [[ORIG_BODY[0], bc.main], [ORIG_BODY[1], bc.mid], [ORIG_BODY[2], bc.dark], [ORIG_OUT, bc.out]].forEach(function (p) { var o = U.hexToRgb(p[0]); map.set(key3(o[0], o[1], o[2]), p[1]); });
      recolor(c, map); outRgb = bc.out;
    }
    var acc = ACC[profile.accessory];
    if (acc && frame !== 'dead2' && frame !== 'dead3') {
      var hi = headCache[frame] || (headCache[frame] = headInfo(SRC[frame]));
      var w = acc.rows[0].length, left = Math.round(hi.cx - (w - 1) / 2), top = PAD + hi.y0 - acc.row;
      var layer = mk(16, 16 + PAD), lc = layer.getContext('2d');
      acc.rows.forEach(function (row, ry) {
        for (var rx = 0; rx < row.length; rx++) {
          var col = accColor(row[rx], profile.accent || '#ffd24a'); if (!col) continue;
          lc.fillStyle = 'rgb(' + (col[0] | 0) + ',' + (col[1] | 0) + ',' + (col[2] | 0) + ')'; lc.fillRect(left + rx, top + ry, 1, 1);
        }
      });
      // auto outline, only on pixels where the character itself is transparent
      var ld = lc.getImageData(0, 0, 16, 16 + PAD).data, bd = ctx.getImageData(0, 0, 16, 16 + PAD).data;
      var ol = 'rgb(' + (outRgb[0] | 0) + ',' + (outRgb[1] | 0) + ',' + (outRgb[2] | 0) + ')';
      var has = function (x, y) { return x >= 0 && y >= 0 && x < 16 && y < 16 + PAD && ld[(y * 16 + x) * 4 + 3] > 0; };
      ctx.fillStyle = ol;
      for (var y = 0; y < 16 + PAD; y++) for (var x = 0; x < 16; x++) {
        if (has(x, y) || bd[(y * 16 + x) * 4 + 3] > 0) continue;
        if (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1)) ctx.fillRect(x, y, 1, 1);
      }
      ctx.drawImage(layer, 0, 0);
    }
    return (A._fc[ck] = c);
  };
  /** Build Phaser BitmapData textures for all frames of one player (sprite.loadTexture takes these). */
  A.buildPlayerTextures = function (game, profile) {
    var out = {};
    FRAMES.forEach(function (f) {
      var src = A.frameCanvas(f, profile), b = game.make.bitmapData(16, 16 + PAD);
      b.ctx.imageSmoothingEnabled = false; b.ctx.drawImage(src, 0, 0); b.dirty = true; out[f] = b;
    });
    return out;
  };
  A.spriteAnchorY = (PAD + 8) / (16 + PAD);

  /* ================= Icons ================= */
  // m main, h light, s dark, w white, o outline, . empty
  var ICONS = {
    speed: ['.....ooo....', '....ohho....', '...ohhmo....', '..ohhmmo....', '.ohhmmmoooo.', '.ommmmmmhho.', '..ooommmmo..', '....ommmo...', '....ommo....', '...ommo.....', '...omo......', '....oo......'],
    bigball: ['....oooo....', '..oohhhhoo..', '.ohhwwhmmho.', '.ohwwhmmmmo.', 'ohhwhmmmmmmo', 'ohhhmmmmmmso', 'ohmmmmmmmmso', 'ohmmmmmmmsso', '.ommmmmmsso.', '.osmmmmssso.', '..ooossssoo.', '....oooo....'],
    triple: ['............', '.....oo.....', '....ohho....', '....ohmo....', '.....oo.....', '............', '............', '.oo.....oo..', 'ohho...ohho.', 'ohmo...ohmo.', '.oo.....oo..', '............'],
    laser: ['..........oo', '.........ohho', '........ohhmo', '.......ohhmo.', '......ohhmo..', '.....ohhmo...', '....ohhmo....', '...ohhmo.....', '..ohhmo......', '.ohhmo.oo....', 'ohhmo.ohho...', '.oo....oo....'],
    ghost: ['....oooo....', '...ohhhho...', '..ohhhhhho..', '.ohhwwhwwho.', '.ohhwoowoho.', '.ohhhhhhhho.', '.ohhhooohho.', '.ohhhhhhhho.', '.ohmhhhhmhho', '.ohmmhhmmmho', '.omommomomo.', '..o.oo.o.o..'],
    shield: ['.oooooooooo.', 'ohhhwwhhmmmo', 'ohhwhhhhmmmo', 'ohhwhhhhmmmo', 'ohhhhhhhmmmo', 'ohhhhhhmmmso', '.ohhhhhmmmo.', '.ohhhhmmmso.', '..ohhhmmso..', '...ohmmso...', '....omso....', '.....oo.....'],
    rapid: ['............', '............', '.h....h.....', '.hh...hh....', '.hhm..hhm...', '.hhmm.hhmm..', '.hmms.hmms..', '.hms..hms...', '.hs...hs....', '.s....s.....', '............', '............'],
    heal: ['............', '..ooo..ooo..', '.ohhho.ohhho', '.ohwhhohhhho', 'ohwhhhhhhhmo', 'ohhhhhhhhmmo', 'ohhhhhhhmmso', '.ohhhhhmmso.', '..ohhhmmso..', '...ohmmso...', '....omso....', '.....oo.....'],
    heart: ['............', '..ooo..ooo..', '.ohhho.ohhho', '.ohwhhohhhho', 'ohwhhhhhhhmo', 'ohhhhhhhhmmo', 'ohhhhhhhmmso', '.ohhhhhmmso.', '..ohhhmmso..', '...ohmmso...', '....omso....', '.....oo.....']
  };
  var iconCache = {};
  /** canvas 12x12 (or scaled) with the power-up icon in its colour */
  A.iconCanvas = function (id, scale) {
    scale = scale || 1; var ck = id + scale; if (iconCache[ck]) return iconCache[ck];
    var col = U.hexToRgb(C.POWERUPS[id].color), hsl = U.rgbToHsl(col[0], col[1], col[2]);
    var pal = { m: col, h: U.hslToRgb(hsl[0], hsl[1], Math.min(0.9, hsl[2] + 0.2)), s: U.hslToRgb(hsl[0], hsl[1], Math.max(0.12, hsl[2] - 0.22)), w: [255, 255, 255], o: U.hslToRgb(hsl[0], 0.45, 0.12) };
    var c = mk(12 * scale, 12 * scale), x = c.getContext('2d');
    ICONS[id].forEach(function (row, ry) { for (var rx = 0; rx < 12; rx++) { var p = pal[row[rx]]; if (!p) continue; x.fillStyle = 'rgb(' + (p[0] | 0) + ',' + (p[1] | 0) + ',' + (p[2] | 0) + ')'; x.fillRect(rx * scale, ry * scale, scale, scale); } });
    if (id === 'rapid' || id === 'triple') { // add a 1px outline around icons drawn without one
      var d = x.getImageData(0, 0, c.width, c.height), px = d.data, W2 = c.width, H2 = c.height, o = pal.o, ol = [];
      var on = function (xx, yy) { return xx >= 0 && yy >= 0 && xx < W2 && yy < H2 && px[(yy * W2 + xx) * 4 + 3] > 0; };
      for (var yy = 0; yy < H2; yy++) for (var xx = 0; xx < W2; xx++) if (!on(xx, yy) && (on(xx - scale, yy) || on(xx + scale, yy) || on(xx, yy - scale) || on(xx, yy + scale))) ol.push([xx, yy]);
      x.fillStyle = 'rgb(' + (o[0] | 0) + ',' + (o[1] | 0) + ',' + (o[2] | 0) + ')';
      ol.forEach(function (q) { if (q[0] % scale === 0 && q[1] % scale === 0) x.fillRect(q[0], q[1], scale, scale); });
    }
    return (iconCache[ck] = c);
  };
  A.iconDataUrl = function (id, scale) { return A.iconCanvas(id, scale || 4).toDataURL(); };
  A.heartDataUrl = function (full) {
    var c = mk(48, 48), x = c.getContext('2d'), pal = full ? { m: [255, 77, 109], h: [255, 140, 160], s: [190, 40, 80], w: [255, 255, 255], o: [60, 10, 30] } : { m: [70, 60, 78], h: [90, 80, 98], s: [52, 44, 58], w: [100, 92, 108], o: [24, 18, 30] };
    ICONS.heart.forEach(function (row, ry) { for (var rx = 0; rx < 12; rx++) { var p = pal[row[rx]]; if (!p) continue; x.fillStyle = 'rgb(' + p[0] + ',' + p[1] + ',' + p[2] + ')'; x.fillRect(rx * 4, ry * 4, 4, 4); } });
    return c.toDataURL();
  };
  A.glowCanvas = function (hex, size) {
    var c = mk(size, size), x = c.getContext('2d'), rgb = U.hexToRgb(hex), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(' + rgb.join(',') + ',0.9)'); g.addColorStop(0.35, 'rgba(' + rgb.join(',') + ',0.3)'); g.addColorStop(1, 'rgba(' + rgb.join(',') + ',0)');
    x.fillStyle = g; x.fillRect(0, 0, size, size); return c;
  };
  A.ICON_IDS = Object.keys(ICONS).filter(function (k) { return k !== 'heart'; });
})(window);
