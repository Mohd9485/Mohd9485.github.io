/*
@author: Mohammad Al-Jarrah

Figures of the note "Nonlinear filtering". assets/js/notes.js draws them and explains the format.

    chain       the hidden Markov model: states, observations, and the kernels between them (a drawing without controls)
    recursion   forecast and analysis steps of the exact filter on a one-dimensional example, computed on a grid
    proposal    weights of particles drawn from a proposal density that uses more or less of the observation
    degeneracy  weights of a fixed set of particles as the dimension of the state grows
*/
(globalThis.NoteFigures = globalThis.NoteFigures || []).push(function (nf) {
  'use strict';

  // Equally spaced numbers from a to b, both included.
  function grid(a, b, n) {
    var out = [];
    for (var k = 0; k < n; k++) out.push(a + (b - a) * k / (n - 1));
    return out;
  }
  // Subscript in a label; the text after it returns to the baseline.
  function sub(s) { return '<tspan class="nf-sub" dy="4">' + s + '</tspan><tspan dy="-4">&#8203;</tspan>'; }

  // --- Figure "chain" ---

  // Arrow between two points, with an open head.
  function arrow(x1, y1, x2, y2) {
    var angle = Math.atan2(y2 - y1, x2 - x1), size = 6;                   // direction, and length of the head
    var side = function (turn) { return [x2 - size * Math.cos(angle + turn), y2 - size * Math.sin(angle + turn)]; };
    return nf.line([[x1, y1], [x2, y2]]) + nf.line([side(0.5), [x2, y2], side(-0.5)]);
  }

  nf.add('chain', {
    state: {},
    controls: [],
    draw: function (s, width) {
      var radius = Math.max(17, Math.min(23, width / 26));                // radius of a circle
      var span = Math.min(width, 620), left = (width - span) / 2 + radius + 2;   // the drawing is centered in a wide column
      var step = (span - 2 * radius - 4) / 4;                             // distance between two columns
      var top = 52, bottom = top + 4.2 * radius + 14;                     // heights of the two rows
      var column = function (k) { return left + k * step; };
      var names = ['0', '1', '2', null, nf.i('t')];                       // subscripts; the fourth column holds the dots
      var arrows = '', hidden = '', seen = '', labels = '';
      names.forEach(function (name, k) {
        var x = column(k), before = k === 3 ? '2' : k === 4 ? nf.i('t') + '−1' : names[k - 1];   // subscript of the state before
        if (k > 0) {
          arrows += arrow(column(k - 1) + (k === 4 ? 14 : radius) + 3, top, x - (k === 3 ? 14 : radius) - 3, top);
          if (k !== 3) labels += nf.text(x - step / 2, top - radius - 9, nf.i('a') + '(·|' + nf.i('X') + sub(before) + ')', 'nf-mid');
        }
        if (name === null) { labels += nf.text(x, top + 4, '···', 'nf-mid nf-ink') + nf.text(x, bottom + 4, '···', 'nf-mid nf-ink'); return; }
        hidden += nf.dots([[x, top]], radius);
        labels += nf.text(x, top + 5, nf.i('X') + sub(name), 'nf-mid nf-ink');
        if (k === 0) return;                                              // no observation at time zero
        seen += nf.dots([[x, bottom]], radius);
        arrows += arrow(x, top + radius + 3, x, bottom - radius - 3);
        labels += nf.text(x + (k === 4 ? -7 : 7), (top + bottom) / 2 + 4, nf.i('h') + '(·|' + nf.i('X') + sub(name) + ')', k === 4 ? 'nf-end' : '') +
          nf.text(x, bottom + 5, nf.i('Y') + sub(name), 'nf-mid nf-ochre');
      });
      return nf.svg(width, bottom + radius + 6,
        nf.path('axis', arrows) + nf.path('prior', hidden) + nf.path('seen-fill', seen) + nf.path('seen', seen) + labels +
        nf.text(left - radius, top + radius + 20, 'hidden', 'nf-blue') + nf.text(left - radius, bottom + 5, 'observed', 'nf-ochre'));
    }
  });

  // --- Figure "recursion": X_0 ~ N(0, 1), X_t = X_{t-1} + DRIFT + NOISE_X V_t, Y_t = X_t^2 / 2 + NOISE_Y W_t ---

  var DRIFT = 0.4, NOISE_X = 0.3, NOISE_Y = 0.4;                          // parameters of the model
  var STEPS = 4;                                                          // number of time steps
  var CELLS = grid(-6, 8, 701), CELL = CELLS[1] - CELLS[0];               // grid for the state
  var VIEW = [-3.4, 4.4], TALL = 2.15;                                    // range of the drawing, and density at its top

  function normalized(p) {
    var mass = p.reduce(function (sum, v) { return sum + v; }, 0) * CELL;
    return p.map(function (v) { return v / mass; });
  }
  // Forecast after a part of the step (0 to 1): a shift by part * DRIFT and Gaussian noise of variance part * NOISE_X^2.
  // At part = 1, this is the integral of a(x|x') p(x') over x'.
  function forecast(p, part) {
    if (part <= 0) return p;
    var spread = NOISE_X * Math.sqrt(part), reach = Math.ceil((part * DRIFT + 6 * spread) / CELL) + 1;   // width of the kernel, in cells
    var kernel = [], total = 0;
    for (var d = -reach; d <= reach; d++) { var v = nf.npdf((d * CELL - part * DRIFT) / spread); kernel.push(v); total += v; }
    // A kernel narrower than a cell cannot be summed on the grid: interpolate the shifted density instead.
    if (spread < CELL) return normalized(CELLS.map(function (x) { return nf.interpolate(x - part * DRIFT, CELLS, p); }));
    return normalized(p.map(function (unused, k) {
      var sum = 0;
      for (var d = -reach; d <= reach; d++) if (k - d >= 0 && k - d < p.length) sum += kernel[d + reach] * p[k - d];
      return sum / total;
    }));
  }
  function likelihood(y, x) { return Math.exp(-Math.pow((y - x * x / 2) / NOISE_Y, 2) / 2); }   // h(y|x), up to a constant
  // Analysis with the likelihood to the power part (0 to 1). At part = 1, this is Bayes' rule.
  function analysis(p, y, part) {
    return normalized(p.map(function (v, k) { return v * Math.pow(likelihood(y, CELLS[k]), part); }));
  }

  // One run of the model, and the exact filter for its observations. The seed gives a run in which both modes last for a few steps.
  var random = nf.random(34);
  var truth = [0.7], seen = [null];                                       // true positions and observations
  var posteriors = [normalized(CELLS.map(nf.npdf))], forecasts = [null];
  for (var t = 1; t <= STEPS; t++) {
    truth.push(truth[t - 1] + DRIFT + NOISE_X * random.normal());
    seen.push(truth[t] * truth[t] / 2 + NOISE_Y * random.normal());
    forecasts.push(forecast(posteriors[t - 1], 1));
    posteriors.push(analysis(forecasts[t], seen[t], 1));
  }

  // Position s on the slider: time step t (1 to STEPS), whether it is in the analysis step, and the part that is done.
  function place(s) {
    var half = Math.min(2 * STEPS - 1, Math.max(0, Math.ceil(s - 1e-9) - 1));   // number of half steps before this one
    return { t: Math.floor(half / 2) + 1, analysis: half % 2 === 1, part: s - half };
  }

  // Legend of the curves that are drawn at position s of the slider.
  function legendOf(s) {
    var p = place(s), pi = function (index) { return ' ' + nf.i('π') + sub(index); };
    var filled = { mark: 'area', kind: 'post-fill', edge: 'post' }, truth = { mark: 'triangle', kind: 'truth', name: 'true position' };
    if (s === 0) return [Object.assign(filled, { name: 'initial density' + pi('0') }), truth];
    var ahead = 'forecast' + pi(p.t + '|' + (p.t - 1));
    if (!p.analysis) return [{ mark: 'line', kind: 'post', name: (p.t === 1 ? 'initial density' : 'previous posterior') + pi(p.t - 1) },
      { mark: 'area', kind: 'prior-fill', edge: 'prior', name: ahead }, truth];
    return [{ mark: 'line', kind: 'prior', name: ahead }, { mark: 'line', kind: 'like', name: 'likelihood of ' + nf.i('y') + '*' },
      Object.assign(filled, { name: 'posterior' + pi(p.t) }), truth];
  }

  nf.add('recursion', {
    state: { s: 2 },
    controls: [
      { type: 'play', key: 's', from: 0, to: 2 * STEPS, seconds: 14, linear: true, label: 'Run the filter' },
      { type: 'range', key: 's', name: 'time <i>t</i>', min: 0, max: 2 * STEPS, step: 0.05,
        show: function (s) { return s === 0 ? '0' : String(place(s).t); },
        say: function (s) { var p = place(s); return s === 0 ? 'start' : (p.analysis ? 'analysis' : 'forecast') + ' step at time ' + p.t; } }
    ],
    draw: function (state, width) {
      var p = place(state.s), room = 0;                                  // room: height of the tallest legend, so that the drawing does not jump
      [0, 1, 2, 3].forEach(function (s) { room = Math.max(room, nf.legend(0, 0, width, legendOf(s)).height); });
      var top = 24 + room, base = top + Math.max(170, Math.min(230, 0.36 * width));
      var X = nf.scale(VIEW[0], VIEW[1], 0, width), Y = nf.scale(0, TALL, base, top);
      var curve = function (density) {                                    // density -> points of the drawing
        var points = [];
        CELLS.forEach(function (x, k) { if (x >= VIEW[0] && x <= VIEW[1] && k % 2 === 0) points.push([X(x), Y(density[k])]); });
        return points;
      };
      var area = function (points) { return nf.line([[points[0][0], base]].concat(points, [[points[points.length - 1][0], base]])) + 'Z'; };
      var before = p.analysis ? forecasts[p.t] : posteriors[p.t - 1];     // density at the start of this half step
      var now = p.analysis ? analysis(before, seen[p.t], p.part) : forecast(before, p.part);
      var kind = p.analysis || state.s === 0 ? 'post' : 'prior', points = curve(now), shapes = '';
      if (p.analysis) {
        shapes += nf.path('prior', nf.line(curve(before))) +
          nf.path('like', nf.line(curve(CELLS.map(function (x) { return 0.55 * TALL * likelihood(seen[p.t], x); }))));
      } else if (state.s > 0) {
        shapes += nf.path('post', nf.line(curve(before)));
      }
      shapes += nf.path(kind + '-fill', area(points)) + nf.path(kind, nf.line(points));
      var mark = X((p.analysis ? 1 : p.part) * truth[p.t] + (p.analysis ? 0 : 1 - p.part) * truth[p.t - 1]);   // true position
      var name = state.s === 0 ? 'Start' : nf.b(p.analysis ? 'Analysis step' : 'Forecast step') + ', time ' + nf.i('t') + ' = ' + p.t;
      return nf.svg(width, base + 30,
        shapes + nf.path('axis', nf.line([[0, base], [width, base]])) +
        nf.path('truth', nf.line([[mark, base + 2], [mark - 6, base + 13], [mark + 6, base + 13]]) + 'Z') +
        nf.text(X(0), base + 20, '0', 'nf-mid') + nf.text(width, base + 20, nf.i('x'), 'nf-end') +
        nf.text(0, 16, name, p.analysis ? 'nf-accent' : state.s > 0 ? 'nf-blue' : 'nf-ink') + nf.legend(0, 24, width, legendOf(state.s)).shapes);
    },
    readout: function (state) {
      var p = place(state.s);
      if (state.s === 0) return 'Before any observation, the position has the distribution <i>N</i>(0, 1).';
      return p.analysis ? 'The forecast is multiplied by the likelihood of the observation <i>y</i>* = ' + nf.fixed(2)(seen[p.t]) + ' and normalized.'
        : 'The density is moved by the dynamics: it shifts to the right and spreads.';
    }
  });

  // --- Figure "proposal": one step from a known state; positions are relative to F(x') ---
  // a(x|x') = N(0, 1), h(y*|x) = N(y*; x, 1/4), proposal proportional to a(x|x') h(y*|x)^lambda

  var SEEN = 2.5, ACCURACY = 4;                                           // observed value, and 1 / variance of the sensor noise
  var DRAWS = 80;                                                         // number of particles
  random = nf.random(2);
  var normals = [], heights = [];                                         // fixed random numbers: the particles move with the proposal
  for (var i = 0; i < DRAWS; i++) { normals.push(random.normal()); heights.push(random.uniform() - 0.5); }

  // The proposal is Gaussian: the product of N(0, 1) and a Gaussian likelihood to the power lambda.
  function proposal(lambda) {
    var precision = 1 + lambda * ACCURACY;
    return { mean: lambda * ACCURACY * SEEN / precision, sd: 1 / Math.sqrt(precision) };
  }
  function density(x, g) { return nf.npdf((x - g.mean) / g.sd) / g.sd; }
  function sensor(x) { return Math.exp(-ACCURACY * Math.pow(SEEN - x, 2) / 2); }   // h(y*|x), up to a constant
  // Particles drawn from the proposal, with the normalized weights h a / q.
  function draws(lambda) {
    var q = proposal(lambda), dynamics = proposal(0);
    var x = normals.map(function (z) { return q.mean + q.sd * z; });
    var w = x.map(function (v) { return sensor(v) * density(v, dynamics) / density(v, q); });
    var total = w.reduce(function (sum, v) { return sum + v; }, 0);
    return { x: x, w: w.map(function (v) { return v / total; }) };
  }

  nf.add('proposal', {
    state: { lambda: 0 },
    controls: [
      { type: 'play', key: 'lambda', from: 0, to: 1, seconds: 6, label: 'Move the proposal' },
      { type: 'range', key: 'lambda', name: 'use of <i>y</i>*, <i>λ</i>', min: 0, max: 1, step: 0.01, show: nf.fixed(2) }
    ],
    draw: function (state, width) {
      var top = 6, base = top + Math.max(150, Math.min(200, 0.32 * width)), band = 84;   // band: height of the row of particles
      var X = nf.scale(-3.4, 4.2, 0, width), Y = nf.scale(0, 0.95, base, top), xs = grid(-3.4, 4.2, 241);
      var curve = function (f) { return xs.map(function (x) { return [X(x), Y(f(x))]; }); };
      var gaussian = function (g) { return curve(function (x) { return density(x, g); }); };
      var q = gaussian(proposal(state.lambda)), set = draws(state.lambda), middle = base + 30 + band / 2;
      var at = set.x.map(function (x, k) { return [X(x), middle + 0.5 * band * heights[k]]; });
      var full = 36, discs = '';                                          // radius of a disc that has all the weight
      at.forEach(function (point, k) {
        var radius = Math.round(100 * full * Math.sqrt(set.w[k])) / 100;  // area proportional to the weight
        if (radius >= 0.3) discs += nf.path('post-fill', nf.dots([point], radius)) + (radius >= 1.5 ? nf.path('post', nf.dots([point], radius)) : '');
      });
      return nf.svg(width, base + 30 + band,
        nf.path('proposal-fill', nf.line([[0, base]].concat(q, [[width, base]])) + 'Z') + nf.path('prior', nf.line(gaussian(proposal(0)))) +
        nf.path('like', nf.line(curve(function (x) { return 0.5 * sensor(x); }))) +
        nf.path('post', nf.line(gaussian(proposal(1)))) + nf.path('proposal', nf.line(q)) +
        nf.path('axis', nf.line([[0, base], [width, base]]) + nf.segments([[X(0), base, X(0), base + 5], [X(SEEN), base, X(SEEN), base + 5]])) +
        nf.window(0, base + 24, width, band + 6, nf.path('ghost', nf.dots(at, 1.6)) + discs) +
        nf.text(X(0), base + 20, nf.i('F') + '(' + nf.i('x') + '′)', 'nf-mid') + nf.text(X(SEEN), base + 20, nf.i('y') + '*', 'nf-mid nf-ochre'),
        [{ mark: 'line', kind: 'prior', name: 'dynamics' }, { mark: 'line', kind: 'like', name: 'likelihood of ' + nf.i('y') + '*' },
          { mark: 'line', kind: 'post', name: 'posterior' }, { mark: 'area', kind: 'proposal-fill', edge: 'proposal', name: 'proposal' },
          { mark: 'dot', kind: 'ghost', radius: 2.5, name: 'particle' }, { mark: 'dot', kind: 'post-fill', edge: 'post', radius: 7, name: 'its weight (area)' }]);
    },
    readout: function (state) {
      var w = draws(state.lambda).w, square = w.reduce(function (sum, v) { return sum + v * v; }, 0);
      return 'Effective number of particles: ' + nf.fixed(1)(1 / square) + ' of ' + DRAWS + '. Largest weight: ' + nf.fixed(2)(Math.max.apply(null, w)) + '.';
    }
  });

  // --- Figure "degeneracy": X ~ N(0, I_n), Y = X + W, W ~ N(0, I_n) ---

  var N = 200, MOST = 60;                                                 // particles, and largest dimension
  random = nf.random(5);
  var target = [];                                                        // observation, one component after another
  for (var d = 0; d < MOST; d++) target.push(random.normal() + random.normal());
  var particles = [];                                                     // particles[k][d]: component d of particle k
  for (var k = 0; k < N; k++) particles.push(target.map(function () { return random.normal(); }));

  // Normalized weights when the state has the first n components.
  function weights(n) {
    var exponent = particles.map(function (x) {
      var sum = 0;
      for (var d = 0; d < n; d++) sum -= Math.pow(target[d] - x[d], 2) / 2;
      return sum;
    });
    var most = Math.max.apply(null, exponent), w = exponent.map(function (v) { return Math.exp(v - most); });
    var total = w.reduce(function (sum, v) { return sum + v; }, 0);
    return w.map(function (v) { return v / total; });
  }

  nf.add('degeneracy', {
    state: { n: 20 },
    controls: [
      { type: 'play', key: 'n', from: 2, to: MOST, seconds: 7, linear: true, label: 'Increase the dimension' },
      { type: 'range', key: 'n', name: 'dimension <i>n</i>', min: 2, max: MOST, step: 1, show: function (n) { return String(Math.round(n)); } }
    ],
    draw: function (state, width) {
      var w = weights(Math.round(state.n)), height = Math.max(230, Math.min(320, 0.5 * width));
      var scale = Math.min(width / 7.4, height / 6.2);                    // the same scale on both axes
      var place = function (x) { return [width / 2 + scale * x[0], height / 2 - scale * x[1]]; };
      var full = 0.17 * height;                                           // radius of a disc that has all the weight
      var discs = '';
      particles.forEach(function (x, k) {
        var radius = Math.round(100 * full * Math.sqrt(w[k])) / 100;      // area proportional to the weight
        if (radius >= 0.3) discs += nf.path('post-fill', nf.dots([place(x)], radius)) + (radius >= 1.5 ? nf.path('post', nf.dots([place(x)], radius)) : '');   // an outline would enlarge the smallest discs
      });
      return nf.svg(width, height + 6,
        nf.path('ghost', nf.dots(particles.map(place), 1.6)) + discs +
        nf.path('axis', nf.line([[0, 4], [0, height], [width, height]])) +
        nf.text(8, 16, nf.i('x') + sub('2')) + nf.text(width, height - 8, nf.i('x') + sub('1'), 'nf-end'),
        [{ mark: 'dot', kind: 'ghost', radius: 2.5, name: 'particle' }, { mark: 'dot', kind: 'post-fill', edge: 'post', radius: 7, name: 'its weight (area of the disc)' }]);
    },
    readout: function (state) {
      var w = weights(Math.round(state.n)), square = w.reduce(function (sum, v) { return sum + v * v; }, 0);
      return 'Effective number of particles: ' + nf.fixed(1)(1 / square) + ' of ' + N + '. Largest weight: ' + nf.fixed(2)(Math.max.apply(null, w)) + '.';
    }
  });
});
