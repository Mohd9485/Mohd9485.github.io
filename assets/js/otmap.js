/* Figure 1 on the home page: conditioning with an optimal transport map, next to SIR.
   An illustrative example from Mohammad's talks, not a reproduction of paper results:
   X ~ N(0, 1), Y = X^2/2 + sigma W with W ~ N(0, 1), and the observation y* = 1.
   Top left: samples of the joint P_{X,Y} and its slice at y*, the posterior P_{X|Y=y*}.
   Top right: the map T(., y*) from the prior P_X to that slice; the two panels share the vertical axis.
   Bottom: the same 20 prior samples, moved by T (OT) or weighted by the likelihood and resampled (SIR).
   With 20 particles, SIR ends in a single mode in about 78% of random draws at sigma = 0.04 and 91% at 0.02
   (300 seeds); the fixed draw shown is one of those.
   In one dimension the optimal transport map is monotone: T(x, y) = F^{-1}(Phi(x)), where Phi is
   the prior CDF and F the posterior CDF, computed on a grid of 1601 points on [-4, 4]. The map is
   exact here; the papers learn it from samples.
   Colors come from the site theme (the om-* classes in assets/theme/manuscript.scss).
   The static fallback, assets/img/otmap-static.svg, is drawn by scripts/otmap_static.py with the same math. */
