/* Static check: every sound the code asks for exists in js/audio.js (a typo would otherwise be silent). Usage: node tests/sfx.test.js */
const fs = require('fs'), path = require('path');
global.window = global; globalThis.MD = {}; require('../js/util.js'); require('../js/config.js'); require('../js/audio.js');
const have = new Set(MD.audio.names()); const C = MD.cfg; let bad = 0;
const files = ['game.js', 'ui.js', 'fx.js', 'input.js', 'mqtt.js'].map((f) => path.join(__dirname, '..', 'js', f));
const used = new Set();
files.forEach((f) => { const src = fs.readFileSync(f, 'utf8'); for (const m of src.matchAll(/AU\.play\('([A-Za-z_]+)'/g)) used.add(m[1]); for (const m of src.matchAll(/sfx\('([A-Za-z_]+)'\)/g)) used.add(m[1]); for (const m of src.matchAll(/'([A-Za-z]+)'\s*:\s*'([A-Za-z]+)'/g)) { /* mapping tables */ } });
['speed', 'big', 'triple', 'ghost', 'rapid', 'pickup'].forEach((n) => used.add(n));            // applyPowerup mapping
C.ELEMENT_ORDER.forEach((e) => used.add('shot_' + e));                                       // fireOrbs: 'shot_' + skin
Object.keys(C.POWERUPS).filter((k) => C.POWERUPS[k].element).forEach((k) => used.add('cast_' + k)); // fireElemental: 'cast_' + element
used.forEach((n) => { if (n.endsWith('_')) return; if (!have.has(n)) { bad++; console.log('MISSING sound:', n); } });
console.log(`${used.size} sounds referenced, ${have.size} defined, ${bad ? bad + ' missing' : 'all present'}`);
const behaviours = ['shot_fire', 'cast_fire', 'cast_lightning', 'cast_wind', 'cast_water', 'cast_ice', 'cast_dark', 'cast_slime', 'cast_light', 'freeze', 'thaw', 'teleport', 'slowGoo', 'splat', 'confuse', 'reflect', 'phaseHit', 'ignite', 'burnTick', 'steam', 'stunZap', 'wetSplash', 'knock', 'footstep', 'denied', 'weaponGet', 'weaponEnd', 'laser', 'hit', 'death', 'heal', 'shield', 'shieldBreak', 'pickup', 'spawn', 'expire', 'roundWin', 'matchWin', 'tick', 'go'];
behaviours.forEach((n) => { if (!have.has(n)) { bad++; console.log('behaviour without sound:', n); } });
process.exit(bad ? 1 : 0);
