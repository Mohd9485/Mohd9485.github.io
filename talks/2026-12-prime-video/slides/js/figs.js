/*
 * @author: Mohammad Al-Jarrah
 *
 * Animated and interactive canvas figures for the Prime Video talk.
 *
 * Each figure lives in an empty div of the slides (e.g. ::: {#cv-monge} :::) and is built here.
 * A figure follows the overlay step of its slide: step = original fragment-index of the last
 * fragment shown (0 before any fragment), so "fragment-index=2" in the .qmd file is step 2 here.
 *
 * Figures drawn for the talk: conditioning flow, EnKF, importance sampling, Monge problem.
 * Figures ported from the poster (poster-reference/poster_v6/index.html): the exact filter,
 * the key idea (G moves the coupling to the joint law), the shuffle that creates the independent
 * coupling, and EnKF / SIR / transport on the same problem.
 *
 * Math in the figures is typeset by MathJax (the same fonts as the slides): label() draws text
 * with $...$ formulas on a canvas, and \( \) math in the controls is typeset in place.
 */
(function () {
  // --- Colors and fonts ---
  var BLUE = '#146EB4';                       // titles and the prior (Amazon blue)
  var RED = '#c62828';                        // posterior and transport maps
  var YC = '#C45500';                         // observation y (lines, labels, sliders)
  var SC = '#7b1fa2';                         // noise level sigma
  var INK = '#1d2330';                        // text
  var MUTED = '#5b6475';                      // tick labels
  var FRAME = '#9aa3b2';                      // axes
  var SANS = 'Helvetica Neue, Helvetica, Arial, sans-serif';
  var YS = '{\\color[rgb]{0.769,0.333,0}{\\boldsymbol{y}}}';   // the observation y in TeX: bold, dark orange as on the slides
  var SIGT = '{\\color[rgb]{0.482,0.122,0.635}{\\sigma}}'; // sigma in TeX, purple as on the slides

  // --- Random numbers (seeded, so every run shows the same samples) ---
  function lcg(seed) {                        // Park-Miller generator, as in the poster
    var z = seed;
    return function () { z = (z * 16807) % 2147483647; return (z - 1) / 2147483646; };
  }
  function normalFrom(r) {                    // Box-Muller standard normal from a uniform stream
    return function () { var u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
  }
  function fill(n, f) { var a = new Array(n); for (var i = 0; i < n; i++) a[i] = f(i); return a; }

  // --- Exact conditioning for X ~ N(0, 1), Y = X^2/2 + sigma W (the running example) ---
  var G = 1001;                                                    // grid size, fine enough for small sigma
  var grid = fill(G, function (i) { return -5 + 10 * i / (G - 1); });
  var DX = grid[1] - grid[0];                                      // grid spacing
  function normcdf(x) {                                            // standard normal CDF (Abramowitz-Stegun 7.1.26)
    var t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
    var e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2);
    return x >= 0 ? 0.5 * (1 + e) : 0.5 * (1 - e);
  }
  function normpdf(x) { return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI); }
  function posterior(y, sig) {                                     // exact posterior density and CDF on the grid
    var lp = grid.map(function (x) { return -x * x / 2 - Math.pow(y - x * x / 2, 2) / (2 * sig * sig); });
    var m = Math.max.apply(null, lp), p = lp.map(function (v) { return Math.exp(v - m); });
    var z = p.reduce(function (a, b) { return a + b; }, 0), cdf = new Float64Array(G), c = 0;
    for (var i = 0; i < G; i++) { c += p[i] / z; cdf[i] = c; }
    return { dens: p.map(function (v) { return v / (z * DX); }), cdf: cdf };
  }
  function invcdf(cdf, u) {                                        // inverse of the grid CDF by bisection
    var lo = 0, hi = G - 1;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (cdf[m] < u) lo = m; else hi = m; }
    var f = (u - cdf[lo]) / Math.max(cdf[hi] - cdf[lo], 1e-12);
    return grid[lo] + Math.min(Math.max(f, 0), 1) * (grid[hi] - grid[lo]);
  }
  function Tmap(x, cdf) { return invcdf(cdf, Math.min(Math.max(normcdf(x), 1e-7), 1 - 1e-7)); }   // exact 1-D OT map

  // --- Drawing helpers ---
  var viridis = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
  function vcol(t) {                                               // viridis color for t in [0, 1]
    t = Math.min(Math.max(t, 0), 1);
    var k = Math.min(Math.floor(t * 4), 3), f = t * 4 - k, a = viridis[k], b = viridis[k + 1];
    return 'rgb(' + a.map(function (v, i) { return Math.round(v + f * (b[i] - v)); }).join(',') + ')';
  }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  var SS = 1.5;                                                    // supersampling: canvases hold SS times more pixels than their drawing units, sharp on 4K and Retina screens
  function hidpi(c, w, h) {                                        // canvas of w x h CSS pixels drawn at 2 * SS times the resolution
    c.width = 2 * SS * w; c.height = 2 * SS * h; c.style.width = w + 'px'; c.style.height = h + 'px';
    var g = c.getContext('2d'); g.setTransform(2 * SS, 0, 0, 2 * SS, 0, 0); return g;
  }
  function sized(c, w, h) {                                        // canvas drawn in w x h units, stored at SS times the resolution
    c.width = Math.round(SS * w); c.height = Math.round(SS * h); c.W = w; c.H = h;
  }
  function pen(c) {                                                // 2-D context of a sized canvas, in drawing units
    var g = c.getContext('2d'); g.setTransform(SS, 0, 0, SS, 0, 0); return g;
  }
  function dot(g, x, y, col, r, edge) {
    g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill();
    if (edge !== false) { g.lineWidth = 0.8; g.strokeStyle = '#111'; g.stroke(); }
  }
  // --- Math labels: MathJax draws every formula, so the figures use the same math font as the slides ---
  var TEXC = {}, MJ_EM = 1.04, refreshT = 0, waitT = 0;          // formula cache; formula em relative to the text size
  function mjReady() { return !!(window.MathJax && MathJax.tex2svg && MathJax.startup && MathJax.startup.output); }
  function whenMJ(f) {                                             // run f once MathJax 3 is loaded
    if (mjReady()) { f(); return; }
    var t = setInterval(function () { if (mjReady()) { clearInterval(t); MathJax.startup.promise.then(f); } }, 100);
  }
  function selfContained(svg) {                                    // copy the glyphs of the global font cache into the svg
    var defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs'), seen = {}, fc = MathJax.startup.output.fontCache;
    svg.querySelectorAll('use').forEach(function (u) {
      var id = (u.getAttribute('xlink:href') || u.getAttribute('href') || '').slice(1);
      if (!id || seen[id]) return; seen[id] = 1;
      var n = document.getElementById(id) || (fc && fc.defs && fc.defs.querySelector && fc.defs.querySelector('[id="' + id + '"]'));
      if (n) defs.appendChild(n.cloneNode(true));
    });
    svg.insertBefore(defs, svg.firstChild);
  }
  function texEntry(src, col) {                                    // rendered formula {img, w, asc, h} in em, or null while loading
    var key = col + '|' + src, e = TEXC[key];
    if (e) return e.img ? e : null;
    if (!mjReady()) { if (!waitT) waitT = 1, whenMJ(scheduleRefresh); return null; }
    e = TEXC[key] = {};
    var svg = MathJax.tex2svg(src, { display: false }).querySelector('svg'); selfContained(svg);
    var vb = svg.getAttribute('viewBox').split(/[\s,]+/).map(Number);   // 1000 units per em
    svg.setAttribute('width', vb[2] / 10); svg.setAttribute('height', vb[3] / 10); svg.setAttribute('style', 'color:' + col);
    var img = new Image();
    img.onload = function () { e.img = img; scheduleRefresh(); };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    e.w = vb[2] / 1000; e.asc = -vb[1] / 1000; e.h = vb[3] / 1000;
    return null;
  }
  function scheduleRefresh() {                                     // redraw the figure on screen once new formulas are ready
    clearTimeout(refreshT);
    refreshT = setTimeout(function () { figs.forEach(function (f) { if (f.active && f.redraw) f.redraw(); }); }, 30);
  }
  function digitsOnly(src) { return src.length > 1 && /^[0-9.,\s\-]+$/.test(src); }   // numbers are drawn digit by digit
  function texW(src, size, col) {                                  // width of a formula in px (numbers: digit by digit)
    if (digitsOnly(src)) return src.split('').reduce(function (a, ch) { return a + texW(ch === ' ' ? '\;' : ch, size, col); }, 0);
    var e = texEntry(src, col); return e ? e.w * size * MJ_EM : 0;
  }
  function drawTex(g, src, x, y, size, col) {                      // formula with its baseline at y, starting at x; returns its width
    if (digitsOnly(src)) return src.split('').reduce(function (a, ch) { return a + drawTex(g, ch === ' ' ? '\;' : ch, x + a, y, size, col); }, 0);
    var e = texEntry(src, col); if (!e) return 0;
    var k = size * MJ_EM; g.drawImage(e.img, x, y - e.asc * k, e.w * k, e.h * k); return e.w * k;
  }
  function label(g, str, x, y, size, o) {                          // text with $...$ math; o: {align, color, mathColor, bold}
    o = o || {};
    var font = (o.bold ? 'bold ' : '') + size + 'px ' + SANS, col = o.color || INK, mcol = o.mathColor || col;
    var segs = str.split('$'), w = 0;                              // odd segments are math
    g.font = font;
    segs.forEach(function (t, i) { if (t) w += i % 2 ? texW(t, size, mcol) : g.measureText(t).width; });
    var x0 = o.align === 'left' ? x : o.align === 'right' ? x - w : x - w / 2;
    g.textAlign = 'left'; g.fillStyle = col;
    segs.forEach(function (t, i) {
      if (!t) return;
      if (i % 2) x0 += drawTex(g, t, x0, y, size, mcol);
      else { g.font = font; g.fillStyle = col; g.fillText(t, x0, y); x0 += g.measureText(t).width; }
    });
    return w;
  }
  function vlabel(g, str, x, y, size, o) { g.save(); g.translate(x, y); g.rotate(-Math.PI / 2); label(g, str, 0, 0, size, o); g.restore(); }
  function typesetHTML(node) { whenMJ(function () { MathJax.typeset([node]); }); }   // \( \) math in the controls
  function curve(g, X, Y, xs, ys, lo, hi) {                        // polyline through (xs, ys) restricted to [lo, hi]
    var first = true;
    g.beginPath();
    for (var i = 0; i < xs.length; i++) {
      if (xs[i] < lo || xs[i] > hi) continue;
      if (first) { g.moveTo(X(xs[i]), Y(ys[i])); first = false; } else g.lineTo(X(xs[i]), Y(ys[i]));
    }
  }
  function area(g, X, Y, xs, ys, lo, hi, fillCol, lineCol, lw) {   // filled density curve on the axis Y(0)
    curve(g, X, Y, xs, ys, lo, hi); g.lineTo(X(hi), Y(0)); g.lineTo(X(lo), Y(0)); g.closePath();
    if (fillCol) { g.fillStyle = fillCol; g.fill(); }
    curve(g, X, Y, xs, ys, lo, hi); g.strokeStyle = lineCol; g.lineWidth = lw || 2; g.stroke();
  }
  function axisLine(g, x0, x1, y, arrow) {                         // horizontal axis with an optional arrow head
    g.strokeStyle = '#333'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
    if (arrow) { g.fillStyle = '#333'; g.beginPath(); g.moveTo(x1 + 7, y); g.lineTo(x1 - 2, y - 4); g.lineTo(x1 - 2, y + 4); g.fill(); }
  }
  function tween(ms, set, done) {                                  // runs set(t), t from 0 to 1, over ms; returns a cancel function
    var t0 = performance.now(), id = 0, stopped = false;
    (function f(now) {
      if (stopped) return;
      var t = Math.min((now - t0) / ms, 1); set(t);
      if (t < 1) id = requestAnimationFrame(f); else if (done) done();
    })(t0);
    return function () { stopped = true; cancelAnimationFrame(id); };
  }
  function button(label, cls) {                                    // control button that gives the keyboard back to the slides
    var b = document.createElement('button'); b.className = 'cvbtn' + (cls ? ' ' + cls : ''); b.innerHTML = label;
    b.addEventListener('click', function () { b.blur(); });
    return b;
  }
  function slider(min, max, step, value) {
    var s = document.createElement('input'); s.type = 'range'; s.min = min; s.max = max; s.step = step; s.value = value;
    s.addEventListener('change', function () { s.blur(); });
    return s;
  }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }
  function SYM(color, t) { return '<b style="color:' + color + ';font-family:Times New Roman,serif;font-style:italic;font-size:1.2em">' + t + '</b>'; }   // bold sigma / y in the controls, as visible as their values

  // --- Registry: each figure follows the overlay step of its slide ---
  var figs = [];
  function register(id, make) {
    var root = document.getElementById(id); if (!root) return;
    var f = make(root); typesetHTML(root); f.section = root.closest('section'); f.active = false; f.step = -1; figs.push(f);
  }
  function stepOf(section) {                                       // original fragment-index of the last fragment shown
    var s = 0;
    section.querySelectorAll('.fragment.visible').forEach(function (fr) {
      var k = +fr.getAttribute('data-fragment-index'); if (k + 1 > s) s = k + 1;   // reveal re-indexes from 0
    });
    return s;
  }
  function sync(animate) {
    var cur = window.Reveal ? Reveal.getCurrentSlide() : null;
    figs.forEach(function (f) {
      var on = f.section === cur;
      if (on && !f.active && f.enter) f.enter();
      if (!on && f.active && f.leave) f.leave();
      f.active = on;
      if (on) { var s = stepOf(cur); if (s !== f.step || !animate) { f.update(s, animate && f.step >= 0); f.step = s; } }
      else f.step = -1;
    });
  }

  // ===================================================================================
  // 1. Conditioning with a transport map: prior particles fly through T(., y) to the posterior
  // ===================================================================================
  register('cv-condflow', function (root) {
    var W = 1000, H = 236;                                         // canvas size (CSS pixels)
    var c = el('canvas'); root.appendChild(c); var g = hidpi(c, W, H);
    var sig = 0.3, y = 1, P = posterior(y, sig);                   // the running example at y = 1
    var r = normalFrom(lcg(11)), N = 40;                           // number of particles
    var xs = fill(N, r).sort(function (a, b) { return a - b; });
    var cols = xs.map(function (x) { return vcol(normcdf(x)); });  // color by rank: the order is kept by the monotone map
    var tx = xs.map(function (x) { return Tmap(x, P.cdf); });
    var base = 196, hgt = 120;                                     // axis height and curve height
    var XL = function (x) { return 40 + (x + 3.2) / 6.4 * 330; };  // left panel x-axis
    var XR = function (x) { return 630 + (x + 3.2) / 6.4 * 330; }; // right panel x-axis
    var pmax = Math.max.apply(null, P.dens);
    var priorY = function (v) { return base - v / normpdf(0) * hgt; }, postY = function (v) { return base - v / pmax * hgt; };
    var t0 = 0, raf = 0, PERIOD = 6000;                            // animation length (ms)

    function frame(now) {
      var t = Math.min((performance.now() - t0) / PERIOD, 0.9);                 // plays once, then rests on the posterior (no fade, no repeat)
      g.clearRect(0, 0, W, H);
      area(g, XL, priorY, grid, grid.map(normpdf), -3.2, 3.2, 'rgba(0,71,140,0.16)', BLUE, 2);
      area(g, XR, postY, grid, P.dens, -3.2, 3.2, 'rgba(198,40,40,0.14)', RED, 2);
      axisLine(g, 30, 380, base, true); axisLine(g, 620, 970, base, true);
      label(g, '$P_X$', XL(0), 52, 30, { color: BLUE });
      label(g, '$P_{X|Y=y}$', XR(0), 52, 30, { color: RED });
      // the arrow of the map
      g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.moveTo(420, 92); g.quadraticCurveTo(500, 40, 580, 92); g.stroke();
      g.fillStyle = INK; g.beginPath(); g.moveTo(588, 100); g.lineTo(572, 94); g.lineTo(582, 84); g.fill();
      label(g, '$T(\\cdot, y)$', 500, 46, 28, { color: INK });
      // particles: wait, fly on an arc, rest on the posterior
      for (var i = 0; i < N; i++) {
        var d = 0.25 * i / N, u = ease(Math.min(Math.max((t - 0.1 - d) / 0.4, 0), 1));
        var x0 = XL(xs[i]), x1 = XR(tx[i]), cx = (x0 + x1) / 2, cy = 40 - 30 * Math.abs(xs[i]) / 3;
        var px = (1 - u) * (1 - u) * x0 + 2 * u * (1 - u) * cx + u * u * x1;
        var py = (1 - u) * (1 - u) * base + 2 * u * (1 - u) * cy + u * u * base;
        g.globalAlpha = 0.35; dot(g, x0, base, cols[i], 4, false);          // where it started
        g.globalAlpha = 1; dot(g, px, py, cols[i], 5.5);
      }
      g.globalAlpha = 1;
      if (t < 0.9) raf = requestAnimationFrame(frame);             // stop once the particles have landed
    }
    return {
      enter: function () { t0 = performance.now(); cancelAnimationFrame(raf); raf = requestAnimationFrame(frame); },   // plays on every visit
      leave: function () { cancelAnimationFrame(raf); },
      update: function () {}
    };
  });

  // ===================================================================================
  // 2. Monge problem: a transport map vs. the optimal one, between two point clouds
  // ===================================================================================
  function hungarian(C) {                                          // minimum-cost assignment; returns a[i] = column of row i
    var n = C.length, u = new Float64Array(n + 1), v = new Float64Array(n + 1), p = new Int32Array(n + 1), way = new Int32Array(n + 1);
    for (var i = 1; i <= n; i++) {
      p[0] = i; var j0 = 0, minv = new Float64Array(n + 1).fill(Infinity), used = new Uint8Array(n + 1);
      do {
        used[j0] = 1; var i0 = p[j0], delta = Infinity, j1 = 0;
        for (var j = 1; j <= n; j++) if (!used[j]) {
          var cur = C[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (j = 0; j <= n; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
        j0 = j1;
      } while (p[j0] !== 0);
      do { var jj = way[j0]; p[j0] = p[jj]; j0 = jj; } while (j0);
    }
    var a = new Int32Array(n); for (var k = 1; k <= n; k++) a[p[k] - 1] = k - 1; return a;
  }
  register('cv-monge', function (root) {
    var W = 560, H = 340, N = 90;                                  // canvas size and number of samples
    var c = el('canvas'); root.appendChild(c); var g = hidpi(c, W, H);
    var X = function (x) { return 10 + (x + 2.7) / 5.4 * (W - 20); }, Y = function (y) { return H / 2 - y / 5.4 * (W - 20); };
    var r = lcg(5), rn = normalFrom(r);
    var src = fill(N, function () { return [-1.1 + 0.42 * rn(), 0.42 * rn()]; });
    var srcCol = src.map(function (p) { return vcol((p[1] + 1.0) / 2.0); });   // color by height, to see crossings
    var targets = {                                                // three target clouds, same number of points
      moons: fill(N, function (i) {
        var a = Math.PI * r(), up = i % 2 === 0;
        return up ? [0.75 + 0.85 * Math.cos(a) + 0.05 * rn(), -0.15 + 0.85 * Math.sin(a) + 0.05 * rn()]
                  : [1.45 - 0.85 * Math.cos(a) + 0.05 * rn(), 0.25 - 0.85 * Math.sin(a) + 0.05 * rn()];
      }),
      ring: fill(N, function () { var a = 2 * Math.PI * r(), R = 0.95 + 0.05 * rn(); return [1.15 + R * Math.cos(a), R * Math.sin(a)]; }),
      blobs: fill(N, function (i) { var s = i % 2 ? 1 : -1; return [1.15 + 0.25 * rn(), 0.9 * s + 0.25 * rn()]; })
    };
    var maps = {};                                                 // per target: random and optimal assignments
    Object.keys(targets).forEach(function (k) {
      var tg = targets[k], C = src.map(function (p) { return tg.map(function (q) { return (p[0] - q[0]) * (p[0] - q[0]) + (p[1] - q[1]) * (p[1] - q[1]); }); });
      var perm = fill(N, function (i) { return i; });
      for (var i = N - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
      var opt = hungarian(C), cost = function (a) { var s = 0; for (var i = 0; i < N; i++) s += C[i][a[i]]; return s / N; };
      maps[k] = { random: perm, ot: opt, cost: { random: cost(perm), ot: cost(opt) } };
    });
    var shape = 'moons', mode = null, s = 0, stop = null;         // current target, map ('random' | 'ot' | null), time s

    // controls
    var ctl = el('div', 'wctrl');
    var bR = button('random map'), bO = button('optimal map'), bP = button('&#9654; play');
    var sS = slider(0, 1, 0.01, 0); var sV = el('span', 'readout', '0.00');
    var tgt = el('span', 'seg');
    ['moons', 'ring', 'blobs'].forEach(function (k) {
      var b = button(k === 'blobs' ? 'two blobs' : k, 'seg-b'); b.dataset.k = k;
      b.addEventListener('click', function () { shape = k; draw(); });
      tgt.appendChild(b);
    });
    ctl.appendChild(bR); ctl.appendChild(bO); ctl.appendChild(bP);
    var lab = el('label', '', 'time \\(s\\)'); ctl.appendChild(lab); ctl.appendChild(sS); ctl.appendChild(sV); ctl.appendChild(tgt);
    root.appendChild(ctl);
    function play() { if (stop) stop(); if (!mode) mode = 'ot'; stop = tween(1800, function (t) { s = ease(t); draw(); }); }
    bR.addEventListener('click', function () { mode = 'random'; play(); });
    bO.addEventListener('click', function () { mode = 'ot'; play(); });
    bP.addEventListener('click', play);
    sS.addEventListener('input', function () { if (stop) stop(); if (!mode) mode = 'ot'; s = +sS.value; draw(); });

    function draw() {
      var tg = targets[shape], M = mode ? maps[shape][mode] : null;
      g.clearRect(0, 0, W, H);
      tg.forEach(function (q) { g.lineWidth = 1.4; g.strokeStyle = YC; g.beginPath(); g.arc(X(q[0]), Y(q[1]), 4, 0, 2 * Math.PI); g.stroke(); });
      if (M) src.forEach(function (p, i) {                         // straight paths from u to T(u)
        var q = tg[M[i]]; g.globalAlpha = 0.28; g.strokeStyle = srcCol[i]; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(X(p[0]), Y(p[1])); g.lineTo(X(q[0]), Y(q[1])); g.stroke();
      });
      g.globalAlpha = 0.3;                                         // where the samples of P_U started
      if (M && s > 0) src.forEach(function (p, i) { dot(g, X(p[0]), Y(p[1]), srcCol[i], 3, false); });
      g.globalAlpha = 1;
      src.forEach(function (p, i) {
        var q = M ? tg[M[i]] : p, x = (1 - s) * p[0] + s * q[0], y = (1 - s) * p[1] + s * q[1];
        dot(g, X(x), Y(y), srcCol[i], 4.2);
      });
      label(g, '$P_U$', X(-1.1), 30, 26, { color: BLUE }); label(g, '$P_V$', X(1.15), 30, 26, { color: YC });
      if (M) {                                                     // average cost of the map shown
        var cst = maps[shape].cost;
        var col = mode === 'ot' ? '#2e7d32' : RED, lab = (mode === 'ot' ? 'optimal map' : 'a transport map') + ':  average ';
        label(g, lab + '$\\|T(u) - u\\|^2 = ' + cst[mode].toFixed(2) + '$', 14, H - 12, 14, { align: 'left', color: col });
        if (mode === 'ot') { g.font = '14px ' + SANS; g.fillStyle = MUTED; g.fillText('(random map: ' + cst.random.toFixed(2) + ')', 400, H - 12); }
      }
      bR.classList.toggle('on', mode === 'random'); bO.classList.toggle('on', mode === 'ot');
      tgt.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.dataset.k === shape); });
      sS.value = s; sV.textContent = s.toFixed(2);
    }
    return {
      redraw: draw,
      update: function (step, animate) {
        var m = step >= 2 ? 'ot' : step >= 1 ? 'random' : null;
        if (stop) stop();
        var same = m === mode;                                     // later clicks (the questions) keep the finished map
        mode = m;
        if (m && animate && !same) play(); else { s = m ? 1 : 0; draw(); }
      }
    };
  });

  // ===================================================================================
  // 3. EnKF on the running example: joint samples, Gaussian fit, conditional
  // ===================================================================================
  register('cv-enkf', function (root) {
    var W = 1040, H = 250, eps = 0.25, N = 300;                    // canvas size, noise level, number of samples
    var c = el('canvas'); root.appendChild(c); var g = hidpi(c, W, H);
    var rn = normalFrom(lcg(21));
    var xs = fill(N, rn), ys = xs.map(function (x) { return x * x / 2 + eps * rn(); });
    var mx = 0, my = 0; for (var i = 0; i < N; i++) { mx += xs[i] / N; my += ys[i] / N; }
    var cxx = 0, cxy = 0, cyy = 0;
    for (i = 0; i < N; i++) { cxx += (xs[i] - mx) * (xs[i] - mx) / N; cxy += (xs[i] - mx) * (ys[i] - my) / N; cyy += (ys[i] - my) * (ys[i] - my) / N; }
    var K = cxy / cyy, gm = mx + K * (1 - my), gv = cxx - K * cxy;   // Gaussian conditioning at y = 1
    var enkf = xs.map(function (x, i) { return x + K * (1 - ys[i]); });
    var P = posterior(1, eps);
    // left panel (joint) and right panel (conditional)
    var A = { L: 50, R: 440, T: 30, B: 205 }, Bp = { L: 625, R: 1020, T: 30, B: 205 };
    var JX = function (x) { return A.L + (x + 3.2) / 6.4 * (A.R - A.L); }, JY = function (y) { return A.B - (y + 0.9) / 5.1 * (A.B - A.T); };
    var CX = function (x) { return Bp.L + (x + 3.2) / 6.4 * (Bp.R - Bp.L); };
    var pmax = Math.max.apply(null, P.dens), CY = function (v) { return Bp.B - v / pmax * (Bp.B - Bp.T - 20); };
    var heat = (function () {                                      // joint density as an image (square-root scale)
      var nx = 200, ny = 130, off = document.createElement('canvas'); off.width = nx; off.height = ny;
      var og = off.getContext('2d'), img = og.createImageData(nx, ny), d = new Float64Array(nx * ny), m = 0;
      for (var j = 0; j < ny; j++) for (var k = 0; k < nx; k++) {
        var x = -3.2 + (k + 0.5) / nx * 6.4, y = 4.2 - (j + 0.5) / ny * 5.1;
        var v = Math.exp(-x * x / 2 - Math.pow(y - x * x / 2, 2) / (2 * eps * eps)); d[j * nx + k] = v; if (v > m) m = v;
      }
      for (k = 0; k < nx * ny; k++) { var a = Math.sqrt(d[k] / m); img.data[4 * k] = 0; img.data[4 * k + 1] = 71; img.data[4 * k + 2] = 140; img.data[4 * k + 3] = Math.round(170 * a); }
      og.putImageData(img, 0, 0); return off;
    })();
    var st = { samples: 0, fit: 0, cond: 0 }, stop = null;         // drawing state, each from 0 to 1

    function ellipse(k) {                                          // k-sigma contour of the fitted Gaussian
      var tr = cxx + cyy, det = cxx * cyy - cxy * cxy, l1 = tr / 2 + Math.sqrt(tr * tr / 4 - det), l2 = tr / 2 - Math.sqrt(tr * tr / 4 - det);
      var th = Math.abs(cxy) < 1e-12 ? (cxx >= cyy ? 0 : Math.PI / 2) : Math.atan2(l1 - cxx, cxy);
      g.beginPath();
      for (var j = 0; j <= 80; j++) {
        var a = 2 * Math.PI * j / 80, u = k * Math.sqrt(l1) * Math.cos(a), v = k * Math.sqrt(l2) * Math.sin(a);
        var x = mx + u * Math.cos(th) - v * Math.sin(th), y = my + u * Math.sin(th) + v * Math.cos(th);
        if (j) g.lineTo(JX(x), JY(y)); else g.moveTo(JX(x), JY(y));
      }
    }
    function draw() {
      g.clearRect(0, 0, W, H);
      // left: joint law, samples, Gaussian fit
      g.save(); g.beginPath(); g.rect(A.L, A.T, A.R - A.L, A.B - A.T); g.clip();
      g.globalAlpha = 1 - 0.6 * st.samples; g.imageSmoothingEnabled = true; g.drawImage(heat, A.L, A.T, A.R - A.L, A.B - A.T); g.globalAlpha = 1;
      g.fillStyle = 'rgba(60,60,60,' + (0.45 * st.samples) + ')';
      for (var i = 0; i < N; i++) { g.beginPath(); g.arc(JX(xs[i]), JY(ys[i]), 2.2, 0, 2 * Math.PI); g.fill(); }
      if (st.fit > 0) {
        g.globalAlpha = st.fit; g.fillStyle = 'rgba(0,71,140,0.10)'; ellipse(2); g.fill();
        g.strokeStyle = BLUE; g.lineWidth = 2; ellipse(1); g.stroke(); g.setLineDash([6, 4]); ellipse(2); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      }
      g.setLineDash([8, 5]); g.strokeStyle = YC; g.lineWidth = 2; g.beginPath(); g.moveTo(A.L, JY(1)); g.lineTo(A.R, JY(1)); g.stroke(); g.setLineDash([]);
      g.restore();
      g.strokeStyle = FRAME; g.lineWidth = 1; g.strokeRect(A.L, A.T, A.R - A.L, A.B - A.T);
      g.fillStyle = MUTED; g.font = '13px ' + SANS; g.textAlign = 'center';
      [-2, 0, 2].forEach(function (v) { g.fillText(String(v), JX(v), A.B + 16); g.fillText(String(v), CX(v), Bp.B + 16); });
      g.textAlign = 'right'; [0, 2, 4].forEach(function (v) { g.fillText(String(v), A.L - 6, JY(v) + 4); });
      label(g, '$x$', (A.L + A.R) / 2, A.B + 36, 17, { color: MUTED }); label(g, '$y$', A.L - 30, (A.T + A.B) / 2, 17, { color: MUTED });
      label(g, '$Y = 1$', A.R - 28, JY(1) - 6, 16, { color: YC });
      var ttl = st.fit > 0.5 ? 'Gaussian fit to the samples' : st.samples > 0.5 ? 'samples $\\sim P_{X,Y}$' : 'joint law $P_{X,Y}$';
      label(g, ttl, (A.L + A.R) / 2, 18, 17, { bold: true, color: BLUE });
      // arrow between the panels
      g.strokeStyle = INK; g.lineWidth = 3.5; g.beginPath(); g.moveTo(462, 118); g.lineTo(588, 118); g.stroke();
      g.fillStyle = INK; g.beginPath(); g.moveTo(604, 118); g.lineTo(584, 108); g.lineTo(584, 128); g.fill();
      g.font = '16px ' + SANS; g.textAlign = 'center'; g.fillStyle = INK; g.fillText('conditioning', 532, 104); label(g, 'on $Y = 1$', 532, 146, 16, { color: INK });
      // right: exact conditional and the Gaussian (EnKF) answer
      area(g, CX, CY, grid, P.dens, -3.2, 3.2, 'rgba(120,130,150,0.22)', '#111', 2);
      axisLine(g, Bp.L, Bp.R, Bp.B, false);
      if (st.cond > 0) {
        var gd = grid.map(function (x) { return Math.exp(-Math.pow(x - gm, 2) / (2 * gv)) / Math.sqrt(2 * Math.PI * gv); });
        g.globalAlpha = st.cond; g.setLineDash([7, 5]); curve(g, CX, CY, grid, gd, -3.2, 3.2); g.strokeStyle = BLUE; g.lineWidth = 2.5; g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        var e = ease(st.cond);
        for (i = 0; i < 80; i++) dot(g, CX(xs[i] + e * (enkf[i] - xs[i])), Bp.B - 6, 'rgba(0,71,140,0.55)', 3.2, false);
      }
      g.font = '14px ' + SANS; g.textAlign = 'right'; g.fillStyle = '#111'; g.fillText('— exact', Bp.R, 12);   // legend above the panel, clear of the curves
      if (st.cond > 0.3) { g.fillStyle = BLUE; g.fillText('- - Gaussian (EnKF)', Bp.R, 30); }
      label(g, '$P_{X|Y=1}$', (Bp.L + Bp.R) / 2, 18, 17, { color: '#111' });
    }
    return {
      redraw: draw,
      update: function (step, animate) {
        if (stop) stop();
        var target = { samples: step >= 1 ? 1 : 0, fit: step >= 2 ? 1 : 0, cond: step >= 3 ? 1 : 0 };
        if (!animate) { st = target; draw(); return; }
        var from = { samples: st.samples, fit: st.fit, cond: st.cond };
        stop = tween(target.cond !== from.cond ? 1600 : 800, function (t) {
          Object.keys(st).forEach(function (k) { st[k] = from[k] + (target[k] - from[k]) * t; }); draw();
        });
      }
    };
  });

  // ===================================================================================
  // 4. Importance sampling: prior particles, likelihood weights, weighted posterior
  // ===================================================================================
  register('cv-is', function (root) {
    var W = 1180, H = 215, N = 30;                                 // canvas size and number of particles
    var c = el('canvas'); root.appendChild(c); var g = hidpi(c, W, H);
    var rn = normalFrom(lcg(3)), xs = fill(N, rn);
    var base = 170, hgt = 118, gap = 70, PW = (W - 40 - 2 * gap) / 3;   // axis, curve height, gap between panels, panel width
    var px = [20, 20 + PW + gap, 20 + 2 * (PW + gap)];
    var Xp = function (k) { return function (x) { return px[k] + (x + 3.2) / 6.4 * PW; }; };
    var st = { parts: 0, lik: 0, post: 0, leps: Math.log10(0.4) }, stop = null;

    function draw() {
      var eps = Math.pow(10, st.leps), P = posterior(1, eps), pm = Math.max.apply(null, P.dens);
      var lk = grid.map(function (x) { return Math.exp(-Math.pow(1 - x * x / 2, 2) / (2 * eps * eps)); });
      var w = xs.map(function (x) { return Math.exp(-Math.pow(1 - x * x / 2, 2) / (2 * eps * eps)); });
      var sw = w.reduce(function (a, b) { return a + b; }, 0); w = w.map(function (v) { return v / sw; });
      var wmax = Math.max.apply(null, w), ess = 1 / w.reduce(function (a, b) { return a + b * b; }, 0);
      g.clearRect(0, 0, W, H);
      var X0 = Xp(0), X1 = Xp(1), X2 = Xp(2), Yc = function (m) { return function (v) { return base - v / m * hgt; }; };
      // prior
      area(g, X0, Yc(normpdf(0)), grid, grid.map(normpdf), -3.2, 3.2, 'rgba(0,71,140,0.16)', BLUE, 2);
      axisLine(g, px[0] - 5, px[0] + PW + 5, base, true);
      label(g, '$P_X$', X0(0), 30, 24, { color: BLUE });
      // likelihood
      area(g, X1, Yc(1), grid, lk, -3.2, 3.2, 'rgba(196,85,0,0.12)', YC, 2);
      axisLine(g, px[1] - 5, px[1] + PW + 5, base, true);
      label(g, '$P_{Y=1|X=x}$', X1(0), 30, 24, { color: YC });
      // posterior
      area(g, X2, Yc(pm), grid, P.dens, -3.2, 3.2, 'rgba(120,130,150,0.18)', '#111', 2);
      axisLine(g, px[2] - 5, px[2] + PW + 5, base, true);
      label(g, '$P_{X|Y=1}$', X2(0), 30, 24, { color: '#111' });
      // operators between the panels
      label(g, '$\\times$', px[1] - gap / 2, 112, 30, { color: INK }); label(g, '$\\propto$', px[2] - gap / 2, 112, 30, { color: INK });
      // particles
      if (st.parts > 0) { g.globalAlpha = st.parts; xs.forEach(function (x) { dot(g, X0(x), base, '#1f8a8a', 4.5); }); g.globalAlpha = 1; }
      if (st.lik > 0) {
        g.globalAlpha = st.lik;
        xs.forEach(function (x, i) { dot(g, X1(x), base, '#1f8a8a', 2 + 9 * st.lik * Math.sqrt(w[i] / wmax)); });
        g.globalAlpha = 1;
      }
      if (st.post > 0) {
        g.globalAlpha = st.post;
        xs.forEach(function (x, i) {
          var h = w[i] / wmax * hgt;
          g.strokeStyle = RED; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X2(x), base); g.lineTo(X2(x), base - h); g.stroke();
          dot(g, X2(x), base - h, RED, 3.5);
        });
        g.font = 'bold 14px ' + SANS; g.textAlign = 'right'; g.fillStyle = ess < 3 ? RED : INK;
        g.fillText('effective sample size: ' + ess.toFixed(1) + ' of ' + N, px[2] + PW, H - 6);
        g.globalAlpha = 1;
      }
      label(g, '$\\sigma =$ $' + eps.toFixed(2) + '$', px[1] + PW - 60, H - 6, 14, { align: 'left', color: MUTED });   // number drawn digit by digit
    }
    return {
      redraw: draw,
      update: function (step, animate) {
        if (stop) stop();
        var target = { parts: step >= 1 ? 1 : 0, lik: step >= 2 ? 1 : 0, post: step >= 3 ? 1 : 0, leps: Math.log10(step >= 4 ? 0.04 : 0.4) };
        if (!animate) { st = target; draw(); return; }
        var from = { parts: st.parts, lik: st.lik, post: st.post, leps: st.leps };
        stop = tween(target.leps !== from.leps ? 1800 : 800, function (t) {
          var e = ease(t); Object.keys(st).forEach(function (k) { st[k] = from[k] + (target[k] - from[k]) * e; }); draw();
        });
      }
    };
  });

  // ===================================================================================
  // Poster figures. Shared samples, drawn in the same order as in the poster.
  // ===================================================================================
  var pr = lcg(7), prn = normalFrom(pr);
  var NJ = 650, NP = 4000, NL = 35;                                // joint samples, posterior histogram samples, samples on the line
  var XI = fill(NJ, prn), XA = fill(NJ, prn), WA = fill(NJ, prn), XP = fill(NP, prn);
  var XLn = fill(NL, prn).sort(function (a, b) { return a - b; }), CL = XLn.map(function (x) { return vcol(normcdf(x)); });
  var NL2 = 300, X0 = fill(NL2, prn), W0 = fill(NL2, prn), JIT = fill(NL2, pr);   // particles of the EnKF / SIR / transport lanes

  // ===================================================================================
  // 5. Key idea (poster): the triangular map G moves the coupling to the joint law
  // ===================================================================================
  register('cv-keyidea', function (root) {
    var quad = el('div', 'quad');
    var cv = {}; ['a', 'b', 'c', 'd'].forEach(function (k) { cv[k] = el('canvas'); sized(cv[k], 568, 470); });
    var garrow = el('div', 'garrow', '<span class="g">\\(G\\)</span><span class="arline"></span><span class="s">keep \\(y\\)<br>move \\(x\\)</span>');
    quad.appendChild(cv.a); quad.appendChild(garrow); quad.appendChild(cv.b); quad.appendChild(cv.c); quad.appendChild(el('div')); quad.appendChild(cv.d);
    var ctl = el('div', 'wctrl');
    var ss = slider(0, 1, 0.01, 0.23), sv = el('b', 'cs', '0.10'), ys = slider(0.2, 2.5, 0.05, 1), yv = el('b', 'cy', '1.00'), play = button('&#9654; play');
    ctl.appendChild(el('span', '', 'noise ' + SYM('#7b1fa2', '&sigma;'))); ctl.appendChild(ss); ctl.appendChild(sv);
    ctl.appendChild(el('span', '', 'observe \\(' + YS + '\\)')); ctl.appendChild(ys); ctl.appendChild(yv); ctl.appendChild(play);   // same TeX y as the rest of the slide
    var lineBox = el('label', 'chk', '<input type="checkbox"> line \\({\\color{black}{Y}} = ' + YS + '\\)'), lineChk = lineBox.querySelector('input');
    ctl.appendChild(lineBox);
    root.appendChild(quad); root.appendChild(ctl);                 // controls below the figure

    var sig = 0.1, ystar = 1, move = 1, cond = 0, S = null, stop = null, shown = 0, showLine = false;   // move = 1: (b) shows the joint law
    function compute() {
      var yI = XA.map(function (x, i) { return x * x / 2 + sig * WA[i]; });
      var xJ = XI.map(function (x, i) { return Tmap(x, posterior(yI[i], sig).cdf); });
      var P = posterior(ystar, sig);
      S = { yI: yI, xJ: xJ, dens: P.dens, mapc: grid.map(function (x) { return Tmap(x, P.cdf); }),
            xPost: XP.map(function (x) { return Tmap(x, P.cdf); }), xLT: XLn.map(function (x) { return Tmap(x, P.cdf); }) };
    }
    function axes(g, c, x0, x1, y0, y1, xl, yl) {
      var L = 66, R = 12, Tp = 64, B = 80, Wd = c.W - L - R, Ht = c.H - Tp - B;
      var X = function (x) { return L + (x - x0) / (x1 - x0) * Wd; }, Y = function (y) { return Tp + (1 - (y - y0) / (y1 - y0)) * Ht; };
      g.clearRect(0, 0, c.W, c.H); g.strokeStyle = FRAME; g.lineWidth = 2; g.strokeRect(L, Tp, Wd, Ht);
      g.fillStyle = MUTED; g.font = '38px Helvetica, Arial'; g.textAlign = 'center';
      [-2, 0, 2].forEach(function (v) { g.fillText(String(v), X(v), Tp + Ht + 38); });
      label(g, xl, L + Wd / 2, c.H - 4, 38, { color: MUTED });
      if (yl) vlabel(g, yl, 30, Tp + Ht / 2, 38, { color: MUTED });
      return { X: X, Y: Y, L: L, Tp: Tp, W: Wd, H: Ht };
    }
    function title(g, str) { label(g, str, g.canvas.W / 2 + 18, 40, 36, { bold: true, color: BLUE }); }
    function clip(g, A) { g.save(); g.beginPath(); g.rect(A.L, A.Tp, A.W, A.H); g.clip(); }
    function pdot(g, x, y, col, r) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r || 10, 0, 2 * Math.PI); g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#111'; g.stroke(); }
    function lineY(g, A, label) {
      if (!showLine) return;
      g.setLineDash([12, 8]); g.strokeStyle = YC; g.lineWidth = 3; g.beginPath(); g.moveTo(A.L, A.Y(ystar)); g.lineTo(A.L + A.W, A.Y(ystar)); g.stroke(); g.setLineDash([]);
      g.fillStyle = YC; g.font = 'bold 30px Helvetica, Arial'; g.textAlign = 'center'; g.fillText(label, A.L + A.W / 2, A.Tp + 34);
    }
    function drawA() {                                             // (a) independent coupling
      var c = cv.a, g = pen(c), A = axes(g, c, -3.2, 3.2, -1, 4.6, '$x$', '$y$'); clip(g, A);
      g.fillStyle = 'rgba(120,120,120,0.35)';
      for (var i = 0; i < NJ; i++) { g.beginPath(); g.arc(A.X(XI[i]), A.Y(S.yI[i]), 4, 0, 2 * Math.PI); g.fill(); }
      lineY(g, A, 'on the line: prior'); if (showLine) XLn.forEach(function (x, i) { pdot(g, A.X(x), A.Y(ystar), CL[i]); }); g.restore();
      title(g, '(a) coupling $P_X \\otimes P_Y$');
    }
    function drawB() {                                             // (b) joint law, reached by moving every sample horizontally
      var c = cv.b, g = pen(c), A = axes(g, c, -3.2, 3.2, -1, 4.6, '$x$', ''), e = ease(move); clip(g, A);
      g.fillStyle = 'rgba(120,120,120,0.35)';
      for (var i = 0; i < NJ; i++) { g.beginPath(); g.arc(A.X(XI[i] + e * (S.xJ[i] - XI[i])), A.Y(S.yI[i]), 4, 0, 2 * Math.PI); g.fill(); }
      lineY(g, A, move >= 1 ? 'on the line: posterior' : move > 0 ? 'moving…' : 'on the line: prior');
      if (showLine) XLn.forEach(function (x, i) { pdot(g, A.X(x + e * (S.xLT[i] - x)), A.Y(ystar), CL[i]); }); g.restore();
      title(g, '(b) joint law $P_{X,Y}$');
    }
    function drawC() {                                             // (c) the exact map T(., y*)
      var c = cv.c, g = pen(c), A = axes(g, c, -3.2, 3.2, -3.2, 3.2, '$x$ (prior sample)', '$T(x, ' + YS + ')$'); clip(g, A);
      g.setLineDash([4, 6]); g.strokeStyle = FRAME; g.lineWidth = 2; g.beginPath(); g.moveTo(A.X(-3.2), A.Y(-3.2)); g.lineTo(A.X(3.2), A.Y(3.2)); g.stroke(); g.setLineDash([]);
      g.strokeStyle = RED; g.lineWidth = 4; g.beginPath();
      grid.forEach(function (x, i) { if (x >= -3.3 && x <= 3.3) (i ? g.lineTo : g.moveTo).call(g, A.X(x), A.Y(S.mapc[i])); }); g.stroke();
      XLn.forEach(function (x, i) { pdot(g, A.X(x), A.Y(S.xLT[i]), CL[i], 9); }); g.restore();
      title(g, '(c) exact map $T(\\cdot, ' + YS + ')$');
    }
    function drawD() {                                             // (d) prior to posterior on the line
      var ymax = Math.max(1.1, 1.12 * Math.max.apply(null, S.dens)), c = cv.d, g = pen(c);
      var A = axes(g, c, -3.2, 3.2, 0, ymax, '$x$', ''), e = ease(cond); clip(g, A);
      var nb = 100, w = 6.4 / nb, h = new Array(nb).fill(0);
      XP.forEach(function (x, i) { var v = x + e * (S.xPost[i] - x), k = Math.floor((v + 3.2) / w); if (k >= 0 && k < nb) h[k]++; });
      g.fillStyle = 'rgba(198,40,40,0.38)';
      h.forEach(function (n, k) { var d = n / (NP * w); g.fillRect(A.X(-3.2 + k * w), A.Y(d), A.X(-3.2 + (k + 1) * w) - A.X(-3.2 + k * w), A.Y(0) - A.Y(d)); });
      g.setLineDash([8, 6]); g.strokeStyle = '#1f77b4'; g.lineWidth = 2.5; g.beginPath();
      grid.forEach(function (x, i) { (i ? g.lineTo : g.moveTo).call(g, A.X(x), A.Y(normpdf(x))); }); g.stroke(); g.setLineDash([]);
      g.strokeStyle = '#111'; g.lineWidth = 3; g.beginPath(); grid.forEach(function (x, i) { (i ? g.lineTo : g.moveTo).call(g, A.X(x), A.Y(S.dens[i])); }); g.stroke();
      XLn.forEach(function (x, i) { pdot(g, A.X(x + e * (S.xLT[i] - x)), A.Tp + A.H - 11, CL[i], 9); }); g.restore();
      g.font = '30px Helvetica, Arial'; g.textAlign = 'left';
      var lx = A.L + A.W / 2 - (52 + g.measureText('posterior').width) / 2;   // legend centered at the top, between the two modes
      g.setLineDash([8, 6]); g.strokeStyle = '#1f77b4'; g.lineWidth = 3; g.beginPath(); g.moveTo(lx, A.Tp + 30); g.lineTo(lx + 40, A.Tp + 30); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#1f77b4'; g.fillText('prior', lx + 52, A.Tp + 40);
      g.strokeStyle = '#111'; g.beginPath(); g.moveTo(lx, A.Tp + 70); g.lineTo(lx + 40, A.Tp + 70); g.stroke();
      g.fillStyle = '#111'; g.fillText('posterior', lx + 52, A.Tp + 80);
      title(g, '(d) prior → posterior');
    }
    function drawAll() {
      drawA(); drawB(); drawC(); drawD();
      cv.c.style.opacity = shown >= 2 ? 1 : 0.18; cv.d.style.opacity = shown >= 2 ? 1 : 0.18;
    }
    function readSliders() { sig = 0.05 * Math.pow(20, +ss.value); ystar = +ys.value; sv.textContent = sig.toFixed(2); yv.textContent = ystar.toFixed(2); compute(); drawAll(); }
    ss.addEventListener('input', readSliders); ys.addEventListener('input', readSliders);
    lineChk.addEventListener('change', function () { showLine = lineChk.checked; lineChk.blur(); drawAll(); });
    play.addEventListener('click', function () {
      if (stop) stop(); shown = Math.max(shown, 2); move = 0; cond = 0; drawAll();
      stop = tween(2600, function (t) { move = t; cond = t; drawAll(); });
    });
    readSliders();
    return {
      redraw: drawAll,
      update: function (step, animate) {
        // step 0: (b) shows the joint samples; step 1: G moves the coupling of (a) onto them; step 2: map and posterior
        if (stop) stop(); var back = step < shown, prev = shown; shown = step;
        showLine = lineChk.checked = step >= 2;                     // the line Y = y* appears with the conditioning step
        var tc = step >= 2 ? 1 : 0;
        if (!animate || back || (step > 2 && prev >= 2)) { move = 1; cond = tc; drawAll(); return; }   // steps after the conditioning keep the finished picture
        if (step === 1) { move = 0; cond = 0; drawAll(); stop = tween(2400, function (t) { move = t; drawAll(); }); return; }
        move = 1; stop = tween(2200, function (t) { cond = t; drawAll(); });
      }
    };
  });

  // ===================================================================================
  // 6. Creating the independent coupling (poster): keep every y, shuffle the x values
  // ===================================================================================
  register('cv-shuffle', function (root) {
    var row = el('div', 'sh-row'), cs = el('canvas'), ct = el('canvas');
    sized(cs, 1560, 1280); sized(ct, 720, 1280); cs.className = 'sh-plot'; ct.className = 'sh-tab';
    row.appendChild(cs); row.appendChild(ct); root.appendChild(row);
    var ctl = el('div', 'wctrl'), bS = button('&#9654; shuffle \\(x\\), keep \\(y\\)'), bB = button('&#8634; back to joint samples');
    ctl.appendChild(bS); ctl.appendChild(bB); root.appendChild(ctl);

    var shRng = lcg(2024), shRandn = normalFrom(shRng);            // its own stream, as in the poster
    var SHN = 500, SHX = fill(SHN, shRandn), SHY = SHX.map(function (x) { return x * x / 2 + 0.1 * shRandn(); });
    var SHC = ['#d62728', '#9467bd', '#17becf', '#8c564b', '#e377c2', '#b8860b'];
    var SHT = [3.6, 2.7, 1.9, 1.2, 0.6, 0.15].map(function (lev, k) {   // six tracked samples, from the top of the cloud down, alternating sides
      var best = -1;
      SHX.forEach(function (x, i) { if ((x > 0) === (k % 2 === 0) && Math.abs(x) > 0.3 && (best < 0 || Math.abs(SHY[i] - lev) < Math.abs(SHY[best] - lev))) best = i; });
      return best;
    });
    var SHP = (function () {                                       // the permutation tau: the tracked samples exchange x values among themselves
      var perm = new Array(SHN), rest = [], i;
      for (i = 0; i < SHN; i++) if (SHT.indexOf(i) < 0) rest.push(i);
      var dst = rest.slice();
      for (i = dst.length - 1; i > 0; i--) { var j = Math.floor(shRng() * (i + 1)); var t = dst[i]; dst[i] = dst[j]; dst[j] = t; }
      rest.forEach(function (i, k) { perm[i] = dst[k]; });
      var byX = SHT.slice().sort(function (a, b) { return SHX[a] - SHX[b]; }); byX.forEach(function (i, k) { perm[i] = byX[(k + 3) % 6]; });
      return perm;
    })();
    var shT = 0, stop = null;
    function pdot(g, x, y, col, r) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#111'; g.stroke(); }
    function plot() {
      var g = pen(cs), Wd = cs.W, Ht = cs.H, L = 110, R = Wd - 200, Tp = 270, B = Ht - 100, e = ease(shT);
      var X = function (x) { return L + (x + 3.2) / 6.4 * (R - L); }, Y = function (y) { return B - (y + 1) / 5.6 * (B - Tp); };
      g.clearRect(0, 0, Wd, Ht);
      // marginals: the same sets of values before and after the shuffle
      var nb = 32, hx = new Array(nb).fill(0), hy = new Array(nb).fill(0);
      SHX.forEach(function (x) { var k = Math.floor((x + 3.2) / 6.4 * nb); if (k >= 0 && k < nb) hx[k]++; });
      SHY.forEach(function (y) { var k = Math.floor((y + 1) / 5.6 * nb); if (k >= 0 && k < nb) hy[k]++; });
      var mx = Math.max.apply(null, hx), my = Math.max.apply(null, hy);
      g.fillStyle = 'rgba(0,71,140,0.30)'; hx.forEach(function (n, k) { var h = n / mx * 120; g.fillRect(X(-3.2 + k * 6.4 / nb) + 1, Tp - 14 - h, (R - L) / nb - 2, h); });
      g.fillStyle = 'rgba(184,134,11,0.32)'; hy.forEach(function (n, k) { var w = n / my * 130; g.fillRect(R + 14, Y(-1 + (k + 1) * 5.6 / nb) + 1, w, (B - Tp) / nb - 2); });
      label(g, '$P_X$ unchanged', X(1.75), Tp - 104, 36, { align: 'left', color: MUTED, mathColor: BLUE });
      label(g, '$P_Y$', R + 30, Tp + 26, 36, { align: 'left', color: '#8a6100' });
      label(g, 'unchanged', R + 14, Tp + 70, 36, { align: 'left', color: MUTED });
      // frame and ticks
      g.strokeStyle = FRAME; g.lineWidth = 2; g.strokeRect(L, Tp, R - L, B - Tp);
      g.fillStyle = MUTED; g.font = '38px Helvetica, Arial'; g.textAlign = 'center';
      [-3, -2, -1, 0, 1, 2, 3].forEach(function (v) { g.fillText(String(v), X(v), B + 42); });
      label(g, '$x$', (L + R) / 2, B + 88, 38, { color: MUTED }); g.font = '38px Helvetica, Arial'; g.fillStyle = MUTED; g.textAlign = 'right';
      [0, 1, 2, 3, 4].forEach(function (v) { g.fillText(String(v), L - 12, Y(v) + 13); });
      vlabel(g, '$y$', 36, (Tp + B) / 2, 38, { color: MUTED });
      g.save(); g.beginPath(); g.rect(L, Tp, R - L, B - Tp); g.clip();
      // all samples move horizontally: y is kept, x is replaced by the x value of another sample
      g.fillStyle = 'rgba(110,116,128,0.38)';
      for (var i = 0; i < SHN; i++) { g.beginPath(); g.arc(X(SHX[i] + e * (SHX[SHP[i]] - SHX[i])), Y(SHY[i]), 5, 0, 2 * Math.PI); g.fill(); }
      SHT.forEach(function (i, k) {                                // tracked samples: a guide at the kept height, the old place, and the move
        var y = Y(SHY[i]), x0 = X(SHX[i]), x1 = X(SHX[i] + e * (SHX[SHP[i]] - SHX[i]));
        g.globalAlpha = 0.45; g.setLineDash([10, 10]); g.strokeStyle = SHC[k]; g.lineWidth = 2.5; g.beginPath(); g.moveTo(L, y); g.lineTo(R, y); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        if (shT > 0) {
          g.lineWidth = 3; g.beginPath(); g.arc(x0, y, 13, 0, 2 * Math.PI); g.stroke();
          if (Math.abs(x1 - x0) > 30) {
            var d = Math.sign(x1 - x0); g.lineWidth = 4; g.beginPath(); g.moveTo(x0 + d * 16, y); g.lineTo(x1 - d * 18, y); g.stroke();
            g.fillStyle = SHC[k]; g.beginPath(); g.moveTo(x1 - d * 16, y); g.lineTo(x1 - d * 32, y - 9); g.lineTo(x1 - d * 32, y + 9); g.fill();
          }
        }
        pdot(g, x1, y, SHC[k], 14);
      });
      g.restore();
      // title: joint law, then the independent coupling
      function head(str, alpha) { g.globalAlpha = alpha; label(g, str, (L + R) / 2, 52, 50, { bold: true, color: BLUE }); g.globalAlpha = 1; }
      head('joint samples $\\sim P_{X,Y}$', Math.max(0, 1 - 2 * e)); head('independent coupling $\\sim P_X \\otimes P_Y$', Math.max(0, 2 * e - 1));
      label(g, 'every sample moves horizontally: $y$ kept, $x$ shuffled', (L + R) / 2, 110, 36, { color: MUTED });
    }
    function table() {
      var g = pen(ct), Wd = ct.W, Ht = ct.H, e = ease(shT), top = 270, rh = 150, cx = [56, 210, 500];
      g.clearRect(0, 0, Wd, Ht);
      g.textAlign = 'center'; g.fillStyle = BLUE; g.font = 'bold 50px Helvetica, Arial'; g.fillText('six of the samples', Wd / 2, 52);
      label(g, '$i$', cx[0], top - 70, 44, { color: INK }); label(g, '$y$', cx[1], top - 70, 44, { color: INK }); label(g, '$x$', cx[2], top - 70, 44, { color: INK });
      g.textAlign = 'center'; g.font = '34px Helvetica, Arial'; g.fillStyle = MUTED; g.fillText('kept', cx[1], top - 30); g.fillText('shuffled', cx[2], top - 30);
      g.strokeStyle = '#d9dee7'; g.lineWidth = 2; g.beginPath(); g.moveTo(10, top - 12); g.lineTo(Wd - 10, top - 12); g.stroke();
      SHT.forEach(function (i, k) {                                // the row and its kept y value
        var yc = top + rh * k + rh / 2;
        pdot(g, cx[0], yc, SHC[k], 26); g.fillStyle = '#fff'; g.font = 'bold 32px Helvetica, Arial'; g.fillText(String(k + 1), cx[0], yc + 11);
        g.fillStyle = INK; g.font = '44px Helvetica, Arial'; g.fillText(SHY[i].toFixed(2), cx[1], yc + 15);
        g.strokeStyle = '#eef1f6'; g.beginPath(); g.moveTo(10, top + rh * (k + 1)); g.lineTo(Wd - 10, top + rh * (k + 1)); g.stroke();
      });
      SHT.forEach(function (j, k) {                                // the x value of sample j slides to the row that receives it
        var dest = SHT.findIndex(function (i) { return SHP[i] === j; }), yc = top + rh * (k + e * (dest - k)) + rh / 2, x0 = cx[2] - 150;
        g.fillStyle = '#fff'; g.strokeStyle = SHC[k]; g.lineWidth = 4; g.beginPath(); g.roundRect(x0, yc - 46, 300, 92, 14); g.fill(); g.stroke();
        g.fillStyle = INK; g.font = '44px Helvetica, Arial'; g.textAlign = 'left'; g.fillText((SHX[j] < 0 ? '−' : ' ') + Math.abs(SHX[j]).toFixed(2), x0 + 18, yc + 15);
        g.fillStyle = SHC[k]; g.font = '30px Helvetica, Arial'; g.fillText('from ' + (k + 1), x0 + 176, yc + 11); g.textAlign = 'center';
      });
    }
    function draw() { plot(); table(); }
    function to(target, ms) { if (stop) stop(); var s0 = shT; stop = tween(ms, function (t) { shT = s0 + (target - s0) * t; draw(); }); }
    bS.addEventListener('click', function () { if (stop) stop(); shT = 0; draw(); setTimeout(function () { to(1, 2400); }, 400); });
    bB.addEventListener('click', function () { to(0, 1600); });
    return {
      redraw: draw,
      update: function (step, animate) {
        var target = step >= 1 ? 1 : 0;
        if (animate) to(target, 2400); else { if (stop) stop(); shT = target; draw(); }
      }
    };
  });

  // ===================================================================================
  // 7. EnKF, SIR, and transport on the same problem (poster)
  // ===================================================================================
  register('cv-lanes', function (root) {
    var SIGS = [0.03, 0.1, 0.3, 0.6], XMIN = -3.2, XMAX = 3.2, SIG = SIGS[0];   // noise levels; the smallest makes the SIR weights collapse
    var colors = { enkf: '#1f77b4', sir: '#ff7f0e', ot: '#2e7d32' };
    var names = {                                                  // lane label: method and verb, then what it does on this problem
      enkf: ['EnKF', 'shifts', '\\(\\mathrm{Cov}(X,Y)=0\\;\\Longrightarrow\\;\\) no move'],
      sir: ['SIR', 'reweights', 'collapses onto <span style="color:#C45500">one mode</span>'],
      ot: ['Transport', 'moves', 'both modes, equal weights']
    };
    var ctl = el('div', 'wctrl');
    var s2 = slider(0, 3, 1, 0), s2v = el('b', 'cs', '0.03'), y2 = slider(0.1, 2.4, 0.05, 2), y2v = el('b', '', '2.00'), up = button('&#9654; update');
    ctl.appendChild(el('span', '', 'noise ' + SYM('#7b1fa2', '&sigma;'))); ctl.appendChild(s2); ctl.appendChild(s2v);
    y2v.style.color = '#C45500';                                   // observation in the dark orange (light orange is SIR)
    ctl.appendChild(el('span', '', 'observe \\({\\color[rgb]{0.769,0.333,0}{y}}\\)')); ctl.appendChild(y2); ctl.appendChild(y2v); ctl.appendChild(up);
    var leg = el('div', 'lanelegend',                              // legend above the lanes
      '<span><i class="ldots"><b style="background:' + colors.enkf + '"></b><b style="background:' + colors.sir + '"></b><b style="background:' + colors.ot + '"></b></i>particles</span>' +
      '<span><i class="lline"></i>density of the particles</span>' +
      '<span><i class="lgray"></i>exact posterior \\(P_{X|Y={\\color[rgb]{0.769,0.333,0}{y}}}\\)</span>');
    root.appendChild(leg);
    var cvs = {};
    ['enkf', 'sir', 'ot'].forEach(function (k) {
      var row = el('div', 'lane');
      row.appendChild(el('div', 'lab', '<b style="color:' + colors[k] + '">' + names[k][0] + ' <span class="verb">' + names[k][1] + '</span></b><span>' + names[k][2] + '</span>'));
      var c = el('canvas'); sized(c, 1700, 360); row.appendChild(c); cvs[k] = c; root.appendChild(row);
    });
    var foot = el('div', 'lane lanefoot');                         // bottom row: the model under the labels, the controls under the plots
    foot.appendChild(el('div', 'lab lanemodel', 'Model: \\(X\\sim\\mathcal N(0,1),\\ Y=\\tfrac12 X^2+\\sigma W\\)'));
    foot.appendChild(ctl); root.appendChild(foot);
    function updates(y) {
      var P = posterior(y, SIG), N = NL2;
      var Y = X0.map(function (x, i) { return x * x / 2 + SIG * W0[i]; });
      var mx = X0.reduce(function (a, b) { return a + b; }) / N, my = Y.reduce(function (a, b) { return a + b; }) / N;
      var cxy = 0, cyy = 0; for (var i = 0; i < N; i++) { cxy += (X0[i] - mx) * (Y[i] - my); cyy += Math.pow(Y[i] - my, 2); }
      var K = cxy / cyy, enkf = X0.map(function (x, i) { return x + K * (y - Y[i]); });
      var w = X0.map(function (x) { return Math.exp(-Math.pow(y - x * x / 2, 2) / (2 * SIG * SIG)); }), sw = w.reduce(function (a, b) { return a + b; });
      var wn = w.map(function (v) { return v / sw; }), ess = 1 / wn.reduce(function (a, b) { return a + b * b; }, 0), sir = [], c = 0, j = 0;
      for (i = 0; i < N; i++) { var u = (i + 0.5) / N; while (c + wn[j] < u && j < N - 1) { c += wn[j]; j++; } sir.push(X0[j]); }
      return { dens: P.dens, enkf: enkf, sir: sir, ot: X0.map(function (x) { return Tmap(x, P.cdf); }), wn: wn, ess: ess };
    }
    var ls = null, stop = null, curT = 0;                          // curT: 0 = prior, 1 = posterior (the animation runs once and stays)
    var KX = grid.filter(function (x) { return x >= XMIN && x <= XMAX; });   // KDE evaluation points (the 0.01 grid of the exact posterior)
    function sd(a) { var m = a.reduce(function (u, v) { return u + v; }, 0) / a.length; return Math.sqrt(a.reduce(function (u, v) { return u + (v - m) * (v - m); }, 0) / a.length); }
    function drawLane(key, t) {
      var c = cvs[key], g = pen(c), Ht = c.H, base = Ht - 50, N = NL2;
      var px = function (x) { return 30 + (x - XMIN) / (XMAX - XMIN) * (c.W - 60); };
      var dotY = base - 16, hb = base - 36, top = 18;              // particle row just above the axis; histogram between hb and top
      g.clearRect(0, 0, c.W, Ht);
      // exact posterior (gray), scaled to its own peak: only the shape matters
      var dmax = Math.max.apply(null, ls.dens);
      g.beginPath(); g.moveTo(px(XMIN), hb);
      grid.forEach(function (x, i) { if (x >= XMIN && x <= XMAX) g.lineTo(px(x), hb - ls.dens[i] / dmax * (hb - top)); });
      g.lineTo(px(XMAX), hb); g.closePath(); g.fillStyle = 'rgba(120,130,150,0.22)'; g.fill();
      // current particle positions, moving from the prior samples X0 to the lane's update
      var target = ls[key], e = ease(t), pos = X0.map(function (x, i) { return x + (target[i] - x) * e; });
      // Gaussian KDE of the current particles, scaled to its own peak, redrawn every frame;
      // Silverman bandwidth from the smaller of sd(x) and sd(|x|), so two mirror-image modes get a narrow kernel
      var KH = Math.max(0.9 * Math.pow(N, -0.2) * Math.min(sd(pos), sd(pos.map(Math.abs))), 0.012);
      var kde = KX.map(function (u) { var v = 0; for (var i = 0; i < N; i++) { var z = (u - pos[i]) / KH; if (z * z < 25) v += Math.exp(-0.5 * z * z); } return v; });
      var kmax = Math.max.apply(null, kde) || 1;
      kde = kde.map(function (v, k) { return (1 - e) * Math.exp(-KX[k] * KX[k] / 2) + e * v / kmax; });   // starts as the exact N(0, 1) prior, ends as the particles' KDE
      var ky = function (v) { return hb - v * (hb - top); };
      g.beginPath(); g.moveTo(px(XMIN), hb); KX.forEach(function (u, k) { g.lineTo(px(u), ky(kde[k])); }); g.lineTo(px(XMAX), hb); g.closePath();
      g.fillStyle = colors[key]; g.globalAlpha = 0.18; g.fill(); g.globalAlpha = 1;
      g.beginPath(); KX.forEach(function (u, k) { if (k) g.lineTo(px(u), ky(kde[k])); else g.moveTo(px(u), ky(kde[k])); });
      g.strokeStyle = colors[key]; g.lineWidth = 5; g.stroke();
      // axis and ticks
      g.strokeStyle = FRAME; g.lineWidth = 3; g.beginPath(); g.moveTo(20, base); g.lineTo(c.W - 20, base); g.stroke();
      g.fillStyle = MUTED; g.font = '34px Helvetica, Arial'; g.textAlign = 'center';
      [-3, -2, -1, 0, 1, 2, 3].forEach(function (v) { g.fillText(String(v), px(v), Ht - 10); });
      if (key === 'ot') { g.font = 'italic 40px Times New Roman, serif'; g.textAlign = 'right'; g.fillText('x', c.W - 4, Ht - 10); }   // x-axis label on the bottom lane
      // particles in one row; SIR particles first swell with their weights, then resample
      g.fillStyle = colors[key];
      for (var i = 0; i < N; i++) {
        var r = 7; if (key === 'sir' && t > 0 && t < 0.35) r = 4 + Math.min(ls.wn[i] * N, 6) * 2.2 * (t / 0.35) + 3 * (1 - t / 0.35);
        g.globalAlpha = 0.45; g.beginPath(); g.arc(px(pos[i]), dotY, r, 0, 2 * Math.PI); g.fill();
      }
      g.globalAlpha = 1;
      if (key === 'sir' && t >= 1) {
        g.fillStyle = colors.sir; g.font = 'bold 36px Helvetica, Arial'; g.textAlign = 'center';   // in the SIR color, inside the SIR lane
        g.fillText(Math.round(ls.ess) + ' of ' + N + ' particles carry the weight', px(0), 130);
      }
    }
    function drawLanes(t) { curT = t; ['enkf', 'sir', 'ot'].forEach(function (k) { drawLane(k, t); }); }
    function animate() { if (stop) stop(); drawLanes(0); stop = tween(2600, drawLanes); }   // prior -> posterior once, then it stays
    function read() { SIG = SIGS[+s2.value]; s2v.textContent = SIG.toFixed(2); y2v.textContent = (+y2.value).toFixed(2); ls = updates(+y2.value); }
    s2.addEventListener('input', function () { if (stop) stop(); read(); drawLanes(curT); });
    y2.addEventListener('input', function () { if (stop) stop(); read(); drawLanes(curT); });
    up.addEventListener('click', animate);
    read();
    return {
      update: function (step, anim) {
        if (stop) stop();
        if (step >= 1) { if (anim) animate(); else drawLanes(1); } else drawLanes(0);
      }
    };
  });

  // ===================================================================================
  // 8. The filtering problem (poster): one exact grid filter, step by step
  // ===================================================================================
  // X_t = 0.6 X_{t-1} + 0.8 V_t (stationary law N(0, 1)), Y_t = X_t^2/2 + 0.2 W_t, pi_0 = N(0, 1).
  register('cv-filter', function (root) {
    var head = el('div', 'fhead');
    var kv = el('span', 'readout'); var bP = button('&#10074;&#10074; pause'), bS = button('step &#9654;');
    head.appendChild(kv); head.appendChild(bP); head.appendChild(bS);
    var cr = el('canvas'), ch = el('canvas'); sized(cr, 2480, 600); sized(ch, 2480, 470);
    cr.className = 'frow'; ch.className = 'fheat'; root.appendChild(cr); root.appendChild(ch); root.appendChild(head);   // controls below the figure
    var FN = 321, FG = fill(FN, function (i) { return -4 + 8 * i / (FN - 1); }), FDX = FG[1] - FG[0], FA = 0.6, FQ = 0.8, FR = 0.2, FK = 40;
    var FKER = FG.map(function (xp) { return FG.map(function (x) { return Math.exp(-Math.pow(xp - FA * x, 2) / (2 * FQ * FQ)) / (Math.sqrt(2 * Math.PI) * FQ); }); });
    var frn = normalFrom(lcg(4242)), F = null, timer = null, paused = false;
    function norm(p) { var z = p.reduce(function (a, b) { return a + b; }, 0) * FDX; return p.map(function (v) { return v / z; }); }
    function reset() { F = { k: 0, x: frn(), post: norm(FG.map(function (x) { return Math.exp(-x * x / 2); })), hist: [] }; }
    function stepF() {
      var prev = F.post, fc = FKER.map(function (row) { return row.reduce(function (a, v, j) { return a + v * prev[j]; }, 0) * FDX; });   // forecast A pi_{t-1}
      var x = FA * F.x + FQ * frn(), y = x * x / 2 + FR * frn();                                                                        // truth and observation
      var lik = FG.map(function (z) { return Math.exp(-Math.pow(y - z * z / 2, 2) / (2 * FR * FR)); });                                 // h(Y_t | .)
      var post = norm(fc.map(function (v, i) { return v * lik[i]; }));                                                                  // Bayes' law
      F = { k: F.k + 1, x: x, y: y, prev: prev, fc: fc, lik: lik, post: post, hist: F.hist.concat([{ post: post, x: x }]).slice(-FK) };
    }
    function panel(g, x0, w, crv, color, ttl, truth) {
      var T0 = 110, Hp = 370, X = function (x) { return x0 + (x + 3.5) / 7 * w; }, m = Math.max.apply(null, crv), Y = function (v) { return T0 + Hp - v / m * (Hp - 20); };
      g.strokeStyle = FRAME; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, T0 + Hp); g.lineTo(x0 + w, T0 + Hp); g.stroke();
      g.fillStyle = MUTED; g.font = '38px Helvetica, Arial'; g.textAlign = 'center';
      [-3, 0, 3].forEach(function (v) { g.fillText(String(v), X(v), T0 + Hp + 46); });
      g.beginPath(); g.moveTo(X(-3.5), Y(0)); FG.forEach(function (x, i) { if (x >= -3.5 && x <= 3.5) g.lineTo(X(x), Y(crv[i])); }); g.lineTo(X(3.5), Y(0)); g.closePath();
      g.globalAlpha = 0.22; g.fillStyle = color; g.fill(); g.globalAlpha = 1; g.strokeStyle = color; g.lineWidth = 5; g.stroke();
      if (truth !== undefined) { g.setLineDash([10, 8]); g.strokeStyle = '#111'; g.lineWidth = 3; g.beginPath(); g.moveTo(X(truth), T0); g.lineTo(X(truth), T0 + Hp); g.stroke(); g.setLineDash([]); }
      label(g, ttl, x0 + w / 2, 62, 44, { bold: true, color: color });
    }
    function op(g, xc, sym, lab) {                                 // operator between two panels: symbol (or a drawn arrow) and its label
      g.fillStyle = INK; g.strokeStyle = INK; g.textAlign = 'center';
      if (sym === 'arrow') {                                       // long arrow, drawn so it can be larger than the glyph
        g.lineWidth = 9; g.beginPath(); g.moveTo(xc - 70, 280); g.lineTo(xc + 46, 280); g.stroke();
        g.beginPath(); g.moveTo(xc + 78, 280); g.lineTo(xc + 38, 256); g.lineTo(xc + 38, 304); g.closePath(); g.fill();
      } else if (sym === '\u221d') {                                // proportional sign, drawn (the font glyph is small)
        var yc = 282; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(xc + 46, yc - 28);
        g.bezierCurveTo(xc + 10, yc - 30, xc + 2, yc + 28, xc - 24, yc + 28);
        g.bezierCurveTo(xc - 52, yc + 28, xc - 52, yc - 28, xc - 24, yc - 28);
        g.bezierCurveTo(xc + 2, yc - 28, xc + 10, yc + 30, xc + 46, yc + 28); g.stroke(); g.lineCap = 'butt';
      } else {
        label(g, sym, xc, 310, 90, { color: INK });
      }
      lab.forEach(function (t, i) { label(g, t, xc, 365 + 42 * i, 38, { color: MUTED }); });
    }
    function draw() {
      var g = pen(cr); g.clearRect(0, 0, cr.W, cr.H);
      var PL = 120, PR = 30, Wp = 440, gap = (cr.W - PL - PR - 4 * Wp) / 3, xs = [0, 1, 2, 3].map(function (i) { return PL + i * (Wp + gap); });
      panel(g, xs[0], Wp, F.prev, '#7a8291', '$\\pi_{t-1}$ previous');
      panel(g, xs[1], Wp, F.fc, BLUE, '$A\\pi_{t-1}$ forecast', F.x);
      panel(g, xs[2], Wp, F.lik, '#8a6100', '$h(Y_t \\mid \\cdot)$', F.x);
      panel(g, xs[3], Wp, F.post, '#b3261e', '$\\pi_t$ analysis', F.x);
      op(g, xs[1] - gap / 2, 'arrow', ['forecast $A$', '(dynamics)']); op(g, xs[2] - gap / 2, '$\\times$', ['Bayes', 'law']); op(g, xs[3] - gap / 2, '\u221d', ['normalize']);
      label(g, '- - -  true state $X_t$', xs[3] + Wp, 592, 36, { align: 'right', color: '#111' });
      kv.innerHTML = '\\(t = ' + F.k + ',\\quad Y_t = ' + F.y.toFixed(2) + '\\)'; if (mjReady()) MathJax.typeset([kv]);
      // posterior over time: columns are pi_t (viridis, scaled per column), dots are the true states
      var q = pen(ch); q.clearRect(0, 0, ch.W, ch.H);
      var L = 120, R = 30, T0 = 70, B = 80, PW = ch.W - L - R, PH = ch.H - T0 - B, cw = PW / FK, Yx = function (x) { return T0 + (1 - (x + 3) / 6) * PH; };
      q.fillStyle = '#10151f'; q.fillRect(L, T0, PW, PH);
      var i0 = FG.findIndex(function (x) { return x >= -3; }), i1 = FG.findIndex(function (x) { return x > 3; }), nr = i1 - i0, off = document.createElement('canvas');
      off.width = FK; off.height = nr; var og = off.getContext('2d'), img = og.createImageData(FK, nr);
      F.hist.forEach(function (col, j) {
        var m = Math.max.apply(null, col.post);
        for (var r = 0; r < nr; r++) {
          var v = col.post[i1 - 1 - r] / m, k = 4 * (r * FK + j), cc = vcol(Math.sqrt(v)).match(/\d+/g).map(Number), a = Math.min(1, 3 * v);
          img.data[k] = cc[0]; img.data[k + 1] = cc[1]; img.data[k + 2] = cc[2]; img.data[k + 3] = Math.round(255 * a);
        }
      });
      og.putImageData(img, 0, 0); q.imageSmoothingEnabled = true; q.drawImage(off, L, T0, PW, PH);
      F.hist.forEach(function (col, j) { q.fillStyle = '#ff5a4e'; q.strokeStyle = '#fff'; q.lineWidth = 2.5; q.beginPath(); q.arc(L + (j + 0.5) * cw, Yx(col.x), 9, 0, 2 * Math.PI); q.fill(); q.stroke(); });
      q.strokeStyle = FRAME; q.lineWidth = 2; q.strokeRect(L, T0, PW, PH);
      q.fillStyle = MUTED; q.font = '38px Helvetica, Arial'; q.textAlign = 'right'; [-3, 0, 3].forEach(function (v) { q.fillText(String(v), L - 14, Yx(v) + 12); });
      label(q, 'time step $t$ (last ' + FK + ')', L + PW / 2, ch.H - 22, 38, { color: MUTED });
      vlabel(q, 'state $x$', 40, T0 + PH / 2, 38, { color: MUTED });
      label(q, 'Posterior $\\pi_t$ over time (color) and the true state $X_t$ (dots)', L + PW / 2, 50, 40, { bold: true, color: BLUE });
    }
    function run() { clearInterval(timer); if (!paused) timer = setInterval(function () { stepF(); draw(); }, 1800); }
    bP.addEventListener('click', function () { paused = !paused; bP.innerHTML = paused ? '&#9654; play' : '&#10074;&#10074; pause'; run(); });
    bS.addEventListener('click', function () { stepF(); draw(); });
    reset(); for (var i = 0; i < FK; i++) stepF();
    return {
      redraw: draw,
      enter: function () { draw(); run(); },
      leave: function () { clearInterval(timer); },
      update: function () { draw(); }
    };
  });

  // --- Hook into reveal.js ---
  if (window.Reveal && Reveal.on) {
    Reveal.on('ready', function () { sync(false); });
    Reveal.on('slidechanged', function () { sync(false); });
    Reveal.on('fragmentshown', function () { sync(true); });
    Reveal.on('fragmenthidden', function () { sync(false); });   // stepping back snaps to the earlier state, no replay
    if (Reveal.isReady && Reveal.isReady()) sync(false);
  }
})();
