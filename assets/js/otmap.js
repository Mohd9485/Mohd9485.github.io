/* Figure 1 on the home page: the optimal transport map from a Gaussian prior to a bimodal posterior.
   An illustrative example from Mohammad's talks, not a reproduction of paper results:
   X ~ N(0, 1), Y = X^2/2 + sigma W with W ~ N(0, 1), and the observation y* = 1.
   The labels name it y* rather than 1: prior P_X, posterior P_{X|Y=y*}, map T(., y*) (Mohammad, 2026-12-11).
   In one dimension the optimal transport map is monotone: T(x, y) = F^{-1}(Phi(x)), where Phi is
   the prior CDF and F the posterior CDF, computed on a grid of 1601 points on [-4, 4].
   Colors come from the site theme (the om-* classes in assets/theme/manuscript.scss).
   The static fallback, assets/img/otmap-static.svg, is drawn by scripts/otmap_static.py with the same math. */
(function () {
  'use strict';

  var G = 1601, LO = -4, DX = 8 / (G - 1);
  var XS = new Float64Array(G);
  for (var i = 0; i < G; i++) XS[i] = LO + i * DX;

  var SIGMA0 = 0.1;                       // starting noise level
  var SWEEP_MIN = 0.08, PERIOD = 14;      // animation: sigma sweeps 0.08 -> 1 -> 0.08 (log scale) every 14 s
  var SLIDER_MIN = 0.05, SLIDER_RATIO = 20; // slider v in [0, 1000]: sigma = 0.05 * 20^(v / 1000)

  function r(v) { return Math.round(v * 10) / 10; }
  function I(s) { return '<tspan class="om-i">' + s + '</tspan>'; }   // math italic inside SVG text
  function PSUB(s) {                                                   // bold P with a subscript, ending a label
    return '<tspan class="om-b">P</tspan><tspan class="om-sub" dy="5">' + s + '</tspan>';
  }
  function sx(x) { return 132 + 50 * (x + 3); }   // prior axis (bottom), x in [-3, 3]
  function sy(t) { return 314 - 50 * (t + 3); }   // posterior axis (left), t in [-3, 3]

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

  // The prior is fixed: its curve, and 12 samples at the quantiles (i + 0.5) / 12.
  var PRIOR = '';
  for (var k = 0; k <= 120; k++) {
    var xp = -3 + k * 0.05;
    PRIOR += (k ? 'L' : 'M') + r(sx(xp)) + ' ' + r(328 + 72 * Math.exp(-xp * xp / 2));
  }
  var PRIOR_FILL = 'M132 328L' + PRIOR.slice(1) + 'L432 328Z';
  var Q = [];
  for (var j = 0; j < 12; j++) Q.push(ninv((j + 0.5) / 12));
  var PRIOR_DOTS = Q.map(function (q) { return dot(sx(q), 328, 3); }).join('');

  // Posterior density, its CDF on the grid, the map T, and the SVG paths that depend on sigma.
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
    var post = '';
    for (n = 0; n < G; n += 4) {
      var t = XS[n];
      if (t < -3.001 || t > 3.001) continue;
      post += (post ? 'L' : 'M') + r(118 - 100 * p[n] / pmax) + ' ' + r(sy(t));
    }
    var map = '';
    for (n = 0; n < 240; n++) {
      var xm = -3 + n * 6 / 239;
      map += (n ? 'L' : 'M') + r(sx(xm)) + ' ' + r(sy(Math.min(Math.max(T(xm), -3.3), 3.3)));
    }
    var guides = '', mapDots = '', postDots = '';
    Q.forEach(function (q) {
      var xx = sx(q), yy = sy(T(q));
      guides += 'M' + r(xx) + ' 328V' + r(yy) + 'H118';
      mapDots += dot(xx, yy, 3.6);
      postDots += dot(118, yy, 3);
    });
    memoKey = key;
    memo = { post: post, postFill: 'M118 314L' + post.slice(1) + 'L118 14Z', map: map, guides: guides, mapDots: mapDots, postDots: postDots };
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

  var LABEL = 'An optimal transport map T(·, y*) carries samples of the Gaussian prior, P sub X, drawn along the bottom, ' +
    'to the bimodal posterior, P sub X given Y equals y*, drawn along the left side. As the noise sigma shrinks, ' +
    'the map steepens into a jump between the two modes.';
  var SVG =
    '<svg class="otmap-svg" viewBox="0 0 460 420" role="img" aria-label="' + LABEL + '">' +
    '<path class="om-id" d="M132 314L432 14"/>' +
    '<path class="om-guides" data-p="guides"/>' +
    '<path class="om-prior-fill" d="' + PRIOR_FILL + '"/>' +
    '<path class="om-prior" d="' + PRIOR + '"/>' +
    '<path class="om-post-fill" data-p="postFill"/>' +
    '<path class="om-post" data-p="post"/>' +
    '<path class="om-axes" d="M132 328H432M118 14V314"/>' +
    '<path class="om-map" data-p="map"/>' +
    '<path class="om-prior-dots" d="' + PRIOR_DOTS + '"/>' +
    '<path class="om-post-dots" data-p="postDots"/>' +
    '<path class="om-map-dots" data-p="mapDots"/>' +
    '<text class="om-label om-acc om-t" x="218" y="46">' + I('T') + '(·, ' + I('y') + '*)</text>' +
    '<text class="om-label om-acc" x="18" y="30">posterior</text>' +
    '<text class="om-label om-acc om-m" x="18" y="52">' + PSUB(I('X') + '|' + I('Y') + '=' + I('y') + '*') + '</text>' +
    '<text class="om-label om-mut" x="432" y="383" text-anchor="end">prior</text>' +
    '<text class="om-label om-mut om-m" x="432" y="404" text-anchor="end">' + PSUB(I('X')) + '</text>' +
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
    ['post', 'postFill', 'map', 'guides', 'mapDots', 'postDots'].forEach(function (name) {
      el[name] = stage.querySelector('[data-p="' + name + '"]');
    });
    var btn = controls.querySelector('button');
    var input = controls.querySelector('input');
    var output = controls.querySelector('output');

    var reduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var playing = false, visible = true, sigma = SIGMA0, clock = phaseOf(SIGMA0), prev = 0, acc = 0, raf = 0;

    function draw() {
      var P = paths(sigma);
      for (var name in el) el[name].setAttribute('d', P[name]);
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
