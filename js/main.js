(function () {
  'use strict';

  var reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ===== ABOUT PIN-SCROLL (disabled under reduced motion) ===== */
  (function () {
    const spacer = document.querySelector('.about-pin-spacer');
    const blocks = Array.from(document.querySelectorAll('.about-sticky .about-block'));
    if (!spacer || !blocks.length) return;

    const SCROLL_PER_BLOCK = window.innerHeight * 0.9;
    const TOTAL_EXTRA = SCROLL_PER_BLOCK * blocks.length + window.innerHeight * 0.3;
    let pinActive = false;

    function easeOutCubic(t) {
      return 1 - Math.pow(1 - t, 3);
    }

    function setHeight() {
      spacer.style.height = (window.innerHeight + TOTAL_EXTRA) + 'px';
    }

    function update() {
      const scrolled = -spacer.getBoundingClientRect().top;
      blocks.forEach(function (block, i) {
        var start = i * SCROLL_PER_BLOCK;
        var end = start + SCROLL_PER_BLOCK * 0.65;
        var p = Math.max(0, Math.min(1, (scrolled - start) / (end - start)));
        var eased = easeOutCubic(p);
        block.style.transform = 'translateY(' + ((1 - eased) * 100) + 'vh)';
      });
    }

    function enablePin() {
      if (pinActive) return;
      pinActive = true;
      setHeight();
      update();
      window.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', onResize);
    }

    function disablePin() {
      if (!pinActive) return;
      pinActive = false;
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', onResize);
      spacer.style.height = '';
      blocks.forEach(function (block) { block.style.transform = ''; });
    }

    function onResize() { setHeight(); update(); }

    function applyMotionMode() {
      if (reduceMotionQuery.matches) disablePin();
      else enablePin();
    }

    applyMotionMode();
    reduceMotionQuery.addEventListener('change', applyMotionMode);
  })();

  /* ===== SCROLL REVEAL =====
     IntersectionObserver was tried first here, but it proved unreliable
     in testing: its callback sometimes never fires at all after a scroll,
     which with opacity:0 as the CSS default would hide real content
     (headings, the recruit message, whole sections) permanently. An
     entrance effect must never be able to make content disappear for
     good, so this reads each element's own position directly on every
     scroll/resize tick instead. That cannot silently fail: the class is
     applied from the element's actual, current rect, not from an
     observer callback that may or may not run. */
  (function () {
    const targets = Array.from(document.querySelectorAll('.reveal, .weld-seam'));
    if (!targets.length) return;

    if (reduceMotionQuery.matches) {
      targets.forEach(function (el) { el.classList.add('in'); });
      return;
    }

    let pending = targets.slice();

    function check() {
      const vh = window.innerHeight;
      pending = pending.filter(function (el) {
        const rect = el.getBoundingClientRect();
        const margin = el.classList.contains('weld-seam') ? 200 : 60;
        if (rect.top < vh - margin) {
          el.classList.add('in');
          return false;
        }
        return true;
      });
      if (!pending.length) {
        window.removeEventListener('scroll', check);
        window.removeEventListener('resize', check);
        clearInterval(safety);
      }
    }

    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    // Belt-and-suspenders: some layout changes (webfonts swapping in,
    // images loading and pushing content) move elements without firing
    // a scroll or resize event. A slow poll catches those too, and it
    // clears itself the moment nothing is left pending.
    const safety = setInterval(check, 1000);
  })();
})();