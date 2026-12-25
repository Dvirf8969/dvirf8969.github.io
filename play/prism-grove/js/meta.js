/* Prism Grove meta layer: dates, daily history, gifts, trophies, collections and save hygiene.
 * Pure functions only (no DOM, storage or network), shared by the app and the Node tests. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PGMeta = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function record(x) {
    if (x === null || typeof x !== 'object' || Array.isArray(x)) return false;
    var proto = Object.getPrototypeOf(x);
    return proto === Object.prototype || proto === null;
  }
  function count(x, fallback, max) { return Number.isSafeInteger(x) && x >= 0 && x <= (max == null ? 1000000000 : max) ? x : fallback; }

  /* ------------------------------------------------------------ dates (local calendar days) */
  function keyOf(dt) { return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()); }
  function parseKey(key) { var p = key.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function dayShift(key, delta) { var d = parseKey(key); return keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta)); }
  function validDateKey(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
    var p = key.split('-').map(Number);
    if (p[0] < 2000 || p[0] > 2199) return false;
    var d = new Date(p[0], p[1] - 1, p[2]);
    return d.getFullYear() === p[0] && d.getMonth() + 1 === p[1] && d.getDate() === p[2];
  }
  function daysInMonth(year, month0) { return new Date(year, month0 + 1, 0).getDate(); }
  function monthKey(year, month0) { return year + '-' + pad2(month0 + 1); }
  function shiftDailyMonth(key, delta, first, today) {
    var d = parseKey(key), year = d.getFullYear(), month = d.getMonth() + delta;
    var day = Math.min(d.getDate(), daysInMonth(year, month));
    var target = keyOf(new Date(year, month, day));
    return target < first ? first : target > today ? today : target;
  }

  /* The short board cache can forget a daily win or contain only a later replay. */
  function scoreWin(cached, history, stars, moves) {
    var firstClear = !cached && !history;
    var priorStars = Math.max(cached ? cached.stars : 0, history ? history.s : 0);
    var priorMoves = Math.min(cached ? cached.bestMoves : Infinity, history ? history.m : Infinity);
    return {
      firstClear: firstClear,
      best: !firstClear && (stars > priorStars || moves < priorMoves),
      record: { stars: Math.max(stars, priorStars), bestMoves: Math.min(moves, priorMoves) }
    };
  }

  /* ------------------------------------------------------------ daily bloom */
  /* Consecutive bloomed days ending today (or yesterday, so an unplayed today keeps the streak alive). */
  /* A streak counts puzzles solved on their own day. Catching up on a past day fills the calendar
   * and the monthly trophy, but does not extend a streak. Older records have no solve day. */
  function solvedOnDay(daily, day) { var r = daily[day]; return !!r && (!r.t || r.t === day); }
  function dailyStreak(daily, todayKey) {
    var day = solvedOnDay(daily, todayKey) ? todayKey : dayShift(todayKey, -1), n = 0;
    while (solvedOnDay(daily, day) && n < 100000) { n++; day = dayShift(day, -1); }
    return n;
  }
  /* Longest run of consecutive days anywhere in the history. */
  function bestStreak(daily) {
    var keys = Object.keys(daily).filter(function (k) { return validDateKey(k) && solvedOnDay(daily, k); }).sort(), best = 0, run = 0, prev = null;
    keys.forEach(function (k) {
      run = prev && dayShift(prev, 1) === k ? run + 1 : 1;
      if (run > best) best = run;
      prev = k;
    });
    return best;
  }
  var TROPHY_TIERS = [{ id: 'bronze', days: 7, reward: 1 }, { id: 'silver', days: 15, reward: 2 }, { id: 'gold', days: 0, reward: 3 }];
  function monthProgress(daily, year, month0) {
    var total = daysInMonth(year, month0), done = 0;
    for (var d = 1; d <= total; d++) if (daily[year + '-' + pad2(month0 + 1) + '-' + pad2(d)]) done++;
    var tier = done >= total ? 'gold' : done >= 15 ? 'silver' : done >= 7 ? 'bronze' : null;
    return { done: done, total: total, tier: tier };
  }
  function tierRank(tier) { return tier === 'gold' ? 3 : tier === 'silver' ? 2 : tier === 'bronze' ? 1 : 0; }
  function tierReward(tier) { var t = TROPHY_TIERS.filter(function (x) { return x.id === tier; })[0]; return t ? t.reward : 0; }

  /* ------------------------------------------------------------ daily gift */
  var GIFT_CYCLE = [1, 1, 2, 1, 2, 2, 3];
  function giftFor(streakDay) { return GIFT_CYCLE[(Math.max(1, streakDay) - 1) % GIFT_CYCLE.length]; }
  function nextGiftStreak(gift, todayKey) {
    if (!gift || !gift.last) return 1;
    if (gift.last === todayKey) return gift.streak || 1;
    return gift.last === dayShift(todayKey, -1) ? (gift.streak || 0) + 1 : 1;
  }
  /* Rewards are hints for adult players and stars for everyone else (who always has unlimited hints). */
  function rewardAmount(units, adult) { return adult ? units : units * 2; }

  /* ------------------------------------------------------------ collections */
  var LIGHTS = [
    { id: 'gold', stars: 0, core: '#FFF8DF', mid: '#FFD76A', glow: '#FFB938', petal: '#FFC94D', petal2: '#FF9F43' },
    { id: 'moon', stars: 30, core: '#F4FBFF', mid: '#A9DAFF', glow: '#6DB8FF', petal: '#BFE3FF', petal2: '#7EA8FF' },
    { id: 'dawn', stars: 90, core: '#FFF4EA', mid: '#FFB98C', glow: '#FF8A5C', petal: '#FFC2A0', petal2: '#FF7F66' },
    { id: 'rose', stars: 150, core: '#FFF0F6', mid: '#FF9CC8', glow: '#FF5FA2', petal: '#FFB3D6', petal2: '#E8579A' },
    { id: 'rainbow', stars: 240, core: '#FFFFFF', mid: '#FFD76A', glow: '#B58CFF', petal: '#FF9CC8', petal2: '#7FE3C5', rainbow: true }
  ];
  function lightById(id) { return LIGHTS.filter(function (l) { return l.id === id; })[0] || LIGHTS[0]; }
  function lightUnlocked(id, stars) { var l = LIGHTS.filter(function (x) { return x.id === id; })[0]; return !!l && stars >= l.stars; }
  var PALETTES = ['forest', 'aurora', 'dusk', 'sand'];
  /* Every chapter is free for every player. */
  var CHAPTERS = [
    { id: 'free', key: 'forest', number: 1, start: 1, end: 60 },
    { id: 'aurora', key: 'aurora', number: 2, start: 61, end: 120 },
    { id: 'solstice', key: 'solstice', number: 3, start: 121, end: 180 }
  ];
  function chapterOf(level) {
    var n = Number(level);
    return CHAPTERS.filter(function (c) { return n >= c.start && n <= c.end; })[0] || CHAPTERS[0];
  }
  function isLevelKey(key) { return /^(?:[1-9]|[1-9]\d|1[0-7]\d|180)$/.test(String(key)); }

  /* Campaign summary from the engine's sanitized `completed` map. */
  function campaign(completed) {
    var out = { solved: 0, stars: 0, perfect: 0, packs: { free: 0, aurora: 0, solstice: 0 }, frontier: { free: 0, aurora: 60, solstice: 120 } };
    Object.keys(completed || {}).forEach(function (key) {
      if (!isLevelKey(key)) return;
      var rec = completed[key], n = Number(key), ch = chapterOf(n);
      out.solved++; out.stars += rec.stars; if (rec.stars === 3) out.perfect++;
      out.packs[ch.id]++;
      if (n > out.frontier[ch.id]) out.frontier[ch.id] = n;
    });
    return out;
  }
  /* A level opens when it is the chapter's first level or the level before it was solved (or it was solved before). */
  function levelOpen(level, completed) {
    var ch = chapterOf(level);
    if (level === ch.start) return true;
    return !!(completed[String(level)] || completed[String(level - 1)]);
  }
  function clearings(solvedInChapter) { return Math.min(6, Math.floor(solvedInChapter / 10)); }

  /* ------------------------------------------------------------ meta save hygiene */
  var ACH_KEYS = ['first_light', 'first_flower', 'level_10', 'level_30', 'level_60', 'stars_30', 'stars_90', 'stars_180', 'perfect_10',
    'no_hint_20', 'daily_1', 'daily_7', 'daily_30', 'streak_7', 'gift_7', 'clearing_1', 'clearing_6', 'turns_1000', 'trophy_gold'];
  var MAX_DAILY = 4000;

  function cleanDaily(raw) {
    var out = {};
    if (!record(raw)) return out;
    Object.keys(raw).filter(validDateKey).sort().reverse().slice(0, MAX_DAILY).forEach(function (k) {
      var r = raw[k];
      if (record(r) && Number.isInteger(r.s) && r.s >= 1 && r.s <= 3) {
        out[k] = { s: r.s, m: count(r.m, 0, 1000000) };
        if (validDateKey(r.t)) out[k].t = r.t;
      }
    });
    return out;
  }
  /* Hints already spent on each daily puzzle (the engine save keeps only the most recent daily boards). */
  function cleanDailyHints(raw) {
    var out = {};
    if (!record(raw)) return out;
    Object.keys(raw).filter(validDateKey).sort().reverse().slice(0, MAX_DAILY).forEach(function (k) {
      var h = raw[k];
      if (record(h)) { var sp = count(h.s, 0, 100), rw = count(h.r, 0, 100); if (sp || rw) out[k] = { s: sp, r: rw }; }
    });
    return out;
  }
  function cleanSettings(raw, legacy) {
    var r = record(raw) ? raw : {}, lg = legacy || {};
    var legacyVolume = { 25: 45, 60: 75, 100: 100 }[lg.volume];
    var sound = typeof r.sound === 'boolean' ? r.sound : lg.sound !== 'off';
    // Mix 2 (1.0.5): effects at full level and the music well under them. Saves from before it that
    // still hold the old default levels (80 and 55) move to the new defaults once.
    var volume = count(r.volume, legacyVolume || 100, 100), musicVolume = count(r.musicVolume, 50, 100);
    if (r.mix !== 2) { if (volume === 80) volume = 100; if (musicVolume === 55) musicVolume = 50; }
    return {
      sound: sound,
      music: typeof r.music === 'boolean' ? r.music : sound,
      volume: volume,
      musicVolume: musicVolume,
      haptics: typeof r.haptics === 'boolean' ? r.haptics : lg.haptics !== 'off',
      light: LIGHTS.some(function (l) { return l.id === r.light; }) ? r.light : 'gold',
      howSeen: r.howSeen === true,
      mix: 2
    };
  }
  function cleanMeta(raw, legacy) {
    var r = record(raw) ? raw : {};
    var ach = {}, claimed = {}, trophies = {}, cleared = {};
    if (record(r.ach)) ACH_KEYS.forEach(function (k) { var t = count(r.ach[k], 0, Number.MAX_SAFE_INTEGER); if (t) ach[k] = t; });
    if (record(r.achClaimed)) ACH_KEYS.forEach(function (k) { if (ach[k] && r.achClaimed[k] === true) claimed[k] = true; });
    if (record(r.trophies)) Object.keys(r.trophies).forEach(function (k) {
      if (/^\d{4}-\d{2}$/.test(k) && validDateKey(k + '-01') && tierRank(r.trophies[k])) trophies[k] = r.trophies[k];
    });
    if (record(r.clearings)) CHAPTERS.forEach(function (c) { cleared[c.id] = count(r.clearings[c.id], 0, 6); });
    else CHAPTERS.forEach(function (c) { cleared[c.id] = 0; });
    var g = record(r.gift) && validDateKey(r.gift.last) ? r.gift : null;
    var wv = record(r.winVideos) && validDateKey(r.winVideos.day) ? r.winVideos : null;
    var br = record(r.breaks) ? r.breaks : {};
    var w = record(r.wallet) ? r.wallet : {}, st = record(r.stats) ? r.stats : {};
    return {
      v: 1,
      settings: cleanSettings(r.settings, legacy),
      daily: cleanDaily(r.daily),
      gift: g ? { last: g.last, streak: count(g.streak, 1, 100000) || 1, best: count(g.best, 0, 100000) } : { last: null, streak: 0, best: 0 },
      wallet: { hints: count(w.hints, 0, 100000), stars: count(w.stars, 0, 1000000) },
      ach: ach, achClaimed: claimed, trophies: trophies, clearings: cleared,
      lights: Array.isArray(r.lights) ? r.lights.filter(function (id) { return LIGHTS.some(function (l) { return l.id === id; }); }).slice(0, LIGHTS.length) : ['gold'],
      dailyHints: cleanDailyHints(r.dailyHints),
      winVideos: wv ? { day: wv.day, n: count(wv.n, 0, 100) } : { day: null, n: 0 },
      // Ad breaks (since 1.0.16): when the last one showed, journey wins since then, and how many showed in all
      breaks: { last: count(br.last, 0, Number.MAX_SAFE_INTEGER), wins: count(br.wins, 0, 1000), seen: count(br.seen, 0, 1000000) },
      stats: { turns: count(st.turns, 0, Number.MAX_SAFE_INTEGER), noHint: count(st.noHint, 0, 1000000), hints: count(st.hints, 0, Number.MAX_SAFE_INTEGER),
        wins: count(st.wins, 0, Number.MAX_SAFE_INTEGER), flowers: count(st.flowers, 0, Number.MAX_SAFE_INTEGER) },
      installedAt: count(r.installedAt, 0, Number.MAX_SAFE_INTEGER) || null,
      reviewAsked: r.reviewAsked === true,
      reviewAgain: r.reviewAgain === true,
      tutorialDone: r.tutorialDone === true
    };
  }

  return Object.freeze({
    pad2: pad2, record: record, count: count, keyOf: keyOf, parseKey: parseKey, dayShift: dayShift, validDateKey: validDateKey,
    daysInMonth: daysInMonth, monthKey: monthKey, shiftDailyMonth: shiftDailyMonth, scoreWin: scoreWin,
    dailyStreak: dailyStreak, bestStreak: bestStreak, TROPHY_TIERS: TROPHY_TIERS,
    monthProgress: monthProgress, tierRank: tierRank, tierReward: tierReward, GIFT_CYCLE: GIFT_CYCLE, giftFor: giftFor,
    nextGiftStreak: nextGiftStreak, rewardAmount: rewardAmount, LIGHTS: LIGHTS, lightById: lightById, lightUnlocked: lightUnlocked,
    PALETTES: PALETTES, CHAPTERS: CHAPTERS, chapterOf: chapterOf, isLevelKey: isLevelKey, campaign: campaign, levelOpen: levelOpen,
    clearings: clearings, ACH_KEYS: ACH_KEYS, cleanDaily: cleanDaily, cleanDailyHints: cleanDailyHints, cleanSettings: cleanSettings, cleanMeta: cleanMeta
  });
}));
