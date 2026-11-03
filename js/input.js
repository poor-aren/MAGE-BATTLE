/* Unified input. Sources per player: keyboard, touch stick/button, remote (MQTT/ESP32), bot. All ORed together. */
(function (root) {
  var MD = root.MD, C = MD.cfg, I = MD.input = {};
  var down = {}, edge = {}, gameActive = false;
  I.touch = [{ x: 0, y: 0, fire: false, edge: false }, { x: 0, y: 0, fire: false, edge: false }];
  I.remote = [{ up: false, down: false, left: false, right: false, edge: false }, { up: false, down: false, left: false, right: false, edge: false }];
  I.bot = [null, null];                // set by game when a slot is a bot: function() -> {dx,dy,fire,edge}
  I.onPause = null; I.onAdvance = null;

  var captured = {};
  C.KEYS.forEach(function (k) { ['up', 'down', 'left', 'right', 'fire'].forEach(function (a) { captured[k[a]] = true; }); });
  I.setActive = function (v) { gameActive = v; if (!v) { down = {}; } };

  function typing(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable); }
  root.addEventListener('keydown', function (e) {
    if (typing(e)) return;
    if (gameActive && captured[e.code]) e.preventDefault();
    if (e.repeat) return;
    down[e.code] = true; edge[e.code] = true;
    if ((e.code === 'Escape' || e.code === 'KeyP') && I.onPause) I.onPause(e);
    if ((e.code === 'Enter' || e.code === 'NumpadEnter') && I.onAdvance) I.onAdvance(e);
  });
  root.addEventListener('keyup', function (e) { down[e.code] = false; });
  root.addEventListener('blur', function () { down = {}; if (I.onBlur) I.onBlur(); });

  /** returns {dx,dy,fire,fireEdge}; fireEdge is consumed by this call */
  I.read = function (slot) {
    var k = C.KEYS[slot], r = I.remote[slot], t = I.touch[slot], b = I.bot[slot];
    var up = down[k.up] || r.up, dn = down[k.down] || r.down, lf = down[k.left] || r.left, rt = down[k.right] || r.right;
    var dx = (rt ? 1 : 0) - (lf ? 1 : 0), dy = (dn ? 1 : 0) - (up ? 1 : 0);
    if (Math.abs(t.x) > 0.35 || Math.abs(t.y) > 0.35) { // 8-way quantised stick
      var a = Math.atan2(t.y, t.x), sec = Math.round(a / (Math.PI / 4));
      dx = Math.round(Math.cos(sec * Math.PI / 4)); dy = Math.round(Math.sin(sec * Math.PI / 4));
    }
    var fire = !!(down[k.fire] || t.fire), fireEdge = !!(edge[k.fire] || t.edge || r.edge);
    edge[k.fire] = false; t.edge = false; r.edge = false;
    if (b) { var o = b(); dx = o.dx; dy = o.dy; fire = o.fire; fireEdge = o.edge; }
    return { dx: dx, dy: dy, fire: fire, fireEdge: fireEdge };
  };
  I.clearEdges = function () { edge = {}; I.touch.forEach(function (t) { t.edge = false; }); I.remote.forEach(function (r) { r.edge = false; }); };
})(window);
