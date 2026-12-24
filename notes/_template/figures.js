/*
@author: Mohammad Al-Jarrah

Figures of the note "Title of the note". assets/js/notes.js draws them and explains the format; its functions are in nf.
Longer examples are in notes/triangular-transport/figures.js.

    first    particles on a line move from a wide distribution to a narrow one
*/
(globalThis.NoteFigures = globalThis.NoteFigures || []).push(function (nf) {
  'use strict';

  // --- Figure "first" ---

  var random = nf.random(1);                                              // fixed seed: the same particles on every visit
  var START = [];                                                         // positions at the start
  for (var i = 0; i < 60; i++) START.push(random.normal());

  function T(z) { return 1.5 + 0.4 * z; }                                 // where the map sends the point z

  nf.add('first', {
    state: { t: 1 },
    controls: [
      { type: 'play', key: 't', from: 0, to: 1, seconds: 2, label: 'Move the particles' },
      { type: 'range', key: 't', name: 'time <i>t</i>', min: 0, max: 1, step: 0.01, show: nf.fixed(2) }
    ],
    draw: function (state, width) {
      var X = nf.scale(-3.2, 3.2, 0, width);                              // position on the line -> pixels
      var points = START.map(function (z) { return [X((1 - state.t) * z + state.t * T(z)), 50]; });
      return nf.svg(width, 90,
        nf.path('axis', nf.line([[0, 50], [width, 50]])) + nf.path('few', nf.dots(points, 4)) +
        nf.text(width, 80, nf.i('z'), 'nf-end'));
    }
  });
});
