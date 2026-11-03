/*
 * Procedural map generator. Pure functions, no Phaser. Works in browser and Node (tools/tests).
 * grid[y][x]: 1 = floor, 0 = void/wall. Everything that is not floor is solid.
 *
 * Styles:
 *   maze  - Labyrinth: grid of 4-wide corridors separated by 2-tile walls (TankTrouble feel), with loops and open rooms.
 *   rooms - Chambers: BSP rooms joined by 4-wide corridors.
 *   cave  - Caverns: the original branching-corridor generator (cleaned up).
 *   arena - Colosseum: open floor with mirror-symmetric pillars (fair for both players).
 */
(function (root) {
  var MD = root.MD = root.MD || {};
  var U = MD.util || require('./util.js') && root.MD.util;

  var MARGIN = 2;

  function makeGrid(W, H) { var g = []; for (var y = 0; y < H; y++) g.push(new Uint8Array(W)); return g; }
  function rect(g, x0, y0, w, h, v) {
    for (var y = y0; y < y0 + h; y++) { if (y < 0 || y >= g.length) continue;
      for (var x = x0; x < x0 + w; x++) { if (x < 0 || x >= g[0].length) continue; g[y][x] = v; } }
  }
  function floorAt(g, x, y) { return y >= 0 && y < g.length && x >= 0 && x < g[0].length && g[y][x] === 1; }


  /* ---------- loops ---------- */
  /** Void islands fully enclosed by floor. Each one is a loop you can run around. Returns [{size}] */
  function holes(g) {
    var H = g.length, W = g[0].length, seen = makeGrid(W, H), q = [], out = [], x, y;
    function push(px, py) { if (px >= 0 && py >= 0 && px < W && py < H && g[py][px] === 0 && !seen[py][px]) { seen[py][px] = 1; q.push([px, py]); } }
    for (x = 0; x < W; x++) { push(x, 0); push(x, H - 1); } for (y = 0; y < H; y++) { push(0, y); push(W - 1, y); }
    var drain = function () { while (q.length) { var c = q.pop(); push(c[0] + 1, c[1]); push(c[0] - 1, c[1]); push(c[0], c[1] + 1); push(c[0], c[1] - 1); } };
    drain();
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (g[y][x] === 0 && !seen[y][x]) { var n = 0; seen[y][x] = 1; q.push([x, y]);
      while (q.length) { var c = q.pop(); n++; push(c[0] + 1, c[1]); push(c[0] - 1, c[1]); push(c[0], c[1] + 1); push(c[0], c[1] - 1); } out.push({ size: n }); }
    return out;
  }
  function bigHoles(g, min) { return holes(g).filter(function (h) { return h.size >= (min || 6); }).length; }
  /** fill tiny enclosed void specks (1-5 tiles): they look like glitches and cannot be walked around meaningfully */
  function fillSpecks(g) {
    var H = g.length, W = g[0].length, seen = makeGrid(W, H);
    function flood(sx, sy) { var q = [[sx, sy]], cells = [], touch = false; seen[sy][sx] = 1;
      while (q.length) { var c = q.pop(); cells.push(c); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var nx = c[0] + d[0], ny = c[1] + d[1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) { touch = true; return; } if (g[ny][nx] === 0 && !seen[ny][nx]) { seen[ny][nx] = 1; q.push([nx, ny]); } }); }
      return { cells: cells, touch: touch }; }
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) if (g[y][x] === 0 && !seen[y][x]) { var f = flood(x, y); if (!f.touch && f.cells.length < 6) f.cells.forEach(function (c) { g[c[1]][c[0]] = 1; }); }
  }
  function copyGrid(g) { return g.map(function (r) { return new Uint8Array(r); }); }
  /** carve an L-shaped corridor (width cw) between two points; horizontalFirst chooses the elbow */
  function carveL(g, x1, y1, x2, y2, cw, hFirst) {
    var o = (cw >> 1) - 1;
    if (hFirst) { rect(g, Math.min(x1, x2) - o, y1 - o, Math.abs(x2 - x1) + cw, cw, 1); rect(g, x2 - o, Math.min(y1, y2) - o, cw, Math.abs(y2 - y1) + cw, 1); }
    else { rect(g, x1 - o, Math.min(y1, y2) - o, cw, Math.abs(y2 - y1) + cw, 1); rect(g, Math.min(x1, x2) - o, y2 - o, Math.abs(x2 - x1) + cw, cw, 1); }
  }
  /**
   * Add corridors between point pairs until the map has `target` real loops. A corridor is only kept if it creates a NEW enclosed island
   * (otherwise it would just widen the map). Returns the grid with loops applied (mutates g).
   */
  function addLoops(g, pts, target, rnd, top, cw, maxD) {
    var tries = 0, cands = [];
    for (var i = 0; i < pts.length; i++) for (var j = i + 1; j < pts.length; j++) { var d = Math.abs(pts[i].x - pts[j].x) + Math.abs(pts[i].y - pts[j].y); if (d >= 8 && d <= maxD) cands.push([pts[i], pts[j], d]); }
    U.shuffle(cands, rnd);
    var base = bigHoles(g, 8);
    for (var k = 0; k < cands.length && base < target && tries < 60; k++) {
      var c = cands[k]; for (var v = 0; v < 2 && base < target; v++) {
        tries++; var t = copyGrid(g); carveL(t, c[0].x, c[0].y, c[1].x, c[1].y, cw, v === 0);
        // keep margins: corridor must stay inside the playable area
        var ok = true; for (var y = 0; y < top && ok; y++) for (var x = 0; x < t[0].length; x++) if (t[y][x] === 1 && g[y][x] !== 1) { ok = false; break; }
        if (!ok) continue; var nb = bigHoles(t, 8);
        if (nb > base) { for (var yy = 0; yy < g.length; yy++) g[yy].set(t[yy]); base = nb; break; }
      }
    }
    return base;
  }

  /* ---------- Labyrinth ---------- */
  // A real maze: 3-wide corridors, 2-thick walls, one long winding route (recursive backtracker) with only a few shortcuts (~10% braid),
  // so there are many dead ends. Spawns are chosen by walking distance, so a duel is never a single endless chase.
  function genMaze(W, H, top, rnd) {
    var g = makeGrid(W, H), cw = 3, wt = 2, pitch = cw + wt;
    var uw = W - 2 * MARGIN, uh = H - top - MARGIN;
    var cols = Math.max(5, Math.floor((uw + wt) / pitch)), rows = Math.max(4, Math.floor((uh + wt) / pitch));
    var spanW = cols * cw + (cols - 1) * wt, spanH = rows * cw + (rows - 1) * wt;
    var ox = Math.floor((W - spanW) / 2), oy = top + Math.floor((uh - spanH) / 2);
    var E = [], S = [], vis = [];
    for (var c = 0; c < cols; c++) { E.push(new Uint8Array(rows)); S.push(new Uint8Array(rows)); vis.push(new Uint8Array(rows)); }
    var stack = [[Math.floor(rnd() * cols), Math.floor(rnd() * rows)]];
    vis[stack[0][0]][stack[0][1]] = 1;
    while (stack.length) {
      var cur = stack[stack.length - 1], cx = cur[0], cy = cur[1], nb = [];
      if (cx > 0 && !vis[cx - 1][cy]) nb.push([cx - 1, cy, 'W']);
      if (cx < cols - 1 && !vis[cx + 1][cy]) nb.push([cx + 1, cy, 'E']);
      if (cy > 0 && !vis[cx][cy - 1]) nb.push([cx, cy - 1, 'N']);
      if (cy < rows - 1 && !vis[cx][cy + 1]) nb.push([cx, cy + 1, 'S']);
      if (!nb.length) { stack.pop(); continue; }
      var n = nb[Math.floor(rnd() * nb.length)];
      if (n[2] === 'E') E[cx][cy] = 1; else if (n[2] === 'W') E[n[0]][n[1]] = 1;
      else if (n[2] === 'S') S[cx][cy] = 1; else S[n[0]][n[1]] = 1;
      vis[n[0]][n[1]] = 1; stack.push([n[0], n[1]]);
    }
    // a few shortcuts (loops) so the maze can be flanked, but it must still feel like a maze
    for (c = 0; c < cols; c++) for (var r = 0; r < rows; r++) {
      if (c < cols - 1 && !E[c][r] && rnd() < 0.10) E[c][r] = 1;
      if (r < rows - 1 && !S[c][r] && rnd() < 0.10) S[c][r] = 1;
    }
    for (c = 0; c < cols; c++) for (r = 0; r < rows; r++) {
      var px = ox + c * pitch, py = oy + r * pitch;
      rect(g, px, py, cw, cw, 1);
      if (c < cols - 1 && E[c][r]) rect(g, px + cw, py, wt, cw, 1);
      if (r < rows - 1 && S[c][r]) rect(g, px, py + cw, cw, wt, 1);
    }
    // spawn cells by walking distance through the maze
    function walk(sx, sy) {
      var d = []; for (var i = 0; i < cols; i++) d.push(new Int16Array(rows).fill(-1)); d[sx][sy] = 0; var q = [[sx, sy]], far = 0;
      for (var h = 0; h < q.length; h++) { var x = q[h][0], y = q[h][1], k = d[x][y];
        var nx = [[x + 1, y, x < cols - 1 && E[x][y]], [x - 1, y, x > 0 && E[x - 1][y]], [x, y + 1, y < rows - 1 && S[x][y]], [x, y - 1, y > 0 && S[x][y - 1]]];
        nx.forEach(function (m) { if (m[2] && d[m[0]][m[1]] < 0) { d[m[0]][m[1]] = k + 1; far = Math.max(far, k + 1); q.push([m[0], m[1]]); } }); }
      return { d: d, far: far };
    }
    var ax = Math.floor(rnd() * cols), ay = Math.floor(rnd() * rows), wk = walk(ax, ay), cand = [];
    for (c = 0; c < cols; c++) for (r = 0; r < rows; r++) { var dd = wk.d[c][r]; if (dd >= Math.max(8, wk.far * 0.55) && Math.hypot((c - ax) * pitch, (r - ay) * pitch) >= Math.min(spanW, spanH) * 0.45) cand.push([c, r]); }
    if (!cand.length) for (c = 0; c < cols; c++) for (r = 0; r < rows; r++) if (wk.d[c][r] === wk.far) cand.push([c, r]);
    var bc = cand[Math.floor(rnd() * cand.length)], center = function (cc, rr2) { return { tx: ox + cc * pitch + 1, ty: oy + rr2 * pitch + 1 }; };
    return { g: g, spawnHints: [center(ax, ay), center(bc[0], bc[1])] };
  }

  /* ---------- Chambers (BSP) ---------- */
  function genRooms(W, H, top, rnd) {
    var g = makeGrid(W, H), reps = [];
    function corridor(a, b) {
      var cwid = 4, x1 = a.cx, y1 = a.cy, x2 = b.cx, y2 = b.cy;
      rect(g, Math.min(x1, x2) - 1, y1 - 2, Math.abs(x2 - x1) + cwid, cwid, 1);
      rect(g, x2 - 2, Math.min(y1, y2) - 1, cwid, Math.abs(y2 - y1) + cwid, 1);
    }
    function split(x, y, w, h, depth) {
      var canH = w >= (W < 56 ? 22 : 30), canV = h >= (H < 32 ? 15 : 22), room;
      if (depth > 4 || (!canH && !canV) || (depth > 1 && rnd() < 0.15)) {
        var rw = Math.max(9, w - 4 - Math.floor(rnd() * 4)), rh = Math.max(7, h - 4 - Math.floor(rnd() * 3));
        rw = Math.min(rw, w - 2); rh = Math.min(rh, h - 2);
        var rx = x + 1 + Math.floor(rnd() * Math.max(1, w - rw - 1)), ry = y + 1 + Math.floor(rnd() * Math.max(1, h - rh - 1));
        rect(g, rx, ry, rw, rh, 1);
        room = { cx: rx + (rw >> 1), cy: ry + (rh >> 1), rx: rx, ry: ry, rw: rw, rh: rh };
        reps.push(room); return room;
      }
      var vertical = canH && (!canV || (w / h) * rnd() * 2 > 1);
      var ra, rb;
      if (vertical) { var s = Math.floor(w * (0.4 + rnd() * 0.2)); ra = split(x, y, s, h, depth + 1); rb = split(x + s, y, w - s, h, depth + 1); }
      else { var s2 = Math.floor(h * (0.4 + rnd() * 0.2)); ra = split(x, y, w, s2, depth + 1); rb = split(x, y + s2, w, h - s2, depth + 1); }
      corridor(ra, rb);
      return rnd() < 0.5 ? ra : rb;
    }
    split(MARGIN, top, W - 2 * MARGIN, H - top - MARGIN, 0);
    // loops: join rooms that are already connected another way, so there is always a way around (never a single path)
    addLoops(g, reps.map(function (r) { return { x: r.cx, y: r.cy }; }), 3, rnd, top, 4, 90);
    var sorted = reps.slice().sort(function (p, q) { return (p.cx + p.cy) - (q.cx + q.cy); });
    var flip = rnd() < 0.5;
    var A = sorted[0], B = sorted[sorted.length - 1];
    if (flip) { sorted.sort(function (p, q) { return (q.cx - q.cy) - (p.cx - p.cy); }); A = sorted[0]; B = sorted[sorted.length - 1]; }
    return { g: g, roomCount: reps.length, spawnHints: [{ tx: A.cx, ty: A.cy }, { tx: B.cx, ty: B.cy }] };
  }

  /* ---------- Caverns (port of the original generator) ---------- */
  function genCave(W, H, top, rnd) {
    var g = makeGrid(W, H), cwid = 5, minX = 3, maxX = W - 3, minY = top, maxY = H - 3;
    var sx = Math.floor(W / 2), sy = Math.floor((H + top) / 2);
    function stamp(x, y) { for (var w = 0; w < cwid; w++) for (var h = 0; h < cwid; h++) { var tx = x + w, ty = y + h; if (tx >= minX && tx < maxX && ty >= minY && ty < maxY) g[ty][tx] = 1; } }
    stamp(sx, sy);
    var paths = [{ x: sx, y: sy, dir: -1 }], count = 0;
    while (paths.length && count < 140) {
      var p = paths.shift(), len = 10 + Math.floor(rnd() * 14), dir = Math.floor(rnd() * 4);
      if (p.dir !== -1) { var r = rnd(); dir = r < 0.55 ? p.dir : (r < 0.8 ? (p.dir + 1) % 4 : (p.dir + 3) % 4); }
      var x = p.x, y = p.y, dx = [0, 1, 0, -1][dir], dy = [-1, 0, 1, 0][dir];
      for (var s = 0; s < len; s++) {
        x += dx; y += dy; stamp(x, y);
        if (s > 5 && rnd() < 0.22) paths.push({ x: x, y: y, dir: dir });
      }
      if (rnd() < 0.8) paths.push({ x: x, y: y, dir: dir });
      count++;
    }
    for (var k = 0; k < 12; k++) {
      var rx = minX + 4 + Math.floor(rnd() * (W - 14)), ry = minY + 3 + Math.floor(rnd() * (H - top - 10));
      if (floorAt(g, rx, ry) || floorAt(g, rx + 3, ry + 3)) rect(g, rx, ry, 7 + Math.floor(rnd() * 5), 6 + Math.floor(rnd() * 4), 1);
    }
    // loops: pick floor points that are close together but far apart by path, and join them
    var fl = []; for (var fy = minY + 3; fy < maxY - 3; fy += 4) for (var fx = minX + 3; fx < maxX - 3; fx += 4) if (g[fy][fx] === 1) fl.push({ x: fx, y: fy });
    addLoops(g, fl, 4, rnd, top, 4, 34);
    // smooth: kill 1-tile spikes and fill 1-tile notches (keeps art tidy, avoids unwinnable slivers)
    for (var pass = 0; pass < 3; pass++) for (var yy = 1; yy < H - 1; yy++) for (var xx = 1; xx < W - 1; xx++) {
      var n4 = (g[yy - 1][xx] + g[yy + 1][xx] + g[yy][xx - 1] + g[yy][xx + 1]);
      if (g[yy][xx] === 1 && n4 <= 1) g[yy][xx] = 0;
      else if (g[yy][xx] === 0 && n4 >= 3 && yy >= minY && yy < maxY && xx >= minX && xx < maxX) g[yy][xx] = 1;
    }
    return { g: g, spawnHints: null };
  }

  /* ---------- Colosseum ---------- */
  function genArena(W, H, top, rnd) {
    var g = makeGrid(W, H), x0 = MARGIN, y0 = top, w = W - 2 * MARGIN, h = H - top - MARGIN;
    rect(g, x0, y0, w, h, 1);
    var mirrorV = rnd() < 0.5, occ = makeGrid(W, H), shapes = [[2, 2], [2, 4], [4, 2], [3, 3], [2, 6], [6, 2], [4, 4], [2, 3], [3, 2]];
    var count = 5 + Math.floor(rnd() * 4), cxm = Math.floor(W / 2);
    function free(x, y, sw, sh) {
      for (var yy = y - 3; yy < y + sh + 3; yy++) for (var xx = x - 3; xx < x + sw + 3; xx++) if (xx >= 0 && xx < W && yy >= 0 && yy < H && occ[yy][xx]) return false;
      return true;
    }
    function put(x, y, sw, sh) { rect(g, x, y, sw, sh, 0); rect(occ, x, y, sw, sh, 1); }
    for (var k = 0; k < count * 6 && count > 0; k++) {
      var sh = shapes[Math.floor(rnd() * shapes.length)], sw = sh[0], hh = sh[1];
      var x = x0 + 5 + Math.floor(rnd() * (cxm - x0 - 5 - sw - 1)), y = y0 + 3 + Math.floor(rnd() * (h - 6 - hh));
      // keep spawn lanes (left/right middle) open
      if (x < x0 + 9 && y > y0 + h / 2 - 7 && y < y0 + h / 2 + 7) continue;
      var mx = W - x - sw, my = mirrorV ? (y0 + y0 + h - y - hh) : y;
      if (!free(x, y, sw, hh) || !free(mx, my, sw, hh)) continue;
      put(x, y, sw, hh); put(mx, my, sw, hh); count--;
    }
    if (rnd() < 0.6) { var cs = 3 + 2 * Math.floor(rnd() * 2); put(cxm - (cs >> 1), y0 + (h >> 1) - (cs >> 1), cs, cs); }
    var m = Math.floor((y0 + h / 2));
    return { g: g, spawnHints: [{ tx: x0 + 5, ty: m }, { tx: W - x0 - 6, ty: m }] };
  }

  /* ---------- common ---------- */
  function floodFrom(g, sx, sy) {
    var H = g.length, W = g[0].length, seen = makeGrid(W, H), q = [[sx, sy]]; seen[sy][sx] = 1;
    while (q.length) { var c = q.pop(), x = c[0], y = c[1];
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var nx = x + d[0], ny = y + d[1];
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && g[ny][nx] === 1 && !seen[ny][nx]) { seen[ny][nx] = 1; q.push([nx, ny]); } }); }
    return seen;
  }
  function clearAround(g, x, y, r) { for (var yy = y - r; yy <= y + r; yy++) for (var xx = x - r; xx <= x + r; xx++) if (!floorAt(g, xx, yy)) return false; return true; }
  function nearestClear(g, tx, ty, r) {
    var best = null, bd = 1e9;
    for (var y = r; y < g.length - r; y++) for (var x = r; x < g[0].length - r; x++) {
      if (g[y][x] !== 1) continue; var d = (x - tx) * (x - tx) + (y - ty) * (y - ty);
      if (d < bd && clearAround(g, x, y, r)) { bd = d; best = { tx: x, ty: y }; }
    }
    return best;
  }

  /**
   * opts: { tilesX, tilesY, style: 'maze'|'rooms'|'cave'|'arena', seed, topMargin }
   * returns { tilesX, tilesY, grid, style, seed, spawns:[{tx,ty},{tx,ty}], floorCount }
   */
  function generate(opts) {
    var W = opts.tilesX, H = opts.tilesY, top = opts.topMargin == null ? 4 : opts.topMargin;
    var style = opts.style || 'maze', seed = opts.seed == null ? U.randSeed() : opts.seed;
    var gens = { maze: genMaze, rooms: genRooms, cave: genCave, arena: genArena };
    for (var attempt = 0; attempt < 40; attempt++) {
      var rnd = U.rng(seed + attempt * 7919), use = attempt < 30 ? style : 'arena';
      var res = gens[use](W, H, top, rnd), g = res.g;
      // hard border: nothing may touch the screen edge or the HUD strip (some generators carve rectangles without bounds)
      for (var by = 0; by < H; by++) for (var bx = 0; bx < W; bx++) if (bx < MARGIN || bx >= W - MARGIN || by < top || by >= H - MARGIN) g[by][bx] = 0;
      // spawns
      var hints = res.spawnHints;
      if (!hints) {
        var diag = rnd() < 0.5;
        hints = [{ tx: Math.floor(W * 0.16), ty: Math.floor(H * (diag ? 0.28 : 0.5)) }, { tx: Math.floor(W * 0.84), ty: Math.floor(H * (diag ? 0.76 : 0.5)) }];
      }
      var s1 = nearestClear(g, hints[0].tx, hints[0].ty, 1), s2 = nearestClear(g, hints[1].tx, hints[1].ty, 1);
      if (!s1 || !s2) continue;
      var seen = floodFrom(g, s1.tx, s1.ty);
      if (!seen[s2.ty][s2.tx]) continue;
      fillSpecks(g);
      var loops = bigHoles(g, 6);
      if (use === 'cave' && loops < 2) continue;
      if (use === 'rooms' && loops < (res.roomCount >= 4 ? 2 : 1)) continue;
      if (use === 'maze' && loops < 1) continue;
      var floor = 0;
      for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) { if (g[y][x] === 1 && !seen[y][x]) g[y][x] = 0; if (g[y][x] === 1) floor++; }
      if (floor / (W * H) < 0.28) continue;
      var dist = Math.hypot(s1.tx - s2.tx, s1.ty - s2.ty);
      if (dist < Math.min(W, H) * 0.45) continue;
      return { tilesX: W, tilesY: H, grid: g, style: use, seed: seed + attempt * 7919, spawns: [s1, s2], floorCount: floor, loops: loops };
    }
    throw new Error('mapgen: could not build a valid map');
  }

  MD.map = { generate: generate, floodFrom: floodFrom, floorAt: floorAt, loops: function (g) { return bigHoles(g, 6); } };
  if (typeof module !== 'undefined') module.exports = MD.map;
})(typeof window !== 'undefined' ? window : globalThis);
