/* Procedural sound effects (WebAudio). No audio files needed. The two original mp3 files (gun/bounce) are played through Phaser. */
(function (root) {
  var MD = root.MD, A = MD.audio = {};
  var ctx = null, master = null, sfxGain = null, rev = null, useRev = false, vol = { master: 0.8, sfx: 1 }, last = {};

  A.init = function () {
    if (ctx) return;
    var AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
    try { ctx = new AC(); master = ctx.createGain(); sfxGain = ctx.createGain(); sfxGain.connect(master); master.connect(ctx.destination); makeReverb(); A.setVolumes(vol.master, vol.sfx); } catch (e) { ctx = null; }
  };
  /** short synthetic room reverb (decaying noise impulse) used by explosions and big magic */
  function makeReverb() {
    try {
      var len = Math.floor(ctx.sampleRate * 1.3), buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (var ch = 0; ch < 2; ch++) { var d = buf.getChannelData(ch); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      rev = ctx.createConvolver(); rev.buffer = buf; var g = ctx.createGain(); g.gain.value = 0.32; rev.connect(g); g.connect(master);
    } catch (e) { rev = null; }
  }
  function wet(fn) { useRev = true; try { fn(); } finally { useRev = false; } }
  var buffers = {};
  function decodeSamples() {
    var snd = root.INLINE_ASSETS && root.INLINE_ASSETS.snd; if (!ctx || !snd) return;
    Object.keys(snd).forEach(function (k) {
      if (buffers[k] !== undefined) return; buffers[k] = null;
      try {
        var b64 = snd[k].split(',')[1], bin = atob(b64), arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        ctx.decodeAudioData(arr.buffer, function (buf) { buffers[k] = buf; }, function () { /* decoding failed: stay silent */ });
      } catch (e) { /* ignore */ }
    });
  }
  /** play one of the original mp3 samples (gun / bounce) */
  A.has = function (name) { return !!SFX[name]; };
  A.names = function () { return Object.keys(SFX); };
  A.sample = function (name, v, minGapMs) {
    if (!ctx || !buffers[name]) return; var now = Date.now(); if (minGapMs && last['s' + name] && now - last['s' + name] < minGapMs) return; last['s' + name] = now;
    var s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buffers[name]; s.playbackRate.value = 0.96 + Math.random() * 0.08; g.gain.value = v == null ? 0.5 : v; s.connect(g); g.connect(sfxGain); s.start();
  };
  A.resume = function () { A.init(); decodeSamples(); if (ctx && ctx.state === 'suspended') ctx.resume(); };
  A.setVolumes = function (m, s) { vol.master = m; vol.sfx = s; if (master) { master.gain.value = m; sfxGain.gain.value = s; } };
  A.volume = function () { return vol.master * vol.sfx; };

  function tone(f0, dur, type, v, f1, delay) {
    if (!ctx) return; var t = ctx.currentTime + (delay || 0), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v || 0.2, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(sfxGain); if (useRev && rev) g.connect(rev); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, v, f0, f1, delay, type) {
    if (!ctx) return; var t = ctx.currentTime + (delay || 0), n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; fl.type = type || 'lowpass';
    fl.frequency.setValueAtTime(f0 || 2000, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(v || 0.2, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(sfxGain); if (useRev && rev) g.connect(rev); s.start(t);
  }
  function arp(notes, step, type, v) { notes.forEach(function (f, i) { tone(f, step * 1.6, type || 'triangle', v || 0.16, null, i * step); }); }

  var SFX = {
    hover: function () { tone(880, 0.04, 'triangle', 0.05); },
    click: function () { tone(520, 0.06, 'square', 0.09, 780); },
    back: function () { tone(420, 0.07, 'square', 0.08, 260); },
    tick: function () { tone(440, 0.1, 'square', 0.1); },
    go: function () { arp([660, 880, 1320], 0.06, 'square', 0.12); },
    laser: function () { wet(function () { tone(1400, 0.32, 'sawtooth', 0.14, 140); tone(2800, 0.2, 'square', 0.05, 400); noise(0.28, 0.12, 6500, 500, 0, 'bandpass'); }); },
    pickup: function () { arp([523, 659, 784, 1047], 0.05, 'triangle', 0.15); },
    spawn: function () { tone(1318, 0.12, 'sine', 0.06); tone(1760, 0.16, 'sine', 0.05, null, 0.06); },
    heal: function () { arp([659, 880, 1175, 1568], 0.07, 'sine', 0.17); },
    shield: function () { tone(880, 0.25, 'sine', 0.14, 1480); tone(1320, 0.3, 'triangle', 0.08, 1980, 0.05); },
    shieldBreak: function () { noise(0.25, 0.2, 8000, 800, 0, 'highpass'); tone(700, 0.25, 'sawtooth', 0.12, 150); },
    hit: function () { noise(0.2, 0.28, 3200, 200); tone(180, 0.2, 'square', 0.16, 55); },
    death: function () { wet(function () { noise(0.5, 0.25, 2400, 120); tone(420, 0.7, 'sawtooth', 0.15, 45); tone(210, 0.7, 'square', 0.1, 30, 0.05); }); },
    ghost: function () { noise(0.5, 0.1, 400, 3000, 0, 'bandpass'); tone(300, 0.5, 'sine', 0.08, 900); },
    speed: function () { tone(280, 0.28, 'triangle', 0.14, 1000); noise(0.2, 0.06, 1200, 5000, 0, 'bandpass'); },
    big: function () { tone(120, 0.3, 'sawtooth', 0.14, 300); },
    triple: function () { arp([392, 523, 659], 0.045, 'square', 0.1); },
    rapid: function () { tone(660, 0.05, 'square', 0.1); tone(990, 0.05, 'square', 0.1, null, 0.05); },
    expire: function () { tone(360, 0.25, 'triangle', 0.1, 140); },
    roundWin: function () { arp([523, 659, 784, 1047], 0.09, 'triangle', 0.17); },
    roundDraw: function () { tone(300, 0.3, 'triangle', 0.14, 200); },
    matchWin: function () { arp([523, 659, 784, 1047, 784, 1047, 1319, 1568], 0.11, 'square', 0.11); arp([262, 330, 392, 523], 0.22, 'triangle', 0.14); },
    // ---- per-element orb shots ----
    shot_arcane: function () { tone(660, 0.09, 'triangle', 0.12, 1100); tone(1320, 0.12, 'sine', 0.06, 880, 0.02); },
    shot_fire: function () { noise(0.28, 0.2, 1400, 300, 0, 'bandpass'); tone(210, 0.22, 'sawtooth', 0.07, 110); noise(0.05, 0.12, 5000, 2000, 0.06, 'highpass'); noise(0.04, 0.1, 5000, 2000, 0.14, 'highpass'); },
    shot_water: function () { tone(450, 0.1, 'sine', 0.16, 900); tone(800, 0.14, 'sine', 0.12, 380, 0.09); noise(0.1, 0.05, 2500, 800, 0, 'bandpass'); },
    shot_wind: function () { noise(0.34, 0.17, 400, 2800, 0, 'bandpass'); noise(0.25, 0.08, 3000, 700, 0.1, 'bandpass'); },
    shot_lightning: function () { tone(1900, 0.09, 'square', 0.1, 220); noise(0.09, 0.2, 7000, 1500, 0, 'highpass'); tone(90, 0.16, 'sawtooth', 0.08, 60, 0.03); },
    shot_earth: function () { tone(95, 0.2, 'sine', 0.22, 48); noise(0.14, 0.15, 700, 140, 0, 'lowpass'); },
    shot_ice: function () { arp([1568, 2093, 2637], 0.035, 'sine', 0.09); tone(2200, 0.12, 'triangle', 0.06, 1300, 0.03); },
    shot_dark: function () { tone(140, 0.38, 'sawtooth', 0.07, 55); noise(0.32, 0.1, 320, 120, 0, 'lowpass'); tone(70, 0.3, 'sine', 0.12, 40); },
    shot_light: function () { arp([1318, 1760, 2349], 0.04, 'sine', 0.1); tone(880, 0.16, 'triangle', 0.07, 1760); },
    shot_slime: function () { tone(380, 0.07, 'sine', 0.12, 700); tone(430, 0.07, 'sine', 0.1, 760, 0.07); tone(340, 0.08, 'sine', 0.1, 640, 0.14); noise(0.12, 0.04, 1200, 500, 0.02, 'bandpass'); },
    shot_rapid: function () { tone(980, 0.035, 'square', 0.06, 700); },
    shot_big: function () { tone(120, 0.26, 'sawtooth', 0.12, 60); noise(0.18, 0.1, 900, 200, 0, 'lowpass'); },
    // ---- empowered element casts ----
    cast_fire: function () { wet(function () { noise(0.5, 0.22, 1800, 250, 0, 'bandpass'); tone(160, 0.45, 'sawtooth', 0.1, 70); noise(0.08, 0.14, 6000, 2500, 0.1, 'highpass'); }); },
    cast_lightning: function () { wet(function () { noise(0.12, 0.3, 8000, 1200, 0, 'highpass'); tone(2400, 0.14, 'square', 0.12, 160); tone(70, 0.5, 'sawtooth', 0.12, 40, 0.05); }); },
    cast_wind: function () { wet(function () { noise(0.55, 0.22, 300, 3200, 0, 'bandpass'); noise(0.4, 0.12, 3500, 500, 0.15, 'bandpass'); }); },
    cast_water: function () { wet(function () { tone(300, 0.2, 'sine', 0.2, 1000); tone(900, 0.25, 'sine', 0.14, 280, 0.12); noise(0.3, 0.1, 2800, 600, 0.05, 'bandpass'); }); },
    // ---- weapons ----
    weaponGet: function () { arp([392, 523, 659, 784, 1047], 0.045, 'square', 0.1); noise(0.04, 0.12, 4000, 2000, 0, 'highpass'); },
    weaponEnd: function () { arp([784, 523, 330], 0.07, 'triangle', 0.11); },
    denied: function () { tone(130, 0.09, 'square', 0.1, 90); tone(100, 0.09, 'square', 0.1, 70, 0.1); },
    cast_ice: function () { wet(function () { arp([2093, 2637, 3136], 0.04, 'sine', 0.1); noise(0.3, 0.1, 6000, 2500, 0, 'highpass'); tone(1600, 0.3, 'triangle', 0.07, 900, 0.05); }); },
    cast_dark: function () { wet(function () { tone(110, 0.55, 'sawtooth', 0.12, 45); noise(0.5, 0.14, 500, 120, 0, 'lowpass'); tone(260, 0.4, 'sine', 0.08, 60, 0.05); }); },
    cast_slime: function () { tone(240, 0.1, 'sine', 0.16, 420); tone(300, 0.1, 'sine', 0.14, 520, 0.1); noise(0.2, 0.09, 900, 300, 0, 'bandpass'); },
    cast_light: function () { wet(function () { arp([1047, 1319, 1568, 2093], 0.045, 'sine', 0.1); noise(0.2, 0.06, 7000, 3000, 0, 'highpass'); }); },
    freeze: function () { wet(function () { noise(0.22, 0.2, 7000, 3000, 0, 'highpass'); tone(2400, 0.22, 'triangle', 0.1, 600); tone(1500, 0.3, 'sine', 0.07, 400, 0.05); }); },
    thaw: function () { noise(0.3, 0.18, 6000, 1500, 0, 'highpass'); tone(1800, 0.12, 'triangle', 0.1, 700); tone(1200, 0.1, 'triangle', 0.08, 500, 0.08); },
    teleport: function () { wet(function () { tone(900, 0.28, 'sine', 0.12, 120); tone(140, 0.3, 'sine', 0.12, 700, 0.28); noise(0.5, 0.08, 400, 2500, 0, 'bandpass'); }); },
    slowGoo: function () { noise(0.25, 0.14, 800, 250, 0, 'lowpass'); tone(280, 0.2, 'sine', 0.12, 140); tone(200, 0.22, 'sine', 0.1, 100, 0.1); },
    splat: function () { noise(0.16, 0.2, 1200, 250, 0, 'lowpass'); tone(200, 0.12, 'sine', 0.14, 70); },
    confuse: function () { tone(660, 0.12, 'triangle', 0.1, 880); tone(880, 0.12, 'triangle', 0.1, 520, 0.12); tone(560, 0.14, 'triangle', 0.1, 780, 0.24); },
    // ---- defence & status ----
    reflect: function () { tone(1760, 0.16, 'triangle', 0.14, 2800); tone(3520, 0.22, 'sine', 0.07, 3000, 0.02); noise(0.05, 0.12, 8000, 4000, 0, 'highpass'); },
    phaseHit: function () { noise(0.28, 0.14, 900, 3200, 0, 'bandpass'); tone(700, 0.26, 'sine', 0.12, 1600); },
    ignite: function () { wet(function () { noise(0.3, 0.2, 1600, 400, 0, 'bandpass'); noise(0.06, 0.14, 5000, 2000, 0.05, 'highpass'); noise(0.05, 0.12, 5000, 2000, 0.14, 'highpass'); }); },
    burnTick: function () { noise(0.07, 0.09, 6000, 2500, 0, 'highpass'); noise(0.05, 0.07, 5000, 2000, 0.05, 'highpass'); },
    steam: function () { noise(0.5, 0.15, 5000, 1200, 0, 'highpass'); tone(600, 0.4, 'sine', 0.05, 150); },
    stunZap: function () { wet(function () { tone(700, 0.34, 'sawtooth', 0.13, 70); noise(0.34, 0.14, 2600, 600, 0, 'bandpass'); noise(0.04, 0.2, 8000, 3000, 0.1, 'highpass'); noise(0.04, 0.2, 8000, 3000, 0.2, 'highpass'); }); },
    wetSplash: function () { noise(0.3, 0.2, 1800, 400, 0, 'lowpass'); tone(650, 0.12, 'sine', 0.12, 280); tone(420, 0.16, 'sine', 0.08, 200, 0.08); },
    knock: function () { noise(0.22, 0.16, 600, 200, 0, 'bandpass'); tone(95, 0.18, 'sine', 0.26, 45); },
    footstep: function () { noise(0.04, 0.045, 700 + Math.random() * 500, 300, 0, 'lowpass'); },
    pause: function () { tone(500, 0.08, 'square', 0.08, 300); }
  };
  A.play = function (name, minGapMs) {
    if (!ctx || !SFX[name]) return;
    var now = Date.now(); if (minGapMs && last[name] && now - last[name] < minGapMs) return; last[name] = now;
    try { SFX[name](); } catch (e) { /* audio must never break the game */ }
  };
})(window);
