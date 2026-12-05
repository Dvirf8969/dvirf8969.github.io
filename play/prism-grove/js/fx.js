/* Lightweight particle and celebration layer drawn on one full-screen canvas (additive light on a night scene).
 * The animation loop only runs while something is visible. */
(function (root) {
  'use strict';
  var canvas = null, g = null, dpr = 1, W = 0, H = 0, parts = [], rings = [], trails = [], raf = 0, last = 0;
  var enabled = true, quality = 1, floatLayer = null, floats = 0;
  var TAU = Math.PI * 2;
  /* On a tablet the game grows with the screen (app.js, uiScale): so do the particles. */
  function ui() { return root.UIK || 1; }

  function init(canvasEl, floatEl) {
    canvas = canvasEl; floatLayer = floatEl;
    g = canvas.getContext('2d');
    // Low-end heuristic: fewer particles and a lighter canvas on small-memory / few-core devices.
    try {
      var mem = root.navigator && root.navigator.deviceMemory, cores = root.navigator && root.navigator.hardwareConcurrency;
      if ((mem && mem <= 2) || (cores && cores <= 4)) quality = 0.6;
    } catch (e) { /* ignore */ }
    resize();
    root.addEventListener('resize', resize);
  }
  function resize() {
    if (!canvas) return;
    dpr = quality < 1 ? 1 : Math.min(1.5, root.devicePixelRatio || 1);
    W = root.innerWidth; H = root.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    if (g) g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function setEnabled(on) { enabled = !!on; if (!enabled) clear(); }
  function clear() {
    parts.length = 0; rings.length = 0; trails.length = 0;
    if (g) g.clearRect(0, 0, W, H);
    if (floatLayer) floatLayer.textContent = '';
    floats = 0;
  }
  function start() { if (!raf) { last = 0; raf = root.requestAnimationFrame(frame); } }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

  /* Radial burst of particles. */
  function burst(x, y, o) {
    if (!enabled || !g) return;
    o = o || {};
    var n = Math.round((o.count || 14) * quality), colors = o.colors || ['#FFD166'];
    for (var i = 0; i < n && parts.length < 420; i++) {
      var a = o.angle != null ? o.angle + rand(-o.spread || -0.5, o.spread || 0.5) : rand(0, TAU);
      var sp = rand(o.minSpeed || 60, o.speed || 260);
      parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (o.lift || 0), g: o.gravity == null ? 420 : o.gravity,
        life: rand(0.55, 1) * (o.life || 0.9), age: 0, size: rand(0.6, 1) * (o.size || 5) * ui(), color: pick(colors), shape: o.shape || 'circle',
        spin: rand(-8, 8), rot: rand(0, TAU), drag: o.drag == null ? 0.9 : o.drag, glow: !!o.glow });
    }
    start();
  }
  function sparkle(x, y, o) {
    o = o || {};
    burst(x, y, { count: o.count || 8, colors: o.colors || ['#FFF7C2', '#FFE08A', '#FFFFFF'], speed: o.speed || 150, minSpeed: 30,
      gravity: 60, life: o.life || 0.9, size: o.size || 7, shape: 'star', drag: 0.86, glow: true });
  }
  function confetti(o) {
    if (!enabled || !g) return;
    o = o || {};
    var n = Math.round((o.count || 90) * quality), colors = o.colors || ['#FFE08A', '#FFB3D6', '#A9DAFF', '#9BF0C8', '#FFC2A0', '#D7C2FF'];
    for (var i = 0; i < n && parts.length < 420; i++) {
      var fromLeft = i % 2 === 0, x = o.x != null ? o.x : (fromLeft ? -10 : W + 10), y = o.y != null ? o.y : H * rand(0.55, 0.8);
      var a = o.x != null ? rand(-Math.PI * 0.9, -Math.PI * 0.1) : (fromLeft ? rand(-1.35, -0.75) : rand(-2.4, -1.8));
      var sp = rand(420, 900) * (o.power || 1);
      parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 520, life: rand(2.2, 3.4), age: 0, size: rand(5, 9) * ui(),
        color: pick(colors), shape: 'petal', spin: rand(-10, 10), rot: rand(0, TAU), drag: 0.965, flutter: rand(2, 5), glow: false });
    }
    start();
  }
  function rain(o) {
    if (!enabled || !g) return;
    o = o || {};
    var n = Math.round((o.count || 70) * quality), colors = o.colors || ['#FFE08A', '#FFB3D6', '#A9DAFF', '#9BF0C8', '#D7C2FF'];
    for (var i = 0; i < n && parts.length < 420; i++) {
      parts.push({ x: rand(0, W), y: rand(-H * 0.6, -10), vx: rand(-40, 40), vy: rand(60, 160), g: 90, life: rand(3, 4.5), age: 0, size: rand(5, 9) * ui(),
        color: pick(colors), shape: 'petal', spin: rand(-8, 8), rot: rand(0, TAU), drag: 0.995, flutter: rand(2, 5), glow: false });
    }
    start();
  }
  function motes(x, y, o) {
    o = o || {};
    burst(x, y, { count: o.count || 10, colors: o.colors || ['#FFF3C4', '#FFE08A'], speed: o.speed || 90, minSpeed: 20, gravity: -60, life: o.life || 1.4,
      size: o.size || 3.2, drag: 0.94, glow: true, lift: 30 });
  }
  function firework(x, y, colors) {
    burst(x, y, { count: 34, colors: colors, speed: 320, minSpeed: 120, gravity: 160, life: 1.2, size: 4, drag: 0.93, glow: true });
    ring(x, y, colors[0], 70, 0.6);
  }
  function ring(x, y, color, radius, life, width) {
    if (!enabled || !g) return;
    rings.push({ x: x, y: y, color: color || '#FFD166', r: (radius || 40) * ui(), life: life || 0.5, age: 0, w: (width || 4) * ui() });
    start();
  }
  function trail(x1, y1, x2, y2, color, life) {
    if (!enabled || !g) return;
    trails.push({ x1: x1, y1: y1, x2: x2, y2: y2, color: color || '#FFD166', life: life || 0.45, age: 0 });
    start();
  }

  function drawStar(x, y, r, rot) {
    g.beginPath();
    for (var i = 0; i < 8; i++) {
      var rr = i % 2 ? r * 0.38 : r, a = rot + i * Math.PI / 4;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath(); g.fill();
  }
  function frame(ts) {
    raf = 0;
    var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
    last = ts;
    g.clearRect(0, 0, W, H);
    var i, p;
    for (i = trails.length - 1; i >= 0; i--) {
      var tr = trails[i]; tr.age += dt;
      if (tr.age >= tr.life) { trails.splice(i, 1); continue; }
      var k = tr.age / tr.life, grow = Math.min(1, k * 4);
      g.save();
      g.globalAlpha = 1 - k;
      g.strokeStyle = tr.color; g.lineCap = 'round';
      g.lineWidth = 10 * ui() * (1 - k * 0.6); g.globalAlpha = (1 - k) * 0.35;
      g.beginPath(); g.moveTo(tr.x1, tr.y1); g.lineTo(tr.x1 + (tr.x2 - tr.x1) * grow, tr.y1 + (tr.y2 - tr.y1) * grow); g.stroke();
      g.lineWidth = 3.5 * ui(); g.globalAlpha = 1 - k; g.strokeStyle = '#FFFFFF';
      g.beginPath(); g.moveTo(tr.x1, tr.y1); g.lineTo(tr.x1 + (tr.x2 - tr.x1) * grow, tr.y1 + (tr.y2 - tr.y1) * grow); g.stroke();
      g.restore();
    }
    for (i = rings.length - 1; i >= 0; i--) {
      var rg = rings[i]; rg.age += dt;
      if (rg.age >= rg.life) { rings.splice(i, 1); continue; }
      var q = rg.age / rg.life, e = 1 - Math.pow(1 - q, 3);
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = (1 - q) * 0.9; g.strokeStyle = rg.color; g.lineWidth = rg.w * (1 - q) + 0.5;
      g.beginPath(); g.arc(rg.x, rg.y, rg.r * e, 0, TAU); g.stroke();
      g.globalCompositeOperation = 'source-over';
    }
    for (i = parts.length - 1; i >= 0; i--) {
      p = parts[i]; p.age += dt;
      if (p.age >= p.life || p.y > H + 40) { parts.splice(i, 1); continue; }
      var drag = Math.pow(p.drag, dt * 60);
      p.vx *= drag; p.vy = p.vy * drag + p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt;
      var life = 1 - p.age / p.life, alpha = life < 0.3 ? life / 0.3 : 1;
      g.globalAlpha = alpha; g.fillStyle = p.color;
      g.globalCompositeOperation = p.glow ? 'lighter' : 'source-over';
      if (p.shape === 'paper' || p.shape === 'petal') {
        var fl = Math.abs(Math.cos(p.age * p.flutter * 3));
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
        g.beginPath(); g.ellipse(0, 0, p.size * 0.62, Math.max(0.8, p.size * 0.34 * (0.25 + fl)), 0, 0, TAU); g.fill();
        g.restore();
      } else if (p.shape === 'star') {
        var tw = 0.75 + 0.25 * Math.sin(p.age * 18);
        drawStar(p.x, p.y, p.size * tw * (0.5 + life * 0.5), p.rot);
      } else if (p.shape === 'square') {
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillRect(-p.size / 2, -p.size / 2, p.size, p.size); g.restore();
      } else {
        g.beginPath(); g.arc(p.x, p.y, p.size * (0.4 + life * 0.6), 0, TAU); g.fill();
        if (p.glow) { g.globalAlpha = alpha * 0.25; g.beginPath(); g.arc(p.x, p.y, p.size * 2.2 * life, 0, TAU); g.fill(); }
      }
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    if (parts.length || rings.length || trails.length) raf = root.requestAnimationFrame(frame);
    else g.clearRect(0, 0, W, H);
  }

  /* Crisp DOM text that rises and fades: "+15", "Combo x3", "Row clear!". */
  function floatText(x, y, text, cls) {
    if (!floatLayer || floats > 10) return;
    var el = root.document.createElement('div');
    el.className = 'floater ' + (cls || '');
    el.textContent = text;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    floatLayer.appendChild(el); floats++;
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); floats = Math.max(0, floats - 1); }, cls && cls.indexOf('big') >= 0 ? 1500 : 1050);
  }

  root.PGFX = { init: init, resize: resize, burst: burst, sparkle: sparkle, motes: motes, confetti: confetti, rain: rain, firework: firework,
    ring: ring, trail: trail, floatText: floatText, clear: clear, setEnabled: setEnabled,
    active: function () { return parts.length + rings.length + trails.length; } };
}(typeof globalThis !== 'undefined' ? globalThis : this));
