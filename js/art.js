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
  // extra icons use a shared palette: n orange, Y yellow, r red, G grey, D dark grey, W light, p purple, b blue, B deep blue, c pale cyan, k near-black
  var PAL2 = { n: [255, 122, 47], Y: [255, 233, 77], r: [255, 77, 77], G: [154, 160, 180], D: [90, 96, 118], W: [230, 233, 245], p: [150, 80, 200], b: [76, 201, 255], B: [31, 111, 224], c: [191, 243, 255], k: [58, 42, 42], L: [139, 220, 58], l: [217, 255, 138], E: [59, 125, 28] };
  var ICONS2 = {
    burn:    ['............', '.....n......', '.....nn.....', '....nnn.n...', '...nnnnnn...', '..nnnYYnnn..', '..nnYYYYnn..', '..nnYYYYnn..', '...nnYYnn...', '....nnnn....', '............', '............'],
    stun:    ['.....Y......', '.....Y......', '..Y..Y..Y...', '...Y.Y.Y....', '....YYY.....', 'YYYYYWYYYYY.', '....YYY.....', '...Y.Y.Y....', '..Y..Y..Y...', '.....Y......', '.....Y......', '............'],
    wet:     ['.....b......', '.....b......', '....bbb.....', '....bbb.....', '...bbbbb....', '..bcbbbbb...', '..bcbbbbb...', '..bbbbbBb...', '..bbbbBBb...', '...bbBBb....', '....bbb.....', '............'],
    freeze:  ['.....cc.....', '.c...cc...c.', '..c..cc..c..', '...c.cc.c...', '....cccc....', 'cccccbbccccc', 'cccccbbccccc', '....cccc....', '...c.cc.c...', '..c..cc..c..', '.c...cc...c.', '.....cc.....'],
    slow:    ['............', '............', '....LLLL....', '...LLLLLL...', '..LlLLLLLL..', '..LlLLLLLL..', '.LLLLLLLLLL.', '.LLLLLLLLEL.', 'LLLLLLLLLEEL', 'LEEEEEEEEEEL', '.LLLLLLLLLL.', '............'],
    confuse: ['............', '...YYYYY....', '..YY...YY...', '..YY...YY...', '.......YY...', '......YY....', '.....YY.....', '.....YY.....', '............', '.....YY.....', '.....YY.....', '............']
  };
  var iconCache = {};
  function outlineCanvas(c, x, scale, rgb) {
    var d = x.getImageData(0, 0, c.width, c.height), px = d.data, W2 = c.width, H2 = c.height, ol = [];
    var on = function (xx, yy) { return xx >= 0 && yy >= 0 && xx < W2 && yy < H2 && px[(yy * W2 + xx) * 4 + 3] > 0; };
    for (var yy = 0; yy < H2; yy += scale) for (var xx = 0; xx < W2; xx += scale) if (!on(xx, yy) && (on(xx - scale, yy) || on(xx + scale, yy) || on(xx, yy - scale) || on(xx, yy + scale))) ol.push([xx, yy]);
    x.fillStyle = 'rgb(' + (rgb[0] | 0) + ',' + (rgb[1] | 0) + ',' + (rgb[2] | 0) + ')'; ol.forEach(function (q) { x.fillRect(q[0], q[1], scale, scale); });
  }
  /** canvas 12x12*scale with the icon of a power-up (or status: burn, stun, wet, root) */
  A.iconCanvas = function (id, scale) {
    scale = scale || 1; var ck = id + scale; if (iconCache[ck]) return iconCache[ck];
    var c = mk(12 * scale, 12 * scale), x = c.getContext('2d'), pu = C.POWERUPS[id];
    if (ICONS2[id]) {
      ICONS2[id].forEach(function (row, ry) { for (var rx = 0; rx < 12; rx++) { var p = PAL2[row[rx]]; if (!p) continue; x.fillStyle = 'rgb(' + p[0] + ',' + p[1] + ',' + p[2] + ')'; x.fillRect(rx * scale, ry * scale, scale, scale); } });
      outlineCanvas(c, x, scale, [26, 15, 32]);
    } else if (pu && pu.element) {                        // element power-ups show their own orb
      x.imageSmoothingEnabled = false; x.drawImage(A.elementFrame(pu.element, 0), 8, 0, 12, 12, 0, 0, 12 * scale, 12 * scale); outlineCanvas(c, x, scale, [26, 15, 32]);
    } else {
      var col = U.hexToRgb(pu.color), hsl = U.rgbToHsl(col[0], col[1], col[2]);
      var pal = { m: col, h: U.hslToRgb(hsl[0], hsl[1], Math.min(0.9, hsl[2] + 0.2)), s: U.hslToRgb(hsl[0], hsl[1], Math.max(0.12, hsl[2] - 0.22)), w: [255, 255, 255], o: U.hslToRgb(hsl[0], 0.45, 0.12) };
      ICONS[id].forEach(function (row, ry) { for (var rx = 0; rx < 12; rx++) { var p = pal[row[rx]]; if (!p) continue; x.fillStyle = 'rgb(' + (p[0] | 0) + ',' + (p[1] | 0) + ',' + (p[2] | 0) + ')'; x.fillRect(rx * scale, ry * scale, scale, scale); } });
      if (id === 'rapid' || id === 'triple') outlineCanvas(c, x, scale, pal.o);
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
  A.ICON_IDS = Object.keys(C.POWERUPS);
  A.STATUS_ICONS = ['burn', 'stun', 'wet', 'freeze', 'slow', 'confuse'];

  /* ================= Spell elements (cosmetic only) ================= */
  // 20x12 pixel sprites pointing right, 4 animation frames each. Head centre = (14,6). Drawn in code, no image files.
  var EW = 20, EH = 12, HX = 14, HY = 6;
  function pl(x, ctx, px, py, col, a) { if (px < 0 || py < 0 || px >= EW || py >= EH) return; if (a != null) ctx.globalAlpha = a; ctx.fillStyle = col; ctx.fillRect(Math.round(px), Math.round(py), 1, 1); if (a != null) ctx.globalAlpha = 1; }
  function disc(ctx, cx, cy, r, col, a) { for (var y = -r; y <= r; y++) for (var x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) pl(0, ctx, cx + x, cy + y, col, a); }
  function ln(ctx, x0, y0, x1, y1, fn) { var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, er = dx - dy; for (;;) { fn(x0, y0); if (x0 === x1 && y0 === y1) break; var e2 = 2 * er; if (e2 > -dy) { er -= dy; x0 += sx; } if (e2 < dx) { er += dx; y0 += sy; } } }
  var EDRAW = {
    arcane: function (c, e, f) {
      for (var i = 1; i <= 4; i++) pl(0, c, HX - 4 - i * 2 + (f % 2), HY + (i % 2 ? 0 : (f > 1 ? 1 : -1)), e.mid, 0.75 - i * 0.15);
      disc(c, HX, HY, 4, e.dark); disc(c, HX, HY, 3, e.mid); disc(c, HX, HY, f % 2 ? 2 : 1, e.core);
      var a = f * 1.57; pl(0, c, HX + Math.cos(a) * 5, HY + Math.sin(a) * 5, e.core); pl(0, c, HX - Math.cos(a) * 5, HY - Math.sin(a) * 5, e.mid);
    },
    fire: function (c, e, f) {
      for (var cx = 1; cx <= 10; cx++) {
        var t = cx / 10, h = Math.round(0.6 + t * 3.2), wob = Math.round(Math.sin(cx * 1.4 + f * 1.7) * 1.2);
        for (var yy = -h; yy <= h; yy++) { var col = Math.abs(yy) > h * 0.6 ? (t < 0.5 ? e.dark : e.mid) : (t < 0.35 ? e.dark : (t < 0.7 ? e.mid : '#ffd24a')); pl(0, c, cx, HY + yy + wob, col, 0.5 + 0.5 * t); }
      }
      disc(c, HX, HY, 4, e.dark); disc(c, HX, HY, 3, e.mid); disc(c, HX, HY, 2, e.core);
      pl(0, c, 4 + f * 2, 1 + (f % 2), '#ffd24a'); pl(0, c, 8 - f, 10 - (f % 2), '#ff9a2e');
    },
    water: function (c, e, f) {
      for (var i = 0; i < 3; i++) { var x = 10 - i * 3.2, y = HY + Math.sin(f * 1.57 + i * 2.1) * 2.2; pl(0, c, x, y, e.mid); pl(0, c, x - 1, y, e.core, 0.7); if (i === 0) pl(0, c, x, y + 1, e.dark); }
      disc(c, HX, HY, 4, e.dark); disc(c, HX, HY, 3, e.mid); pl(0, c, HX - 2, HY - 2, e.core); pl(0, c, HX - 1, HY - 2, e.core); pl(0, c, HX - 2, HY - 1, e.core); pl(0, c, HX + 1, HY + 2, e.core, 0.6);
    },
    wind: function (c, e, f) {
      [3, 6, 9].forEach(function (y, r) { var len = 3 + ((f + r * 2) % 4) * 1.8; for (var k = 0; k < len; k++) pl(0, c, HX - 5 - k, y - (k > len * 0.7 ? 0 : 0) + (r === 1 ? 0 : (r === 0 ? 1 : -1) * (k > len * 0.6 ? 1 : 0)), k < 2 ? e.core : e.mid, 1 - k / len * 0.85); });
      for (var a = -1.2; a <= 1.2; a += 0.18) { var x = HX + Math.cos(a) * 4, y = HY + Math.sin(a) * 4; pl(0, c, x, y, e.core); pl(0, c, x - 1, y, e.mid); }
      pl(0, c, HX + 1, HY, e.core); pl(0, c, HX, HY - 1 + (f % 2) * 2, e.mid);
    },
    lightning: function (c, e, f) {
      var OFF = [[0, -2, 2, -2, 1, 0], [0, 2, -2, 2, -1, 0], [0, -1, 2, -2, 2, 0], [0, 2, -1, 1, -2, 0]][f], XS = [1, 4, 7, 10, 13, 16], pts = [];
      XS.forEach(function (x, i) { pts.push([x, HY + OFF[i]]); });
      for (var i = 0; i < pts.length - 1; i++) ln(c, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], function (x, y) { pl(0, c, x, y - 1, e.dark, 0.5); pl(0, c, x, y + 1, e.dark, 0.5); pl(0, c, x, y, e.mid); });
      for (i = 0; i < pts.length - 1; i++) ln(c, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], function (x, y) { pl(0, c, x, y, e.core); });
      disc(c, 17, HY, 2, e.mid); disc(c, 17, HY, 1, e.core); pl(0, c, 5 + f * 3, 1 + f, e.core); pl(0, c, 12 - f * 2, 10 - f, e.mid);
    },
    earth: function (c, e, f) {
      var ROCK = ['..XXXX..', '.XXXXXX.', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', '.XXXXXX.', '..XXXX..'];
      ROCK.forEach(function (row, y) { for (var x = 0; x < 8; x++) if (row[x] === 'X') { var sh = x + y; pl(0, c, HX - 4 + x, HY - 3 + y, sh < 5 ? e.core : (sh > 9 ? e.dark : e.mid)); } });
      pl(0, c, HX - 1, HY - 1, e.dark); pl(0, c, HX + 1, HY + 1, e.dark); pl(0, c, HX - 2, HY + 1, e.dark);
      [[9, 3], [6, 8], [3, 5], [11, 10]].forEach(function (q, i) { pl(0, c, q[0] - ((f + i) % 3), q[1] + ((f + i * 2) % 3) - 1, i % 2 ? e.mid : e.dark); });
      pl(0, c, 2 + f, 6, e.mid, 0.5);
    },
    ice: function (c, e, f) {
      var ROWS = { 0: [4, 19], 1: [6, 16], 2: [8, 13], 3: [10, 11] };
      for (var dy = -3; dy <= 3; dy++) { var r = ROWS[Math.abs(dy)]; for (var x = r[0]; x <= r[1]; x++) pl(0, c, x, HY + dy, dy < 0 ? (x % 5 === 0 ? e.core : e.mid) : (dy === 0 ? e.core : e.dark)); }
      for (x = 4; x <= 18; x += 3) pl(0, c, x, HY, '#ffffff'); pl(0, c, 19, HY, '#ffffff');
      [[2, 2], [5, 9], [1, 6], [8, 1]].forEach(function (q, i) { if ((f + i) % 2 === 0) { pl(0, c, q[0], q[1], '#ffffff'); pl(0, c, q[0] - 1, q[1], e.mid, 0.6); pl(0, c, q[0] + 1, q[1], e.mid, 0.6); pl(0, c, q[0], q[1] - 1, e.mid, 0.6); pl(0, c, q[0], q[1] + 1, e.mid, 0.6); } });
    },
    dark: function (c, e, f) {
      for (var i = 0; i < 3; i++) { var bx = 9 - i * 3.6 + Math.sin(f * 1.57 + i) * 1.2, by = HY + Math.cos(f * 1.3 + i * 2) * 2; disc(c, bx, by, i === 0 ? 2 : 1, i % 2 ? e.dark : e.mid, 0.7 - i * 0.18); }
      disc(c, HX, HY, 4, e.dark); for (var a = 0; a < 6.3; a += 0.4) pl(0, c, HX + Math.cos(a) * 4, HY + Math.sin(a) * 4, e.mid);
      pl(0, c, HX, HY, e.core); pl(0, c, HX + 1, HY, e.core); pl(0, c, HX - 1, HY - 1 + (f % 2), e.mid);
    },
    light: function (c, e, f) {
      var len = [5, 4, 5, 3][f];
      for (var k = -len; k <= len; k++) { var al = 1 - Math.abs(k) / (len + 1) * 0.55; pl(0, c, HX + k, HY, e.core, al); pl(0, c, HX, HY + k, e.core, al); }
      [[-2, -2], [2, -2], [-2, 2], [2, 2]].forEach(function (d) { pl(0, c, HX + d[0], HY + d[1], e.mid, f % 2 ? 0.9 : 0.5); });
      disc(c, HX, HY, 3, e.mid, 0.6); disc(c, HX, HY, 2, e.core);
      [[8, 3], [5, 8], [2, 5]].forEach(function (q, i) { if ((f + i) % 2) { pl(0, c, q[0], q[1], e.core); pl(0, c, q[0] - 1, q[1], e.mid, 0.5); pl(0, c, q[0] + 1, q[1], e.mid, 0.5); } });
    },
    slime: function (c, e, f) {
      // trailing goo drips
      [[9, HY + 2 + (f % 2)], [6, HY + 3 + ((f + 1) % 3)], [3, HY + 2 + ((f + 2) % 2)]].forEach(function (q, i) { pl(0, c, q[0], q[1], e.mid, 0.85 - i * 0.2); pl(0, c, q[0], q[1] + 1, e.dark, 0.7 - i * 0.2); pl(0, c, q[0] - 1, q[1] - 1, e.core, 0.5); });
      pl(0, c, 8 - (f % 2), HY - 1, e.mid, 0.6); pl(0, c, 5, HY, e.dark, 0.5);
      // wobbling blob (squashes a little each frame)
      var rw = 4 + (f % 2 ? 1 : 0), rh = 4 - (f % 2 ? 1 : 0);
      for (var y = -rh; y <= rh; y++) for (var x = -rw; x <= rw; x++) { var d = (x * x) / (rw * rw) + (y * y) / (rh * rh); if (d <= 1.05) pl(0, c, HX + x, HY + y, d > 0.62 ? e.dark : e.mid); }
      pl(0, c, HX - 2, HY - 2, e.core); pl(0, c, HX - 1, HY - 2, e.core); pl(0, c, HX - 2, HY - 1, e.core); pl(0, c, HX + 2, HY + 1, e.core, 0.6);
      pl(0, c, HX + 1, HY - rh - 1 + (f % 2), e.mid, 0.9);
    }
  };
  var elCache = {};
  /** canvas 20x12 for element id, animation frame f (0-3) */
  A.elementFrame = function (id, f) {
    var k = id + f; if (elCache[k]) return elCache[k];
    var c = mk(EW, EH), x = c.getContext('2d'); EDRAW[id](x, C.ELEMENTS[id], f); return (elCache[k] = c);
  };
  /** {id: [BitmapData x4]} for Phaser sprites */
  A.buildElementTextures = function (game) {
    var out = {};
    C.ELEMENT_ORDER.forEach(function (id) { out[id] = [0, 1, 2, 3].map(function (f) { var b = game.make.bitmapData(EW, EH); b.ctx.imageSmoothingEnabled = false; b.ctx.drawImage(A.elementFrame(id, f), 0, 0); b.dirty = true; return b; }); });
    return out;
  };
  A.ELEMENT_HEAD = { x: HX / EW, y: HY / EH };
})(window);
