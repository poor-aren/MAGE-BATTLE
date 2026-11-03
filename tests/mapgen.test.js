/* Node test for the map generator: validity + loops. Usage: node tests/mapgen.test.js */
globalThis.MD = {}; require('../js/util.js'); const M = require('../js/mapgen.js');
let bad = 0; const fail = (m) => { bad++; console.log('FAIL', m); };
for (const [W, H] of [[88, 50], [64, 36], [64, 30], [112, 63], [88, 40]]) for (const style of ['maze', 'rooms', 'cave', 'arena']) {
  const loops = []; let fallbacks = 0, t0 = Date.now();
  for (let s = 1; s <= 120; s++) {
    const m = M.generate({ tilesX: W, tilesY: H, style, seed: s * 977, topMargin: 4 });
    if (m.style !== style) fallbacks++;
    const seen = M.floodFrom(m.grid, m.spawns[0].tx, m.spawns[0].ty); if (!seen[m.spawns[1].ty][m.spawns[1].tx]) fail(`${style} ${W}x${H} seed ${s}: spawns not connected`);
    let unreachable = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m.grid[y][x] && !seen[y][x]) unreachable++; if (unreachable) fail(`${style} unreachable floor`);
    loops.push(m.loops);
    for (let x = 0; x < W; x++) for (const y of [0, 1, H - 1, H - 2]) if (m.grid[y][x]) { fail(`${style} floor touches border at ${x},${y}`); break; }
    for (let y = 0; y < H; y++) for (const x of [0, 1, W - 1, W - 2]) if (m.grid[y][x]) { fail(`${style} floor touches side border`); break; }
  }
  loops.sort((a, b) => a - b); const min = loops[0], med = loops[60];
  const need = style === 'cave' ? 2 : (style === 'rooms' ? (W * H < 1500 ? 1 : 2) : (style === 'maze' ? 1 : 0));
  if (min < need) fail(`${style} ${W}x${H}: min loops ${min} < ${need}`);
  if (fallbacks) fail(`${style} ${W}x${H}: ${fallbacks} fallbacks to arena`);
  console.log(`${style.padEnd(5)} ${W}x${H}  loops min/med/max = ${min}/${med}/${loops[119]}  fallbacks=${fallbacks}  ${((Date.now() - t0) / 120).toFixed(2)} ms/map`);
}
console.log(bad ? `\n${bad} FAILED` : '\nall map tests passed'); process.exit(bad ? 1 : 0);
