/*
@author: Mohammad Al-Jarrah

Figures of the note "Conditioning with optimal transport". assets/js/notes.js draws them and explains the format.

    maps          a cloud of particles moves to a target, by an arbitrary map or by the optimal one
    couplings     pairs with fixed marginals, from independent pairs to the optimal map
    potential     the inner problem: the optimal map read off from the potential, one point z at a time
    shuffle       joint samples become independent pairs, and both marginals stay the same
    conditioning  the independent pairs move to the joint distribution, by a block-triangular map or by a general one
    learned       the block-triangular map learned from samples, after several numbers of training steps (a running average
                  of the weights)

The first five figures are computed here, from closed formulas or by quadrature on a grid. The last one evaluates the
networks that train.py saved in data.js.
*/
(globalThis.NoteFigures = globalThis.NoteFigures || []).push(function (nf) {
  'use strict';

  var COLORS = 10;                                                        // number of particle colors (classes nf-c0 to nf-c9)
  var i;

  // --- Helpers: distributions on a grid ---

  // Equally spaced numbers from a to b, both included.
  function grid(a, b, n) {
    var out = [];
    for (var k = 0; k < n; k++) out.push(a + (b - a) * k / (n - 1));
    return out;
  }
  // Density p and distribution function F on the grid x, from an unnormalized density (trapezoid rule).
  function distribution(x, density) {
    var F = [0];
    for (var k = 1; k < x.length; k++) F.push(F[k - 1] + 0.5 * (density[k] + density[k - 1]) * (x[k] - x[k - 1]));
    var mass = F[x.length - 1];
    return { x: x, p: density.map(function (v) { return v / mass; }), F: F.map(function (v) { return v / mass; }) };
  }
  // The increasing map from N(0, 1) to a distribution; in one dimension it is the optimal transport map.
  function increasing(target, x) { return nf.interpolate(nf.ncdf(x), target.F, target.x); }

  // --- Helpers: shapes ---

  function inside(range, v) { return v >= range[0] && v <= range[1]; }
  function ranks(values) {                                                // rank of each value, divided by their number
    var out = [];
    values.map(function (v, k) { return k; }).sort(function (a, b) { return values[a] - values[b]; })
      .forEach(function (k, rank) { out[k] = rank / values.length; });
    return out;
  }

  // --- Figure "maps" ---

  var N_MAPS = 120;                                                       // particles
  var random = nf.random(7);
  var SOURCE = [], TARGETS = { moons: [], ring: [], blobs: [] };
  for (i = 0; i < N_MAPS; i++) SOURCE.push([-1.15 + 0.42 * random.normal(), 0.42 * random.normal()]);
  for (i = 0; i < N_MAPS; i++) {
    var angle = Math.PI * random.uniform(), n1 = 0.05 * random.normal(), n2 = 0.05 * random.normal();
    var side = i % 2 ? 1 : -1, radius = 0.92 + n1;
    TARGETS.moons.push(i % 2 ? [1.55 - 0.85 * Math.cos(angle) + n1, 0.25 - 0.85 * Math.sin(angle) + n2]
                             : [0.85 + 0.85 * Math.cos(angle) + n1, -0.15 + 0.85 * Math.sin(angle) + n2]);
    TARGETS.ring.push([1.25 + radius * Math.cos(2 * angle), radius * Math.sin(2 * angle)]);
    TARGETS.blobs.push([1.25 + 3.6 * n1, 0.72 * side + 3.6 * n2]);
  }

  // Cheapest one-to-one pairing for a square cost matrix (Hungarian algorithm): result[i] is the column of row i.
  function assignment(cost) {
    var n = cost.length;
    var u = new Float64Array(n + 1), v = new Float64Array(n + 1);         // dual variables of the rows and columns
    var match = new Int32Array(n + 1), way = new Int32Array(n + 1);       // row matched to a column; path back
    for (var row = 1; row <= n; row++) {
      var least = new Float64Array(n + 1).fill(Infinity), used = new Uint8Array(n + 1), j0 = 0;
      match[0] = row;
      do {
        used[j0] = 1;
        var i0 = match[j0], delta = Infinity, j1 = 0;
        for (var j = 1; j <= n; j++) if (!used[j]) {
          var reduced = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (reduced < least[j]) { least[j] = reduced; way[j] = j0; }
          if (least[j] < delta) { delta = least[j]; j1 = j; }
        }
        for (j = 0; j <= n; j++) { if (used[j]) { u[match[j]] += delta; v[j] -= delta; } else least[j] -= delta; }
        j0 = j1;
      } while (match[j0] !== 0);
      do { var j2 = way[j0]; match[j0] = match[j2]; j0 = j2; } while (j0);
    }
    var result = [];
    for (j = 1; j <= n; j++) result[match[j] - 1] = j - 1;
    return result;
  }
  function halfSquare(p, q) { return 0.5 * (Math.pow(p[0] - q[0], 2) + Math.pow(p[1] - q[1], 2)); }   // cost c(z, z')

  // Both maps for one target, with their average costs. The target points are in random order, so sending the k-th particle
  // to the k-th target point is an arbitrary map.
  var plans = {};
  function plan(name) {
    if (!plans[name]) {
      var target = TARGETS[name];
      var best = assignment(SOURCE.map(function (p) { return target.map(function (q) { return halfSquare(p, q); }); }));
      var ends = { arbitrary: target, optimal: best.map(function (j) { return target[j]; }) }, cost = {};
      Object.keys(ends).forEach(function (key) {
        cost[key] = SOURCE.reduce(function (sum, p, k) { return sum + halfSquare(p, ends[key][k]); }, 0) / N_MAPS;
      });
      plans[name] = { ends: ends, cost: cost };
    }
    return plans[name];
  }
  var HEIGHT = ranks(SOURCE.map(function (p) { return p[1]; }));          // color of a particle: its height at the start

  nf.add('maps', {
    state: { t: 1, map: 'optimal', target: 'moons' },
    controls: [
      { type: 'play', key: 't', from: 0, to: 1, seconds: 2.6, label: 'Move the particles' },
      { type: 'range', key: 't', name: 'time <i>t</i>', min: 0, max: 1, step: 0.01, show: nf.fixed(2) },
      { type: 'choice', key: 'map', name: 'Map', options: { arbitrary: 'arbitrary', optimal: 'optimal' }, replay: true },
      { type: 'choice', key: 'target', name: 'Target', options: { moons: 'moons', ring: 'ring', blobs: 'two blobs' }, replay: true }
    ],
    draw: function (s, width) {
      var scale = width / 4.95, height = 2.75 * scale;                    // the same scale on both axes
      var X = nf.scale(-2.4, 2.55, 0, width), Y = nf.scale(-1.28, 1.47, height, 0);
      var dot = Math.max(2.5, Math.min(3.9, width / 162));                // radius of a particle
      var ends = plan(s.target).ends[s.map];
      var pixel = function (p) { return [X(p[0]), Y(p[1])]; };
      var groups = grid(0, 1, COLORS).map(function () { return []; });    // particles of each color, where they are now
      SOURCE.forEach(function (p, k) {
        var q = ends[k];
        groups[Math.floor(HEIGHT[k] * COLORS)].push(pixel([(1 - s.t) * p[0] + s.t * q[0], (1 - s.t) * p[1] + s.t * q[1]]));
      });
      return nf.svg(width, height,
        nf.path('ghost', nf.dots(SOURCE.map(pixel), 0.8 * dot) + nf.dots(ends.map(pixel), 0.8 * dot)) +
        nf.path('trace', nf.segments(SOURCE.map(function (p, k) { return pixel(p).concat(pixel(ends[k])); }))) +
        groups.map(function (g, k) { return nf.path('c' + k, nf.dots(g, dot)); }).join('') +
        nf.text(X(-1.15), 18, nf.b('P'), 'nf-mid nf-blue') + nf.text(X(1.25), 18, nf.b('Q'), 'nf-mid nf-accent'),
        [{ mark: 'colors', kind: ['c0', 'c4', 'c9'], name: 'particle (color: its height at the start)' },
          { mark: 'dot', kind: 'ghost', radius: 3.5, name: 'start and end points' }, { mark: 'line', kind: 'trace', name: 'path' }]);
    },
    readout: function (s) {
      var cost = plan(s.target).cost, show = nf.fixed(2);
      return 'Average cost ½‖<i>z</i> − <i>T</i>(<i>z</i>)‖²: ' + show(cost.arbitrary) + ' for the arbitrary map, ' + show(cost.optimal) + ' for the optimal map.';
    }
  });

  // --- A plane with the two marginal densities, for "couplings" and "shuffle" ---

  // o.x, o.y: ranges; o.above, o.beside: marginal densities [[value, height between 0 and 1], ...] with their labels;
  // o.shapes(X, Y): content of the plane; o.legend: items of the legend.
  function planeWithMarginals(width, o) {
    var side = Math.min(74, 0.16 * width), left = 26;                     // room for the marginals, and for the axis label
    var right = width - side - 6, top = side, base = top + Math.max(200, Math.min(340, 0.56 * (right - left)));
    var X = nf.scale(o.x[0], o.x[1], left, right), Y = nf.scale(o.y[0], o.y[1], base, top);
    var above = o.above.map(function (m) { return [X(m[0]), top - 6 - (side - 22) * m[1]]; });
    var beside = o.beside.map(function (m) { return [right + 6 + (side - 10) * m[1], Y(m[0])]; });
    return nf.svg(width, base + 24,
      nf.path('prior-fill', nf.line(above) + 'Z') + nf.path('prior', nf.line(above)) +
      nf.path(o.kind + '-fill', nf.line(beside) + 'Z') + nf.path(o.kind, nf.line(beside)) +
      nf.path('axis', 'M' + left + ' ' + top + 'V' + base + 'H' + right) + o.shapes(X, Y) +
      nf.text(right, base + 18, o.nameX, 'nf-end') + nf.text(6, top + 12, o.nameY) +
      nf.text(left + 4, top - 14, o.nameAbove, 'nf-blue') +
      nf.text(right + 10, top + 12, o.nameBeside, o.kind === 'post' ? 'nf-accent' : 'nf-blue'), o.legend);
  }

  // --- Figures "couplings" and "potential": P = N(0, 1) and a target Q with two peaks, in one dimension ---

  function mixture(z) { return 0.6 * nf.npdf((z + 0.9) / 0.45) / 0.45 + 0.4 * nf.npdf((z - 1.35) / 0.35) / 0.35; }   // density of Q
  var Q = distribution(grid(-4, 4, 1601), grid(-4, 4, 1601).map(mixture));
  var RANGE = [-3.1, 3.1], RANGE_Q = [-2.6, 2.75];                        // ranges of the drawings
  function graph(X, Y) {                                                  // graph of the optimal map
    return nf.path('map', nf.line(grid(RANGE[0], RANGE[1], 241).map(function (z) { return [X(z), Y(increasing(Q, z))]; })));
  }

  var N_PAIRS = 500;                                                      // pairs
  random = nf.random(3);
  var PAIR_Z = [], PAIR_W = [];
  for (i = 0; i < N_PAIRS; i++) { PAIR_Z.push(random.normal()); PAIR_W.push(random.normal()); }

  // Average cost of the coupling at rho, exactly: E[(Z - Z')^2]/2 = (E Z^2 + E Z'^2)/2 - rho E[U T(U)], where Z' = T(U),
  // U = rho Z + sqrt(1 - rho^2) W, and T is the optimal map, because E[Z | U] = rho U.
  var couplingCost = (function () {
    var u = grid(-6, 6, 4001), du = u[1] - u[0], square = 0, product = 0;
    u.forEach(function (v) { var z = increasing(Q, v), w = nf.npdf(v) * du; square += w * z * z; product += w * v * z; });
    return function (rho) { return 0.5 * (1 + square) - rho * product; };
  })();

  nf.add('couplings', {
    state: { rho: 0.8 },
    controls: [
      { type: 'play', key: 'rho', from: 0, to: 1, seconds: 3, label: 'Move from the independent coupling to the optimal one' },
      { type: 'range', key: 'rho', name: 'independent', min: 0, max: 1, step: 0.01, show: function () { return 'optimal'; },
        say: function (v) { return Math.round(100 * v) + ' percent of the way from the independent coupling to the optimal one'; } }
    ],
    draw: function (s, width) {
      var free = Math.sqrt(Math.max(0, 1 - s.rho * s.rho));               // weight of the part that is independent of Z
      return planeWithMarginals(width, {
        x: RANGE, y: RANGE_Q, nameX: nf.i('z'), nameY: nf.i('z′'), nameAbove: nf.b('P'), nameBeside: nf.b('Q'), kind: 'post',
        legend: [{ mark: 'dot', kind: 'cloud', radius: 3, name: 'pair (' + nf.i('z') + ', ' + nf.i('z′') + ')' }, { mark: 'line', kind: 'map', name: 'optimal map' },
          { mark: 'area', kind: 'prior-fill', edge: 'prior', name: 'density of ' + nf.b('P') }, { mark: 'area', kind: 'post-fill', edge: 'post', name: 'density of ' + nf.b('Q') }],
        above: grid(RANGE[0], RANGE[1], 121).map(function (z) { return [z, nf.npdf(z) / 0.4]; }),
        beside: grid(RANGE_Q[0], RANGE_Q[1], 161).map(function (z) { return [z, mixture(z) / 0.54]; }),
        shapes: function (X, Y) {
          var points = [];
          PAIR_Z.forEach(function (z, k) {
            if (inside(RANGE, z)) points.push([X(z), Y(increasing(Q, s.rho * z + free * PAIR_W[k]))]);
          });
          return nf.path('cloud', nf.dots(points, width < 480 ? 1.9 : 2.4)) + graph(X, Y);
        }
      });
    },
    readout: function (s) {
      var show = nf.fixed(2);
      return 'Average cost ½|<i>z</i> − <i>z</i>′|² of this coupling: ' + show(couplingCost(s.rho)) + '. It is ' + show(couplingCost(0)) +
        ' for the independent coupling and ' + show(couplingCost(1)) + ' for the optimal one.';
    }
  });

  // The slack c(z, z') - f^c(z) - f(z') of the dual constraint, for the optimal potential f. Its derivative in z' is
  // T^{-1}(z') - z, and it vanishes at z' = T(z).
  function slack(z, heights) {
    var inverse = function (v) { return nf.ninv(nf.interpolate(v, Q.x, Q.F)); };
    var step = heights[1] - heights[0], sum = [0], least = Infinity;
    for (var k = 1; k < heights.length; k++) sum.push(sum[k - 1] + 0.5 * step * (inverse(heights[k]) + inverse(heights[k - 1]) - 2 * z));
    sum.forEach(function (v) { least = Math.min(least, v); });
    return sum.map(function (v) { return v - least; });
  }
  nf.add('potential', {
    state: { z: 0.8 },
    controls: [
      { type: 'play', key: 'z', from: -2, to: 2, seconds: 5, linear: true, label: 'Move the point z' },
      { type: 'range', key: 'z', name: 'point <i>z</i>', min: -2, max: 2, step: 0.01, show: nf.fixed(2) }
    ],
    draw: function (s, width) {
      var left = 26, gap = width < 480 ? 20 : 36, half = (width - left - gap) / 2, top = 6, base = top + Math.max(190, Math.min(300, half));
      var X = nf.scale(RANGE[0], RANGE[1], left, left + half), Y = nf.scale(RANGE_Q[0], RANGE_Q[1], base, top);
      var zero = left + half + gap, L = nf.scale(0, 4, zero, width);      // horizontal axis of the second plane: the slack
      var heights = grid(RANGE_Q[0], RANGE_Q[1], 215), end = increasing(Q, s.z);
      var curve = slack(s.z, heights).map(function (v, k) { return [L(v), Y(heights[k])]; });
      return nf.svg(width, base + 24,
        nf.path('axis', 'M' + left + ' ' + top + 'V' + base + 'H' + (left + half) + 'M' + zero + ' ' + top + 'V' + base + 'H' + width) +
        graph(X, Y) + nf.path('trace', 'M' + X(s.z) + ' ' + base + 'V' + Y(end) + 'H' + zero) +
        nf.window(zero - 4, top, width - zero + 4, base - top, nf.path('curve', nf.line(curve))) +              // cut off on the right
        nf.path('marked', nf.dots([[X(s.z), Y(end)], [zero, Y(end)]], 5)) +
        nf.text(6, top + 12, nf.i('z′')) + nf.text(left + half, base + 18, nf.i('z'), 'nf-end') +
        nf.text(zero, base + 18, '0', 'nf-mid') + nf.text(width, base + 18, 'slack', 'nf-end'),
        [{ mark: 'line', kind: 'map', name: 'optimal map' }, { mark: 'line', kind: 'curve', name: 'slack at the point ' + nf.i('z') },
          { mark: 'dot', kind: 'marked', radius: 5, name: 'image of ' + nf.i('z') + ', where the slack is zero' }]);
    }
  });

  // --- The model of the figures "shuffle" and "conditioning": X ~ N(0, 1), Y = X^2/2 + SIGMA W, W ~ N(0, 1) ---

  var SIGMA = 0.4;                                                        // noise level
  var STATES = grid(-4.5, 4.5, 901);                                      // values of x for a posterior
  var PLANE = { x: [-3.3, 3.3], y: [-1.1, 4.6] };                         // ranges of the drawings

  // The posterior P_{X|Y=y}, and the optimal map T(x, y) from the prior to it.
  function posterior(y) {
    var exponent = STATES.map(function (x) { return -x * x / 2 - Math.pow(y - x * x / 2, 2) / (2 * SIGMA * SIGMA); });
    var most = exponent.reduce(function (m, v) { return Math.max(m, v); }, -Infinity);
    return distribution(STATES, exponent.map(function (v) { return Math.exp(v - most); }));
  }
  function T(x, y) { return increasing(posterior(y), x); }

  // The distribution P_Y; its density is an integral over x.
  var LAW_Y = (function () {
    var x = grid(-6, 6, 601), dx = x[1] - x[0], weight = x.map(function (v) { return nf.npdf(v) * dx / SIGMA; });
    var y = grid(-2.4, 12, 721);
    return distribution(y, y.map(function (v) {
      return x.reduce(function (sum, u, k) { return sum + weight[k] * nf.npdf((v - u * u / 2) / SIGMA); }, 0);
    }));
  })();

  var N_MODEL = 480;                                                      // samples
  random = nf.random(11);
  var JOINT_X = [], JOINT_Y = [], PRIOR_X = [];                           // joint samples (x, y), and separate draws from the prior
  for (i = 0; i < N_MODEL; i++) {
    JOINT_X.push(random.normal());
    JOINT_Y.push(0.5 * JOINT_X[i] * JOINT_X[i] + SIGMA * random.normal());
    PRIOR_X.push(random.normal());
  }

  // --- Figure "shuffle" ---

  // tau[j]: the sample whose x goes to sample j. Six marked samples, spread over y, exchange their x among themselves.
  var SHUFFLE = (function () {
    var all = JOINT_X.map(function (v, k) { return k; }), marked = [], tau = [];
    [3.4, 2.6, 1.9, 1.25, 0.7, 0.2].forEach(function (level, k) {         // the nearest sample to each level, on alternating sides
      var best = -1;
      all.forEach(function (j) {
        if ((JOINT_X[j] > 0) !== (k % 2 === 0) || Math.abs(JOINT_X[j]) < 0.35 || marked.indexOf(j) >= 0) return;
        if (best < 0 || Math.abs(JOINT_Y[j] - level) < Math.abs(JOINT_Y[best] - level)) best = j;
      });
      marked.push(best);
    });
    var rest = all.filter(function (j) { return marked.indexOf(j) < 0; }), mixed = rest.slice();
    for (var k = mixed.length - 1; k > 0; k--) { var m = Math.floor(random.uniform() * (k + 1)), h = mixed[k]; mixed[k] = mixed[m]; mixed[m] = h; }
    rest.forEach(function (j, n) { tau[j] = mixed[n]; });
    var byX = marked.slice().sort(function (p, q) { return JOINT_X[p] - JOINT_X[q]; });
    byX.forEach(function (j, n) { tau[j] = byX[(n + 3) % 6]; });
    return { tau: tau, marked: marked };
  })();

  nf.add('shuffle', {
    state: { t: 1 },
    controls: [
      { type: 'play', key: 't', from: 0, to: 1, seconds: 3, label: 'Shuffle the values of x' },
      { type: 'range', key: 't', name: 'joint', min: 0, max: 1, step: 0.01, show: function () { return 'shuffled'; },
        say: function (v) { return Math.round(100 * v) + ' percent of the way from the joint samples to the shuffled pairs'; } }
    ],
    draw: function (s, width) {
      var small = width < 480;
      return planeWithMarginals(width, {
        x: PLANE.x, y: PLANE.y, nameX: nf.i('x'), nameY: nf.i('y'), nameAbove: nf.P('X'), nameBeside: nf.P('Y'), kind: 'prior',
        legend: [{ mark: 'dot', kind: 'cloud', radius: 3, name: 'pair (' + nf.i('x') + ', ' + nf.i('y') + ')' }, { mark: 'dot', kind: 'marked', radius: 5, name: 'marked pair' },
          { mark: 'line', kind: 'marked-trace', name: 'its path' }, { mark: 'area', kind: 'prior-fill', edge: 'prior', name: 'densities of ' + nf.i('X') + ' and ' + nf.i('Y') }],
        above: grid(PLANE.x[0], PLANE.x[1], 121).map(function (x) { return [x, nf.npdf(x) / 0.4]; }),
        beside: grid(PLANE.y[0], PLANE.y[1], 161).map(function (y) { return [y, nf.interpolate(y, LAW_Y.x, LAW_Y.p) / 0.7]; }),
        shapes: function (X, Y) {
          var now = function (j) { return (1 - s.t) * JOINT_X[j] + s.t * JOINT_X[SHUFFLE.tau[j]]; };
          var cloud = [];
          JOINT_X.forEach(function (x, j) {
            if (SHUFFLE.marked.indexOf(j) < 0 && inside(PLANE.x, now(j)) && inside(PLANE.y, JOINT_Y[j])) cloud.push([X(now(j)), Y(JOINT_Y[j])]);
          });
          return nf.path('cloud', nf.dots(cloud, small ? 1.8 : 2.3)) +
            nf.path('marked-trace', nf.segments(SHUFFLE.marked.map(function (j) { return [X(JOINT_X[j]), Y(JOINT_Y[j]), X(now(j)), Y(JOINT_Y[j])]; }))) +
            nf.path('marked', nf.dots(SHUFFLE.marked.map(function (j) { return [X(now(j)), Y(JOINT_Y[j])]; }), small ? 4 : 5));
        }
      });
    }
  });

  // --- Figure "conditioning" ---

  // Two maps that send the independent pairs (x, y) to the joint distribution. The block-triangular one keeps y. The other
  // one first rotates the pair (x, v), v = Phi^{-1}(F_Y(y)), by ANGLE: this pair is standard Gaussian, so that the rotated
  // pair has the same distribution, and the block-triangular map, applied after it, again gives the joint distribution.
  var ANGLE = Math.PI / 4;
  var MAPS = {
    triangular: function (x, y) { return [T(x, y), y]; },
    general: function (x, y) {
      var v = nf.ninv(nf.interpolate(y, LAW_Y.x, LAW_Y.F));
      var u = x * Math.cos(ANGLE) - v * Math.sin(ANGLE), w = x * Math.sin(ANGLE) + v * Math.cos(ANGLE);
      var moved = nf.interpolate(nf.ncdf(w), LAW_Y.F, LAW_Y.x);
      return [T(u, moved), moved];
    }
  };
  var clouds = {};                                                        // end points of the independent pairs, for each map
  function cloudOf(map) {
    if (!clouds[map]) clouds[map] = PRIOR_X.map(function (x, j) { return MAPS[map](x, JOINT_Y[j]); });
    return clouds[map];
  }

  // What happens on the slice Y = y: the end points of a fine sample of the prior, and of a few marked particles. The fine
  // sample is denser near x = 0, where the map to a posterior with two modes is steep. The number of marked particles is
  // even, so that none of them starts at x = 0, between the two modes.
  var FINE = grid(-1, 1, 601).map(function (u) { return 3.6 * u * Math.abs(u); });
  var FEW = grid(0.5, 23.5, 24).map(function (k) { return nf.ninv(k / 24); });
  var slice = {};                                                         // the last slice, kept while only the time changes
  function sliceOf(map, y) {
    if (slice.map !== map || slice.y !== y) {
      var target = posterior(y);
      var send = map === 'triangular' ? function (x) { return [increasing(target, x), y]; } : function (x) { return MAPS.general(x, y); };
      slice = { map: map, y: y, target: target, fine: FINE.map(send), few: FEW.map(send) };
    }
    return slice;
  }
  // Density of the first component at time t: the mass between two neighbors of FINE is spread evenly over the interval
  // between their positions, and collected in bins.
  var BINS = 220, BIN = (PLANE.x[1] - PLANE.x[0]) / BINS;                 // number of bins and their width
  function movedDensity(fine, t) {
    var mass = new Float64Array(BINS);
    for (var k = 1; k < FINE.length; k++) {
      var m = nf.ncdf(FINE[k]) - nf.ncdf(FINE[k - 1]);
      var p = (1 - t) * FINE[k - 1] + t * fine[k - 1][0], q = (1 - t) * FINE[k] + t * fine[k][0];
      var a = (Math.min(p, q) - PLANE.x[0]) / BIN, b = (Math.max(p, q) - PLANE.x[0]) / BIN;   // the interval, in units of bins
      if (b - a < 1e-9) b = a + 1e-9;
      for (var n = Math.max(0, Math.floor(a)); n < Math.min(BINS, b); n++) mass[n] += m * (Math.min(b, n + 1) - Math.max(a, n)) / (b - a);
    }
    return Array.from(mass, function (v, n) { return [PLANE.x[0] + (n + 0.5) * BIN, v / BIN]; });
  }

  // Region with 90% of the joint distribution: the image of a disc of (x, w) under y = x^2/2 + SIGMA w.
  var REGION = (function () {
    var R = Math.sqrt(2 * Math.log(10)), x = grid(-R, R, 161);
    var edge = function (sign) { return function (v) { return [v, v * v / 2 + sign * SIGMA * Math.sqrt(Math.max(0, R * R - v * v))]; }; };
    return x.map(edge(1)).concat(x.slice().reverse().map(edge(-1)));
  })();

  // Two drawings on the same horizontal axis: the plane, and below it the densities on the slice.
  var HIGH = 1.45;                                                        // largest density in the drawing
  var UPPER = [                                                           // legend of the plane
    { mark: 'dot', kind: 'cloud', radius: 3, name: 'pair (' + nf.i('x') + ', ' + nf.i('y') + ')' },
    { mark: 'dot', kind: 'few', radius: 3.5, name: 'pairs that start at ' + nf.i('y') + '*' },
    { mark: 'area', kind: 'region', edge: 'region', name: '90% of the joint distribution' }
  ];
  function layout(width, lower) {                                         // lower: height of the legend of the densities
    var top = 4 + nf.legend(0, 0, width, UPPER).height, left = 26, right = width - 6, base = top + Math.max(230, Math.min(330, 0.52 * width));
    var lowTop = base + 24 + (lower || 0), lowBase = lowTop + Math.max(104, 0.2 * width);
    return {
      top: top, left: left, right: right, base: base, lowTop: lowTop, lowBase: lowBase, legend: base + 18, height: lowBase + 24,
      X: nf.scale(PLANE.x[0], PLANE.x[1], left, right), Y: nf.scale(PLANE.y[0], PLANE.y[1], base, top),
      value: nf.scale(base, top, PLANE.y[0], PLANE.y[1]),                 // y at a height of the drawing
      D: nf.scale(0, HIGH, lowBase, lowTop)                               // height of a density
    };
  }

  // o.cloud: the pairs; o.few: marked particles of the slice; o.y: the observed value; o.moved: density of the slice after
  // the map; o.target: the exact posterior; o.names: names of the prior, the moved slice, and the posterior.
  function planeWithSlice(width, o) {
    var kinds = ['prior', 'post', 'exact'];                               // classes of the three densities
    var items = o.names.map(function (name, k) {
      return k < 2 ? { mark: 'area', kind: kinds[k] + '-fill', edge: kinds[k], name: name } : { mark: 'line', kind: kinds[k], name: name };
    });
    var l = layout(width, nf.legend(0, 0, width, items).height), small = width < 480;
    var pixel = function (p) { return [l.X(p[0]), l.Y(p[1])]; };
    var cloud = o.cloud.filter(function (p) { return inside(PLANE.x, p[0]) && inside(PLANE.y, p[1]); });

    var curve = function (points) { return nf.line(points.map(function (p) { return [l.X(p[0]), l.D(p[1])]; })); };
    var close = 'V' + l.lowBase + 'H' + l.left + 'Z';                     // down to the axis and back
    var prior = curve(grid(PLANE.x[0], PLANE.x[1], 121).map(function (x) { return [x, nf.npdf(x)]; }));
    var moved = curve(o.moved);
    var target = curve(STATES.map(function (x, k) { return [x, o.target.p[k]]; }).filter(function (p, k) { return k % 3 === 0 && inside(PLANE.x, p[0]); }));

    return nf.svg(width, l.height,
      nf.path('region', nf.line(REGION.map(pixel)) + 'Z') +
      nf.path('axis', 'M' + l.left + ' ' + l.top + 'V' + l.base + 'H' + l.right + 'M' + l.left + ' ' + l.lowBase + 'H' + l.right) +
      nf.path('cloud', nf.dots(cloud.map(pixel), small ? 1.8 : 2.3)) +
      nf.path('slice', 'M' + l.left + ' ' + l.Y(o.y) + 'H' + l.right) + nf.path('few', nf.dots(o.few.map(pixel), small ? 2.6 : 3.3)) +
      nf.text(6, l.top + 12, nf.i('y')) + nf.text(l.right, l.Y(o.y) - 8, nf.i('Y') + ' = ' + nf.i('y') + '*', 'nf-end nf-accent nf-halo') +
      nf.window(0, l.lowTop, width, l.lowBase + 1 - l.lowTop,             // a density above HIGH leaves the drawing
        nf.path('prior-fill', prior + close) + nf.path('prior', prior) + nf.path('post-fill', moved + close) + nf.path('post', moved) +
        nf.path('exact', target)) + nf.legend(0, 0, width, UPPER).shapes + nf.legend(0, l.legend, width, items).shapes + nf.text(l.right, l.lowBase + 18, nf.i('x'), 'nf-end'));
  }
  var SLICE = { type: 'range', key: 'y', name: 'observed value <i>y</i>*', min: 0, max: 3, step: 0.01, show: nf.fixed(2) };
  var DRAG = {                                                            // the slice follows the mouse inside the plane
    key: 'y',
    value: function (x, y, width) {
      var l = layout(width);
      return y > l.base + 10 ? null : Math.max(0, Math.min(3, l.value(y)));
    }
  };

  nf.add('conditioning', {
    state: { t: 1, y: 1.2, map: 'triangular' },
    controls: [
      { type: 'play', key: 't', from: 0, to: 1, seconds: 3, label: 'Apply the map' },
      { type: 'range', key: 't', name: 'time <i>t</i>', min: 0, max: 1, step: 0.01, show: nf.fixed(2) },
      SLICE,
      { type: 'choice', key: 'map', name: 'Map', options: { triangular: 'block-triangular', general: 'general' }, replay: true }
    ],
    drag: DRAG,
    draw: function (s, width) {
      var now = sliceOf(s.map, s.y);
      var mix = function (a, b) { return (1 - s.t) * a + s.t * b; };
      return planeWithSlice(width, {
        y: s.y, target: now.target, names: ['prior', 'moved slice', 'posterior'], moved: movedDensity(now.fine, s.t),
        cloud: cloudOf(s.map).map(function (end, j) { return [mix(PRIOR_X[j], end[0]), mix(JOINT_Y[j], end[1])]; }),
        few: now.few.map(function (end, k) { return [mix(FEW[k], end[0]), mix(s.y, end[1])]; })
      });
    }
  });

  // --- Figure "learned" ---

  // The networks saved by train.py: running averages of the weights of T, one for each number of training steps.
  var NETS = globalThis.NoteData ? globalThis.NoteData.learned : [];
  // The learned map: x plus the output of a network with two hidden layers.
  function learned(net, x, y) {
    var values = [x, y];
    net.layers.forEach(function (layer, n) {
      values = layer.w.map(function (row, k) {
        var sum = row.reduce(function (total, w, j) { return total + w * values[j]; }, layer.b[k]);
        return n < net.layers.length - 1 ? sum / (1 + Math.exp(-sum)) : sum;                          // SiLU, except for the output
      });
    });
    return x + values[0];
  }
  // W2 distance between the learned and the exact posterior: in one dimension it compares the quantiles.
  var N_LEVELS = 1000;                                                    // number of quantiles
  var LEVELS = grid(0.5 / N_LEVELS, 1 - 0.5 / N_LEVELS, N_LEVELS), NORMAL = LEVELS.map(nf.ninv);
  function distance(net, y) {
    var target = posterior(y), moved = NORMAL.map(function (x) { return learned(net, x, y); }).sort(function (a, b) { return a - b; });
    return Math.sqrt(moved.reduce(function (sum, v, k) { return sum + Math.pow(v - nf.interpolate(LEVELS[k], target.F, target.x), 2); }, 0) / N_LEVELS);
  }
  var learnedClouds = [];                                                 // the moved pairs, for each network
  function learnedCloud(n) {
    if (!learnedClouds[n]) learnedClouds[n] = PRIOR_X.map(function (x, j) { return [learned(NETS[n], x, JOINT_Y[j]), JOINT_Y[j]]; });
    return learnedClouds[n];
  }

  // Histogram of a density given in bins: every bar joins PER_BAR bins.
  var PER_BAR = 5;
  function histogram(density) {
    var out = [];
    for (var k = 0; k < BINS; k += PER_BAR) {
      var height = density.slice(k, k + PER_BAR).reduce(function (sum, p) { return sum + p[1]; }, 0) / PER_BAR;
      out.push([PLANE.x[0] + k * BIN, height], [PLANE.x[0] + (k + PER_BAR) * BIN, height]);
    }
    return out;
  }

  if (NETS.length) nf.add('learned', {
    state: { n: NETS.length - 1, y: 1.2 },
    controls: [
      { type: 'play', key: 'n', from: 0, to: NETS.length - 1, seconds: 5, linear: true, label: 'Run through the training' },
      { type: 'range', key: 'n', name: 'training step', min: 0, max: NETS.length - 1, step: 1,
        show: function (v) { return NETS[Math.round(v)].step.toLocaleString('en-US'); } },
      SLICE
    ],
    drag: DRAG,
    draw: function (s, width) {
      var n = Math.round(s.n), send = function (x) { return [learned(NETS[n], x, s.y), s.y]; };
      return planeWithSlice(width, {
        y: s.y, target: posterior(s.y), names: width < 480 ? ['prior', 'learned', 'exact'] : ['prior', 'learned posterior', 'exact posterior'],
        moved: histogram(movedDensity(FINE.map(send), 1)), cloud: learnedCloud(n), few: FEW.map(send)
      });
    },
    readout: function (s) {
      return '<i>W</i><sub>2</sub> distance between the learned and the exact posterior at this <i>y</i>*: ' + nf.fixed(2)(distance(NETS[Math.round(s.n)], s.y)) + '.';
    }
  });
});
