/* Web Audio engine: pre-rendered original sounds, a looping music bed with
 * ducking, voice limits and lifecycle handling. Audio never gates gameplay. */
(function (root) {
  'use strict';

  var MUSIC_LOOP_SECONDS = 0; // set by init(); exact loop length of the music file
  /* Inside the Android app the sound is played by the app itself (GameAudio, through the bridge),
   * whatever the WebView allows: the music plays while the player is in a level, from the moment
   * the level starts, and every effect plays from the first touch. This file then only passes on
   * the game's settings, effects, ducking, pauses and whether the player is in a level (setInLevel).
   * A browser uses the Web Audio engine below, with the same rule for the music. */
  var NB = (function () {
    try { var b = root.PGNative; return b && typeof b.audioPlay === 'function' ? b : null; } catch (e) { return null; }
  }());
  var ctx = null, master = null, sfxBus = null, musicBus = null, limiter = null;
  var buffers = {}, pending = {}, list = [], base = 'audio/', musicName = 'music';
  // Common game practice: effects at full level and the music bed well under them.
  var settings = { sound: true, music: true, volume: 100, musicVolume: 50 };
  var unlocked = false, paused = false, off = false, music = null, musicReady = false, openingUsed = false, inited = false;
  var inLevel = false; // the music plays only while the player is in a level (setInLevel)
  var effectsLoaded = false; // the full music waits for the effects of the first screens
  var voices = [], perName = {}, lastPlay = {}, failed = {}, musicTries = 0;
  var LIMITS = { tap: 3, rotate1: 2, rotate2: 2, rotate3: 2, rotate4: 2, dim: 2, bloom: 3, connect0: 2, connect1: 2, connect2: 2, connect3: 2, connect4: 2, connect5: 2, connect6: 2, connect7: 2, connect8: 2, connect9: 2 };
  // The effects of the first screens, decoded while the page is still starting.
  var EARLY = ['tap', 'popup', 'whoosh', 'start', 'rotate1', 'rotate2', 'rotate3', 'rotate4'];
  var MAX_VOICES = 18;
  var MUSIC_SCALE = 0.75;     // music bus = slider curve x 0.75, so the bed sits well under the effects
  var MUSIC_FADE_FROM = 0.2;  // the music is heard at once, soft (about -14 dB)...
  var MUSIC_FADE_TAU = 0.4;   // ...and swells to its level within about a second
  var RESUME_FADE = 0.6;      // seconds, when the game comes back from the background
  // The full music takes a while to decode on a phone, so the first seconds come from a short
  // opening file (<music>_intro.ogg, the same samples) and the full loop takes over inside it.
  var HANDOFF_AT = 8, CROSSFADE = 0.05;
  var t0 = clock();

  function Ctor() { return root.AudioContext || root.webkitAudioContext || null; }
  function OfflineCtor() { return root.OfflineAudioContext || root.webkitOfflineAudioContext || null; }
  function curve(v) { var x = Math.max(0, Math.min(100, v)) / 100; return x * x; }
  function clock() { try { return root.performance && root.performance.now ? root.performance.now() : Date.now(); } catch (e) { return Date.now(); } }
  /* One line per event in the WebView console (Android writes it to the device log), with the time
   * since the page started. */
  function log(msg) {
    try { if (root.console && root.console.info) root.console.info('[audio] ' + msg + ' (' + Math.round(clock() - t0) + ' ms)'); } catch (e) { /* ignore */ }
  }
  /* index.html?audio=off keeps the game silent: the device test uses it, because the cloud
   * emulator stops responding when an app starts playing sound. */
  function audioOff() {
    try { return /(?:^|[?&])audio=off(?:&|$)/.test(String((root.location && root.location.search) || '').slice(1)); } catch (e) { return false; }
  }

  /* Decoding needs no output: an offline context decodes the files while the page starts, before
   * the player has touched anything. */
  function decodeWith(rate, bytes) {
    var Off = OfflineCtor();
    return new Promise(function (resolve, reject) {
      try {
        var offCtx = Off ? new Off(2, 1, rate) : null;
        var target = offCtx || ctx;
        if (!target) { reject(new Error('no audio')); return; }
        var p = target.decodeAudioData(bytes, resolve, reject);
        if (p && p.then) p.then(resolve, reject);
      } catch (e) { reject(e); }
    });
  }
  function decodeLive(bytes) {
    return new Promise(function (resolve, reject) {
      try {
        if (!ctx) { reject(new Error('no context')); return; }
        var p = ctx.decodeAudioData(bytes, resolve, reject);
        if (p && p.then) p.then(resolve, reject);
      } catch (e) { reject(e); }
    });
  }
  function xhrBytes(url) {
    return new Promise(function (resolve, reject) {
      try {
        var x = new XMLHttpRequest();
        x.open('GET', url, true);
        x.responseType = 'arraybuffer';
        x.onload = function () {
          if ((x.status === 200 || x.status === 0) && x.response && x.response.byteLength) resolve(x.response);
          else reject(new Error('status ' + x.status));
        };
        x.onerror = function () { reject(new Error('request failed')); };
        x.send();
      } catch (e) { reject(e); }
    });
  }
  function fetchBytes(name) {
    var url = base + name + '.ogg';
    var viaFetch = typeof fetch === 'function' ? fetch(url).then(function (r) {
      if (!r.ok) throw new Error('missing ' + name + ' (' + r.status + ')');
      return r.arrayBuffer();
    }) : Promise.reject(new Error('no fetch'));
    return viaFetch.catch(function (e) {
      return xhrBytes(url).catch(function () { throw e; });
    });
  }
  function load(name, rate) {
    if (buffers[name] || pending[name]) return pending[name] || Promise.resolve(buffers[name]);
    pending[name] = fetchBytes(name).then(function (bytes) {
      // A failed decode detaches the bytes, so keep a copy for the second decoder.
      var copy = bytes.slice(0);
      return decodeWith(rate, bytes).catch(function (e) {
        if (!ctx) throw e;
        return decodeLive(copy);
      });
    }).then(function (buf) {
      buffers[name] = buf; delete pending[name]; delete failed[name]; return buf;
    }).catch(function (e) {
      delete pending[name]; failed[name] = true;
      log('could not load ' + name + ': ' + (e && e.message ? e.message : e));
      return null;
    });
    return pending[name];
  }

  var SFX_RATE = 24000, MUSIC_RATE = 22050;
  function lowMemory() {
    try { var m = root.navigator && root.navigator.deviceMemory; return !!m && m <= 2; } catch (e) { return false; }
  }
  function openingName() { return musicName + '_intro'; }
  function loadMusic() {
    var began = clock();
    musicTries++;
    return load(musicName, MUSIC_RATE).then(function (buf) {
      if (buf) { log('music ready in ' + Math.round(clock() - began) + ' ms'); ensureMusic(); }
      return buf;
    });
  }
  function loadOpening() {
    return load(openingName(), MUSIC_RATE).then(function (buf) {
      if (buf) { log('music opening ready'); ensureMusic(); }
      return buf;
    });
  }
  /* In a browser, as in the first versions of the games, the sound starts with the player's first touch: the
   * output is made inside that touch (see unlock), in the phone's fast output mode. Everything it
   * needs is decoded before that: the opening of the music and the effects of the first screens
   * from the moment this file runs, then the full music (22.05 kHz, mono on devices that report
   * 2 GB of memory or less), which takes over from the opening, and the other effects, four at a
   * time. So the first touch plays its own sound at once, and the music starts with the level
   * (at once, when that touch is in a level). */
  function init(options) {
    options = options || {};
    base = options.base || base;
    list = options.sounds || [];
    musicName = options.music || musicName;
    if (lowMemory() && options.musicMono) musicName = options.musicMono;
    MUSIC_LOOP_SECONDS = options.loopSeconds || 0;
    if (options.settings) setSettings(options.settings, true);
    if (NB) {
      inited = true;
      off = audioOff();
      pushNative();
      pushLevel();
      log(off ? 'native sound, off for this run' : 'native sound');
      return;
    }
    if (!Ctor()) { log('Web Audio is not available'); return; }
    if (audioOff()) { off = true; log('off for this run'); return; }
    inited = true;
    if (settings.music) loadOpening();
    var first = EARLY.filter(function (n) { return list.indexOf(n) >= 0; });
    var queue = first.concat(list.filter(function (n) { return EARLY.indexOf(n) < 0; }));
    var active = 0;
    function effectsDone() {
      if (effectsLoaded) return;
      effectsLoaded = true;
      if (settings.music && !buffers[musicName] && !pending[musicName]) loadMusic();
    }
    // The full music starts decoding once the effects of the first screens are ready, so it is
    // there well before the opening ends even on a slow phone.
    Promise.all(first.map(function (n) { return load(n, SFX_RATE); })).then(effectsDone, effectsDone);
    (function pump() {
      while (active < 4 && queue.length) {
        active++;
        load(queue.shift(), SFX_RATE).then(function () { active--; pump(); });
      }
    }());
    // Never let a stuck effect hold the music back.
    if (typeof root.setTimeout === 'function') root.setTimeout(effectsDone, 3000);
    // A touch that came before init() already made the output: start the music now.
    if (unlocked) afterResume();
  }

  function build() {
    var C = Ctor();
    if (!C) return false;
    try {
      ctx = new C({ latencyHint: 'interactive' });
    } catch (e) {
      try { ctx = new C(); } catch (e2) { ctx = null; log('no audio context: ' + (e2 && e2.message ? e2.message : e2)); return false; }
    }
    master = ctx.createGain(); master.gain.value = 1;
    // A safety limiter for stacked effects, not a squeeze on single sounds.
    limiter = ctx.createDynamicsCompressor();
    try {
      limiter.threshold.value = -4; limiter.knee.value = 4; limiter.ratio.value = 12;
      limiter.attack.value = 0.002; limiter.release.value = 0.15;
    } catch (e) { /* older engines */ }
    sfxBus = ctx.createGain(); musicBus = ctx.createGain();
    sfxBus.connect(master); musicBus.connect(master); master.connect(limiter); limiter.connect(ctx.destination);
    applyVolumes(true);
    try { ctx.onstatechange = onStateChange; } catch (e) { /* older engines */ }
    log('context ' + ctx.state + ', ' + ctx.sampleRate + ' Hz');
    return true;
  }

  /* The system may pause the output for a while (a call, another app); the next touch resumes it. */
  function onStateChange() {
    if (!ctx) return;
    log('context ' + ctx.state);
    if (ctx.state === 'running') afterResume();
  }

  function musicLevel() { return settings.music ? curve(settings.musicVolume) * MUSIC_SCALE : 0; }
  function applyVolumes(immediate) {
    if (!ctx) return;
    var t = ctx.currentTime;
    var sv = settings.sound ? curve(settings.volume) : 0;
    var mv = musicLevel();
    try {
      sfxBus.gain.cancelScheduledValues(t); musicBus.gain.cancelScheduledValues(t);
      if (immediate) { sfxBus.gain.setValueAtTime(sv, t); musicBus.gain.setValueAtTime(mv, t); }
      else { sfxBus.gain.setTargetAtTime(sv, t, 0.05); musicBus.gain.setTargetAtTime(mv, t, 0.25); }
    } catch (e) { sfxBus.gain.value = sv; musicBus.gain.value = mv; }
  }

  /* Call from any trusted user gesture. The first one makes the output (a context made inside a
   * touch starts at once) and starts the music if the player is in a level; later ones resume the
   * output if the system paused it. Safe to call repeatedly. */
  function unlock() {
    if (NB || off || paused) return;
    if (!ctx && !build()) return;
    if (!unlocked) {
      unlocked = true;
      log('sound on');
      // Files that failed to decode before there was a context get a second chance now.
      Object.keys(failed).forEach(function (n) {
        if (n === openingName()) { delete failed[n]; loadOpening(); }
        else if (n.indexOf('music') !== 0) load(n, SFX_RATE);
      });
    }
    if (ctx.state === 'running') { afterResume(); return; }
    try {
      var r = ctx.resume();
      if (r && r.then) r.then(afterResume, function (e) { log('resume refused: ' + (e && e.message ? e.message : e)); });
    } catch (e) { /* ignore */ }
  }
  function afterResume() {
    if (paused || !ctx || ctx.state !== 'running') return;
    ensureMusic();
  }

  /* Starts the music, in a level, as soon as there is something to play: the full loop when it is
   * decoded, otherwise the opening, which the full loop then takes over (handoff). */
  function ensureMusic() {
    if (NB || off || !inited || !ctx || !unlocked || paused || !inLevel || !settings.music) return;
    var full = buffers[musicName];
    if (music) { if (music.opening && full) handoff(); return; }
    if (!full && !pending[musicName] && musicTries < 3 && (effectsLoaded || failed[openingName()])) loadMusic();
    if (full) { startMusic(full, false); return; }
    var opening = buffers[openingName()];
    if (opening && !openingUsed) { openingUsed = true; startMusic(opening, true); }
    else if (!opening && !openingUsed && !pending[openingName()] && !failed[openingName()]) loadOpening();
  }
  function musicPart(buf, loop, env) {
    var src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf;
    if (loop) {
      src.loop = true;
      if (MUSIC_LOOP_SECONDS > 0 && MUSIC_LOOP_SECONDS <= buf.duration + 0.01) { src.loopStart = 0; src.loopEnd = MUSIC_LOOP_SECONDS; }
    }
    src.connect(g); g.connect(env);
    return { src: src, g: g };
  }
  function startMusic(buf, isOpening) {
    try {
      var t = ctx.currentTime + 0.03, env = ctx.createGain();
      // Soft but audible from the first moment, then a quick swell to the music level.
      env.gain.setValueAtTime(MUSIC_FADE_FROM, t);
      env.gain.setTargetAtTime(1, t, MUSIC_FADE_TAU);
      env.connect(musicBus);
      // The opening loops too, so a full music that is late on a slow phone never leaves a gap.
      var part = musicPart(buf, true, env);
      var m = { env: env, t0: t, parts: [part], opening: isOpening ? part : null };
      part.src.start(t, 0);
      music = m; musicReady = true;
      log(isOpening ? 'music started (opening)' : 'music started');
      if (isOpening && buffers[musicName]) handoff();
    } catch (e) { music = null; log('music failed: ' + (e && e.message ? e.message : e)); }
  }
  /* The full loop continues the opening at the same point: the samples are identical, so a short
   * crossfade hides the switch. On a very slow phone the opening may have started over while the
   * full music was still decoding; the full loop then takes over at the same point of the repeat. */
  function handoff() {
    var m = music;
    if (!m || !m.opening || !ctx || !buffers[musicName]) return;
    var full = buffers[musicName], op = m.opening, now = ctx.currentTime, opLen = op.src.buffer.duration;
    var at = Math.max(m.t0 + HANDOFF_AT, now + 0.1), pos = (at - m.t0) % opLen;
    if (pos > opLen - CROSSFADE - 0.1) { at += opLen - pos + 0.1; pos = 0.1; }
    m.opening = null;
    try {
      var part = musicPart(full, true, m.env);
      part.g.gain.setValueAtTime(0, at); part.g.gain.linearRampToValueAtTime(1, at + CROSSFADE);
      op.g.gain.setValueAtTime(1, at); op.g.gain.linearRampToValueAtTime(0, at + CROSSFADE);
      part.src.start(at, pos);
      op.src.stop(at + CROSSFADE + 0.02);
      op.src.onended = function () {
        var i = m.parts.indexOf(op);
        if (i >= 0) m.parts.splice(i, 1);
        try { op.src.disconnect(); op.g.disconnect(); } catch (e) { /* gone */ }
      };
      m.parts.push(part);
      // The opening is not needed again once the full loop plays.
      delete buffers[openingName()];
      log('music: the full loop takes over at ' + pos.toFixed(2) + ' s');
    } catch (e) { log('music handoff failed: ' + (e && e.message ? e.message : e)); }
  }
  function stopMusic(fadeSeconds) {
    var m = music;
    music = null;
    if (!m || !ctx) return;
    // Stopped before the full loop took over: the opening can start the music again next time.
    if (m.opening) openingUsed = false;
    var t = ctx.currentTime, f = fadeSeconds == null ? 0.4 : fadeSeconds;
    try {
      m.env.gain.cancelScheduledValues(t);
      m.env.gain.setValueAtTime(Math.max(0.0001, m.env.gain.value), t);
      m.env.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.02, f));
    } catch (e) { /* stop below */ }
    m.parts.forEach(function (p) {
      try { p.src.stop(t + Math.max(0.03, f) + 0.02); } catch (e) { try { p.src.stop(); } catch (e2) { /* stopped */ } }
    });
  }
  /* Lower the music under a celebration, then bring it back. */
  function duck(level, seconds) {
    if (NB) { try { NB.audioDuck(Number(level) || 0, Number(seconds) || 0); } catch (e) { /* ignore */ } return; }
    if (!music || !ctx) return;
    var g = music.env.gain, t = ctx.currentTime;
    try {
      g.cancelScheduledValues(t);
      g.setValueAtTime(Math.max(0.0001, g.value), t);
      g.linearRampToValueAtTime(level, t + 0.12);
      g.setValueAtTime(level, t + seconds);
      g.linearRampToValueAtTime(1, t + seconds + 1.4);
    } catch (e) { /* optional */ }
  }

  function cleanupVoice(v) {
    var i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1);
    var arr = perName[v.name]; if (arr) { var k = arr.indexOf(v); if (k >= 0) arr.splice(k, 1); }
    try { v.src.disconnect(); v.gain.disconnect(); if (v.pan) v.pan.disconnect(); } catch (e) { /* gone */ }
  }
  function killVoice(v) {
    try { v.src.onended = null; v.src.stop(); } catch (e) { /* already stopped */ }
    cleanupVoice(v);
  }

  /* In the app: the effect by name, with its gain, rate and delay (ms), played by GameAudio. */
  function playNative(name, opts) {
    if (off || paused || !settings.sound || settings.volume <= 0) return false;
    opts = opts || {};
    var gain = opts.gain == null ? 1 : Number(opts.gain), rate = Number(opts.rate) || 1;
    var delay = Math.max(0, Math.round((Number(opts.delay) || 0) * 1000));
    try { return NB.audioPlay(String(name), gain, rate, delay) === true; } catch (e) { return false; }
  }

  /* play('match3', {gain, rate, pan, delay}) -> true when scheduled */
  function play(name, opts) {
    if (NB) return playNative(name, opts);
    if (off || !ctx || !unlocked || paused || !settings.sound || settings.volume <= 0 || ctx.state !== 'running') return false;
    var buf = buffers[name];
    if (!buf) { load(name, SFX_RATE); return false; }
    opts = opts || {};
    var now = ctx.currentTime;
    // Coalesce identical sounds fired within 25 ms (rapid double events).
    if (!opts.delay && lastPlay[name] && now - lastPlay[name] < 0.025) return false;
    lastPlay[name] = now;
    var limit = LIMITS[name] || 4;
    var arr = perName[name] || (perName[name] = []);
    while (arr.length >= limit) killVoice(arr[0]);
    while (voices.length >= MAX_VOICES) killVoice(voices[0]);
    try {
      var src = ctx.createBufferSource(), g = ctx.createGain(), node = src, pan = null;
      src.buffer = buf;
      if (opts.rate) src.playbackRate.value = opts.rate;
      g.gain.value = opts.gain == null ? 1 : opts.gain;
      if (opts.pan && ctx.createStereoPanner) { pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, opts.pan)); }
      node.connect(g);
      if (pan) { g.connect(pan); pan.connect(sfxBus); } else g.connect(sfxBus);
      var v = { src: src, gain: g, pan: pan, name: name };
      voices.push(v); arr.push(v);
      src.onended = function () { cleanupVoice(v); };
      src.start(now + (opts.delay || 0));
      return true;
    } catch (e) { return false; }
  }

  function setSettings(next, silent) {
    ['sound', 'music'].forEach(function (k) { if (typeof next[k] === 'boolean') settings[k] = next[k]; });
    ['volume', 'musicVolume'].forEach(function (k) { if (Number.isFinite(next[k])) settings[k] = Math.max(0, Math.min(100, next[k])); });
    if (silent) return;
    if (NB) { pushNative(); return; }
    applyVolumes(false);
    if (settings.music) ensureMusic(); else stopMusic(0.5);
  }
  function pushNative() {
    try { NB.audioSettings(!!settings.sound, !!settings.music, Math.round(settings.volume), Math.round(settings.musicVolume)); } catch (e) { /* ignore */ }
  }

  /* The game calls this on every screen change: the music plays only in a level. It starts (softly)
   * when a level starts and fades out in the menus; the effects play on every screen. */
  function setInLevel(on) {
    var was = inLevel;
    inLevel = !!on;
    if (NB) { pushLevel(); return; }
    if (inLevel === was) return;
    if (inLevel) ensureMusic(); else stopMusic(0.5);
  }
  function pushLevel() {
    try { if (typeof NB.audioInLevel === 'function') NB.audioInLevel(inLevel); } catch (e) { /* ignore */ }
  }

  /* App to background, a call, an ad or native pause: silence everything now. */
  function pause() {
    paused = true;
    if (NB) { try { NB.audioPause(); } catch (e) { /* ignore */ } return; }
    while (voices.length) killVoice(voices[0]);
    if (ctx && ctx.state === 'running') {
      try { var s = ctx.suspend(); if (s && s.catch) s.catch(function () {}); } catch (e) { /* ignore */ }
    }
  }
  /* Back in the foreground: the music comes back with a short fade. Before the player's first
   * touch there is no output yet, and nothing starts here. */
  function resume() {
    var was = paused;
    paused = false;
    if (NB) { try { NB.audioResume(); } catch (e) { /* ignore */ } return; }
    if (off || !ctx || !unlocked) return;
    if (was && musicBus) {
      try {
        var t = ctx.currentTime;
        musicBus.gain.cancelScheduledValues(t);
        musicBus.gain.setValueAtTime(0, t);
        musicBus.gain.linearRampToValueAtTime(musicLevel(), t + RESUME_FADE);
      } catch (e) { /* optional */ }
    }
    try { var r = ctx.resume(); if (r && r.then) r.then(afterResume, function () {}); } catch (e) { /* ignore */ }
  }

  function state() {
    if (NB) {
      var s = {};
      try { s = JSON.parse(NB.audioState() || '{}') || {}; } catch (e) { s = {}; }
      s.native = true; s.paused = paused; s.off = off; s.settings = Object.assign({}, settings);
      return s;
    }
    return { unlocked: unlocked, paused: paused, off: off, context: ctx ? ctx.state : 'none', voices: voices.length,
      music: !!music, inLevel: inLevel, loaded: Object.keys(buffers).length, failed: Object.keys(failed).length,
      rate: ctx ? ctx.sampleRate : 0, time: ctx ? Math.round(ctx.currentTime * 100) / 100 : 0, latency: 'interactive',
      settings: Object.assign({}, settings) };
  }

  // Decode the opening of the music and the first effects now, while the rest of the game is still
  // loading. Nothing plays and no output is made before the player's first touch.
  (function early() {
    if (NB || !Ctor() || !OfflineCtor() || audioOff()) return;
    load((lowMemory() ? 'music_mono' : 'music') + '_intro', MUSIC_RATE);
    EARLY.forEach(function (n) { load(n, SFX_RATE); });
  }());

  root.PGAudio = { init: init, unlock: unlock, play: play, duck: duck, stopMusic: stopMusic, ensureMusic: ensureMusic,
    setSettings: setSettings, setInLevel: setInLevel, pause: pause, resume: resume, state: state, now: function () { return ctx ? ctx.currentTime : 0; } };
}(typeof globalThis !== 'undefined' ? globalThis : this));