(function () {
  'use strict';

  var G = 1601, LO = -4, DX = 8 / (G - 1);
  var XS = new Float64Array(G);
  for (var i = 0; i < G; i++) XS[i] = LO + i * DX;

  var SIGMA0 = 0.04;                      // starting noise level
  var SWEEP_MIN = 0.03, PERIOD = 14;      // animation: sigma sweeps 0.03 -> 1 -> 0.03 (log scale) every 14 s
  var SLIDER_MIN = 0.02, SLIDER_RATIO = 50; // slider v in [0, 1000]: sigma = 0.02 * 50^(v / 1000)

  function r(v) { return Math.round(v * 10) / 10; }
  function I(s) { return '<tspan class="om-i">' + s + '</tspan>'; }   // math italic inside SVG text
  function PSUB(s) {                                                   // bold P with a subscript, ending a label
    return '<tspan class="om-b">P</tspan><tspan class="om-sub" dy="5">' + s + '</tspan>';
  }
  function jx(y) { return 26 + 30 * (y + 1.5); }  // joint panel, y in [-1.5, 5]
  function sx(x) { return 264 + 31 * (x + 3); }   // map panel, prior axis, x in [-3, 3]
  function sy(t) { return 214 - 31 * (t + 3); }   // both top panels, x in [-3, 3]
  function hx(o, x) { return o + 32 * (x + 3); }  // bottom panels, x in [-3, 3], left edge at o

  // Standard normal CDF (Abramowitz and Stegun 7.1.26) and its inverse by bisection.
  function ncdf(x) {
    var t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
    var e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x / 2);
    return x >= 0 ? 0.5 * (1 + e) : 0.5 * (1 - e);
  }
  function ninv(p) {
    var a = -8, b = 8;
    for (var k = 0; k < 64; k++) { var m = 0.5 * (a + b); if (ncdf(m) < p) a = m; else b = m; }
    return 0.5 * (a + b);
  }
  function dot(cx, cy, rad) {
    return 'M' + r(cx - rad) + ' ' + r(cy) + 'a' + rad + ' ' + rad + ' 0 1 0 ' + (2 * rad) + ' 0a' + rad + ' ' + rad + ' 0 1 0 ' + (-2 * rad) + ' 0Z';
  }

  // Fixed random numbers (mulberry32; seed 1 for the joint, 2 for the particles), so that only sigma changes the picture.
  var seed = 1;
  function rand() {
    seed = (seed + 0x6D2B79F5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  var NJ = 260, N = 20, JX = [], JW = [], PX = [];
  for (var s = 0; s < NJ; s++) { JX.push(ninv(rand())); JW.push(ninv(rand())); }
  seed = 2;
  for (s = 0; s < N; s++) PX.push(ninv(rand()));
  var U0 = rand();                                  // offset of the systematic resampling
  var BINS = 12, BW = 0.5,  HB = 398, HH = 84;      // histograms: 12 bins on [-3, 3], base line and height
  var OA = 26, OB = 258;                            // left edges of the OT and SIR panels

  // The prior is fixed: its curve, and 10 samples at the quantiles (i + 0.5) / 10.
  var PRIOR = '';
  for (var k = 0; k <= 120; k++) {
    var xp = -3 + k * 0.05;
    PRIOR += (k ? 'L' : 'M') + r(sx(xp)) + ' ' + r(224 + 32 * Math.exp(-xp * xp / 2));
  }
  var PRIOR_FILL = 'M264 224L' + PRIOR.slice(1) + 'L450 224Z';
  var Q = [];
  for (var j = 0; j < 10; j++) Q.push(ninv((j + 0.5) / 10));
  var PRIOR_DOTS = Q.map(function (q) { return dot(sx(q), 224, 2.6); }).join('');

  function binOf(x) { return Math.min(BINS - 1, Math.max(0, Math.floor((x + 3) / BW))); }
  var FILL = 0.47;
  // Bars from bin masses; unit is the mass drawn at FILL of the panel height.
  function bars(o, mass, unit) {
    var d = '';
    for (var b = 0; b < BINS; b++) {
      if (mass[b] <= 0) continue;
      var h = HH * Math.min(1, FILL * mass[b] / unit);
      d += 'M' + r(o + 16 * b + 0.5) + ' ' + HB + 'v' + r(-h) + 'h15v' + r(h) + 'Z';
    }
    return d;
  }
  function outline(o, mass, unit) {
    var d = 'M' + o + ' ' + HB;
    for (var b = 0; b < BINS; b++) d += 'V' + r(HB - HH * FILL * mass[b] / unit) + 'H' + (o + 16 * (b + 1));
    return d + 'V' + HB;
  }

  // Posterior density, its CDF on the grid, the map T, both particle sets, and the SVG paths that depend on sigma.
  var memoKey = null, memo = null;
  function paths(sig) {
    var key = sig.toFixed(4);
    if (key === memoKey) return memo;
    var lp = new Float64Array(G), m = -Infinity, n;
    for (n = 0; n < G; n++) {
      var x = XS[n], h = 1 - 0.5 * x * x;
      lp[n] = -0.5 * x * x - h * h / (2 * sig * sig);
      if (lp[n] > m) m = lp[n];
    }
    var p = new Float64Array(G), cdf = new Float64Array(G), z = 0, pmax = 0, c = 0;
    for (n = 0; n < G; n++) { p[n] = Math.exp(lp[n] - m); z += p[n]; if (p[n] > pmax) pmax = p[n]; }
    for (n = 0; n < G; n++) { c += p[n] / z; cdf[n] = c; }
    function T(x) {
      var u = Math.min(Math.max(ncdf(x), 1e-12), 1 - 1e-12), a = 0, b = G - 1;
      while (b - a > 1) { var mid = (a + b) >> 1; if (cdf[mid] < u) a = mid; else b = mid; }
      var f = (u - cdf[a]) / Math.max(cdf[b] - cdf[a], 1e-300);
      return XS[a] + Math.min(Math.max(f, 0), 1) * DX;
    }
    var joint = '';
    for (n = 0; n < NJ; n++) {
      var yj = 0.5 * JX[n] * JX[n] + sig * JW[n];
      if (yj > -1.5 && yj < 5 && Math.abs(JX[n]) < 3) joint += dot(jx(yj), sy(JX[n]), 1.5);
    }
    var X0 = jx(1), post = '';
    for (n = 0; n < G; n += 2) {
      var t = XS[n];
      if (t < -3.001 || t > 3.001) continue;
      post += (post ? 'L' : 'M') + r(X0 + 46 * p[n] / pmax) + ' ' + r(sy(t));
    }
    var map = '';
    for (n = 0; n < 240; n++) {
      var xm = -3 + n * 6 / 239;
      map += (n ? 'L' : 'M') + r(sx(xm)) + ' ' + r(sy(Math.min(Math.max(T(xm), -3), 3)));
    }
    var guides = '', mapDots = '', postDots = '';
    Q.forEach(function (q) {
      var xx = sx(q), yy = sy(T(q));
      guides += 'M' + r(xx) + ' 224V' + r(yy) + 'H' + X0;
      mapDots += dot(xx, yy, 3.2);
      postDots += dot(X0, yy, 3);
    });

    // Bottom panels: exact bin masses, the transported particles, and the resampled ones.
    var exact = new Float64Array(BINS), ot = new Float64Array(BINS), sir = new Float64Array(BINS), unit = 0, b;
    for (n = 0; n < G; n++) if (Math.abs(XS[n]) < 3) exact[binOf(XS[n])] += p[n] / z;
    for (b = 0; b < BINS; b++) unit = Math.max(unit, exact[b]);
    var otRug = '', sirRug = '', w = [], sum = 0, best = -Infinity;
    PX.forEach(function (x) {
      var tx = T(x);
      ot[binOf(tx)] += 1 / N;
      otRug += 'M' + r(hx(OA, tx)) + ' 403v9';
      var e = 1 - 0.5 * x * x, l = -e * e / (2 * sig * sig);
      w.push(l);
      if (l > best) best = l;
    });
    w = w.map(function (l) { var v = Math.exp(l - best); sum += v; return v; });
    var distinct = 0, cum = 0, next = 0;
    PX.forEach(function (x, i) {
      cum += w[i] / sum;
      var copies = 0;
      while (next < N && (next + U0) / N <= cum) { copies++; next++; }
      if (!copies) return;
      distinct++;
      sir[binOf(x)] += copies / N;
      sirRug += 'M' + r(hx(OB, x)) + ' 403v9';
    });

    memoKey = key;
    memo = {
      joint: joint, post: post, postFill: 'M' + X0 + ' 214L' + post.slice(1) + 'L' + X0 + ' 28Z', map: map, guides: guides,
      mapDots: mapDots, postDots: postDots, otBars: bars(OA, ot, unit), sirBars: bars(OB, sir, unit),
      otExact: outline(OA, exact, unit), sirExact: outline(OB, exact, unit), otRug: otRug, sirRug: sirRug, distinct: distinct
    };
    return memo;
  }

  function sigAt(ts) {
    var a = Math.log(SWEEP_MIN), u = 0.5 - 0.5 * Math.cos(2 * Math.PI * ts / PERIOD);
    return Math.exp(a - a * u);
  }
  function phaseOf(sig) {
    var a = Math.log(SWEEP_MIN), u = Math.min(Math.max((Math.log(sig) - a) / -a, 0), 1);
    return Math.acos(1 - 2 * u) / (2 * Math.PI) * PERIOD;
  }

  var LABEL = 'Top left: samples of the joint distribution of X and Y, sliced at the observed value y*; the slice is the bimodal ' +
    'posterior, P sub X given Y equals y*. Top right: the optimal transport map T(·, y*) carries samples of the Gaussian prior, ' +
    'P sub X, onto that slice. Bottom: 20 particles from the transport map and 20 from sequential importance resampling (SIR), ' +
    'against the exact posterior. As the noise sigma shrinks, SIR collapses onto a few particles in one mode; the map covers both modes.';
  var XY = I('X') + '|' + I('Y') + '=' + I('y') + '*';
  var SVG =
    '<svg class="otmap-svg" viewBox="0 0 460 436" role="img" aria-label="' + LABEL + '">' +
    '<path class="om-joint" data-p="joint"/>' +
    '<path class="om-guides" data-p="guides"/>' +
    '<path class="om-prior-fill" d="' + PRIOR_FILL + '"/>' +
    '<path class="om-prior" d="' + PRIOR + '"/>' +
    '<path class="om-post-fill" data-p="postFill"/>' +
    '<path class="om-post" data-p="post"/>' +
    '<path class="om-slice" d="M101 28V214"/>' +
    '<path class="om-axes" d="M26 28V214H221M264 28V214M264 224H450"/>' +
    '<path class="om-map" data-p="map"/>' +
    '<path class="om-prior-dots" d="' + PRIOR_DOTS + '"/>' +
    '<path class="om-post-dots" data-p="postDots"/>' +
    '<path class="om-map-dots" data-p="mapDots"/>' +
    '<text class="om-label om-mut" x="26" y="16">joint ' + PSUB(I('X') + ',' + I('Y')) + '</text>' +
    '<text class="om-label om-acc" x="264" y="16">map ' + I('T') + '(·, ' + I('y') + '*)</text>' +
    '<text class="om-label om-mut" x="8" y="126">' + I('X') + '</text>' +
    '<text class="om-label om-mut" x="221" y="231" text-anchor="end">' + I('Y') + '</text>' +
    '<text class="om-label om-acc" x="101" y="231" text-anchor="middle">' + I('y') + '*</text>' +
    '<text class="om-label om-acc om-m om-halo" x="153" y="125">' + PSUB(XY) + '</text>' +   // halo first, then the label
    '<text class="om-label om-acc om-m" x="153" y="125">' + PSUB(XY) + '</text>' +
    '<text class="om-label om-mut" x="450" y="252" text-anchor="end">prior ' + PSUB(I('X')) + '</text>' +
    '<text class="om-label om-acc" x="26" y="298"><tspan class="om-b">OT</tspan>: move samples</text>' +
    '<text class="om-label om-sir" x="258" y="298"><tspan class="om-b">SIR</tspan>: reweight samples</text>' +
    '<path class="om-ot-bars" data-p="otBars"/><path class="om-sir-bars" data-p="sirBars"/>' +
    '<path class="om-exact" data-p="otExact"/><path class="om-exact" data-p="sirExact"/>' +
    '<path class="om-axes" d="M26 398H218M258 398H450"/>' +
    '<path class="om-ot-rug" data-p="otRug"/><path class="om-sir-rug" data-p="sirRug"/>' +
    '<text class="om-label om-mut om-n" x="26" y="430">20 distinct particles</text>' +
    '<text class="om-label om-mut om-n" x="258" y="430" data-n="distinct"></text>' +
    '</svg>';
  var PAUSE = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" fill="currentColor"/><rect x="9.5" y="2" width="3.5" height="12" fill="currentColor"/></svg>';
  var PLAY = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>';
  var count = 0;

  function build(root) {
    var stage = root.querySelector('.otmap-stage');
    var controls = root.querySelector('.otmap-controls');
    if (!stage || !controls) return;
    var id = 'otmap-sigma-' + (++count);
    stage.innerHTML = SVG;
    controls.innerHTML =
      '<button type="button" class="otmap-play"></button>' +
      '<div class="otmap-slider"><label for="' + id + '">noise <i>σ</i></label>' +
      '<input id="' + id + '" type="range" min="0" max="1000" step="1">' +
      '<output for="' + id + '"></output></div>';
    var el = {};
    Array.prototype.forEach.call(stage.querySelectorAll('[data-p]'), function (node) {
      el[node.getAttribute('data-p')] = node;
    });
    var tally = stage.querySelector('[data-n="distinct"]');
    var btn = controls.querySelector('button');
    var input = controls.querySelector('input');
    var output = controls.querySelector('output');

    var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var playing = false, visible = true, sigma = SIGMA0, clock = phaseOf(SIGMA0), prev = 0, acc = 0, raf = 0;

    function draw() {
      var P = paths(sigma);
      for (var name in el) el[name].setAttribute('d', P[name]);
      tally.textContent = P.distinct + ' distinct particle' + (P.distinct === 1 ? '' : 's');
      var s = sigma.toFixed(2);
      input.value = String(Math.round(1000 * Math.log(sigma / SLIDER_MIN) / Math.log(SLIDER_RATIO)));
      input.setAttribute('aria-valuetext', 'noise sigma ' + s);
      output.textContent = s;
    }
    function frame(now) {
      raf = 0;
      if (!playing || !visible) return;
      if (prev) {
        var dt = Math.min(now - prev, 100) / 1000;
        clock += dt;
        acc += dt;
        if (acc >= 0.04) { acc = 0; sigma = sigAt(clock); draw(); }
      }
      prev = now;
      raf = requestAnimationFrame(frame);
    }
    function start() { if (!raf && playing && visible) { prev = 0; raf = requestAnimationFrame(frame); } }
    function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; prev = 0; }
    function setPlaying(on) {
      playing = on;
      btn.innerHTML = on ? PAUSE : PLAY;
      btn.setAttribute('aria-label', on ? 'Pause the animation' : 'Play the animation');
      if (on) { clock = phaseOf(sigma); start(); } else { stop(); }
    }

    btn.addEventListener('click', function () { setPlaying(!playing); });
    input.addEventListener('input', function () {
      var v = Number(input.value);
      if (!isFinite(v)) return;
      sigma = SLIDER_MIN * Math.pow(SLIDER_RATIO, v / 1000);
      if (playing) setPlaying(false);
      draw();
    });
    // Keyboard: the slider has 1000 fine steps for dragging; arrows move 25 and Page Up/Down 100.
    input.addEventListener('keydown', function (e) {
      var d = { ArrowRight: 25, ArrowUp: 25, ArrowLeft: -25, ArrowDown: -25, PageUp: 100, PageDown: -100 }[e.key];
      if (!d) return;
      e.preventDefault();
      input.value = String(Math.min(1000, Math.max(0, Number(input.value) + d)));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // Pause while the figure is off screen; respect a reduced-motion preference.
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[entries.length - 1].isIntersecting;
        if (visible) start(); else stop();
      }).observe(root);
    }
    if (reduce && reduce.addEventListener) {
      reduce.addEventListener('change', function (e) { if (e.matches && playing) setPlaying(false); });
    }
    draw();
    setPlaying(!(reduce && reduce.matches));
  }

  function init() { Array.prototype.forEach.call(document.querySelectorAll('[data-otmap]'), build); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
