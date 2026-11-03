/* All tunable game constants live here. Change numbers here, not in the engine. */
(function (root) {
  var MD = root.MD = root.MD || {};
  MD.cfg = {
    VERSION: '2.3.0',
    TILE: 16,            // source art tile size (px)
    SCALE: 2,            // character sprite scale
    SPRITE_TOP_PAD: 8,   // extra transparent rows added on top of generated character textures (for hats)

    PLAYER: { SPEED: 200, RADIUS: 11, BOX: 10, HP: 30, SPEED_BOOST: 1.4 },
    BULLET: { SPEED: 290, SLIME_SPEED: 125, TTL: 5000, FADE_MS: 1200, MAX: 5, MAX_RAPID: 8, R: 4, R_BIG: 8, GRACE: 180, MUZZLE: 20, COOLDOWN: 140, COOLDOWN_RAPID: 90, SPREAD_DEG: 13 },
    LASER: { COOLDOWN: 700, LIFE: 420, MAXLEN: 3000, STEP: 3 },   // straight beam: stops at the first wall or mage, never bounces

    /*
     * HP / DAMAGE MODEL (HP default 30).  Unit = a plain orb (5).  Damage ~ how hard the attack is to land, how often it can be used and what it costs.
     *   plain orb 5, only 5 in the air at once    -> 6 clean hits kill; ammo is the real limit, so spamming is not an option
     *   rapid 3 / triple 4 / giant +3             -> volume or size traded against per-orb damage
     *   laser 8 (3 charges, 0.7 s apart)          -> undodgeable, but 24 total at best and it needs a clear line
     *   element orbs 2-4 + an effect              -> the effect is the payload; each one has a counter (see interplay below)
     *   heal +8 (~27% HP)
     * Crowd control (stun, freeze) never chains: after one ends the target is immune to both for 1.5 s. Slow and confuse are not locks, so they can be refreshed.
     * Interplay: Water douses Fire. Fire thaws Ice and burns off Slime, but does not ignite a Wet target (steam). Lightning stuns longer on a Wet target.
     *            Ice freezes a Wet target longer (and the water turns to ice).
     */
    DAMAGE: { orb: 5, rapid: 3, triple: 4, bigBonus: 3, laser: 8, fire: 3, lightning: 4, wind: 3, water: 3, ice: 3, dark: 3, slime: 2, light: 3, burnTick: 1, heal: 8 },
    STATUS: { burnDur: 4, burnTick: 1, stun: 1.0, stunWet: 1.8, freeze: 2.0, freezeWet: 2.5, ccImmunity: 1.5, wet: 3, slow: 5, slowFactor: 0.5, confuse: 3, knockPx: 48, knockT: 0.18, teleportMinFromTarget: 240, teleportMinFromCaster: 160 },
    SHIELD: { CHARGES: 3 }, GHOST: { CHARGES: 1 },
    // power-up spawning: shuffle bag (every type once per cycle, never the same type twice in a row) + heal pity
    PITY: { HEAL_HP_FRAC: 0.35, HEAL_LOOKBACK: 3 },
    POWER: { LIFE: 10000, BLINK: 3000, PICKUP_R: 15, MAX_ON_MAP: { low: 1, normal: 2, high: 3 },
             INTERVAL: { low: [9000, 15000], normal: [5000, 9000], high: [3000, 6000] } },

    // Power-ups. kind: buff = timed (dur ms) | charge = lasts until used up | weapon = fills the single weapon slot (replaces the old one) | instant.
    POWERUPS: {
      speed:     { kind: 'buff',    name: 'Swift Boots',   desc: 'Run 40% faster for 10 s',                       dur: 10000, color: '#ffd24a' },
      bigball:   { kind: 'buff',    name: 'Giant Orb',     desc: 'Bigger orbs, +2 damage, for 10 s',              dur: 10000, color: '#ff7a45' },
      triple:    { kind: 'buff',    name: 'Triple Cast',   desc: 'Three orbs in a fan for 10 s (3 dmg each)',     dur: 10000, color: '#c77dff' },
      rapid:     { kind: 'buff',    name: 'Rapid Cast',    desc: 'Fire much faster for 10 s (2 dmg each)',        dur: 10000, color: '#ffb703' },
      ghost:     { kind: 'buff',    name: 'Phase Shift',   desc: '10 s: walk through walls, immune to the first hit, cannot shoot', dur: 10000, color: '#9ad7ff' },
      shield:    { kind: 'charge',  name: 'Mirror Aegis',  desc: 'Reflects the next 3 orbs back at the shooter', dur: 0, charges: 3, color: '#5ee6a8' },
      heal:      { kind: 'instant', name: 'Vital Heart',   desc: 'Restore 8 HP',                                  dur: 0, color: '#ff5c8a' },
      laser:     { kind: 'weapon',  name: 'Arcane Laser',  desc: '3 instant straight beams (7 dmg), no bounce',    dur: 0, charges: 3, color: '#ff4d6d' },
      fire:      { kind: 'weapon',  name: 'Fire Orb',      desc: 'Next shot burns: 3 dmg + 1/s for 4 s',           dur: 0, charges: 1, color: '#ff9a2e', element: 'fire' },
      lightning: { kind: 'weapon',  name: 'Thunder Orb',   desc: 'Next shot stuns for 1 s (1.8 s if wet)',             dur: 0, charges: 1, color: '#ffe94d', element: 'lightning' },
      wind:      { kind: 'weapon',  name: 'Gale Orb',      desc: 'Next shot knocks the target back',               dur: 0, charges: 1, color: '#bff3e0', element: 'wind' },
      water:     { kind: 'weapon',  name: 'Aqua Orb',      desc: 'Next shot soaks: no shooting for 3 s, douses fire', dur: 0, charges: 1, color: '#4cc9ff', element: 'water' },
      ice:       { kind: 'weapon',  name: 'Frost Orb',     desc: 'Next shot freezes the target solid for 2 s',     dur: 0, charges: 1, color: '#a6ecff', element: 'ice' },
      dark:      { kind: 'weapon',  name: 'Void Orb',      desc: 'Next shot teleports the target far away',        dur: 0, charges: 1, color: '#9b4dff', element: 'dark' },
      slime:     { kind: 'weapon',  name: 'Slime Orb',     desc: 'Slow orb that never fades until it hits: slows for 5 s', dur: 0, charges: 1, color: '#8bdc3a', element: 'slime' },
      light:     { kind: 'weapon',  name: 'Prism Orb',     desc: 'Next shot confuses: controls inverted for 3 s',  dur: 0, charges: 1, color: '#ffe9a3', element: 'light' }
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

    MAP_BASE: { small: 64, medium: 88, large: 112 },   // tiles across the screen (phones are capped at 64)
    MAP_STYLES: { maze: 'Labyrinth', rooms: 'Chambers', cave: 'Caverns', arena: 'Colosseum' },


    // Spell elements: purely cosmetic (sprite, trail, sparks, laser colour). They never change damage, speed or hitbox.
    ELEMENTS: {
      arcane:    { name: 'Arcane',    core: '#ffffff', mid: '#c4b0ff', dark: '#6d4cff', glow: '#a78bfa', trail: { c: ['#c4b0ff', '#ffffff', '#a78bfa'], vy: 0, grav: 0, life: 0.30, size: 2, drag: 0.94 } },
      fire:      { name: 'Fire',      core: '#fff3b0', mid: '#ff9a2e', dark: '#d8321a', glow: '#ff7a2f', trail: { c: ['#ffd24a', '#ff9a2e', '#ff5a1f'], vy: -38, grav: -40, life: 0.42, size: 3, drag: 0.95 } },
      water:     { name: 'Water',     core: '#e8fbff', mid: '#4cc9ff', dark: '#1f6fe0', glow: '#4cc9ff', trail: { c: ['#9be7ff', '#4cc9ff', '#ffffff'], vy: 8, grav: 120, life: 0.40, size: 2, drag: 0.96 } },
      wind:      { name: 'Wind',      core: '#ffffff', mid: '#c8f5e6', dark: '#7fd1b9', glow: '#bff3e0', trail: { c: ['#ffffff', '#d6fff2', '#9be8cf'], vy: 0, grav: 0, life: 0.32, size: 2, drag: 0.82, spread: 26 } },
      lightning: { name: 'Lightning', core: '#ffffff', mid: '#ffe94d', dark: '#6b4cff', glow: '#fff06a', trail: { c: ['#fff7a0', '#ffe94d', '#ffffff'], vy: 0, grav: 0, life: 0.16, size: 2, drag: 0.9, spread: 70 } },
      earth:     { name: 'Earth',     core: '#d9b382', mid: '#a0713f', dark: '#5e3f23', glow: '#c59a5f', trail: { c: ['#a0713f', '#7a5530', '#5e3f23'], vy: 0, grav: 260, life: 0.50, size: 2, drag: 0.97 } },
      ice:       { name: 'Ice',       core: '#ffffff', mid: '#bdf1ff', dark: '#5fb7e8', glow: '#a6ecff', trail: { c: ['#ffffff', '#bdf1ff', '#8fdcf5'], vy: 4, grav: 60, life: 0.46, size: 2, drag: 0.96 } },
      dark:      { name: 'Darkness',    core: '#e5b3ff', mid: '#8a3fd1', dark: '#2a0d4a', glow: '#9b4dff', trail: { c: ['#4b1c7a', '#8a3fd1', '#1d0836'], vy: -12, grav: -10, life: 0.52, size: 3, drag: 0.95 } },
      light:     { name: 'Light',     core: '#ffffff', mid: '#ffe9a3', dark: '#f0b429', glow: '#fff2b8', trail: { c: ['#fff7cf', '#ffe08a', '#ffffff'], vy: 0, grav: 0, life: 0.42, size: 2, drag: 0.93, spread: 18 } },
      slime:     { name: 'Slime',    core: '#eaffb0', mid: '#8bdc3a', dark: '#3b7d1c', glow: '#9aff4d', trail: { c: ['#b6f542', '#6fbf2d', '#d9ff8a'], vy: -26, grav: -24, life: 0.50, size: 2, drag: 0.95 } }
    },
    ELEMENT_ORDER: ['arcane', 'fire', 'water', 'wind', 'lightning', 'earth', 'ice', 'dark', 'light', 'slime'],
    ELEMENT_RENAMES: { shadow: 'dark', poison: 'slime' },   // old saved profiles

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
      { name: 'MAGE I',  body: { id: 'crimson', h: 355, s: 0.58 }, accent: '#ffd24a', accessory: 'wizard', element: 'arcane' },
      { name: 'MAGE II', body: { id: 'azure',   h: 214, s: 0.62 }, accent: '#43d9ff', accessory: 'wizard', element: 'ice' }
    ],
    DEFAULT_SETTINGS: {
      master: 0.8, sfx: 1, shake: true, particles: 'high', reducedMotion: false, showFps: false,
      mqtt: { enabled: false, host: 'test.mosquitto.org', port: 8080, ssl: false, topic1: 'player1', topic2: 'player2', stale: 0 }
    },
    DEFAULT_MATCH: { mode: '2p', style: 'random', theme: 'random', rounds: 3, hp: 30, powerups: 'normal', size: 'medium' },

    KEYS: [
      { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', fire: 'KeyM',
        label: { up: '↑', down: '↓', left: '←', right: '→', fire: 'M' } },
      { up: 'KeyE', down: 'KeyD', left: 'KeyS', right: 'KeyF', fire: 'KeyQ',
        label: { up: 'E', down: 'D', left: 'S', right: 'F', fire: 'Q' } }
    ]
  };
})(typeof window !== 'undefined' ? window : globalThis);
