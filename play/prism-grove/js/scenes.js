/* Prism Grove chapter backdrops: original layered night landscapes drawn as SVG.
 * Colors come from CSS variables (the palette), so one drawing serves every palette.
 * The SVG itself is static; only small HTML overlays (twinkles, fireflies, aurora) animate. */
(function (root) {
  'use strict';
  var uid = 0;
  function rng(seed) { var s = seed >>> 0; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
  function f(n) { return Math.round(n * 10) / 10; }

  /* ------------------------------------------------------------ shapes */
  function pine(x, base, h, w) {
    var d = '';
    for (var k = 0; k < 3; k++) {
      var top = base - h + k * h * 0.26, bot = base - h * 0.12 - (2 - k) * h * 0.24, hw = w * (0.55 + 0.225 * k) / 2, dy = bot - top;
      d += 'M' + f(x) + ' ' + f(top) + 'Q' + f(x + hw * 0.3) + ' ' + f(top + dy * 0.62) + ' ' + f(x + hw) + ' ' + f(bot) +
        'L' + f(x - hw) + ' ' + f(bot) + 'Q' + f(x - hw * 0.3) + ' ' + f(top + dy * 0.62) + ' ' + f(x) + ' ' + f(top) + 'Z';
    }
    var tw = Math.max(1.4, w * 0.07);
    return d + 'M' + f(x - tw) + ' ' + f(base - h * 0.14) + 'h' + f(tw * 2) + 'V' + f(base + 2) + 'h' + f(-tw * 2) + 'Z';
  }
  function circle(cx, cy, r) { return 'M' + f(cx - r) + ' ' + f(cy) + 'a' + f(r) + ' ' + f(r) + ' 0 1 0 ' + f(2 * r) + ' 0a' + f(r) + ' ' + f(r) + ' 0 1 0 ' + f(-2 * r) + ' 0Z'; }
  function roundTree(x, base, h, w) {
    var r = w / 2, d = circle(x, base - h + r, r) + circle(x - r * 0.55, base - h + r * 1.7, r * 0.8) + circle(x + r * 0.6, base - h + r * 1.6, r * 0.85);
    var tw = Math.max(1.2, w * 0.06);
    return d + 'M' + f(x - tw) + ' ' + f(base - h + r * 2) + 'h' + f(tw * 2) + 'V' + f(base + 2) + 'h' + f(-tw * 2) + 'Z';
  }
  /* The great tree at the heart of the grove: broad canopy of overlapping crowns on a twisting trunk. */
  function greatTree(x, base, s) {
    var d = 'M' + f(x - 7 * s) + ' ' + f(base) + 'C' + f(x - 5 * s) + ' ' + f(base - 30 * s) + ' ' + f(x - 12 * s) + ' ' + f(base - 44 * s) + ' ' + f(x - 4 * s) + ' ' + f(base - 62 * s) +
      'L' + f(x + 5 * s) + ' ' + f(base - 62 * s) + 'C' + f(x + 12 * s) + ' ' + f(base - 42 * s) + ' ' + f(x + 5 * s) + ' ' + f(base - 28 * s) + ' ' + f(x + 8 * s) + ' ' + f(base) + 'Z';
    var crowns = [[0, -86, 34], [-30, -74, 26], [30, -74, 27], [-50, -60, 18], [50, -58, 19], [-16, -100, 22], [18, -98, 22], [0, -62, 24]];
    crowns.forEach(function (c) { d += circle(x + c[0] * s, base + c[1] * s, c[2] * s); });
    return d;
  }
  function crystal(x, base, h, w, tilt) {
    var t = tilt || 0;
    return 'M' + f(x - w / 2) + ' ' + f(base) + 'L' + f(x - w * 0.42 + t) + ' ' + f(base - h * 0.7) + 'L' + f(x + t) + ' ' + f(base - h) + 'L' + f(x + w * 0.42 + t) + ' ' + f(base - h * 0.7) + 'L' + f(x + w / 2) + ' ' + f(base) + 'Z';
  }
  /* Smooth ridge through points, closed to the bottom of the view. */
  function ridge(points, bottom) {
    var d = 'M' + f(points[0][0]) + ' ' + f(points[0][1]);
    for (var i = 1; i < points.length - 1; i++) {
      var mx = (points[i][0] + points[i + 1][0]) / 2, my = (points[i][1] + points[i + 1][1]) / 2;
      d += 'Q' + f(points[i][0]) + ' ' + f(points[i][1]) + ' ' + f(mx) + ' ' + f(my);
    }
    var last = points[points.length - 1];
    return d + 'L' + f(last[0]) + ' ' + f(last[1]) + 'L' + f(last[0]) + ' ' + bottom + 'L' + f(points[0][0]) + ' ' + bottom + 'Z';
  }
  function wave(y, amp, seed, n) {
    var r = rng(seed), pts = [], steps = n || 7;
    for (var i = 0; i <= steps; i++) pts.push([-20 + i * 440 / steps, y + (r() - 0.5) * 2 * amp]);
    return pts;
  }
  function yAt(pts, x) {
    for (var i = 0; i < pts.length - 1; i++) {
      if (x >= pts[i][0] && x <= pts[i + 1][0]) { var t = (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t; }
    }
    return pts[x < pts[0][0] ? 0 : pts.length - 1][1];
  }
  function stars(r, n, top, bottom) {
    var small = '', big = '';
    for (var i = 0; i < n; i++) {
      var x = r() * 400, y = top + Math.pow(r(), 1.4) * (bottom - top), s = 0.45 + r() * 0.9;
      small += circle(x, y, s);
    }
    for (var k = 0; k < 7; k++) {
      var bx = 20 + r() * 360, by = top + r() * (bottom - top) * 0.7, g = 3 + r() * 3;
      big += 'M' + f(bx) + ' ' + f(by - g) + 'L' + f(bx + g * 0.18) + ' ' + f(by - g * 0.18) + 'L' + f(bx + g) + ' ' + f(by) + 'L' + f(bx + g * 0.18) + ' ' + f(by + g * 0.18) +
        'L' + f(bx) + ' ' + f(by + g) + 'L' + f(bx - g * 0.18) + ' ' + f(by + g * 0.18) + 'L' + f(bx - g) + ' ' + f(by) + 'L' + f(bx - g * 0.18) + ' ' + f(by - g * 0.18) + 'Z';
    }
    return '<path class="c-star" d="' + small + '"/><path class="c-star big" d="' + big + '"/>';
  }
  function treeline(r, pts, count, hMin, hMax, round) {
    var d = '';
    for (var i = 0; i < count; i++) {
      var x = -10 + (i + r() * 0.8) * (420 / count);
      var y = yAt(pts, x) + 3, h = hMin + r() * (hMax - hMin);
      d += round && r() < round ? roundTree(x, y, h * 0.8, h * 0.42) : pine(x, y, h, h * (0.36 + r() * 0.1));
    }
    return d;
  }
  function peaks(list, bottom) {
    var d = 'M-20 ' + bottom;
    list.forEach(function (p) { d += 'L' + f(p[0]) + ' ' + f(p[1]); });
    return d + 'L420 ' + bottom + 'Z';
  }
  /* A snow field around a summit with a ragged lower edge; the caller clips it to the mountain. */
  function snowField(px, py, w, depth, r) {
    var d = 'M' + f(px - w) + ' ' + f(py - 12) + 'L' + f(px + w) + ' ' + f(py - 12), n = 9;
    for (var i = n; i >= 0; i--) {
      var x = px - w + 2 * w * i / n, edge = 1 - Math.abs(i - n / 2) / (n / 2);
      d += 'L' + f(x) + ' ' + f(py + depth * (0.35 + 0.65 * edge) * (0.7 + r() * 0.5));
    }
    return d + 'Z';
  }
  function lamps(r, x, y, s, n) {
    var d = '', halo = '';
    for (var i = 0; i < n; i++) {
      var a = r() * Math.PI * 2, rad = (10 + r() * 46) * s, lx = x + Math.cos(a) * rad * 1.2, ly = y + Math.sin(a) * rad * 0.7;
      d += circle(lx, ly, (1.3 + r() * 1.4) * s); halo += circle(lx, ly, (5 + r() * 4) * s);
    }
    return '<path class="c-lamphalo" d="' + halo + '"/><path class="c-lamp" d="' + d + '"/>';
  }

  function defs(id, extra) {
    return '<defs><linearGradient id="sky' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="c-sky0"/><stop offset=".55" class="c-sky1"/><stop offset="1" class="c-sky2"/></linearGradient>' +
      '<radialGradient id="halo' + id + '"><stop offset="0" class="c-halo0"/><stop offset=".4" class="c-halo1"/><stop offset="1" class="c-halo2"/></radialGradient>' +
      '<radialGradient id="glow' + id + '"><stop offset="0" class="c-glow0"/><stop offset="1" class="c-glow1"/></radialGradient>' +
      '<radialGradient id="lampg' + id + '"><stop offset="0" class="c-lampg0"/><stop offset="1" class="c-lampg1"/></radialGradient>' +
      '<linearGradient id="mist' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="c-mist0"/><stop offset=".5" class="c-mist1"/><stop offset="1" class="c-mist0"/></linearGradient>' +
      (extra || '') + '</defs>';
  }
  function sky(id, r, starTop, starBottom, n) {
    return '<rect width="400" height="860" fill="url(#sky' + id + ')"/>' + stars(r, n, starTop, starBottom);
  }

  /* ------------------------------------------------------------ chapter 1: the forest grove */
  function forest(id) {
    var r = rng(11), l1 = wave(548, 12, 21, 8), l2 = wave(612, 16, 31, 7), l3 = wave(694, 18, 41, 6), l4 = wave(792, 12, 51, 5);
    var trail = 'M214 860C230 812 170 792 186 760S250 724 222 700 186 664 204 640';
    return defs(id) + sky(id, r, 10, 500, 80) +
      '<circle cx="302" cy="132" r="150" fill="url(#halo' + id + ')"/><circle class="c-moon" cx="302" cy="132" r="29"/>' +
      '<path class="c-crater" d="' + circle(292, 124, 6.5) + circle(313, 142, 4.2) + circle(314, 119, 2.8) + circle(288, 146, 2.2) + '"/>' +
      '<ellipse cx="200" cy="585" rx="380" ry="200" fill="url(#glow' + id + ')"/>' +
      '<path class="c-l1" d="' + ridge(l1, 860) + treeline(r, l1, 34, 9, 22, 0.25) + '"/>' +
      '<rect y="512" width="400" height="120" fill="url(#mist' + id + ')"/>' +
      '<ellipse cx="200" cy="600" rx="120" ry="70" fill="url(#lampg' + id + ')"/>' +
      '<path class="c-l2" d="' + ridge(l2, 860) + treeline(r, l2.map(function (p) { return [p[0], p[1] + 2]; }), 18, 26, 50, 0.35) + greatTree(200, 616, 1) + '"/>' +
      lamps(r, 200, 530, 1, 16) +
      '<rect y="600" width="400" height="120" fill="url(#mist' + id + ')" opacity=".8"/>' +
      '<path class="c-l3" d="' + ridge(l3, 860) + treeline(r, l3, 12, 52, 104, 0.3) + '"/>' +
      '<path class="c-trail" d="' + trail + '"/>' +
      '<path class="c-l4" d="' + ridge(l4, 860) + pine(20, 812, 340, 122) + pine(-20, 842, 262, 100) + pine(384, 816, 318, 116) + pine(420, 842, 240, 94) +
      roundTree(92, 800, 92, 50) + roundTree(312, 806, 78, 42) + '"/>';
  }
  /* ------------------------------------------------------------ chapter 2: aurora trails */
  function aurora(id) {
    var r = rng(52), rangeFar = [], x;
    for (x = -20; x <= 420; x += 20 + r() * 20) rangeFar.push([x, 468 + r() * 62 - (x > 110 && x < 270 ? 44 : 0)]);
    var rangeMid = [];
    for (x = -20; x <= 420; x += 28 + r() * 26) rangeMid.push([x, 540 + r() * 44]);
    var snowD = '';
    rangeFar.forEach(function (p, i) { if (i > 0 && i < rangeFar.length - 1 && p[1] < rangeFar[i - 1][1] && p[1] < rangeFar[i + 1][1]) snowD += snowField(p[0], p[1], 34, 20 + r() * 14, r); });
    var curtain = '', skirt = '';
    for (var k = 0; k < 96; k++) {
      var cx = -12 + k * 4.45 + r() * 3, base = 258 + Math.sin(k * 0.13 + 1) * 26 + Math.sin(k * 0.31 + 2) * 12 + Math.sin(k * 0.77) * 5;
      var top = base - 60 - r() * 110 - Math.max(0, Math.sin(k * 0.09)) * 50;
      curtain += 'M' + f(cx) + ' ' + f(base) + 'V' + f(top);
      skirt += 'M' + f(cx) + ' ' + f(base + 10 + r() * 8) + 'V' + f(base - 16);
    }
    var shore = wave(658, 8, 61, 6).map(function (p) { return [p[0], p[1]]; }), l4 = wave(806, 10, 71, 5);
    var reflect = '';
    for (var j = 0; j < 14; j++) { var ry = 690 + j * 10 + r() * 4, rx = r() * 330; reflect += 'M' + f(rx) + ' ' + f(ry) + 'h' + f(20 + r() * 80) + 'v1.6h' + f(-(20 + r() * 80)) + 'Z'; }
    return defs(id, '<linearGradient id="lake' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="c-lake0"/><stop offset="1" class="c-lake1"/></linearGradient>' +
      '<linearGradient id="cur' + id + '" gradientUnits="userSpaceOnUse" x1="0" y1="300" x2="0" y2="80"><stop offset="0" class="c-aurA"/><stop offset=".35" class="c-aurB"/><stop offset="1" class="c-aurC"/></linearGradient>' +
      '<clipPath id="fclip' + id + '"><path d="' + peaks(rangeFar, 860) + '"/></clipPath>') +
      sky(id, r, 8, 470, 110) +
      '<circle cx="84" cy="96" r="96" fill="url(#halo' + id + ')" opacity=".75"/><path class="c-moon" d="M94 72a25 25 0 1 0 14 46 21 21 0 1 1-14-46Z"/>' +
      '<path class="c-skirt" d="' + skirt + '"/><path class="c-curtain" stroke="url(#cur' + id + ')" d="' + curtain + '"/>' +
      '<ellipse cx="200" cy="540" rx="340" ry="150" fill="url(#glow' + id + ')" opacity=".9"/>' +
      '<path class="c-l1 rim" d="' + peaks(rangeFar, 860) + '"/><path class="c-snow" clip-path="url(#fclip' + id + ')" d="' + snowD + '"/>' +
      '<rect y="492" width="400" height="120" fill="url(#mist' + id + ')"/>' +
      '<path class="c-l2" d="' + peaks(rangeMid, 860) + '"/>' +
      '<path class="c-l3" d="' + ridge(shore, 860) + treeline(r, shore, 26, 18, 44, 0) + '"/>' +
      '<rect y="664" width="400" height="196" fill="url(#lake' + id + ')"/>' +
      '<path class="c-curtain refl" stroke="url(#cur' + id + ')" transform="matrix(1 0 0 -.45 0 800)" d="' + curtain + '"/>' +
      '<path class="c-shine" d="' + reflect + '"/>' +
      '<path class="c-l4" d="' + ridge(l4, 860) + pine(16, 830, 300, 108) + pine(-22, 852, 230, 92) + pine(388, 834, 280, 104) + pine(422, 852, 206, 84) +
      pine(64, 822, 124, 46) + pine(344, 824, 112, 42) + 'M112 812q6-40 3-62M120 812q2-30 10-50M300 814q-4-36 2-56M292 814q-8-26-2-44' + '"/>';
  }
  /* ------------------------------------------------------------ chapter 3: solstice peaks */
  function solstice(id) {
    var r = rng(83);
    var rays = '';
    for (var k = 0; k < 11; k++) {
      var a = -Math.PI * (0.06 + k * 0.088), w = 0.02 + r() * 0.025, L = 760;
      rays += 'M200 470L' + f(200 + Math.cos(a - w) * L) + ' ' + f(470 + Math.sin(a - w) * L) + 'L' + f(200 + Math.cos(a + w) * L) + ' ' + f(470 + Math.sin(a + w) * L) + 'Z';
    }
    var big = [[-20, 612], [30, 536], [70, 470], [92, 404], [118, 432], [150, 362], [176, 318], [200, 246], [226, 300], [240, 326], [262, 306], [300, 392], [320, 380], [338, 368], [372, 440], [396, 468], [420, 520]];
    var lit = 'M200 246L226 300L240 326L262 306L300 392L320 380L338 368L372 440L396 468L420 520L420 860L128 860Z';
    var snowD = snowField(200, 246, 60, 56, r) + snowField(150, 362, 34, 32, r) + snowField(262, 306, 36, 30, r) + snowField(92, 404, 30, 26, r) + snowField(338, 368, 30, 26, r);
    var mid = wave(628, 20, 93, 6), l4 = wave(796, 12, 97, 5);
    var shards = crystal(118, 796, 46, 18, -4) + crystal(134, 798, 30, 14, 3) + crystal(104, 800, 24, 11, -2) + crystal(292, 800, 38, 16, 4) + crystal(306, 802, 22, 10, -3);
    return defs(id, '<radialGradient id="sun' + id + '"><stop offset="0" class="c-sun0"/><stop offset=".35" class="c-sun1"/><stop offset="1" class="c-sun2"/></radialGradient>' +
      '<clipPath id="clip' + id + '"><path d="' + peaks(big, 860) + '"/></clipPath>') +
      sky(id, r, 8, 330, 60) +
      '<circle cx="200" cy="470" r="330" fill="url(#sun' + id + ')"/>' +
      '<path class="c-ray" d="' + rays + '"/>' +
      '<circle class="c-sunhalo" cx="200" cy="470" r="70"/><circle class="c-sundisc" cx="200" cy="470" r="44"/>' +
      '<path class="c-l1 rim" d="' + peaks(big, 860) + '"/>' +
      '<path class="c-farlit" clip-path="url(#clip' + id + ')" d="' + lit + '"/>' +
      '<path class="c-snow" clip-path="url(#clip' + id + ')" d="' + snowD + '"/>' +
      '<rect y="540" width="400" height="130" fill="url(#mist' + id + ')"/>' +
      '<path class="c-l2" d="' + ridge(mid, 860) + treeline(r, mid, 18, 34, 76, 0.2) + '"/>' +
      '<rect y="650" width="400" height="100" fill="url(#mist' + id + ')" opacity=".7"/>' +
      '<path class="c-l3" d="' + ridge(wave(720, 16, 99, 6), 860) + treeline(r, wave(720, 16, 99, 6), 9, 60, 110, 0) + '"/>' +
      '<ellipse cx="200" cy="792" rx="170" ry="34" fill="url(#lampg' + id + ')"/>' +
      '<path class="c-l4" d="' + ridge(l4, 860) + pine(22, 818, 310, 110) + pine(-18, 842, 240, 94) + pine(380, 820, 292, 106) + pine(418, 842, 218, 86) +
      'M150 806q24-44 60-20q28-28 52 8q30-10 40 20Z"/><path class="c-crystal" d="' + shards + '"/>';
  }

  var DRAW = [forest, aurora, solstice];
  var CHAPTER_IDS = ['forest', 'aurora', 'solstice'];
  function overlays(index) {
    var r = rng(700 + index), tw = '', ff = '', i;
    for (i = 0; i < 10; i++) {
      tw += '<i style="left:' + f(4 + r() * 92) + '%;top:' + f(3 + r() * 38) + '%;animation-delay:-' + f(r() * 6) + 's;animation-duration:' + f(3 + r() * 4) + 's"></i>';
    }
    var flies = index === 1 ? 5 : 12;
    for (i = 0; i < flies; i++) {
      ff += '<i style="left:' + f(6 + r() * 88) + '%;top:' + f(index === 2 ? 58 + r() * 34 : 50 + r() * 42) + '%;animation-delay:-' + f(r() * 12) + 's;animation-duration:' + f(9 + r() * 8) + 's"></i>';
    }
    var aur = index === 1 ?
      '<svg class="aurora a1" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="au1-' + uid + '" x1="0" y1="1" x2="0" y2="0"><stop offset="0" class="c-aur1a"/><stop offset=".45" class="c-aur1b"/><stop offset="1" class="c-aur0"/></linearGradient></defs>' +
      '<path fill="url(#au1-' + uid + ')" d="M-20 150C40 110 90 170 150 128S260 70 310 110 390 140 420 96V20C360 60 330 10 270 40S150 70 100 40 20 60-20 30Z"/></svg>' +
      '<svg class="aurora a2" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="au2-' + uid + '" x1="0" y1="1" x2="0" y2="0"><stop offset="0" class="c-aur2a"/><stop offset=".5" class="c-aur2b"/><stop offset="1" class="c-aur0"/></linearGradient></defs>' +
      '<path fill="url(#au2-' + uid + ')" d="M-20 170C60 150 110 186 180 160S300 120 420 150V70C340 40 290 96 220 80S100 40-20 90Z"/></svg>' : '';
    return aur + '<div class="twinkles">' + tw + '</div><div class="fireflies' + (index === 2 ? ' motes' : '') + '">' + ff + '</div>';
  }
  /* Full layer markup for chapter index 0..2. */
  function html(index) {
    var i = ((index % 3) + 3) % 3, id = 's' + (++uid);
    return '<svg class="scene-art" viewBox="0 0 400 860" preserveAspectRatio="xMidYMax slice" aria-hidden="true" data-chapter="' + CHAPTER_IDS[i] + '">' + DRAW[i](id) + '</svg>' + overlays(i);
  }
  root.PGScenes = { html: html, ids: CHAPTER_IDS };
}(typeof globalThis !== 'undefined' ? globalThis : this));
