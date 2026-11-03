/*
 * Derive the autotile lookup table from the ORIGINAL renderer (tools/legacy/main.legacy.js).
 *
 * Why: the original wall/corner artwork is placed by ~900 lines of multi-pass heuristics.
 * Instead of re-guessing them, we run the original code on many maps (headless, mocked Phaser),
 * record the stack of tile sprites that ends up in every cell, and key it by the 3x3 floor
 * neighbourhood. The new engine then does ONE lookup per cell.
 *
 * Usage: node tools/derive-autotile.js [mapCount=40] > js/autotile-data.js
 */
const fs = require('fs'), vm = require('vm'), path = require('path');
const N = parseInt(process.argv[2] || '40', 10);
const src = fs.readFileSync(path.join(__dirname, 'legacy', 'main.legacy.js'), 'utf8');

const ctx = vm.createContext({
  console: { log() {}, error() {}, warn() {} },
  Phaser: { Keyboard: new Proxy({}, { get: () => 0 }) },
  window: { addEventListener() {} }, document: {}, setTimeout() {}, Math, Date,
});
vm.runInContext(src, ctx);

const groupsInOrder = [];
function mkGroup() {
  const g = { children: [], create(x, y, key) {
    const s = { x, y, key, anchor: { set() {} }, width: 0, height: 0, body: null };
    g.children.push(s); return s; }, forEach(fn) { g.children.forEach(fn); } };
  groupsInOrder.push(g); return g;
}
ctx.game = { add: { group: mkGroup }, physics: { arcade: { enable(s) { s.body = { immovable: false }; } } } };

const T = 16;
const table = new Map();          // 9-bit mask -> Map(stack -> count)
const table13 = new Map();        // 13-bit mask (adds N2,S2,W2,E2) -> Map(stack -> count)
const stackKey = (arr) => arr.join('+');

function record(grid, tilesY, tilesX) {
  // cell -> list of [groupIndex,key]
  const cells = new Map();
  groupsInOrder.forEach((g, gi) => g.children.forEach((s) => {
    if (gi === 0) return; // backgroundTiles = floor variants
    const j = Math.floor(s.x / T), i = Math.floor(s.y / T);
    const k = i * tilesX + j; if (!cells.has(k)) cells.set(k, new Map());
    cells.get(k).set(gi + ':' + s.key, [gi, s.key]);
  }));
  const fl = (i, j) => (i >= 0 && i < tilesY && j >= 0 && j < tilesX && grid[i][j] === 1) ? 1 : 0;
  for (let i = 0; i < tilesY; i++) for (let j = 0; j < tilesX; j++) {
    let mask = 0, b = 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { mask |= fl(i + di, j + dj) << b; b++; }
    const st = cells.has(i * tilesX + j) ? [...cells.get(i * tilesX + j).values()].sort((a, b2) => a[0] - b2[0]).map((x) => x[1]) : [];
    const mask13 = mask | (fl(i - 2, j) << 9) | (fl(i + 2, j) << 10) | (fl(i, j - 2) << 11) | (fl(i, j + 2) << 12);
    const sk = stackKey(st);
    for (const [t, key] of [[table, mask], [table13, mask13]]) {
      if (!t.has(key)) t.set(key, new Map());
      const m = t.get(key); m.set(sk, (m.get(sk) || 0) + 1);
    }
  }
}

function runOn(grid) {
  groupsInOrder.length = 0;
  ctx.mapGrid = grid;
  vm.runInContext('generateBackgroundTiles()', ctx);
  record(grid, ctx.tilesY, ctx.tilesX);
}

// 1) legacy cave maps
for (let n = 0; n < N; n++) { vm.runInContext('generateOrganicMap()', ctx); runOn(ctx.mapGrid); }
// 2) synthetic shapes so rare configs (pillars, rooms, thin walls) are covered too
const Y = ctx.tilesY, X = ctx.tilesX;
function blank() { return Array.from({ length: Y }, () => new Array(X).fill(0)); }
function synth(seed) {
  const g = blank(); let s = seed;
  const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 6; i < Y - 6; i++) for (let j = 6; j < X - 6; j++) g[i][j] = 1;
  const kind = seed % 4;
  for (let k = 0; k < 40; k++) {
    const w = 1 + Math.floor(r() * (kind === 0 ? 2 : 6)), h = 1 + Math.floor(r() * (kind === 1 ? 2 : 6));
    const x0 = 8 + Math.floor(r() * (X - 20)), y0 = 8 + Math.floor(r() * (Y - 20));
    for (let i = y0; i < y0 + h; i++) for (let j = x0; j < x0 + w; j++) g[i][j] = 0;
  }
  if (kind === 3) for (let k = 0; k < 60; k++) { const i = 7 + Math.floor(r() * (Y - 14)), j = 7 + Math.floor(r() * (X - 14)); g[i][j] = r() < .5 ? 0 : 1; }
  return g;
}
for (let n = 0; n < Math.max(8, N / 3); n++) runOn(synth(n + 1));
// 3) every new generator style at several screen sizes (these are the maps the game will actually render)
globalThis.MD = {}; require('../js/util.js'); const MG = require('../js/mapgen.js');
const SIZES = [[64, 36], [88, 50], [112, 63], [64, 28], [48, 30]];
const PER = Math.max(3, Math.floor(N / 6));
for (const [w, h] of SIZES) for (const style of ['maze', 'rooms', 'cave', 'arena']) for (let k = 0; k < PER; k++) {
  const m = MG.generate({ tilesX: w, tilesY: h, style, seed: 1000 + k * 17 });
  ctx.tilesX = w; ctx.tilesY = h; runOn(m.grid.map((r) => Array.from(r)));
}
ctx.tilesX = 88; ctx.tilesY = 88;

function build(t, label) {
  let total = 0, agree = 0, ambiguous = 0; const o = {};
  for (const [mask, m] of t) {
    let best = null, bc = -1, sum = 0;
    for (const [k, c] of m) { sum += c; if (c > bc) { bc = c; best = k; } }
    total += sum; agree += bc; if (m.size > 1) ambiguous++;
    o[mask] = best === '' ? [] : best.split('+');
  }
  console.error(`${label}: configs=${t.size} ambiguous=${ambiguous} cellAgreement=${(100 * agree / total).toFixed(4)}%`);
  return o;
}
console.error(`maps=${N}`);
const o9 = build(table, '9bit '), o13 = build(table13, '13bit');
process.stdout.write('/* GENERATED by tools/derive-autotile.js from the original renderer. Do not edit by hand.\n * AUTOTILE13 key = 13-bit mask: bits0-8 = floor cells of the 3x3 neighbourhood (bit0 = top-left ... bit8 = bottom-right),\n * bits9-12 = floor at N2,S2,W2,E2. AUTOTILE9 = 9-bit fallback. Value = ordered tile keys (bottom to top). */\nwindow.AUTOTILE9 = ' + JSON.stringify(o9) + ';\nwindow.AUTOTILE13 = ' + JSON.stringify(o13) + ';\n');
