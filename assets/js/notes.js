/*
@author: Mohammad Al-Jarrah

Script of the notes; assets/filters/notes.lua loads it on the pages that need it.

1. Figures. figures.js, in the folder of a note, describes the figures; this script draws them and builds their controls.
   The two scripts may load in either order, because figures.js puts its figures in a queue:

       (globalThis.NoteFigures = globalThis.NoteFigures || []).push(function (nf) {
         nf.add('maps', {
           state: { t: 1, map: 'optimal' },        // values that the controls change; the still picture shows these
           controls: [
             { type: 'play', key: 't', from: 0, to: 1, seconds: 2.5, label: 'Move the particles' },
             { type: 'range', key: 't', name: 'time <i>t</i>', min: 0, max: 1, step: 0.01, show: nf.fixed(2) },
             { type: 'choice', key: 'map', name: 'Map', options: { any: 'arbitrary', optimal: 'optimal' } }
           ],
           draw: function (state, width) { ... return nf.svg(width, height, shapes, legend); },   // same input, same picture
           readout: function (state) { return 'Average cost: ...'; },                     // optional line of text
           drag: { key: 'y', value: function (x, y, width) { return ...; } }              // optional, mouse and pen only
         });
       });

   A figure with a play button runs once when it first comes into view, unless the reader asks for reduced motion.
   scripts/notes_stills.ts calls the same draw functions to write the still pictures (maps.svg, ...).

2. Closed blocks. A button opens all derivations of the page, a link into a closed block opens it, and printing opens all.

Colors come from the page theme: assets/theme/note-figures.css for the drawings, manuscript.scss for the controls.
*/
(function (root) {
  'use strict';

  var figures = {};   // name -> description given to nf.add
  var nf = {};        // functions handed to figures.js

  // --- Figure library: registration ---

  nf.add = function (name, figure) { figures[name] = figure; };

  // Draw a figure in its starting state (used for the still pictures).
  nf.still = function (name, width) { return figures[name].draw(Object.assign({}, figures[name].state), width); };
  nf.names = function () { return Object.keys(figures); };

  // --- Figure library: shapes (strings of SVG) ---

  function r(v) { return Math.round(v * 10) / 10; }                      // coordinates, to a tenth of a pixel

  // items: an optional legend, drawn above the shapes (see nf.legend).
  nf.svg = function (width, height, shapes, items) {
    if (items) {
      var legend = nf.legend(0, 0, width, items);
      shapes = legend.shapes + '<g transform="translate(0 ' + legend.height + ')">' + shapes + '</g>';
      height += legend.height;
    }
    return '<svg class="nf-svg" xmlns="http://www.w3.org/2000/svg" width="' + r(width) + '" height="' + r(height) +
      '" viewBox="0 0 ' + r(width) + ' ' + r(height) + '" aria-hidden="true">' + shapes + '</svg>';
  };
  nf.path = function (kind, d) { return '<path class="nf-' + kind + '" d="' + d + '"/>'; };
  nf.line = function (points) {                                          // open line through [x, y] points
    return points.map(function (p, i) { return (i ? 'L' : 'M') + r(p[0]) + ' ' + r(p[1]); }).join('');
  };
  nf.segments = function (pairs) {                                       // separate segments [x1, y1, x2, y2]
    return pairs.map(function (p) { return 'M' + r(p[0]) + ' ' + r(p[1]) + 'L' + r(p[2]) + ' ' + r(p[3]); }).join('');
  };
  nf.dots = function (points, radius) {                                  // many circles as one path
    var arc = 'a' + radius + ' ' + radius + ' 0 1 0 ';
    return points.map(function (p) {
      return 'M' + r(p[0] - radius) + ' ' + r(p[1]) + arc + (2 * radius) + ' 0' + arc + (-2 * radius) + ' 0Z';
    }).join('');
  };
  nf.text = function (x, y, content, kind) {                             // kind: extra class names, e.g. 'nf-end nf-accent'
    return '<text class="nf-text ' + (kind || '') + '" x="' + r(x) + '" y="' + r(y) + '">' + content + '</text>';
  };
  nf.window = function (x, y, width, height, shapes) {                    // shapes, cut off outside a rectangle
    var frame = [x, y, width, height].map(r);
    return '<svg x="' + frame[0] + '" y="' + frame[1] + '" width="' + frame[2] + '" height="' + frame[3] + '" viewBox="' + frame.join(' ') + '">' + shapes + '</svg>';
  };
  // Estimated width of a label in pixels: a browser can measure text, but the script of the still pictures cannot.
  function textWidth(label) {
    var width = 0;
    var small = label.replace(/<tspan class="nf-sub"[^>]*>(.*?)<\/tspan>/g, function (all, s) { width += 6.2 * s.length; return ''; });   // subscripts
    small.replace(/<[^>]*>/g, '').replace(/&[^;]*;/g, '').split('').forEach(function (c) {
      width += /[ijltfr|(),.:′ ]/.test(c) ? 4.9 : /[mwMW%]/.test(c) ? 11.6 : /[A-Z]/.test(c) ? 10 : 7.7;
    });
    return width;
  }
  // Legend with its top left corner at (x, y); it starts a new row when the width is used up. Returns { shapes, height }.
  // Each item is { mark, kind, name }: mark is 'line', 'area', 'dot', 'colors', or 'triangle', and kind is the class of the
  // shape, without 'nf-' (for 'colors', a list of classes). An area has its outline in the class o.edge, if there is one.
  nf.legend = function (x, y, width, items) {
    var ROW = 23, GAP = 20, MARK = 24;                                     // height of a row, space between items, width of a mark
    var left = x, row = 0, shapes = '';
    items.forEach(function (o) {
      var size = MARK + 7 + textWidth(o.name);
      if (left > x && left + size > x + width) { left = x; row++; }
      var middle = y + ROW * row + 11, box = 'M' + r(left) + ' ' + (middle - 6) + 'h' + MARK + 'v12h' + (-MARK) + 'Z';
      if (o.mark === 'line') shapes += nf.path(o.kind, 'M' + r(left) + ' ' + middle + 'h' + MARK);
      if (o.mark === 'area') shapes += nf.path(o.kind, box) + (o.edge ? nf.path(o.edge, box) : '');
      if (o.mark === 'dot') shapes += nf.path(o.kind, nf.dots([[left + MARK / 2, middle]], o.radius || 4)) + (o.edge ? nf.path(o.edge, nf.dots([[left + MARK / 2, middle]], o.radius || 4)) : '');
      if (o.mark === 'colors') shapes += o.kind.map(function (kind, k) { return nf.path(kind, nf.dots([[left + 4 + 8 * k, middle]], 3.5)); }).join('');
      if (o.mark === 'triangle') shapes += nf.path(o.kind, 'M' + r(left + MARK / 2) + ' ' + (middle - 6) + 'l6 11h-12Z');
      shapes += nf.text(left + MARK + 7, middle + 5, o.name, 'nf-ink');
      left += size + GAP;
    });
    return { shapes: shapes, height: ROW * (row + 1) + 8 };
  };
  nf.i = function (s) { return '<tspan class="nf-i">' + s + '</tspan>'; };   // math italic
  nf.b = function (s) { return '<tspan class="nf-b">' + s + '</tspan>'; };   // bold
  nf.P = function (sub) {                                                 // bold P with a subscript, ending a label
    return nf.b('P') + '<tspan class="nf-sub" dy="4">' + nf.i(sub) + '</tspan>';
  };
  nf.scale = function (a, b, from, to) {                                  // linear map of [a, b] onto [from, to]
    return function (v) { return from + (to - from) * (v - a) / (b - a); };
  };
  nf.fixed = function (digits) {                                          // number format with a true minus sign
    return function (v) { return v.toFixed(digits).replace(/^-(?=0?\.?0*$)/, '').replace('-', '−'); };
  };

  // --- Figure library: numbers ---

  // Random numbers with a fixed seed (mulberry32), so that a figure is the same on every visit.
  nf.random = function (seed) {
    function uniform() {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return { uniform: uniform, normal: function () { return nf.ninv(uniform()); } };
  };
  nf.npdf = function (x) { return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI); };   // standard normal density
  // Standard normal distribution function (Abramowitz and Stegun 7.1.26, error below 1.5e-7) and its inverse by bisection.
  nf.ncdf = function (x) {
    var t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
    var tail = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
    tail *= 0.5 * Math.exp(-x * x / 2);
    return x >= 0 ? 1 - tail : tail;
  };
  nf.ninv = function (p) {
    var a = -8, b = 8;                                                    // the root stays between a and b
    for (var k = 0; k < 60; k++) { var m = 0.5 * (a + b); if (nf.ncdf(m) < p) a = m; else b = m; }
    return 0.5 * (a + b);
  };
  nf.interpolate = function (x, xs, ys) {                                 // linear interpolation; xs increasing
    var a = 0, b = xs.length - 1;
    if (x <= xs[a]) return ys[a];
    if (x >= xs[b]) return ys[b];
    while (b - a > 1) { var m = (a + b) >> 1; if (xs[m] <= x) a = m; else b = m; }
    return xs[b] > xs[a] ? ys[a] + (ys[b] - ys[a]) * (x - xs[a]) / (xs[b] - xs[a]) : ys[a];
  };
  nf.ease = function (p) { return p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p); };   // slow start and end

  // --- Without a page (scripts/notes_stills.ts) only the library is needed ---

  if (typeof document === 'undefined') { root.nf = nf; return; }

  // --- Figures on the page ---

  var PAUSE = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" fill="currentColor"/><rect x="9.5" y="2" width="3.5" height="12" fill="currentColor"/></svg>';
  var PLAY = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var count = 0;      // number of controls so far, for their ids

  function element(tag, kind, html) {
    var el = document.createElement(tag);
    el.className = kind;
    if (html) el.innerHTML = html;
    return el;
  }

  // Build one figure inside its placeholder <div class="nf" data-figure="name" data-alt="...">.
  function build(box) {
    var figure = figures[box.getAttribute('data-figure')];
    if (!figure || box.querySelector('.nf-stage')) return;
    var state = Object.assign({}, figure.state);   // current values
    var width = 0;                                 // width of the last drawing
    var refresh = [];                              // functions that bring the controls in line with the state
    var play = null;                               // the play control, if there is one
    var touched = false;                           // the reader has used a control

    var stage = element('div', 'nf-stage');
    stage.setAttribute('role', 'img');
    stage.setAttribute('aria-label', box.getAttribute('data-alt') || '');
    var readout = figure.readout ? element('p', 'nf-readout') : null;
    var controls = element('div', 'nf-controls');

    function draw() {
      if (width > 0) stage.innerHTML = figure.draw(state, width);
      if (readout) readout.innerHTML = figure.readout(state);
      refresh.forEach(function (f) { f(); });
    }
    function change(key, value) { state[key] = value; draw(); }

    // Button that moves one value from its start to its end.
    function playControl(c) {
      var button = element('button', 'otmap-play');
      var frame = 0, begin = 0, first = 0;          // running animation, its start time, and its first progress
      button.type = 'button';
      function label() {
        button.innerHTML = frame ? PAUSE : PLAY;
        button.setAttribute('aria-label', frame ? 'Pause' : c.label);
      }
      function stop() { if (frame) cancelAnimationFrame(frame); frame = 0; label(); }
      function step(now) {
        if (!begin) begin = now;
        var p = Math.min(1, first + (now - begin) / (1000 * c.seconds));
        frame = p < 1 ? requestAnimationFrame(step) : 0;
        change(c.key, c.from + (c.to - c.from) * (c.linear ? p : nf.ease(p)));
        if (p === 1) label();
      }
      function start() {
        var done = (state[c.key] - c.from) / (c.to - c.from);                                 // fraction already covered
        first = done >= 1 ? 0 : c.linear ? done : done < 0.5 ? Math.sqrt(done / 2) : 1 - Math.sqrt((1 - done) / 2);
        begin = 0;
        frame = requestAnimationFrame(step);
        label();
      }
      button.addEventListener('click', function () { touched = true; if (frame) stop(); else start(); });
      label();
      play = { control: c, start: start, stop: stop };
      return button;
    }

    // Slider for one value.
    function rangeControl(c) {
      var id = 'nf-' + (++count);
      var line = element('div', 'otmap-slider', '<label for="' + id + '">' + c.name + '</label><input id="' + id +
        '" type="range" min="' + c.min + '" max="' + c.max + '" step="' + c.step + '"><output for="' + id + '"></output>');
      var input = line.querySelector('input'), output = line.querySelector('output');
      input.addEventListener('input', function () { touched = true; if (play) play.stop(); change(c.key, Number(input.value)); });
      refresh.push(function () {
        input.value = String(state[c.key]);
        output.textContent = c.show(state[c.key], state);
        input.setAttribute('aria-valuetext', c.say ? c.say(state[c.key], state) : c.show(state[c.key], state));
      });
      return line;
    }

    // Choice among a few options (radio buttons).
    function choiceControl(c) {
      var name = 'nf-' + (++count);
      var set = element('div', 'nf-choice', '<span class="nf-choice-name" id="' + name + '">' + c.name + '</span>' + Object.keys(c.options).map(function (key) {
        return '<label><input type="radio" name="' + name + '" value="' + key + '"><span>' + c.options[key] + '</span></label>';
      }).join(''));
      set.setAttribute('role', 'radiogroup');       // not a <fieldset>, whose <legend> Safari puts on a line of its own
      set.setAttribute('aria-labelledby', name);
      set.addEventListener('change', function (e) {
        touched = true;
        state[c.key] = e.target.value;
        if (play && c.replay && !still) { play.stop(); state[play.control.key] = play.control.from; play.start(); }   // show the new choice moving
        draw();
      });
      refresh.push(function () {
        Array.prototype.forEach.call(set.querySelectorAll('input'), function (input) { input.checked = input.value === state[c.key]; });
      });
      return set;
    }

    // A play button and the sliders share rows: the button sits to the left of the slider that follows it.
    var row = null;
    figure.controls.forEach(function (c) {
      if (c.type === 'choice') { controls.appendChild(choiceControl(c)); row = null; return; }
      if (!row || c.type === 'play' || row.querySelector('input')) { row = element('div', 'otmap-controls'); controls.appendChild(row); }
      row.appendChild(c.type === 'play' ? playControl(c) : rangeControl(c));
    });

    // Dragging inside the drawing, with a mouse or a pen; fingers scroll the page and use the slider.
    if (figure.drag) {
      var move = function (e) {
        var frame = stage.getBoundingClientRect();
        var value = figure.drag.value(e.clientX - frame.left, e.clientY - frame.top, width);
        if (value !== null) { touched = true; change(figure.drag.key, value); }
      };
      stage.classList.add('is-draggable');
      stage.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'touch' || e.button !== 0) return;
        e.preventDefault();
        stage.setPointerCapture(e.pointerId);
        move(e);
      });
      stage.addEventListener('pointermove', function (e) { if (stage.hasPointerCapture(e.pointerId)) move(e); });
    }

    box.appendChild(stage);
    if (readout) box.appendChild(readout);
    box.appendChild(controls);

    // Draw at the width of the column, now and when it changes. A figure in a closed block has no width until it opens.
    function resize() {
      var w = Math.floor(box.clientWidth);
      if (w > 0 && w !== width) { width = w; draw(); }
    }
    var still = reduce && reduce.matches;
    if (play && !still && 'IntersectionObserver' in window) {
      state[play.control.key] = play.control.from;   // wait at the start until the figure is on screen
      var watch = new IntersectionObserver(function (entries) {
        if (!entries[entries.length - 1].isIntersecting) return;
        watch.disconnect();
        if (!touched) play.start();
      }, { threshold: 0.55 });
      watch.observe(stage);
    }
    if (play) window.addEventListener('beforeprint', function () {   // on paper, a figure that has not run yet shows its end
      if (!touched) { play.stop(); change(play.control.key, figure.state[play.control.key]); }
    });
    resize();
    if (!width) draw();                              // controls and readout, before the first drawing
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(box); else window.addEventListener('resize', resize);
  }

  // --- Closed blocks ---

  function blocks() { return Array.prototype.slice.call(document.querySelectorAll('.note-more')); }

  // The button under the introduction: opens every derivation, or closes them when all are open.
  function openAll(button) {
    function all() { return blocks().every(function (b) { return b.open; }); }
    function label() { button.textContent = all() ? 'Close all derivations' : 'Open all derivations'; }
    button.addEventListener('click', function () { var open = !all(); blocks().forEach(function (b) { b.open = open; }); label(); });
    blocks().forEach(function (b) { b.addEventListener('toggle', label); });
    label();
    button.hidden = false;
  }

  // Open the closed blocks around the target of a link such as #eq-dual, then show the target.
  function openTarget() {
    var target = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (!target) return;
    var opened = false;
    for (var el = target; el; el = el.parentElement) {
      if (el.tagName === 'DETAILS' && !el.open) { el.open = true; opened = true; }
    }
    if (opened) target.scrollIntoView();
  }

  // --- Start ---

  function init() {
    var queue = root.NoteFigures || [];
    root.NoteFigures = { push: function (f) { f(nf); } };                 // figures.js may still come later
    queue.forEach(function (f) { f(nf); });
    Array.prototype.forEach.call(document.querySelectorAll('.nf[data-figure]'), build);
    var button = document.querySelector('.note-open-all');
    if (button && blocks().length) openAll(button);
    openTarget();
    window.addEventListener('hashchange', openTarget);
    // On paper, every block is open; afterwards, the page returns to how the reader left it.
    var opened = [];
    window.addEventListener('beforeprint', function () {
      opened = blocks().filter(function (b) { return !b.open; });
      opened.forEach(function (b) { b.open = true; });
    });
    window.addEventListener('afterprint', function () {
      opened.forEach(function (b) { b.open = false; });
      opened = [];
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(globalThis);
