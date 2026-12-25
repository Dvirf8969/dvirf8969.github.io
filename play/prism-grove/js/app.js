/* Prism Grove 1.0: screens, puzzle flow, light feedback, rewards and the Android bridge. */
(function () {
  'use strict';
  var E = window.PGEngine, M = window.PGMeta, STR = window.PGStrings, SC = window.PGScenes, A = window.PGAudio, FX = window.PGFX;
  var $ = function (id) { return document.getElementById(id); };
  var TEST = /[?&]test\b/.test(location.search);
  if (!E || !M || !STR || !SC || !A || !FX) {
    document.body.innerHTML = '<main style="padding:40px;color:#fff;font-family:sans-serif"><h1>Prism Grove</h1><p>The game could not load. Please close and reopen it.</p></main>';
    return;
  }

  /* 1.0.15: on a tablet the whole game grows with the screen, keeping the proportions it has on a 7-inch screen in
   * portrait (600 x 960). Every px length of style.css is multiplied by --k, and the sizes computed here by K. */
  var K = 1;
  function uiScale() {
    var k = Math.min(window.innerWidth / 600, window.innerHeight / 960);
    K = Math.round(Math.max(1, Math.min(1.6, k)) * 100) / 100;
    document.documentElement.style.setProperty('--k', String(K));
    window.UIK = K;
  }
  uiScale();

  /* ================================================================ native bridge
   * window.PGNative exists only inside the Android app. Native code owns the age choice,
   * consent and ads; this page only asks and reacts. There are no purchases: every chapter
   * and palette is free for every age group. */
  var bridge = window.PGNative || null, APP = !!bridge;
  function has(method) { return !!bridge && typeof bridge[method] === 'function'; }
  function nat(method, a, b, c) {
    if (!has(method)) return false;
    try {
      var n = arguments.length - 1;
      if (n === 0) bridge[method](); else if (n === 1) bridge[method](a); else if (n === 2) bridge[method](a, b); else bridge[method](a, b, c);
      return true;
    } catch (e) { return false; }
  }
  var BAND = ['under13', 'teen', 'adult', 'unknown'];
  var FREE_HINTS = 3, VERSION = '1.0.18', FIRST_DAILY = '2026-09-01';
  var WIN_VIDEOS_PER_DAY = 5, WIN_VIDEO_HINTS = 2;
  /* Ad breaks (since 1.0.16, adults only): after a solved journey puzzle, before its win card, as in Tens & Twins.
   * From puzzle 10, not in the first 20 minutes after the install, at most once every two wins and 3 minutes apart. */
  var AD_EVERY_WINS = 2, AD_GAP_MS = 180000, AD_GRACE_MS = 20 * 60000, AD_MIN_LEVEL = 10, AD_BREAK_NOTICE_MS = 1000, AD_BREAK_WAIT_MS = 90000;
  var MUSIC_LOOP = 32 * 4 * 60 / 66;
  var SOUNDS = ['tap', 'rotate1', 'rotate2', 'rotate3', 'rotate4', 'connect0', 'connect1', 'connect2', 'connect3', 'connect4', 'connect5', 'connect6',
    'connect7', 'connect8', 'connect9', 'dim', 'bloom', 'hint', 'undo', 'start', 'win', 'star1', 'star2', 'star3', 'coin', 'gift', 'achieve',
    'whoosh', 'popup', 'locked'];

  /* ================================================================ state */
  function readKey(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function guessLang() {
    try { var l = String(navigator.language || 'en').toLowerCase(); return (l.indexOf('he') === 0 || l.indexOf('iw') === 0) ? 'he' : 'en'; }
    catch (e) { return 'en'; }
  }
  var SAVE_KEY = 'prism-grove-save-v1', META_KEY = 'prism-grove-meta-v1';
  var rawSave = readKey(SAVE_KEY);
  var save = E.sanitizeSave(rawSave);
  if (!rawSave) save.language = guessLang();
  var rawMeta = null;
  try { rawMeta = JSON.parse(readKey(META_KEY) || 'null'); } catch (e) { rawMeta = null; }
  var meta = M.cleanMeta(rawMeta, { sound: readKey('prism-grove-sound'), haptics: readKey('prism-grove-haptics'), volume: Number(readKey('prism-grove-volume')) });
  // The sound starts here, before the rest of the game is built, so the effects are heard from the
  // first screen. The music waits for the first level (see showScreen).
  A.init({ base: 'audio/', sounds: SOUNDS, music: 'music', musicMono: 'music_mono', loopSeconds: MUSIC_LOOP,
    settings: { sound: meta.settings.sound, music: meta.settings.music, volume: meta.settings.volume, musicVolume: meta.settings.musicVolume } });
  var migrating = !rawMeta && !!rawSave;
  if (!meta.installedAt) meta.installedAt = Date.now();
  if (save.completed['1']) meta.tutorialDone = true;
  Object.keys(save.completed).forEach(function (k) {
    if (k.indexOf('daily-') !== 0) return;
    var d = k.slice(6), r = save.completed[k];
    if (M.validDateKey(d) && !meta.daily[d]) meta.daily[d] = { s: r.stars, m: r.bestMoves };
  });
  Object.keys(save.boards).forEach(function (k) {
    var b = save.boards[k], lv = null;
    if (save.completed[k]) return;
    try { lv = isDailyKey(k) ? E.daily(k.slice(6)) : E.level(Number(k)); } catch (e) { lv = null; }
    if (lv && E.evaluate(lv, b.rotations).won) {
      var st0 = E.stars(b.moves, Math.max(1, lv.par), b.hintsUsed);
      save.completed[k] = { stars: st0, bestMoves: b.moves };
      if (isDailyKey(k) && !meta.daily[k.slice(6)]) meta.daily[k.slice(6)] = { s: st0, m: b.moves };
    }
  });
  if (save.completed['1']) meta.tutorialDone = true;
  if (migrating) {
    // Players from 0.5: count clearings they already earned without replaying old rewards.
    var sum0 = M.campaign(save.completed);
    M.CHAPTERS.forEach(function (c) { meta.clearings[c.id] = M.clearings(sum0.packs[c.id]); });
  }

  var native = { ageBand: APP ? null : save.ageBand, adReady: false, breakReady: false, privacyRequired: false };
  var nativeLoaded = !APP, pendingAge = null;
  function adult() { return native.ageBand === 'adult'; }
  function isDailyKey(key) { return String(key).indexOf('daily-') === 0; }
  function canPlay(key) {
    if (isDailyKey(key)) return M.validDateKey(String(key).slice(6));
    var n = Number(key);
    return Number.isInteger(n) && n >= 1 && n <= 180;
  }
  function levelOpen(n) { return canPlay(n) && M.levelOpen(n, save.completed); }

  var writeTimer = 0, saveFailed = false;
  function flush() {
    clearTimeout(writeTimer); writeTimer = 0;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(E.sanitizeSave(save)));
      localStorage.setItem(META_KEY, JSON.stringify(meta));
      saveFailed = false;
    } catch (e) {
      if (!saveFailed) toast(tr('saveFailure'), 4200);
      saveFailed = true;
    }
  }
  function persist() { if (!writeTimer) writeTimer = setTimeout(flush, 220); }
  function uid() {
    try { if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID(); } catch (e) { /* fall through */ }
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }

  /* ================================================================ text */
  function dict() { return STR[save.language] || STR.en; }
  function tr(key, vars) {
    var d = dict(), s = d[key] != null ? d[key] : (STR.en[key] != null ? STR.en[key] : key);
    if (typeof s !== 'string') return s;
    if (vars) for (var k in vars) s = s.split('{' + k + '}').join(String(vars[k]));
    return s;
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function num(n) { return Number(n).toLocaleString(save.language === 'he' ? 'he-IL' : 'en-US'); }
  function todayKey() { return M.keyOf(new Date()); }
  function fmtDate(key) {
    var p = key.split('-').map(Number);
    if (save.language === 'he') return M.pad2(p[2]) + '/' + M.pad2(p[1]) + '/' + p[0];
    return STR.en.monthsShort[p[1] - 1] + ' ' + p[2] + (p[0] === new Date().getFullYear() ? '' : ', ' + p[0]);
  }
  /* A plus that leads a number: the mark before it keeps the plus on the number's left in Hebrew too ("+2", not "2+"). */
  var PLUS = '\u200E+';
  function unitText(amount) {
    if (adult()) return amount === 1 ? tr('plusHint') : tr('plusHints', { n: amount });
    return amount === 1 ? tr('plusStar') : tr('plusStars', { n: amount });
  }

  /* ================================================================ art */
  var ICON = {
    star: '<svg viewBox="0 0 24 24"><path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.4l-5.8 3 1.1-6.4-4.7-4.6 6.5-.9z" fill="url(#gGold)" stroke="#E3A21A" stroke-width="1.1" stroke-linejoin="round"/></svg>',
    starOff: '<svg viewBox="0 0 24 24"><path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.4l-5.8 3 1.1-6.4-4.7-4.6 6.5-.9z" fill="rgba(255,255,255,.14)" stroke="rgba(255,255,255,.3)" stroke-width="1.1" stroke-linejoin="round"/></svg>',
    hint: '<svg viewBox="0 0 24 24"><path d="M11 2.5l1.9 5.6 5.6 1.9-5.6 1.9L11 17.5l-1.9-5.6L3.5 10l5.6-1.9z" fill="#FFE08A" stroke="#E3A21A" stroke-width="1" stroke-linejoin="round"/><circle cx="18.6" cy="17.4" r="2.1" fill="#FFF3C4"/><circle cx="6" cy="19" r="1.4" fill="#FFF3C4"/></svg>',
    bulb: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/><path d="M12 7v2M9.8 9.4l1.2.8M14.2 9.4l-1.2.8" stroke-width="1.6"/></svg>',
    undo: '<svg class="ic-undo" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
    restart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 12a8.5 8.5 0 1 0 2.5-6"/><path d="M3.5 3.5V9H9"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M9 6v12M15 6v12"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    fwd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 9-7.5 9 7.5"/><path d="M5.5 9.5V20h13V9.5M10 20v-5.5h4V20"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.2"/><path d="M9.4 9.4a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.3-2.6 4"/><path d="M12 17.6h.01" stroke-width="2.8"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="m4 7.5 8 6 8-6"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.4 13.4 7.2 4.2M15.6 6.4l-7.2 4.2"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    play: '<svg class="ic-play" viewBox="0 0 24 24"><path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.4-6.8c.6-.4.6-1.3 0-1.7L9.6 4.3C8.9 3.9 8 4.4 8 5.2z" fill="currentColor"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="4.5" y="10.5" width="15" height="11" rx="3" fill="#9FB3C8"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="#9FB3C8" stroke-width="2.4"/><circle cx="12" cy="15.6" r="1.6" fill="#35465A"/></svg>',
    video: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5.5" width="14" height="13" rx="3" fill="currentColor"/><path d="m16.5 10.5 5-3v9l-5-3z" fill="currentColor"/></svg>',
    spark: '<svg viewBox="0 0 24 24"><path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" fill="#FFE9A6"/></svg>',
    map: '<svg viewBox="0 0 48 48"><path d="M8 40c6-8 16-2 20-10s-4-12 2-18 12-2 12-2" fill="none" stroke="#FFE08A" stroke-width="3.2" stroke-linecap="round" stroke-dasharray="1 6"/><circle cx="8" cy="40" r="4.5" fill="#35C8A4"/><circle cx="28" cy="30" r="4.5" fill="#FFCB52"/><path d="M40 4c-4 0-7 3-7 7 0 5 7 12 7 12s7-7 7-12c0-4-3-7-7-7z" fill="#FF7FA8"/><circle cx="40" cy="11" r="2.6" fill="#fff"/></svg>',
    cal: '<svg viewBox="0 0 48 48">' + flowerPetals(24, 24, 1, '#FF9CC8', '#FF6FAE') + '<circle cx="24" cy="24" r="6" fill="#FFE08A"/></svg>',
    cup: '',
    prism: '<svg viewBox="0 0 48 48"><path d="M24 4 38 26 24 36 10 26Z" fill="#E9FFF8" stroke="#FFF8DF" stroke-width="1.6" stroke-linejoin="round"/><path d="M24 4 25 24 38 26Z" fill="#9BF0C8" opacity=".7"/><path d="M24 36 16 46M24 36 21 46M24 36 27 46M24 36 32 46" stroke-width="2.6" stroke-linecap="round"/><path d="M24 36 16 46" stroke="#FF9CC8"/><path d="M24 36 21 46" stroke="#FFD76A"/><path d="M24 36 27 46" stroke="#9BF0C8"/><path d="M24 36 32 46" stroke="#A9DAFF"/></svg>',
    hand: '<svg viewBox="0 0 64 64"><path d="M24 30V12.5a4.5 4.5 0 0 1 9 0V27l.6-.1a4.5 4.5 0 0 1 5.4 3.1 4.4 4.4 0 0 1 6.3 2.9 4.4 4.4 0 0 1 6.2 4.1v9.3C51.5 55 45.7 61 38.3 61h-5.1c-4.4 0-8.5-2.2-11-5.8L13 41.8a4.4 4.4 0 0 1 6.7-5.6L24 40z" fill="#fff" stroke="#1D2B35" stroke-width="3" stroke-linejoin="round"/><path d="M33 27v10M39 30v8M45.3 33v6" stroke="#1D2B35" stroke-width="2.6" stroke-linecap="round"/></svg>'
  };
  function flowerPetals(cx, cy, s, c1, c2) {
    var d = '';
    for (var k = 0; k < 5; k++) d += '<path d="M' + cx + ' ' + cy + 'c-6-7-6-15 0-19c6 4 6 12 0 19z" fill="' + (k % 2 ? c2 : c1) + '" transform="rotate(' + (k * 72) + ' ' + cx + ' ' + cy + ')' + (s !== 1 ? ' scale(' + s + ')' : '') + '"/>';
    return d;
  }
  function starBig(on) {
    return '<svg class="star' + (on ? ' on' : '') + '" viewBox="0 0 64 64"><path d="M32 4.5l8.4 17 18.8 2.7-13.6 13.3 3.2 18.7L32 47.4l-16.8 8.8 3.2-18.7L4.8 24.2l18.8-2.7z" fill="' + (on ? 'url(#gGold)' : 'rgba(255,255,255,.12)') + '" stroke="' + (on ? '#E3A21A' : 'rgba(255,255,255,.25)') + '" stroke-width="2.5" stroke-linejoin="round"/>' +
      (on ? '<path d="M23 21.5 32 9l3.6 7.4" stroke="#FFF7C2" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85"/>' : '') + '</svg>';
  }
  function cupSVG(tier, cls) {
    var c = { gold: ['#FFE27A', '#FFB300', '#C98700'], silver: ['#F3F6FA', '#C3CCD8', '#8E9AAE'], bronze: ['#F6C08F', '#D08447', '#9A5B25'], none: ['#56697A', '#3E4E5C', '#2C3945'] }[tier || 'none'];
    var id = 'cup' + Math.random().toString(36).slice(2, 8);
    return '<svg class="cup ' + (cls || '') + '" viewBox="0 0 64 64"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient></defs>' +
      '<path d="M18 8h28v13c0 8.3-6.3 15-14 15s-14-6.7-14-15z" fill="url(#' + id + ')" stroke="' + c[2] + '" stroke-width="2.5"/>' +
      '<path d="M18 12H10c0 7 3.5 11 8.7 11.7M46 12h8c0 7-3.5 11-8.7 11.7" fill="none" stroke="' + c[2] + '" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M28 36h8l2 10H26z" fill="' + c[1] + '"/><rect x="19" y="46" width="26" height="9" rx="3" fill="url(#' + id + ')" stroke="' + c[2] + '" stroke-width="2.5"/>' +
      '<path d="M25 13v8" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/><path d="m32 14 1.8 3.8 4.2.6-3 2.9.7 4.1-3.7-2-3.7 2 .7-4.1-3-2.9 4.2-.6z" fill="#fff" opacity=".85"/></svg>';
  }
  ICON.cup = cupSVG('gold');
  var MEDAL = { light: '#FFC94D', flower: '#FF7FB6', star: '#FFA63D', daily: '#A98BFF', streak: '#35C8A4', special: '#5FB8FF' };
  function medalSVG(kind, on) {
    var col = on ? (MEDAL[kind] || '#35C8A4') : '#4A5A66';
    return '<svg class="medal" viewBox="0 0 64 64"><path d="M20 4h10l6 16H26zM44 4H34l-6 16h10z" fill="' + (on ? '#E4577A' : '#3A4852') + '"/>' +
      '<path d="M32 16 50 26v20L32 56 14 46V26z" fill="' + col + '" stroke="rgba(255,255,255,.85)" stroke-width="2.5" stroke-linejoin="round"/>' +
      '<path d="M32 22 45 29.5v14L32 51 19 43.5v-14z" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="1.6"/>' +
      '<path d="m32 27 3.3 6.7 7.4 1.1-5.4 5.2 1.3 7.4-6.6-3.5-6.6 3.5 1.3-7.4-5.4-5.2 7.4-1.1z" fill="#fff"/></svg>';
  }
  function lanternSVG(on) {
    return '<svg class="lantern' + (on ? ' on' : '') + '" viewBox="0 0 32 32"><path d="M16 2.5c-5.6 4.4-9 9.6-9 14.6a9 9 0 0 0 18 0c0-5-3.4-10.2-9-14.6z" fill="' + (on ? '#2FB38E' : '#3D5A55') + '"/>' +
      '<path d="M16 6.5c-3.4 3.2-5.4 6.8-5.4 10.4" stroke="rgba(255,255,255,.3)" stroke-width="1.4" fill="none" stroke-linecap="round"/>' +
      '<circle cx="16" cy="17" r="' + (on ? 4.6 : 3.4) + '" fill="' + (on ? '#FFE08A' : '#6F8A84') + '"/>' + (on ? '<circle cx="16" cy="17" r="8" fill="#FFE08A" opacity=".22"/>' : '') +
      '<rect x="15" y="25" width="2.2" height="5.5" rx="1" fill="#6B4F3A"/></svg>';
  }
  function giftSVG() {
    return '<svg viewBox="0 0 120 120"><ellipse cx="60" cy="108" rx="38" ry="7" fill="rgba(0,0,0,.3)"/><rect x="18" y="52" width="84" height="54" rx="8" fill="#2FB38E"/><rect x="18" y="52" width="84" height="12" fill="#228A6D"/>' +
      '<rect x="12" y="38" width="96" height="20" rx="7" fill="#48CFA8"/><rect x="52" y="38" width="16" height="68" fill="#FFCB52"/><path d="M60 38c-6-14-26-18-26-6 0 8 16 7 26 6zM60 38c6-14 26-18 26-6 0 8-16 7-26 6z" fill="#FFCB52" stroke="#C68912" stroke-width="2"/>' +
      '<path d="M26 60v36" stroke="#fff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/><circle cx="92" cy="30" r="3" fill="#FFF3C4"/><circle cx="24" cy="26" r="2.2" fill="#FFF3C4"/><path d="m100 50 1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#FFE9A6"/></svg>';
  }
  function rewardIcon() { return adult() ? ICON.hint : ICON.star; }
  function emblemSVG() {
    return '<svg class="emblem" viewBox="0 0 200 200" aria-hidden="true"><defs><linearGradient id="emG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".95"/><stop offset=".5" stop-color="#BFF3E4" stop-opacity=".55"/><stop offset="1" stop-color="#FFD76A" stop-opacity=".85"/></linearGradient>' +
      '<radialGradient id="emH"><stop offset="0" stop-color="#FFE9A8" stop-opacity=".55"/><stop offset="1" stop-color="#FFE9A8" stop-opacity="0"/></radialGradient></defs>' +
      '<circle cx="100" cy="96" r="92" fill="url(#emH)"/><g class="em-rays" stroke-width="6" stroke-linecap="round" fill="none"><path d="M100 118 L24 178" stroke="#FF9CC8"/><path d="M100 118 L62 196" stroke="#FFD76A"/><path d="M100 118 L138 196" stroke="#9BF0C8"/><path d="M100 118 L176 178" stroke="#A9DAFF"/></g>' +
      '<g class="em-body"><path d="M100 22 L150 110 L100 142 L50 110 Z" fill="url(#emG)" stroke="#FFF8DF" stroke-width="3" stroke-linejoin="round"/><path d="M100 22 L102 97 L150 110 M102 97 L50 110 M102 97 L100 142" stroke="#FFFFFF" stroke-opacity=".7" stroke-width="2" fill="none"/><circle cx="101" cy="98" r="6" fill="#FFFFFF"/></g></svg>';
  }
  function hexRgb(hex) { var h = hex.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)].join(','); }
  function lightSample(l) {
    var id = 'ls' + Math.random().toString(36).slice(2, 8), d = 'M6 32C19 32 18 12 32 12S45 32 58 32';
    var mid = l.rainbow ? 'url(#' + id + ')' : l.mid;
    return '<svg class="sample" viewBox="0 0 64 44">' + (l.rainbow ? '<defs><linearGradient id="' + id + '"><stop offset="0" stop-color="#FF9CC8"/><stop offset=".33" stop-color="#FFD76A"/><stop offset=".66" stop-color="#9BF0C8"/><stop offset="1" stop-color="#A9DAFF"/></linearGradient></defs>' : '') +
      '<path d="' + d + '" fill="none" stroke="' + (l.rainbow ? mid : l.glow) + '" stroke-opacity=".3" stroke-width="13" stroke-linecap="round"/>' +
      '<path d="' + d + '" fill="none" stroke="' + mid + '" stroke-width="5.5" stroke-linecap="round"/><path d="' + d + '" fill="none" stroke="' + l.core + '" stroke-width="2" stroke-linecap="round"/></svg>';
  }
  function injectDefs() {
    var d = document.createElement('div');
    d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    d.innerHTML = '<svg width="0" height="0" aria-hidden="true"><defs><linearGradient id="gGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF1A8"/><stop offset=".55" stop-color="#FFC94D"/><stop offset="1" stop-color="#F59E0B"/></linearGradient></defs></svg>';
    document.body.appendChild(d);
  }

  /* ================================================================ feedback helpers */
  var rootEl = document.documentElement;
  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var nativePaused = false;
  function paused() { return nativePaused || !!document.hidden; }
  function sfx(name, opts) { if (!paused()) A.play(name, opts); }
  function buzz(kind) {
    if (!meta.settings.haptics || paused()) return;
    if (APP) { if (has('hapticEffect')) nat('hapticEffect', kind); else nat('haptic'); return; }
    try { if (navigator.vibrate) navigator.vibrate({ tick: 8, click: 14, heavy: 28, success: [25, 50, 35] }[kind] || 10); } catch (e) { /* unsupported */ }
  }
  var toastTimer = 0;
  function toast(text, ms) {
    var el = $('toast'); el.textContent = text; el.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('on'); }, ms || 2400);
  }
  function announce(text) { $('announcer').textContent = text; }
  function banner(text) {
    if (paused()) return;
    var el = $('banner'); el.textContent = text; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  }
  function center(el) { var r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }
  function fxOn() { return !reduced && !paused(); }
  function lightColors() {
    var l = M.lightById(meta.settings.light);
    return l.rainbow ? ['#FF9CC8', '#FFD76A', '#9BF0C8', '#A9DAFF', '#D7C2FF', '#FFFFFF'] : [l.core, l.mid, l.glow, '#FFFFFF'];
  }

  /* ================================================================ look: palette, light color, scene */
  var rainbow = false;
  function applyLook() {
    rootEl.lang = save.language; rootEl.dir = save.language === 'he' ? 'rtl' : 'ltr';
    rootEl.setAttribute('data-palette', save.theme);
    var l = M.lightById(meta.settings.light);
    if (!M.lightUnlocked(l.id, totalStars())) l = M.LIGHTS[0];
    rainbow = !!l.rainbow;
    var st = rootEl.style;
    st.setProperty('--lc-core', l.core); st.setProperty('--lc-mid', l.mid); st.setProperty('--lc-glow', l.glow);
    st.setProperty('--lc-rgb', hexRgb(l.mid)); st.setProperty('--lc-petal', l.petal); st.setProperty('--lc-petal2', l.petal2);
    A.setSettings({ sound: meta.settings.sound, music: meta.settings.music, volume: meta.settings.volume, musicVolume: meta.settings.musicVolume });
    FX.setEnabled(!reduced);
    syncNativeTheme();
  }
  function syncNativeTheme() {
    var cs = getComputedStyle(rootEl), top = (cs.getPropertyValue('--sky0') || '').trim() || '#040B16', bottom = (cs.getPropertyValue('--l4') || '').trim() || top;
    try { document.querySelector('meta[name="theme-color"]').setAttribute('content', top); } catch (e) { /* optional */ }
    if (has('setThemeColors')) nat('setThemeColors', true, top, bottom);
  }
  var sceneIdx = -1;
  function setScene(idx) {
    if (idx === sceneIdx) return;
    var first = sceneIdx < 0;
    sceneIdx = idx;
    var host = $('scene'), layer = document.createElement('div');
    layer.className = 'layer' + (first || reduced ? '' : ' fade');
    layer.innerHTML = SC.html(idx);
    host.appendChild(layer);
    var old = Array.prototype.slice.call(host.children, 0, -1);
    if (first || reduced) old.forEach(function (o) { o.remove(); });
    else { void layer.offsetWidth; layer.classList.remove('fade'); setTimeout(function () { old.forEach(function (o) { o.remove(); }); }, 1050); }
  }
  function dailyScene(date) { var p = date.split('-').map(Number); return (p[2] + p[1]) % 3; }

  /* ================================================================ progress summaries */
  function camp() { return M.campaign(save.completed); }
  function dailyCount() { return Object.keys(meta.daily).length; }
  function dailyStars() { var s = 0; for (var k in meta.daily) s += meta.daily[k].s; return s; }
  function totalStars() { return camp().stars + dailyStars() + meta.wallet.stars; }
  function nextLevel() {
    var last = Number(save.lastLevel);
    if (Number.isInteger(last) && levelOpen(last) && !save.completed[String(last)]) return last;
    for (var i = 1; i <= 180; i++) if (levelOpen(i) && !save.completed[String(i)]) return i;
    return null;
  }
  function grant(units) {
    if (units <= 0) return;
    if (adult()) meta.wallet.hints += units; else meta.wallet.stars += M.rewardAmount(units, false);
    persist();
  }

  /* ================================================================ screens */
  var screen = 'home';
  function showScreen(name) {
    var prev = screen;
    screen = name;
    rootEl.setAttribute('data-screen', name);
    // The music plays only in a level; the effects play on every screen.
    A.setInLevel(name === 'game');
    ['home', 'map', 'game', 'daily', 'trophies'].forEach(function (s) {
      var el = $(s);
      if (s === name) {
        el.hidden = false;
        if (prev !== name && !reduced) { el.classList.add('enter'); void el.offsetWidth; el.classList.remove('enter'); }
      } else el.hidden = true;
    });
    if (prev !== name) sfx('whoosh', { gain: 0.55 });
    if (name !== 'game') { hideCoach(); clearTimeout(idleTimer); }
    // Reward dialogs never interrupt a puzzle; they wait for the next calm screen.
    if (modalQueue.length && name !== 'game') setTimeout(function () { if ($('modal').hidden && screen === name) runQueue(); }, 520);
    updateBanner();
  }
  /* The banner (since 1.0.10, adults only) is native and sits under the game: it is wanted outside a
   * puzzle (home, journey map, daily calendar, trophies) and on the win card, never while a puzzle is
   * played. On the card it comes a moment later, so a tap meant for the board cannot land on it. */
  var bannerOn = false, bannerTimer = 0;
  function bannerWanted() { return APP && adult() && (screen !== 'game' || modalKind === 'win'); }
  function updateBanner() {
    clearTimeout(bannerTimer);
    if (!bannerWanted()) {
      if (bannerOn) { bannerOn = false; nat('setBanner', false); }
      return;
    }
    if (bannerOn) return;
    bannerTimer = setTimeout(function () {
      if (bannerOn || !bannerWanted()) return;
      bannerOn = true; nat('setBanner', true);
    }, screen === 'game' ? 1200 : 0);
  }

  /* ---------------------------------------------------------------- home */
  function renderHome() {
    var nl = nextLevel(), ch = nl ? M.chapterOf(nl) : M.CHAPTERS[0], sum = camp(), solved = sum.packs[ch.id], cl = M.clearings(solved);
    if (screen === 'home' || screen !== 'game') setScene(ch.number - 1);
    var today = todayKey(), dailyDone = !!meta.daily[today], streak = M.dailyStreak(meta.daily, today), unclaimed = unclaimedCount();
    homeDay = today;
    var lanterns = ''; for (var k = 0; k < 6; k++) lanterns += lanternSVG(k < cl);
    var playLabel = nl ? tr('level', { n: nl }) : tr('journeyBtn');
    $('home').innerHTML = '<div class="wrap">' +
      '<div class="topbar"><span class="chip" id="starChip" title="' + esc(tr('starsTotal')) + '">' + ICON.star + '<b>' + num(totalStars()) + '</b></span>' +
      (adult() ? '<span class="chip" id="hintChip" title="' + esc(tr('walletHints', { n: meta.wallet.hints })) + '">' + ICON.hint + '<b>' + num(meta.wallet.hints) + '</b></span>' : '') +
      '<span class="grow"></span><button class="icon-btn" data-act="settings" aria-label="' + esc(tr('settings')) + '">' + ICON.gear + '</button></div>' +
      '<div class="logo">' + emblemSVG() + '<h1 class="title" id="homeTitle">' + esc(tr('appName')) + '</h1><p class="tagline">' + esc(tr('tagline')) + '</p></div>' +
      '<div class="card chapter-card"><div class="chapter-row"><div class="grow"><div class="eyebrow">' + esc(tr('chapterN', { n: ch.number })) + '</div>' +
      '<div class="chapter-name">' + esc(tr(ch.key)) + '</div></div><span class="count">' + solved + '/60</span></div>' +
      '<div class="bar"><i style="width:' + Math.round(solved * 100 / 60) + '%"></i></div>' +
      '<div class="clearings">' + lanterns + '<small>' + esc(tr('clearings', { n: cl })) + '</small></div></div>' +
      '<button class="btn play-btn" data-act="play">' + ICON.play + '<span class="pl"><span>' + esc(playLabel) + '</span><span class="sub">' + esc(nl ? tr('play') : tr('journey')) + '</span></span></button>' +
      '<div class="home-grid">' +
      '<button class="card tile-card" data-act="daily">' + (dailyDone ? '' : '<i class="dot-new"></i>') + '<span class="ic">' + ICON.cal + '</span><b>' + esc(tr('daily')) + '</b><span>' +
      esc(dailyDone ? tr('dailyDone') : (streak ? tr('streakDays', { n: streak }) : tr('dailyNew'))) + '</span></button>' +
      '<button class="card tile-card" data-act="map"><span class="ic">' + ICON.map + '</span><b>' + esc(tr('journey')) + '</b><span>' + esc(tr('completed', { n: sum.solved, t: M.CHAPTERS.length * 60 })) + '</span></button>' +
      '<button class="card tile-card" data-act="trophies">' + (unclaimed ? '<span class="badge">' + unclaimed + '</span>' : '') + '<span class="ic">' + ICON.cup + '</span><b>' + esc(tr('trophies')) + '</b><span>' +
      esc(Object.keys(meta.ach).length + '/' + ACH.length + ' ' + tr('achievements')) + '</span></button>' +
      '<button class="card tile-card" data-act="collection"><span class="ic">' + ICON.prism + '</span><b>' + esc(tr('collection')) + '</b><span>' + esc(tr('lightColors') + ' ' + meta.lights.length + '/' + M.LIGHTS.length) + '</span></button>' +
      '</div>' + storeLink() + '<div class="home-foot"></div></div>';
  }
  function goHome() {
    if (pendingReward) return;
    afterQueue = null;
    closeModal(true); endTutorial();
    cancelCelebration();
    renderHome(); showScreen('home');
    setTimeout(function () { if (!modalQueue.length) maybeGift(); }, 450);
  }
  /* 1.0.21: a home screen that waited in memory overnight showed yesterday: the daily bloom still marked as done,
   * yesterday's streak, and no daily gift until the player left the screen and came back. When the game returns to the
   * front on a new day, the home screen is drawn again and the gift of the new day is offered, and an open calendar
   * moves to the new day. */
  var homeDay = null;
  function refreshDay() {
    if (!booted || pendingReward || pendingBreak) return;
    var today = todayKey();
    if (screen === 'home' && homeDay && homeDay !== today) {
      renderHome();
      setTimeout(function () { if (screen === 'home' && !modalQueue.length) maybeGift(); }, 450);
    } else if (screen === 'daily' && calDay && calDay !== today && $('modal').hidden) openDaily();
  }

  /* ---------------------------------------------------------------- journey map */
  var mapChapter = 'free';
  function openMap(chId) {
    if (pendingReward) return;
    afterQueue = null;
    closeModal(true); endTutorial(); cancelCelebration();
    var nl = nextLevel();
    mapChapter = chId || (nl ? M.chapterOf(nl).id : mapChapter);
    renderMap(); showScreen('map');
    requestAnimationFrame(scrollMapToCurrent);
  }
  var MAP_GAP = 92, MAP_PAD = 96;
  function mapPoints() {
    var pts = [], H = MAP_PAD * 2 + 59 * MAP_GAP;
    for (var k = 0; k < 60; k++) pts.push({ x: 50 + 27 * Math.sin(k * 0.6 + 0.4), y: H - MAP_PAD - k * MAP_GAP });
    return { pts: pts, H: H };
  }
  function smoothPath(pts) {
    if (!pts.length) return '';
    var d = 'M' + pts[0].x.toFixed(2) + ' ' + pts[0].y;
    for (var i = 1; i < pts.length; i++) {
      var p0 = pts[i - 1], p1 = pts[i], my = (p0.y + p1.y) / 2;
      d += 'C' + p0.x.toFixed(2) + ' ' + my + ' ' + p1.x.toFixed(2) + ' ' + my + ' ' + p1.x.toFixed(2) + ' ' + p1.y;
    }
    return d;
  }
  function renderMap() {
    var chs = M.CHAPTERS, ch = chs.filter(function (c) { return c.id === mapChapter; })[0] || chs[0];
    mapChapter = ch.id;
    setScene(ch.number - 1);
    var sum = camp(), solved = sum.packs[ch.id], cl = M.clearings(solved), nl = nextLevel(), mp = mapPoints();
    var frontierIdx = -1;
    for (var k = 0; k < 60; k++) if (save.completed[String(ch.start + k)]) frontierIdx = k;
    var nodes = '', marks = '';
    mp.pts.forEach(function (p, k) {
      var n = ch.start + k, rec = save.completed[String(n)], open = M.levelOpen(n, save.completed), current = n === nl;
      var cls = 'node' + (rec ? ' done' : open ? ' open' : ' locked') + (current ? ' current' : '');
      var stars = rec ? '<span class="st">' + [1, 2, 3].map(function (s) { return s <= rec.stars ? ICON.star : ICON.starOff; }).join('') + '</span>' : '';
      nodes += '<button class="' + cls + '" style="left:' + p.x.toFixed(2) + '%;top:' + p.y + 'px" data-act="node" data-val="' + n + '" aria-label="' +
        esc(tr('level', { n: n }) + (rec ? ', ' + rec.stars + ' ★' : open ? '' : ', ' + tr('locked'))) + '">' + (open || rec ? n : ICON.lock) + stars + '</button>';
      if (k % 10 === 9) {
        var lit = solved >= k + 1, side = p.x > 50 ? -26 : 26;
        marks += '<div class="landmark' + (lit ? ' on' : '') + '" style="left:' + (p.x + side).toFixed(2) + '%;top:' + (p.y + MAP_GAP / 2) + 'px">' + lanternSVG(lit) +
          '<small>' + esc(tr('clearingN', { n: (k + 1) / 10 })) + '</small></div>';
      }
    });
    var d = smoothPath(mp.pts), dl = frontierIdx >= 0 ? smoothPath(mp.pts.slice(0, frontierIdx + 1 + (frontierIdx < 59 ? 1 : 0))) : '';
    var trail = '<svg class="trail" viewBox="0 0 100 ' + mp.H + '" preserveAspectRatio="none" aria-hidden="true"><path class="tr0" d="' + d + '" vector-effect="non-scaling-stroke"/>' +
      '<path class="tr1" d="' + d + '" vector-effect="non-scaling-stroke"/>' + (dl ? '<path class="tr2" d="' + dl + '" vector-effect="non-scaling-stroke"/>' : '') + '</svg>';
    var tabs = chs.length > 1 ? '<div class="tabs" role="tablist">' + chs.map(function (c) {
      return '<button class="tab" role="tab" data-act="map-tab" data-val="' + c.id + '" aria-selected="' + (c.id === ch.id) + '">' + esc(tr(c.key)) + '</button>';
    }).join('') + '</div>' : '';
    var lanterns = ''; for (var j = 0; j < 6; j++) lanterns += lanternSVG(j < cl);
    $('map').innerHTML = '<div class="wrap"><div class="topbar"><button class="icon-btn" data-act="home" aria-label="' + esc(tr('back')) + '"><span class="flip-rtl">' + ICON.back + '</span></button>' +
      '<div class="page-title">' + esc(tr('journey')) + '</div><span class="chip">' + ICON.star + '<b>' + num(totalStars()) + '</b></span></div>' + tabs +
      '<div class="card map-head"><div class="grow"><div class="eyebrow">' + esc(tr('chapterN', { n: ch.number })) + '</div><b>' + esc(tr(ch.key)) + '</b>' +
      '<div class="clearings">' + lanterns + '</div></div><span class="count">' + solved + '/60</span></div>' +
      '<div class="map-scroll" id="mapScroll"><div class="map-path" style="height:' + mp.H + 'px">' + trail + marks + nodes + '</div></div></div>';
  }
  function scrollMapToCurrent() {
    var sc = $('mapScroll'); if (!sc) return;
    var target = sc.querySelector('.node.current') || sc.querySelectorAll('.node.done')[sc.querySelectorAll('.node.done').length - 1] || sc.querySelector('.node');
    if (!target) return;
    sc.scrollTop = Math.max(0, target.offsetTop - sc.clientHeight * 0.55);
  }

  /* ================================================================ puzzle model */
  var cur = null, tiles = [], els = {}, tut = null, idleTimer = 0, celebrateTimers = [], pendingWin = null, rotateTick = 0;
  function newBoard(level, old) {
    return { rotations: level.rotations.slice(), moves: 0, hintsUsed: 0, spentHints: old ? old.spentHints : 0, rewardHints: old ? old.rewardHints : 0 };
  }
  function freeLeft() { if (!cur) return 0; var b = cur.board; return Math.max(0, FREE_HINTS + b.rewardHints - b.spentHints); }
  function rememberDailyHints() {
    if (!cur || !cur.daily) return;
    var b = cur.board;
    if (b.spentHints || b.rewardHints) meta.dailyHints[cur.date] = { s: Math.min(b.spentHints, 100), r: Math.min(b.rewardHints, 100) };
  }
  function hintsAvailable() { return adult() ? freeLeft() + meta.wallet.hints : Infinity; }
  function nb(i, d, n) {
    var r = Math.floor(i / n), c = i % n;
    if (d === 0) return r > 0 ? i - n : -1;
    if (d === 1) return c < n - 1 ? i + 1 : -1;
    if (d === 2) return r < n - 1 ? i + n : -1;
    return c > 0 ? i - 1 : -1;
  }
  function lightState(rot) {
    var lv = cur.level, n = lv.size, count = n * n;
    var masks = lv.baseMasks.map(function (m, i) { return E.rotate(m, rot[i]); });
    var dist = [], leaks = [], i, d;
    for (i = 0; i < count; i++) { dist.push(-1); leaks.push(0); }
    var q = [lv.source]; dist[lv.source] = 0;
    for (var h = 0; h < q.length; h++) {
      i = q[h];
      for (d = 0; d < 4; d++) {
        if (!(masks[i] & (1 << d))) continue;
        var j = nb(i, d, n);
        if (j < 0 || !(masks[j] & (1 << ((d + 2) % 4)))) { leaks[i] |= (1 << d); continue; }
        if (dist[j] < 0) { dist[j] = dist[i] + 1; q.push(j); }
      }
    }
    return { dist: dist, leaks: leaks, lit: dist.map(function (x) { return x >= 0; }), litCount: q.length, total: count,
      leakCount: leaks.reduce(function (s, v) { return s + (v ? 1 : 0); }, 0) };
  }

  /* ---------------------------------------------------------------- tile art */
  var ARM = [[50, 0], [100, 50], [50, 100], [0, 50]];
  function bitsOf(mask) { var b = []; for (var k = 0; k < 4; k++) if (mask & (1 << k)) b.push(k); return b; }
  function pathD(mask, spokes) {
    var bits = bitsOf(mask);
    if (!spokes && bits.length === 2) {
      var a = bits[0], b = bits[1];
      if (b - a === 2) return a === 0 ? 'M50 0V100' : 'M0 50H100';
      var pa = ARM[a], pb = ARM[b];
      return 'M' + pa[0] + ' ' + pa[1] + 'A50 50 0 0 ' + (a === 0 && b === 3 ? 1 : 0) + ' ' + pb[0] + ' ' + pb[1];
    }
    return bits.map(function (k) { return 'M' + ARM[k][0] + ' ' + ARM[k][1] + 'L50 50'; }).join('');
  }
  var PRISM = '<svg class="ctr prz" viewBox="0 0 100 100" aria-hidden="true"><circle class="pz-h2" cx="50" cy="50" r="24"/>' +
    '<path class="pz-body" d="M50 26L67 52L50 74L33 52Z"/><path class="pz-side" d="M50 26L52 51L67 52Z"/><path class="pz-line" d="M50 26L52 51L50 74M33 52L52 51L67 52"/><circle class="pz-core" cx="52" cy="51" r="3.2"/></svg>';
  var FLOWER = (function () {
    var p = '';
    for (var k = 0; k < 5; k++) p += '<path class="petal" d="M50 50C41 41 41 27 50 18C59 27 59 41 50 50Z" transform="rotate(' + (k * 72) + ' 50 50)"/>';
    for (var j = 0; j < 5; j++) p += '<path class="petal in" d="M50 50C45 44 45 36 50 30C55 36 55 44 50 50Z" transform="rotate(' + (36 + j * 72) + ' 50 50)"/>';
    return '<svg class="ctr flw" viewBox="0 0 100 100" aria-hidden="true"><circle class="fh" cx="50" cy="50" r="32"/><g class="petals">' + p + '</g><circle class="fc" cx="50" cy="50" r="6.5"/></svg>';
  }());
  function tileInner(level, i, vis) {
    var mask = level.baseMasks[i], src = i === level.source, tgt = level.targets.indexOf(i) >= 0, bits = bitsOf(mask).length;
    var d = pathD(mask, src || tgt || bits !== 2), node = !src && !tgt && bits >= 3;
    return '<svg class="pth" viewBox="0 0 100 100" aria-hidden="true" style="transform:rotate(' + (vis * 90) + 'deg)"><path class="g0" d="' + d + '"/><path class="g1" d="' + d + '"/>' +
      '<path class="l0" d="' + d + '"/><path class="l1" d="' + d + '"/><path class="l2" d="' + d + '"/>' +
      (node ? '<circle class="nd" cx="50" cy="50" r="8.5"/><circle class="ndl" cx="50" cy="50" r="6"/>' : '') + '</svg>' + (src ? '<i class="pz-glow"></i>' + PRISM : tgt ? FLOWER : '');
  }

  /* ---------------------------------------------------------------- game screen */
  function buildGame() {
    $('game').innerHTML = '<div class="wrap">' +
      '<div class="game-top"><button class="icon-btn" data-act="pause" aria-label="' + esc(tr('paused')) + '">' + ICON.menu + '</button>' +
      '<div class="level-title"><b id="gTitle"></b><small id="gSub"></small></div>' +
      '<div class="aim" aria-live="off"><div class="mini-stars" id="gStars">' + ICON.star + ICON.star + ICON.star + '</div><small id="gAim"></small></div>' +
      '<button class="icon-btn" data-act="help" aria-label="' + esc(tr('replayTutorial')) + '">' + ICON.help + '</button></div>' +
      '<div class="meter"><span class="spark" aria-hidden="true">' + ICON.spark + '</span><div class="bar"><i id="gFill"></i></div><span class="pct" id="gPct"></span></div>' +
      '<div class="stage" id="gStage"><div class="board-wrap" id="gWrap"><div class="board" id="gBoard" role="group"></div></div></div>' +
      '<div class="actions">' +
      '<button class="act" data-act="undo" id="gUndo"><span class="disc">' + ICON.undo + '</span><span class="lbl">' + esc(tr('undo')) + '</span></button>' +
      '<button class="act" data-act="restart" id="gRestart"><span class="disc">' + ICON.restart + '</span><span class="lbl">' + esc(tr('restart')) + '</span></button>' +
      '<button class="act hint" data-act="hint" id="gHint"><span class="disc">' + ICON.bulb + '<span class="badge" id="gHintBadge"></span></span><span class="lbl">' + esc(tr('hint')) + '</span></button>' +
      '</div></div>';
    els = { title: $('gTitle'), sub: $('gSub'), stars: $('gStars'), aim: $('gAim'), fill: $('gFill'), pct: $('gPct'), stage: $('gStage'), wrap: $('gWrap'),
      board: $('gBoard'), undo: $('gUndo'), restart: $('gRestart'), hint: $('gHint'), badge: $('gHintBadge') };
  }
  function renderBoard(deal) {
    var lv = cur.level, n = lv.size, html = '';
    for (var i = 0; i < n * n; i++) {
      html += '<button class="tile" data-i="' + i + '" style="--dd:' + (deal ? Math.min(600, (Math.floor(i / n) + i % n) * 45) : 0) + 'ms">' + tileInner(lv, i, cur.vis[i]) +
        '<i class="lk u"></i><i class="lk r"></i><i class="lk d"></i><i class="lk l"></i></button>';
    }
    els.board.innerHTML = html;
    els.board.setAttribute('aria-label', gameTitle());
    els.board.classList.toggle('deal', !!deal && !reduced);
    tiles = Array.prototype.slice.call(els.board.children);
    els.wrap.classList.remove('solved');
    layoutBoard();
    if (deal) setTimeout(function () { if (els.board) els.board.classList.remove('deal'); }, 1300);
  }
  function layoutBoard() {
    if (!cur || !els.board || screen !== 'game') return;
    var n = cur.level.size, r = els.stage.getBoundingClientRect();
    var avail = Math.min(r.width - 24 * K, r.height - 24 * K);
    var t = Math.floor(Math.max(34 * K, Math.min((n <= 2 ? 118 : n === 3 ? 104 : 92) * K, avail / n)));
    els.board.style.setProperty('--t', t + 'px'); els.board.style.setProperty('--n', n);
  }
  function gameTitle() { return cur.daily ? tr('daily') : tr('level', { n: cur.id }); }
  function setRot(i) { var p = tiles[i] && tiles[i].firstChild; if (p) p.style.transform = 'rotate(' + (cur.vis[i] * 90) + 'deg)'; }
  function hsl(h, s, l) {
    s /= 100; l /= 100;
    var k = function (n) { return (n + h / 30) % 12; }, a = s * Math.min(l, 1 - l);
    var f = function (n) { return Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))); };
    return [f(0), f(8), f(4)];
  }
  /* Recompute the network; newly lit tiles light up outward from where the light arrived. */
  function applyLight(base) {
    var st = lightState(cur.board.rotations), prev = cur.lit || [], newly = [], lost = 0, minD = Infinity, i;
    for (i = 0; i < st.total; i++) {
      if (st.lit[i] && !prev[i]) { newly.push(i); if (st.dist[i] < minD) minD = st.dist[i]; }
      else if (!st.lit[i] && prev[i]) lost++;
    }
    var b0 = base == null ? 140 : base, showLeaks = st.litCount === st.total && st.leakCount > 0;
    for (i = 0; i < st.total; i++) {
      var el = tiles[i]; if (!el) continue;
      var on = st.lit[i];
      if (on && !prev[i]) el.style.setProperty('--fd', (b0 + Math.min(900, (st.dist[i] - minD) * 65)) + 'ms');
      else if (!on) el.style.setProperty('--fd', '0ms');
      if (rainbow && on) {
        var c = hsl((st.dist[i] * 34 + 330) % 360, 92, 70), c2 = hsl((st.dist[i] * 34 + 350) % 360, 95, 62);
        el.style.setProperty('--lc-mid', 'rgb(' + c + ')'); el.style.setProperty('--lc-glow', 'rgb(' + c2 + ')'); el.style.setProperty('--lc-rgb', c.join(','));
        el.style.setProperty('--lc-petal', 'rgb(' + c + ')'); el.style.setProperty('--lc-petal2', 'rgb(' + c2 + ')');
      } else if (!rainbow && el.style.getPropertyValue('--lc-mid')) {
        ['--lc-mid', '--lc-glow', '--lc-rgb', '--lc-petal', '--lc-petal2'].forEach(function (p) { el.style.removeProperty(p); });
      }
      el.classList.toggle('lit', on);
      var lk = showLeaks && on ? st.leaks[i] : 0;
      el.classList.toggle('leak-u', !!(lk & 1)); el.classList.toggle('leak-r', !!(lk & 2)); el.classList.toggle('leak-d', !!(lk & 4)); el.classList.toggle('leak-l', !!(lk & 8));
      var r = Math.floor(i / cur.level.size) + 1, c3 = i % cur.level.size + 1, what = tr('rotate') + ', ' + tr(on ? 'litLabel' : 'unlitLabel') +
        (i === cur.level.source ? ', ' + tr('source') : cur.level.targets.indexOf(i) >= 0 ? ', ' + tr('target') : '');
      el.setAttribute('aria-label', tr('cellLabel', { what: what, r: r, c: c3 }));
    }
    cur.lit = st.lit;
    return { newly: newly, lost: lost, st: st, base: b0, minD: minD };
  }
  function renderHud() {
    if (!cur || !els.title) return;
    var b = cur.board, lv = cur.level, par = Math.max(1, lv.par), st = cur.lit ? cur.lit.filter(Boolean).length : 0, total = lv.size * lv.size;
    els.title.textContent = gameTitle();
    els.sub.textContent = cur.daily ? fmtDate(cur.date) : tr(M.chapterOf(cur.id).key);
    var pot = E.stars(b.moves, par, b.hintsUsed);
    var svgs = els.stars.children;
    for (var k = 0; k < 3; k++) {
      var off = k >= pot, was = svgs[k].classList.contains('off');
      svgs[k].classList.toggle('off', off);
      if (off && !was && cur.hudReady) { svgs[k].classList.remove('lost'); void svgs[k].getBoundingClientRect(); svgs[k].classList.add('lost'); }
    }
    cur.hudReady = true;
    els.aim.textContent = tr('turnsVsAim', { m: b.moves, a: par });
    els.fill.style.width = Math.round(st * 100 / total) + '%';
    els.pct.textContent = st + '/' + total;
    els.undo.disabled = !cur.undo.length || cur.won;
    els.restart.disabled = cur.won || b.moves === 0;
    els.hint.disabled = cur.won;
    var n = hintsAvailable();
    els.badge.className = 'badge';
    if (n === Infinity) els.badge.textContent = '∞';
    else if (n > 0) els.badge.textContent = String(n);
    else if (native.adReady) { els.badge.className = 'badge video'; els.badge.innerHTML = ICON.video; }
    else els.badge.textContent = '0';
  }
  function startLevelKey(key, opts) {
    if (pendingReward) { toast(tr('pending')); return; }
    opts = opts || {};
    var daily = isDailyKey(key), k = String(key), level = null;
    if (!canPlay(key)) return;
    if (!daily && !levelOpen(Number(key))) { lockedLevel(Number(key)); return; }
    try { level = daily ? E.daily(k.slice(6)) : E.level(Number(key)); } catch (e) { level = null; }
    if (!level) return;
    afterQueue = null;
    closeModal(true); endTutorial(); cancelCelebration(); hideCoach();
    recoverSolved(k, level);
    if (!save.boards[k] || E.evaluate(level, save.boards[k].rotations).won || opts.fresh) save.boards[k] = newBoard(level, save.boards[k]);
    var board = save.boards[k];
    if (daily) {
      var dh = meta.dailyHints[k.slice(6)];
      if (dh) { board.spentHints = Math.max(board.spentHints, dh.s); board.rewardHints = Math.max(board.rewardHints, dh.r); }
    }
    cur = { key: k, id: daily ? k : Number(key), daily: daily, date: daily ? k.slice(6) : null, level: level, board: board, instance: uid(), undo: [], won: false,
      vis: board.rotations.slice(), lit: null, almostShown: false, hudReady: false, extras: [] };
    save.lastLevel = daily ? k : Number(key);
    persist();
    setScene(daily ? dailyScene(cur.date) : M.chapterOf(cur.id).number - 1);
    if (!els.board || !document.body.contains(els.board)) buildGame();
    showScreen('game');
    renderBoard(true);
    applyLight(420);
    renderHud();
    sfx('start', { gain: 0.8 });
    if (cur.id === 1) { var h0 = E.hint(level, board.rotations); if (h0) tut = { level: 1, only: [h0.index] }; }
    setTimeout(startTutorial, reduced ? 50 : 700);
    armIdle();
  }
  /* A board that was solved but never recorded (the app closed mid-celebration) still counts. */
  function recoverSolved(k, level) {
    var b = save.boards[k];
    if (!b || save.completed[k] || !E.evaluate(level, b.rotations).won) return false;
    var stars = E.stars(b.moves, Math.max(1, level.par), b.hintsUsed);
    save.completed[k] = { stars: stars, bestMoves: b.moves };
    if (isDailyKey(k) && !meta.daily[k.slice(6)]) meta.daily[k.slice(6)] = { s: stars, m: b.moves };
    return true;
  }
  function lockedLevel(n) {
    sfx('locked'); buzz('tick');
    toast(tr('lockedLevel', { n: n - 1 }));
  }

  /* ---------------------------------------------------------------- moves */
  function inputBlocked() { return !cur || cur.won || !!pendingReward || !$('modal').hidden || screen !== 'game'; }
  function onTile(i) {
    if (inputBlocked() || i < 0 || i >= cur.board.rotations.length) return;
    if (tut && tut.only && tut.only.indexOf(i) < 0) { tutNudge(); return; }
    var b = cur.board;
    cur.undo.push({ i: i, r: b.rotations[i], m: b.moves });
    if (cur.undo.length > 400) cur.undo.shift();
    b.rotations[i] = (b.rotations[i] + 1) % 4; b.moves++; meta.stats.turns++;
    cur.vis[i]++; setRot(i);
    clearHintMark();
    if (fxOn()) { var tc = center(tiles[i]); FX.ring(tc.x, tc.y, 'rgba(255,255,255,.55)', tc.w * 0.42, 0.32, 2.5); }
    rotateTick = (rotateTick + 1 + Math.floor(Math.random() * 2)) % 4;
    sfx('rotate' + (rotateTick + 1), { gain: 0.85, rate: 0.97 + Math.random() * 0.06 });
    buzz('tick');
    var res = applyLight();
    lightFeedback(res);
    afterMove();
  }
  function lightFeedback(res) {
    var st = res.st;
    if (res.newly.length) {
      var top = Math.round(Math.min(1, st.litCount / st.total) * 9), count = Math.min(3, res.newly.length);
      for (var k = 0; k < count; k++) sfx('connect' + Math.max(0, top - (count - 1 - k)), { gain: 0.75, delay: (res.base + k * 75) / 1000 });
      if (res.newly.length >= 2) buzz('click');
      res.newly.forEach(function (i) {
        if (cur.level.targets.indexOf(i) < 0) return;
        var delay = res.base + Math.min(900, (st.dist[i] - res.minD) * 65);
        meta.stats.flowers++;
        sfx('bloom', { gain: 0.7, delay: (delay + 60) / 1000 });
        var el = tiles[i], inst = cur.instance;
        setTimeout(function () {
          if (!cur || cur.instance !== inst || !el.isConnected || !el.classList.contains('lit') || !fxOn()) return;
          var c = center(el); FX.motes(c.x, c.y, { count: 9, colors: lightColors() }); FX.ring(c.x, c.y, lightColors()[1], c.w * 0.55, 0.5, 3);
        }, delay + 120);
      });
    }
    if (res.lost > 0) sfx('dim', { gain: 0.65 });
  }
  function afterMove() {
    renderHud();
    if (checkWin()) return;
    persist();
    if (tut) tutAfterMove();
    armIdle();
    var st = lightState(cur.board.rotations);
    if (!cur.almostShown && st.litCount === st.total && st.leakCount > 0) {
      cur.almostShown = true;
      showCoachAt(null, tr('tut3'));
    }
  }
  function onUndo() {
    if (inputBlocked() || !cur.undo.length) return;
    var u = cur.undo.pop(), b = cur.board, old = b.rotations[u.i];
    b.rotations[u.i] = u.r; b.moves = u.m;
    cur.vis[u.i] -= ((old - u.r) % 4 + 4) % 4; setRot(u.i);
    clearHintMark();
    sfx('undo'); buzz('tick');
    var res = applyLight(); if (res.lost) sfx('dim', { gain: 0.55 });
    lightFeedback({ newly: res.newly, lost: 0, st: res.st, base: res.base, minD: res.minD });
    afterMove();
  }
  function clearHintMark() { tiles.forEach(function (t) { t.classList.remove('hint'); }); }
  function onHint() {
    if (inputBlocked()) return;
    var h = E.hint(cur.level, cur.board.rotations);
    if (!h) { toast(tr('alreadyConnected')); return; }
    if (hintsAvailable() <= 0) { openHintOffer(); return; }
    applyHint(h);
  }
  function applyHint(h) {
    if (!cur || cur.won) return;
    h = h || E.hint(cur.level, cur.board.rotations);
    if (!h) return;
    var b = cur.board, i = h.index, old = b.rotations[i];
    cur.undo.push({ i: i, r: old, m: b.moves });
    b.rotations[i] = h.rotation; b.moves += ((h.rotation - old) % 4 + 4) % 4 || 1; b.hintsUsed++; meta.stats.hints++;
    if (adult()) { if (freeLeft() > 0) b.spentHints++; else if (meta.wallet.hints > 0) meta.wallet.hints--; else b.spentHints++; }
    rememberDailyHints();
    cur.vis[i] += ((h.rotation - old) % 4 + 4) % 4; setRot(i);
    clearHintMark(); tiles[i].classList.add('hint');
    var inst = cur.instance;
    setTimeout(function () { if (cur && cur.instance === inst && tiles[i]) tiles[i].classList.remove('hint'); }, 1600);
    sfx('hint'); buzz('click'); announce(tr('hintGiven'));
    if (fxOn()) { var c = center(tiles[i]); FX.sparkle(c.x, c.y, { count: 12, colors: ['#FFFFFF', '#BFF6FF', '#7FE7FF'] }); }
    var res = applyLight(); lightFeedback(res); afterMove();
  }
  function resetBoard() {
    if (!cur || pendingReward) return;
    cancelCelebration();
    var old = cur.board, fresh = newBoard(cur.level, old);
    for (var i = 0; i < fresh.rotations.length; i++) cur.vis[i] += ((fresh.rotations[i] - old.rotations[i]) % 4 + 4) % 4;
    save.boards[cur.key] = cur.board = fresh;
    cur.instance = uid(); cur.won = false; cur.undo = []; cur.almostShown = false; cur.extras = [];
    closeModal(true); hideCoach();
    tiles.forEach(function (t, k) { setRot(k); });
    els.wrap.classList.remove('solved');
    applyLight(260); renderHud(); persist();
    sfx('start', { gain: 0.7 });
    if (tut) { endTutorial(); setTimeout(startTutorial, 400); }
  }

  /* ---------------------------------------------------------------- winning */
  function checkWin() {
    if (!cur || cur.won || !E.evaluate(cur.level, cur.board.rotations).won) return false;
    cur.won = true;
    clearTimeout(idleTimer); hideCoach();
    var summary = recordWin();
    endTutorial();
    renderHud();
    announce(tr('winTitle'));
    celebrate(summary);
    return true;
  }
  function recordWin() {
    var b = cur.board, stars = E.stars(b.moves, Math.max(1, cur.level.par), b.hintsUsed), key = cur.key;
    var prev = cur.daily ? meta.daily[cur.date] : null;
    var score = M.scoreWin(save.completed[key], prev, stars, b.moves);
    var summary = { stars: stars, moves: b.moves, firstClear: score.firstClear, best: score.best, extras: [] };
    save.completed[key] = score.record;
    meta.stats.wins++;
    if (summary.firstClear && b.hintsUsed === 0) meta.stats.noHint++;
    if (cur.daily) {
      meta.daily[cur.date] = { s: score.record.stars, m: score.record.bestMoves };
      if (prev && prev.t) meta.daily[cur.date].t = prev.t; else if (!prev) meta.daily[cur.date].t = todayKey();
      checkMonthTrophy(cur.date, summary.extras);
    } else {
      if (cur.id === 1) meta.tutorialDone = true;
      checkClearings(cur.level.pack, summary.extras);
      if (adult()) meta.breaks.wins = Math.min(1000, meta.breaks.wins + 1);
    }
    checkLights(summary.extras);
    checkAch();
    queueExtras(summary.extras);
    flush();
    return summary;
  }
  function checkClearings(pack, extras) {
    var solved = camp().packs[pack], c = M.clearings(solved), had = meta.clearings[pack] || 0;
    if (c <= had) return;
    meta.clearings[pack] = c;
    var units = 0;
    for (var k = had + 1; k <= c; k++) units += k === 6 ? 3 : 1;
    grant(units);
    extras.push({ type: c === 6 ? 'chapter' : 'clearing', pack: pack, n: c, amount: adult() ? units : M.rewardAmount(units, false) });
  }
  function checkMonthTrophy(date, extras) {
    var p = date.split('-').map(Number), mk = M.monthKey(p[0], p[1] - 1), prog = M.monthProgress(meta.daily, p[0], p[1] - 1), had = meta.trophies[mk];
    if (!prog.tier || M.tierRank(prog.tier) <= M.tierRank(had)) return;
    meta.trophies[mk] = prog.tier;
    var units = M.tierReward(prog.tier) - M.tierReward(had);
    grant(units);
    extras.push({ type: 'trophy', month: mk, tier: prog.tier, amount: adult() ? units : M.rewardAmount(units, false) });
  }
  function checkLights(extras) {
    var s = totalStars();
    M.LIGHTS.forEach(function (l) {
      if (s >= l.stars && meta.lights.indexOf(l.id) < 0) { meta.lights.push(l.id); if (l.stars > 0) extras.push({ type: 'light', id: l.id }); }
    });
  }
  var PRAISE_IDX = 0;
  var celebrating = false;
  function celebrate(summary) {
    celebrating = true;
    var inst = cur.instance, st = lightState(cur.board.rotations), maxD = Math.max.apply(null, st.dist);
    function later(fn, ms) { celebrateTimers.push(setTimeout(function () { if (cur && cur.instance === inst && screen === 'game') fn(); }, ms)); }
    later(function () {
      tiles.forEach(function (t, i) { t.style.setProperty('--fd', Math.min(900, st.dist[i] * 55) + 'ms'); });
      els.wrap.classList.add('solved');
      A.duck(0.22, 3.4);
      sfx('win');
      buzz('success');
      var words = dict().praise; banner(words[PRAISE_IDX++ % words.length]);
      if (!fxOn()) return;
      var src = tiles[cur.level.source]; if (src) { var c0 = center(src); FX.ring(c0.x, c0.y, lightColors()[1], c0.w * 1.6, 0.8, 5); FX.sparkle(c0.x, c0.y, { count: 16, colors: lightColors() }); }
      var perFlower = Math.max(3, Math.min(10, Math.round(70 / Math.max(1, cur.level.targets.length))));
      cur.level.targets.forEach(function (ti) {
        later(function () { var c = center(tiles[ti]); FX.motes(c.x, c.y, { count: perFlower, colors: lightColors() }); FX.sparkle(c.x, c.y, { count: 4, colors: lightColors() }); }, Math.min(900, st.dist[ti] * 55) + 80);
      });
      later(function () { FX.confetti({ count: 48, colors: lightColors().concat(['#FFB3D6', '#9BF0C8']) }); }, 450);
    }, reduced ? 60 : 420);
    later(function () { showWin(summary); }, reduced ? 2000 : 420 + 1650 + Math.min(500, maxD * 25));
  }
  function cancelCelebration() { celebrateTimers.forEach(clearTimeout); celebrateTimers = []; pendingWin = null; celebrating = false; if (FX.active()) FX.clear(); }
  function showWin(summary) {
    if (paused()) { pendingWin = summary; return; }
    pendingWin = null; celebrating = false;
    if (adBreakAllowed()) { startAdBreak(summary); return; }
    openWin(summary);
  }
  /* The ad break: a short notice, the full-screen ad (MainActivity.showAdBreak), then the win card. It comes before the
   * card, so "Next level" starts the next puzzle at once: AdMob recommends an interstitial between levels before the
   * break page and its Next button, and Google Play does not allow an ad that comes after a tap before the tap's action.
   * The notice keeps a tap meant for the board from landing on the ad. Only when the ad already loaded (breakReady). */
  var pendingBreak = null, breakTimer = 0, breakWatch = 0;
  function adBreakAllowed() {
    if (!APP || !adult() || !native.breakReady || pendingReward || pendingBreak || !cur || cur.daily) return false;
    if (cur.id < AD_MIN_LEVEL) return false;
    var now = Date.now();
    if (!meta.installedAt || now - meta.installedAt < AD_GRACE_MS) return false;
    if (now - meta.breaks.last < AD_GAP_MS) return false;
    return meta.breaks.wins >= AD_EVERY_WINS;
  }
  function startAdBreak(summary) {
    pendingBreak = { summary: summary, instance: cur.instance };
    A.pause(); FX.clear();
    openModal('adbreak', '<div class="ribbon teal">' + esc(tr('adBreak')) + '</div><p>' + esc(tr('adBreakBody')) + '</p>', false);
    breakTimer = setTimeout(function () {
      breakTimer = 0;
      if (!pendingBreak) return;
      if (!nat('showAdBreak', 'puzzle_end')) { endAdBreak(false); return; }
      breakWatch = setTimeout(function () { endAdBreak(false); }, AD_BREAK_WAIT_MS);
    }, AD_BREAK_NOTICE_MS);
  }
  function endAdBreak(shown) {
    if (!pendingBreak) return;
    var p = pendingBreak;
    pendingBreak = null; clearTimeout(breakTimer); clearTimeout(breakWatch); breakTimer = 0; breakWatch = 0;
    if (shown) { meta.breaks = { last: Date.now(), wins: 0, seen: Math.min(1000000, meta.breaks.seen + 1) }; flush(); }
    if (modalKind === 'adbreak') closeModal(true);
    if (!paused()) A.resume();
    if (cur && cur.instance === p.instance && cur.won && screen === 'game') openWin(p.summary);
  }
  function openWin(summary) {
    celebrating = false;
    var b = cur.board, par = Math.max(1, cur.level.par), ch = cur.daily ? null : M.chapterOf(cur.id);
    var stars = '<div class="stars">' + [0, 1, 2].map(function () { return starBig(false); }).join('') + '</div>';
    var row = '';
    if (cur.daily) {
      var p = cur.date.split('-').map(Number), prog = M.monthProgress(meta.daily, p[0], p[1] - 1);
      row = '<div class="reward-row">' + cupSVG(prog.tier || 'none') + '<div class="grow"><b>' + esc(tr('monthFlower', { m: dict().months[p[1] - 1] })) + '</b>' +
        '<div class="bar"><i style="width:' + Math.round(prog.done * 100 / prog.total) + '%"></i></div><small>' + esc(tr('daysDone', { n: prog.done, t: prog.total })) + '</small></div></div>';
    } else {
      var solved = camp().packs[ch.id], cl = M.clearings(solved), into = solved - cl * 10;
      row = cl >= 6 ? '<div class="reward-row">' + lanternSVG(true) + '<div class="grow"><b>' + esc(tr(ch.key)) + '</b><small>' + esc(tr('chapterDone')) + '</small></div></div>' :
        '<div class="reward-row">' + lanternSVG(false) + '<div class="grow"><b>' + esc(tr('clearingN', { n: cl + 1 })) + '</b><div class="bar"><i style="width:' + (into * 10) + '%"></i></div>' +
        '<small>' + esc(tr('nextClearing', { n: 10 - into })) + '</small></div></div>';
    }
    var next = cur.daily ? null : nextAfter(cur.id);
    var buttons = cur.daily ?
      '<button class="btn" data-act="win-daily">' + ICON.play + esc(tr('dailyCal')) + '</button><button class="btn ghost small" data-act="win-home">' + ICON.home + esc(tr('home')) + '</button>' :
      (next ? '<button class="btn" data-act="win-next">' + ICON.play + esc(tr('next')) + '</button>' : '') +
      '<div class="row2"><button class="btn ghost small" data-act="win-map">' + esc(tr('journeyBtn')) + '</button><button class="btn ghost small" data-act="win-replay">' + ICON.restart + esc(tr('replay')) + '</button></div>';
    if (winVideoAllowed(summary)) buttons += winVideoButton();
    openModal('win', '<div class="ribbon">' + esc(cur.daily ? tr('dailyWin') : tr('winTitle')) + '</div>' + stars +
      '<div class="result-line">' + esc(tr('turnsVsAim', { m: b.moves, a: par })) + '</div>' + (summary.best ? '<span class="new-best">' + esc(tr('newBest')) + '</span>' : '') +
      (summary.stars < 3 ? '<p class="fine">' + esc(tr('starsTip')) + '</p>' : '') + row + '<div class="stack">' + buttons + '</div>', false);
    winSummary = summary;
    var svgs = document.querySelectorAll('#modalCard .star');
    for (var k = 0; k < summary.stars; k++) {
      (function (k) {
        setTimeout(function () {
          if (modalKind !== 'win' || !svgs[k]) return;
          svgs[k].outerHTML = starBig(true);
          sfx('star' + (k + 1)); buzz('click');
          var s2 = document.querySelectorAll('#modalCard .star')[k];
          if (s2 && fxOn()) { var c = center(s2); FX.sparkle(c.x, c.y, { count: 10 + k * 4 }); }
        }, (reduced ? 60 : 380) + k * 380);
      }(k));
    }
    maybeReview();
  }
  var winSummary = null;
  function winVideosToday() { return meta.winVideos.day === todayKey() ? meta.winVideos.n : 0; }
  function winVideoAllowed(summary) {
    return !!summary && !summary.videoUsed && APP && adult() && native.adReady && !pendingReward && winVideosToday() < WIN_VIDEOS_PER_DAY;
  }
  function winVideoButton() { return '<button class="btn teal small" data-act="rw-bank">' + ICON.video + esc(tr('watchBank', { n: WIN_VIDEO_HINTS })) + '</button>'; }
  function giftDoubleButton() { return '<button class="btn teal small" data-act="gift-double">' + ICON.video + esc(tr('watchGift')) + '</button>'; }
  /* An ad often finishes loading after a dialog opened: add the optional video then, never above existing buttons. */
  function refreshVideoOffers() {
    if ($('modal').hidden || pendingReward || !APP || !adult() || !native.adReady) return;
    var card = $('modalCard'), stack = card.querySelector('.stack');
    if (!stack) return;
    if (modalKind === 'gift' && giftPending && !card.querySelector('[data-act="gift-double"]') && !card.querySelector('[data-act="gift-claim"][data-val]')) {
      stack.insertAdjacentHTML('beforeend', giftDoubleButton());
    } else if (modalKind === 'hint' && !card.querySelector('[data-act="rw-hint"]')) {
      var note = stack.querySelector('p'), btn = '<button class="btn" data-act="rw-hint">' + ICON.video + esc(tr('watchHint')) + '</button>';
      if (note) note.outerHTML = btn; else stack.insertAdjacentHTML('afterbegin', btn);
    } else if (modalKind === 'win' && cur && cur.won && winVideoAllowed(winSummary) && !card.querySelector('[data-act="rw-bank"]')) {
      stack.insertAdjacentHTML('beforeend', winVideoButton());
    }
  }
  function nextAfter(id) { return id >= 180 ? null : id + 1; }
  function afterWin(action) {
    winSummary = null;
    closeModal(true);
    runQueueOr(action);
  }
  /* The rating request, in adult mode only: once after five wins, and since 1.0.19 once more after a week with the game
   * and twenty wins. The first comes when the player has hardly met the game. Google decides whether its rating sheet shows. */
  var REVIEW_AGAIN_MS = 7 * 24 * 3600 * 1000, REVIEW_AGAIN_WINS = 20;
  function maybeReview() {
    if (!APP || !adult() || !has('requestReview')) return;
    if (!meta.reviewAsked) {
      if (meta.stats.wins < 5) return;
      meta.reviewAsked = true;
    } else {
      if (meta.reviewAgain || meta.stats.wins < REVIEW_AGAIN_WINS || !meta.installedAt || Date.now() - meta.installedAt < REVIEW_AGAIN_MS) return;
      meta.reviewAgain = true;
    }
    persist();
    setTimeout(function () { nat('requestReview'); }, 2600);
  }

  /* ================================================================ rewards: achievements, clearings, lights, gifts */
  var ACH = [
    ['first_light', 'light', function () { return [Math.max(meta.stats.wins, camp().solved + dailyCount()), 1]; }],
    ['first_flower', 'flower', function () { return [meta.stats.flowers, 1]; }],
    ['level_10', 'light', function () { return [camp().solved, 10]; }],
    ['daily_1', 'daily', function () { return [dailyCount(), 1]; }],
    ['stars_30', 'star', function () { return [totalStars(), 30]; }],
    ['clearing_1', 'flower', function () { return [maxClearings(), 1]; }],
    ['gift_7', 'streak', function () { return [meta.gift.best, 7]; }],
    ['level_30', 'light', function () { return [camp().solved, 30]; }],
    ['perfect_10', 'special', function () { return [camp().perfect, 10]; }],
    ['daily_7', 'daily', function () { return [dailyCount(), 7]; }],
    ['streak_7', 'streak', function () { return [M.bestStreak(meta.daily), 7]; }],
    ['no_hint_20', 'special', function () { return [meta.stats.noHint, 20]; }],
    ['stars_90', 'star', function () { return [totalStars(), 90]; }],
    ['turns_1000', 'special', function () { return [meta.stats.turns, 1000]; }],
    ['level_60', 'light', function () { return [camp().packs.free, 60]; }],
    ['clearing_6', 'flower', function () { return [maxClearings(), 6]; }],
    ['daily_30', 'daily', function () { return [dailyCount(), 30]; }],
    ['stars_180', 'star', function () { return [totalStars(), 180]; }],
    ['trophy_gold', 'daily', function () { return [Object.keys(meta.trophies).some(function (k) { return meta.trophies[k] === 'gold'; }) ? 1 : 0, 1]; }]
  ];
  function maxClearings() { var s = camp(); return Math.max(M.clearings(s.packs.free), M.clearings(s.packs.aurora), M.clearings(s.packs.solstice)); }
  function unclaimedCount() { return ACH.filter(function (a) { return meta.ach[a[0]] && !meta.achClaimed[a[0]]; }).length; }
  function checkAch() {
    var fresh = [];
    ACH.forEach(function (a) { var p = a[2](); if (!meta.ach[a[0]] && p[0] >= p[1]) { meta.ach[a[0]] = Date.now(); fresh.push(a[0]); } });
    if (fresh.length) { persist(); fresh.forEach(function (k) { noticeQueue.push(k); }); if (!noticeBusy) setTimeout(nextNotice, 900); }
    return fresh.length > 0;
  }
  var noticeQueue = [], noticeBusy = false;
  function nextNotice() {
    if (!noticeQueue.length) { noticeBusy = false; return; }
    noticeBusy = true;
    var keys = noticeQueue.splice(0, noticeQueue.length > 2 ? noticeQueue.length : 1), d = dict(), el = $('notice');
    var title = (d.achTitle[keys[0]] || keys[0]) + (keys.length > 1 ? '  +' + (keys.length - 1) : '');
    var kind = (ACH.filter(function (a) { return a[0] === keys[0]; })[0] || [0, 'special'])[1];
    el.innerHTML = medalSVG(kind, true) + '<div><small>' + esc(tr('achUnlocked')) + '</small><b>' + esc(title) + '</b></div>';
    if (!paused()) sfx('achieve', { gain: 0.75 });
    el.classList.add('on');
    setTimeout(function () { el.classList.remove('on'); setTimeout(nextNotice, 500); }, 2700);
    if (screen === 'home') renderHome();
  }
  function claimAch(key, btn) {
    if (!meta.ach[key] || meta.achClaimed[key]) return;
    meta.achClaimed[key] = true; grant(1);
    var amount = adult() ? 1 : M.rewardAmount(1, false);
    sfx('coin'); buzz('click');
    if (btn && fxOn()) { var c = center(btn); FX.sparkle(c.x, c.y, { count: 14 }); FX.floatText(c.x, c.y - 10 * K, unitText(amount)); }
    var ex = []; checkLights(ex); checkAch(); queueExtras(ex);
    renderTrophies('ach');
    if (ex.length) runQueue();
  }
  function claimAll(btn) {
    var n = 0;
    ACH.forEach(function (a) { if (meta.ach[a[0]] && !meta.achClaimed[a[0]]) { meta.achClaimed[a[0]] = true; n++; } });
    if (!n) return;
    grant(n); sfx('coin'); sfx('gift', { delay: 0.1 }); buzz('success');
    if (btn && fxOn()) { var c = center(btn); FX.burst(c.x, c.y, { count: 30, colors: lightColors(), speed: 380, size: 5, glow: true }); }
    var ex = []; checkLights(ex); checkAch(); queueExtras(ex);
    renderTrophies('ach');
    if (ex.length) runQueue();
  }

  /* Reward modals queued after a win, a gift or a claim. */
  function queueExtras(extras) {
    (extras || []).forEach(function (x) {
      queueModal(function () {
        var html;
        if (x.type === 'clearing') {
          html = '<div class="ribbon teal">' + esc(tr('clearingN', { n: x.n })) + '</div><div class="big-art">' + lanternSVG(true).replace('class="lantern on"', 'class="lantern on" style="width:120px;height:120px"') + '</div>' +
            '<h2 id="modalTitle">' + esc(tr('clearingLit')) + '</h2><div class="prize">' + rewardIcon() + '<span>' + esc(unitText(x.amount)) + '</span></div>' +
            '<div class="stack"><button class="btn" data-act="close">' + esc(tr('gotIt')) + '</button></div>';
          sfx('achieve'); if (fxOn()) FX.rain({ count: 50, colors: lightColors() });
        } else if (x.type === 'chapter') {
          var ch = M.CHAPTERS.filter(function (c) { return c.id === x.pack; })[0], nxt = M.CHAPTERS[ch.number] || null;
          var go = nxt ? '<button class="btn" data-act="map-chapter" data-val="' + nxt.id + '">' + esc(tr(nxt.key)) + '</button>' : '';
          html = '<div class="ribbon">' + esc(tr('chapterDone')) + '</div>' + cupSVG('gold', 'big-art') + '<h2 id="modalTitle">' + esc(tr(ch.key)) + '</h2>' +
            '<div class="prize">' + rewardIcon() + '<span>' + esc(unitText(x.amount)) + '</span></div><div class="stack">' + go + '<button class="btn ' + (go ? 'ghost small' : '') + '" data-act="close">' + esc(tr('gotIt')) + '</button></div>';
          sfx('achieve'); A.duck(0.3, 2.5); if (fxOn()) FX.rain({ count: 90, colors: lightColors() });
        } else if (x.type === 'trophy') {
          var p = x.month.split('-').map(Number);
          html = '<div class="ribbon teal">' + esc(tr('trophyEarned')) + '</div>' + cupSVG(x.tier, 'big-art') + '<h2 id="modalTitle">' + esc(tr('monthFlower', { m: dict().months[p[1] - 1] })) + ' · ' + esc(tr(x.tier)) + '</h2>' +
            '<div class="prize">' + rewardIcon() + '<span>' + esc(unitText(x.amount)) + '</span></div><div class="stack"><button class="btn" data-act="close">' + esc(tr('gotIt')) + '</button></div>';
          sfx('achieve'); if (fxOn()) FX.confetti({ count: 70, colors: lightColors() });
        } else if (x.type === 'light') {
          var l = M.lightById(x.id);
          html = '<div class="ribbon">' + esc(tr('lightUnlocked', { name: tr('light_' + l.id) })) + '</div><div class="swatches" style="grid-template-columns:1fr;justify-items:center">' +
            '<div class="swatch" style="width:160px">' + lightSample(l) + '<span>' + esc(tr('light_' + l.id)) + '</span></div></div>' +
            '<div class="stack"><button class="btn" data-act="use-light" data-val="' + l.id + '">' + esc(tr('useLight')) + '</button><button class="btn ghost small" data-act="close">' + esc(tr('notNow')) + '</button></div>';
          sfx('gift'); if (fxOn()) FX.sparkle(innerWidth / 2, innerHeight * 0.4, { count: 24, colors: [l.core, l.mid, l.glow] });
        }
        if (html) openModal('reward', html, true);
        else runQueue();
      });
    });
  }
  var giftPending = null;
  function maybeGift() {
    if (screen !== 'home' || !$('modal').hidden || !meta.tutorialDone || !nativeLoaded || !native.ageBand || pendingReward || modalQueue.length) return;
    var today = todayKey();
    if (meta.gift.last && today <= meta.gift.last) return;
    var day = M.nextGiftStreak(meta.gift, today), units = M.giftFor(day), cyc = ((day - 1) % 7) + 1, days = '';
    for (var d = 1; d <= 7; d++) {
      days += '<div class="gift-day' + (d < cyc ? ' past' : d === cyc ? ' now' : '') + '">' + rewardIcon() + '<span>' + (adult() ? '×' : PLUS) + M.rewardAmount(M.giftFor(d), adult()) + '</span><span>' + esc(tr('dayN', { n: d })) + '</span></div>';
    }
    giftPending = { day: day, units: units, date: today };
    var dbl = APP && adult() && native.adReady;
    openModal('gift', '<div class="ribbon">' + esc(tr('giftTitle')) + '</div><div class="gift-box" id="giftBox" data-act="gift-claim">' + giftSVG() + '</div>' +
      '<div class="gift-days">' + days + '</div><p>' + esc(tr('giftBody')) + '</p>' +
      '<div class="stack"><button class="btn" data-act="gift-claim">' + esc(tr('claim')) + ' ' + esc(unitText(M.rewardAmount(units, adult()))) + '</button>' +
      (dbl ? giftDoubleButton() : '') + '</div>', false);
    sfx('popup');
  }
  /* leave (1.0.18, Back in the gift window): the gift is collected the same way, and when the box has opened the window
   * closes by itself with a line that says what was collected, instead of showing the card with "Got it". */
  function claimGift(mult, leave) {
    var gp = giftPending; if (!gp || (meta.gift.last && gp.date <= meta.gift.last)) return;
    giftPending = null;
    var units = gp.units * (mult || 1), amount = adult() ? units : M.rewardAmount(units, false);
    meta.gift = { last: gp.date, streak: gp.day, best: Math.max(meta.gift.best || 0, gp.day) };
    grant(units);
    var box = $('giftBox'); if (box) box.classList.add('open');
    sfx('gift'); buzz('success');
    if (fxOn()) { var c = box ? center(box) : { x: innerWidth / 2, y: innerHeight / 2 }; FX.burst(c.x, c.y, { count: 40, colors: lightColors().concat(['#9BF0C8', '#FFB3D6']), speed: 420, size: 5, life: 1.2, glow: true }); FX.sparkle(c.x, c.y, { count: 16 }); }
    setTimeout(function () {
      if (modalKind !== 'gift') return;
      if (leave) { closeModal(); toast(unitText(amount)); }
      else {
        $('modalCard').innerHTML = '<div class="ribbon">' + esc(tr('giftTitle')) + '</div><div class="prize" style="font-size:2.1em">' + rewardIcon() + '<span>' + esc(unitText(amount)) + '</span></div>' +
          '<p>' + esc(tr('streakDays', { n: gp.day })) + '</p><div class="stack"><button class="btn" data-act="close">' + esc(tr('gotIt')) + '</button></div>';
        modalDismiss = true;
      }
      sfx('coin');
      var ex = []; checkLights(ex); checkAch(); queueExtras(ex);
      renderHome(); pulseChip(adult() ? 'hintChip' : 'starChip');
      persist();
    }, reduced ? 50 : 520);
  }
  function pulseChip(id) { var el = $(id); if (!el) return; el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse'); }

  /* ================================================================ daily calendar */
  var calSel = null, calDay = null;
  function openDaily() {
    if (pendingReward) return;
    afterQueue = null;
    closeModal(true); endTutorial(); cancelCelebration();
    var today = todayKey();
    if (calDay !== today) { calDay = today; calSel = today; }
    setScene(dailyScene(today));
    renderDaily(); showScreen('daily');
  }
  function renderDaily() {
    var d = dict(), selected = M.parseKey(calSel), y = selected.getFullYear(), m = selected.getMonth();
    var first = new Date(y, m, 1).getDay(), total = M.daysInMonth(y, m), today = todayKey();
    var prog = M.monthProgress(meta.daily, y, m);
    var nextTier = prog.tier === 'gold' ? null : prog.done < 7 ? ['bronze', 7] : prog.done < 15 ? ['silver', 15] : ['gold', total];
    var cells = d.weekdays.map(function (w) { return '<div class="wd">' + esc(w) + '</div>'; }).join('');
    for (var e = 0; e < first; e++) cells += '<div class="day empty"></div>';
    for (var day = 1; day <= total; day++) {
      var key = y + '-' + M.pad2(m + 1) + '-' + M.pad2(day), future = key > today, early = key < FIRST_DAILY, done = !!meta.daily[key];
      cells += '<button class="day' + (done ? ' done' : '') + (key === today ? ' today' : '') + (future || early ? ' future' : '') + (key === calSel ? ' selected' : '') + '" data-act="cal-day" data-val="' + key + '"' +
        (future || early ? ' disabled' : '') + ' aria-label="' + esc(fmtDate(key)) + '">' + (done ? ICON.cal + '<span>' + day + '</span>' : day) + '</button>';
    }
    var prevOk = new Date(y, m, 1) > M.parseKey(FIRST_DAILY), now = new Date(), nextOk = y < now.getFullYear() || (y === now.getFullYear() && m < now.getMonth());
    var selDone = !!meta.daily[calSel];
    $('daily').innerHTML = '<div class="wrap"><div class="topbar"><button class="icon-btn" data-act="home" aria-label="' + esc(tr('back')) + '"><span class="flip-rtl">' + ICON.back + '</span></button>' +
      '<div class="page-title">' + esc(tr('daily')) + '</div><span class="chip">' + ICON.cal.replace('<svg', '<svg width="25" height="25"') + '<b>' + M.dailyStreak(meta.daily, today) + '</b></span></div>' +
      '<div class="card" style="margin-top:6px"><div class="trophy-hero">' + cupSVG(prog.tier || 'none') + '<div class="grow"><h2>' + esc(tr('monthFlower', { m: d.months[m] })) + '</h2>' +
      '<div class="bar"><i style="width:' + Math.round(prog.done * 100 / total) + '%"></i></div><p>' + esc(tr('daysDone', { n: prog.done, t: total })) +
      (nextTier ? ' · ' + esc(tr('tierNext', { n: nextTier[1] - prog.done, tier: tr(nextTier[0]) })) : ' · ' + esc(tr('monthComplete'))) + '</p></div></div>' +
      '<div class="month-nav"><button class="icon-btn" data-act="cal-prev" ' + (prevOk ? '' : 'disabled') + ' aria-label="' + esc(tr('back')) + '"><span class="flip-rtl">' + ICON.back + '</span></button><b>' + esc(d.months[m] + ' ' + y) + '</b>' +
      '<button class="icon-btn" data-act="cal-next" ' + (nextOk ? '' : 'disabled') + ' aria-label="' + esc(tr('nextTip')) + '"><span class="flip-rtl">' + ICON.fwd + '</span></button></div>' +
      '<div class="cal">' + cells + '</div>' +
      '<div class="daily-cta"><button class="btn' + (selDone ? ' teal' : '') + '" data-act="daily-play">' + ICON.play + esc(tr(selDone ? 'dailyReplay' : 'dailyPlay', { d: fmtDate(calSel) })) + '</button></div></div></div>';
  }

  /* ================================================================ trophies & collection */
  var trophyTab = 'ach';
  function openTrophies(tab) {
    if (pendingReward) return;
    afterQueue = null;
    closeModal(true); endTutorial(); cancelCelebration();
    renderTrophies(tab || 'ach'); showScreen('trophies');
  }
  function renderTrophies(tab) {
    trophyTab = tab || trophyTab;
    var d = dict(), body = '';
    if (trophyTab === 'ach') {
      var unclaimed = unclaimedCount();
      body = (unclaimed > 1 ? '<button class="btn collect-all" data-act="claim-all">' + rewardIcon() + esc(tr('collect')) + ' · ' + esc(unitText(adult() ? unclaimed : M.rewardAmount(unclaimed, false))) + '</button>' : '') +
        ACH.map(function (a) {
          var on = !!meta.ach[a[0]], claimed = !!meta.achClaimed[a[0]], pr = a[2](), pct = Math.min(100, Math.round(Math.min(pr[0], pr[1]) * 100 / pr[1]));
          var right = on ? (claimed ? '<span class="done-tag">' + ICON.check + '</span>' :
            '<button class="btn claim" data-act="claim" data-val="' + a[0] + '">' + esc(unitText(adult() ? 1 : M.rewardAmount(1, false))) + '</button>') : '';
          return '<div class="card ach' + (on ? '' : ' locked') + '">' + medalSVG(a[1], on) + '<div class="grow"><b>' + esc(d.achTitle[a[0]] || a[0]) + '</b><small>' + esc(d.achDesc[a[0]] || '') + '</small>' +
            (on ? '' : '<div class="bar"><i style="width:' + pct + '%"></i></div>') + '</div>' + right + '</div>';
        }).join('');
    } else if (trophyTab === 'collection') {
      var stars = totalStars();
      body = '<div class="section-title">' + esc(tr('lightColors')) + '<small>' + ICON.star.replace('<svg', '<svg width="14" height="14" style="display:inline;vertical-align:-2px"') + ' ' + num(stars) + '</small></div><div class="swatches">' +
        M.LIGHTS.map(function (l) {
          var locked = stars < l.stars, sel = meta.settings.light === l.id;
          return '<button class="swatch' + (locked ? ' locked' : '') + '" data-act="' + (locked ? 'light-locked' : 'use-light') + '" data-val="' + l.id + '" aria-pressed="' + sel + '">' +
            (locked ? '<span class="lock">' + ICON.lock + '</span>' : '') + lightSample(l) + '<span>' + esc(tr('light_' + l.id)) + '</span>' +
            (locked ? '<small>' + esc(tr('starsNeeded', { n: l.stars })) + '</small>' : sel ? '<small>' + esc(tr('inUse')) + '</small>' : '') + '</button>';
        }).join('') + '</div>' +
        '<div class="section-title">' + esc(tr('themes')) + '</div><div class="swatches">' + paletteButtons() + '</div>' +
        '<div class="section-title">' + esc(tr('clearingsTitle')) + '</div>' + M.CHAPTERS.map(function (c) {
          var cl = M.clearings(camp().packs[c.id]), l = ''; for (var k = 0; k < 6; k++) l += lanternSVG(k < cl);
          return '<div class="card clear-row"><b>' + esc(tr(c.key)) + '</b><div class="clearings">' + l + '</div></div>';
        }).join('') +
        '<div class="section-title">' + esc(tr('monthlyBlooms')) + '</div><div class="trophy-grid">' + (function () {
          var months = Object.keys(meta.trophies).sort().reverse();
          if (!months.length) return '<div class="card trophy none">' + cupSVG('none') + '<span>' + esc(tr('daily')) + '</span></div>';
          return months.map(function (mk) { var p = mk.split('-').map(Number); return '<div class="card trophy">' + cupSVG(meta.trophies[mk]) + '<span>' + esc(d.monthsShort[p[1] - 1] + ' ' + p[0]) + '</span><span style="color:var(--ink-soft)">' + esc(tr(meta.trophies[mk])) + '</span></div>'; }).join('');
        }()) + '</div>';
    } else {
      var s = camp();
      var items = [[num(s.solved), tr('boardsDone')], [num(totalStars()), tr('starsTotal')], [num(s.perfect), tr('perfect')], [num(dailyCount()), tr('dailies')],
        [num(M.bestStreak(meta.daily)), tr('bestStreak')], [num(meta.stats.turns), tr('turnsTotal')], [num(meta.stats.flowers), tr('flowersLit')], [num(meta.gift.best), tr('giftBest')]];
      body = '<div class="stat-grid">' + items.map(function (it) { return '<div class="card stat"><b>' + esc(it[0]) + '</b><span>' + esc(it[1]) + '</span></div>'; }).join('') + '</div>';
    }
    $('trophies').innerHTML = '<div class="wrap"><div class="topbar"><button class="icon-btn" data-act="home" aria-label="' + esc(tr('back')) + '"><span class="flip-rtl">' + ICON.back + '</span></button>' +
      '<div class="page-title">' + esc(tr('trophies')) + '</div><span class="chip">' + (adult() ? ICON.hint + '<b>' + num(meta.wallet.hints) : ICON.star + '<b>' + num(totalStars())) + '</b></span></div>' +
      '<div class="tabs" role="tablist">' + [['ach', 'achievements'], ['collection', 'collection'], ['stats', 'stats']].map(function (t) {
        return '<button class="tab" role="tab" data-act="tab" data-val="' + t[0] + '" aria-selected="' + (trophyTab === t[0]) + '">' + esc(tr(t[1])) + '</button>';
      }).join('') + '</div><div class="scroll">' + body + '</div></div>';
  }
  var PAL_SW = { forest: ['#0A2230', '#1B4B4A', '#FFCB52'], aurora: ['#111947', '#2B3F7C', '#7CF5D4'], dusk: ['#2A1140', '#6D2C5E', '#FF9CC8'], sand: ['#2C1B22', '#7B4830', '#FFC58A'] };
  function paletteButtons() {
    return M.PALETTES.map(function (id) {
      var sel = save.theme === id, sw = PAL_SW[id];
      return '<button class="swatch" data-act="set-palette" data-val="' + id + '" aria-pressed="' + sel + '">' +
        '<span class="pal"><i style="background:' + sw[0] + '"></i><i style="background:' + sw[1] + '"></i><i style="background:' + sw[2] + '"></i></span>' +
        '<span>' + esc(tr(id + 'Theme')) + '</span>' + (sel ? '<small>' + esc(tr('inUse')) + '</small>' : '') + '</button>';
    }).join('');
  }

  /* ================================================================ modals */
  var modalKind = '', modalDismiss = false, modalQueue = [], afterQueue = null;
  document.addEventListener('keydown', function (e) { if (e.key === 'Tab' || e.key.indexOf('Arrow') === 0) rootEl.classList.add('kb'); }, true);
  document.addEventListener('pointerdown', function () { rootEl.classList.remove('kb'); }, true);
  function openModal(kind, html, dismissable) {
    modalKind = kind; modalDismiss = !!dismissable;
    var card = $('modalCard');
    card.innerHTML = (dismissable ? '<button class="modal-x" data-act="close" aria-label="' + esc(tr('close')) + '">' + ICON.close + '</button>' : '') + html;
    if (!card.querySelector('#modalTitle')) { var h = card.querySelector('h2,.ribbon'); if (h) h.id = 'modalTitle'; }
    $('modal').hidden = false;
    card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
    try { $('app').inert = true; } catch (e) { /* inert unsupported */ }
    if (rootEl.classList.contains('kb')) { var f = card.querySelector('.btn:not(:disabled)') || card.querySelector('button:not(:disabled)'); if (f) f.focus({ preventScroll: true }); }
    else { card.setAttribute('tabindex', '-1'); card.focus({ preventScroll: true }); }
    if (['win', 'gift', 'reward', 'loading'].indexOf(kind) < 0) sfx('popup', { gain: 0.8 });
    updateBanner();
  }
  function closeModal(silent) {
    if ($('modal').hidden) return;
    var wasHow = modalKind === 'howto';
    $('modal').hidden = true; $('modalCard').innerHTML = ''; modalKind = ''; modalDismiss = false;
    try { $('app').inert = !!pendingReward; } catch (e) { /* inert unsupported */ }
    if (wasHow && !silent) afterHowTo();
    if (!silent) setTimeout(runQueue, 240);
    updateBanner();
  }
  function queueModal(fn) { modalQueue.push(fn); }
  function runQueue(force) {
    if (!$('modal').hidden || pendingReward || celebrating) return;
    if (!force && screen === 'game' && cur && !cur.won) return;
    if (modalQueue.length) { modalQueue.shift()(); return; }
    if (afterQueue) { var f = afterQueue; afterQueue = null; f(); }
  }
  function runQueueOr(fn) { if (modalQueue.length) { afterQueue = fn; runQueue(); } else fn(); }
  /* 1.0.18 (the user's report, 15/11/2026): Back answers in the windows that have no X as well. The level-complete
   * card: Back leaves like its own button, to the journey map (after a daily puzzle, to the calendar). The daily gift:
   * Back collects what the window's button would give (also a gift doubled by a video) and the window then closes by
   * itself, so a gift is never lost and never waits; once the gift is collected the window is dismissed like any
   * other. The restart notice and the ad break notice stay: the app closes or the ad opens a moment later. */
  function pressIn(sel) { var b = $('modalCard').querySelector(sel); if (!b || b.disabled) return false; b.click(); return true; }
  function backInWindow() {
    if (modalKind === 'win') { if (!pressIn('.btn[data-act="win-map"]')) pressIn('.btn[data-act="win-daily"]'); return; }
    if (modalKind === 'gift' && giftPending) {
      var b = $('modalCard').querySelector('.btn[data-act="gift-claim"]');
      claimGift((b && Number(b.getAttribute('data-val'))) || 1, true);
    }
  }

  function openHintOffer() {
    var b = '';
    if (APP && adult() && native.adReady) b += '<button class="btn" data-act="rw-hint">' + ICON.video + esc(tr('watchHint')) + '</button>';
    else b += '<p>' + esc(tr('adNotReady')) + '</p>';
    b += '<button class="btn ghost small" data-act="close">' + esc(tr('notNow')) + '</button>';
    openModal('hint', '<div class="ribbon teal">' + esc(tr('hintOffer')) + '</div><div class="prize">' + ICON.hint + '</div><p>' + esc(tr('noHints')) + ' ' + esc(tr('hintOfferBody')) + '</p><div class="stack">' + b + '</div>', true);
  }
  /* 1.0.14 (the testers' report on Tens & Twins, 30/10/2026): Back on the home screen asks before leaving the app.
   * Back again, or "Keep playing", closes the question; "Exit" leaves like Back did before (like the Home button). */
  function openExit() {
    openModal('exit', '<h2 id="modalTitle">' + esc(tr('exitTitle')) + '</h2><p>' + esc(tr('exitBody')) + '</p><div class="stack">' +
      '<button class="btn" data-act="close">' + ICON.play + esc(tr('exitStay')) + '</button>' +
      '<button class="btn ghost small" data-act="exit-game">' + esc(tr('exitLeave')) + '</button></div>', true);
  }
  function openPause() {
    if (!cur || pendingReward) return;
    openModal('pause', '<h2>' + esc(tr('paused')) + '</h2><p>' + esc(gameTitle()) + '</p><div class="stack">' +
      '<button class="btn" data-act="close">' + ICON.play + esc(tr('resume')) + '</button>' +
      '<button class="btn teal small" data-act="restart">' + ICON.restart + esc(tr('restart')) + '</button>' +
      '<div class="row2"><button class="btn ghost small" data-act="settings">' + esc(tr('settings')) + '</button>' +
      '<button class="btn ghost small" data-act="' + (cur.daily ? 'daily' : 'map') + '">' + esc(cur.daily ? tr('daily') : tr('journey')) + '</button></div>' +
      '<button class="link" data-act="home">' + esc(tr('home')) + '</button></div>', true);
  }
  function openReset() {
    if (!cur || cur.won || pendingReward || !cur.board.moves) return;
    openModal('reset', '<h2>' + esc(tr('resetTitle')) + '</h2><p>' + esc(adult() ? tr('resetBody') : tr('resetMinor')) + '</p><div class="stack">' +
      '<button class="btn" data-act="confirm-reset">' + ICON.restart + esc(tr('confirmReset')) + '</button><button class="btn ghost small" data-act="close">' + esc(tr('keepGoing')) + '</button></div>', true);
  }
  function openSettings(focusSel) {
    var s = meta.settings, keep = modalKind === 'settings' ? $('modalCard').scrollTop : 0;
    function toggle(key, label) {
      return '<button class="switch" role="switch" data-act="toggle" data-val="' + key + '" aria-checked="' + (!!s[key]) + '" aria-label="' + esc(label) + '"></button>';
    }
    function slider(key, label) {
      return '<div class="slider"><input type="range" min="0" max="100" step="5" value="' + s[key] + '" data-slider="' + key + '" aria-label="' + esc(label) + '"><output>' + s[key] + '%</output></div>';
    }
    var stars = totalStars();
    var lights = '<div class="swatches">' + M.LIGHTS.map(function (l) {
      var locked = stars < l.stars;
      return '<button class="swatch' + (locked ? ' locked' : '') + '" data-act="' + (locked ? 'light-locked' : 'use-light') + '" data-val="' + l.id + '" aria-pressed="' + (s.light === l.id) + '">' +
        (locked ? '<span class="lock">' + ICON.lock + '</span>' : '') + lightSample(l) + '<span>' + esc(tr('light_' + l.id)) + '</span>' + (locked ? '<small>' + esc(tr('starsNeeded', { n: l.stars })) + '</small>' : '') + '</button>';
    }).join('') + '</div>';
    var palettes = '<div class="setting col"><div class="lab">' + esc(tr('themes')) + '</div><div class="swatches" style="margin-top:8px">' + paletteButtons() + '</div></div>';
    var legal = '<div class="setting col">' + (adult() && native.privacyRequired ? '<button class="btn ghost small" data-act="privacy-options">' + esc(tr('privacyChoices')) + '</button>' : '') +
      '<button class="link" data-act="privacy-policy">' + esc(tr('privacy')) + '</button><button class="link" data-act="change-age">' + esc(tr('ageSetting')) + '</button>' +
      '<button class="link" data-act="support">' + esc(tr('support')) + '</button><button class="link" data-act="about">' + esc(tr('about')) + '</button>' +
      '<small style="text-align:center">' + esc(tr('version', { v: native.version || VERSION })) + ' · ' + esc(tr('studio')) + '</small></div>';
    var html = '<h2 id="modalTitle">' + esc(tr('settings')) + '</h2>' +
      '<div class="setting col"><div class="hrow"><div class="lab">' + esc(tr('music')) + '</div>' + toggle('music', tr('music')) + '</div>' + slider('musicVolume', tr('music')) + '</div>' +
      '<div class="setting col"><div class="hrow"><div class="lab">' + esc(tr('sound')) + '</div>' + toggle('sound', tr('sound')) + '</div>' + slider('volume', tr('sound')) + '</div>' +
      '<div class="setting"><div class="lab">' + esc(tr('haptics')) + '</div>' + toggle('haptics', tr('haptics')) + '</div>' +
      '<div class="setting col"><div class="lab">' + esc(tr('language')) + '</div><div class="seg"><button data-act="lang" data-val="en" lang="en" aria-pressed="' + (save.language === 'en') + '">English</button>' +
      '<button data-act="lang" data-val="he" lang="he" aria-pressed="' + (save.language === 'he') + '">עברית</button></div></div>' +
      '<div class="setting col"><div class="lab">' + esc(tr('lightColors')) + '</div>' + lights + '</div>' + palettes +
      '<div class="setting col"><button class="btn ghost small" data-act="howto">' + esc(tr('replayTutorial')) + '</button>' + feedbackButton() + '</div>' + spreadButtons() + legal;
    openModal('settings', html, true);
    $('modalCard').scrollTop = keep;
    if (focusSel) { var el = $('modalCard').querySelector(focusSel); if (el && rootEl.classList.contains('kb')) el.focus({ preventScroll: true }); }
  }
  function openInfo(kind) {
    openModal(kind, '<h2 id="modalTitle">' + esc(tr(kind)) + '</h2><p>' + esc(tr(kind + 'Body')) + '</p><div class="stack"><button class="btn ghost small" data-act="close">' + esc(tr('close')) + '</button></div>', true);
  }
  /* 1.0.12: "Send feedback" opens the email app, addressed to the studio, with the game and its version in the
   * subject and nothing else about the player. In the app the native side opens it (the WebView opens no links);
   * without an email app it shows the studio's address instead. A browser gets a mailto link. */
  var FEEDBACK_EMAIL = 'fisgastudioapps@gmail.com';
  function feedbackMail() { return { subject: tr('feedbackSubject', { v: native.version || VERSION }), body: tr('feedbackBody') }; }
  function feedbackButton() {
    var label = ICON.mail + esc(tr('sendFeedback'));
    if (APP) return '<button class="btn ghost small" style="margin-top:10px" data-act="feedback">' + label + '</button>';
    var m = feedbackMail();
    return '<a class="btn ghost small" style="margin-top:10px;text-decoration:none" data-act="feedback-web" href="mailto:' + FEEDBACK_EMAIL +
      '?subject=' + encodeURIComponent(m.subject) + '&amp;body=' + encodeURIComponent(m.body) + '">' + label + '</a>';
  }
  function sendFeedback() {
    var m = feedbackMail();
    if (!nat('sendFeedback', m.subject, m.body)) openInfo('support');
  }
  /* 1.0.13 (the testers' report, 28/10/2026): "Rate the game" opens its page on Google Play and "Share the game"
   * shares a short text with that link. Only in adult mode, like the review request and the ads: both leave the game.
   * The native side checks the age group again. */
  var STORE_URL = 'https://play.google.com/store/apps/details?id=com.fisgastudio.prismgrove';
  /* 1.0.19: the shared link carries a referrer that tells an install that came from a share. */
  var SHARE_URL = STORE_URL + '&referrer=utm_source%3Dshare';
  function spreadButtons() {
    if (!adult()) return '';
    return '<div class="setting col"><div class="lab">' + esc(tr('likeGame')) + '</div>' +
      '<button class="btn small" style="margin-top:8px" data-act="rate-app">' + ICON.star + esc(tr('rateApp')) + '</button>' +
      '<button class="btn ghost small" style="margin-top:8px" data-act="share-app">' + ICON.share + esc(tr('shareApp')) + '</button></div>';
  }
  /* The browser version: its home screen has a visible link to the app on Google Play, with a referrer that tells an
   * install that came from it. Adult mode only, like the two buttons above, and never inside the app. */
  function storeLink() {
    if (APP || !adult()) return '';
    return '<a class="btn ghost small store-link" target="_blank" rel="noopener" href="' + STORE_URL +
      '&amp;referrer=utm_source%3Dbrowser_game">' + esc(tr('getApp')) + '</a>';
  }
  function rateApp() {
    if (!adult()) return;
    if (APP) { nat('rateApp'); return; }
    try { window.open(STORE_URL, '_blank', 'noopener,noreferrer'); } catch (e) { /* a blocked pop-up */ }
  }
  function shareApp() {
    if (!adult()) return;
    var text = tr('shareAppText', { url: SHARE_URL });
    if (APP) { nat('shareApp', text); return; }
    if (navigator.share) { navigator.share({ text: text }).catch(function () {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast(tr('copied')); }, function () { toast(text, 5000); });
    else toast(text, 5000);
  }
  /* 1.0.12: the "?" button in a puzzle shows How to play; a lesson in progress waits under it and comes back after it. */
  function openHelp() {
    if (screen !== 'game' || !cur || cur.won || !$('modal').hidden || pendingReward) return;
    hideCoach();
    openHowTo(0);
  }
  function afterHowTo() {
    setTimeout(function () {
      if (screen !== 'game' || !cur || cur.won || !$('modal').hidden || pendingReward) return;
      if (tut) tutAfterMove(); else startTutorial();
    }, 300);
  }
  var howStep = 0;
  function miniBoard(size, masks, rots, lit, targets) {
    var lv = { size: size, source: 0, targets: targets, baseMasks: masks }, html = '';
    for (var i = 0; i < size * size; i++) html += '<div class="tile' + (lit[i] ? ' lit' : '') + '">' + tileInner(lv, i, rots[i]) + '</div>';
    return '<div class="board" style="--n:' + size + ';--t:62px">' + html + '</div>';
  }
  function openHowTo(step) {
    howStep = step || 0;
    var demos = [
      miniBoard(2, [2, 12, 1, 1], [0, 1, 0, 0], [1, 0, 0, 0], [3]),
      miniBoard(2, [2, 12, 1, 1], [0, 0, 0, 0], [1, 1, 0, 0], [3]),
      miniBoard(2, [6, 12, 1, 1], [0, 0, 0, 0], [1, 1, 1, 1], [2, 3])
    ];
    var titles = ['howTitle1', 'howTitle2', 'howTitle3'], bodies = ['howBody1', 'howBody2', 'howBody3'], last = howStep === 2;
    var dots = '<div class="how-dots">' + titles.map(function (_, k) { return '<i' + (k === howStep ? ' class="on"' : '') + '></i>'; }).join('') + '</div>';
    openModal('howto', '<h2 id="modalTitle">' + esc(tr(titles[howStep])) + '</h2><div class="how-demo">' + demos[howStep] + '</div><p>' + esc(tr(bodies[howStep])) + '</p>' + dots +
      '<div class="stack"><button class="btn" data-act="' + (last ? 'close' : 'how-next') + '">' + esc(last ? tr('gotIt') : tr('nextTip')) + '</button></div>', true);
  }
  function openAge(change) {
    var closable = !!change && !!native.ageBand;
    var html = '<div class="lang-row"><button data-act="lang" data-val="en" lang="en" aria-pressed="' + (save.language === 'en') + '">English</button><button data-act="lang" data-val="he" lang="he" aria-pressed="' + (save.language === 'he') + '">עברית</button></div>' +
      emblemSVG().replace('class="emblem"', 'class="emblem" style="width:84px;height:84px;margin:0 auto"') +
      '<h2 id="modalTitle">' + esc(tr(change ? 'ageChangeTitle' : 'ageTitle')) + '</h2><p>' + esc(tr('ageBody')) + '</p><div class="age-choices">' +
      BAND.map(function (b) { return '<button class="age-choice" data-act="age" data-val="' + b + '"' + (native.ageBand === b ? ' aria-pressed="true"' : '') + '><span>' + esc(tr(b)) + '</span><span class="flip-rtl">' + ICON.fwd + '</span></button>'; }).join('') +
      '</div><p class="fine">' + esc(tr('ageDisclosure')) + '</p>';
    openModal(change ? 'change-age' : 'age', html, closable);
  }
  function openLoading() {
    openModal('loading', '<div class="spinner">' + emblemSVG() + '</div><h2 id="modalTitle">' + esc(tr('waitNative')) + '</h2>', false);
  }
  function setAge(band) {
    if (BAND.indexOf(band) < 0 || pendingReward) return;
    if (APP) {
      pendingAge = band;
      if (!nat('setAgeBand', band)) { pendingAge = null; toast(tr('ageNativeOnly')); }
      return;
    }
    native.ageBand = band; save.ageBand = band;
    flush(); closeModal(true); applyLook();
    if (booted) refreshAll(); else continueBoot();
  }

  /* ================================================================ tutorial coach */
  function startTutorial() {
    if (!cur || cur.daily || cur.won || screen !== 'game' || !$('modal').hidden) return;
    if (cur.id === 1) {
      var h1 = E.hint(cur.level, cur.board.rotations);
      if (!h1) return;
      tut = { level: 1, only: [h1.index] };
      showCoachAt(tiles[h1.index], tr('tut1'), true);
    } else if (cur.id === 2 && !save.completed['2']) {
      tut = { level: 2 };
      guideNext();
    } else if (cur.id === 3 && !save.completed['3']) {
      showCoachAt(null, tr('tut3'));
    }
  }
  function guideNext() {
    if (!tut || !cur || cur.won) return;
    var h = E.hint(cur.level, cur.board.rotations);
    if (!h) { hideCoach(); return; }
    showCoachAt(tiles[h.index], tr('tut2'), true);
  }
  function tutAfterMove() {
    if (!tut) return;
    if (tut.level === 1) {
      var h = E.hint(cur.level, cur.board.rotations);
      if (!h) { endTutorial(); return; }
      tut.only = [h.index]; showCoachAt(tiles[h.index], tr('tut1'), true);
    } else if (tut.level === 2) guideNext();
  }
  function tutNudge() {
    sfx('tap', { gain: 0.5 });
    var t = tiles[tut.only[0]]; if (!t) return;
    t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash');
  }
  function endTutorial() {
    if (!tut) return;
    tut = null;
    if (els.board) { els.board.classList.remove('dim'); tiles.forEach(function (t) { t.classList.remove('focus'); }); }
    hideCoach();
  }
  var coachTimer = 0;
  function showCoachAt(el, text, withHand) {
    var coach = $('coach'), bubble = $('coachText'), hand = $('coachHand');
    bubble.textContent = text;
    coach.hidden = false;
    hand.innerHTML = ICON.hand;
    hand.style.display = withHand && el ? 'block' : 'none';
    bubble.style.top = '0px'; bubble.style.visibility = 'hidden';
    var bh = bubble.offsetHeight || 60 * K, top;
    var wrapR = els.wrap ? els.wrap.getBoundingClientRect() : { top: 140 * K, bottom: innerHeight - 160 * K };
    if (el) {
      var r = el.getBoundingClientRect();
      hand.style.left = (r.left + r.width * 0.55) + 'px'; hand.style.top = (r.top + r.height * 0.55) + 'px';
      top = wrapR.bottom + 14 * K;
      if (top + bh > innerHeight - 110 * K) top = wrapR.top - bh - 14 * K;
    } else top = Math.max(70 * K, wrapR.top - bh - 12 * K);
    bubble.style.top = Math.max(8, top) + 'px'; bubble.style.visibility = '';
    clearTimeout(coachTimer);
    if (!withHand) coachTimer = setTimeout(hideCoach, 4200);
  }
  function hideCoach() { $('coach').hidden = true; clearTimeout(coachTimer); }
  function armIdle() {
    clearTimeout(idleTimer);
    if (!cur || cur.won || tut) return;
    idleTimer = setTimeout(function () {
      if (screen !== 'game' || !cur || cur.won || !$('modal').hidden || paused()) return;
      els.hint.classList.remove('nudge'); void els.hint.offsetWidth; els.hint.classList.add('nudge');
      if (cur.id === 3 && !cur.daily) showCoachAt(null, tr('tutHint'));
    }, cur.id === 3 && !cur.daily ? 15000 : 25000);
  }

  /* ================================================================ rewarded videos */
  var pendingReward = null, consumed = [];
  function requestReward(kind) {
    if (pendingReward) { toast(tr('pending')); return; }
    if (!APP || !adult() || !native.adReady) { toast(tr('adNotReady')); return; }
    if (kind === 'hint' && (!cur || cur.won)) return;
    if (kind === 'gift' && !giftPending) return;
    if (kind === 'bank' && (!cur || !cur.won || !winVideoAllowed(winSummary))) return;
    var requestId = uid();
    pendingReward = { requestId: requestId, kind: kind, key: cur && cur.key, instance: cur && cur.instance };
    closeModal(true);
    A.pause(); FX.clear();
    try { $('app').inert = true; } catch (e) { /* inert unsupported */ }
    toast(tr('adWaiting'));
    startRewardWatch(requestId);
    if (!nat('requestReward', requestId)) window.PG.onReward(requestId, false, 'unavailable');
  }
  /* If the ad SDK never reports back, unlock the game after two minutes of foreground time. */
  var rewardWatch = 0;
  function startRewardWatch(requestId) {
    clearInterval(rewardWatch);
    var waited = 0;
    rewardWatch = setInterval(function () {
      if (!pendingReward || pendingReward.requestId !== requestId) { clearInterval(rewardWatch); rewardWatch = 0; return; }
      if (!nativePaused) waited++;
      if (waited >= 120) { clearInterval(rewardWatch); rewardWatch = 0; onReward(requestId, false, 'timeout'); }
    }, 1000);
  }
  function onReward(requestId, earned, reason) {
    if (typeof requestId !== 'string' || consumed.indexOf(requestId) >= 0 || !pendingReward || pendingReward.requestId !== requestId) return;
    var p = pendingReward;
    pendingReward = null;
    consumed.push(requestId); if (consumed.length > 100) consumed.shift();
    try { $('app').inert = !$('modal').hidden; } catch (e) { /* inert unsupported */ }
    if (!paused()) A.resume();
    if (p.kind === 'gift') {
      if (earned === true && adult() && giftPending) reopenGift(2);
      else { toast(tr('rewardFailed')); reopenGift(1); }
      return;
    }
    if (p.kind === 'bank') {
      var back = winSummary && cur && cur.won && cur.key === p.key && cur.instance === p.instance;
      if (earned === true && adult()) {
        meta.wallet.hints += WIN_VIDEO_HINTS;
        meta.winVideos = { day: todayKey(), n: winVideosToday() + 1 };
        persist(); sfx('coin'); toast(tr('bankGranted', { n: WIN_VIDEO_HINTS }));
      } else toast(tr('rewardFailed'));
      if (winSummary) winSummary.videoUsed = true;
      if (back && screen === 'game') openWin(winSummary);
      return;
    }
    var valid = earned === true && adult() && cur && cur.key === p.key && cur.instance === p.instance && !cur.won && canPlay(cur.key);
    if (valid) { cur.board.rewardHints++; rememberDailyHints(); persist(); toast(tr('rewardGranted')); applyHint(); }
    else toast(tr('rewardFailed'));
    renderHud();
  }
  function reopenGift(mult) {
    if (!giftPending) return;
    var amount = M.rewardAmount(giftPending.units * mult, adult());
    openModal('gift', '<div class="ribbon">' + esc(tr('giftTitle')) + '</div><div class="gift-box" id="giftBox" data-act="gift-claim" data-val="' + mult + '">' + giftSVG() + '</div>' +
      '<div class="stack"><button class="btn" data-act="gift-claim" data-val="' + mult + '">' + esc(tr('claim')) + ' ' + esc(unitText(amount)) + '</button></div>', false);
  }

  /* ================================================================ boot & refresh */
  var booted = false, splashDone = false;
  function continueBoot() {
    if (!splashDone) return;
    if (booted) { refreshAll(); return; }
    if (!nativeLoaded) { if (modalKind !== 'loading') openLoading(); return; }
    if (!native.ageBand) { if (modalKind !== 'age') openAge(false); return; }
    booted = true;
    closeModal(true);
    applyLook();
    var ex = [];
    checkLights(ex);
    if (migrating) ex = ex.filter(function (x) { return x.type !== 'light'; }).concat(ex.filter(function (x) { return x.type === 'light'; }).slice(-1));
    queueExtras(ex);
    checkAch();
    if (!meta.tutorialDone && !save.completed['1']) startLevelKey(1);
    else { renderHome(); showScreen('home'); setTimeout(function () { if (screen !== 'home') return; if (modalQueue.length) runQueue(); else maybeGift(); }, 700); }
    flush();
  }
  var lastSig = '';
  function stateSig() { return [native.ageBand, native.privacyRequired].join('|'); }
  function refreshAll() {
    lastSig = stateSig();
    applyLook();
    if (screen === 'home') renderHome();
    else if (screen === 'map') { var st = $('mapScroll') ? $('mapScroll').scrollTop : 0; renderMap(); if ($('mapScroll')) $('mapScroll').scrollTop = st; }
    else if (screen === 'trophies') renderTrophies();
    else if (screen === 'daily') renderDaily();
    else if (screen === 'game') renderHud();
    if (modalKind === 'settings') openSettings();
  }

  /* ================================================================ Android callbacks */
  window.PG = {
    onNativeState: function (value) {
      try {
        var data = typeof value === 'string' ? JSON.parse(value) : value;
        if (!data || typeof data !== 'object' || !bridge) return;
        var prevAdReady = native.adReady;
        // Billing fields (always off and empty since 1.0.3) are ignored: every chapter and palette is free.
        native = { ageBand: BAND.indexOf(data.ageBand) >= 0 ? data.ageBand : null, adReady: data.adReady === true, breakReady: data.breakReady === true,
          privacyRequired: data.privacyRequired === true,
          version: typeof data.version === 'string' ? data.version.slice(0, 20) : '' };
        nativeLoaded = true; save.ageBand = native.ageBand;
        if (!adult()) { native.adReady = false; native.breakReady = false; }
        persist();
        if (modalKind === 'loading' || modalKind === 'age' || (modalKind === 'change-age' && pendingAge === native.ageBand)) { closeModal(true); pendingAge = null; }
        if (!booted) continueBoot();
        else if (stateSig() !== lastSig) refreshAll();
        else if (screen === 'game') renderHud();
        if (booted && native.adReady && !prevAdReady) refreshVideoOffers();
        updateBanner();
      } catch (e) { /* malformed native state */ }
    },
    onReward: function (requestId, earned, reason) { onReward(requestId, earned, reason); },
    /* MainActivity: the ad break's ad closed (shown) or could not show. */
    onAdBreakDone: function (shown) { endAdBreak(shown === true); },
    onFeedback: function (opened) { if (opened !== true) openInfo('support'); },
    onPause: function () { nativePaused = true; pauseAll(); },
    onResume: function () { nativePaused = false; resumeAll(); },
    onAgeRestartRequired: function () {
      pauseAll(); pendingReward = null; pendingBreak = null; clearTimeout(breakTimer); clearTimeout(breakWatch); cancelCelebration();
      openModal('restart', '<h2 id="modalTitle">' + esc(tr('ageSetting')) + '</h2><p>' + esc(tr('ageRestart')) + '</p>', false);
    },
    onBack: function () {
      if (pendingReward) { toast(tr('pending')); return true; }
      if (pendingBreak) return true;
      if (!$('modal').hidden) {
        if (modalKind === 'age' || modalKind === 'loading') return false;
        if (modalDismiss) closeModal(); else backInWindow();
        return true;
      }
      if (screen === 'game') {
        if (!cur) { goHome(); return true; }
        if (!cur.won) { openPause(); return true; }
        if (modalQueue.length || afterQueue) runQueue(); else if (!celebrating) openMap(cur.daily ? null : M.chapterOf(cur.id).id);
        return true;
      }
      if (screen !== 'home') { goHome(); return true; }
      if (has('exitGame')) { openExit(); return true; }
      return false;
    }
  };
  function pauseAll() { A.pause(); FX.clear(); rootEl.classList.add('paused'); flush(); }
  function resumeAll() {
    if (paused()) return;
    rootEl.classList.remove('paused');
    if (!pendingReward) A.resume();
    if (pendingWin && cur && screen === 'game') { var s = pendingWin; pendingWin = null; openWin(s); }
    refreshDay();
  }

  /* ================================================================ events */
  function onGesture(ev) { if (ev && ev.isTrusted === false) return; if (!paused()) A.unlock(); }
  ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(function (t) { document.addEventListener(t, onGesture, true); });
  document.addEventListener('click', function (ev) {
    var tile = ev.target.closest && ev.target.closest('#gBoard .tile');
    if (tile && screen === 'game') { onTile(Number(tile.getAttribute('data-i'))); return; }
    var b = ev.target.closest && ev.target.closest('[data-act]');
    if (!b || b.disabled) return;
    var act = b.getAttribute('data-act'), val = b.getAttribute('data-val');
    if (pendingReward) { toast(tr('pending')); return; }
    if (!booted && ['age', 'lang'].indexOf(act) < 0) return;
    if (['undo', 'hint', 'claim', 'claim-all', 'gift-claim', 'toggle', 'node', 'use-light', 'light-locked'].indexOf(act) < 0) sfx('tap', { gain: 0.8 });
    switch (act) {
      case 'play': { var nl = nextLevel(); if (nl) startLevelKey(nl); else openMap(); break; }
      case 'map': openMap(); break;
      case 'map-tab': mapChapter = val; renderMap(); requestAnimationFrame(scrollMapToCurrent); break;
      case 'map-chapter': openMap(val); break;
      case 'node': { var n = Number(val); if (levelOpen(n)) { sfx('tap'); startLevelKey(n); } else lockedLevel(n); break; }
      case 'daily': openDaily(); break;
      case 'trophies': openTrophies('ach'); break;
      case 'collection': openTrophies('collection'); break;
      case 'settings': openSettings(); break;
      case 'home': goHome(); break;
      case 'exit-game': closeModal(true); flush(); nat('exitGame'); break;
      case 'pause': openPause(); break;
      case 'close': closeModal(); break;
      case 'undo': onUndo(); break;
      case 'hint': onHint(); break;
      case 'restart': closeModal(true); openReset(); break;
      case 'confirm-reset': resetBoard(); break;
      case 'win-next': afterWin(function () { var nx = nextAfter(cur.id); if (nx && levelOpen(nx)) startLevelKey(nx); else openMap(); }); break;
      case 'win-map': afterWin(function () { openMap(cur && !cur.daily ? M.chapterOf(cur.id).id : null); }); break;
      case 'win-replay': { var id = cur.key; afterWin(function () { startLevelKey(isDailyKey(id) ? id : Number(id), { fresh: true }); }); break; }
      case 'win-daily': afterWin(openDaily); break;
      case 'win-home': afterWin(goHome); break;
      case 'daily-play': startLevelKey('daily-' + (calSel || todayKey())); break;
      case 'cal-day': calSel = val; renderDaily(); break;
      case 'cal-prev':
      case 'cal-next':
        calSel = M.shiftDailyMonth(calSel, act === 'cal-prev' ? -1 : 1, FIRST_DAILY, todayKey());
        renderDaily(); break;
      case 'tab': renderTrophies(val); break;
      case 'claim': claimAch(val, b); break;
      case 'claim-all': claimAll(b); break;
      case 'gift-claim': claimGift(Number(val) || 1); break;
      case 'gift-double': requestReward('gift'); break;
      case 'rw-hint': requestReward('hint'); break;
      case 'rw-bank': requestReward('bank'); break;
      case 'toggle': {
        meta.settings[val] = !meta.settings[val]; sfx('tap'); applyLook(); persist();
        if (val === 'haptics' && meta.settings.haptics) buzz('click');
        openSettings('[data-val="' + val + '"]'); break;
      }
      case 'lang': if ((val === 'en' || val === 'he') && save.language !== val) {
        save.language = val; applyLook(); persist();
        if (modalKind === 'age' || modalKind === 'change-age') openAge(modalKind === 'change-age');
        else { if (screen === 'game' && cur) { buildGame(); renderBoard(false); applyLightSilently(); renderHud(); } refreshAll(); if (modalKind === 'settings') openSettings(); }
      } break;
      case 'use-light': {
        var l = M.lightById(val);
        if (!M.lightUnlocked(l.id, totalStars())) break;
        meta.settings.light = l.id; applyLook(); persist(); sfx('coin'); buzz('click');
        if (screen === 'game' && cur) applyLightSilently();
        if (modalKind === 'settings') openSettings(); else if (modalKind === 'reward') closeModal();
        if (screen === 'trophies') renderTrophies();
        break;
      }
      case 'light-locked': sfx('locked'); toast(tr('starsNeeded', { n: M.lightById(val).stars })); break;
      case 'set-palette': if (M.PALETTES.indexOf(val) >= 0) {
        save.theme = val; applyLook(); persist();
        if (modalKind === 'settings') openSettings(); if (screen === 'trophies') renderTrophies();
      } break;
      case 'howto': openHowTo(0); break;
      case 'how-next': openHowTo(howStep + 1); break;
      case 'help': openHelp(); break;
      case 'feedback': sendFeedback(); break;
      case 'rate-app': rateApp(); break;
      case 'share-app': shareApp(); break;
      case 'privacy-options': if (!nat('privacyOptions')) toast(tr('browserPrivacy')); break;
      case 'privacy-policy':
        if (!nat('openPrivacyPolicy')) { try { window.open('https://dvirf8969.github.io/prism-grove-privacy' + (save.language === 'he' ? '-he' : '') + '.html', '_blank', 'noopener,noreferrer'); } catch (e) { /* blocked */ } }
        break;
      case 'change-age': openAge(true); break;
      case 'age': setAge(val); break;
      case 'support': openInfo('support'); break;
      case 'about': openInfo('about'); break;
    }
  });
  function applyLightSilently() {
    if (!cur || !tiles.length) return;
    var prev = cur.lit; cur.lit = null;
    tiles.forEach(function (t) { t.style.setProperty('--fd', '0ms'); });
    applyLight(0);
    if (cur.won) els.wrap.classList.add('solved');
    void prev;
  }
  document.addEventListener('input', function (ev) {
    var k = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-slider');
    if (!k) return;
    var v = Math.max(0, Math.min(100, Math.round(Number(ev.target.value) / 5) * 5));
    meta.settings[k] = v;
    var out = ev.target.parentNode.querySelector('output'); if (out) out.textContent = v + '%';
    A.setSettings({ volume: meta.settings.volume, musicVolume: meta.settings.musicVolume });
    persist();
  });
  document.addEventListener('change', function (ev) { if (ev.target && ev.target.getAttribute && ev.target.getAttribute('data-slider') === 'volume') sfx('connect4'); });
  $('modal').addEventListener('click', function (ev) { if (ev.target === $('modal') && modalDismiss) closeModal(); });
  document.addEventListener('keydown', function (ev) {
    if (!$('modal').hidden) {
      if (ev.key === 'Escape' && modalDismiss) { ev.preventDefault(); closeModal(); return; }
      if (ev.key === 'Tab') {
        var nodes = Array.prototype.slice.call($('modalCard').querySelectorAll('button:not(:disabled),input'));
        if (!nodes.length) { ev.preventDefault(); return; }
        var first = nodes[0], last = nodes[nodes.length - 1];
        if (ev.shiftKey && (document.activeElement === first || document.activeElement === $('modalCard'))) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      }
      return;
    }
    if (screen === 'game' && cur && ev.target.classList && ev.target.classList.contains('tile') && ev.key.indexOf('Arrow') === 0) {
      ev.preventDefault();
      var i = Number(ev.target.getAttribute('data-i')), n = cur.level.size, nx = i;
      if (ev.key === 'ArrowUp' && i >= n) nx = i - n;
      if (ev.key === 'ArrowDown' && i < n * (n - 1)) nx = i + n;
      if (ev.key === 'ArrowLeft' && i % n > 0) nx = i - 1;
      if (ev.key === 'ArrowRight' && i % n < n - 1) nx = i + 1;
      if (tiles[nx]) tiles[nx].focus();
    }
  });
  document.addEventListener('visibilitychange', function () { if (document.hidden) pauseAll(); else if (!nativePaused) resumeAll(); });
  window.addEventListener('pagehide', function () { flush(); });
  window.addEventListener('resize', function () { uiScale(); FX.resize(); layoutBoard(); if (!$('coach').hidden) hideCoach(); });
  try {
    var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.addEventListener) mq.addEventListener('change', function (e) { reduced = !!e.matches; applyLook(); });
  } catch (e) { /* ignore */ }

  /* ================================================================ boot */
  injectDefs();
  FX.init($('fx'), $('floaters'));
  applyLook();
  renderHome();
  $('home').hidden = false;
  rootEl.setAttribute('data-screen', 'home');
  setTimeout(function () {
    splashDone = true;
    $('splash').classList.add('out');
    setTimeout(function () { $('splash').hidden = true; }, 650);
    continueBoot();
  }, TEST ? 60 : 1400);
  if (APP && !nat('ready')) {
    // A shell without a working bridge still lets people play the free grove.
    nativeLoaded = true; native.ageBand = 'unknown'; save.ageBand = 'unknown';
    toast(tr('ageNativeOnly'));
  }

  if (TEST) {
    window.PGDebug = { save: save, meta: meta, native: function () { return native; }, cur: function () { return cur; }, E: E, M: M, onTile: onTile, onHint: onHint, onUndo: onUndo,
      startLevelKey: startLevelKey, goHome: goHome, openMap: openMap, openDaily: openDaily, openTrophies: openTrophies, openSettings: openSettings,
      screen: function () { return screen; }, modal: function () { return modalKind; }, audio: A.state, fx: FX.active, tut: function () { return tut; },
      howStep: function () { return howStep; }, coach: function () { return !$('coach').hidden; },
      maybeGift: maybeGift, claimGift: claimGift, checkAch: checkAch, flush: flush, requestReward: requestReward, resetBoard: resetBoard, applyHint: applyHint,
      hintsAvailable: hintsAvailable, freeLeft: freeLeft, closeModal: closeModal, refreshVideoOffers: refreshVideoOffers, winVideosToday: winVideosToday, nextLevel: nextLevel, totalStars: totalStars, queueLen: function () { return modalQueue.length; },
      status: function () { return { pendingReward: !!pendingReward, pendingBreak: !!pendingBreak, modal: modalKind, booted: booted, won: !!(cur && cur.won), screen: screen, lit: cur && cur.lit ? cur.lit.filter(Boolean).length : 0 }; },
      adBreakAllowed: adBreakAllowed,
      solve: function (keepOne) {
        // Test helper: rotate every tile to its solved orientation (optionally leave one tile off).
        var sol = cur.level.baseMasks.map(function () { return 0; }), b = cur.board, skip = -1;
        if (keepOne) { var h = E.hint(cur.level, b.rotations); skip = h ? h.index : -1; }
        for (var i = 0; i < sol.length; i++) if (i !== skip && E.rotate(cur.level.baseMasks[i], b.rotations[i]) !== cur.level.baseMasks[i]) { b.rotations[i] = 0; cur.vis[i] = Math.ceil(cur.vis[i] / 4) * 4; setRot(i); }
        applyLight(0); renderHud();
        return skip;
      } };
  }
}());
