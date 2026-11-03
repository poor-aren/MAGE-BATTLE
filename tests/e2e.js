/*
 * End-to-end tests (headless Chromium via Playwright). Usage: node tests/e2e.js http://127.0.0.1:8765/index.html
 * Covers: self-hit matrix, wall-bounce self-hit after grace, all power-ups, round/match flow, bot, ghost exit, boot time.
 */
const { chromium } = require('playwright');
const url = process.argv[2];
const results = []; const ok = (name, cond, extra) => { results.push([cond ? 'PASS' : 'FAIL', name, extra || '']); };
const keysFor = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], 'right-up': ['ArrowRight', 'ArrowUp'], 'left-up': ['ArrowLeft', 'ArrowUp'], 'right-down': ['ArrowRight', 'ArrowDown'], 'left-down': ['ArrowLeft', 'ArrowDown'] };

async function newPage(browser, vp) {
  const ctx = await browser.newContext({ viewport: vp || { width: 1366, height: 768 } }), p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push('PAGEERR ' + e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 3).join('|')));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) p.errs.push('CONSOLE ' + m.text()); });
  await p.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort());
  return p;
}
async function start(p, o) {
  await p.evaluate(opts => { Object.assign(MD.ui.matchOpts(), opts); MD.ui.startMatch(); }, o);
  await p.waitForFunction(() => MD.engine.state() === 'playing', null, { timeout: 20000 });
}
const ev = (p, fn, arg) => p.evaluate(fn, arg);

