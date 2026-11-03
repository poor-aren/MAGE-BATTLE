/* localStorage wrapper. Never throws (storage may be blocked / full / unavailable). */
(function (root) {
  var MD = root.MD = root.MD || {};
  var PFX = 'mageduel.v2.';
  var mem = {};
  MD.store = {
    get: function (key, def) {
      try {
        var raw = root.localStorage.getItem(PFX + key);
        if (raw === null) return def;
        return JSON.parse(raw);
      } catch (e) { return (key in mem) ? mem[key] : def; }
    },
    set: function (key, val) {
      mem[key] = val;
      try { root.localStorage.setItem(PFX + key, JSON.stringify(val)); } catch (e) { /* ignore */ }
    },
    /** Deep-merge saved object over defaults so new keys added in later versions appear. */
    getMerged: function (key, def) {
      var saved = MD.store.get(key, null);
      return merge(JSON.parse(JSON.stringify(def)), saved);
    },
    clearAll: function () {
      mem = {};
      try { Object.keys(root.localStorage).forEach(function (k) { if (k.indexOf(PFX) === 0) root.localStorage.removeItem(k); }); } catch (e) { /* ignore */ }
    }
  };
  function merge(base, over) {
    if (!over || typeof over !== 'object') return base;
    Object.keys(over).forEach(function (k) {
      if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) base[k] = merge(base[k], over[k]);
      else base[k] = over[k];
    });
    return base;
  }
})(typeof window !== 'undefined' ? window : globalThis);
