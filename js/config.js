/* All tunable game constants live here. Change numbers here, not in the engine. */
(function (root) {
  var MD = root.MD = root.MD || {};
  MD.cfg = {
    VERSION: '2.0.0',
    TILE: 16,            // source art tile size (px)
    SCALE: 2,            // character sprite scale
    SPRITE_TOP_PAD: 8,   // extra transparent rows added on top of generated character textures (for hats)

    PLAYER: { SPEED: 180, RADIUS: 11, BOX: 10, HP: 3, SPEED_BOOST: 1.55 },
    BULLET: { SPEED: 250, TTL: 20000, MAX: 10, MAX_RAPID: 16, R: 4, R_BIG: 8, GRACE: 180, MUZZLE: 20,
              COOLDOWN: 140, COOLDOWN_RAPID: 70, SPREAD_DEG: 13 },
    LASER: { COOLDOWN: 1100, LIFE: 260, BOUNCES: 4, MAXLEN: 2400, STEP: 3 },
    POWER: { LIFE: 10000, BLINK: 3000, PICKUP_R: 15, MAX_ON_MAP: { low: 1, normal: 2, high: 3 },
             INTERVAL: { low: [9000, 15000], normal: [5000, 9000], high: [3000, 6000] } },

    // Power-ups. dur = buff length in ms after pickup. instant = applied immediately, no timer.
    POWERUPS: {
      speed:   { name: 'Swift Boots',  desc: 'Run 55% faster',               dur: 20000, color: '#ffd24a', weight: 3 },
      bigball: { name: 'Giant Orb',    desc: 'Your orbs are twice as big',   dur: 20000, color: '#ff7a45', weight: 3 },
      triple:  { name: 'Triple Cast',  desc: 'Fire three orbs in a fan',     dur: 20000, color: '#c77dff', weight: 3 },
      laser:   { name: 'Arcane Laser', desc: 'Instant beam that bounces',    dur: 20000, color: '#ff4d6d', weight: 2 },
      ghost:   { name: 'Phase Shift',  desc: 'Walk through walls',           dur: 20000, color: '#9ad7ff', weight: 2 },
      shield:  { name: 'Aegis',        desc: 'Absorbs the next hit',         dur: 20000, color: '#5ee6a8', weight: 3 },
      rapid:   { name: 'Rapid Cast',   desc: 'Fire much faster',             dur: 20000, color: '#ffb703', weight: 3 },
      heal:    { name: 'Vital Heart',  desc: 'Restore one heart',            dur: 0, instant: true, color: '#ff5c8a', weight: 2 }
    },

    // Map themes: palette-swap of the original plum/brown art. hue/sat replace the source colour's hue/saturation (lightness is kept).
    THEMES: {
      dungeon: { name: 'Crypt',       floor: null,                        wall: null,                       bg: '#493743', glow: '#ffb15a', ambient: 'dust' },
      frost:   { name: 'Frostkeep',   floor: { h: 205, s: 0.34, l: 0.06 }, wall: { h: 215, s: 0.36, l: 0.02 }, bg: '#243447', glow: '#9fdcff', ambient: 'snow' },
      lava:    { name: 'Emberhall',   floor: { h: 8,   s: 0.50, l: 0.0 },  wall: { h: 355, s: 0.42, l: -0.02 }, bg: '#3a1515', glow: '#ff7a2f', ambient: 'embers' },
      forest:  { name: 'Mossgrove',   floor: { h: 120, s: 0.28, l: 0.02 }, wall: { h: 150, s: 0.30, l: 0.0 },  bg: '#1f3326', glow: '#b6ff8a', ambient: 'fireflies' },
      arcane:  { name: 'Voidspire',   floor: { h: 268, s: 0.38, l: 0.03 }, wall: { h: 285, s: 0.45, l: 0.02 }, bg: '#2a1745', glow: '#d58bff', ambient: 'sparkles' },
      desert:  { name: 'Sunscar',     floor: { h: 36,  s: 0.42, l: 0.10 }, wall: { h: 24,  s: 0.36, l: 0.04 }, bg: '#4a3622', glow: '#ffd27a', ambient: 'dust' },
      toxic:   { name: 'Blightmire',  floor: { h: 85,  s: 0.38, l: 0.03 }, wall: { h: 100, s: 0.34, l: 0.0 },  bg: '#26301a', glow: '#c6ff3d', ambient: 'spores' }
    },
    THEME_ORDER: ['dungeon', 'frost', 'lava', 'forest', 'arcane', 'desert', 'toxic'],

    MAP_STYLES: { maze: 'Labyrinth', rooms: 'Chambers', cave: 'Caverns', arena: 'Colosseum' },

    // Character customisation
    BODY_PRESETS: [
      { id: 'classic', name: 'Classic',  h: null },
      { id: 'crimson', name: 'Crimson',  h: 355, s: 0.58 },
      { id: 'amber',   name: 'Amber',    h: 28,  s: 0.62 },
      { id: 'gold',    name: 'Gold',     h: 47,  s: 0.62 },
      { id: 'lime',    name: 'Lime',     h: 92,  s: 0.52 },
      { id: 'emerald', name: 'Emerald',  h: 150, s: 0.50 },
      { id: 'teal',    name: 'Teal',     h: 176, s: 0.52 },
      { id: 'azure',   name: 'Azure',    h: 214, s: 0.62 },
      { id: 'indigo',  name: 'Indigo',   h: 243, s: 0.55 },
      { id: 'violet',  name: 'Violet',   h: 275, s: 0.52 },
      { id: 'magenta', name: 'Magenta',  h: 312, s: 0.52 },
      { id: 'rose',    name: 'Rose',     h: 337, s: 0.58 },
      { id: 'ash',     name: 'Ash',      h: 220, s: 0.06 }
    ],
    ACCENTS: ['#ffd24a', '#ff4d6d', '#43d9ff', '#5ee6a8', '#c77dff', '#ff8fd0', '#ff9a3c', '#f2f2f2'],
    ACCESSORIES: [
      { id: 'none',     name: 'None' },
      { id: 'wizard',   name: 'Wizard Hat' },
      { id: 'crown',    name: 'Crown' },
      { id: 'horns',    name: 'Horns' },
      { id: 'halo',     name: 'Halo' },
      { id: 'headband', name: 'Headband' },
      { id: 'ears',     name: 'Cat Ears' }
    ],
    DEFAULT_PROFILES: [
      { name: 'MAGE I',  body: { id: 'crimson', h: 355, s: 0.58 }, accent: '#ffd24a', accessory: 'wizard' },
      { name: 'MAGE II', body: { id: 'azure',   h: 214, s: 0.62 }, accent: '#43d9ff', accessory: 'wizard' }
    ],
    DEFAULT_SETTINGS: {
      master: 0.8, sfx: 1, shake: true, particles: 'high', reducedMotion: false, showFps: false,
      mqtt: { enabled: false, host: 'test.mosquitto.org', port: 8080, ssl: false, topic1: 'player1', topic2: 'player2', stale: 0 }
    },
    DEFAULT_MATCH: { mode: '2p', style: 'random', theme: 'random', rounds: 3, hp: 3, powerups: 'normal', size: 'medium' },

    KEYS: [
      { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', fire: 'KeyM',
        label: { up: '↑', down: '↓', left: '←', right: '→', fire: 'M' } },
      { up: 'KeyE', down: 'KeyD', left: 'KeyS', right: 'KeyF', fire: 'KeyQ',
        label: { up: 'E', down: 'D', left: 'S', right: 'F', fire: 'Q' } }
    ]
  };
})(typeof window !== 'undefined' ? window : globalThis);