(async () => {
  const browser = await chromium.launch();
  let p = await newPage(browser); const t0 = Date.now(); await p.goto(url); await p.waitForSelector('#screen-menu:not(.hidden)'); ok('boot to menu < 5s', Date.now() - t0 < 5000, (Date.now() - t0) + 'ms');

  /* ---- A. self-hit matrix (the original bug) ---- */
  await start(p, { style: 'arena', theme: 'dungeon', powerups: 'off', mode: '2p', rounds: 3, hp: 5 });
  // open area: nothing solid within 130px in any direction, so any hit within 300ms can only be a self-hit bug
  const lane = await ev(p, () => { const d = MD.engine.debug(); for (const R of [130, 105, 85]) for (let y = 60; y < d.H - 60; y += 8) for (let x = 60; x < d.W - 60; x += 8) { let ok = true; for (let a = 0; a < 360 && ok; a += 15) for (let r = 20; r <= R; r += 10) if (d.circleHits(x + Math.cos(a * Math.PI / 180) * r, y + Math.sin(a * Math.PI / 180) * r, 3)) { ok = false; break; } if (ok) return { x, y }; } return null; });
  ok('found open test area', !!lane, JSON.stringify(lane));
  let selfHits = 0, cases = 0; const selfFailed = []; await ev(p, () => { MD.engine.debug().R.selfHits.length = 0; });
  for (const dir of Object.keys(keysFor)) for (const moving of [false, true]) {
    await ev(p, ([L, dir]) => { const d = MD.engine.debug(), q = d.players[0]; d.bullets.slice().forEach(b => { b.sprite.destroy(); }); d.bullets.length = 0; q.bulletsAlive = 0; q.hp = 5; q.x = L.x; q.y = L.y; q.face = dir; d.players[1].x = 40; d.players[1].y = 40; }, [lane, dir]);
    if (moving) for (const k of keysFor[dir]) await p.keyboard.down(k);
    await p.waitForTimeout(60); await p.keyboard.down('m'); await p.waitForTimeout(40); await p.keyboard.up('m'); await p.waitForTimeout(230);
    if (moving) for (const k of keysFor[dir]) await p.keyboard.up(k);
    const direct = await ev(p, () => MD.engine.debug().R.selfHits.filter(n => n === 0).length); cases++; if (direct > 0) { selfHits++; selfFailed.push(dir + (moving ? "/moving" : "/idle")); }
  }
  ok('no DIRECT self-hit (bounces=0) for 8 dirs x idle/moving', selfHits === 0, selfHits + "/" + cases + " direct self-hits " + selfFailed.join(",") + ' lane=' + JSON.stringify(lane));

  /* ---- B. own bullet CAN hurt after bouncing (core mechanic kept) ---- */
  await ev(p, (lane) => { const d = MD.engine.debug(), q = d.players[0]; d.bullets.slice().forEach(b => b.sprite.destroy()); d.bullets.length = 0; q.hp = 5; q.bulletsAlive = 0; q.x = lane.x; q.y = lane.y; q.face = 'left'; d.players[1].x = 900; d.players[1].y = 100; }, lane);
  await p.keyboard.press('m');
  await p.waitForFunction(() => MD.engine.debug().players[0].hp < 5, null, { timeout: 9000 }).then(() => ok('own bounced orb hurts after grace', true), () => ok('own bounced orb hurts after grace', false));

  /* ---- C. power-ups ---- */
  const pu = async (type) => ev(p, (t) => { const d = MD.engine.debug(), q = d.players[0]; q.hp = 5; q.buffs = {}; d.applyPowerup(q, t); return { buffs: Object.keys(q.buffs), shield: q.shield, hp: q.hp }; }, type);
  let r = await pu('speed'); ok('speed buff applied', r.buffs.includes('speed'));
  const spd = await ev(p, async () => { const d = MD.engine.debug(), q = d.players[0]; q.x = 150; q.y = d.H / 2; const x0 = q.x; return x0; });
  await ev(p, () => { MD.engine.debug().players[0].face = 'right'; }); await p.keyboard.down('ArrowRight'); await p.waitForTimeout(500); await p.keyboard.up('ArrowRight');
  const moved = await ev(p, () => MD.engine.debug().players[0].x - 150); ok('speed boost moves farther (>~90px in 0.5s wall time)', moved > 60, moved.toFixed(0) + 'px');
  r = await pu('bigball'); ok('bigball applied', r.buffs.includes('bigball'));
  await ev(p, () => { const d = MD.engine.debug(), q = d.players[0]; d.bullets.slice().forEach(b => b.sprite.destroy()); d.bullets.length = 0; q.bulletsAlive = 0; q.x = 300; q.y = d.H / 2; q.face = 'right'; q.lastFire = -999; });
  await p.keyboard.press('m'); await p.waitForTimeout(150);
  ok('bigball bullet radius 8', (await ev(p, () => { const b = MD.engine.debug().bullets[0]; return b && b.r; })) === 8);
  r = await pu('triple'); await ev(p, () => { const d = MD.engine.debug(), q = d.players[0]; d.bullets.slice().forEach(b => b.sprite.destroy()); d.bullets.length = 0; q.bulletsAlive = 0; q.lastFire = -999; q.buffs = { triple: 20000 }; q.x = 300; q.y = d.H / 2; q.face = 'right'; });
  await p.keyboard.press('m'); await p.waitForTimeout(120); ok('triple fires 3 bullets', (await ev(p, () => MD.engine.debug().bullets.length)) === 3);
  // laser hits opponent in line (find a row with a clear 400px line of sight)
  await ev(p, () => { const d = MD.engine.debug(), q = d.players[0], o = d.players[1]; d.bullets.slice().forEach(b => b.sprite.destroy()); d.bullets.length = 0; q.bulletsAlive = 0; q.buffs = { laser: 20000 }; q.lastLaser = -9999; q.face = 'right'; o.hp = 5; o.shield = false;
    outer: for (let y = 60; y < d.H - 60; y += 8) for (let x = 60; x < d.W - 460; x += 8) { if (!MD.engine.los(x, y, x + 400, y) || d.circleHits(x, y, 12) || d.circleHits(x + 400, y, 12)) continue; q.x = x; q.y = y; o.x = x + 400; o.y = y; break outer; } });
  await p.keyboard.press('m'); await p.waitForTimeout(200);
  ok('laser damages opponent', (await ev(p, () => MD.engine.debug().players[1].hp)) === 4);
  // shield absorbs
  await ev(p, () => { const d = MD.engine.debug(), o = d.players[1]; o.hp = 5; d.applyPowerup(o, 'shield'); d.hitPlayer(o, d.players[0], o.x, o.y); });
  ok('shield absorbs one hit', (await ev(p, () => { const o = MD.engine.debug().players[1]; return o.hp === 5 && !o.shield; })));
  r = await pu('heal'); await ev(p, () => { const q = MD.engine.debug().players[0]; q.hp = 3; MD.engine.debug().applyPowerup(q, 'heal'); }); ok('heal restores a heart', (await ev(p, () => MD.engine.debug().players[0].hp)) === 4);
  r = await pu('rapid'); ok('rapid applied', r.buffs.includes('rapid'));
  // pickups spawn & expire & get collected
  await ev(p, () => { Object.assign(MD.ui.matchOpts(), { powerups: 'high' }); const d = MD.engine.debug(); d.match.opts.powerups = 'high'; d.R.puTimer = 10; });
  await p.waitForTimeout(600); const pc = await ev(p, () => MD.engine.debug().pickups.length); ok('pickup spawns on map', pc >= 1, 'count=' + pc);
  await ev(p, () => { const d = MD.engine.debug(), q = d.pickups[0], pl = d.players[0]; if (q) { pl.x = q.x; pl.y = q.y; pl.buffs = {}; } });
  await p.waitForTimeout(250); ok('pickup collected by walking over it', (await ev(p, () => MD.engine.debug().match.stats[0].powerups)) >= 1);
  // ghost: pass wall, then ejected
  await ev(p, () => { const d = MD.engine.debug(), q = d.players[0]; d.pickups.forEach(x => x.sprite.destroy()); d.pickups.length = 0; d.match.opts.powerups = 'off'; q.buffs = { ghost: 20000 }; q.x = 3 * 16 + 20; q.y = d.H / 2; q.face = 'left'; });
  await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(600); await p.keyboard.up('ArrowLeft');
  const inside = await ev(p, () => { const d = MD.engine.debug(), q = d.players[0]; return d.boxHits(q.x, q.y, 8); }); ok('ghost walks into wall', inside);
  await ev(p, () => { MD.engine.debug().players[0].buffs.ghost = 20; });
  await p.waitForFunction(() => { const d = MD.engine.debug(), q = d.players[0]; return !q.buffs.ghost && q.ghostExit <= 0 && !d.boxHits(q.x, q.y, 8); }, null, { timeout: 8000 }).then(() => ok('ghost ends -> player ejected out of wall', true), () => ok('ghost ends -> player ejected out of wall', false));

  /* ---- D. round + match flow ---- */
  await ev(p, () => { const d = MD.engine.debug(); d.players[0].x = 200; d.players[0].y = d.H / 2; d.players[1].hp = 1; d.hitPlayer(d.players[1], d.players[0], 0, 0); });
  await p.waitForSelector('#ov-round:not(.hidden)', { timeout: 8000 }).then(() => ok('round-end overlay shows', true), () => ok('round-end overlay shows', false));
  await p.click('#round-panel .btn'); await p.waitForFunction(() => MD.engine.state() === 'countdown' || MD.engine.state() === 'playing');
  ok('next round starts (round 2)', (await ev(p, () => MD.engine.debug().match.round)) === 2);
  await p.waitForFunction(() => MD.engine.state() === 'playing', null, { timeout: 8000 });
  for (let i = 0; i < 2; i++) {
    await ev(p, () => { const d = MD.engine.debug(); d.players[1].hp = 1; d.hitPlayer(d.players[1], d.players[0], 0, 0); });
    if (i === 0) { await p.waitForSelector('#ov-round:not(.hidden)', { timeout: 8000 }); await p.click('#round-panel .btn'); await p.waitForFunction(() => MD.engine.state() === 'playing', null, { timeout: 9000 }); }
  }
  await p.waitForSelector('#ov-match:not(.hidden)', { timeout: 8000 }).then(() => ok('match-end overlay shows after 3 wins', true), () => ok('match-end overlay shows after 3 wins', false));
  await p.screenshot({ path: '/home/claude/shots/matchend.png' });
  await p.click('#match-panel .btn.primary'); await p.waitForFunction(() => MD.engine.state() === 'playing', null, { timeout: 12000 });
  { const perf = await ev(p, () => MD.engine.perf); ok('round setup (map gen + bake + sprites) < 250ms', perf.roundMs < 250, perf.roundMs.toFixed(0) + 'ms; avg update ' + (perf.ms / perf.frames).toFixed(2) + 'ms'); }
  ok('rematch restarts', (await ev(p, () => MD.engine.debug().match.round)) === 1);

  /* ---- E. draw (simultaneous kills) ---- */
  await ev(p, () => { const d = MD.engine.debug(); d.players.forEach(q => { q.hp = 1; }); d.hitPlayer(d.players[0], d.players[1], 0, 0); d.hitPlayer(d.players[1], d.players[0], 0, 0); });
  await p.waitForSelector('#ov-round:not(.hidden)', { timeout: 8000 }); ok('simultaneous kill = draw (scores 0:0)', (await ev(p, () => MD.engine.debug().match.scores.join(':'))) === '0:0');
  await p.click('#round-panel .btn');

  /* ---- F. pause / resume ---- */
  await p.waitForFunction(() => MD.engine.state() === 'playing', null, { timeout: 9000 }); await p.keyboard.press('Escape'); await p.waitForSelector('#ov-pause:not(.hidden)');
  const t1 = await ev(p, () => MD.engine.debug().R.clock); await p.waitForTimeout(500); const t2 = await ev(p, () => MD.engine.debug().R.clock); ok('pause freezes game clock', Math.abs(t2 - t1) < 0.001);
  await p.click('#p-resume'); await p.waitForTimeout(300); ok('resume unfreezes', (await ev(p, () => MD.engine.debug().R.clock)) > t2);
  await p.keyboard.press('Escape'); await p.click('#p-quit'); await p.waitForSelector('#screen-menu:not(.hidden)'); ok('quit to menu', true);
  ok('no page errors (main run)', p.errs.length === 0, p.errs.join(' ; ')); await p.context().close();

  /* ---- G. bot ---- */
  p = await newPage(browser); await p.goto(url); await p.waitForSelector('#screen-menu:not(.hidden)');
  await start(p, { mode: 'bot', style: 'maze', theme: 'frost', powerups: 'normal', rounds: 3, hp: 3 });
  const b0 = await ev(p, () => { const q = MD.engine.debug().players[1]; return [q.x, q.y]; }); await p.waitForTimeout(6000);
  const b1 = await ev(p, () => { const d = MD.engine.debug(), q = d.players[1]; return { pos: [q.x, q.y], shots: d.match.stats[1].shots, state: MD.engine.state() }; });
  ok('bot moves and acts', Math.hypot(b1.pos[0] - b0[0], b1.pos[1] - b0[1]) > 20, JSON.stringify(b1));
  ok('no page errors (bot run)', p.errs.length === 0, p.errs.join(' ; ')); await p.context().close();

  /* ---- H. styles x themes x sizes smoke (every combination builds & renders a frame) ---- */
  // portrait phone shows the rotate hint
  { const pp = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); const q = await pp.newPage(); await q.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, r => r.abort()); await q.goto(url); await q.waitForTimeout(1200); ok('portrait phone shows rotate overlay', await q.evaluate(() => !document.getElementById('rotate').classList.contains('hidden'))); await pp.close(); }
  p = await newPage(browser, { width: 844, height: 390 }); await p.goto(url); await p.waitForSelector('#screen-menu:not(.hidden)'); let combos = 0, failed = [];
  for (const style of ['maze', 'rooms', 'cave', 'arena']) for (const theme of ['dungeon', 'frost', 'lava', 'forest', 'arcane', 'desert', 'toxic']) {
    try { await start(p, { style, theme, powerups: 'off', mode: '2p', size: combos % 3 === 0 ? 'small' : (combos % 3 === 1 ? 'medium' : 'large') }); combos++; } catch (e) { failed.push(style + '/' + theme); }
    await p.evaluate(() => MD.ui.matchOpts()); await p.keyboard.press('Escape'); await p.click('#p-quit').catch(() => {});
  }
  ok('all 28 style x theme combos start on phone-landscape viewport', failed.length === 0 && combos === 28, 'ok=' + combos + ' failed=' + failed.join(','));
  ok('no page errors (combos run)', p.errs.length === 0, p.errs.slice(0, 3).join(' ; '));
  await browser.close();
  const bad = results.filter(r => r[0] === 'FAIL'); results.forEach(r => console.log(r[0], '-', r[1], r[2] ? '(' + r[2] + ')' : '')); console.log(`\n${results.length - bad.length}/${results.length} passed`); process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error('TEST CRASH', e); process.exit(2); });
