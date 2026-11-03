/* Boot: engine preloads while the loading screen shows; the menu appears when everything is ready. */
(function (root) {
  var MD = root.MD;
  MD.ui.init();
  MD.engine.boot(MD.ui.setProgress, function () { MD.engine.applySettings(MD.ui.settings()); MD.ui.ready(); });
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) { root.addEventListener(ev, function () { MD.audio.resume(); }, { passive: true }); });
})(window);
