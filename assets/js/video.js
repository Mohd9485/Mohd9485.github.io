/* The Lorenz 63 video on the home page (Figure 2).
   The page shows a still until the reader presses play, clicks the still, or moves the slider; only then is the
   video file requested (one per theme, written by scripts/lorenz63_video.py). The slider is in model time t.
   The controls share Figure 1's classes (otmap-controls, otmap-play, otmap-slider in assets/theme/manuscript.scss).
   Data attributes on the root: data-light and data-dark (video files), data-rate (model time per second of video),
   data-end (model time at the end), data-still (model time of the still). */
(function () {
  'use strict';

  var PAUSE = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" fill="currentColor"/><rect x="9.5" y="2" width="3.5" height="12" fill="currentColor"/></svg>';
  var PLAY = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>';
  var count = 0;

  function build(root) {
    var stage = root.querySelector('.ms-video-stage');
    var controls = root.querySelector('.otmap-controls');
    if (!stage || !controls || !document.createElement('video').canPlayType('video/mp4')) return;
    var RATE = Number(root.getAttribute('data-rate'));   // model time per second of video
    var END = Number(root.getAttribute('data-end'));     // model time at the end; the last frame is then held
    var id = 'ms-video-time-' + (++count);
    controls.innerHTML =
      '<button type="button" class="otmap-play"></button>' +
      '<div class="otmap-slider"><label for="' + id + '">time <i>t</i></label>' +
      '<input id="' + id + '" type="range" min="0" max="' + END + '" step="0.1">' +
      '<output for="' + id + '"></output></div>';
    var btn = controls.querySelector('button');
    var input = controls.querySelector('input');
    var output = controls.querySelector('output');

    var time = Number(root.getAttribute('data-still'));  // model time on screen
    var fresh = true;                                    // nothing played or moved yet: play starts from the beginning
    var playing = false, visible = true, video = null, raf = 0;

    function show(t) {
      time = Math.min(END, Math.max(0, t));
      input.value = String(time);
      output.textContent = time.toFixed(1);
      input.setAttribute('aria-valuetext', 'model time ' + time.toFixed(1));
    }
    function label() {
      btn.innerHTML = playing ? PAUSE : PLAY;
      btn.setAttribute('aria-label', playing ? 'Pause the video' : 'Play the video');
    }
    function source() {
      return root.getAttribute(document.body.classList.contains('quarto-dark') ? 'data-dark' : 'data-light');
    }
    // The slider follows the video while it plays.
    function follow() {
      raf = 0;
      if (!playing || !visible) return;
      if (!video.seeking && video.readyState > 1) show(video.currentTime * RATE);
      raf = requestAnimationFrame(follow);
    }
    function run() {
      if (!playing || !visible) return;
      var started = video.play();
      if (started && started.catch) started.catch(function () {});   // interrupted by a pause or a new file
      if (!raf) raf = requestAnimationFrame(follow);
    }
    // Put the video at the time on screen; it replaces the still once that frame is ready.
    function seek() {
      if (video.readyState > 0) video.currentTime = time / RATE;
    }
    function load() {
      if (video) return;
      video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.preload = 'auto';
      video.setAttribute('aria-hidden', 'true');   // the still behind it carries the description
      video.addEventListener('loadedmetadata', seek);
      video.addEventListener('seeked', function () { video.classList.add('is-ready'); });
      video.addEventListener('ended', function () { show(END); setPlaying(false); });
      video.addEventListener('error', function () {
        controls.innerHTML = '<p class="otmap-nojs">The video did not load. <a href="' + source() + '">Open the file</a>.</p>';
      });
      video.src = source();
      stage.appendChild(video);
      video.load();
    }
    // iOS draws a frame only after the video has played once, so start it and stop at the time on screen.
    function wake() {
      var started = video.play();
      if (started && started.then) started.then(function () { if (!playing) { video.pause(); seek(); } }, function () {});
    }
    function setPlaying(on) {
      playing = on;
      label();
      if (!on) { if (video) video.pause(); return; }
      if (fresh || time >= END) show(0);
      fresh = false;
      load();
      seek();
      run();
    }

    btn.addEventListener('click', function () { setPlaying(!playing); });
    stage.addEventListener('click', function () { setPlaying(!playing); });
    input.addEventListener('input', function () {
      if (playing) setPlaying(false);
      fresh = false;
      show(Number(input.value));
      if (video) seek(); else { load(); wake(); }
    });
    // Keyboard: the slider has fine steps for dragging; arrows move 0.3 (half a second of video) and Page Up/Down 1.5.
    input.addEventListener('keydown', function (e) {
      var d = { ArrowRight: 0.3, ArrowUp: 0.3, ArrowLeft: -0.3, ArrowDown: -0.3, PageUp: 1.5, PageDown: -1.5 }[e.key];
      if (!d) return;
      e.preventDefault();
      input.value = String(Math.min(END, Math.max(0, Number(input.value) + d)));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // Pause while the video is off screen.
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[entries.length - 1].isIntersecting;
        if (!playing) return;
        if (visible) run(); else video.pause();
      }).observe(stage);
    }
    // Theme switch: load the other file and stay at the same time.
    new MutationObserver(function () {
      if (!video || video.getAttribute('src') === source()) return;
      video.classList.remove('is-ready');
      video.src = source();
      video.load();
      run();
    }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

    show(time);
    label();
  }

  function init() { Array.prototype.forEach.call(document.querySelectorAll('[data-video]'), build); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
