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
  await start(p, { style: 'arena', theme: 'dungeon', powerups: 'off', mode: '2p', rounds: 3, hp: 40 });
  // open area: nothing solid within 130px in any direction, so any hit within 300ms can only be a self-hit bug
  const lane = await ev(p, () => { const d = MD.engine.debug(); for (const R of [130, 105, 85]) for (let y = 60; y < d.H - 60; y += 8) for (let x = 60; x < d.W - 60; x += 8) { let ok = true; for (let a = 0; a < 360 && ok; a += 15) for (let r = 20; r <= R; r += 10) if (d.circleHits(x + Math.cos(a * Math.PI / 180) * r, y + Math.sin(a * Math.PI / 180) * r, 3)) { ok = false; break; } if (ok) return { x, y }; } return null; });
  ok('found open test area', !!lane, JSON.stringify(lane));
  let selfHits = 0, cases = 0; const selfFailed = []; await ev(p, () => { MD.engine.debug().R.selfHits.length = 0; });
  for (const dir of Object.keys(keysFor)) for (const moving of [false, true]) {
    await ev(p, ([L, dir]) => { const d = MD.engine.debug(), q = d.players[0]; d.bullets.slice().forEach(b => { b.sprite.destroy(); }); d.bullets.length = 0; q.bulletsAlive = 0; q.hp = 40; q.x = L.x; q.y = L.y; q.face = dir; d.players[1].x = 40; d.players[1].y = 40; }, [lane, dir]);
    if (moving) for (const k of keysFor[dir]) await p.keyboard.down(k);
    await p.waitForTimeout(60); await p.keyboard.down('m'); await p.waitForTimeout(40); await p.keyboard.up('m'); await p.waitForTimeout(230);
    if (moving) for (const k of keysFor[dir]) await p.keyboard.up(k);
    const direct = await ev(p, () => MD.engine.debug().R.selfHits.filter(n => n === 0).length); cases++; if (direct > 0) { selfHits++; selfFailed.push(dir + (moving ? "/moving" : "/idle")); }
  }
  ok('no DIRECT self-hit (bounces=0) for 8 dirs x idle/moving', selfHits === 0, selfHits + "/" + cases + " direct self-hits " + selfFailed.join(",") + ' lane=' + JSON.stringify(lane));

  /* ---- B. own bullet CAN hurt after bouncing (core mechanic kept) ---- */
  await ev(p, (lane) => { const d = MD.engine.debug(), q = d.players[0]; d.bullets.slice().forEach(b => b.sprite.destroy()); d.bullets.length = 0; q.hp = 40; q.bulletsAlive = 0; q.x = lane.x; q.y = lane.y; q.face = 'left'; d.players[1].x = 900; d.players[1].y = 100; }, lane);
  await p.keyboard.press('m');
  await p.waitForFunction(() => MD.engine.debug().players[0].hp < 40, null, { timeout: 9000 }).then(() => ok('own bounced orb hurts after grace', true), async () => ok('own bounced orb hurts after grace', false, JSON.stringify(await ev(p, () => { const d = MD.engine.debug(), q = d.players[0]; return { hp: q.hp, nb: d.bullets.length, w: q.weapon, st: q.st, buffs: q.buffs, clock: d.R.clock, selfHits: d.R.selfHits, x: q.x, y: q.y }; }))));

  /* ---- C. power-ups, combat model, status effects ---- */
  // helper: put both mages in a clear horizontal line (400px apart), reset all state, 40 HP, no pickups
  const setup = () => ev(p, () => { const d = MD.engine.debug(), q = d.players[0], o = d.players[1];
    d.bullets.slice().forEach(b => b.sprite.destroy()); d.bullets.length = 0; d.beams.length = 0; d.pickups.forEach(x => x.sprite.destroy()); d.pickups.length = 0; d.match.opts.powerups = 'off';
    [q, o].forEach(m => { m.hp = 40; m.maxHp = 40; m.buffs = {}; m.shield = 0; m.ghostCharge = 0; m.weapon = null; m.bulletsAlive = 0; m.lastFire = -999; m.lastWeapon = -9999; m.st = { burn: null, stun: 0, stunMax: 0, freeze: 0, freezeMax: 0, ccImm: 0, wet: 0, slow: 0, confuse: 0, knockT: 0, kvx: 0, kvy: 0 }; m.ghostExit = 0; });
    outer: for (let y = 60; y < d.H - 60; y += 8) for (let x = 60; x < d.W - 560; x += 8) { if (!MD.engine.los(x, y, x + 500, y) || d.circleHits(x, y, 12) || d.circleHits(x + 400, y, 12)) continue; q.x = x; q.y = y; o.x = x + 400; o.y = y; break outer; }
    q.face = 'right'; o.face = 'left'; });
  const hpOf = (i) => ev(p, (i) => MD.engine.debug().players[i].hp, i);
  const give = (i, t) => ev(p, ([i, t]) => { MD.engine.debug().applyPowerup(MD.engine.debug().players[i], t); }, [i, t]);
  const fireP1 = async () => { await p.keyboard.press('m'); await p.waitForTimeout(60); };
  await setup();
  ok('HP model: default 30 HP, orb damage 5, max 5 orbs', (await ev(p, () => [MD.cfg.PLAYER.HP, MD.cfg.DAMAGE.orb, MD.cfg.BULLET.MAX])).join() === '30,5,5');
  // plain orb: 4 damage
  await fireP1(); await p.waitForFunction(() => MD.engine.debug().players[1].hp < 40, null, { timeout: 5000 }); ok('plain orb deals 5', (await hpOf(1)) === 35);
  // timed buffs are 10s
  await setup(); await give(0, 'speed'); { const t = await ev(p, () => MD.engine.debug().players[0].buffs.speed); ok('timed buff lasts 10s', t > 9800 && t <= 10000, String(t)); }
  await setup(); const open0 = await ev(p, () => { const q = MD.engine.debug().players[0]; return q.x; });
  await give(0, 'speed'); await ev(p, () => { MD.engine.debug().players[0].face = 'right'; }); await p.keyboard.down('ArrowRight'); await p.waitForTimeout(500); await p.keyboard.up('ArrowRight');
  ok('speed boost moves farther', (await ev(p, (x0) => MD.engine.debug().players[0].x - x0, open0)) > 60);
  // big / triple / rapid
  await setup(); await give(0, 'bigball'); await fireP1(); ok('giant orb: radius 8, damage 8', await ev(p, () => { const b = MD.engine.debug().bullets[0]; return b && b.r === 8 && b.dmg === 8; }));
  await setup(); await give(0, 'triple'); await fireP1(); ok('triple: 3 orbs, 4 damage each', await ev(p, () => { const bs = MD.engine.debug().bullets; return bs.length === 3 && bs.every(b => b.dmg === 4); }));
  await setup(); await give(0, 'rapid'); await fireP1(); ok('rapid: 3 damage per orb', (await ev(p, () => { const b = MD.engine.debug().bullets[0]; return b && b.dmg; })) === 3);
  // laser: 3 charges, 7 damage, then the power-up is gone; straight (no bounce)
  await setup(); await give(0, 'laser'); ok('laser power-up loads 3 charges', (await ev(p, () => MD.engine.debug().players[0].weapon)).charges === 3);
  await fireP1(); await p.waitForTimeout(100); ok('laser deals 8', (await hpOf(1)) === 32);
  ok('laser beam ends at the target (no bounce)', await ev(p, () => { const d = MD.engine.debug(), o = d.players[1], b = d.beams[d.beams.length - 1]; return !!b && Math.abs(b.x2 - o.x) < 20; }));
  for (let i = 0; i < 2; i++) { await p.waitForTimeout(760); await fireP1(); }
  await p.waitForTimeout(100);
  ok('laser disappears after 3 shots', (await ev(p, () => MD.engine.debug().players[0].weapon)) === null && (await hpOf(1)) === 16);
  ok('laser never hurt its caster', (await hpOf(0)) === 40);
  // mirror aegis: reflects 3 orbs, then gone
  await setup(); await give(1, 'shield'); ok('aegis has 3 charges', (await ev(p, () => MD.engine.debug().players[1].shield)) === 3);
  for (let i = 0; i < 3; i++) { await ev(p, () => { MD.engine.debug().players[0].lastFire = -999; }); await fireP1(); await p.waitForTimeout(150); }
  await p.waitForTimeout(2300);
  const aeg = await ev(p, () => { const d = MD.engine.debug(); return { sh: d.players[1].shield, o: d.players[1].hp, q: d.players[0].hp, owned: d.bullets.filter(b => b.owner === d.players[1]).length }; });
  ok('aegis reflected the orbs back and expired after 3', aeg.sh === 0 && aeg.o === 40, JSON.stringify(aeg));
  await p.waitForFunction(() => MD.engine.debug().players[0].hp < 40, null, { timeout: 8000 }).then(() => ok('reflected orbs hurt the original shooter', true), () => ok('reflected orbs hurt the original shooter', false));
  // phase shift: 10s, no shooting, immune to ONE hit, then vulnerable
  await setup(); await give(1, 'ghost'); const gh = await ev(p, () => { const o = MD.engine.debug().players[1]; return { t: o.buffs.ghost, c: o.ghostCharge }; });
  ok('phase shift: 10s and 1 hit immunity', gh.t > 9800 && gh.t <= 10000 && gh.c === 1);
  await ev(p, () => { const o = MD.engine.debug().players[1]; o.x -= 0; o.face = 'left'; o.lastFire = -999; }); await p.keyboard.press('q'); await p.waitForTimeout(150);
  ok('phase shift cannot shoot', (await ev(p, () => MD.engine.debug().bullets.filter(b => b.owner === MD.engine.debug().players[1]).length)) === 0);
  await fireP1(); await p.waitForTimeout(1500); ok('phase shift ignores the first hit', (await hpOf(1)) === 40 && (await ev(p, () => MD.engine.debug().players[1].ghostCharge)) === 0);
  await ev(p, () => { MD.engine.debug().players[0].lastFire = -999; }); await fireP1(); await p.waitForTimeout(1500); ok('second hit lands (damage 5)', (await hpOf(1)) === 35);
  // heal
  await setup(); await ev(p, () => { MD.engine.debug().players[0].hp = 10; }); await give(0, 'heal'); ok('heal restores 8 HP', (await hpOf(0)) === 18);
  // element power-ups: one shot then the power-up is gone
  const el1 = async (type) => { await setup(); await give(0, type); await ev(p, () => { MD.engine.debug().players[0].lastWeapon = -9999; }); await fireP1(); await p.waitForTimeout(1600); };
  await el1('fire'); const fire = await ev(p, () => { const d = MD.engine.debug(); return { hp: d.players[1].hp, burn: !!d.players[1].st.burn, w: d.players[0].weapon }; });
  ok('fire orb: 3 dmg + burning, power-up consumed', fire.hp <= 37 && fire.burn && fire.w === null, JSON.stringify(fire));
  await p.waitForTimeout(4200); ok('burn ticks 1/s for 4 s (total 3 + 4 = 7)', (await hpOf(1)) === 33);
  await el1('lightning'); const zap = await ev(p, () => { const o = MD.engine.debug().players[1]; return { hp: o.hp, stun: o.st.stun, imm: o.st.ccImm }; });
  ok('thunder orb: 4 dmg + stun 1 s', zap.hp === 36 && ((zap.stun > 0 && zap.stun <= 1.0) || zap.imm > 0), JSON.stringify(zap));
  await ev(p, () => { MD.engine.debug().players[1].st.stun = 1; }); const mvA = await ev(p, () => MD.engine.debug().players[1].x); await ev(p, () => { MD.engine.debug().players[1].face = 'left'; }); await p.keyboard.down('KeyS'); await p.waitForTimeout(300); await p.keyboard.up('KeyS');
  ok('stunned mage cannot move', Math.abs((await ev(p, () => MD.engine.debug().players[1].x)) - mvA) < 1);
  await setup(); await give(0, 'wind'); const x0 = await ev(p, () => MD.engine.debug().players[1].x); await fireP1(); await p.waitForFunction(() => MD.engine.debug().players[1].hp < 40, null, { timeout: 6000 }); await p.waitForTimeout(500);
  const x1 = await ev(p, () => MD.engine.debug().players[1].x); ok('gale orb: 3 dmg + knockback ~48px', (await hpOf(1)) === 37 && x1 - x0 > 35 && x1 - x0 < 70, 'moved ' + (x1 - x0).toFixed(0) + 'px');
  await setup(); await give(0, 'water'); await fireP1(); await p.waitForTimeout(1500);
  const wet = await ev(p, () => MD.engine.debug().players[1].st.wet); ok('aqua orb: 3 dmg + wet ~3 s', (await hpOf(1)) === 37 && wet > 1.2 && wet <= 3, 'wet=' + wet.toFixed(2));
  await ev(p, () => { const o = MD.engine.debug().players[1]; o.lastFire = -999; o.face = 'left'; }); await p.keyboard.press('q'); await p.waitForTimeout(200);
  ok('wet mage cannot shoot but can walk', (await ev(p, () => MD.engine.debug().bullets.filter(b => b.owner === MD.engine.debug().players[1]).length)) === 0);
  const wx = await ev(p, () => MD.engine.debug().players[1].x); await p.keyboard.down('KeyS'); await p.waitForTimeout(300); await p.keyboard.up('KeyS'); ok('wet mage still moves', Math.abs((await ev(p, () => MD.engine.debug().players[1].x)) - wx) > 10);
  // interplay: water douses fire, fire does not ignite a wet target, lightning stuns wet targets longer
  await setup(); await ev(p, () => { const o = MD.engine.debug().players[1]; o.st.burn = { t: 3, tick: 1, src: MD.engine.debug().players[0] }; }); await give(0, 'water'); await fireP1(); await p.waitForTimeout(1500); ok('water douses burning', (await ev(p, () => MD.engine.debug().players[1].st.burn)) === null);
  await setup(); await ev(p, () => { MD.engine.debug().players[1].st.wet = 3; }); await give(0, 'fire'); await fireP1(); await p.waitForTimeout(1500); ok('fire does not ignite a wet target', (await ev(p, () => MD.engine.debug().players[1].st.burn)) === null);
  await setup(); await ev(p, () => { MD.engine.debug().players[1].st.wet = 3; }); await give(0, 'lightning'); await fireP1(); await p.waitForFunction(() => MD.engine.debug().players[1].st.stun > 0, null, { timeout: 6000 }); ok('thunder stuns a wet target longer (1.8 s)', (await ev(p, () => MD.engine.debug().players[1].st.stun)) > 1.2);
  // ---- new elements: frost, void, slime, prism ----
  await setup(); await give(0, 'ice'); await fireP1(); await p.waitForFunction(() => MD.engine.debug().players[1].st.freeze > 0, null, { timeout: 8000 });
  const fz = await ev(p, () => { const o = MD.engine.debug().players[1]; return { hp: o.hp, f: o.st.freeze }; }); ok('frost orb: 3 dmg + frozen ~2 s', fz.hp === 37 && fz.f > 1.4 && fz.f <= 2.0, JSON.stringify(fz));
  const fx0 = await ev(p, () => MD.engine.debug().players[1].x); await ev(p, () => { MD.engine.debug().players[1].face = 'left'; }); await p.keyboard.down('KeyS'); await p.waitForTimeout(250); await p.keyboard.up('KeyS');
  ok('frozen mage cannot move', Math.abs((await ev(p, () => MD.engine.debug().players[1].x)) - fx0) < 1);
  await ev(p, () => { MD.engine.debug().players[1].lastFire = -999; }); await p.keyboard.press('q'); await p.waitForTimeout(150); ok('frozen mage cannot shoot', (await ev(p, () => MD.engine.debug().bullets.filter(b => b.owner === MD.engine.debug().players[1]).length)) === 0);
  ok('frozen mage is drawn as an ice block (status chip in HUD)', (await ev(p, () => !!document.querySelector('#hud-p2 .chip.status'))));
  await ev(p, () => { const o = MD.engine.debug().players[1]; o.st.freeze = 0.05; }); await p.waitForTimeout(250); ok('after thaw: 1.5 s freeze/stun immunity (no chain-lock)', (await ev(p, () => MD.engine.debug().players[1].st.ccImm)) > 0);
  await setup(); await ev(p, () => { MD.engine.debug().players[1].st.freeze = 2; }); await give(0, 'fire'); await fireP1(); await p.waitForFunction(() => MD.engine.debug().players[1].hp < 40, null, { timeout: 8000 }); await p.waitForTimeout(100);
  ok('fire thaws a frozen mage (and does not ignite)', await ev(p, () => { const o = MD.engine.debug().players[1]; return o.st.freeze === 0 && !o.st.burn; }));
  await setup(); await ev(p, () => { MD.engine.debug().players[1].st.wet = 3; }); await give(0, 'ice'); await fireP1(); await p.waitForFunction(() => MD.engine.debug().players[1].st.freeze > 0, null, { timeout: 8000 }); ok('frost on a wet mage lasts longer (2.5 s) and uses up the water', await ev(p, () => { const o = MD.engine.debug().players[1]; return o.st.freeze > 2.0 && o.st.wet === 0; }));
  await setup(); const v0 = await ev(p, () => { const o = MD.engine.debug().players[1]; return [o.x, o.y]; }); await give(0, 'dark'); await fireP1(); await p.waitForFunction(() => MD.engine.debug().players[1].hp < 40, null, { timeout: 8000 }); await p.waitForTimeout(150);
  const v1 = await ev(p, () => { const d = MD.engine.debug(), o = d.players[1]; return { x: o.x, y: o.y, wall: d.boxHits(o.x, o.y, 8), hp: o.hp }; });
  ok('void orb: 3 dmg + teleports the target far away onto free floor', v1.hp === 37 && Math.hypot(v1.x - v0[0], v1.y - v0[1]) > 140 && !v1.wall, JSON.stringify(v1));
  await setup(); await give(0, 'slime'); await fireP1(); await p.waitForTimeout(150);
  const sl = await ev(p, () => { const b = MD.engine.debug().bullets[0]; return b && { slime: b.slime, sp: Math.hypot(b.vx, b.vy) }; }); ok('slime orb is slow (125 px/s)', !!sl && sl.slime && sl.sp < 140, JSON.stringify(sl));
  await ev(p, () => { const d = MD.engine.debug(); d.bullets.forEach(b => { b.born = d.R.clock - 30; }); }); await p.waitForTimeout(300); ok('slime orb does not expire after 10 s', (await ev(p, () => MD.engine.debug().bullets.length)) === 1);
  await ev(p, () => { const d = MD.engine.debug(), b = d.bullets[0]; let x = b.x; while (!d.circleHits(x, b.y, b.r) && x < d.W) x += 2; b.x = x - 8; }); await p.waitForTimeout(300);
  ok('slime orb splats on a wall (no bounce) and returns the ammo', (await ev(p, () => { const d = MD.engine.debug(); return d.bullets.length === 0 && d.players[0].bulletsAlive === 0; })));
  await setup(); await give(0, 'slime'); await fireP1(); await p.waitForFunction(() => MD.engine.debug().players[1].st.slow > 0, null, { timeout: 9000 });
  const sw = await ev(p, () => { const o = MD.engine.debug().players[1]; return { hp: o.hp, slow: o.st.slow }; }); ok('slime hit: 2 dmg + slowed ~5 s', sw.hp === 38 && sw.slow > 3.5 && sw.slow <= 5, JSON.stringify(sw));
  const sx0 = await ev(p, () => MD.engine.debug().players[1].x); await ev(p, () => { MD.engine.debug().players[1].face = 'left'; }); await p.keyboard.down('KeyS'); await p.waitForTimeout(400); await p.keyboard.up('KeyS');
  const slowMoved = sx0 - (await ev(p, () => MD.engine.debug().players[1].x)); ok('slowed mage moves at half speed', slowMoved > 15 && slowMoved < 60, slowMoved.toFixed(0) + 'px in 0.4 s');
  await setup(); await give(0, 'light'); await fireP1(); await p.waitForFunction(() => MD.engine.debug().players[1].st.confuse > 0, null, { timeout: 9000 });
  const cf = await ev(p, () => { const o = MD.engine.debug().players[1]; return { hp: o.hp, c: o.st.confuse }; }); ok('prism orb: 3 dmg + confused ~3 s', cf.hp === 37 && cf.c > 2 && cf.c <= 3, JSON.stringify(cf));
  const cx0 = await ev(p, () => MD.engine.debug().players[1].x); await p.keyboard.down('KeyF'); await p.waitForTimeout(350); await p.keyboard.up('KeyF');      // F = right
  ok('confused mage: pressing right walks LEFT (controls inverted)', (await ev(p, () => MD.engine.debug().players[1].x)) < cx0 - 10);
  ok('8 element power-ups exist (fire, thunder, gale, aqua, frost, void, slime, prism)', (await ev(p, () => Object.keys(MD.cfg.POWERUPS).filter(k => MD.cfg.POWERUPS[k].element).length)) === 8);
  // weapon slot: new weapon replaces old
  await setup(); await give(0, 'laser'); await give(0, 'fire'); ok('weapon slot holds ONE weapon (replaced)', (await ev(p, () => MD.engine.debug().players[0].weapon.type)) === 'fire');
  // death by burn is credited & HP never below 0
  // bullet lifetime 10s + ammo counter
  await setup(); await ev(p, () => { MD.engine.debug().players[1].x = 40; MD.engine.debug().players[1].y = 40; });
  for (let i = 0; i < 3; i++) { await p.keyboard.press('m'); await p.waitForTimeout(190); }
  await p.waitForTimeout(150);
  const am = await ev(p, () => { const h = MD.engine.getHud().players[0].ammo; return { used: h.used, max: h.max, off: document.querySelectorAll('#hud-p1 .pip.off').length, txt: document.querySelector('#hud-p1 .ammo-n').textContent }; });
  ok('ammo counter shows orbs in flight (HUD)', am.used === 3 && am.off === 3 && am.txt === '2/5', JSON.stringify(am));
  ok('HUD shows HP bar as numbers', (await ev(p, () => document.querySelector('#hud-p1 .hpbar b').textContent)).indexOf('/') > 0);
  await ev(p, () => { const d = MD.engine.debug(); d.bullets.forEach(b => { b.born = d.R.clock - 4.95; }); }); await p.waitForTimeout(400);
  ok('bullets vanish after 5s and ammo returns', (await ev(p, () => { const d = MD.engine.debug(); return d.bullets.length === 0 && d.players[0].bulletsAlive === 0; })));
  // every orb skin can be fired
  const elems = await ev(p, () => MD.cfg.ELEMENT_ORDER); let okEl = 0;
  for (const id of elems) {
    await ev(p, (id) => { const d = MD.engine.debug(), q = d.players[0]; d.bullets.slice().forEach(b => b.sprite.destroy()); d.bullets.length = 0; q.bulletsAlive = 0; q.element = id; q.lastFire = -999; }, id);
    await p.keyboard.press('m'); await p.waitForTimeout(220); if ((await ev(p, () => { const b = MD.engine.debug().bullets[0]; return b && b.el; })) === id) okEl++;
  }
  ok('all 10 orb skins spawn bullets', okEl === elems.length && elems.length === 10, okEl + '/' + elems.length);
  await ev(p, () => { MD.engine.debug().players[0].element = MD.ui.profiles()[0].element; });
  // pity: shuffle bag never repeats back-to-back, all types appear each cycle, injured mage gets a heart soon
  const bag = await ev(p, () => { const d = MD.engine.debug(), out = []; d.players.forEach(q => { q.hp = 40; }); d.match.bag = []; d.match.lastType = null; d.match.history = []; for (let i = 0; i < 400; i++) out.push(d.pickType()); return out; });
  let repeats = 0; for (let i = 1; i < bag.length; i++) if (bag[i] === bag[i - 1]) repeats++;
  const kinds = new Set(bag.slice(0, 13)); const cnt = {}; bag.forEach(t => { cnt[t] = (cnt[t] || 0) + 1; });
  ok('power-up pity: never the same type twice in a row (400 draws)', repeats === 0, 'repeats=' + repeats);
  ok('power-up pity: every type appears (even spread)', Object.keys(cnt).length === 15 && Math.max(...Object.values(cnt)) - Math.min(...Object.values(cnt)) <= 2, JSON.stringify(cnt));
  const heal = await ev(p, () => { const d = MD.engine.debug(); d.players[0].hp = 5; d.match.bag = []; d.match.lastType = null; d.match.history = []; const out = []; for (let i = 0; i < 6; i++) out.push(d.pickType()); d.players[0].hp = 40; return out; });
  ok('pity: a badly hurt mage is offered a heart immediately', heal[0] === 'heal', heal.join());
  // pickups spawn & expire & get collected
  await ev(p, () => { Object.assign(MD.ui.matchOpts(), { powerups: 'high' }); const d = MD.engine.debug(); d.match.opts.powerups = 'high'; d.R.puTimer = 10; });
  await p.waitForTimeout(600); const pc = await ev(p, () => MD.engine.debug().pickups.length); ok('pickup spawns on map', pc >= 1, 'count=' + pc);
  await ev(p, () => { const d = MD.engine.debug(), q = d.pickups[0], pl = d.players[0]; if (q) { pl.x = q.x; pl.y = q.y; pl.buffs = {}; pl.weapon = null; } });
  await p.waitForTimeout(250); ok('pickup collected by walking over it', (await ev(p, () => MD.engine.debug().match.stats[0].powerups)) >= 1);
  // ghost: pass wall, then ejected
  await ev(p, () => { const d = MD.engine.debug(), q = d.players[0]; d.pickups.forEach(x => x.sprite.destroy()); d.pickups.length = 0; d.match.opts.powerups = 'off'; q.buffs = { ghost: 10000 }; q.ghostCharge = 1; q.x = 3 * 16 + 20; q.y = d.H / 2; q.face = 'left'; });
  await p.keyboard.down('ArrowLeft'); await p.waitForTimeout(600); await p.keyboard.up('ArrowLeft');
  const inside = await ev(p, () => { const d = MD.engine.debug(), q = d.players[0]; return d.boxHits(q.x, q.y, 8); }); ok('ghost walks into wall', inside);
  await ev(p, () => { MD.engine.debug().players[0].buffs.ghost = 20; });
  await p.waitForFunction(() => { const d = MD.engine.debug(), q = d.players[0]; return !q.buffs.ghost && q.ghostExit <= 0 && !d.boxHits(q.x, q.y, 8); }, null, { timeout: 8000 }).then(() => ok('ghost ends -> player ejected out of wall', true), () => ok('ghost ends -> player ejected out of wall', false));

  /* ---- D. round + match flow ---- */
  await ev(p, () => { const d = MD.engine.debug(); d.players[0].x = 200; d.players[0].y = d.H / 2; d.players[1].hp = 1; d.hitPlayer(d.players[1], d.players[0], 0, 0, 99); });
  await p.waitForSelector('#ov-round:not(.hidden)', { timeout: 8000 }).then(() => ok('round-end overlay shows', true), () => ok('round-end overlay shows', false));
  await p.click('#round-panel .btn'); await p.waitForFunction(() => MD.engine.state() === 'countdown' || MD.engine.state() === 'playing');
  ok('next round starts (round 2)', (await ev(p, () => MD.engine.debug().match.round)) === 2);
  await p.waitForFunction(() => MD.engine.state() === 'playing', null, { timeout: 8000 });
  for (let i = 0; i < 2; i++) {
    await ev(p, () => { const d = MD.engine.debug(); d.players[1].hp = 1; d.hitPlayer(d.players[1], d.players[0], 0, 0, 99); });
    if (i === 0) { await p.waitForSelector('#ov-round:not(.hidden)', { timeout: 8000 }); await p.click('#round-panel .btn'); await p.waitForFunction(() => MD.engine.state() === 'playing', null, { timeout: 9000 }); }
  }
  await p.waitForSelector('#ov-match:not(.hidden)', { timeout: 8000 }).then(() => ok('match-end overlay shows after 3 wins', true), () => ok('match-end overlay shows after 3 wins', false));
  await p.screenshot({ path: '/home/claude/shots/matchend.png' });
  await p.click('#match-panel .btn.primary'); await p.waitForFunction(() => MD.engine.state() === 'playing', null, { timeout: 12000 });
  { const perf = await ev(p, () => MD.engine.perf); ok('round setup (map gen + bake + sprites) < 250ms', perf.roundMs < 250, perf.roundMs.toFixed(0) + 'ms; avg update ' + (perf.ms / perf.frames).toFixed(2) + 'ms'); }
  ok('rematch restarts', (await ev(p, () => MD.engine.debug().match.round)) === 1);

  /* ---- E. draw (simultaneous kills) ---- */
  await ev(p, () => { const d = MD.engine.debug(); d.players.forEach(q => { q.hp = 1; }); d.hitPlayer(d.players[0], d.players[1], 0, 0, 99); d.hitPlayer(d.players[1], d.players[0], 0, 0, 99); });
  await p.waitForSelector('#ov-round:not(.hidden)', { timeout: 8000 }); ok('simultaneous kill = draw (scores 0:0)', (await ev(p, () => MD.engine.debug().match.scores.join(':'))) === '0:0');
  await p.click('#round-panel .btn');

  /* ---- F. pause / resume ---- */
  await p.waitForFunction(() => MD.engine.state() === 'playing', null, { timeout: 9000 }); await p.keyboard.press('Escape'); await p.waitForSelector('#ov-pause:not(.hidden)');
  const t1 = await ev(p, () => MD.engine.debug().R.clock); await p.waitForTimeout(500); const t2 = await ev(p, () => MD.engine.debug().R.clock); ok('pause freezes game clock', Math.abs(t2 - t1) < 0.001);
  await p.click('#p-resume'); await p.waitForTimeout(300); ok('resume unfreezes', (await ev(p, () => MD.engine.debug().R.clock)) > t2);
  await p.keyboard.press('Escape'); await p.click('#p-quit'); await p.waitForSelector('#screen-menu:not(.hidden)'); ok('quit to menu', true);
  await p.evaluate(() => MD.ui.go('custom')); await p.waitForSelector('#screen-custom:not(.hidden)');
  await p.evaluate(() => { document.querySelectorAll('#custom-grid .pcard')[0].querySelectorAll('.elgrid button')[3].click(); });
  ok('customize: choosing an element persists in profile', (await ev(p, () => MD.ui.profiles()[0].element)) === 'wind');
  await p.evaluate(() => { document.querySelectorAll('#custom-grid .pcard')[0].querySelectorAll('.elgrid button')[1].click(); });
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
