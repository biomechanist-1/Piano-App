// One sound engine for the whole app. Drawing and music both play through this one,
// so they can never fight over the phone's speaker. Closing and opening the app always
// brought the sound back, so this does the same by itself: a fresh engine after a rest,
// after leaving the app, and whenever the old one stops. If none will run, a backup plays.
window.Sound = (() => {
  try { if (window.parent !== window && window.parent.Sound) return window.parent.Sound; } catch (e) {}
  let AC, vol, stale = false, bad = 0, born = 0, lastNote = 0, checking = 0;
  const voices = new Set(), WAV = new WeakMap(), spare = new Set(), clock = () => performance.now();
  const session = t => { if (navigator.audioSession) try { navigator.audioSession.type = t; } catch (e) {} };
  session('playback');
  function engine() {
    const old = AC; let a;
    try { a = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch (e) { bad = 9; return; }
    AC = a; voices.clear();
    const comp = a.createDynamicsCompressor(); vol = a.createGain();
    comp.threshold.value = -16; comp.ratio.value = 8; vol.gain.value = .65; vol.connect(comp).connect(a.destination);
    // the new one works: stop using the backup
    a.onstatechange = () => { if (a === AC && a.state === 'running') setTimeout(() => { if (a === AC && a.currentTime > .02) bad = 0; }, 80); };
    clearTimeout(checking); checking = 0; stale = false; born = lastNote = clock(); api.made++;
    if (old && old.state !== 'closed') try { old.close().catch(() => {}); } catch (e) {}
  }
  const start = () => { if (AC && AC.state !== 'running') try { AC.resume().catch(() => {}); } catch (e) {} };
  // after each touch: is the sound clock really moving?
  function check() {
    if (checking) return; const a = AC, t = a ? a.currentTime : 0;
    checking = setTimeout(() => {
      checking = 0; if (document.hidden || a !== AC) return;
      if (a && a.state === 'running' && a.currentTime > t + .05) bad = 0; else { bad++; stale = true; }
    }, 600);
  }
  const touch = () => { if (!voices.size && clock() - lastNote > 15000 || !AC || AC.state === 'closed') stale = true; if (stale) engine(); start(); };
  // the backup: the phone's ordinary sound player
  function wav(b) {
    let u = WAV.get(b); if (u) return u;
    const d = b.getChannelData(0), N = d.length, R = b.sampleRate, v = new DataView(new ArrayBuffer(44 + N * 2));
    const w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + N * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, R, true); v.setUint32(28, R * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, N * 2, true);
    for (let i = 0; i < N; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32000, true);
    u = URL.createObjectURL(new Blob([v], { type: 'audio/wav' })); WAV.set(b, u); return u;
  }
  function backup(b, rate, loud, end) {
    const e = new Audio(wav(b)); e.preservesPitch = e.webkitPreservesPitch = false; e.playbackRate = rate; e.volume = Math.min(1, .7 * loud);
    const done = () => { if (spare.delete(h) && end) end(); }, h = { stop() { e.pause(); done(); } };
    e.onended = e.onerror = done; spare.add(h); if (spare.size > 8) spare.values().next().value.stop();
    e.play().then(() => api.backups++).catch(done); return h;
  }
  const api = {
    made: 0, backups: 0,
    // plays a sound; voice: true is for spoken words, which go straight out at full level
    play(b, { rate = 1, loud = 1, voice = false, end } = {}) {
      lastNote = clock();
      if (bad > 1) return backup(b, rate, loud, end);
      try {
        const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = loud;
        s.connect(g).connect(voice ? AC.destination : vol); s.start();
        const h = { stop() { try { s.stop(); } catch (e) {} } }; voices.add(h);
        s.onended = () => { voices.delete(h); g.disconnect(); if (end) end(); };
        if (voices.size > 32) { const o = voices.values().next().value; voices.delete(o); o.stop(); } // keeps slow phones smooth
        return h;
      } catch (e) { stale = true; return backup(b, rate, loud, end); }
    },
    // turns a recording into a sound without touching the engine
    decode: data => new Promise((ok, no) => { const p = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100).decodeAudioData(data, ok, no); if (p && p.catch) p.catch(() => {}); }),
    quiet() { [...voices, ...spare].forEach(h => h.stop()); },
    // a full tap on a button is the best moment for a phone to accept a fresh engine
    renew(now) { if (now || !voices.size && clock() - born > 45000) stale = true; if (stale) engine(); start(); },
    // the microphone borrows the speaker while recording
    recording(on) { session(on ? 'play-and-record' : 'playback'); if (!on) stale = true; },
    // each part of the app tells the engine about its touches
    watch(w) {
      w.addEventListener('pointerdown', touch, { passive: true, capture: true });
      ['pointerup', 'touchend', 'click'].forEach(e => w.addEventListener(e, () => { if (stale) engine(); start(); check(); }, { passive: true, capture: true }));
      w.addEventListener('pageshow', e => { if (e.persisted) stale = true; });
    },
    get ctx() { return AC; }, get bad() { return bad; }
  };
  engine();
  document.addEventListener('visibilitychange', () => { if (document.hidden) { stale = true; api.quiet(); } });
  return api;
})();
Sound.watch(window);
