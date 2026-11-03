/* Shared helpers: RNG, math, colour conversion. Works in browser and Node (tools). */
(function (root) {
  var MD = root.MD = root.MD || {};
  var U = MD.util = {};

  /** Seeded RNG (mulberry32). Returns function() -> [0,1). */
  U.rng = function (seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  U.randSeed = function () { return (Math.random() * 4294967296) >>> 0; };
  U.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  U.lerp = function (a, b, t) { return a + (b - a) * t; };
  U.pick = function (arr, r) { return arr[Math.floor((r || Math.random)() * arr.length)]; };
  U.shuffle = function (arr, r) {
    r = r || Math.random;
    for (var i = arr.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
    return arr;
  };

  U.hexToRgb = function (hex) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    var n = parseInt(hex, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  U.rgbToHex = function (r, g, b) {
    return '#' + ((1 << 24) + (Math.round(r) << 16) + (Math.round(g) << 8) + Math.round(b)).toString(16).slice(1);
  };
  /** rgb 0-255 -> [h 0-360, s 0-1, l 0-1] */
  U.rgbToHsl = function (r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b), h = 0, s = 0, l = (mx + mn) / 2;
    if (mx !== mn) {
      var d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  };
  /** h 0-360, s 0-1, l 0-1 -> [r,g,b] 0-255 */
  U.hslToRgb = function (h, s, l) {
    h = ((h % 360) + 360) % 360 / 360;
    var r, g, b;
    if (s === 0) { r = g = b = l; } else {
      var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
      var f = function (t) {
        if (t < 0) t += 1; if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
      };
      r = f(h + 1 / 3); g = f(h); b = f(h - 1 / 3);
    }
    return [r * 255, g * 255, b * 255];
  };
  U.hsl = function (h, s, l) { var c = U.hslToRgb(h, s, l); return U.rgbToHex(c[0], c[1], c[2]); };
  U.hexNum = function (hex) { return parseInt(hex.replace('#', ''), 16); };
  U.fmtTime = function (ms) { var s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); };
  U.isTouch = function () { return ('ontouchstart' in root) || (root.navigator && root.navigator.maxTouchPoints > 0); };
})(typeof window !== 'undefined' ? window : globalThis);
