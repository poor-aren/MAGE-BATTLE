/* Procedural sound effects (WebAudio). No audio files needed. The two original mp3 files (gun/bounce) are played through Phaser. */
(function (root) {
  var MD = root.MD, A = MD.audio = {};
  var ctx = null, master = null, sfxGain = null, vol = { master: 0.8, sfx: 1 }, last = {};

  A.init = function () {
    if (ctx) return;
    var AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
    try { ctx = new AC(); master = ctx.createGain(); sfxGain = ctx.createGain(); sfxGain.connect(master); master.connect(ctx.destination); A.setVolumes(vol.master, vol.sfx); } catch (e) { ctx = null; }
  };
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
    o.connect(g); g.connect(sfxGain); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, v, f0, f1, delay, type) {
    if (!ctx) return; var t = ctx.currentTime + (delay || 0), n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = buf; fl.type = type || 'lowpass';
    fl.frequency.setValueAtTime(f0 || 2000, t); if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(v || 0.2, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(sfxGain); s.start(t);
  }
  function arp(notes, step, type, v) { notes.forEach(function (f, i) { tone(f, step * 1.6, type || 'triangle', v || 0.16, null, i * step); }); }

  var SFX = {
    hover: function () { tone(880, 0.04, 'triangle', 0.05); },
    click: function () { tone(520, 0.06, 'square', 0.09, 780); },
    back: function () { tone(420, 0.07, 'square', 0.08, 260); },
    tick: function () { tone(440, 0.1, 'square', 0.1); },
    go: function () { arp([660, 880, 1320], 0.06, 'square', 0.12); },
    laser: function () { tone(1400, 0.3, 'sawtooth', 0.14, 160); noise(0.25, 0.12, 6000, 500, 0, 'bandpass'); },
    pickup: function () { arp([523, 659, 784, 1047], 0.05, 'triangle', 0.15); },
    spawn: function () { tone(1318, 0.12, 'sine', 0.06); tone(1760, 0.16, 'sine', 0.05, null, 0.06); },
    heal: function () { arp([659, 880, 1175, 1568], 0.07, 'sine', 0.17); },
    shield: function () { tone(880, 0.25, 'sine', 0.14, 1480); tone(1320, 0.3, 'triangle', 0.08, 1980, 0.05); },
    shieldBreak: function () { noise(0.25, 0.2, 8000, 800, 0, 'highpass'); tone(700, 0.25, 'sawtooth', 0.12, 150); },
    hit: function () { noise(0.2, 0.28, 3200, 200); tone(180, 0.2, 'square', 0.16, 55); },
    death: function () { noise(0.5, 0.25, 2400, 120); tone(420, 0.7, 'sawtooth', 0.15, 45); tone(210, 0.7, 'square', 0.1, 30, 0.05); },
    ghost: function () { noise(0.5, 0.1, 400, 3000, 0, 'bandpass'); tone(300, 0.5, 'sine', 0.08, 900); },
    speed: function () { tone(280, 0.28, 'triangle', 0.14, 1000); noise(0.2, 0.06, 1200, 5000, 0, 'bandpass'); },
    big: function () { tone(120, 0.3, 'sawtooth', 0.14, 300); },
    triple: function () { arp([392, 523, 659], 0.045, 'square', 0.1); },
    rapid: function () { tone(660, 0.05, 'square', 0.1); tone(990, 0.05, 'square', 0.1, null, 0.05); },
    expire: function () { tone(360, 0.25, 'triangle', 0.1, 140); },
    roundWin: function () { arp([523, 659, 784, 1047], 0.09, 'triangle', 0.17); },
    roundDraw: function () { tone(300, 0.3, 'triangle', 0.14, 200); },
    matchWin: function () { arp([523, 659, 784, 1047, 784, 1047, 1319, 1568], 0.11, 'square', 0.11); arp([262, 330, 392, 523], 0.22, 'triangle', 0.14); },
    pause: function () { tone(500, 0.08, 'square', 0.08, 300); }
  };
  A.play = function (name, minGapMs) {
    if (!ctx || !SFX[name]) return;
    var now = Date.now(); if (minGapMs && last[name] && now - last[name] < minGapMs) return; last[name] = now;
    try { SFX[name](); } catch (e) { /* audio must never break the game */ }
  };
})(window);
