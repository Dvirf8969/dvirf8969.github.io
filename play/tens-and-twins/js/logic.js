/* Tens & Twins game logic. Pure functions: no DOM, storage, clock or network.
 * Loaded as a browser global (TTLogic) and as a CommonJS module for tests. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TTLogic = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAX_BOARD_CELLS = 2048;
  // Older builds allowed larger boards. Restore them, but do not let them grow further.
  var MAX_SAVED_BOARD_CELLS = 8192;
  var LEVELS_PER_CHAPTER = 20;
  var CLASSIC_ADDS = 5, DAILY_ADDS = 3, DAILY_COLS = 7, DAILY_COUNT = 28;

  /* ------------------------------------------------------------ randomness */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    var h = 2166136261;
    for (var k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /* ------------------------------------------------------------ board rules
   * Two live cells pair when their values are equal or sum to 10 and they are
   * connected: next live cell in reading order (rows wrap), or the next live
   * cell straight down / diagonally. Cleared cells never block. */
  function forward(cells, cols, i) {
    var n = cells.length, out = [];
    for (var k = i + 1; k < n; k++) { if (!cells[k].c) { out.push(k); break; } }
    var r = Math.floor(i / cols), c = i % cols;
    var dirs = [[1, 0], [1, 1], [1, -1]];
    for (var d = 0; d < dirs.length; d++) {
      var rr = r + dirs[d][0], cc = c + dirs[d][1];
      while (cc >= 0 && cc < cols) {
        var idx = rr * cols + cc;
        if (idx >= n) break;
        if (!cells[idx].c) { if (out.indexOf(idx) < 0) out.push(idx); break; }
        rr += dirs[d][0]; cc += dirs[d][1];
      }
    }
    return out;
  }
  function backward(cells, cols, i) {
    var out = [];
    for (var k = i - 1; k >= 0; k--) { if (!cells[k].c) { out.push(k); break; } }
    var r = Math.floor(i / cols), c = i % cols;
    var dirs = [[-1, 0], [-1, 1], [-1, -1]];
    for (var d = 0; d < dirs.length; d++) {
      var rr = r + dirs[d][0], cc = c + dirs[d][1];
      while (rr >= 0 && cc >= 0 && cc < cols) {
        var idx = rr * cols + cc;
        if (!cells[idx].c) { if (out.indexOf(idx) < 0) out.push(idx); break; }
        rr += dirs[d][0]; cc += dirs[d][1];
      }
    }
    return out;
  }
  function neighbors(cells, cols, i) {
    var f = forward(cells, cols, i), b = backward(cells, cols, i);
    for (var k = 0; k < b.length; k++) if (f.indexOf(b[k]) < 0) f.push(b[k]);
    return f;
  }
  function valuesMatch(a, b) { return a === b || a + b === 10; }
  function canPair(cells, cols, i, j) {
    if (i === j) return false;
    var a = cells[i], b = cells[j];
    if (!a || !b || a.c || b.c) return false;
    if (!valuesMatch(a.v, b.v)) return false;
    return neighbors(cells, cols, i).indexOf(j) >= 0;
  }
  function allPairs(cells, cols) {
    var out = [];
    for (var i = 0; i < cells.length; i++) {
      if (cells[i].c) continue;
      var f = forward(cells, cols, i);
      for (var k = 0; k < f.length; k++) {
        if (valuesMatch(cells[i].v, cells[f[k]].v)) out.push([i, f[k]]);
      }
    }
    return out;
  }
  function firstPair(cells, cols) {
    for (var i = 0; i < cells.length; i++) {
      if (cells[i].c) continue;
      var f = forward(cells, cols, i);
      for (var k = 0; k < f.length; k++) {
        if (valuesMatch(cells[i].v, cells[f[k]].v)) return [i, f[k]];
      }
    }
    return null;
  }
  /* Smallest number of cells skipped along a connecting line (0 = touching). */
  function pairGap(cells, cols, i, j) {
    if (i > j) { var s = i; i = j; j = s; }
    var best = Infinity, n = cells.length;
    // reading order
    var k = i + 1, gap = 0;
    while (k < n && cells[k].c && k !== j) { k++; gap++; }
    if (k === j) best = Math.min(best, gap);
    var r = Math.floor(i / cols), c = i % cols, dirs = [[1, 0], [1, 1], [1, -1]];
    for (var d = 0; d < dirs.length; d++) {
      var rr = r + dirs[d][0], cc = c + dirs[d][1], g = 0;
      while (cc >= 0 && cc < cols) {
        var idx = rr * cols + cc;
        if (idx >= n) break;
        if (idx === j) { best = Math.min(best, g); break; }
        if (!cells[idx].c) break;
        g++; rr += dirs[d][0]; cc += dirs[d][1];
      }
    }
    return best;
  }
  function removeRows(cells, cols) {
    var removed = 0, r = 0;
    while (r * cols < cells.length) {
      var s = r * cols, e = Math.min(s + cols, cells.length), full = true;
      for (var k = s; k < e; k++) { if (!cells[k].c) { full = false; break; } }
      if (full) { cells.splice(s, e - s); removed++; } else { r++; }
    }
    return removed;
  }
  /* Which row indexes (of the current layout) are completely cleared. */
  function fullRows(cells, cols) {
    var rows = [];
    for (var r = 0; r * cols < cells.length; r++) {
      var s = r * cols, e = Math.min(s + cols, cells.length), full = true;
      for (var k = s; k < e; k++) { if (!cells[k].c) { full = false; break; } }
      if (full) rows.push(r);
    }
    return rows;
  }
  function genCells(seed, count) {
    var rnd = mulberry32(seed), cells = [];
    for (var k = 0; k < count; k++) cells.push({ v: 1 + Math.floor(rnd() * 9), c: false });
    return cells;
  }
  function appendRemaining(cells) {
    var rem = [];
    for (var k = 0; k < cells.length; k++) if (!cells[k].c) rem.push({ v: cells[k].v, c: false });
    for (var m = 0; m < rem.length; m++) cells.push(rem[m]);
    return rem.length;
  }
  function canAppendRemaining(cells) {
    var remaining = 0;
    for (var i = 0; i < cells.length; i++) if (!cells[i].c) remaining++;
    return remaining > 0 && cells.length + remaining <= MAX_BOARD_CELLS;
  }
  function liveCount(cells) {
    var n = 0;
    for (var i = 0; i < cells.length; i++) if (!cells[i].c) n++;
    return n;
  }
  /* Randomized playouts: true when some playout clears the board within maxAdds. */
  function solvable(cells, cols, maxAdds, seed, tries) {
    return minAddsFound(cells, cols, maxAdds, seed, tries) >= 0;
  }
  function minAddsFound(cells, cols, maxAdds, seed, tries) {
    var rnd = mulberry32(seed ^ 0x9E3779B9), best = -1;
    for (var t = 0; t < tries; t++) {
      var cs = cells.map(function (x) { return { v: x.v, c: x.c }; });
      var adds = 0, guard = 0, cap = best >= 0 ? best : maxAdds;
      while (guard++ < 1600) {
        var pairs = allPairs(cs, cols);
        if (!pairs.length) {
          if (adds < cap && cs.length && canAppendRemaining(cs)) { appendRemaining(cs); adds++; continue; }
          break;
        }
        var p = pairs[Math.floor(rnd() * pairs.length)];
        cs[p[0]].c = true; cs[p[1]].c = true;
        removeRows(cs, cols);
        if (!cs.length) { if (best < 0 || adds < best) best = adds; break; }
      }
      if (best === 0) break;
    }
    return best;
  }

  /* ------------------------------------------------------------ daily puzzle (unchanged generator) */
  function dailyCells(key, maxCandidates) {
    var base = hashStr('tens-twins-' + key);
    for (var t = 0; t < maxCandidates; t++) {
      var cells = genCells((base + Math.imul(t, 1013)) >>> 0, DAILY_COUNT);
      if (allPairs(cells, DAILY_COLS).length >= 4 && solvable(cells, DAILY_COLS, DAILY_ADDS, base + t, 140)) return cells;
    }
    // Every adjacent pair in the deterministic fallback can be cleared without an add.
    var rnd = mulberry32(base), fallback = [];
    for (var i = 0; i < 14; i++) {
      var value = 1 + Math.floor(rnd() * 9);
      fallback.push({ v: value, c: false }, { v: 10 - value, c: false });
    }
    return fallback;
  }

  /* ------------------------------------------------------------ journey levels
   * Level 1 is a hand-made teaching board. Since 2.0.10 the challenge rises from
   * level to level in two ways: fewer additions per board (5 up to level 10, 4 up
   * to level 30, then 3), and boards that random play clears less and less often
   * within those additions. Each level deals PICK_CANDIDATES boards from its seed
   * and uses the one whose random-play success is closest to the level's target
   * (targetSuccess). LEVEL_PICKS holds those choices for the first PICKED_LEVELS
   * levels of each board width (scripts/pick_levels.cjs computes them with 160
   * playouts per board); later levels choose on the device from fewer boards and
   * playouts. A chosen board always has opening pairs and was cleared by random
   * play within its additions. */
  var TUTORIAL = [7, 7, 2, 8, 4, 1, 9, 3, 2, 8, 5, 6, 5, 7];
  var PICK_CANDIDATES = 36, PICKED_LEVELS = 300, DEVICE_CANDIDATES = 12, DEVICE_TRIES = 24;
  var LEVEL_PICKS = {
    7: '5dr0wy6krzipbl9ffk3yjt9k91bmyj6tyv82xacs96g3npb17k8gciic03il330m567r2tjn7zagf22vmcfgglr5aay2mdk64v1g9mrafk94gm6oay2ewzeqvfdlgqxwh75am2c89gwaci52edstwoa6p7a9zka9zqiv1e995ika4p5o84norzyd91njuo2ud24pen6tk57p1nhu32e4e9i5wgtk28rlizlebxm6ybse44z9gvv2r8z2f17hlkz3jqyzj49a6v64kst6rn9t2e2g159loujcmr8eyq0cpb5r',
    9: 'w4ncm0mw7j3v51x4ig00ul99n5ihu34619h2dif29ohkh6eoa1og93ab5h84qd37gffps411nwebr1nr2su253muby974o6joftf1l8xd63ifaf080j5a1r7e6hpfx8s50qfisjdy81eex38v7u5iv1k08sq8j5rwb20stlu8my4dgapziu21bek8qe5b4hywdmpg58k4a1xjpfapg3ef4vt9w93ia2zi79geucuqrmugmv1mapwhj9e67gyswx9b3gf4vdi2p0yqjt1s4jct7vgql3uzvtmqwrqzcqwfvpa'
  };
  function addsForLevel(level) { return level <= 10 ? 5 : level <= 30 ? 4 : 3; }
  /* Share of random playouts that should clear a level's board within its additions. */
  var TARGETS = [[1, 0.97], [10, 0.8], [11, 0.82], [30, 0.6], [31, 0.62], [60, 0.45], [120, 0.33], [200, 0.25]];
  function targetSuccess(level) {
    if (level <= TARGETS[0][0]) return TARGETS[0][1];
    for (var i = 1; i < TARGETS.length; i++) {
      var a = TARGETS[i - 1], b = TARGETS[i];
      if (level <= b[0]) return a[1] + (b[1] - a[1]) * (level - a[0]) / (b[0] - a[0]);
    }
    return TARGETS[TARGETS.length - 1][1];
  }
  /* Additions used by one random playout that clears the board, or -1. */
  function playoutAdds(cells, cols, maxAdds, rnd) {
    var cs = cells.map(function (x) { return { v: x.v, c: x.c }; }), adds = 0, guard = 0;
    while (guard++ < 4000) {
      var pairs = allPairs(cs, cols);
      if (!pairs.length) {
        if (adds < maxAdds && cs.length && canAppendRemaining(cs)) { appendRemaining(cs); adds++; continue; }
        return -1;
      }
      var p = pairs[Math.floor(rnd() * pairs.length)];
      cs[p[0]].c = true; cs[p[1]].c = true;
      removeRows(cs, cols);
      if (!cs.length) return adds;
    }
    return -1;
  }
  /* Share of `tries` random playouts that clear the board within maxAdds (deterministic for a seed). */
  function successRate(cells, cols, maxAdds, tries, seed) {
    var rnd = mulberry32(seed), won = 0;
    for (var t = 0; t < tries; t++) if (playoutAdds(cells, cols, maxAdds, rnd) >= 0) won++;
    return won / tries;
  }
  function candidateCells(level, cols, t) {
    return genCells((hashStr('tens-twins-level-' + level + '-' + cols) + Math.imul(t, 7919)) >>> 0, levelCount(level, cols));
  }
  /* The candidate (0..candidates-1) closest to the level's target, or -1 when none qualifies. */
  function pickLevel(level, cols, candidates, tries) {
    var best = -1, bestGap = Infinity, target = targetSuccess(level), adds = addsForLevel(level);
    for (var t = 0; t < candidates; t++) {
      var cells = candidateCells(level, cols, t);
      if (allPairs(cells, cols).length < 4) continue;
      var rate = successRate(cells, cols, adds, tries, hashStr('tens-twins-rate-' + level + '-' + cols + '-' + t));
      if (rate <= 0) continue;
      var gap = Math.abs(rate - target);
      if (gap < bestGap) { bestGap = gap; best = t; }
    }
    return best;
  }
  function levelRows(level) {
    if (level <= 1) return 2;
    if (level <= 4) return 3;
    if (level <= 14) return 4;
    if (level <= 39) return level % 3 === 0 ? 5 : 4;
    if (level <= 79) return 5;
    return level % 4 === 0 ? 6 : 5;
  }
  function levelCount(level, cols) {
    var rows = levelRows(level), count = rows * cols;
    // Every third board ends with a partial row for variety.
    if (level > 2 && level % 3 === 1) count -= Math.floor(cols / 2);
    return count;
  }
  function levelCells(level, cols) {
    level = Math.max(1, Math.floor(level));
    if (level === 1 && cols === 7) return TUTORIAL.map(function (v) { return { v: v, c: false }; });
    var table = LEVEL_PICKS[cols] || '', pick;
    if (level <= table.length) pick = parseInt(table.charAt(level - 1), 36);
    else pick = pickLevel(level, cols, DEVICE_CANDIDATES, DEVICE_TRIES);
    if (pick >= 0) return candidateCells(level, cols, pick);
    // No candidate qualified (not seen in practice): the board of versions up to 2.0.9.
    var count = levelCount(level, cols), base = hashStr('tens-twins-level-' + level + '-' + cols);
    var fallback = null;
    for (var t = 0; t < 12; t++) {
      var seed = (base + Math.imul(t, 7919)) >>> 0, cells = genCells(seed, count);
      if (allPairs(cells, cols).length < 4) continue;
      if (!fallback) fallback = cells;
      var found = minAddsFound(cells, cols, CLASSIC_ADDS - 2, seed, 24);
      if (found >= 0) return cells;
    }
    return fallback || genCells(base, count);
  }
  function chapterOf(level) {
    var index = Math.floor((Math.max(1, level) - 1) / LEVELS_PER_CHAPTER);
    var start = index * LEVELS_PER_CHAPTER + 1;
    return { index: index, number: index + 1, start: start, end: start + LEVELS_PER_CHAPTER - 1, position: level - start + 1, size: LEVELS_PER_CHAPTER };
  }
  /* Fewer adds earn more stars; rewarded extra adds count as adds. */
  function starsFor(addsUsed) {
    if (addsUsed <= 1) return 3;
    if (addsUsed <= 3) return 2;
    return 1;
  }

  /* ------------------------------------------------------------ scoring */
  var SCORE = { pair: 10, far: 5, comboStep: 2, comboCap: 20, row: 20, clear: 100, unusedAdd: 25 };
  function pairPoints(gap, combo) {
    var pts = SCORE.pair + (gap > 0 ? SCORE.far : 0);
    if (combo > 1) pts += Math.min(SCORE.comboCap, SCORE.comboStep * (combo - 1));
    return pts;
  }
  function clearBonus(addsLeft) {
    return SCORE.clear + (isFinite(addsLeft) ? Math.max(0, addsLeft) * SCORE.unusedAdd : 0);
  }

  /* ------------------------------------------------------------ dates */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function keyOf(dt) { return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate()); }
  function parseKey(key) { var p = key.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function dayShift(key, delta) { var d = parseKey(key); return keyOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta)); }
  function validDateKey(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
    var p = key.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]);
    return d.getFullYear() === p[0] && d.getMonth() + 1 === p[1] && d.getDate() === p[2];
  }
  function daysInMonth(year, month0) { return new Date(year, month0 + 1, 0).getDate(); }
  function monthKey(year, month0) { return year + '-' + pad2(month0 + 1); }
  /* Consecutive solved days ending today (or yesterday, so an unplayed today keeps the streak alive). */
  /* Consecutive days whose puzzle was solved on that day. Catching up on a past day fills the
   * calendar and monthly trophies, but does not extend a streak. Older records have no solve day. */
  function solvedOnDay(daily, day) { var r = daily[day]; return !!r && (!r.t || r.t === day); }
  function dailyStreak(daily, todayKey) {
    var day = solvedOnDay(daily, todayKey) ? todayKey : dayShift(todayKey, -1), n = 0;
    while (solvedOnDay(daily, day) && n < 100000) { n++; day = dayShift(day, -1); }
    return n;
  }
  var TROPHY_TIERS = [{ id: 'bronze', days: 7, reward: 1 }, { id: 'silver', days: 15, reward: 2 }, { id: 'gold', days: 0, reward: 3 }];
  function monthProgress(daily, year, month0) {
    var total = daysInMonth(year, month0), done = 0;
    for (var d = 1; d <= total; d++) if (daily[year + '-' + pad2(month0 + 1) + '-' + pad2(d)]) done++;
    var tier = done >= total ? 'gold' : done >= 15 ? 'silver' : done >= 7 ? 'bronze' : null;
    return { done: done, total: total, tier: tier };
  }

  /* ------------------------------------------------------------ daily gift */
  var GIFT_CYCLE = [1, 1, 2, 1, 2, 2, 3];
  function giftFor(streakDay) { return GIFT_CYCLE[(Math.max(1, streakDay) - 1) % GIFT_CYCLE.length]; }
  function nextGiftStreak(gift, todayKey) {
    if (!gift || !gift.last) return 1;
    if (gift.last === todayKey) return gift.streak || 1;
    return gift.last === dayShift(todayKey, -1) ? (gift.streak || 0) + 1 : 1;
  }

  /* ------------------------------------------------------------ save validation */
  function record(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  function count(x, fallback, max) { return Number.isSafeInteger(x) && x >= 0 && x <= (max || 1000000000) ? x : fallback; }
  function validCells(cells, allowEmpty) {
    return Array.isArray(cells) && cells.length <= MAX_SAVED_BOARD_CELLS && (allowEmpty || cells.length > 0) && cells.every(function (c) {
      return record(c) && Number.isInteger(c.v) && c.v >= 1 && c.v <= 9 && typeof c.c === 'boolean';
    });
  }
  function plainCells(cells) { return cells.map(function (c) { return { v: c.v, c: c.c }; }); }
  function cleanGame(g, kind) {
    if (!record(g) || g.kind !== kind || [7, 9].indexOf(g.cols) < 0 || !validCells(g.initial, false) || !validCells(g.cells, true)) return null;
    if (kind === 'daily' && (!validDateKey(g.date) || g.cols !== 7 || [3, 5].indexOf(g.maxAdds) < 0)) return null;
    var out = { kind: kind, cols: g.cols, cells: plainCells(g.cells), initial: plainCells(g.initial), adds: count(g.adds, 0), score: count(g.score, 0), moves: count(g.moves, 0), hints: count(g.hints, 0), usedHint: !!g.usedHint,
      bonusAdds: count(g.bonusAdds, 0, 2), videoAdds: count(g.videoAdds, 0, 2), combo: 0, bestCombo: count(g.bestCombo, 0, 100000), rows: count(g.rows, 0), hist: [], over: !!g.over, won: !!g.won };
    // A save taken during a row-clear animation can hold rows that were scored but not yet removed.
    if (!out.over) removeRows(out.cells, out.cols);
    if (kind === 'daily') { out.date = g.date; out.maxAdds = g.maxAdds; }
    else {
      out.stage = Math.max(1, count(g.stage, 1));
      // A board saved before 2.0.10 keeps the five additions it was dealt with.
      out.maxAdds = [3, 4, 5].indexOf(g.maxAdds) >= 0 ? g.maxAdds : CLASSIC_ADDS;
    }
    (Array.isArray(g.hist) ? g.hist.slice(-80) : []).forEach(function (raw) {
      try {
        var h = JSON.parse(raw);
        if (!record(h) || !validCells(h.cells, false) || !liveCount(h.cells)) return;
        // Older undo entries have no row counter. Reject damaged counts before they affect lifetime totals.
        if (h.rows !== undefined && count(h.rows, -1) < 0) return;
        if (['adds', 'score', 'moves'].every(function (k) { return count(h[k], -1) >= 0; })) out.hist.push(raw);
      } catch (e) { /* Ignore a damaged undo entry. */ }
    });
    return out;
  }
  function cleanSettings(value, defaults) {
    var s = record(value) ? value : {}, out = Object.assign({}, defaults);
    var allowed = { lang: ['en', 'he'], size: [1, 2, 3], theme: ['auto', 'light', 'dark', 'contrast', 'mint', 'ocean', 'sunset', 'lavender', 'gold'], cols: [7, 9], mode: ['classic', 'relaxed'] };
    Object.keys(allowed).forEach(function (k) { if (allowed[k].indexOf(s[k]) >= 0) out[k] = s[k]; });
    ['partners', 'vibrate', 'sound', 'music', 'tutorialSeen'].forEach(function (k) { if (typeof s[k] === 'boolean') out[k] = s[k]; });
    if (Number.isInteger(s.volume) && s.volume >= 0 && s.volume <= 100) out.volume = s.volume;
    if (Number.isInteger(s.musicVolume) && s.musicVolume >= 0 && s.musicVolume <= 100) out.musicVolume = s.musicVolume;
    return out;
  }
  function cleanStats(value) {
    var s = record(value) ? value : {}, daily = {}, levels = {};
    if (record(s.daily)) Object.keys(s.daily).slice(-20000).forEach(function (key) {
      var d = s.daily[key];
      if (validDateKey(key) && record(d) && ['m', 'a', 's'].every(function (k) { return count(d[k], -1) >= 0; })) {
        daily[key] = { m: d.m, a: d.a, s: d.s };
        if (validDateKey(d.t)) daily[key].t = d.t;
      }
    });
    if (record(s.levels)) Object.keys(s.levels).slice(0, 100000).forEach(function (key) {
      var l = s.levels[key];
      if (/^[1-9]\d{0,5}$/.test(key) && record(l) && Number.isInteger(l.st) && l.st >= 1 && l.st <= 3 && count(l.s, -1) >= 0) levels[key] = { st: l.st, s: l.s };
    });
    return { stage: Math.max(1, count(s.stage, 1)), best: count(s.best, 0), cleared: count(s.cleared, 0), daily: daily, levels: levels,
      streak: count(s.streak, 0), bestStreak: count(s.bestStreak, 0), lastDaily: validDateKey(s.lastDaily) ? s.lastDaily : null,
      played: count(s.played, 0), losses: count(s.losses, 0), bestCombo: count(s.bestCombo, 0), stars: count(s.stars, 0) };
  }

  return {
    MAX_BOARD_CELLS: MAX_BOARD_CELLS, LEVELS_PER_CHAPTER: LEVELS_PER_CHAPTER, CLASSIC_ADDS: CLASSIC_ADDS, DAILY_ADDS: DAILY_ADDS,
    DAILY_COLS: DAILY_COLS, DAILY_COUNT: DAILY_COUNT, SCORE: SCORE, TROPHY_TIERS: TROPHY_TIERS, GIFT_CYCLE: GIFT_CYCLE, TUTORIAL: TUTORIAL,
    mulberry32: mulberry32, hashStr: hashStr, forward: forward, backward: backward, neighbors: neighbors, valuesMatch: valuesMatch,
    canPair: canPair, allPairs: allPairs, firstPair: firstPair, pairGap: pairGap, removeRows: removeRows, fullRows: fullRows,
    genCells: genCells, appendRemaining: appendRemaining, canAppendRemaining: canAppendRemaining, liveCount: liveCount,
    solvable: solvable, minAddsFound: minAddsFound, dailyCells: dailyCells, levelRows: levelRows, levelCount: levelCount,
    levelCells: levelCells, addsForLevel: addsForLevel, targetSuccess: targetSuccess, playoutAdds: playoutAdds,
    successRate: successRate, candidateCells: candidateCells, pickLevel: pickLevel, LEVEL_PICKS: LEVEL_PICKS,
    PICK_CANDIDATES: PICK_CANDIDATES, PICKED_LEVELS: PICKED_LEVELS, chapterOf: chapterOf, starsFor: starsFor, pairPoints: pairPoints, clearBonus: clearBonus,
    keyOf: keyOf, parseKey: parseKey, dayShift: dayShift, validDateKey: validDateKey, daysInMonth: daysInMonth, monthKey: monthKey,
    dailyStreak: dailyStreak, monthProgress: monthProgress, giftFor: giftFor, nextGiftStreak: nextGiftStreak,
    record: record, count: count, validCells: validCells, cleanGame: cleanGame, cleanSettings: cleanSettings, cleanStats: cleanStats
  };
}));
