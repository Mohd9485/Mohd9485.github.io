/*
 * @author: Mohammad Al-Jarrah
 *
 * Interactive figures for the Prime Video talk (plain JavaScript + Plotly).
 *   - #ot-widget    : exact OT map for the bimodal example Y = X^2/2 + eps W,
 *                     with EnKF and importance sampling for comparison
 *   - #stall-widget : toy bitrate decision from a bimodal throughput forecast
 *   - #clips-widget : toy clip feed on a shared account, the next 10 clips from the mean taste
 *                     vs. from posterior samples (the code calls the 10 clips a 'slate')
 * Everything is computed in the browser; no server or internet is needed.
 */
(function () {
  'use strict';

  // --- Shared helpers ------------------------------------------------------
  var BLUE = '#003C7D', RED = '#CC4054', ORANGE = '#E8892B', GRAY = '#9A9384', ISBLUE = '#2E6DA6';

  function rng(seed) {                       // mulberry32: small seeded PRNG
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function gaussians(n, seed) {              // Box-Muller standard normals
    var u = rng(seed), out = new Float64Array(n);
    for (var i = 0; i < n; i += 2) {
      var r = Math.sqrt(-2 * Math.log(u() + 1e-12)), th = 2 * Math.PI * u();
      out[i] = r * Math.cos(th);
      if (i + 1 < n) out[i + 1] = r * Math.sin(th);
    }
    return out;
  }
  function cumtrapz(f, dx) {                 // normalised cumulative integral (a CDF on the grid)
    var c = new Float64Array(f.length);
    for (var i = 1; i < f.length; i++) c[i] = c[i - 1] + 0.5 * (f[i] + f[i - 1]) * dx;
    var tot = c[c.length - 1];
    for (i = 0; i < c.length; i++) c[i] /= tot;
    return c;
  }
  function invcdf(cdf, grid, u) {            // inverse of a monotone grid CDF, linear interpolation
    var lo = 0, hi = cdf.length - 1;
    if (u <= cdf[0]) return grid[0];
    if (u >= cdf[hi]) return grid[hi];
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (cdf[mid] <= u) lo = mid; else hi = mid; }
    var w = (u - cdf[lo]) / Math.max(cdf[hi] - cdf[lo], 1e-300);
    return grid[lo] + w * (grid[hi] - grid[lo]);
  }
  function interp(xs, ys, x) {               // linear interpolation on a uniform grid
    var dx = xs[1] - xs[0], k = Math.floor((x - xs[0]) / dx);
    if (k < 0) return ys[0];
    if (k >= xs.length - 1) return ys[ys.length - 1];
    var w = (x - xs[k]) / dx;
    return ys[k] + w * (ys[k + 1] - ys[k]);
  }
  function histogram(vals, weights, lo, hi, nb) {   // (weighted) density histogram
    var h = new Float64Array(nb), w = (hi - lo) / nb, tot = 0;
    for (var i = 0; i < vals.length; i++) {
      var k = Math.floor((vals[i] - lo) / w);
      if (k >= 0 && k < nb) { var wi = weights ? weights[i] : 1; h[k] += wi; tot += wi; }
    }
    var centers = [];
    for (k = 0; k < nb; k++) { h[k] /= (tot * w); centers.push(lo + (k + 0.5) * w); }
    return { x: centers, y: Array.from(h), width: w };
  }
  var PLOT_CFG = { staticPlot: true, displayModeBar: false };
  var FONT = { family: 'Helvetica Neue, Helvetica, Arial, sans-serif', size: 14, color: '#1a1a1a' };

  // --- Widget 1: exact OT map for the bimodal example -----------------------
  function otWidget(el) {
    el.innerHTML =
      '<div class="plots"><div class="pw"><div class="ptl">transport map \\(T(\\cdot, y)\\)</div><div id="otw-map"></div></div>' +
      '<div class="pw"><div class="ptl">posterior \\(P_{X|Y=y}\\)</div><div id="otw-post"></div></div></div>' +
      '<div class="note" id="otw-note"></div>' +
      '<div class="wctrl">' +
      '<span><label>observation \\(y\\)</label> <input type="range" id="otw-y" min="0.2" max="3" step="0.05" value="1"> <span class="readout" id="otw-yv"></span></span>' +
      '<span><label>noise \\(\\sigma\\)</label> <input type="range" id="otw-e" min="-1.4" max="0" step="0.02" value="-0.4"> <span class="readout" id="otw-ev"></span></span>' +
      '<span><label><input type="checkbox" id="otw-enkf" checked> EnKF</label> &nbsp; <label><input type="checkbox" id="otw-is" checked> importance sampling</label></span>' +
      '</div>';

    var M = 801, lo = -4, hi = 4, dx = (hi - lo) / (M - 1);
    var grid = new Float64Array(M), prior = new Float64Array(M);
    for (var j = 0; j < M; j++) { grid[j] = lo + j * dx; prior[j] = Math.exp(-0.5 * grid[j] * grid[j]) / Math.sqrt(2 * Math.PI); }
    var Pcdf = cumtrapz(prior, dx);
    var N = 500, X = gaussians(N, 7), W = gaussians(N, 11);   // fixed particles, so the picture moves smoothly

    function update() {
      var y = +document.getElementById('otw-y').value;
      var eps = Math.pow(10, +document.getElementById('otw-e').value);
      document.getElementById('otw-yv').textContent = y.toFixed(2);
      document.getElementById('otw-ev').textContent = eps.toFixed(3);

      // exact posterior on the grid and the 1-D OT map T = Q^{-1} o P
      var post = new Float64Array(M), Tg = new Float64Array(M);
      for (j = 0; j < M; j++) {
        var r = y - 0.5 * grid[j] * grid[j];
        post[j] = prior[j] * Math.exp(-0.5 * r * r / (eps * eps));
      }
      var Qcdf = cumtrapz(post, dx), Z = 0;
      for (j = 0; j < M; j++) Z += post[j] * dx;
      for (j = 0; j < M; j++) { post[j] /= Z; Tg[j] = invcdf(Qcdf, grid, Pcdf[j]); }

      // OT: push the prior particles through the map
      var Xot = new Float64Array(N);
      for (var i = 0; i < N; i++) Xot[i] = interp(grid, Tg, X[i]);

      // EnKF: X + K (y - Y), with K from the sample covariance
      var mx = 0, my = 0, Y = new Float64Array(N);
      for (i = 0; i < N; i++) { Y[i] = 0.5 * X[i] * X[i] + eps * W[i]; mx += X[i]; my += Y[i]; }
      mx /= N; my /= N;
      var cxy = 0, cyy = 0;
      for (i = 0; i < N; i++) { cxy += (X[i] - mx) * (Y[i] - my); cyy += (Y[i] - my) * (Y[i] - my); }
      var K = cxy / cyy, ma = 0, va = 0, Xa = new Float64Array(N);
      for (i = 0; i < N; i++) { Xa[i] = X[i] + K * (y - Y[i]); ma += Xa[i]; }
      ma /= N;
      for (i = 0; i < N; i++) va += (Xa[i] - ma) * (Xa[i] - ma);
      va /= (N - 1);
      var enkf = [];
      for (j = 0; j < M; j += 4) enkf.push(Math.exp(-0.5 * (grid[j] - ma) * (grid[j] - ma) / va) / Math.sqrt(2 * Math.PI * va));

      // importance sampling: likelihood weights and effective sample size
      var w = new Float64Array(N), ws = 0, w2 = 0;
      for (i = 0; i < N; i++) { var rr = y - 0.5 * X[i] * X[i]; w[i] = Math.exp(-0.5 * rr * rr / (eps * eps)); ws += w[i]; }
      for (i = 0; i < N; i++) { w[i] /= ws; w2 += w[i] * w[i]; }
      var ess = 1 / w2;

      var gx = Array.from(grid).filter(function (_, k) { return k % 4 === 0; });
      var hOT = histogram(Xot, null, lo, hi, 80), hIS = histogram(X, w, lo, hi, 80);
      var showE = document.getElementById('otw-enkf').checked, showI = document.getElementById('otw-is').checked;

      var mapTraces = [
        { x: [lo, hi], y: [lo, hi], mode: 'lines', line: { color: GRAY, dash: 'dash', width: 1.5 }, name: 'identity' },
        { x: gx, y: Array.from(Tg).filter(function (_, k) { return k % 4 === 0; }), mode: 'lines', line: { color: RED, width: 3 }, name: '$T(x, y)$' }
      ];
      var postTraces = [
        { x: gx, y: Array.from(prior).filter(function (_, k) { return k % 4 === 0; }), mode: 'lines', line: { color: GRAY, dash: 'dot', width: 1.5 }, name: 'prior' },
        { x: hOT.x, y: hOT.y, type: 'bar', width: hOT.width, marker: { color: RED, opacity: 0.45 }, name: '$T(X^i, y)$' },
        { x: gx, y: Array.from(post).filter(function (_, k) { return k % 4 === 0; }), mode: 'lines', line: { color: '#111', width: 2 }, name: 'exact posterior' }
      ];
      if (showE) postTraces.push({ x: gx, y: enkf, mode: 'lines', line: { color: ORANGE, width: 2.5 }, name: 'EnKF' });
      if (showI) postTraces.push({ x: hIS.x, y: hIS.y, mode: 'lines', line: { color: ISBLUE, width: 2, shape: 'hvh' }, name: 'importance sampling' });

      var base = { width: 520, height: 330, margin: { l: 50, r: 10, t: 8, b: 40 }, font: FONT,
        paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'white' };
      Plotly.react('otw-map', mapTraces, Object.assign({}, base, {
        showlegend: false,
        xaxis: { range: [lo, hi], title: { text: '$x$' } }, yaxis: { range: [lo, hi], title: { text: '$T(x, y)$' } } }), PLOT_CFG);
      Plotly.react('otw-post', postTraces, Object.assign({}, base, { width: 600,
        bargap: 0,
        legend: { x: 1, xanchor: 'right', y: 1, font: { size: 12 }, bgcolor: 'rgba(255,255,255,0.7)' },
        xaxis: { range: [lo, hi], title: { text: '$x$' } }, yaxis: { rangemode: 'tozero' } }), PLOT_CFG);

      document.getElementById('otw-note').innerHTML =
        'importance sampling: effective sample size <b>' + ess.toFixed(0) + '</b> of ' + N +
        ' &nbsp;·&nbsp; EnKF gain \\(K = ' + K.toFixed(2) + '\\) (\\(X\\) and \\(Y\\) are uncorrelated, so EnKF stays near the prior)';
      if (window.MathJax && MathJax.typeset) MathJax.typeset([document.getElementById('otw-note')]);   // math in the note
    }

    el.querySelectorAll('input').forEach(function (inp) {
      inp.addEventListener('input', update);
      inp.addEventListener('change', function () { inp.blur(); });   // give the keyboard back to the slides
    });
    return update;
  }

  // --- Widget 2: why a mean forecast hides the stall risk (toy numbers) -----
  function stallWidget(el) {
    el.innerHTML =
      '<div class="plots"><div id="stw-plot"></div>' +
      '<div class="verdicts"><div class="v" id="stw-mean"></div><div class="v" id="stw-post"></div></div></div>' +
      '<div class="wctrl">' +
      '<span><label>bitrate</label> <input type="range" id="stw-r" min="0.5" max="8" step="0.25" value="4"> <span class="readout" id="stw-rv"></span></span>' +
      '<span><label>buffer</label> <input type="range" id="stw-b" min="1" max="20" step="0.5" value="6"> <span class="readout" id="stw-bv"></span></span>' +
      '</div>';

    var N = 6000, L = 4, z = gaussians(N, 3), u = rng(5), C = new Float64Array(N), meanC = 0;
    for (var i = 0; i < N; i++) {                               // throughput forecast: steady (75%) or a sudden drop (25%)
      C[i] = u() < 0.75 ? 8 + 1.2 * z[i] : 1.8 + 0.6 * z[i];
      C[i] = Math.max(C[i], 0.2);
      meanC += C[i] / N;
    }
    var nb = 60, cmax = 12, bw = cmax / nb;

    function update() {
      var r = +document.getElementById('stw-r').value, B = +document.getElementById('stw-b').value;
      document.getElementById('stw-rv').textContent = r.toFixed(2) + ' Mbps';
      document.getElementById('stw-bv').textContent = B.toFixed(1) + ' s';
      var cstar = r * L / B;                                       // stall if throughput < bitrate * segment / buffer
      var counts = new Array(nb).fill(0), stall = 0;
      for (var i = 0; i < N; i++) {
        var k = Math.floor(C[i] / bw);
        if (k >= 0 && k < nb) counts[k]++;
        if (C[i] < cstar) stall++;
      }
      var xs = [], ys = [], cols = [];
      for (var k = 0; k < nb; k++) {
        xs.push((k + 0.5) * bw); ys.push(counts[k] / (N * bw));
        cols.push((k + 0.5) * bw < cstar ? RED : '#8FA9D3');
      }
      var p = stall / N, tMean = r * L / meanC;
      var ymax = Math.max.apply(null, ys) * 1.15;
      Plotly.react('stw-plot', [
        { x: xs, y: ys, type: 'bar', width: bw, marker: { color: cols }, name: 'posterior samples' }
      ], {
        width: 700, height: 330, margin: { l: 50, r: 10, t: 36, b: 44 }, font: FONT, bargap: 0, showlegend: false,
        paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'white',
        title: { text: 'forecast of the throughput over the next segment', font: { size: 15, color: BLUE } },
        xaxis: { range: [0, cmax], title: { text: 'throughput (Mbps)' } }, yaxis: { range: [0, ymax], showticklabels: false },
        shapes: [
          { type: 'line', x0: cstar, x1: cstar, y0: 0, y1: ymax, line: { color: RED, width: 2.5, dash: 'dash' } },
          { type: 'line', x0: meanC, x1: meanC, y0: 0, y1: ymax, line: { color: '#111', width: 2, dash: 'dot' } }
        ],
        annotations: [
          { x: cstar, y: ymax * 0.97, text: 'stall below ' + cstar.toFixed(1), showarrow: false, xanchor: 'left', xshift: 4, font: { color: RED, size: 13 } },
          { x: meanC, y: ymax * 0.85, text: 'mean ' + meanC.toFixed(1), showarrow: false, xanchor: 'left', xshift: 4, font: { size: 13 } }
        ]
      }, PLOT_CFG);
      var safe = tMean < B;
      document.getElementById('stw-mean').innerHTML = '<b>Mean forecast</b><br>next segment in ' + tMean.toFixed(1) +
        ' s vs. buffer ' + B.toFixed(1) + ' s<br><span class="' + (safe ? 'ok' : 'bad') + '">' + (safe ? 'looks safe' : 'stall') + '</span>';
      document.getElementById('stw-post').innerHTML = '<b>Posterior samples</b><br>P(stall) = <span class="' +
        (p > 0.05 ? 'bad' : 'ok') + '">' + (100 * p).toFixed(0) + '%</span>';
    }

    el.querySelectorAll('input').forEach(function (inp) {
      inp.addEventListener('input', update);
      inp.addEventListener('change', function () { inp.blur(); });
    });
    return update;
  }

  // --- Widget 3: a clip feed on a shared account, mean taste vs. posterior samples (toy) ---
  function clipsWidget(el) {
    el.innerHTML =
      '<div class="plots"><div id="clw-plot"></div></div>' +
      '<div class="wctrl">' +
      '<span><label style="color:#1a1a1a;font-weight:400;font-size:1.15em;">\\(\\mathbb P(\\text{child})\\)</label> <input type="range" id="clw-p" min="0" max="1" step="0.01" value="0.5"> <span class="readout" id="clw-pv"></span></span>' +
      '<span class="evts"><button data-lc="0.8" data-lp="0.3">&#9654; cartoon, watched to the end</button>' +
      '<button data-lc="0.9" data-lp="0.45">&#9197; thriller, skipped</button>' +
      '<button data-lc="0.05" data-lp="0.5">&#128077; thriller, liked</button>' +
      '<button data-reset="1">reset</button></span>' +
      '</div>';

    // --- Toy catalog: 1,000 clips in a 2-D taste space (x: kids to adult, y: comedy to thriller) ---
    var CL = [                                                     // cluster center, spread, number of clips, label and its position
      { c: [0.18, 0.22], s: 0.07, n: 260, name: 'kids comedy', lab: [0.15, 0.03] },
      { c: [0.30, 0.47], s: 0.06, n: 140, name: 'kids adventure', lab: [0.27, 0.64] },
      { c: [0.50, 0.52], s: 0.07, n: 180, name: 'teen drama', lab: [0.52, 0.33] },
      { c: [0.79, 0.27], s: 0.07, n: 160, name: 'adult comedy', lab: [0.80, 0.06] },
      { c: [0.80, 0.79], s: 0.07, n: 260, name: 'adult thriller', lab: [0.80, 0.98] }
    ];
    var g = gaussians(4000, 11), k = 0, cx = [], cy = [];
    CL.forEach(function (cl) {
      for (var i = 0; i < cl.n; i++, k++) {
        cx.push(Math.min(0.98, Math.max(0.02, cl.c[0] + cl.s * g[2 * k])));
        cy.push(Math.min(0.98, Math.max(0.02, cl.c[1] + cl.s * g[2 * k + 1])));
      }
    });
    var MC = [0.20, 0.28], MP = [0.79, 0.74], SV = 0.06;           // taste of the child and of the parent, and its spread
    function draws(m, n, seed) {                                   // n taste vectors around m
      var z = gaussians(2 * n, seed), out = [];
      for (var i = 0; i < n; i++) out.push([m[0] + SV * z[2 * i], m[1] + SV * z[2 * i + 1]]);
      return out;
    }
    var sampC = draws(MC, 200, 21), sampP = draws(MP, 200, 22);    // posterior samples shown on the plot (and used for the slate)

    function nearest(pts) {                                        // each point picks its nearest clip not yet in the slate
      var used = {}, out = [];
      pts.forEach(function (p) {
        var best = -1, bd = 1e9;
        for (var j = 0; j < cx.length; j++) {
          if (used[j]) continue;
          var d = (cx[j] - p[0]) * (cx[j] - p[0]) + (cy[j] - p[1]) * (cy[j] - p[1]);
          if (d < bd) { bd = d; best = j; }
        }
        used[best] = true; out.push(best);
      });
      return out;
    }
    function axisArrows() {                                        // axis labels as 'kids <arrow> adult' and 'comedy <arrow> thriller'
      var PW = 1100, PH = 464;                                      // plot area in px (figure size minus margins)
      var H = 24, V = 24;                                           // half length of the horizontal and vertical arrows (px), about one word
      var F = { size: 15, color: '#1a1a1a' };                       // label font
      var arr = { text: '', showarrow: true, arrowside: 'end+start', arrowhead: 2, arrowsize: 1.2, arrowwidth: 1.8,
                  arrowcolor: '#55504a', xref: 'paper', yref: 'paper', axref: 'pixel', ayref: 'pixel' };
      var xr = -0.065, yc = -0.04;                                  // y of the bottom label row, x of the left label column (paper)
      return [
        Object.assign({}, arr, { x: 0.5 + H / PW, y: xr, ax: -2 * H, ay: 0 }),      // head at the right, tail 2H px to the left
        Object.assign({}, arr, { x: yc, y: 0.5 + V / PH, ax: 0, ay: 2 * V }),       // head at the top, tail 2V px below
        { xref: 'paper', yref: 'paper', x: 0.5 - H / PW - 0.01, y: xr, text: 'kids', showarrow: false, xanchor: 'right', yshift: -11, font: F },
        { xref: 'paper', yref: 'paper', x: 0.5 + H / PW + 0.01, y: xr, text: 'adult', showarrow: false, xanchor: 'left', yshift: -11, font: F },
        { xref: 'paper', yref: 'paper', x: yc, y: 0.5 - V / PH - 0.02, text: 'comedy', showarrow: false, textangle: -90, yanchor: 'top', xshift: -12, font: F },
        { xref: 'paper', yref: 'paper', x: yc, y: 0.5 + V / PH + 0.02, text: 'thriller', showarrow: false, textangle: -90, yanchor: 'bottom', xshift: -12, font: F }
      ];
    }

    var slider = document.getElementById('clw-p');
    function update() {
      var w = +slider.value;                                       // posterior weight of the child
      document.getElementById('clw-pv').textContent = w.toFixed(2);
      var m = [w * MC[0] + (1 - w) * MP[0], w * MC[1] + (1 - w) * MP[1]];   // mean taste
      var meanSlate = nearest(Array(10).fill(m));
      var nc = Math.round(10 * w), pts = sampC.slice(0, nc).concat(sampP.slice(0, 10 - nc));
      var postSlate = nearest(pts);                                // one clip per posterior sample (Thompson-style)
      var ns = Math.round(200 * w), show = sampC.slice(0, ns).concat(sampP.slice(0, 200 - ns));
      function sc(sl) { return { x: sl.map(function (j) { return cx[j]; }), y: sl.map(function (j) { return cy[j]; }) }; }
      var a = sc(meanSlate), b = sc(postSlate);
      Plotly.react('clw-plot', [
        { x: cx, y: cy, mode: 'markers', type: 'scatter', marker: { size: 4, color: '#CBD1DA' }, name: '1,000 clips' },
        { x: show.map(function (p) { return p[0]; }), y: show.map(function (p) { return p[1]; }), mode: 'markers', type: 'scatter',
          marker: { size: 5, symbol: 'x-thin', line: { width: 1.2, color: GRAY } }, name: 'posterior samples' },
        { x: a.x, y: a.y, mode: 'markers', type: 'scatter', marker: { size: 11, color: 'rgba(0,0,0,0)', line: { width: 2.2, color: RED } }, name: '10 clips from the mean' },
        { x: b.x, y: b.y, mode: 'markers', type: 'scatter', marker: { size: 11, color: ISBLUE, line: { width: 1, color: 'white' } }, name: '10 clips from samples' },
        { x: [m[0]], y: [m[1]], mode: 'markers', type: 'scatter', marker: { size: 18, symbol: 'x', color: '#7B3FA0', line: { width: 1, color: 'white' } }, name: 'mean taste' }   // purple, so it stays visible on top of the red circles
      ], {
        width: 1180, height: 540, margin: { l: 70, r: 10, t: 36, b: 40 }, font: FONT,
        paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'white',
        legend: { orientation: 'h', x: 0.5, xanchor: 'center', y: 1.13, font: { size: 12 } },
        xaxis: { range: [0, 1], showticklabels: false, zeroline: false, showgrid: false },
        yaxis: { range: [0, 1.04], showticklabels: false, zeroline: false, showgrid: false },
        annotations: CL.map(function (cl) {
          return { x: cl.lab[0], y: cl.lab[1], text: cl.name, showarrow: false, font: { size: 12, color: '#6b7280' } };
        }).concat(axisArrows())
      }, PLOT_CFG);
    }

    slider.addEventListener('input', update);
    slider.addEventListener('change', function () { slider.blur(); });
    el.querySelectorAll('button').forEach(function (bt) {          // a new event in the feed: Bayes' update of P(child)
      bt.addEventListener('click', function () {
        var w = +slider.value;
        if (bt.dataset.reset) w = 0.5;
        else {
          var lc = +bt.dataset.lc, lp = +bt.dataset.lp;
          w = w * lc / (w * lc + (1 - w) * lp);
        }
        slider.value = Math.min(1, Math.max(0, w));
        update(); bt.blur();
      });
    });
    return update;
  }

  // --- Wiring: draw a widget when its slide is shown ------------------------
  var widgets = [];
  [['ot-widget', otWidget], ['stall-widget', stallWidget], ['clips-widget', clipsWidget]].forEach(function (p) {
    var el = document.getElementById(p[0]);
    if (el && window.Plotly) widgets.push({ el: el, update: p[1](el) });
  });
  var mjWait = setInterval(function () {                         // typeset the \( \) math in the controls once MathJax 3 is loaded
    if (!(window.MathJax && MathJax.typeset && MathJax.startup)) return;
    clearInterval(mjWait);
    MathJax.startup.promise.then(function () { widgets.forEach(function (w) { MathJax.typeset([w.el]); }); drawVisible(); });
  }, 100);
  function drawVisible() {
    widgets.forEach(function (w) {
      var slide = w.el.closest('section');
      if (!slide || slide.classList.contains('present') || window.location.search.match(/print-pdf/)) w.update();
    });
  }
  if (window.Reveal && Reveal.on) {
    Reveal.on('ready', drawVisible);
    Reveal.on('slidechanged', drawVisible);
    if (Reveal.isReady && Reveal.isReady()) drawVisible();
  }
})();
