/*
 * Optional ESP32 / MQTT remote controllers. OFF by default (Settings -> Remote controllers).
 * Protocol (unchanged from v1): payload UP DOWN LEFT RIGHT RIGHT-UP LEFT-UP RIGHT-DOWN LEFT-DOWN SHOOT CENTER CONNECTED
 * v2 fixes: SHOOT no longer cancels movement; connection loss / disconnect clears held directions; optional stale timeout.
 * SECURITY: test.mosquitto.org is a PUBLIC broker, anyone can publish to your topics. Use your own broker + unique topics.
 */
(function (root) {
  var MD = root.MD, M = MD.mqtt = {}, client = null, cfg = null, status = 'off', staleTimers = [null, null], retry = null, onStatus = null;

  M.onStatus = function (fn) { onStatus = fn; };
  M.status = function () { return status; };
  function setStatus(s) { status = s; if (onStatus) onStatus(s); }
  function clearSlot(i) { var r = MD.input.remote[i]; r.up = r.down = r.left = r.right = false; }

  M.disconnect = function () {
    clearTimeout(retry); retry = null;
    try { if (client && client.isConnected()) client.disconnect(); } catch (e) { /* ignore */ }
    client = null; clearSlot(0); clearSlot(1); setStatus('off');
  };
  M.connect = function (c) {
    M.disconnect(); cfg = c; if (!c.enabled) return;
    var P = root.Paho && (root.Paho.Client ? root.Paho : root.Paho.MQTT);
    if (!P) { setStatus('error: Paho not loaded'); return; }
    try {
      var id = 'MageDuel_' + Math.random().toString(16).slice(2, 10);
      client = new (P.Client || P.MQTT.Client)(c.host, Number(c.port), id);
      client.onConnectionLost = function () { clearSlot(0); clearSlot(1); setStatus('lost'); if (cfg.enabled) retry = setTimeout(function () { M.connect(cfg); }, 4000); };
      client.onMessageArrived = onMessage;
      setStatus('connecting');
      client.connect({ timeout: 4, useSSL: !!c.ssl, onSuccess: function () { client.subscribe(c.topic1); client.subscribe(c.topic2); setStatus('connected'); },
        onFailure: function () { setStatus('failed'); if (cfg.enabled) retry = setTimeout(function () { M.connect(cfg); }, 5000); } });
    } catch (e) { setStatus('error'); }
  };
  function onMessage(msg) {
    var slot = msg.destinationName === cfg.topic2 ? 1 : (msg.destinationName === cfg.topic1 ? 0 : -1); if (slot < 0) return;
    var p = String(msg.payloadString || '').trim().toUpperCase(), r = MD.input.remote[slot];
    if (p === 'SHOOT') { r.edge = true; return; }
    if (p === 'CONNECTED') return;
    if (p === 'CENTER') { clearSlot(slot); } else {
      clearSlot(slot);
      if (p.indexOf('UP') >= 0) r.up = true; if (p.indexOf('DOWN') >= 0) r.down = true;
      if (p.indexOf('LEFT') >= 0) r.left = true; if (p.indexOf('RIGHT') >= 0) r.right = true;
    }
    clearTimeout(staleTimers[slot]);
    if (cfg.stale > 0) staleTimers[slot] = setTimeout(function () { clearSlot(slot); }, cfg.stale);
  }
})(window);
