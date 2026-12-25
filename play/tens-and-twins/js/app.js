/* Tens & Twins 2.0: screens, game flow, feedback, rewards and the Android bridge. */
(function () {
  'use strict';
  if (!Element.prototype.replaceChildren) {
    Element.prototype.replaceChildren = function () {
      while (this.firstChild) this.removeChild(this.firstChild);
      for (var i = 0; i < arguments.length; i++) this.appendChild(arguments[i]);
    };
  }
  var L = window.TTLogic, STR = window.TTStrings, SC = window.TTScenes, A = window.TTAudio, FX = window.TTFX;
  var $ = function (id) { return document.getElementById(id); };
  var TEST = /[?&]test\b/.test(location.search);
  /* A plus sign that stays on the left of its number in Hebrew too (in a right-to-left line "+10" would show as "10+"). */
  var PLUS = '\u200E+';

  /* 2.0.15: on a tablet the whole game grows with the screen, keeping the proportions it has on a 7-inch screen in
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
   * On Android window.TTNative exists; in a browser preview it is absent and all
   * store features stay hidden. Native code stays authoritative for payments. */
  var N = window.TTNative || null, APP = !!N;
  function nat(method, a, b, c) {
    if (!N || typeof N[method] !== 'function') return undefined;
    try {
      // Android matches bridge methods by name and argument count, so pass exactly what was given.
      if (arguments.length <= 1) return N[method]();
      if (arguments.length === 2) return N[method](a);
      if (arguments.length === 3) return N[method](a, b);
      return N[method](a, b, c);
    } catch (e) { return undefined; }
  }
  var P = { canAds: false, privacyRequired: false, signedIn: false, products: {}, rewardedReady: false, info: {} };
  if (APP) { try { P.info = JSON.parse(nat('getInfo') || '{}') || {}; } catch (e) { P.info = {}; } }

  var KEY = 'tens-twins-v1';
  var DEBUG_BUILD = !!P.info.debug;
  var AD_GAP_MS = DEBUG_BUILD ? 30000 : 180000, AD_GRACE_MS = DEBUG_BUILD ? 0 : 20 * 60000, AD_MIN_LEVEL = DEBUG_BUILD ? 2 : 10;
  var AD_BREAK_NOTICE_MS = 1000, NUDGE_AFTER_ADS = 2;
  var AD_EVERY_WINS = 2, MAX_VIDEO_ADDS = 2, REWARD_TIMEOUT_S = 120;
  var PRODUCT_NO_ADS = 'remove_ads', PRODUCT_HINTS = 'hints_20';
  var STORE_URL = 'https://play.google.com/store/apps/details?id=com.FisGAStudio.tensandtwins';
  /* 2.0.19: a shared daily result ends with the link to the game, and both shared texts carry a referrer that tells an
   * install that came from a share. */
  var SHARE_URL = STORE_URL + '&referrer=utm_source%3Dshare';
  var MUSIC_LOOP = 32 * 4 * 60 / 84;
  var SOUNDS = ['tap', 'select1', 'select2', 'select3', 'deselect', 'match0', 'match1', 'match2', 'match3', 'match4', 'match5', 'match6',
    'match7', 'match8', 'match9', 'row', 'error', 'hint', 'add', 'tick', 'deal', 'undo', 'win', 'star1', 'star2', 'star3', 'coin',
    'lose', 'gift', 'achieve', 'whoosh', 'popup', 'combo'];
  var FX_COLORS = ['#FF6B70', '#FFA24C', '#FFD24A', '#5ED17D', '#5AB0FF', '#B98BFF', '#FF6FAE', '#3FD6CF', '#E0B894'];
  var THEMES = [
    { id: 'auto', key: 'themeAuto', sw: ['#FFFFFF', '#2E3A60', '#F5F1E8', '#253050'] },
    { id: 'light', key: 'themeLight', sw: ['#FFFFFF', '#F5F1E8', '#E0393E', '#1976D2'] },
    { id: 'dark', key: 'themeDark', sw: ['#2E3A60', '#253050', '#FFD24A', '#5AB0FF'] },
    { id: 'contrast', key: 'themeContrast', sw: ['#FFFFFF', '#000000', '#FFE600', '#000000'] },
    { id: 'mint', key: 'themeMint', sw: ['#FFFFFF', '#EDF8F3', '#18B394', '#B9DECD'], level: 10 },
    { id: 'ocean', key: 'themeOcean', sw: ['#FFFFFF', '#EAF3FD', '#2C8DE8', '#B3CDEB'], level: 25 },
    { id: 'lavender', key: 'themeLavender', sw: ['#FFFFFF', '#F4EFFD', '#8E62E0', '#CFC0EC'], daily: 10 },
    { id: 'sunset', key: 'themeSunset', sw: ['#FFFDF9', '#FFF1E7', '#FF7A45', '#EBC0A4'], level: 50 },
    { id: 'gold', key: 'themeGold', sw: ['#FFFDF6', '#F8EDC9', '#E0A21B', '#D6B868'], level: 100 }
  ];

  /* ================================================================ state */
  function load() { try { var raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
  function guessLang() {
    try { var l = String(navigator.language || 'en').toLowerCase(); return (l.indexOf('he') === 0 || l.indexOf('iw') === 0) ? 'he' : 'en'; }
    catch (e) { return 'en'; }
  }
  var loaded = load();
  var S = L.record(loaded) ? loaded : {};
  var startSize = (APP && Number(P.info.fontScale) >= 1.3) ? 3 : 2;
  var legacyAudio = L.record(loaded) && L.record(loaded.settings) && typeof loaded.settings.music !== 'boolean';
  var legacySound = legacyAudio ? loaded.settings.sound !== false : true;
  var fromV1 = L.record(loaded) && !(loaded.v >= 2);
  S.settings = L.cleanSettings(S.settings, { lang: guessLang(), size: startSize, theme: 'auto', cols: 7, partners: true, vibrate: true,
    sound: true, music: true, volume: 100, musicVolume: 50, mode: 'classic', tutorialSeen: false });
  if (legacyAudio) {
    // 1.x players: keep their chosen effect level, turn on the new soundtrack gently.
    S.settings.music = legacySound; S.settings.musicVolume = 45;
  }
  // Mix 2 (2.0.5): effects at full level and the music well under them. Players still on the old
  // default levels (80 and 55) move to the new ones once; levels someone chose stay as they are.
  try {
    if (!localStorage.getItem(KEY + '.mix2')) {
      if (loaded && S.settings.volume === 80) S.settings.volume = 100;
      if (loaded && S.settings.musicVolume === 55) S.settings.musicVolume = 50;
      localStorage.setItem(KEY + '.mix2', '1');
    }
  } catch (e) { /* storage blocked: keep the saved levels */ }
  // The sound starts here, before the rest of the game is built, so the effects are heard from the
  // first screen. The music waits for the first level (see showScreen).
  A.init({ base: 'audio/', sounds: SOUNDS, music: 'music', musicMono: 'music_mono', loopSeconds: MUSIC_LOOP, settings: S.settings });
  S.stats = L.cleanStats(S.stats);
  S.ent = { noAds: false, hints: 0 }; // Billing owns entitlements and the purchased-hint wallet.
  S.ach = L.record(S.ach) ? S.ach : {};
  S.achClaimed = L.record(S.achClaimed) ? S.achClaimed : {};
  S.wallet = { bonus: L.count(L.record(S.wallet) ? S.wallet.bonus : 0, 0, 100000) };
  S.gift = L.record(S.gift) && L.validDateKey(S.gift.last) ? { last: S.gift.last, streak: L.count(S.gift.streak, 1, 100000), best: L.count(S.gift.best, 0, 100000) } : { last: null, streak: 0, best: 0 };
  var TIER_RANK = { bronze: 1, silver: 2, gold: 3 };
  S.trophies = (function (t) {
    var out = {};
    if (L.record(t)) Object.keys(t).forEach(function (k) { if (/^\d{4}-\d{2}$/.test(k) && L.validDateKey(k + '-01') && TIER_RANK[t[k]]) out[k] = t[k]; });
    return out;
  })(S.trophies);
  S.chapters = (function (c) {
    var out = {};
    if (L.record(c)) Object.keys(c).forEach(function (k) { if (/^\d{1,6}$/.test(k) && c[k] === true) out[k] = true; });
    return out;
  })(S.chapters);
  S.seenThemes = Array.isArray(S.seenThemes) ? S.seenThemes.filter(function (x) { return typeof x === 'string'; }).slice(0, 20) : [];
  var oldMeta = L.record(S.meta) ? S.meta : {};
  S.meta = { installedAt: Date.now(), updatedAt: Date.now(), lastInterstitial: 0, winsSinceAd: 0, winsTotal: 0, reviewAsked: false, reviewAgain: false, pairsTotal: 0,
    rowsTotal: 0, shares: 0, lastWinNoAdds: false, lastWinNoHints: false, lastFiveFive: false, tipAdd: false, adsSeen: 0 };
  Object.keys(S.meta).forEach(function (k) { S.meta[k] = typeof S.meta[k] === 'boolean' ? oldMeta[k] === true : L.count(oldMeta[k], S.meta[k], Number.MAX_SAFE_INTEGER); });
  var oldSlots = L.record(S.slots) ? S.slots : {};
  S.slots = { classic: L.cleanGame(oldSlots.classic, 'classic'), daily: L.cleanGame(oldSlots.daily, 'daily') };
  S.active = S.active === 'daily' ? 'daily' : 'classic';
  if (fromV1) {
    for (var cn = 1; L.chapterOf(1).size * cn < S.stats.stage; cn++) if (!S.chapters[cn]) S.chapters[cn] = true;
    Object.keys(S.stats.daily).forEach(function (dk) {
      var dp = dk.split('-').map(Number), mk0 = L.monthKey(dp[0], dp[1] - 1), pr0 = L.monthProgress(S.stats.daily, dp[0], dp[1] - 1);
      if (pr0.tier && !S.trophies[mk0]) S.trophies[mk0] = pr0.tier;
    });
  }
  S.v = 2;

  var saveTimer = 0;
  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
    try {
      S.meta.updatedAt = Date.now();
      var out = Object.assign({}, S, { slots: { classic: slimGame(S.slots.classic), daily: slimGame(S.slots.daily) } });
      delete out.ent;
      localStorage.setItem(KEY, JSON.stringify(out));
    } catch (e) { /* keep playing in memory */ }
  }
  function save() { if (!saveTimer) saveTimer = setTimeout(saveNow, 250); }
  function slimGame(g) {
    if (!g) return null;
    var o = Object.assign({}, g);
    o.cells = g.cells.map(function (c) { return { v: c.v, c: c.c }; });
    o.initial = g.initial.map(function (c) { return { v: c.v, c: c.c }; });
    return o;
  }

  /* ================================================================ text */
  function dict() { return STR[S.settings.lang] || STR.en; }
  function tr(key, vars) {
    var d = dict(), s = d[key] != null ? d[key] : (STR.en[key] != null ? STR.en[key] : key);
    if (typeof s !== 'string') return s;
    if (vars) for (var k in vars) s = s.split('{' + k + '}').join(String(vars[k]));
    return s;
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function todayKey() { return L.keyOf(new Date()); }
  function fmtDate(key, short) {
    var p = key.split('-').map(Number);
    // short (the title of a daily level, since 2.0.12): Hebrew too leaves out the year when it is this year
    if (S.settings.lang === 'he') return String(p[2]).padStart(2, '0') + '/' + String(p[1]).padStart(2, '0') + (short && p[0] === new Date().getFullYear() ? '' : '/' + p[0]);
    return STR.en.monthsShort[p[1] - 1] + ' ' + p[2] + (p[0] === new Date().getFullYear() ? '' : ', ' + p[0]);
  }
  function num(n) { return Number(n).toLocaleString(S.settings.lang === 'he' ? 'he-IL' : 'en-US'); }
  function chapterName(idx) { return tr('ch' + ((idx % 8) + 1)); }

  /* ================================================================ icons */
  var ICON = {
    flame: '<svg viewBox="0 0 24 24"><path d="M12.6 2.2c.5 3-1.9 4.6-3.3 6.5C7.6 11 7 13 7.6 15.2c.3 1 .9 1.9 1.7 2.5-.4-2 .2-3.8 1.9-5.3.1 2 1.2 3.2 2.6 3.8.9.4 1.4 1.3 1.3 2.3.6-.5 1.1-1.2 1.3-2 .9 1.4.9 2.9.2 4.2 2.8-1.2 4.5-3.8 4.3-6.9-.3-4.7-4.3-7.5-7.6-11.6z" fill="#FF7A2F"/><path d="M12 22c-2.4 0-4.2-1.7-4.2-3.9 0-2.1 1.4-3.3 2.8-4.9.2 1.6 1.2 2.6 2.4 3.2 1.3.6 2 1.5 2 2.6 0 1.7-1.3 3-3 3z" fill="#FFD24A"/></svg>',
    bulb: '<svg viewBox="0 0 24 24"><path d="M12 2.5a6.8 6.8 0 0 0-4.1 12.2c.8.6 1.2 1.4 1.3 2.3h5.6c.1-.9.5-1.7 1.3-2.3A6.8 6.8 0 0 0 12 2.5z" fill="#FFD24A" stroke="#E0A21B" stroke-width="1.2"/><path d="M9.3 18.3h5.4v1.4a1.6 1.6 0 0 1-1.6 1.6h-2.2a1.6 1.6 0 0 1-1.6-1.6z" fill="#9AA6BF"/><path d="M10 7.2a3.4 3.4 0 0 1 3.2-1.4" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>',
    bulbLine: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 7h14M5 12h14M5 17h14"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9.2"/><path d="M9.4 9.4a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.3-2.6 4"/><path d="M12 17.6h.01" stroke-width="2.8"/></svg>',
    play: '<svg class="ic-play" viewBox="0 0 24 24"><path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.4-6.8c.6-.4.6-1.3 0-1.7L9.6 4.3C8.9 3.9 8 4.4 8 5.2z" fill="currentColor"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/><path d="m9 15 2 2 4-4.5"/></svg>',
    undo: '<svg class="ic-undo" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="m3 11 9-7.5 9 7.5"/><path d="M5.5 9.5V20h13V9.5M10 20v-5.5h4V20"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    fwd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="4.5" y="10.5" width="15" height="11" rx="3" fill="#8E9AB5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="#8E9AB5" stroke-width="2.4"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.4 13.4 7.2 4.2M15.6 6.4l-7.2 4.2"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"><path d="m12 3.3 2.65 5.4 5.95.86-4.3 4.2 1.02 5.92L12 16.9l-5.32 2.78 1.02-5.92-4.3-4.2 5.95-.86z"/></svg>',
    shop: '<svg viewBox="0 0 24 24"><path d="M4 8h16l-1.3 11.2a2 2 0 0 1-2 1.8H7.3a2 2 0 0 1-2-1.8z" fill="#FF7A45"/><path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8" fill="none" stroke="#C4502A" stroke-width="2"/><circle cx="9" cy="12" r="1.2" fill="#fff"/><circle cx="15" cy="12" r="1.2" fill="#fff"/></svg>',
    video: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5.5" width="14" height="13" rx="3" fill="currentColor"/><path d="m16.5 10.5 5-3v9l-5-3z" fill="currentColor"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    hand: '<svg viewBox="0 0 64 64"><path d="M24 30V12.5a4.5 4.5 0 0 1 9 0V27l.6-.1a4.5 4.5 0 0 1 5.4 3.1 4.4 4.4 0 0 1 6.3 2.9 4.4 4.4 0 0 1 6.2 4.1v9.3C51.5 55 45.7 61 38.3 61h-5.1c-4.4 0-8.5-2.2-11-5.8L13 41.8a4.4 4.4 0 0 1 6.7-5.6L24 40z" fill="#fff" stroke="#243049" stroke-width="3" stroke-linejoin="round"/><path d="M33 27v10M39 30v8M45.3 33v6" stroke="#243049" stroke-width="2.6" stroke-linecap="round"/></svg>'
  };
  function starSVG(on) {
    return '<svg class="star' + (on ? ' on' : '') + '" viewBox="0 0 64 64"><path d="M32 4.5l8.4 17 18.8 2.7-13.6 13.3 3.2 18.7L32 47.4l-16.8 8.8 3.2-18.7L4.8 24.2l18.8-2.7z" fill="' + (on ? 'url(#gGold)' : '#C9D0DE') + '" stroke="' + (on ? '#D98E04' : '#AEB7C9') + '" stroke-width="2.5" stroke-linejoin="round"/>' +
      (on ? '<path d="M23 21.5 32 9l3.6 7.4" stroke="#FFF7C2" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85"/>' : '') + '</svg>';
  }
  function cupSVG(tier, cls) {
    var palette = { gold: ['#FFE27A', '#FFB300', '#C98700'], silver: ['#F3F6FA', '#C3CCD8', '#8E9AAE'], bronze: ['#F6C08F', '#D08447', '#9A5B25'], none: ['#E4E8F0', '#C9D0DE', '#A8B1C4'] };
    var c = palette[tier] || palette.none;
    var id = 'cup' + Math.random().toString(36).slice(2, 8);
    return '<svg class="cup ' + (cls || '') + '" viewBox="0 0 64 64"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + c[0] + '"/><stop offset="1" stop-color="' + c[1] + '"/></linearGradient></defs>' +
      '<path d="M18 8h28v13c0 8.3-6.3 15-14 15s-14-6.7-14-15z" fill="url(#' + id + ')" stroke="' + c[2] + '" stroke-width="2.5"/>' +
      '<path d="M18 12H10c0 7 3.5 11 8.7 11.7M46 12h8c0 7-3.5 11-8.7 11.7" fill="none" stroke="' + c[2] + '" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M28 36h8l2 10H26z" fill="' + c[1] + '"/><rect x="19" y="46" width="26" height="9" rx="3" fill="url(#' + id + ')" stroke="' + c[2] + '" stroke-width="2.5"/>' +
      '<path d="M25 13v8" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/><path d="m32 14 1.8 3.8 4.2.6-3 2.9.7 4.1-3.7-2-3.7 2 .7-4.1-3-2.9 4.2-.6z" fill="#fff" opacity=".85"/></svg>';
  }
  var MEDAL_COLORS = { pair: '#FF7A45', row: '#3E8BF7', board: '#2EC27E', daily: '#8E62E0', streak: '#FF5A5F', special: '#E0A21B' };
  function medalSVG(kind, on) {
    var col = on ? (MEDAL_COLORS[kind] || '#2EC27E') : '#AEB7C9';
    return '<svg class="medal" viewBox="0 0 64 64"><path d="M20 4h10l6 16H26zM44 4H34l-6 16h10z" fill="' + (on ? '#E4474F' : '#C9D0DE') + '"/>' +
      '<circle cx="32" cy="38" r="21" fill="' + col + '" stroke="#fff" stroke-width="3"/><circle cx="32" cy="38" r="15" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="2"/>' +
      '<path d="m32 27 3.3 6.7 7.4 1.1-5.4 5.2 1.3 7.4-6.6-3.5-6.6 3.5 1.3-7.4-5.4-5.2 7.4-1.1z" fill="#fff"/></svg>';
  }
  function giftSVG() {
    return '<svg viewBox="0 0 120 120"><ellipse cx="60" cy="108" rx="38" ry="7" fill="rgba(0,0,0,.15)"/><rect x="18" y="52" width="84" height="54" rx="8" fill="#FF6B8A"/><rect x="18" y="52" width="84" height="12" fill="#E24F70"/>' +
      '<rect x="12" y="38" width="96" height="20" rx="7" fill="#FF8AA3"/><rect x="52" y="38" width="16" height="68" fill="#FFD24A"/><path d="M60 38c-6-14-26-18-26-6 0 8 16 7 26 6zM60 38c6-14 26-18 26-6 0 8-16 7-26 6z" fill="#FFD24A" stroke="#E0A21B" stroke-width="2"/>' +
      '<path d="M26 60v36" stroke="#fff" stroke-opacity=".45" stroke-width="5" stroke-linecap="round"/></svg>';
  }
  function injectDefs() {
    var d = document.createElement('div');
    d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    d.innerHTML = '<svg width="0" height="0" aria-hidden="true"><defs><linearGradient id="gGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE98A"/><stop offset=".55" stop-color="#FFC23D"/><stop offset="1" stop-color="#F59E0B"/></linearGradient></defs></svg>';
    document.body.appendChild(d);
  }

  /* ================================================================ feedback helpers */
  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var nativePaused = false;
  function paused() { return nativePaused || !!document.hidden; }
  function sfx(name, opts) { if (!paused()) A.play(name, opts); }
  function buzz(p) {
    if (!S.settings.vibrate || paused()) return;
    if (APP) {
      if (typeof p === 'string' && N && typeof N.hapticEffect === 'function') { nat('hapticEffect', p); return; }
      var pat = typeof p === 'string' ? ({ tick: 12, click: 18, heavy: 40, success: [30, 60, 45], error: [25, 40, 25] }[p] || 15) : p;
      nat('vibrate', Array.isArray(pat) ? pat.join(',') : String(pat)); return;
    }
    try {
      var web = typeof p === 'string' ? ({ tick: 8, click: 14, heavy: 30, success: [30, 60, 45], error: [25, 40, 25] }[p] || 12) : p;
      if (navigator.vibrate) navigator.vibrate(web);
    } catch (e) { /* unsupported */ }
  }
  var toastTimer = 0;
  function toast(text, ms) {
    var el = $('toast'); el.textContent = text; el.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.classList.remove('on'); }, ms || 2200);
  }
  function banner(text, blue) {
    if (paused()) return;
    var el = $('banner'); el.textContent = text; el.className = blue ? 'blue' : ''; void el.offsetWidth; el.classList.add('on');
  }
  function center(el) { var r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }
  function fxOn() { return !reduced && !paused() && S.settings.theme !== 'contrast'; }

  /* ================================================================ theme & language */
  var rootEl = document.documentElement;
  function effectiveTheme() {
    var t = S.settings.theme;
    if (t !== 'auto') return t;
    try { return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch (e) { return 'light'; }
  }
  function applySettings() {
    var s = S.settings;
    rootEl.lang = s.lang; rootEl.dir = s.lang === 'he' ? 'rtl' : 'ltr';
    rootEl.setAttribute('data-size', String(s.size));
    rootEl.setAttribute('data-theme', effectiveTheme());
    FX.setEnabled(!reduced && effectiveTheme() !== 'contrast');
    A.setSettings({ sound: s.sound, music: s.music, volume: s.volume, musicVolume: s.musicVolume });
    syncNativeTheme();
  }
  function syncNativeTheme() {
    if (!APP) return;
    var dark = effectiveTheme() === 'dark', contrast = effectiveTheme() === 'contrast';
    var top = dark ? '#0E1430' : contrast ? '#FFFFFF' : (sceneEdges.top || '#A9DBF5');
    var bottom = dark ? '#0E1430' : contrast ? '#FFFFFF' : (sceneEdges.ground || top);
    if (N && typeof N.setThemeColors === 'function') nat('setThemeColors', dark, top, bottom);
    else nat('setTheme', dark, top);
  }
  try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { if (S.settings.theme === 'auto') { applySettings(); if (screen === 'game') layoutBoard(); } }); } catch (e) { /* older engines */ }

  var sceneIndex = -1, sceneSky = '', sceneEdges = {};
  function setScene(idx) {
    if (idx === sceneIndex) return;
    var first = sceneIndex < 0;
    sceneIndex = idx;
    var host = $('scene'), layer = document.createElement('div');
    layer.className = 'layer' + (first || reduced ? '' : ' fade');
    layer.innerHTML = SC.svg(idx);
    host.appendChild(layer);
    var old = Array.prototype.slice.call(host.children, 0, -1);
    if (first || reduced) old.forEach(function (o) { o.remove(); });
    else {
      void layer.offsetWidth; layer.classList.remove('fade');
      setTimeout(function () { old.forEach(function (o) { o.remove(); }); }, 950);
    }
    var info = SC.info(idx);
    sceneSky = info.sky; sceneEdges = { top: info.top, ground: info.ground };
    try { document.querySelector('meta[name="theme-color"]').setAttribute('content', info.top); } catch (e) { /* optional */ }
    syncNativeTheme();
  }

  /* ================================================================ game model helpers */
  var sel = null, hint = null, ids = [], nextId = 1, busy = false, tut = null;
  function G() { return S.slots[S.active]; }
  function maxAdds(g) {
    if (g.kind === 'daily') return g.maxAdds;
    if (S.settings.mode === 'relaxed') return Infinity;
    // Since 2.0.10 the classic allowance depends on the level (L.addsForLevel); older boards keep 5.
    return (g.maxAdds || L.CLASSIC_ADDS) + (S.ent.noAds ? 1 : 0) + (g.bonusAdds || 0);
  }
  function addsLeft(g) { return maxAdds(g) - g.adds; }
  function freeHints(g) {
    var base = (g.kind !== 'daily' && S.settings.mode === 'relaxed') ? 5 : 3;
    return S.ent.noAds ? base * 2 : base;
  }
  function freeHintsLeft(g) { return Math.max(0, freeHints(g) - (g.hints || 0)); }
  function walletHints() { return S.wallet.bonus + (P.info.nativeWallet ? S.ent.hints : 0); }
  function hintsAvailable(g) { return freeHintsLeft(g) + walletHints(); }
  function makeGame(kind, cols, cells, extra) {
    var g = { kind: kind, cols: cols, cells: cells, initial: cells.map(function (c) { return { v: c.v, c: c.c }; }), adds: 0, score: 0, moves: 0, hints: 0,
      usedHint: false, bonusAdds: 0, videoAdds: 0, combo: 0, bestCombo: 0, hist: [], over: false, won: false };
    return Object.assign(g, extra || {});
  }
  function boardProgress(g) {
    var remaining = L.liveCount(g.cells), cleared = Math.max(0, g.moves * 2), total = remaining + cleared;
    var pct = total ? Math.round(cleared * 100 / total) : (g.over ? 100 : 0);
    return { remaining: remaining, cleared: cleared, total: total, percent: remaining > 0 ? Math.min(99, pct) : pct };
  }
  function snap(g) {
    g.hist.push(JSON.stringify({ cells: g.cells.map(function (c) { return { v: c.v, c: c.c }; }), adds: g.adds, score: g.score, moves: g.moves, rows: g.rows || 0 }));
    if (g.hist.length > 80) g.hist.shift();
  }
  function assignIds(g) { ids = g.cells.map(function () { return nextId++; }); }

  /* ================================================================ screens */
  var screen = 'home', screenTimer = 0;
  function showScreen(name) {
    var prev = screen;
    screen = name;
    // The music plays only in a level; the effects play on every screen.
    A.setInLevel(name === 'game');
    ['home', 'game', 'daily', 'trophies'].forEach(function (s) {
      var el = $(s);
      if (s === name) {
        el.hidden = false;
        if (prev !== name && !reduced) { el.classList.add('enter'); void el.offsetWidth; el.classList.remove('enter'); }
      } else if (!el.hidden) {
        el.hidden = true;
      }
    });
    if (prev !== name) sfx('whoosh', { gain: 0.6 });
    clearTimeout(screenTimer);
    hideCoach();
    if (modalQueue.length && name !== 'game') setTimeout(function () { if ($('modal').hidden && screen === name) runQueue(); }, 520);
    updateBanner();
  }
  /* The banner (since 2.0.10) is native and sits under the game: it is wanted outside a level (home
   * and level map, daily calendar, trophies) and on the level-complete card, never while a board is
   * played. On the card it comes a moment later, so a tap meant for the board cannot land on it. */
  var bannerOn = false, bannerTimer = 0;
  function bannerWanted() { return screen !== 'game' || modalKind === 'win'; }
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
  function currentChapter() { return L.chapterOf(S.stats.stage); }
  var homeDay = null;
  function renderHome() {
    var ch = currentChapter(), done = Math.max(0, Math.min(ch.size, S.stats.stage - ch.start));
    setScene(ch.index);
    homeDay = todayKey();
    var dailyDone = !!S.stats.daily[homeDay], streak = L.dailyStreak(S.stats.daily, homeDay);
    var unclaimed = unclaimedCount();
    var shop = APP && P.info.billingConfigured ? '<button class="shop-pill" data-act="shop">' + ICON.shop + '<span>' + esc(S.ent.noAds ? tr('shop') : tr('removeAds')) + '</span></button>' : '';
    $('home').innerHTML = '<div class="wrap">' +
      '<div class="home-top"><span class="chip' + (streak > 0 ? ' hot' : '') + '" title="' + esc(tr('dayStreak')) + '">' + ICON.flame + '<b>' + streak + '</b></span>' +
      '<span class="chip" id="walletChip">' + ICON.bulb + '<b id="walletNum">' + walletHints() + '</b></span><span class="grow"></span>' +
      '<button class="icon-btn" data-act="settings" aria-label="' + esc(tr('settings')) + '">' + ICON.gear + '</button></div>' +
      '<div class="logo"><div class="logo-tiles" aria-hidden="true"><span class="logo-tile a">3</span><span class="logo-tile b">7</span></div>' +
      '<h1 class="title" id="homeTitle">' + esc(tr('appName')) + '</h1><p class="tagline">' + esc(tr('tagline')) + '</p></div>' +
      '<div class="card chapter-card"><div class="chapter-row"><div class="grow"><div class="chapter-eyebrow">' + esc(tr('chapter', { n: ch.number })) + '</div>' +
      '<div class="chapter-name">' + esc(chapterName(ch.index)) + '</div></div><span class="chapter-count">' + done + '/' + ch.size + '</span>' + cupSVG(S.chapters[ch.number] ? 'gold' : 'none') + '</div>' +
      '<div class="bar"><i style="width:' + Math.round(done * 100 / ch.size) + '%"></i></div>' +
      '<div class="reward-note">' + ICON.bulb + '<span>' + esc(tr('chapterReward')) + '</span></div></div>' +
      '<button class="btn play-btn" data-act="play">' + ICON.play + '<span class="pl"><span>' + esc(tr('level', { n: S.stats.stage })) + '</span><span class="sub">' + esc(tr('play')) + '</span></span></button>' +
      '<div class="home-grid"><button class="card tile-card" data-act="daily">' + (dailyDone ? '' : '<i class="dot-new"></i>') +
      '<span class="ic blue">' + ICON.cal + '</span><b>' + esc(tr('daily')) + '</b><span>' + esc(dailyDone ? tr('dailyDoneToday') : tr('dailyNew')) + '</span></button>' +
      '<button class="card tile-card" data-act="trophies">' + (unclaimed ? '<span class="badge">' + unclaimed + '</span>' : '') +
      '<span class="ic gold">' + cupSVG('gold') + '</span><b>' + esc(tr('trophies')) + '</b><span>' + esc(Object.keys(S.ach).length + '/' + ACH.length + ' ' + tr('achievements')) + '</span></button></div>' +
      storeLink() + '<div class="home-foot">' + shop + '</div></div>';
  }
  function goHome() {
    if (pendingReward) return;
    afterQueue = null;
    closeModal(true);
    endTutorial(false);
    renderHome(); showScreen('home');
    setTimeout(function () { if (!modalQueue.length) maybeGift(); }, 450);
  }
  /* 2.0.21: a home screen that waited in memory overnight showed yesterday: the daily puzzle still marked as solved,
   * yesterday's streak, and no daily gift until the player left the screen and came back. When the game returns to the
   * front on a new day, the home screen is drawn again and the gift of the new day is offered, and an open calendar
   * moves to the new day. */
  function refreshDay() {
    if (pendingReward || pendingInterstitial) return;
    var today = todayKey();
    if (screen === 'home' && homeDay && homeDay !== today) {
      renderHome();
      setTimeout(function () { if (!modalQueue.length) maybeGift(); }, 450);
    } else if (screen === 'daily' && calDay && calDay !== today && $('modal').hidden) openDaily();
  }

  /* ---------------------------------------------------------------- game screen */
  var els = {};
  function buildGameScreen() {
    $('game').innerHTML = '<div class="wrap">' +
      '<div class="game-top"><button class="icon-btn" data-act="pause" aria-label="' + esc(tr('paused')) + '">' + ICON.menu + '</button>' +
      '<div class="level-title"><b id="gTitle"></b></div><span class="chip score-chip">' + starMini() + '<b id="gScore">0</b></span>' +
      '<button class="icon-btn" data-act="help" aria-label="' + esc(tr('howTo')) + '">' + ICON.help + '</button></div>' +
      '<div class="meter"><div class="bar" id="gBar"><i></i></div><span class="combo" id="gCombo"></span><span class="pct" id="gPct"></span></div>' +
      '<div class="board-area"><div class="board-card"><div class="board-scroll" id="gScroll"><div class="board" id="gBoard" role="group"></div></div></div></div>' +
      '<nav class="actions" id="gActions">' +
      '<button class="act undo" data-act="undo"><span class="disc">' + ICON.undo + '</span><span class="lbl">' + esc(tr('undo')) + '</span></button>' +
      '<button class="act hint" data-act="hint"><span class="disc">' + ICON.bulbLine + '<span class="badge blue" id="gHintBadge"></span></span><span class="lbl">' + esc(tr('hint')) + '</span></button>' +
      '<button class="act add" data-act="add"><span class="disc">' + ICON.plus + '<span class="badge green" id="gAddBadge"></span></span><span class="lbl">' + esc(tr('add')) + '</span></button>' +
      '</nav></div>';
    els = { title: $('gTitle'), score: $('gScore'), bar: $('gBar').firstChild, pct: $('gPct'), combo: $('gCombo'), scroll: $('gScroll'), board: $('gBoard'),
      undo: document.querySelector('.act.undo'), hint: document.querySelector('.act.hint'), add: document.querySelector('.act.add'),
      hintBadge: $('gHintBadge'), addBadge: $('gAddBadge') };
    els.board.setAttribute('aria-label', tr('boardLabel'));
  }
  function starMini() { return '<svg viewBox="0 0 24 24"><path d="m12 2.8 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3L12 17.1l-5.6 3 1.1-6.3L2.9 9.4l6.3-.9z" fill="url(#gGold)" stroke="#D98E04" stroke-width="1.2" stroke-linejoin="round"/></svg>'; }
  function tileClass(g, i) {
    var c = g.cells[i], k = 'tile d' + c.v;
    if (c.c) k += ' cl';
    if (i === sel) k += ' sel';
    if (hint && (hint[0] === i || hint[1] === i)) k += ' hint';
    return k;
  }
  function tileLabel(g, i) {
    var c = g.cells[i];
    return c.c ? tr('cellCleared', { v: c.v }) : tr('cellLabel', { v: c.v, r: Math.floor(i / g.cols) + 1, c: (i % g.cols) + 1 });
  }
  function makeTile(g, i) {
    var el = document.createElement('button');
    el.type = 'button'; el.className = tileClass(g, i); el.setAttribute('data-id', ids[i]);
    el.innerHTML = '<span class="n">' + g.cells[i].v + '</span>';
    el.setAttribute('aria-label', tileLabel(g, i));
    if (g.cells[i].c) el.setAttribute('aria-disabled', 'true');
    return el;
  }
  function tileEl(i) { return els.board ? els.board.querySelector('[data-id="' + ids[i] + '"]') : null; }
  function renderBoard(deal) {
    var g = G(), frag = document.createDocumentFragment();
    els.board.style.setProperty('--cols', g.cols);
    for (var i = 0; i < g.cells.length; i++) {
      var el = makeTile(g, i);
      if (deal && !reduced) { el.classList.add('deal'); el.style.animationDelay = Math.min(i * 16, 700) + 'ms'; }
      frag.appendChild(el);
    }
    els.board.replaceChildren(frag);
    if (deal && !reduced) setTimeout(function () { els.board.querySelectorAll('.deal').forEach(function (t) { t.classList.remove('deal'); t.style.animationDelay = ''; }); }, 1300);
    layoutBoard();
    updatePartners();
  }
  function refreshTiles() {
    var g = G();
    for (var i = 0; i < g.cells.length; i++) {
      var el = tileEl(i); if (!el) continue;
      var keep = el.classList.contains('pop') ? ' pop' : '';
      el.className = tileClass(g, i) + keep;
      el.setAttribute('aria-label', tileLabel(g, i));
      if (g.cells[i].c) el.setAttribute('aria-disabled', 'true'); else el.removeAttribute('aria-disabled');
    }
    updatePartners();
  }
  function updatePartners() {
    var g = G(); if (!els.board) return;
    els.board.querySelectorAll('.partner').forEach(function (e) { e.classList.remove('partner'); });
    if (sel === null || !S.settings.partners || !g.cells[sel] || g.cells[sel].c) return;
    var nb = L.neighbors(g.cells, g.cols, sel);
    nb.forEach(function (k) { if (L.valuesMatch(g.cells[sel].v, g.cells[k].v)) { var el = tileEl(k); if (el) el.classList.add('partner'); } });
  }
  function layoutBoard() {
    if (!els.scroll || screen !== 'game') return;
    var g = G(); if (!g) return;
    var w = els.scroll.clientWidth - Math.round(4 * K), cols = g.cols;
    // 2.0.12: bigger tiles. On a phone the columns are 4px apart and the rows 5px (a tile's lower edge
    // takes 3px of that, so both look alike); on a tablet both are 7px. 2.0.15: all of it times K.
    var wide = w / cols >= 64 * K, gap = Math.round((wide ? 7 : 4) * K);
    var tile = Math.floor((w - gap * (cols - 1)) / cols);
    tile = Math.floor(Math.max(28 * K, Math.min(tile, 74 * K)));
    els.board.style.setProperty('--tile', tile + 'px');
    els.board.style.setProperty('--gap', gap + 'px');
    els.board.style.setProperty('--rgap', Math.round((wide ? 7 : 5) * K) + 'px');
  }
  var idleTimer = 0, almostShown = false;
  function armIdle() {
    clearTimeout(idleTimer);
    if (!els.hint) return;
    els.hint.classList.remove('nudge');
    idleTimer = setTimeout(function () {
      var g = G();
      if (!g || g.over || screen !== 'game' || tut || !$('modal').hidden || paused()) return;
      if (!hint && L.firstPair(g.cells, g.cols) && hintsAvailable(g) > 0) els.hint.classList.add('nudge');
    }, 25000);
  }
  function renderHud() {
    var g = G(); if (!g || !els.title) return;
    armIdle();
    els.title.textContent = g.kind === 'daily' ? tr('dailyOf', { d: fmtDate(g.date, true) }) : tr('level', { n: g.stage });
    els.score.textContent = num(g.score);
    var pr = boardProgress(g);
    var almost = !g.over && pr.remaining > 0 && pr.remaining <= 6 && pr.total >= 14;
    els.bar.parentNode.parentNode.classList.toggle('almost', almost);
    if (almost && !almostShown && g.moves > 0) {
      almostShown = true;
      var bc = center(els.bar.parentNode);
      if (fxOn()) FX.floatText(bc.x, bc.y + 30, tr('almost'), 'praise');
    }
    els.bar.style.width = pr.percent + '%';
    els.pct.textContent = pr.percent + '%';
    $('gBar').setAttribute('role', 'progressbar'); $('gBar').setAttribute('aria-valuenow', String(pr.percent));
    $('gBar').setAttribute('aria-valuemin', '0'); $('gBar').setAttribute('aria-valuemax', '100'); $('gBar').setAttribute('aria-label', tr('cleared', { n: pr.percent }));
    els.undo.disabled = g.over || !g.hist.length || busy;
    els.hint.disabled = g.over || busy;
    var left = addsLeft(g);
    els.add.disabled = g.over || busy;
    els.addBadge.textContent = left === Infinity ? '∞' : String(Math.max(0, left));
    els.addBadge.style.visibility = left <= 0 ? 'hidden' : 'visible';
    var h = hintsAvailable(g);
    els.hintBadge.textContent = h > 99 ? '99+' : String(h);
    els.hintBadge.className = 'badge ' + (freeHintsLeft(g) > 0 ? 'blue' : h > 0 ? 'green' : '');
    els.hintBadge.style.visibility = h > 0 ? 'visible' : 'hidden';
  }
  function setCombo(n, pop) {
    if (!els.combo) return;
    if (n >= 2) {
      els.combo.textContent = tr('combo', { n: n });
      els.combo.classList.add('on');
      if (pop) { els.combo.classList.remove('pop'); void els.combo.offsetWidth; els.combo.classList.add('pop'); }
    } else els.combo.classList.remove('on');
  }
  function bumpScore() { if (!els.score) return; els.score.classList.remove('bump'); void els.score.offsetWidth; els.score.classList.add('bump'); }

  /* ---------------------------------------------------------------- start / resume */
  function levelGame(stage) {
    var cols = stage === 1 && !S.settings.tutorialSeen ? 7 : S.settings.cols;
    return makeGame('classic', cols, L.levelCells(stage, cols), { stage: stage, maxAdds: L.addsForLevel(stage) });
  }
  function startLevel(stage, fresh) {
    if (pendingReward) return;
    closeModal(true);
    var g = S.slots.classic;
    if (fresh || !g || g.stage !== stage || (g.over && g.won)) { g = levelGame(stage); S.slots.classic = g; }
    S.active = 'classic';
    enterGame(true);
    if (stage === 1 && !S.settings.tutorialSeen && g.moves === 0 && g.cols === 7) setTimeout(startIntro, 1300);
    save();
  }
  function startDaily(key) {
    if (pendingReward) return;
    closeModal(true);
    var g = S.slots.daily;
    if (!g || g.date !== key || (g.over && S.stats.daily[key])) {
      g = makeGame('daily', L.DAILY_COLS, L.dailyCells(key, 30), { date: key, maxAdds: L.DAILY_ADDS });
      S.slots.daily = g;
    }
    S.active = 'daily';
    enterGame(true);
    save();
  }
  function enterGame(deal) {
    var g = G();
    if (!g.over && L.fullRows(g.cells, g.cols).length) L.removeRows(g.cells, g.cols);
    endTutorial(false);
    sel = null; hint = null; busy = false; almostShown = false;
    g.combo = 0;
    assignIds(g);
    if (g.kind === 'classic') setScene(L.chapterOf(g.stage).index);
    buildGameScreen();
    showScreen('game');
    renderBoard(deal);
    renderHud(); setCombo(0);
    if (deal) {
      sfx('deal');
      var chx = g.kind === 'classic' ? L.chapterOf(g.stage) : null;
      banner(g.kind === 'daily' ? tr('daily') : (chx && chx.position === 1 && g.stage > 1 ? tr('chapterStart', { n: chx.number, name: chapterName(chx.index) }) : tr('level', { n: g.stage })), true);
      // The first board with fewer additions says so (levels 11 and 31).
      if (g.kind === 'classic' && S.settings.mode !== 'relaxed' && g.moves === 0 && g.adds === 0 && g.stage > 1 &&
        g.maxAdds && L.addsForLevel(g.stage - 1) > g.maxAdds) {
        setTimeout(function () { if (G() === g && screen === 'game') toast(tr('fewerAdds', { n: g.maxAdds }), 3200); }, 1400);
      }
    }
    if (g.over) setTimeout(function () { if (g.won) openWin(g, true); else openLose(g); }, 500);
    else if (!g.cells.length) setTimeout(function () { if (G() === g && !g.over && screen === 'game') win(); }, 500);
    else setTimeout(checkStuck, 700);
  }

  /* ---------------------------------------------------------------- tapping */
  function onTile(i, ev) {
    var g = G();
    if (!g || g.over || busy || pendingReward || !$('modal').hidden) return;
    var cell = g.cells[i]; if (!cell) return;
    if (tut && !tutAllows(i)) { tutNudge(); return; }
    if (cell.c) { sfx('tap', { gain: 0.5 }); return; }
    if (hint) { hint = null; }
    if (sel === null) {
      sel = i; sfx('select' + (1 + (Math.random() * 3 | 0))); buzz('tick');
      refreshTiles(); tutAfterSelect(i); return;
    }
    if (sel === i) { sel = null; sfx('deselect'); buzz('tick'); refreshTiles(); return; }
    if (L.canPair(g.cells, g.cols, sel, i)) { doPair(sel, i); return; }
    // invalid: explain once, gently
    var a = sel, why = L.valuesMatch(g.cells[a].v, cell.v) ? 'notConnectedWhy' : 'notMatchWhy';
    g.combo = 0; setCombo(0);
    sfx('error'); buzz('error');
    [a, i].forEach(function (k) { var el = tileEl(k); if (el) { el.classList.remove('bad'); void el.offsetWidth; el.classList.add('bad'); setTimeout(function () { el.classList.remove('bad'); }, 420); } });
    toast(tr(why));
    sel = i; refreshTiles();
  }

  function doPair(i, j) {
    var g = G();
    snap(g);
    var gap = L.pairGap(g.cells, g.cols, i, j);
    g.combo = (g.combo || 0) + 1;
    g.bestCombo = Math.max(g.bestCombo || 0, g.combo);
    S.stats.bestCombo = Math.max(S.stats.bestCombo, g.combo);
    var pts = L.pairPoints(gap, g.combo);
    var fiveFive = g.cells[i].v === 5 && g.cells[j].v === 5;
    var vi = g.cells[i].v, vj = g.cells[j].v;
    g.cells[i].c = true; g.cells[j].c = true; g.moves++; g.score += pts;
    S.meta.pairsTotal++;
    sel = null; hint = null;
    // feedback
    var ei = tileEl(i), ej = tileEl(j);
    sfx('match' + Math.min(9, g.combo - 1));
    if (g.combo === 5 || g.combo === 10 || (g.combo > 10 && g.combo % 5 === 0)) sfx('combo', { delay: 0.08 });
    buzz(g.combo >= 5 ? 'click' : 'tick');
    [ei, ej].forEach(function (el) { if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); setTimeout(function () { el.classList.remove('pop'); }, 450); } });
    refreshTiles();
    if (ei && ej && fxOn()) {
      var a = center(ei), b = center(ej);
      FX.trail(a.x, a.y, b.x, b.y, FX_COLORS[vi - 1], 0.45);
      FX.burst(a.x, a.y, { count: 10 + Math.min(10, g.combo), colors: [FX_COLORS[vi - 1], '#FFFFFF', '#FFE08A'], speed: 230, size: 4.5, life: 0.75 });
      FX.burst(b.x, b.y, { count: 10 + Math.min(10, g.combo), colors: [FX_COLORS[vj - 1], '#FFFFFF', '#FFE08A'], speed: 230, size: 4.5, life: 0.75 });
      FX.ring(a.x, a.y, FX_COLORS[vi - 1], a.w * 0.9, 0.45); FX.ring(b.x, b.y, FX_COLORS[vj - 1], b.w * 0.9, 0.45);
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 10;
      FX.floatText(mx, my, PLUS + pts, gap > 0 ? 'gold' : '');
      if (g.combo >= 3 && (g.combo === 3 || g.combo % 2 === 1)) {
        var words = tr('praise');
        FX.floatText(window.innerWidth / 2, Math.max(120 * K, my - 70 * K), words[Math.min(words.length - 1, Math.floor((g.combo - 3) / 2))], 'praise');
      }
    }
    setCombo(g.combo, true);
    bumpScore();
    renderHud();
    if (tut) tutAfterPair(i, j);
    // rows
    var rows = L.fullRows(g.cells, g.cols);
    if (rows.length) clearRows(rows, fiveFive);
    else afterMove(fiveFive);
  }

  function clearRows(rows, fiveFive) {
    var g = G();
    busy = true; renderHud();
    var rowTiles = [];
    rows.forEach(function (r, ri) {
      for (var k = r * g.cols; k < Math.min((r + 1) * g.cols, g.cells.length); k++) {
        var el = tileEl(k); if (el) { rowTiles.push(el); el.style.animationDelay = ((k - r * g.cols) * 35 + ri * 60) + 'ms'; el.classList.add('wave'); }
      }
    });
    var bonus = rows.length * L.SCORE.row;
    g.score += bonus; S.meta.rowsTotal += rows.length; g.rows = (g.rows || 0) + rows.length;
    setTimeout(function () { sfx('row'); buzz([20, 40, 30]); }, 60);
    if (fxOn() && rowTiles.length) {
      var first = center(rowTiles[0]), lastT = center(rowTiles[rowTiles.length - 1]);
      for (var s = 0; s < rowTiles.length; s += 2) { var c = center(rowTiles[s]); FX.sparkle(c.x, c.y, { count: 5 }); }
      FX.floatText((first.x + lastT.x) / 2, first.y - 6, (rows.length > 1 ? tr('rowsClear', { n: rows.length }) : tr('rowClear')) + ' ' + PLUS + bonus, 'big');
    }
    function stale() {
      if (G() === g && screen === 'game') return false;
      // The player left during the animation: finish the removal, and record a cleared board now.
      L.removeRows(g.cells, g.cols);
      if (G() === g) busy = false;
      if (!g.cells.length && !g.over && !g.practice) { S.meta.lastFiveFive = !!fiveFive; settleWin(g); }
      save();
      return true;
    }
    setTimeout(function () {
      if (G() !== g || screen !== 'game') { if (!stale()) busy = false; return; }
      rowTiles.forEach(function (el) { el.style.animationDelay = ''; el.classList.remove('wave'); el.classList.add('vanish'); });
      setTimeout(function () {
        if (stale()) return;
        // FLIP: remember positions of surviving tiles, remove rows, animate the shift
        var before = {};
        els.board.querySelectorAll('.tile').forEach(function (el) { if (!el.classList.contains('vanish')) before[el.getAttribute('data-id')] = el.getBoundingClientRect().top; });
        var drop = {};
        rows.forEach(function (r) { for (var k = r * g.cols; k < Math.min((r + 1) * g.cols, g.cells.length); k++) drop[k] = true; });
        ids = ids.filter(function (_, k) { return !drop[k]; });
        L.removeRows(g.cells, g.cols);
        rowTiles.forEach(function (el) { if (el.parentNode) el.parentNode.removeChild(el); });
        els.board.querySelectorAll('.tile').forEach(function (el) {
          var id = el.getAttribute('data-id');
          if (before[id] == null || reduced) return;
          var dy = before[id] - el.getBoundingClientRect().top;
          if (Math.abs(dy) > 1) {
            el.style.transition = 'none'; el.style.transform = 'translateY(' + dy + 'px)';
            requestAnimationFrame(function () { el.style.transition = 'transform .32s cubic-bezier(.3,1.3,.5,1)'; el.style.transform = ''; setTimeout(function () { el.style.transition = ''; }, 360); });
          }
        });
        busy = false;
        refreshTiles(); renderHud();
        afterMove(fiveFive);
      }, reduced ? 0 : 330);
    }, reduced ? 0 : 360);
  }

  function afterMove(fiveFive) {
    var g = G();
    if (!g.cells.length) { S.meta.lastFiveFive = !!fiveFive; win(); return; }
    checkAch();
    save();
    checkStuck();
  }

  function checkStuck() {
    // A delayed check can fire before the rows drop and open new diagonals. afterMove checks again.
    var g = G(); if (!g || g.over || busy || screen !== 'game') return false;
    els.add.classList.remove('attn');
    if (!L.liveCount(g.cells)) { L.removeRows(g.cells, g.cols); if (!g.cells.length) { win(); return true; } }
    if (L.firstPair(g.cells, g.cols)) return false;
    if (!L.canAppendRemaining(g.cells)) { toast(tr('boardLimit'), 3500); return true; }
    if (addsLeft(g) > 0) {
      els.add.classList.add('attn');
      if (!S.meta.tipAdd || tut) { S.meta.tipAdd = true; showCoachAt(els.add, tr('tutAdd')); }
      else toast(tr('noPairs'));
      return true;
    }
    lose(); return true;
  }

  /* ---------------------------------------------------------------- add / hint / undo */
  function onAdd() {
    var g = G(); if (!g || g.over || busy || pendingReward) return;
    if (tut && tut.step < tut.steps.length) { tutNudge(); return; }
    hideCoach();
    if (!L.canAppendRemaining(g.cells)) { toast(tr('boardLimit'), 3500); return; }
    if (addsLeft(g) <= 0) { toast(tr('noAddsLeft')); if (!L.firstPair(g.cells, g.cols)) lose(); return; }
    snap(g);
    var start = g.cells.length;
    var n = L.appendRemaining(g.cells); g.adds++;
    g.combo = 0; setCombo(0);
    for (var k = 0; k < n; k++) ids.push(nextId++);
    sel = null; hint = null;
    sfx('add'); buzz('click');
    var frag = document.createDocumentFragment();
    for (var i = start; i < g.cells.length; i++) {
      var el = makeTile(g, i);
      if (!reduced) { el.classList.add('deal'); el.style.animationDelay = Math.min((i - start) * 38, 900) + 'ms'; }
      frag.appendChild(el);
    }
    els.board.appendChild(frag);
    var ticks = Math.min(n, 14);
    for (var t = 0; t < ticks; t++) sfx('tick', { delay: 0.12 + t * 0.045, rate: 1 + t * 0.035, gain: 0.7 });
    setTimeout(function () { els.board.querySelectorAll('.deal').forEach(function (x) { x.classList.remove('deal'); x.style.animationDelay = ''; }); }, 1400);
    els.add.classList.remove('attn');
    refreshTiles(); renderHud();
    setTimeout(function () { els.scroll.scrollTo({ top: els.scroll.scrollHeight, behavior: reduced ? 'auto' : 'smooth' }); }, 60);
    save();
    if (!L.firstPair(g.cells, g.cols)) setTimeout(checkStuck, 600);
    if (tut) tutAfterAdd();
  }
  function showHint(p) {
    var g = G();
    hint = p; sel = null; g.usedHint = true;
    hintMemo = { game: g, moves: g.moves, adds: g.adds, len: g.cells.length, p: [p[0], p[1]] };
    sfx('hint'); buzz('tick');
    refreshTiles(); renderHud(); save();
    var el = tileEl(p[0]);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    setTimeout(function () {
      var e1 = tileEl(p[0]); if (e1 && fxOn()) { var c = center(e1); FX.sparkle(c.x, c.y, { count: 8, colors: ['#BFD7FF', '#FFFFFF', '#6FA4FF'] }); }
    }, 250);
  }
  var hintMemo = null;
  function onHint() {
    var g = G(); if (!g || g.over || busy || pendingReward) return;
    if (tut) { tutNudge(); return; }
    // The same board position never pays twice for the same hint.
    var m = hintMemo;
    if (m && m.game === g && m.moves === g.moves && m.adds === g.adds && m.len === g.cells.length && L.canPair(g.cells, g.cols, m.p[0], m.p[1])) { showHint(m.p); return; }
    var p = L.firstPair(g.cells, g.cols);
    if (!p) { checkStuck(); return; }
    if (freeHintsLeft(g) > 0) { g.hints = (g.hints || 0) + 1; showHint(p); return; }
    if (S.wallet.bonus > 0) { S.wallet.bonus--; showHint(p); toast(tr('hintFromWallet', { n: walletHints() })); return; }
    if (S.ent.hints > 0 && P.info.nativeWallet) {
      if (nat('spendHint') === true) { S.ent.hints--; showHint(p); toast(tr('hintFromWallet', { n: walletHints() })); return; }
      S.ent.hints = 0; renderHud();
    }
    openHintOffer();
  }
  function onUndo() {
    var g = G(); if (!g || g.over || busy || pendingReward || !g.hist.length) return;
    if (tut) { tutNudge(); return; }
    var s = JSON.parse(g.hist.pop());
    // A width change can align previously crossed cells into a whole row. Drop it without a bonus.
    L.removeRows(s.cells, g.cols);
    // Lifetime counters (and the achievements built on them) must not grow from pair + undo loops.
    S.meta.pairsTotal = Math.max(0, S.meta.pairsTotal - Math.max(0, g.moves - s.moves));
    S.meta.rowsTotal = Math.max(0, S.meta.rowsTotal - Math.max(0, (g.rows || 0) - (s.rows || 0)));
    g.cells = s.cells; g.adds = s.adds; g.score = s.score; g.moves = s.moves; g.rows = s.rows || 0; g.over = false;
    g.combo = 0; setCombo(0);
    sel = null; hint = null;
    sfx('undo'); buzz('tick');
    assignIds(g);
    renderBoard(false);
    if (!reduced) els.board.querySelectorAll('.tile:not(.cl)').forEach(function (el) { el.classList.add('flash'); setTimeout(function () { el.classList.remove('flash'); }, 520); });
    renderHud(); save();
    els.add.classList.remove('attn');
  }

  /* ---------------------------------------------------------------- win / lose */
  function adBreakAllowed(g) {
    if (!APP || !P.canAds || S.ent.noAds || g.kind !== 'classic') return false;
    if ((g.stage || 0) < AD_MIN_LEVEL) return false;
    var now = Date.now();
    if (now - S.meta.installedAt < AD_GRACE_MS) return false;
    if (now - S.meta.lastInterstitial < AD_GAP_MS) return false;
    return S.meta.winsSinceAd >= AD_EVERY_WINS;
  }
  var winInfo = null;
  /* Records a cleared board: stats, stars, chapter and daily rewards. Works for a board that is not on screen. */
  function settleWin(g) {
    g.over = true; g.won = true;
    if (g.kind === 'classic' && !S.settings.tutorialSeen) S.settings.tutorialSeen = true;
    var left = addsLeft(g), stars = L.starsFor(g.adds);
    var bonus = L.clearBonus(left);
    g.score += bonus;
    S.meta.lastWinNoAdds = g.adds === 0; S.meta.lastWinNoHints = !g.usedHint;
    S.meta.winsTotal++; S.stats.played++;
    var info = { stars: stars, bonus: bonus, best: false, chapterDone: false, level: g.stage, kind: g.kind, prevTier: null, tier: null };
    if (g.kind === 'classic') {
      var rec = S.stats.levels[g.stage];
      info.best = !rec || g.score > rec.s;
      S.stats.levels[g.stage] = { st: Math.max(stars, rec ? rec.st : 0), s: Math.max(g.score, rec ? rec.s : 0) };
      if (g.stage === S.stats.stage) {
        S.stats.stage++; S.stats.cleared++;
        var ch = L.chapterOf(g.stage);
        if (g.stage === ch.end && !S.chapters[ch.number]) { S.chapters[ch.number] = true; S.wallet.bonus += 3; info.chapterDone = ch.number; }
      } else S.stats.cleared++;
      S.stats.best = Math.max(S.stats.best, g.score);
      S.meta.winsSinceAd++;
    } else {
      recordDaily(g, info);
    }
    S.stats.stars = Object.keys(S.stats.levels).reduce(function (n, k) { return n + S.stats.levels[k].st; }, 0);
    checkAch(); saveNow(); cloudSave(false);
    return info;
  }
  function win() {
    var g = G();
    busy = false;
    if (g.practice) {
      g.over = true; g.won = true;
      sfx('win'); A.duck(0.25, 3); buzz('success');
      if (fxOn()) FX.confetti({ count: 90 });
      banner(tr('perfect'));
      setTimeout(function () {
        openModal('win', '<div class="ribbon">' + esc(tr('perfect')) + '</div><div class="stars">' + starSVG(true) + starSVG(true) + starSVG(true) + '</div>' +
          '<div class="stack"><button class="btn" data-act="play">' + ICON.play + esc(tr('level', { n: S.stats.stage })) + '</button><button class="btn ghost small" data-act="home">' + ICON.home + esc(tr('home')) + '</button></div>', false);
      }, reduced ? 300 : 1400);
      return;
    }
    var info = settleWin(g), stars = info.stars;
    winInfo = info;
    // celebration on the board itself first
    sfx('win'); A.duck(0.25, 3.2); buzz('success');
    renderHud(); setCombo(0);
    if (fxOn()) {
      FX.confetti({ count: 110 });
      var r = els.scroll.getBoundingClientRect();
      [[0.3, 0.35], [0.7, 0.3], [0.5, 0.55]].forEach(function (p, k) {
        setTimeout(function () { FX.firework(r.left + r.width * p[0], r.top + r.height * p[1], [FX_COLORS[(k * 3) % 9], '#FFFFFF', FX_COLORS[(k * 3 + 4) % 9]]); }, 250 + k * 280);
      });
    }
    var words = tr('praise');
    banner(g.kind === 'daily' ? tr('dailySolved') : (stars === 3 ? tr('perfect') : words[(Math.random() * words.length) | 0]));
    setTimeout(function () { if (G() === g && g.over) afterBoard(g); }, reduced ? 300 : 1500);
  }
  function recordDaily(g, info) {
    var d = S.stats.daily;
    if (!d[g.date]) d[g.date] = { m: g.moves, a: g.adds, s: g.score, t: todayKey() };
    S.stats.streak = L.dailyStreak(d, todayKey());
    S.stats.bestStreak = Math.max(S.stats.bestStreak, S.stats.streak);
    S.stats.lastDaily = g.date;
    var p = g.date.split('-').map(Number), mk = L.monthKey(p[0], p[1] - 1);
    var prog = L.monthProgress(d, p[0], p[1] - 1);
    var order = { bronze: 1, silver: 2, gold: 3 };
    var had = S.trophies[mk] || null;
    if (prog.tier && (!had || order[prog.tier] > order[had])) {
      S.trophies[mk] = prog.tier;
      var reward = { bronze: 1, silver: 2, gold: 3 }[prog.tier];
      S.wallet.bonus += reward;
      if (info) { info.tier = prog.tier; info.month = mk; info.reward = reward; }
    }
  }
  function lose() {
    var g = G(); g.over = true; g.won = false; busy = false;
    S.stats.losses++; S.stats.played++;
    sfx('lose'); buzz([40, 60, 40]);
    renderHud(); save();
    setTimeout(function () { if (G() === g && g.over && !g.won) openLose(g); }, 500);
  }
  function openWin(g, restored) {
    var info = winInfo && !restored ? winInfo : { stars: L.starsFor(g.adds), bonus: 0, best: false, kind: g.kind, level: g.stage };
    winInfo = null;
    var daily = g.kind === 'daily';
    var ch = !daily ? L.chapterOf(g.stage) : null;
    var chDone = ch ? Math.max(0, Math.min(ch.size, S.stats.stage - ch.start)) : 0;
    var extra = '';
    if (daily) {
      var p = g.date.split('-').map(Number), prog = L.monthProgress(S.stats.daily, p[0], p[1] - 1);
      extra = '<div class="reward-row">' + cupSVG(prog.tier || 'none') + '<div class="grow">' + esc(tr('monthTrophy', { m: dict().months[p[1] - 1] })) + ' · ' + esc(tr('daysDone', { n: prog.done, t: prog.total })) +
        '<div class="bar"><i style="width:' + Math.round(prog.done * 100 / prog.total) + '%"></i></div></div></div>';
    } else if (ch && !info.chapterDone) {
      var nch = L.chapterOf(S.stats.stage);
      var cd = nch.index === ch.index ? chDone : ch.size;
      extra = '<div class="reward-row">' + cupSVG('none') + '<div class="grow">' + esc(chapterName(ch.index)) + ' · ' + cd + '/' + ch.size + '<div class="bar"><i style="width:' + Math.round(cd * 100 / ch.size) + '%"></i></div></div></div>';
    }
    var nudge = '';
    var rm = P.products[PRODUCT_NO_ADS];
    if (APP && !S.ent.noAds && rm && (S.meta.adsSeen || 0) >= NUDGE_AFTER_ADS && S.meta.winsTotal % 5 === 0) nudge = '<button class="link" data-act="buy-noads">' + esc(tr('nudgeNoAds', { p: rm.price })) + '</button>';
    var html = '<div class="ribbon">' + esc(daily ? tr('dailySolved') : tr('levelComplete', { n: g.stage })) + '</div>' +
      '<div class="stars">' + starSVG(false) + starSVG(false) + starSVG(false) + '</div>' +
      '<div class="big-score" id="winScore">0</div><div class="score-label">' + esc(tr('score')) + '</div>' + (info.best && !daily ? '<span class="new-best">' + esc(tr('newBest')) + '</span>' : '') +
      '<p style="margin-top:10px">' + esc(tr('starsTip')) + '</p>' + extra +
      '<div class="stack">' + (daily ? '<button class="btn" data-act="daily-cal">' + ICON.cal + esc(tr('daily')) + '</button><button class="btn blue small" data-act="share">' + ICON.share + esc(tr('share')) + '</button>' :
        '<button class="btn" data-act="next">' + esc(tr('next')) + ICON.play + '</button>') +
      '<button class="btn ghost small" data-act="home">' + ICON.home + esc(tr('home')) + '</button>' + nudge + '</div>';
    openModal('win', html, false);
    // stars one by one, score count-up
    var starsEl = document.querySelectorAll('#modalCard .star');
    for (var k = 0; k < 3; k++) (function (k) {
      setTimeout(function () {
        if (!starsEl[k] || k >= info.stars) return;
        starsEl[k].outerHTML = starSVG(true);
        sfx('star' + (k + 1)); buzz('tick');
        var s = document.querySelectorAll('#modalCard .star')[k];
        if (s && fxOn()) { var c = center(s); FX.sparkle(c.x, c.y, { count: 12 }); FX.ring(c.x, c.y, '#FFD24A', 60, 0.5); }
      }, 350 + k * 380);
    }(k));
    countUp($('winScore'), g.score, 900, 400);
    if (!restored) {
      if (info.chapterDone) queueModal(function () { openChapterDone(info.chapterDone); });
      if (info.tier) queueModal(function () { openTrophy(info.month, info.tier, info.reward); });
      queueThemeUnlocks();
    }
    maybeReview();
  }
  function countUp(el, target, ms, delay) {
    if (!el) return;
    if (reduced) { el.textContent = num(target); return; }
    var t0 = 0, lastTick = 0;
    setTimeout(function () {
      function step(ts) {
        if (!t0) t0 = ts;
        var k = Math.min(1, (ts - t0) / ms), v = Math.round(target * (1 - Math.pow(1 - k, 3)));
        el.textContent = num(v);
        if (ts - lastTick > 70 && k < 1) { lastTick = ts; sfx('tick', { gain: 0.35, rate: 0.9 + k * 0.6 }); }
        if (k < 1 && document.body.contains(el)) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }, delay || 0);
  }
  function openLose(g) {
    var video = '';
    if (g.kind === 'classic' && APP && P.canAds && !S.ent.noAds && L.canAppendRemaining(g.cells) && (g.videoAdds || 0) < MAX_VIDEO_ADDS && nat('isRewardedReady') === true) {
      video = '<button class="btn gold" data-act="rw-add">' + ICON.video + esc(tr('watchAdd')) + '</button>';
    }
    var html = '<div class="ribbon gray">' + esc(tr('outOfMoves')) + '</div><p>' + esc(tr('outBody')) + '</p>' +
      (g.kind === 'classic' && S.settings.mode === 'classic' ? '<p style="font-size:.85em">' + esc(tr('relaxedTip')) + '</p>' : '') +
      '<div class="stack">' + video + '<button class="btn' + (video ? ' blue' : '') + '" data-act="retry">' + ICON.undo + esc(tr('tryAgain')) + '</button>' +
      '<button class="btn ghost small" data-act="home">' + ICON.home + esc(tr('home')) + '</button></div>';
    openModal('lose', html, false);
  }
  function nextLevel() {
    closeModal(true);
    startLevel(S.stats.stage, true);
  }
  /* A cleared board: the ad break, when it is due, and then the level-complete card. Since 2.0.16 the break comes here,
   * right after the celebration and before the card, and "Next" on the card starts the next level at once: AdMob
   * recommends an interstitial between levels before the break page and its Next button, and Google Play does not allow
   * an ad that comes after a tap before the tap's action. The short "Ad break" notice stays, so a tap meant for the board
   * cannot land on the ad. */
  function afterBoard(g) {
    if (g.kind === 'classic' && adBreakAllowed(g)) {
      A.pause(); FX.clear();
      pendingInterstitial = true;
      openModal('adbreak', '<div class="ribbon blue">' + esc(tr('adBreak')) + '</div><p>' + esc(tr('adBreakBody')) + '</p>', false);
      adBreakTimer = setTimeout(function () {
        adBreakTimer = 0;
        if (!pendingInterstitial) return;
        if (nat('showInterstitial', 'board_end') === true) {
          S.meta.lastInterstitial = Date.now(); S.meta.winsSinceAd = 0; S.meta.adsSeen = (S.meta.adsSeen || 0) + 1; save();
          interstitialTimer = setTimeout(afterInterstitial, 90000);
          return;
        }
        afterInterstitial();
      }, AD_BREAK_NOTICE_MS);
      return;
    }
    openWin(g, false);
  }
  var pendingInterstitial = false, interstitialTimer = 0, adBreakTimer = 0;
  function afterInterstitial() {
    if (!pendingInterstitial) return;
    pendingInterstitial = false; clearTimeout(interstitialTimer); clearTimeout(adBreakTimer); adBreakTimer = 0;
    if (modalKind === 'adbreak') closeModal(true);
    if (!paused()) A.resume();
    var g = G();
    if (g && g.over && g.won) openWin(g, false);
  }
  /* 2.0.19: a second request, once, after a week with the game and twenty wins. The first comes after four wins, when the
   * player has hardly met the game. Google decides whether its rating sheet shows. */
  var REVIEW_AGAIN_MS = 7 * 24 * 3600 * 1000, REVIEW_AGAIN_WINS = 20;
  function maybeReview() {
    if (!APP) return;
    if (!S.meta.reviewAsked && S.meta.winsTotal >= 4) { S.meta.reviewAsked = true; save(); setTimeout(function () { nat('requestReview'); }, 1800); return; }
    if (S.meta.reviewAsked && !S.meta.reviewAgain && S.meta.winsTotal >= REVIEW_AGAIN_WINS && Date.now() - S.meta.installedAt >= REVIEW_AGAIN_MS) {
      S.meta.reviewAgain = true; save(); setTimeout(function () { nat('requestReview'); }, 1800);
    }
  }

  /* ================================================================ rewards: achievements, chapters, themes, gifts */
  var ACH = [
    ['first_pair', 'pair', function () { return S.meta.pairsTotal >= 1; }, function () { return [S.meta.pairsTotal, 1]; }],
    ['first_row', 'row', function () { return S.meta.rowsTotal >= 1; }, function () { return [S.meta.rowsTotal, 1]; }],
    ['first_board', 'board', function () { return S.stats.cleared >= 1; }, function () { return [S.stats.cleared, 1]; }],
    ['first_daily', 'daily', function () { return dailyCount() >= 1; }, function () { return [dailyCount(), 1]; }],
    ['no_adds', 'special', function () { return !!S.meta.lastWinNoAdds; }, null],
    ['no_hints', 'special', function () { return !!S.meta.lastWinNoHints; }, null],
    ['combo_5', 'pair', function () { return S.stats.bestCombo >= 5; }, function () { return [S.stats.bestCombo, 5]; }],
    ['boards_5', 'board', function () { return S.stats.cleared >= 5; }, function () { return [S.stats.cleared, 5]; }],
    ['board_10', 'board', function () { return S.stats.stage >= 10; }, function () { return [S.stats.stage, 10]; }],
    ['combo_10', 'pair', function () { return S.stats.bestCombo >= 10; }, function () { return [S.stats.bestCombo, 10]; }],
    ['chapter_1', 'board', function () { return S.stats.stage > 20; }, function () { return [S.stats.stage - 1, 20]; }],
    ['boards_25', 'board', function () { return S.stats.cleared >= 25; }, function () { return [S.stats.cleared, 25]; }],
    ['streak_7', 'streak', function () { return S.stats.bestStreak >= 7 || S.stats.streak >= 7; }, function () { return [Math.max(S.stats.bestStreak, S.stats.streak), 7]; }],
    ['gift_7', 'streak', function () { return S.gift.best >= 7; }, function () { return [S.gift.best, 7]; }],
    ['daily_10', 'daily', function () { return dailyCount() >= 10; }, function () { return [dailyCount(), 10]; }],
    ['rows_100', 'row', function () { return S.meta.rowsTotal >= 100; }, function () { return [S.meta.rowsTotal, 100]; }],
    ['board_50', 'board', function () { return S.stats.stage >= 50; }, function () { return [S.stats.stage, 50]; }],
    ['boards_100', 'board', function () { return S.stats.cleared >= 100; }, function () { return [S.stats.cleared, 100]; }],
    ['pairs_1000', 'pair', function () { return S.meta.pairsTotal >= 1000; }, function () { return [S.meta.pairsTotal, 1000]; }],
    ['share_result', 'special', function () { return S.meta.shares >= 1; }, null],
    ['perfect_ten', 'special', function () { return !!S.meta.lastFiveFive; }, null],
    ['trophy_gold', 'daily', function () { return Object.keys(S.trophies).some(function (k) { return S.trophies[k] === 'gold'; }); }, null],
    ['streak_30', 'streak', function () { return S.stats.bestStreak >= 30 || S.stats.streak >= 30; }, function () { return [Math.max(S.stats.bestStreak, S.stats.streak), 30]; }],
    ['daily_100', 'daily', function () { return dailyCount() >= 100; }, function () { return [dailyCount(), 100]; }],
    ['boards_500', 'board', function () { return S.stats.cleared >= 500; }, function () { return [S.stats.cleared, 500]; }],
    ['pairs_10000', 'pair', function () { return S.meta.pairsTotal >= 10000; }, function () { return [S.meta.pairsTotal, 10000]; }]
  ];
  function dailyCount() { return Object.keys(S.stats.daily).length; }
  function unclaimedCount() { return ACH.filter(function (a) { return S.ach[a[0]] && !S.achClaimed[a[0]]; }).length; }
  function checkAch() {
    var fresh = [];
    ACH.forEach(function (a) {
      if (!S.ach[a[0]] && a[2]()) { S.ach[a[0]] = Date.now(); nat('unlockAchievement', a[0]); fresh.push(a[0]); }
    });
    fresh.forEach(function (key) { noticeQueue.push(key); });
    if (fresh.length && !noticeBusy) setTimeout(nextNotice, 900);
    return fresh.length > 0;
  }
  var noticeQueue = [], noticeBusy = false;
  function nextNotice() {
    if (!noticeQueue.length) { noticeBusy = false; return; }
    noticeBusy = true;
    var keys = noticeQueue.splice(0, noticeQueue.length > 2 ? noticeQueue.length : 1);
    var d = dict(), el = $('notice');
    var title = (d.achTitle[keys[0]] || keys[0]) + (keys.length > 1 ? '  +' + (keys.length - 1) : '');
    var kind = (ACH.filter(function (a) { return a[0] === keys[0]; })[0] || [0, 'special'])[1];
    el.innerHTML = medalSVG(kind, true) + '<div><small>' + esc(tr('achUnlocked')) + '</small><b>' + esc(title) + '</b></div>';
    if (!paused()) { sfx('achieve', { gain: 0.8 }); buzz('success'); }
    el.classList.add('on');
    setTimeout(function () { el.classList.remove('on'); setTimeout(nextNotice, 500); }, 2600);
    if (screen === 'home') renderHome();
  }
  function claimAch(key, btn) {
    if (!S.ach[key] || S.achClaimed[key]) return;
    S.achClaimed[key] = true; S.wallet.bonus += 1; save();
    sfx('coin'); buzz('click');
    if (btn && fxOn()) { var c = center(btn); FX.sparkle(c.x, c.y, { count: 14 }); FX.floatText(c.x, c.y - 10, tr('plusHint'), 'gold'); }
    renderTrophies('ach');
  }
  function openChapterDone(number) {
    sfx('achieve'); A.duck(0.3, 2.5);
    if (fxOn()) FX.rain({ count: 80 });
    var html = '<div class="ribbon">' + esc(tr('chapterComplete')) + '</div>' + cupSVG('gold', 'big-cup') +
      '<h2 id="modalTitle">' + esc(tr('chapterTrophy', { name: chapterName(number - 1) })) + '</h2>' +
      '<div class="prize">' + ICON.bulb + '<span>' + esc(tr('plusHints', { n: 3 })) + '</span></div>' +
      '<p>' + esc(tr('chapter', { n: number + 1 }) + ': ' + chapterName(number)) + '</p>' +
      '<div class="stack"><button class="btn" data-act="close">' + esc(tr('gotIt')) + '</button></div>';
    openModal('chapter', html, true);
    var cup = document.querySelector('#modalCard .big-cup'); if (cup) { cup.style.width = '120px'; cup.style.height = '120px'; cup.style.margin = '0 auto'; }
  }
  function openTrophy(month, tier, reward) {
    var p = month.split('-').map(Number);
    sfx('achieve');
    var html = '<div class="ribbon blue">' + esc(tr('trophyEarned')) + '</div>' + cupSVG(tier, 'big-cup') +
      '<h2 id="modalTitle">' + esc(tr('monthTrophy', { m: dict().months[p[1] - 1] })) + ' · ' + esc(tr(tier)) + '</h2>' +
      '<div class="prize">' + ICON.bulb + '<span>' + esc(hintsText(reward)) + '</span></div>' +
      '<div class="stack"><button class="btn" data-act="close">' + esc(tr('gotIt')) + '</button></div>';
    openModal('trophy', html, true);
    var cup = document.querySelector('#modalCard .big-cup'); if (cup) { cup.style.width = '120px'; cup.style.height = '120px'; cup.style.margin = '0 auto'; }
    if (fxOn()) FX.confetti({ count: 70 });
  }
  function themeUnlocked(t) {
    if (!t.level && !t.daily) return true;
    if (t.level) return S.stats.stage > t.level;
    return dailyCount() >= t.daily;
  }
  function queueThemeUnlocks() {
    THEMES.forEach(function (t) {
      if ((t.level || t.daily) && themeUnlocked(t) && S.seenThemes.indexOf(t.id) < 0) {
        S.seenThemes.push(t.id); save();
        queueModal(function () {
          sfx('gift');
          var html = '<div class="ribbon blue">' + esc(tr('themeUnlocked', { name: tr(t.key) })) + '</div>' +
            '<div class="themes" style="grid-template-columns:1fr;justify-items:center">' + themeSwatch(t, true) + '</div>' +
            '<div class="stack"><button class="btn" data-act="set-theme" data-val="' + t.id + '">' + esc(tr('play')) + '</button><button class="btn ghost small" data-act="close">' + esc(tr('notNow')) + '</button></div>';
          openModal('theme', html, true);
        });
      }
    });
  }
  function maybeGift() {
    if (screen !== 'home' || !$('modal').hidden || (!S.settings.tutorialSeen && S.stats.cleared < 1) || modalQueue.length) return;
    var today = todayKey();
    if (S.gift.last && today <= S.gift.last) return;
    var day = L.nextGiftStreak(S.gift, today), amount = L.giftFor(day);
    var days = '';
    for (var d = 1; d <= 7; d++) {
      var cyc = ((day - 1) % 7) + 1;
      days += '<div class="gift-day' + (d < cyc ? ' past' : d === cyc ? ' now' : '') + '">' + ICON.bulb + '<span>' + (d === 7 ? '×3' : '×' + L.giftFor(d)) + '</span><span>' + esc(tr('dayN', { n: d })) + '</span></div>';
    }
    var dbl = APP && P.canAds && !S.ent.noAds && P.info.giftDouble && nat('isRewardedReady') === true;
    var html = '<div class="ribbon">' + esc(tr('giftTitle')) + '</div><div class="gift-box" id="giftBox" data-act="gift-claim">' + giftSVG() + '</div>' +
      '<div class="gift-days">' + days + '</div><p>' + esc(tr('giftBody')) + '</p>' +
      '<div class="stack"><button class="btn gold" data-act="gift-claim">' + esc(tr('claim')) + ' ' + esc(hintsText(amount)) + '</button>' +
      (dbl ? giftDoubleButton() : '') + '</div>';
    giftPending = { day: day, amount: amount, date: today };
    openModal('gift', html, false);
    sfx('popup');
  }
  var giftPending = null;
  /* "+1 hint" for one hint and "+N hints" for more (until 2.0.18 the collected gift said "+1 hints") */
  function hintsText(n) { return n > 1 ? tr('plusHints', { n: n }) : tr('plusHint'); }
  function giftDoubleButton() { return '<button class="btn blue small" data-act="gift-double">' + ICON.video + esc(tr('watchGift')) + '</button>'; }
  /* An ad often finishes loading after an offer opened: add the optional video button then, below the others so nothing moves under a finger. */
  function refreshVideoOffers() {
    if ($('modal').hidden || pendingReward || !APP || !P.canAds || S.ent.noAds || nat('isRewardedReady') !== true) return;
    var card = $('modalCard'), stack = card.querySelector('.stack'), g = G(), html = '';
    if (!stack) return;
    if (modalKind === 'gift' && giftPending && P.info.giftDouble && !card.querySelector('[data-act="gift-double"]')) html = giftDoubleButton();
    else if (modalKind === 'hint' && !card.querySelector('[data-act="rw-hint"]')) html = '<button class="btn gold" data-act="rw-hint">' + ICON.video + esc(tr('watchHint')) + '</button>';
    else if (modalKind === 'lose' && g && g.kind === 'classic' && !g.won && L.canAppendRemaining(g.cells) && (g.videoAdds || 0) < MAX_VIDEO_ADDS &&
      !card.querySelector('[data-act="rw-add"]')) html = '<button class="btn gold" data-act="rw-add">' + ICON.video + esc(tr('watchAdd')) + '</button>';
    if (html) stack.insertAdjacentHTML('beforeend', html);
  }
  /* leave (2.0.18, Back in the gift window): the gift is collected the same way, and when the box has opened the window
   * closes by itself with a line that says what was collected, instead of showing the card with "Got it". */
  function claimGift(multiplier, leave) {
    var gp = giftPending; if (!gp || (S.gift.last && gp.date <= S.gift.last)) return;
    giftPending = null;
    var amount = gp.amount * (multiplier || 1);
    S.gift = { last: gp.date, streak: gp.day, best: Math.max(S.gift.best || 0, gp.day) };
    S.wallet.bonus += amount; save();
    var box = $('giftBox');
    if (box) box.classList.add('open');
    sfx('gift'); buzz('success');
    if (fxOn()) { var c = box ? center(box) : { x: innerWidth / 2, y: innerHeight / 2 }; FX.burst(c.x, c.y, { count: 40, colors: FX_COLORS, speed: 420, size: 6, life: 1.2 }); FX.sparkle(c.x, c.y, { count: 16 }); }
    setTimeout(function () {
      var card = $('modalCard');
      if (leave) { if (modalKind === 'gift') closeModal(); toast(hintsText(amount)); }
      else {
        card.innerHTML = '<div class="ribbon">' + esc(tr('giftTitle')) + '</div><div class="prize" style="font-size:2.2em">' + ICON.bulb + '<span>' + esc(hintsText(amount)) + '</span></div>' +
          '<p>' + esc(tr('streakDays', { n: gp.day })) + '</p><div class="stack"><button class="btn" data-act="close">' + esc(tr('gotIt')) + '</button></div>';
        if (modalKind === 'gift') modalDismiss = true;
      }
      sfx('coin');
      checkAch();
      renderHome();
    }, reduced ? 50 : 520);
  }

  /* ================================================================ daily calendar screen */
  var calMonth = null, calSel = null, calDay = null;
  function openDaily() {
    if (pendingReward) return;
    closeModal(true);
    var now = new Date(), today = todayKey();
    // 2.0.21: the calendar keeps its month and its chosen day only while the day lasts. The game often stays in memory
    // overnight, and then the calendar opened on yesterday: "Play" started yesterday's puzzle, and after the end of a
    // month the page of the month before was shown. On a new day it opens on today again.
    if (calDay !== today) { calDay = today; calMonth = null; calSel = null; }
    calMonth = calMonth || { y: now.getFullYear(), m: now.getMonth() };
    calSel = calSel || today;
    renderDaily(); showScreen('daily');
  }
  var FIRST_DAILY = '2026-09-01';
  function renderDaily() {
    var d = dict(), y = calMonth.y, m = calMonth.m, first = new Date(y, m, 1).getDay(), total = L.daysInMonth(y, m), today = todayKey();
    var prog = L.monthProgress(S.stats.daily, y, m);
    var nextTier = prog.tier === 'gold' ? null : prog.done < 7 ? ['bronze', 7] : prog.done < 15 ? ['silver', 15] : ['gold', total];
    var cells = d.weekdays.map(function (w) { return '<div class="wd">' + esc(w) + '</div>'; }).join('');
    for (var e = 0; e < first; e++) cells += '<div class="day empty"></div>';
    for (var day = 1; day <= total; day++) {
      var key = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      var future = key > today, early = key < FIRST_DAILY, done = !!S.stats.daily[key];
      cells += '<button class="day' + (done ? ' done' : '') + (key === today ? ' today' : '') + (future || early ? ' future' : '') + (key === calSel ? ' selected' : '') + '" data-act="cal-day" data-val="' + key + '"' +
        (future || early ? ' disabled' : '') + ' aria-label="' + esc(fmtDate(key)) + '">' + day + '</button>';
    }
    var prevOk = new Date(y, m, 1) > L.parseKey(FIRST_DAILY), now = new Date(), nextOk = y < now.getFullYear() || (y === now.getFullYear() && m < now.getMonth());
    var selDone = !!S.stats.daily[calSel];
    $('daily').innerHTML = '<div class="wrap"><div class="topbar"><button class="icon-btn" data-act="home" aria-label="' + esc(tr('back')) + '"><span class="flip-rtl">' + ICON.back + '</span></button>' +
      '<div class="page-title">' + esc(tr('daily')) + '</div><span class="chip">' + ICON.flame + '<b>' + L.dailyStreak(S.stats.daily, today) + '</b></span></div>' +
      '<div class="card" style="margin-top:6px"><div class="trophy-hero">' + cupSVG(prog.tier || 'none') + '<div class="grow"><h2>' + esc(tr('monthTrophy', { m: d.months[m] })) + '</h2>' +
      '<div class="bar"><i style="width:' + Math.round(prog.done * 100 / total) + '%"></i></div><p>' + esc(tr('daysDone', { n: prog.done, t: total })) +
      (nextTier ? ' · ' + esc(tr('tierNext', { n: nextTier[1] - prog.done, tier: tr(nextTier[0]) })) : ' · ' + esc(tr('monthComplete'))) + '</p></div></div>' +
      '<div class="month-nav"><button class="icon-btn" data-act="cal-prev" ' + (prevOk ? '' : 'disabled') + ' aria-label="prev"><span class="flip-rtl">' + ICON.back + '</span></button><b>' + esc(d.months[m] + ' ' + y) + '</b>' +
      '<button class="icon-btn" data-act="cal-next" ' + (nextOk ? '' : 'disabled') + ' aria-label="next"><span class="flip-rtl">' + ICON.fwd + '</span></button></div>' +
      '<div class="cal">' + cells + '</div>' +
      '<div class="daily-cta"><button class="btn' + (selDone ? ' blue' : '') + '" data-act="daily-play">' + ICON.play + esc((selDone ? tr('dailyReplay') : tr('dailyPlay')) + ' · ' + fmtDate(calSel)) + '</button></div></div></div>';
  }

  /* ================================================================ trophies screen */
  var trophyTab = 'ach';
  function renderTrophies(tab) {
    trophyTab = tab || trophyTab;
    var d = dict(), body = '';
    if (trophyTab === 'ach') {
      var unclaimed = unclaimedCount();
      body = (unclaimed > 1 ? '<button class="btn gold collect-all" data-act="claim-all">' + ICON.bulb + esc(tr('collect')) + ' · ' + esc(tr('plusHints', { n: unclaimed })) + '</button>' : '') + ACH.map(function (a) {
        var on = !!S.ach[a[0]], claimed = !!S.achClaimed[a[0]], pr = a[3] ? a[3]() : [on ? 1 : 0, 1];
        var pct = Math.min(100, Math.round(Math.min(pr[0], pr[1]) * 100 / pr[1]));
        var right = on ? (claimed ? '<span class="done-tag">' + ICON.check.replace('<svg', '<svg width="22" height="22"') + '</span>' :
          '<button class="btn gold claim" data-act="claim" data-val="' + a[0] + '">' + esc(tr('plusHint')) + '</button>') : '';
        return '<div class="card ach' + (on ? '' : ' locked') + '">' + medalSVG(a[1], on) + '<div class="grow"><b>' + esc(d.achTitle[a[0]] || a[0]) + '</b><small>' + esc(d.achDesc[a[0]] || '') + '</small>' +
          (on ? '' : '<div class="bar"><i style="width:' + pct + '%"></i></div>') + '</div>' + right + '</div>';
      }).join('');
    } else if (trophyTab === 'monthly') {
      var months = Object.keys(S.trophies).sort().reverse();
      var chapters = Object.keys(S.chapters).map(Number).sort(function (a, b) { return a - b; });
      body = '<div class="section-title">' + esc(tr('monthly')) + '</div><div class="trophy-grid">' +
        (months.length ? months.map(function (mk) { var p = mk.split('-').map(Number); return '<div class="card trophy">' + cupSVG(S.trophies[mk]) + '<span>' + esc(d.monthsShort[p[1] - 1] + ' ' + p[0]) + '</span><span style="color:var(--ink-soft)">' + esc(tr(S.trophies[mk])) + '</span></div>'; }).join('') :
          '<div class="card trophy none">' + cupSVG('none') + '<span>' + esc(tr('daily')) + '</span></div>') + '</div>' +
        '<div class="section-title">' + esc(tr('chapter', { n: '' }).trim()) + '</div><div class="trophy-grid">' +
        (chapters.length ? chapters.map(function (n) { return '<div class="card trophy">' + cupSVG('gold') + '<span>' + esc(chapterName(n - 1)) + '</span></div>'; }).join('') :
          '<div class="card trophy none">' + cupSVG('none') + '<span>' + esc(chapterName(0)) + '</span></div>') + '</div>';
    } else {
      var st = S.stats;
      var items = [[num(st.cleared), tr('boardsCleared')], [num(dailyCount()), tr('dailiesSolved')], [num(st.best), tr('bestScore')], [num(Math.max(st.bestStreak, st.streak)), tr('bestStreak')],
        [num(st.stars), tr('starsEarned')], [num(S.meta.pairsTotal), tr('pairsMade')], [num(S.meta.rowsTotal), tr('rowsCleared')], [num(st.bestCombo), tr('bestCombo')]];
      body = '<div class="stat-grid">' + items.map(function (it) { return '<div class="card stat"><b>' + esc(it[0]) + '</b><span>' + esc(it[1]) + '</span></div>'; }).join('') + '</div>';
    }
    $('trophies').innerHTML = '<div class="wrap"><div class="topbar"><button class="icon-btn" data-act="home" aria-label="' + esc(tr('back')) + '"><span class="flip-rtl">' + ICON.back + '</span></button>' +
      '<div class="page-title">' + esc(tr('trophies')) + '</div><span class="chip">' + ICON.bulb + '<b>' + walletHints() + '</b></span></div>' +
      '<div class="tabs" role="tablist">' + [['ach', 'achievements'], ['monthly', 'trophies'], ['stats', 'stats']].map(function (t) {
        return '<button class="tab" role="tab" data-act="tab" data-val="' + t[0] + '" aria-selected="' + (trophyTab === t[0]) + '">' + esc(tr(t[1])) + '</button>';
      }).join('') + '</div><div class="scroll">' + body + '</div></div>';
  }
  function openTrophies() { if (pendingReward) return; closeModal(true); renderTrophies('ach'); showScreen('trophies'); }

  /* ================================================================ modals */
  var modalKind = '', modalDismiss = false, modalQueue = [], keyboardUser = false;
  document.addEventListener('keydown', function (e) { if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') keyboardUser = true; }, true);
  document.addEventListener('pointerdown', function () { keyboardUser = false; }, true);
  function openModal(kind, html, dismissable) {
    modalKind = kind; modalDismiss = !!dismissable;
    var card = $('modalCard');
    card.innerHTML = (dismissable ? '<button class="modal-x" data-act="close" aria-label="' + esc(tr('close')) + '">' + ICON.close + '</button>' : '') + html;
    if (!card.querySelector('#modalTitle')) { var h = card.querySelector('h2,.ribbon'); if (h) h.id = 'modalTitle'; }
    $('modal').hidden = false;
    card.style.animation = 'none'; void card.offsetWidth; card.style.animation = '';
    try { $('app').inert = true; } catch (e) { /* inert unsupported */ }
    if (keyboardUser) { var f = card.querySelector('.btn') || card.querySelector('button'); if (f) f.focus({ preventScroll: true }); }
    else { card.setAttribute('tabindex', '-1'); card.focus({ preventScroll: true }); }
    if (kind !== 'win' && kind !== 'gift') sfx('popup');
    updateBanner();
  }
  /* Contact details, as in Prism Grove: the studio's address, the game and its version, nothing private */
  function openSupport() {
    openModal('support', '<h2 id="modalTitle">' + esc(tr('support')) + '</h2><p>' + esc(tr('supportBody')) + '</p>' +
      '<div class="stack"><button class="btn ghost small" data-act="close">' + esc(tr('close')) + '</button></div>', true);
  }
  function closeModal(silent) {
    if ($('modal').hidden) return;
    var wasHow = modalKind === 'howto';
    $('modal').hidden = true; $('modalCard').innerHTML = ''; modalKind = '';
    try { $('app').inert = !!pendingReward; } catch (e) { /* inert unsupported */ }
    if (wasHow) afterHowTo(silent);
    if (!silent) setTimeout(runQueue, 250);
    updateBanner();
  }
  var afterQueue = null;
  function queueModal(fn) { modalQueue.push(fn); if ($('modal').hidden && screen !== 'game') setTimeout(runQueue, 50); }
  function runQueue() {
    if (!$('modal').hidden || pendingReward) return;
    if (modalQueue.length) { var fn = modalQueue.shift(); fn(); return; }
    if (afterQueue) { var next = afterQueue; afterQueue = null; next(); }
  }
  function runQueueOr(fn) { if (modalQueue.length) { afterQueue = fn; runQueue(); } else fn(); }
  /* 2.0.18 (the user's report, 15/11/2026): Back answers in the windows that have no X as well. The level-complete
   * and out-of-moves cards: Back leaves like their own button, to the home screen (after a daily puzzle, to the
   * calendar). The daily gift: Back collects what the window's button would give (also a gift doubled by a video) and
   * the window then closes by itself, so a gift is never lost and never waits; once the gift is collected the window is
   * dismissed like any other. The question about saved progress closes without an answer and comes back at the next
   * launch (nothing is written to the cloud while it waits). The ad break notice stays: the ad opens a moment later. */
  function pressIn(sel) { var b = $('modalCard').querySelector(sel); if (!b || b.disabled) return false; b.click(); return true; }
  function backInWindow() {
    if (modalKind === 'win') { if (!pressIn('.btn[data-act="daily-cal"]')) pressIn('.btn[data-act="home"]'); return; }
    if (modalKind === 'lose') { pressIn('.btn[data-act="home"]'); return; }
    if (modalKind === 'cloud') { closeModal(); return; }
    if (modalKind === 'gift' && giftPending) {
      var b = $('modalCard').querySelector('.btn[data-act="gift-claim"]');
      claimGift((b && Number(b.getAttribute('data-val'))) || 1, true);
    }
  }

  function openHintOffer() {
    var b = '';
    if (APP && P.canAds && !S.ent.noAds && nat('isRewardedReady') === true) b += '<button class="btn gold" data-act="rw-hint">' + ICON.video + esc(tr('watchHint')) + '</button>';
    var hp = P.products[PRODUCT_HINTS];
    if (APP && hp) b += '<button class="btn blue" data-act="buy-hints">' + ICON.bulbLine + esc(tr('buyHints', { p: hp.price })) + '</button><p style="font-size:.78em">' + esc(tr('hintsPackDesc')) + '</p>';
    b += '<button class="btn ghost small" data-act="close">' + esc(tr('notNow')) + '</button>';
    openModal('hint', '<div class="ribbon blue">' + esc(tr('hintOffer')) + '</div><div class="prize">' + ICON.bulb + '</div><p>' + esc(tr('hintOfferBody')) + '</p><div class="stack">' + b + '</div>', true);
  }
  /* 2.0.14 (the testers' report, 30/10/2026): Back on the home screen asks before leaving the app. Back again, or
   * "Keep playing", closes the question; "Exit" leaves the way Back did before (the native shell decides how). */
  function openExit() {
    openModal('exit', '<h2 id="modalTitle">' + esc(tr('exitTitle')) + '</h2><p>' + esc(tr('exitBody')) + '</p><div class="stack">' +
      '<button class="btn" data-act="close">' + ICON.play + esc(tr('exitStay')) + '</button>' +
      '<button class="btn ghost small" data-act="exit-game">' + esc(tr('exitLeave')) + '</button></div>', true);
  }
  function openPause() {
    openModal('pause', '<h2>' + esc(tr('paused')) + '</h2><div class="stack">' +
      '<button class="btn" data-act="close">' + ICON.play + esc(tr('resume')) + '</button>' +
      '<button class="btn blue small" data-act="restart">' + ICON.undo + esc(tr('restart')) + '</button>' +
      '<div class="row2"><button class="btn ghost small" data-act="settings">' + ICON.gear + esc(tr('settings')) + '</button>' +
      '<button class="btn ghost small" data-act="home">' + ICON.home + esc(tr('home')) + '</button></div></div>', true);
  }
  function themeSwatch(t, big) {
    var locked = !themeUnlocked(t);
    var req = locked ? (t.level ? tr('unlockLevel', { n: t.level }) : tr('unlockDaily', { n: t.daily })) : '';
    return '<button class="theme-opt' + (locked ? ' locked' : '') + '" data-act="' + (locked ? 'theme-locked' : 'set-theme') + '" data-val="' + t.id + '" aria-pressed="' + (S.settings.theme === t.id) + '"' + (big ? ' style="width:140px"' : '') + '>' +
      (locked ? '<span class="lock">' + ICON.lock + '</span>' : '') + '<span class="sw" style="background:' + t.sw[0] + '"><i style="background:' + t.sw[1] + '"></i><i style="background:' + t.sw[2] + '"></i><i style="background:' + t.sw[3] + '"></i><i style="background:' + t.sw[1] + '"></i></span>' +
      '<span>' + esc(tr(t.key)) + '</span>' + (locked ? '<small>' + esc(req) + '</small>' : '') + '</button>';
  }
  function openSettings(focusSel) {
    var s = S.settings, keep = modalKind === 'settings' ? $('modalCard').scrollTop : 0;
    function sw(key, label, note) {
      return '<div class="setting"><div><div class="lab">' + esc(label) + '</div>' + (note ? '<small>' + esc(note) + '</small>' : '') + '</div>' +
        '<button class="switch" role="switch" data-act="toggle" data-val="' + key + '" aria-checked="' + (!!s[key]) + '" aria-label="' + esc(label) + '"></button></div>';
    }
    function seg(key, opts) {
      return '<div class="seg">' + opts.map(function (o) { return '<button data-act="set" data-key="' + key + '" data-val="' + o[0] + '" aria-pressed="' + (String(s[key]) === String(o[0])) + '">' + esc(o[1]) + '</button>'; }).join('') + '</div>';
    }
    function slider(key, label) {
      return '<div class="slider"><input type="range" min="0" max="100" step="5" value="' + s[key] + '" data-slider="' + key + '" aria-label="' + esc(label) + '"><output>' + s[key] + '%</output></div>';
    }
    var shop = '';
    if (APP && P.info.billingConfigured) {
      var rm = P.products[PRODUCT_NO_ADS], hp = P.products[PRODUCT_HINTS];
      shop = '<div class="setting col"><div class="lab">' + esc(tr('shop')) + '</div>' + (S.ent.noAds ? '<small>' + esc(tr('adsRemoved')) + '</small>' :
        '<small>' + esc(tr('removeAdsDesc')) + '</small><button class="btn small" style="margin-top:8px" data-act="buy-noads"' + (rm ? '' : ' disabled') + '>' + esc(rm ? tr('removeAdsBuy', { p: rm.price }) : tr('priceLoading')) + '</button>') +
        '<small style="margin-top:10px">' + esc(tr('hintsOwned', { n: walletHints() })) + ' · ' + esc(tr('hintsPackDesc')) + '</small>' +
        '<button class="btn blue small" style="margin-top:8px" data-act="buy-hints"' + (hp ? '' : ' disabled') + '>' + esc(hp ? tr('buyHints', { p: hp.price }) : tr('priceLoading')) + '</button>' +
        '<button class="link" data-act="restore">' + esc(tr('restore')) + '</button></div>';
    }
    var games = APP && P.info.gamesConfigured ? '<div class="setting col"><div class="lab">' + esc(tr('playGames')) + '</div>' +
      (P.signedIn ? '<button class="btn ghost small" style="margin-top:8px" data-act="play-ach">' + esc(tr('achievements')) + '</button>' : '<button class="btn ghost small" style="margin-top:8px" data-act="signin">' + esc(tr('signIn')) + '</button>') + '</div>' : '';
    var about = APP ? '<div class="setting col">' + (P.privacyRequired ? '<button class="btn ghost small" data-act="privacy-options">' + esc(tr('privacyChoices')) + '</button>' : '') +
      (P.info.privacyUrl ? '<button class="link" data-act="privacy-policy">' + esc(tr('privacyPolicy')) + '</button>' : '') + '<button class="link" data-act="support">' + esc(tr('support')) + '</button>' +
      '<small style="text-align:center">' + esc(tr('version', { v: P.info.version || '' })) + ' · Fis GA Studio</small></div>' :
      '<div class="setting col"><button class="link" data-act="support">' + esc(tr('support')) + '</button><small style="text-align:center">' + esc(tr('aboutWeb')) + '</small></div>';
    // 2.0.13 (the testers' report, 28/10/2026): rate the game on Google Play, or share it with a short text and its link.
    var spread = '<div class="setting col"><div class="lab">' + esc(tr('likeGame')) + '</div>' +
      '<button class="btn small" style="margin-top:8px" data-act="rate-app">' + ICON.star + esc(tr('rateApp')) + '</button>' +
      '<button class="btn ghost small" style="margin-top:8px" data-act="share-app">' + ICON.share + esc(tr('shareApp')) + '</button></div>';
    var html = '<h2 id="modalTitle">' + esc(tr('settings')) + '</h2>' +
      '<div class="setting col"><div style="display:flex;justify-content:space-between;align-items:center"><div class="lab">' + esc(tr('music')) + '</div><button class="switch" role="switch" data-act="toggle" data-val="music" aria-checked="' + s.music + '" aria-label="' + esc(tr('music')) + '"></button></div>' + slider('musicVolume', tr('music')) + '</div>' +
      '<div class="setting col"><div style="display:flex;justify-content:space-between;align-items:center"><div class="lab">' + esc(tr('sound')) + '</div><button class="switch" role="switch" data-act="toggle" data-val="sound" aria-checked="' + s.sound + '" aria-label="' + esc(tr('sound')) + '"></button></div>' + slider('volume', tr('sound')) + '</div>' +
      sw('vibrate', tr('vibration')) +
      '<div class="setting col"><div class="lab">' + esc(tr('language')) + '</div>' + seg('lang', [['en', 'English'], ['he', 'עברית']]) + '</div>' +
      '<div class="setting col"><div class="lab">' + esc(tr('textSize')) + '</div>' + seg('size', [[1, tr('sizeN')], [2, tr('sizeL')], [3, tr('sizeXL')]]) + '</div>' +
      '<div class="setting col"><div class="lab">' + esc(tr('theme')) + '</div><div class="themes">' + THEMES.map(function (t) { return themeSwatch(t); }).join('') + '</div></div>' +
      '<div class="setting col"><div class="lab">' + esc(tr('boardWidth')) + '</div>' + seg('cols', [[7, tr('cols7')], [9, tr('cols9')]]) + '<small>' + esc(tr('colsNote')) + '</small></div>' +
      '<div class="setting col"><div class="lab">' + esc(tr('mode')) + '</div>' + seg('mode', [['classic', tr('modeClassic')], ['relaxed', tr('modeRelaxed')]]) + '</div>' +
      sw('partners', tr('partners'), tr('partnersNote')) +
      '<div class="setting col"><button class="btn ghost small" data-act="howto">' + esc(tr('howTo')) + '</button><button class="link" data-act="replay-tut">' + esc(tr('replayTutorial')) + '</button></div>' +
      spread + shop + games + about;
    openModal('settings', html, true);
    $('modalCard').scrollTop = keep;
    if (focusSel) { var el = $('modalCard').querySelector(focusSel); if (el) el.focus({ preventScroll: true }); }
  }
  function setSetting(key, val) {
    var s = S.settings;
    if (key === 'size' || key === 'cols') val = Number(val);
    if (String(s[key]) === String(val)) return;
    s[key] = val;
    if (key === 'cols' && tut) endTutorial(false);
    if (key === 'cols') {
      var g = S.slots.classic;
      if (g && !g.over && g.moves === 0 && g.adds === 0) S.slots.classic = levelGame(g.stage);
      else if (g && !g.over) { g.cols = val; L.removeRows(g.cells, g.cols); }
      sel = null; hint = null;
    }
    applySettings(); save();
    if (screen === 'game') { assignIds(G()); renderBoard(false); renderHud(); }
    if (screen === 'home') renderHome();
    openSettings('[data-key="' + key + '"][data-val="' + val + '"]');
  }
  /* 2.0.12: the first level opens with How to play (the four rules) and the interactive lesson follows it.
   * The "?" button in a level opens it at any time; a lesson in progress waits under it. */
  var howStep = 0, howIntro = false, introFor = null;
  // The first level before its lesson: How to play opens by itself once per board (even after an early tap),
  // and the lesson follows it when the board is still untouched (startTutorial).
  function introAhead(g) { return !!g && g.kind === 'classic' && !g.practice && !g.over && g.stage === 1 && !S.settings.tutorialSeen && !tut; }
  function startIntro() {
    var g = G();
    if (!introAhead(g) || screen !== 'game' || !$('modal').hidden || pendingReward) return;
    if (introFor === g) { startTutorial(); return; } // this board already had it: straight to the lesson
    introFor = g; howIntro = true;
    openHowTo(0);
  }
  function openHelp() {
    var g = G();
    if (!g || g.over || screen !== 'game' || !$('modal').hidden || pendingReward) return;
    if (introAhead(g)) { introFor = g; howIntro = true; } // "?" before the first lesson: the lesson follows it
    hideCoach();
    openHowTo(0);
  }
  function afterHowTo(silent) {
    var intro = howIntro;
    howIntro = false;
    if (silent || screen !== 'game') return;
    setTimeout(function () {
      if (screen !== 'game' || !$('modal').hidden) return;
      if (tut) showTutStep(); else if (intro) startTutorial();
    }, 350);
  }
  function openHowTo(step) {
    howStep = step || 0;
    var demos = [[[4, 'sel'], [4, 'sel']], [[3, 'sel'], [7, 'sel']], [[6, 'sel'], [2, 'cl'], [4, 'sel']], [[5, ''], [8, ''], [1, ''], [5, 'deal']]];
    var titles = ['howTitle1', 'howTitle2', 'howTitle3', 'howTitle4'], bodies = ['howBody1', 'howBody2', 'howBody3', 'howBody4'];
    var demo = demos[howStep].map(function (d) { return '<span class="tile d' + d[0] + ' ' + d[1] + '"><span class="n">' + d[0] + '</span></span>'; }).join('');
    var dots = '<div class="how-dots">' + titles.map(function (_, k) { return '<i' + (k === howStep ? ' class="on"' : '') + '></i>'; }).join('') + '</div>';
    var last = howStep === titles.length - 1;
    openModal('howto', '<h2 id="modalTitle">' + esc(tr(titles[howStep])) + '</h2><div class="how"><div class="demo board" style="--tile:52px">' + demo + '</div><p>' + esc(tr(bodies[howStep])) + '</p>' + dots + '</div>' +
      '<div class="stack"><button class="btn" data-act="' + (last ? 'close' : 'how-next') + '">' + esc(last ? tr('gotIt') : tr('nextTip')) + '</button></div>', true);
  }

  /* ================================================================ interactive tutorial (level 1) */
  var TUT_STEPS = [
    { text: 'tut1', pair: [0, 1] }, { text: 'tut2', pair: [2, 3] }, { text: 'tut3', pair: [4, 11] },
    { text: 'tut4', pair: [5, 6] }, { text: 'tut5', pair: [3, 5] }
  ];
  function startTutorial() {
    var g = G();
    if (!g || g.kind !== 'classic' || g.stage !== 1 || g.cols !== 7 || g.moves !== 0 || screen !== 'game') return;
    tut = { step: 0, steps: TUT_STEPS };
    showTutStep();
  }
  function tutTargets() { return tut && tut.step < tut.steps.length ? tut.steps[tut.step].pair : null; }
  function tutAllows(i) { var t = tutTargets(); return !t || t.indexOf(i) >= 0; }
  function showTutStep() {
    var t = tutTargets();
    if (!t) { endTutorial(true); return; }
    els.board.classList.add('dim');
    els.board.querySelectorAll('.focus').forEach(function (e) { e.classList.remove('focus'); });
    t.forEach(function (i) { var el = tileEl(i); if (el) el.classList.add('focus'); });
    var target = sel === t[0] ? tileEl(t[1]) : tileEl(t[0]);
    showCoachAt(target, tr(tut.steps[tut.step].text), true);
  }
  function tutAfterSelect() { if (tut) showTutStep(); }
  function tutAfterPair() {
    if (!tut) return;
    tut.step++;
    hideCoach();
    (function wait(n) {
      setTimeout(function () { if (!tut) return; if (busy && n < 30) { wait(n + 1); return; } setTimeout(function () { if (tut) showTutStep(); }, busy === false && n ? 420 : 0); }, n ? 100 : 450);
    }(0));
  }
  function tutAfterAdd() { /* the add tip is contextual */ }
  function tutNudge() {
    var t = tutTargets(); if (!t) return;
    sfx('tap', { gain: 0.6 });
    var el = tileEl(t[0]); if (el) { el.classList.remove('bad'); void el.offsetWidth; el.classList.add('pop'); setTimeout(function () { el.classList.remove('pop'); }, 450); }
  }
  function endTutorial(done) {
    if (!tut) return;
    tut = null;
    if (els.board) { els.board.classList.remove('dim'); els.board.querySelectorAll('.focus').forEach(function (e) { e.classList.remove('focus'); }); }
    hideCoach();
    if (done) {
      S.settings.tutorialSeen = true; save();
      setTimeout(function () { if (screen === 'game') showCoachAt(null, tr('tut6')); setTimeout(hideCoach, 2600); }, 500);
    }
  }
  var coachTimer = 0;
  function showCoachAt(el, text, withHand) {
    var coach = $('coach'), bubble = $('coachText'), hand = $('coachHand');
    bubble.textContent = text;
    coach.hidden = false;
    hand.innerHTML = ICON.hand;
    hand.style.display = withHand && el ? 'block' : 'none';
    var br = els.scroll ? els.scroll.getBoundingClientRect() : { top: 120 * K, bottom: innerHeight - 140 * K };
    bubble.style.top = '0px'; bubble.style.visibility = 'hidden';
    var bh = bubble.offsetHeight || 60 * K, limit = (els.add ? els.add.getBoundingClientRect().top : innerHeight - 120 * K) - 12 * K;
    var top;
    if (el) {
      var r = el.getBoundingClientRect();
      hand.style.left = (r.left + r.width * 0.55) + 'px'; hand.style.top = (r.top + r.height * 0.55) + 'px';
      var rowBottom = withHand ? Math.max(r.bottom, lastRowBottom()) : r.bottom;
      top = rowBottom + (withHand ? 64 : 14) * K;
      if (top + bh > limit) top = r.top - bh - 16 * K;
    } else top = Math.max(70 * K, br.top + 12 * K);
    bubble.style.top = Math.max(8, top) + 'px'; bubble.style.visibility = '';
    clearTimeout(coachTimer);
    if (!withHand) coachTimer = setTimeout(hideCoach, 4200);
  }
  function hideCoach() { $('coach').hidden = true; clearTimeout(coachTimer); }
  function lastRowBottom() { var t = els.board ? els.board.lastElementChild : null; return t ? t.getBoundingClientRect().bottom : 0; }

  /* ================================================================ rewarded videos */
  var pendingReward = null;
  function watchVideo(placement) {
    var g = G();
    if (pendingReward || ['hint', 'extra_add', 'gift_double'].indexOf(placement) < 0) return;
    if (placement === 'hint' && (!g || g.over || hintsAvailable(g) > 0 || !L.firstPair(g.cells, g.cols))) return;
    if (placement === 'extra_add' && (!g || g.kind !== 'classic' || !g.over || !L.canAppendRemaining(g.cells) || addsLeft(g) > 0 || (g.videoAdds || 0) >= MAX_VIDEO_ADDS)) return;
    if (placement === 'gift_double' && !giftPending) return;
    if (!APP || !P.canAds || S.ent.noAds || nat('isRewardedReady') !== true) {
      toast(tr('videoUnavailable'));
      if (placement === 'extra_add' && g.over) openLose(g);
      return;
    }
    closeModal(true);
    FX.clear(); A.pause();
    pendingReward = { placement: placement, game: g };
    try { $('app').inert = true; } catch (e) { /* inert unsupported */ }
    startRewardWatch();
    nat('showRewarded', placement);
  }
  var rewardWatch = 0;
  function startRewardWatch() {
    clearInterval(rewardWatch);
    var waited = 0, watched = pendingReward;
    rewardWatch = setInterval(function () {
      if (pendingReward !== watched) { clearInterval(rewardWatch); rewardWatch = 0; return; }
      if (!nativePaused) waited++;
      if (waited >= REWARD_TIMEOUT_S) { clearInterval(rewardWatch); rewardWatch = 0; onRewarded(watched.placement, false, 'timeout'); }
    }, 1000);
  }
  function onRewarded(placement, ok, reason) {
    var pending = pendingReward;
    if (!pending || pending.placement !== placement) return;
    pendingReward = null;
    try { $('app').inert = !$('modal').hidden; } catch (e) { /* inert unsupported */ }
    if (!paused()) A.resume();
    if (placement === 'gift_double') {
      if (ok) { reopenGiftForClaim(2); } else { toast(tr(reason === 'closed' ? 'videoNotFinished' : 'videoUnavailable')); reopenGiftForClaim(1); }
      return;
    }
    var g = pending.game;
    if (G() !== g) return;
    if (!ok) {
      toast(tr(reason === 'closed' ? 'videoNotFinished' : 'videoUnavailable'));
      if (placement === 'extra_add' && g.over) openLose(g);
      return;
    }
    if (placement === 'hint') {
      var p = L.firstPair(g.cells, g.cols);
      if (!g.over && p) { showHint(p); toast(tr('hintGranted')); }
    } else if (placement === 'extra_add') {
      if (g.kind !== 'classic' || (g.videoAdds || 0) >= MAX_VIDEO_ADDS || !g.cells.length) return;
      g.bonusAdds = (g.bonusAdds || 0) + 1; g.videoAdds = (g.videoAdds || 0) + 1; g.over = false;
      toast(tr('extraAddGranted')); sfx('coin');
      renderHud(); save();
      els.add.classList.add('attn');
    }
  }
  function reopenGiftForClaim(mult) {
    if (!giftPending) return;
    openModal('gift', '<div class="ribbon">' + esc(tr('giftTitle')) + '</div><div class="gift-box" id="giftBox">' + giftSVG() + '</div><div class="stack"><button class="btn gold" data-act="gift-claim" data-val="' + mult + '">' + esc(tr('claim')) + ' ' + esc(hintsText(giftPending.amount * mult)) + '</button></div>', false);
  }

  /* ================================================================ sharing */
  function addsWord(n) { return n === 0 ? tr('addsWord0') : (n === 1 ? tr('addsWord1') : tr('addsWordN', { n: n })); }
  function doShare(date) {
    var r = S.stats.daily[date]; if (!r) return;
    var text = tr('shareText', { d: fmtDate(date), m: r.m, a: addsWord(r.a), url: SHARE_URL });
    S.meta.shares++; checkAch(); save();
    if (APP) { nat('share', text); return; }
    if (navigator.share) { navigator.share({ text: text }).catch(function () {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast(tr('copied')); }, function () { toast(text, 5000); });
    else toast(text, 5000);
  }
  /* 2.0.13: "Rate the game" opens its page on Google Play (in the app Android hands the link to the Play Store), and
   * "Share the game" shares a short text with that link. Both in the settings, as the testers' report suggested. */
  function rateApp() {
    if (APP) { nat('openUrl', STORE_URL); return; }
    try { window.open(STORE_URL, '_blank', 'noopener,noreferrer'); } catch (e) { /* a blocked pop-up */ }
  }
  /* The browser version: its home screen has a visible link to the app on Google Play, with a referrer that tells an
   * install that came from it. Never inside the app. */
  function storeLink() {
    if (APP) return '';
    return '<a class="btn ghost small store-link" target="_blank" rel="noopener" href="' + STORE_URL +
      '&amp;referrer=utm_source%3Dbrowser_game">' + esc(tr('getApp')) + '</a>';
  }
  function shareApp() {
    var text = tr('shareAppText', { url: SHARE_URL });
    if (APP) { nat('share', text); return; }
    if (navigator.share) { navigator.share({ text: text }).catch(function () {}); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast(tr('copied')); }, function () { toast(text, 5000); });
    else toast(text, 5000);
  }

  /* ================================================================ cloud save (optional Play Games) */
  var pendingCloud = null, lastCloudSave = 0;
  function slimState() {
    return JSON.stringify({ v: 2, savedAt: Date.now(), settings: S.settings, stats: S.stats, meta: S.meta, ach: S.ach, achClaimed: S.achClaimed, wallet: S.wallet,
      gift: S.gift, trophies: S.trophies, chapters: S.chapters, classic: S.slots.classic ? Object.assign(slimGame(S.slots.classic), { hist: [] }) : null });
  }
  function cloudSave(force) {
    if (!APP || !P.signedIn || pendingCloud) return;
    var now = Date.now();
    if (!force && now - lastCloudSave < 30000) return;
    lastCloudSave = now; nat('cloudSave', slimState());
  }
  function progressOf(st) { return st && st.stats ? (st.stats.cleared || 0) + Object.keys(st.stats.daily || {}).length : 0; }
  function applyCloud(obj) {
    S.settings = L.cleanSettings(obj.settings, S.settings);
    S.stats = L.cleanStats(obj.stats);
    if (L.record(obj.meta)) ['winsTotal', 'pairsTotal', 'rowsTotal', 'shares'].forEach(function (k) { S.meta[k] = L.count(obj.meta[k], S.meta[k]); });
    if (L.record(obj.ach)) ACH.forEach(function (a) { if (L.count(obj.ach[a[0]], 0, Number.MAX_SAFE_INTEGER)) S.ach[a[0]] = obj.ach[a[0]]; });
    if (L.record(obj.achClaimed)) Object.keys(obj.achClaimed).forEach(function (k) { if (S.ach[k] && obj.achClaimed[k] === true) S.achClaimed[k] = true; });
    if (L.record(obj.chapters)) Object.keys(obj.chapters).forEach(function (k) { if (/^\d{1,6}$/.test(k) && obj.chapters[k] === true) S.chapters[k] = true; });
    var rank = { bronze: 1, silver: 2, gold: 3 };
    if (L.record(obj.trophies)) Object.keys(obj.trophies).forEach(function (k) {
      var t = obj.trophies[k];
      if (/^\d{4}-\d{2}$/.test(k) && rank[t] && (!S.trophies[k] || rank[t] > rank[S.trophies[k]])) S.trophies[k] = t;
    });
    if (L.record(obj.wallet)) S.wallet.bonus = Math.max(S.wallet.bonus, L.count(obj.wallet.bonus, 0, 100000));
    if (L.record(obj.gift) && L.validDateKey(obj.gift.last) && (!S.gift.last || obj.gift.last > S.gift.last)) {
      S.gift = { last: obj.gift.last, streak: L.count(obj.gift.streak, 1, 100000) || 1, best: Math.max(S.gift.best || 0, L.count(obj.gift.best, 0, 100000)) };
    }
    var classic = L.cleanGame(obj.classic, 'classic');
    if (classic) { S.slots.classic = classic; S.slots.classic.hist = []; }
    S.active = 'classic';
    applySettings(); saveNow(); goHome();
  }
  function onCloudLoaded(text) {
    if (!text) { cloudSave(true); return; }
    var obj = null; try { obj = JSON.parse(text); } catch (e) { obj = null; }
    if (!L.record(obj) || !L.record(obj.stats)) { cloudSave(true); return; }
    obj.stats = L.cleanStats(obj.stats);
    var lp = progressOf(S);
    var cloudAhead = obj.stats.stage > S.stats.stage || (obj.stats.cleared || 0) > (S.stats.cleared || 0) ||
      Object.keys(obj.stats.daily || {}).length > Object.keys(S.stats.daily || {}).length;
    if (!cloudAhead) { cloudSave(true); return; }
    if (lp === 0 && S.stats.stage <= 1) { applyCloud(obj); toast(tr('cloudRestored')); return; }
    pendingCloud = obj;
    queueModal(function () {
      openModal('cloud', '<h2 id="modalTitle">' + esc(tr('cloudTitle')) + '</h2><p>' + esc(tr('cloudBody')) + '</p><div class="stack">' +
        '<button class="btn" data-act="cloud-use">' + esc(tr('cloudUse', { b: obj.stats.stage })) + '</button><button class="btn ghost small" data-act="cloud-keep">' + esc(tr('cloudKeep', { b: S.stats.stage })) + '</button></div>', false);
    });
  }

  /* ================================================================ Android callbacks */
  var ownedSynced = false, walletSynced = false;
  window.TT = {
    onBack: function () {
      if (pendingReward || pendingInterstitial) return true;
      if (!$('modal').hidden) { if (modalDismiss) closeModal(); else backInWindow(); return true; }
      if (screen === 'game') { openPause(); return true; }
      if (screen !== 'home') { goHome(); return true; }
      if (APP && typeof N.exitGame === 'function') { openExit(); return true; }
      return false;
    },
    onPause: function () { nativePaused = true; A.pause(); FX.clear(); saveNow(); cloudSave(true); },
    onResume: function () { nativePaused = false; if (!pendingReward && !pendingInterstitial) A.resume(); refreshDay(); },
    onConsent: function (canAds, privacyRequired) {
      P.canAds = !!canAds; P.privacyRequired = !!privacyRequired;
      if (modalKind === 'settings') openSettings();
    },
    onAdState: function (ready) { P.rewardedReady = !!ready; if (ready) refreshVideoOffers(); },
    onRewarded: function (placement, ok, reason) { onRewarded(placement, !!ok, reason); },
    onInterstitialClosed: function () { afterInterstitial(); },
    onProducts: function (list) {
      P.products = {};
      (Array.isArray(list) ? list : []).forEach(function (p) {
        if (p && typeof p.price === 'string' && p.price && (p.id === PRODUCT_NO_ADS || (p.id === PRODUCT_HINTS && P.info.nativeWallet))) P.products[p.id] = p;
      });
      if (modalKind === 'settings') openSettings();
      if (screen === 'home') renderHome();
    },
    onOwned: function (ids2) {
      ownedSynced = true;
      var had = S.ent.noAds;
      S.ent.noAds = Array.isArray(ids2) && ids2.indexOf(PRODUCT_NO_ADS) >= 0;
      if (had !== S.ent.noAds) { save(); if (screen === 'game') renderHud(); if (screen === 'home') renderHome(); if (modalKind === 'settings') openSettings(); }
    },
    onEntitlement: function (id) {
      if (id === PRODUCT_NO_ADS && !S.ent.noAds) {
        S.ent.noAds = true; save();
        if (ownedSynced) { toast(tr('adsRemoved')); sfx('achieve'); }
        if (screen === 'game') renderHud(); if (screen === 'home') renderHome(); if (modalKind === 'settings') openSettings();
      }
    },
    onWallet: function (hints) {
      if (!P.info.nativeWallet) return;
      var before = S.ent.hints, baseline = !walletSynced;
      walletSynced = true;
      S.ent.hints = L.count(hints, 0);
      if (screen === 'game') renderHud(); if (screen === 'home') renderHome();
      if (!baseline && S.ent.hints > before) { toast(tr('hintsAdded', { n: S.ent.hints - before })); sfx('coin'); }
      if (modalKind === 'settings') openSettings();
      else if (modalKind === 'hint' && S.ent.hints > 0) closeModal();
    },
    onPurchaseResult: function (id, ok, reason) { if (!ok && reason !== 'cancelled') toast(tr('purchaseFailed')); },
    onPurchasePending: function () { toast(tr('purchasePending')); },
    onSignIn: function (ok) {
      var was = P.signedIn; P.signedIn = !!ok;
      if (P.signedIn && !was) Object.keys(S.ach).forEach(function (k) { nat('unlockAchievement', k); });
      if (modalKind === 'settings') openSettings();
    },
    onCloudLoaded: function (text) { onCloudLoaded(text); }
  };

  /* ================================================================ events */
  function onGesture(ev) { if (ev && ev.isTrusted === false) return; if (!paused()) A.unlock(); }
  // Touch activation counts on pointerup/touchend/click, mouse on pointerdown.
  ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(function (t) { document.addEventListener(t, onGesture, true); });
  document.addEventListener('click', function (ev) {
    var tile = ev.target.closest && ev.target.closest('.board .tile[data-id]');
    if (tile && screen === 'game' && els.board && els.board.contains(tile)) {
      var id = Number(tile.getAttribute('data-id')), i = ids.indexOf(id);
      if (i >= 0) onTile(i, ev);
      return;
    }
    var b = ev.target.closest && ev.target.closest('[data-act]');
    if (!b || b.disabled) return;
    if (pendingReward) return;
    var act = b.getAttribute('data-act'), val = b.getAttribute('data-val');
    if (['undo', 'hint', 'add', 'claim', 'gift-claim', 'next', 'toggle', 'set'].indexOf(act) < 0) sfx('tap');
    switch (act) {
      case 'play': closeModal(true); startLevel(S.stats.stage, false); break;
      case 'daily': openDaily(); break;
      case 'trophies': openTrophies(); break;
      case 'settings': openSettings(); break;
      case 'shop': openSettings('[data-act="buy-noads"]'); break;
      case 'home': closeModal(true); goHome(); break;
      case 'exit-game': closeModal(true); saveNow(); nat('exitGame'); break;
      case 'pause': openPause(); break;
      case 'close': closeModal(); break;
      case 'undo': onUndo(); break;
      case 'hint': onHint(); break;
      case 'add': onAdd(); break;
      case 'next': closeModal(true); runQueueOr(nextLevel); break;
      case 'retry': {
        closeModal(true);
        var g = G(); if (!g) break;
        if (g.practice) { startTutorialBoard(); break; }
        if (g.kind === 'classic') S.slots.classic = levelGame(g.stage);
        else S.slots.daily = makeGame('daily', L.DAILY_COLS, g.initial.map(function (c) { return { v: c.v, c: false }; }), { date: g.date, maxAdds: L.DAILY_ADDS });
        enterGame(true); save(); break;
      }
      case 'restart': {
        closeModal(true);
        var gg = G(); if (!gg) break;
        if (gg.practice) { startTutorialBoard(); break; }
        if (gg.kind === 'classic') S.slots.classic = levelGame(gg.stage);
        else S.slots.daily = makeGame('daily', L.DAILY_COLS, gg.initial.map(function (c) { return { v: c.v, c: false }; }), { date: gg.date, maxAdds: L.DAILY_ADDS });
        endTutorial(false); enterGame(true); save(); break;
      }
      case 'daily-cal': closeModal(true); afterQueue = null; openDaily(); break;
      case 'daily-play': startDaily(calSel || todayKey()); break;
      case 'cal-day': calSel = val; renderDaily(); break;
      case 'cal-prev': calMonth.m--; if (calMonth.m < 0) { calMonth.m = 11; calMonth.y--; } renderDaily(); break;
      case 'cal-next': calMonth.m++; if (calMonth.m > 11) { calMonth.m = 0; calMonth.y++; } renderDaily(); break;
      case 'tab': renderTrophies(val); break;
      case 'claim': claimAch(val, b); break;
      case 'claim-all': ACH.forEach(function (a) { if (S.ach[a[0]] && !S.achClaimed[a[0]]) { S.achClaimed[a[0]] = true; S.wallet.bonus += 1; } }); save(); sfx('coin'); sfx('gift', { delay: 0.1 });
        if (fxOn()) { var cc = center(b); FX.burst(cc.x, cc.y, { count: 30, colors: FX_COLORS, speed: 380, size: 5 }); } renderTrophies('ach'); break;
      case 'share': doShare(G() && G().date); break;
      case 'rate-app': rateApp(); break;
      case 'share-app': shareApp(); break;
      case 'gift-claim': claimGift(Number(val) || 1); break;
      case 'gift-double': watchVideo('gift_double'); break;
      case 'toggle': {
        S.settings[val] = !S.settings[val]; sfx('tap'); applySettings(); save();
        if (screen === 'game') refreshTiles();
        openSettings('[data-val="' + val + '"]'); break;
      }
      case 'set': sfx('tap'); setSetting(b.getAttribute('data-key'), val); break;
      case 'set-theme': {
        var fromSettings = modalKind === 'settings';
        S.settings.theme = val; applySettings(); save();
        if (screen === 'home') renderHome();
        if (screen === 'game') refreshTiles();
        if (fromSettings) openSettings('[data-act="set-theme"][data-val="' + val + '"]'); else closeModal();
        break;
      }
      case 'theme-locked': sfx('error', { gain: 0.6 }); toast(b.querySelector('small') ? b.querySelector('small').textContent : ''); break;
      case 'howto': openHowTo(0); break;
      case 'help': openHelp(); break;
      case 'how-next': openHowTo(howStep + 1); break;
      case 'replay-tut': closeModal(true); startTutorialBoard(); break;
      case 'rw-hint': watchVideo('hint'); break;
      case 'rw-add': watchVideo('extra_add'); break;
      case 'buy-noads': nat('buy', PRODUCT_NO_ADS); break;
      case 'buy-hints': nat('buy', PRODUCT_HINTS); break;
      case 'restore': nat('restorePurchases'); toast(tr('restoreDone')); break;
      case 'play-ach': nat('showAchievements'); break;
      case 'signin': nat('signIn'); break;
      case 'privacy-options': nat('showPrivacyOptions'); break;
      case 'privacy-policy': nat('openUrl', (S.settings.lang === 'he' && P.info.privacyUrlHe) || P.info.privacyUrl || ''); break;
      case 'support': openSupport(); break;
      case 'cloud-use': { var obj = pendingCloud; pendingCloud = null; closeModal(true); if (obj) { applyCloud(obj); toast(tr('cloudRestored')); } break; }
      case 'cloud-keep': pendingCloud = null; closeModal(); cloudSave(true); break;
    }
  });
  function startTutorialBoard() {
    // A practice run on the teaching board that does not change journey progress.
    var g = makeGame('classic', 7, L.TUTORIAL.map(function (v) { return { v: v, c: false }; }), { stage: 1, practice: true });
    S.slots.practice = g; S.active = 'practice';
    enterGame(true);
    setTimeout(function () {
      if (screen !== 'game' || G() !== g || g.moves !== 0 || g.adds !== 0 || tut) return;
      tut = { step: 0, steps: TUT_STEPS }; showTutStep();
    }, 900);
  }
  document.addEventListener('input', function (ev) {
    var k = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-slider');
    if (!k) return;
    var v = Math.max(0, Math.min(100, Math.round(Number(ev.target.value) / 5) * 5));
    S.settings[k] = v;
    var out = ev.target.parentNode.querySelector('output'); if (out) out.textContent = v + '%';
    A.setSettings({ volume: S.settings.volume, musicVolume: S.settings.musicVolume });
    save();
  });
  document.addEventListener('change', function (ev) { if (ev.target && ev.target.getAttribute && ev.target.getAttribute('data-slider') === 'volume') sfx('select1'); });
  $('modal').addEventListener('click', function (ev) { if (ev.target === $('modal') && modalDismiss) closeModal(); });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !$('modal').hidden && modalDismiss) closeModal();
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { A.pause(); FX.clear(); saveNow(); cloudSave(true); }
    else {
      if (!nativePaused && !pendingReward && !pendingInterstitial) A.resume();
      refreshDay();
    }
  });
  window.addEventListener('resize', function () { uiScale(); FX.resize(); if (screen === 'game') layoutBoard(); });
  try {
    var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (mq.addEventListener) mq.addEventListener('change', function (e) { reduced = !!e.matches; applySettings(); });
  } catch (e) { /* ignore */ }

  /* ================================================================ boot */
  injectDefs();
  FX.init($('fx'), $('floaters'));
  // A practice board is never persisted as the journey slot.
  if (S.active === 'practice') S.active = 'classic';
  delete S.slots.practice;
  if (!S.slots.classic || S.slots.classic.stage !== S.stats.stage) {
    if (S.slots.classic && !S.slots.classic.over && S.slots.classic.stage < S.stats.stage) S.slots.classic = null;
  }
  applySettings();
  if (S.active === 'daily' && (!S.slots.daily || S.slots.daily.date !== todayKey())) S.active = 'classic';
  var firstRun = !S.settings.tutorialSeen && S.stats.stage === 1 && !S.slots.classic;
  renderHome();
  setTimeout(function () {
    $('splash').classList.add('out');
    setTimeout(function () { $('splash').hidden = true; }, 600);
    if (firstRun) startLevel(1, true);
    else { showScreen('home'); setTimeout(maybeGift, 700); }
  }, TEST ? 50 : 1300);
  $('home').hidden = false;
  saveNow();
  nat('ready');

  if (TEST) {
    window.TTDebug = { S: S, G: G, L: L, onTile: onTile, onAdd: onAdd, onHint: onHint, onUndo: onUndo, startLevel: startLevel, startDaily: startDaily,
      goHome: goHome, openDaily: openDaily, openTrophies: openTrophies, openSettings: openSettings, win: win, lose: lose, ids: function () { return ids; },
      screen: function () { return screen; }, modal: function () { return modalKind; }, audio: A.state, fx: FX.active, tut: function () { return tut; },
      howStep: function () { return howStep; }, howIntro: function () { return howIntro; }, coach: function () { return !$('coach').hidden; },
      maybeGift: maybeGift, claimGift: claimGift, checkAch: checkAch, saveNow: saveNow, watchVideo: watchVideo, nextLevel: nextLevel,
      doPair: doPair, checkStuck: checkStuck, openLose: openLose, openHintOffer: openHintOffer, adBreakAllowed: adBreakAllowed, applyCloud: applyCloud, slimState: slimState,
      freeHintsLeft: freeHintsLeft, addsLeft: addsLeft, hintsAvailable: hintsAvailable, closeModal: closeModal, refreshVideoOffers: refreshVideoOffers,
      status: function () { return { pendingReward: !!pendingReward, pendingInterstitial: pendingInterstitial, modal: modalKind, busy: busy, hint: hint, sel: sel }; },
      setBoard: function (values, extra) {
        var g = makeGame('classic', (extra && extra.cols) || 7, values.map(function (v) { return { v: Math.abs(v), c: v < 0 }; }), Object.assign({ stage: S.stats.stage }, extra || {}));
        S.slots.classic = g; S.active = 'classic'; closeModal(true); endTutorial(false); enterGame(false); return g;
      } };
  }
}());
