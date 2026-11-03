/* Held-out check: compare js/autotile-data.js lookups with the ORIGINAL renderer on maps never used for derivation. */
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'legacy', 'main.legacy.js'), 'utf8');
const ctx = vm.createContext({ console: { log() {}, error() {}, warn() {} }, Phaser: { Keyboard: new Proxy({}, { get: () => 0 }) }, window: { addEventListener() {} }, document: {}, setTimeout() {}, Math, Date });
vm.runInContext(src, ctx);
const groups = [];
ctx.game = { add: { group: () => { const g = { children: [], create(x, y, key) { const s = { x, y, key, anchor: { set() {} }, body: null }; g.children.push(s); return s; }, forEach(fn) { g.children.forEach(fn); } }; groups.push(g); return g; } }, physics: { arcade: { enable(s) { s.body = {}; } } } };
const w = {}; new Function('window', fs.readFileSync(path.join(__dirname, '..', 'js', 'autotile-data.js'), 'utf8'))(w);
globalThis.MD = {}; require('../js/util.js'); const MG = require('../js/mapgen.js');
let cells = 0, ok = 0, miss13 = 0, bad = [];
for (const [W, H] of [[88, 50], [64, 36], [100, 56]]) for (const style of ['maze', 'rooms', 'cave', 'arena']) for (let k = 0; k < 6; k++) {
  const m = MG.generate({ tilesX: W, tilesY: H, style, seed: 777000 + k * 13 });
  const grid = m.grid.map((r) => Array.from(r)); ctx.tilesX = W; ctx.tilesY = H; ctx.mapGrid = grid; groups.length = 0;
  vm.runInContext('generateBackgroundTiles()', ctx);
  const st = new Map();
  groups.forEach((g, gi) => { if (gi) g.children.forEach((s) => { const kk = Math.floor(s.y / 16) * W + Math.floor(s.x / 16); if (!st.has(kk)) st.set(kk, new Map()); st.get(kk).set(gi + ':' + s.key, [gi, s.key]); }); });
  const fl = (i, j) => (i >= 0 && i < H && j >= 0 && j < W && grid[i][j] === 1) ? 1 : 0;
  for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) {
    let mask = 0, b = 0; for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) mask |= fl(i + di, j + dj) << b++;
    const m13 = mask | (fl(i - 2, j) << 9) | (fl(i + 2, j) << 10) | (fl(i, j - 2) << 11) | (fl(i, j + 2) << 12);
    let t = w.AUTOTILE13[m13]; if (!t) { miss13++; t = w.AUTOTILE9[mask] || []; }
    const want = st.has(i * W + j) ? [...st.get(i * W + j).values()].sort((a, c) => a[0] - c[0]).map((x) => x[1]).join('+') : '';
    cells++; if (t.join('+') === want) ok++; else if (bad.length < 8) bad.push({ style, i, j, mask, want, got: t.join('+') });
  }
}
console.log(`held-out cells=${cells} match=${(100 * ok / cells).toFixed(4)}% missing13=${miss13}`);
if (bad.length) console.log(bad);
