/*
 * @author: Mohammad Al-Jarrah
 *
 * Deck helpers for the Prime Video talk.
 * Beamer's \item<n-> has no Markdown equivalent, so a list item is written as
 * "- [text]{.li .fragment fragment-index=n}" and this script moves the overlay
 * classes from the span onto its parent <li>, so the bullet fades with the text.
 */
(function () {
  // --- Move fragment classes from <span class="li"> to the enclosing <li> ---
  function liftListFragments() {
    document.querySelectorAll('span.li').forEach(function (span) {
      var li = span.closest('li');
      if (!li) return;
      span.classList.forEach(function (c) {
        if (c !== 'li') li.classList.add(c);       // copy overlay classes
      });
      var idx = span.getAttribute('data-fragment-index');
      if (idx !== null) li.setAttribute('data-fragment-index', idx);
      span.className = '';                          // the span is now inert
      span.removeAttribute('data-fragment-index');
    });
  }

  liftListFragments();

  // --- Re-sync reveal.js once it is ready, so it sees the moved fragments ---
  function resync() { if (window.Reveal && Reveal.isReady && Reveal.isReady()) Reveal.sync(); }
  if (window.Reveal && Reveal.on) {
    Reveal.on('ready', resync);
  }
  resync();

  // --- Uncounted slides (data-visibility="uncounted"): outlines repeat the previous slide's number; ---
  // --- the thank-you and backup slides show no number                                               ---
  function hideUncountedNumber() {
    var num = document.querySelector('.reveal .slide-number'), cur = window.Reveal && Reveal.getCurrentSlide && Reveal.getCurrentSlide();
    if (!num || !cur) return;
    var uncounted = cur.getAttribute('data-visibility') === 'uncounted';
    if (uncounted && cur.classList.contains('outline')) {
      var a = num.querySelector('.slide-number-a');
      if (a) a.textContent = String(Reveal.getSlidePastCount());   // counted slides before it = number of the previous slide
      num.style.visibility = '';
    } else {
      num.style.visibility = uncounted ? 'hidden' : '';
    }
  }
  if (window.Reveal && Reveal.on) {
    Reveal.on('ready', hideUncountedNumber);
    Reveal.on('slidechanged', hideUncountedNumber);
  }
  hideUncountedNumber();
})();
