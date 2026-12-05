/* Original layered landscape art for each chapter, generated as SVG. */
(function (root) {
  'use strict';
  var W = 390, H = 844;

  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function f(n) { return Math.round(n * 10) / 10; }
  function grad(id, stops, vertical) {
    return '<linearGradient id="' + id + '" x1="0" y1="0" x2="' + (vertical === false ? 1 : 0) + '" y2="' + (vertical === false ? 0 : 1) + '">' +
      stops.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"' + (s[2] != null ? ' stop-opacity="' + s[2] + '"' : '') + '/>'; }).join('') + '</linearGradient>';
  }
  /* Smooth rolling ridge closed to the bottom of the canvas. */
  function ridge(y, amp, waves, phase, fill, seed, extra) {
    var r = rng(seed), pts = [], steps = 14;
    for (var i = 0; i <= steps; i++) {
      var x = (i / steps) * (W + 40) - 20;
      var yy = y + Math.sin(i / steps * Math.PI * waves + phase) * amp + Math.sin(i / steps * Math.PI * waves * 2.3 + phase * 1.7) * amp * 0.35 + (r() - 0.5) * amp * 0.25;
      pts.push([x, yy]);
    }
    var d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
    for (var k = 1; k < pts.length; k++) {
      var p0 = pts[k - 1], p1 = pts[k], mx = (p0[0] + p1[0]) / 2;
      d += ' C' + f(mx) + ' ' + f(p0[1]) + ' ' + f(mx) + ' ' + f(p1[1]) + ' ' + f(p1[0]) + ' ' + f(p1[1]);
    }
    d += ' L' + (W + 20) + ' ' + H + ' L-20 ' + H + ' Z';
    return { path: '<path d="' + d + '" fill="' + fill + '"' + (extra || '') + '/>', pts: pts };
  }
  function yAt(pts, x) {
    for (var i = 1; i < pts.length; i++) if (pts[i][0] >= x) {
      var a = pts[i - 1], b = pts[i], t = (x - a[0]) / (b[0] - a[0]);
      var s = t * t * (3 - 2 * t);
      return a[1] + (b[1] - a[1]) * s;
    }
    return pts[pts.length - 1][1];
  }
  function peaks(baseY, list, fill, cap) {
    var out = '';
    list.forEach(function (p) {
      var x = p[0], h = p[1], w = p[2];
      out += '<path d="M' + f(x - w) + ' ' + baseY + ' L' + f(x - w * 0.18) + ' ' + f(baseY - h * 0.82) + ' L' + x + ' ' + f(baseY - h) + ' L' + f(x + w * 0.22) + ' ' + f(baseY - h * 0.78) + ' L' + f(x + w) + ' ' + baseY + ' Z" fill="' + fill + '"/>';
      if (cap) out += '<path d="M' + f(x - w * 0.3) + ' ' + f(baseY - h * 0.62) + ' L' + f(x - w * 0.18) + ' ' + f(baseY - h * 0.82) + ' L' + x + ' ' + f(baseY - h) + ' L' + f(x + w * 0.22) + ' ' + f(baseY - h * 0.78) + ' L' + f(x + w * 0.34) + ' ' + f(baseY - h * 0.6) + ' L' + f(x + w * 0.12) + ' ' + f(baseY - h * 0.68) + ' L' + f(x - w * 0.06) + ' ' + f(baseY - h * 0.6) + ' Z" fill="' + cap + '"/>';
    });
    return out;
  }
  function roundTree(x, y, s, crown, trunk) {
    return '<rect x="' + f(x - s * 0.08) + '" y="' + f(y - s * 0.5) + '" width="' + f(s * 0.16) + '" height="' + f(s * 0.52) + '" rx="' + f(s * 0.05) + '" fill="' + trunk + '"/>' +
      '<circle cx="' + f(x) + '" cy="' + f(y - s * 0.72) + '" r="' + f(s * 0.42) + '" fill="' + crown + '"/>' +
      '<circle cx="' + f(x - s * 0.24) + '" cy="' + f(y - s * 0.55) + '" r="' + f(s * 0.3) + '" fill="' + crown + '"/>' +
      '<circle cx="' + f(x + s * 0.26) + '" cy="' + f(y - s * 0.56) + '" r="' + f(s * 0.28) + '" fill="' + crown + '"/>';
  }
  function pine(x, y, s, fill) {
    return '<path d="M' + f(x) + ' ' + f(y - s) + ' L' + f(x + s * 0.34) + ' ' + f(y - s * 0.42) + ' L' + f(x + s * 0.2) + ' ' + f(y - s * 0.42) + ' L' + f(x + s * 0.42) + ' ' + f(y) + ' L' + f(x - s * 0.42) + ' ' + f(y) + ' L' + f(x - s * 0.2) + ' ' + f(y - s * 0.42) + ' L' + f(x - s * 0.34) + ' ' + f(y - s * 0.42) + ' Z" fill="' + fill + '"/>';
  }
  function cloud(x, y, s, fill, op) {
    return '<g fill="' + fill + '" opacity="' + op + '"><ellipse cx="' + f(x) + '" cy="' + f(y) + '" rx="' + f(s * 1.3) + '" ry="' + f(s * 0.45) + '"/>' +
      '<circle cx="' + f(x - s * 0.4) + '" cy="' + f(y - s * 0.2) + '" r="' + f(s * 0.45) + '"/><circle cx="' + f(x + s * 0.25) + '" cy="' + f(y - s * 0.35) + '" r="' + f(s * 0.6) + '"/></g>';
  }
  function sun(x, y, r, core, glow) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + (r * 3.2) + '" fill="url(#glow)"/>' +
      '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + core + '"/>' +
      '<radialGradient id="glow"><stop offset="0" stop-color="' + glow + '" stop-opacity=".55"/><stop offset="1" stop-color="' + glow + '" stop-opacity="0"/></radialGradient>';
  }
  function dots(n, seed, y0, y1, color, rmin, rmax, op) {
    var r = rng(seed), out = '';
    for (var i = 0; i < n; i++) out += '<circle cx="' + f(r() * W) + '" cy="' + f(y0 + r() * (y1 - y0)) + '" r="' + f(rmin + r() * (rmax - rmin)) + '" fill="' + color + '" opacity="' + f((op || 1) * (0.5 + r() * 0.5)) + '"/>';
    return out;
  }
  function petals(n, seed, color) {
    var r = rng(seed), out = '';
    for (var i = 0; i < n; i++) {
      var x = r() * W, y = 80 + r() * 520, a = r() * 180;
      out += '<ellipse cx="' + f(x) + '" cy="' + f(y) + '" rx="4.5" ry="2.4" fill="' + color + '" opacity="' + f(0.35 + r() * 0.45) + '" transform="rotate(' + f(a) + ' ' + f(x) + ' ' + f(y) + ')"/>';
    }
    return out;
  }

  var SCENES = [
    function meadow() {
      var h1 = ridge(560, 26, 2.2, 0.4, '#BFE0C4', 11), h2 = ridge(620, 30, 1.6, 2.1, '#98CFA3', 12), h3 = ridge(700, 26, 2.0, 1.1, '#74BB83', 13), h4 = ridge(780, 20, 1.4, 3.0, '#58A56C', 14);
      var trees = '';
      [[60, 0.9], [110, 0.7], [300, 0.95], [345, 0.75]].forEach(function (t, i) { trees += roundTree(t[0], yAt(h2.pts, t[0]) + 6, 46 * t[1], i % 2 ? '#6DB57C' : '#5FAA70', '#8A6A4A'); });
      return { defs: grad('sky', [[0, '#A9DBF5'], [0.55, '#DDF1F4'], [1, '#FFF4DE']]), sky: '#FFF4DE',
        body: sun(296, 300, 34, '#FFE9A6', '#FFD86B') + cloud(90, 170, 40, '#fff', 0.9) + cloud(300, 120, 30, '#fff', 0.75) + cloud(210, 240, 22, '#fff', 0.6) +
          h1.path + h2.path + trees + h3.path + dots(26, 5, 720, 830, '#FFF7C2', 1.5, 3, 0.9) + h4.path + dots(20, 6, 800, 840, '#FFD1E0', 1.6, 3, 0.9) };
    },
    function ocean() {
      var sea = '<rect x="0" y="470" width="' + W + '" height="' + (H - 470) + '" fill="url(#sea)"/>';
      var waves = '', r = rng(21);
      for (var i = 0; i < 16; i++) { var y = 490 + i * 22 + r() * 8, x = r() * W; waves += '<path d="M' + f(x - 30) + ' ' + f(y) + ' q15 -6 30 0 t30 0" stroke="#fff" stroke-opacity="' + f(0.25 + r() * 0.3) + '" stroke-width="2" fill="none" stroke-linecap="round"/>'; }
      var isle = '<path d="M250 474 C270 440 300 436 330 474 Z" fill="#7FB9C4"/><path d="M20 474 C40 452 70 450 96 474 Z" fill="#96C8CF"/>';
      var boat = '<g transform="translate(120 520)"><path d="M0 0 L36 0 L30 8 L6 8 Z" fill="#35526B"/><path d="M18 -2 L18 -40 L34 -4 Z" fill="#FFFFFF"/><path d="M16 -4 L16 -30 L4 -4 Z" fill="#FFE2B0"/></g>';
      var sand = ridge(760, 16, 1.2, 0.6, '#F6DDB0', 22), sand2 = ridge(812, 12, 1.6, 2.2, '#EFCB92', 23);
      return { defs: grad('sky', [[0, '#9FD8F2'], [0.6, '#E3F4F6'], [1, '#FFEBD3']]) + grad('sea', [[0, '#7CCBE0'], [1, '#2F8DBD']]), sky: '#FFEBD3',
        body: sun(92, 400, 30, '#FFF0C7', '#FFD27A') + cloud(270, 150, 36, '#fff', 0.85) + cloud(110, 230, 24, '#fff', 0.6) + isle + sea + waves + boat + sand.path + sand2.path };
    },
    function lavender() {
      var h1 = ridge(520, 22, 1.8, 0.8, '#D8C4E6', 31), h2 = ridge(575, 24, 1.4, 2.6, '#BFA6D6', 32);
      var field = '', rows = 11;
      for (var i = 0; i < rows; i++) {
        var x0 = -60 + i * (W + 120) / rows, x1 = x0 + (W + 120) / rows * 0.55;
        field += '<path d="M' + f(W / 2 + (x0 - W / 2) * 0.12) + ' 600 L' + f(W / 2 + (x1 - W / 2) * 0.12) + ' 600 L' + f(x1 * 1.6 - W * 0.3) + ' ' + H + ' L' + f(x0 * 1.6 - W * 0.3) + ' ' + H + ' Z" fill="' + (i % 2 ? '#9D7CC6' : '#8A68B8') + '"/>';
      }
      var base = '<rect x="0" y="598" width="' + W + '" height="' + (H - 598) + '" fill="#7E9E6B"/>';
      var house = '<g transform="translate(300 566)"><rect x="-14" y="-16" width="28" height="18" fill="#FFF3E6"/><path d="M-18 -16 L0 -30 L18 -16 Z" fill="#C97B6B"/><rect x="-3" y="-8" width="6" height="10" fill="#8E6C8A"/></g>';
      return { defs: grad('sky', [[0, '#F4C9DE'], [0.55, '#FCE4EC'], [1, '#FFF3E4']]), sky: '#FFF3E4',
        body: sun(110, 330, 30, '#FFF2D0', '#FFC9A8') + cloud(280, 170, 34, '#fff', 0.7) + h1.path + h2.path + house + base + field + dots(40, 33, 640, 840, '#E9D8FF', 1.2, 2.6, 0.8) };
    },
    function autumn() {
      var h1 = ridge(560, 24, 2.0, 1.4, '#F2C99B', 41), h2 = ridge(640, 28, 1.5, 0.2, '#E6A56B', 42), h3 = ridge(760, 22, 1.8, 2.4, '#C97F48', 43);
      var trees = '', cols = ['#E8743B', '#F2A33A', '#D9502F', '#F5C04A'];
      [[40, 1], [96, 0.8], [150, 0.9], [258, 0.85], [318, 1.05], [366, 0.8]].forEach(function (t, i) { trees += roundTree(t[0], yAt(h2.pts, t[0]) + 8, 52 * t[1], cols[i % 4], '#7A4F35'); });
      var leaves = petals(22, 44, '#E8743B') + petals(14, 45, '#F5C04A');
      return { defs: grad('sky', [[0, '#FFD3A8'], [0.6, '#FFE9CF'], [1, '#FFF6E8']]), sky: '#FFF6E8',
        body: sun(290, 310, 34, '#FFF1C9', '#FFB45E') + cloud(90, 190, 30, '#fff', 0.6) + h1.path + h2.path + trees + h3.path + leaves };
    },
    function snowy() {
      var m1 = peaks(560, [[70, 250, 120], [200, 310, 150], [330, 260, 130]], '#B9CFE4', '#FFFFFF');
      var m2 = peaks(640, [[10, 180, 110], [140, 220, 120], [270, 200, 120], [390, 230, 120]], '#8FAACB', '#F4F8FF');
      var g = ridge(700, 16, 1.4, 0.4, '#F6FAFF', 51), g2 = ridge(790, 12, 1.8, 1.8, '#E6EEF8', 52);
      var pines = '';
      [[30, 58], [62, 44], [300, 62], [338, 48], [370, 40]].forEach(function (p) { pines += pine(p[0], yAt(g.pts, p[0]) + 12, p[1], '#3E6B7B'); });
      return { defs: grad('sky', [[0, '#BFE0F7'], [0.6, '#E8F4FC'], [1, '#FAFDFF']]), sky: '#FAFDFF',
        body: sun(300, 190, 26, '#FFFBEA', '#FFF2B8') + m1 + m2 + g.path + pines + g2.path + dots(40, 53, 60, 640, '#FFFFFF', 1, 2.4, 0.9) };
    },
    function desert() {
      var d1 = ridge(600, 30, 1.2, 0.6, '#F4C58E', 61), d2 = ridge(680, 34, 1.0, 2.4, '#EBAA69', 62), d3 = ridge(790, 24, 1.3, 1.2, '#DA8D51', 63);
      var cactus = '<g fill="#6E8B4E" transform="translate(300 ' + f(yAt(d2.pts, 300) + 4) + ')"><rect x="-6" y="-58" width="12" height="60" rx="6"/><rect x="-22" y="-40" width="10" height="26" rx="5"/><rect x="-22" y="-20" width="20" height="9" rx="4.5"/><rect x="12" y="-46" width="10" height="24" rx="5"/><rect x="2" y="-28" width="20" height="9" rx="4.5"/></g>';
      return { defs: grad('sky', [[0, '#FFB27A'], [0.5, '#FFD6A2'], [1, '#FFEFD6']]), sky: '#FFEFD6',
        body: sun(120, 420, 56, '#FFE7B0', '#FF9D57') + d1.path + d2.path + cactus + d3.path + dots(12, 64, 120, 300, '#FFF6E4', 1, 2, 0.8) };
    },
    function blossom() {
      var h1 = ridge(560, 22, 2.0, 0.9, '#D4E8C6', 71), h2 = ridge(650, 26, 1.5, 2.7, '#B2D6A4', 72), h3 = ridge(780, 18, 1.8, 0.3, '#93C589', 73);
      var trees = '', cols = ['#F7B6CB', '#F49CB8', '#FAC9D8'];
      [[50, 0.95], [120, 0.75], [280, 1.0], [350, 0.8]].forEach(function (t, i) { trees += roundTree(t[0], yAt(h2.pts, t[0]) + 8, 54 * t[1], cols[i % 3], '#8B5E4E'); });
      return { defs: grad('sky', [[0, '#FBD3E0'], [0.6, '#FEEAF0'], [1, '#FFF7F2']]), sky: '#FFF7F2',
        body: sun(290, 260, 28, '#FFF4E6', '#FFC4D4') + cloud(100, 180, 32, '#fff', 0.75) + h1.path + h2.path + trees + h3.path + petals(34, 74, '#F49CB8') };
    },
    function starry() {
      var h1 = ridge(600, 26, 1.8, 1.0, '#2A3A6B', 81), h2 = ridge(690, 30, 1.4, 2.3, '#1F2C55', 82), h3 = ridge(790, 20, 1.8, 0.4, '#162243', 83);
      var stars = dots(90, 84, 20, 560, '#FFFFFF', 0.5, 1.6, 1) + dots(14, 85, 20, 460, '#FFF3C4', 1.4, 2.2, 1);
      var moon = '<circle cx="300" cy="170" r="70" fill="url(#glow)"/><circle cx="300" cy="170" r="30" fill="#FFF6D8"/><circle cx="314" cy="160" r="26" fill="#2B2F66" opacity=".25"/>' +
        '<radialGradient id="glow"><stop offset="0" stop-color="#FFF6D8" stop-opacity=".4"/><stop offset="1" stop-color="#FFF6D8" stop-opacity="0"/></radialGradient>';
      var pines = '';
      [[40, 60], [76, 46], [320, 64], [356, 50]].forEach(function (p) { pines += pine(p[0], yAt(h2.pts, p[0]) + 10, p[1], '#15203F'); });
      return { defs: grad('sky', [[0, '#0D1838'], [0.6, '#2A2A63'], [1, '#4A3C7A']]), sky: '#4A3C7A', dark: true,
        body: stars + moon + h1.path + h2.path + pines + h3.path + dots(16, 86, 620, 820, '#FFE98A', 1.2, 2.2, 0.9) };
    }
  ];

  var uid = 0;
  function sceneSVG(index) {
    var s = SCENES[((index % SCENES.length) + SCENES.length) % SCENES.length]();
    var svg = '<svg class="scene-art" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false"><defs>' + s.defs + '</defs>' +
      '<rect width="' + W + '" height="' + H + '" fill="url(#sky)"/>' + s.body + '</svg>';
    var tag = 's' + (++uid) + '-';
    // Gradient ids must be unique when several scenes are in the document.
    return svg.replace(/id="([a-z]+)"/g, 'id="' + tag + '$1"').replace(/url\(#([a-z]+)\)/g, 'url(#' + tag + '$1)');
  }
  var EDGES = [['#A9DBF5', '#58A56C'], ['#9FD8F2', '#EFCB92'], ['#F4C9DE', '#8A68B8'], ['#FFD3A8', '#C97F48'],
    ['#BFE0F7', '#E6EEF8'], ['#FFB27A', '#DA8D51'], ['#FBD3E0', '#93C589'], ['#0D1838', '#162243']];
  function sceneInfo(index) {
    var k = ((index % SCENES.length) + SCENES.length) % SCENES.length, s = SCENES[k]();
    return { sky: s.sky, dark: !!s.dark, top: EDGES[k][0], ground: EDGES[k][1] };
  }
  root.TTScenes = { svg: sceneSVG, info: sceneInfo, count: SCENES.length };
}(typeof globalThis !== 'undefined' ? globalThis : this));
