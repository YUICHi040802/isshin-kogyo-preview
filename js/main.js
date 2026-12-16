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

  /* ===== アニメーションの準備 =====
     見出しを1文字ずつに分けたり、写真に緑のバーを入れたりして、
     「隠してから出す」ための印（クラス）を付ける。
     印が付くのはこの処理が動いたときだけなので、JSが止まっても内容は消えない。
     「動きを減らす」設定の人には何もしない。 */
  var canAnimate = !reduceMotionQuery.matches;

  function splitChars(el) {
    if (el.dataset.split) return;
    el.dataset.split = '1';
    var index = 0;
    // 読み上げソフト向けに、元の文章をまとめて1つ残しておく
    var label = document.createElement('span');
    label.className = 'sr-only';
    label.textContent = el.textContent.replace(/\s+/g, ' ').trim();

    (function walk(node) {
      Array.from(node.childNodes).forEach(function (child) {
        if (child.nodeType === 3) {
          var text = child.textContent.replace(/\s+/g, ' ');
          if (!text.trim()) return;
          var frag = document.createDocumentFragment();
          Array.from(text).forEach(function (ch) {
            if (ch === ' ') {
              frag.appendChild(document.createTextNode(' '));
              return;
            }
            var s = document.createElement('span');
            s.className = 'char';
            s.setAttribute('aria-hidden', 'true');
            s.style.setProperty('--ci', index++);
            s.textContent = ch;
            frag.appendChild(s);
          });
          child.replaceWith(frag);
        } else if (child.nodeType === 1 && child.tagName !== 'BR' && child.tagName !== 'RUBY') {
          walk(child);
        }
      });
    })(el);
    el.appendChild(label);
  }

  if (canAnimate) {
    // ファーストビューの大きな見出し：読み込んですぐ1文字ずつ現れる
    document.querySelectorAll('.hero-company-name, .page-hero-title, .hero-heading').forEach(function (el) {
      splitChars(el);
      el.classList.add('is-split');
    });

    // 各セクションの見出し：スクロールで1文字ずつ現れる
    document.querySelectorAll(
      '.section-title, .contact-title, .message-heading, .service-detail-title,' +
      '.feature-left-text h2, .strengths-left h2, .job-left h3, .strength-title'
    ).forEach(function (el) {
      splitChars(el);
      el.classList.add('anim-chars');
    });

    // 写真：緑のバーが横切って現れる
    document.querySelectorAll(
      '.work-card, .service-detail-img, .feature-left, .job-right,' +
      '.team-img-placeholder, .strengths-right, .map-placeholder'
    ).forEach(function (el) {
      var bar = document.createElement('span');
      bar.className = 'mask-bar';
      bar.setAttribute('aria-hidden', 'true');
      el.appendChild(bar);
      el.classList.add('anim-mask');
    });

    // リスト・表・フォーム：上から順番に現れる
    document.querySelectorAll(
      '.service-list, .flow-steps, .info-table tbody, .history-list, .faq,' +
      '.schedule-items, .strengths-tags, .contact-form, .news-items, .strength-list, .news-list'
    ).forEach(function (el) {
      Array.from(el.children).forEach(function (child, i) {
        child.classList.add('stagger-item');
        child.style.setProperty('--si', i);
      });
      el.classList.add('anim-stagger');
    });
  }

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
    const targets = Array.from(document.querySelectorAll('.reveal, .weld-seam, .anim-chars, .anim-mask, .anim-stagger'));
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

  /* ===== スクロールに合わせた動き（全ページ共通） =====
     - ヘッダー：下に読み進めると隠れ、上に戻すと出てくる
     - 読んだ量を示す緑の線
     - 写真や背景が少しずれて動く（奥行きを出す） */
  (function () {
    const header = document.querySelector('.site-header');
    let bar = null;
    if (header) {
      const progress = document.createElement('div');
      progress.className = 'scroll-progress';
      progress.setAttribute('aria-hidden', 'true');
      bar = document.createElement('span');
      progress.appendChild(bar);
      header.appendChild(progress);
      // キーボードで操作している人のために、ヘッダー内に移動したら必ず表示する
      header.addEventListener('focusin', function () { header.classList.remove('is-hidden'); });
    }

    const parallaxImgs = canAnimate
      ? Array.from(document.querySelectorAll('.service-detail-img img, .feature-left img'))
      : [];
    const pageHero = canAnimate ? document.querySelector('.page-hero') : null;
    // 選ばれる理由：背景の英字とグランジ質感を、スクロールに合わせて違う速さで動かす（奥行き）
    const strength = canAnimate ? document.querySelector('.strength') : null;
    const strengthText = strength ? strength.querySelector('.strength-bg-text') : null;
    const strengthGrid = strength ? strength.querySelector('.strength-grunge') : null;

    let lastY = window.scrollY;
    let ticking = false;

    function frame() {
      ticking = false;
      const y = window.scrollY;
      const vh = window.innerHeight;
      const max = document.documentElement.scrollHeight - vh;

      if (bar) bar.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';

      if (header && canAnimate && !header.classList.contains('is-open')) {
        if (y <= 240) {
          header.classList.remove('is-hidden');
          lastY = y;
        } else if (Math.abs(y - lastY) > 6) {
          header.classList.toggle('is-hidden', y > lastY);
          lastY = y;
        }
      }

      parallaxImgs.forEach(function (img) {
        const r = img.parentElement.getBoundingClientRect();
        if (r.bottom < 0 || r.top > vh) return;
        const offset = (r.top + r.height / 2 - vh / 2) * -0.08;
        img.style.transform = 'translate3d(0,' + offset.toFixed(1) + 'px,0) scale(1.15)';
      });

      if (strength && strengthText) {
        const r = strength.getBoundingClientRect();
        if (r.top < vh * 1.1) strength.classList.add('is-near');
        if (r.bottom > 0 && r.top < vh) {
          // セクションが画面に入ってから出るまでの進み具合（0〜1）
          const t = (vh - r.top) / (vh + r.height);
          strengthText.style.setProperty('--bg-x', ((0.45 - t) * vh * 0.9).toFixed(1) + 'px');
          if (strengthGrid) strengthGrid.style.setProperty('--grid-y', ((t - 0.5) * -80).toFixed(1) + 'px');
        }
      }

      if (pageHero && y < vh * 1.2) {
        pageHero.style.backgroundPositionY = 'calc(50% + ' + (y * 0.35).toFixed(1) + 'px)';
      }
    }

    function onScroll() {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(frame);
      }
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    frame();
  })();

  /* ===== 選ばれる理由のカード：マウスの位置に合わせて少し傾く =====
     マウスで操作できる端末だけ。スマホ・動きを減らす設定では何もしない。 */
  (function () {
    if (!canAnimate || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    document.querySelectorAll('.strength-card').forEach(function (card) {
      card.addEventListener('pointermove', function (e) {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        card.style.setProperty('--ry', (x * 10).toFixed(2) + 'deg');
        card.style.setProperty('--rx', (y * -8).toFixed(2) + 'deg');
      });
      card.addEventListener('pointerleave', function () {
        card.style.removeProperty('--ry');
        card.style.removeProperty('--rx');
      });
    });
  })();

  /* ===== スマホ用メニュー（全ページ共通） ===== */
  (function () {
    const header = document.querySelector('.site-header');
    const toggle = document.querySelector('.menu-toggle');
    if (!header || !toggle) return;
    const label = toggle.querySelector('.menu-toggle-label');

    function setOpen(open) {
      header.classList.toggle('is-open', open);
      document.body.classList.toggle('menu-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (label) label.textContent = open ? '閉じる' : 'メニュー';
    }

    toggle.addEventListener('click', function () {
      setOpen(!header.classList.contains('is-open'));
    });
    // メニュー内のリンクを押したら閉じる（同じページ内の移動でも閉じるように）
    header.querySelectorAll('.global-nav a').forEach(function (a) {
      a.addEventListener('click', function () { setOpen(false); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && header.classList.contains('is-open')) {
        setOpen(false);
        toggle.focus();
      }
    });
    // パソコン幅に戻ったら、開いたままの状態を解除する
    window.matchMedia('(min-width: 901px)').addEventListener('change', function (e) {
      if (e.matches) setOpen(false);
    });
  })();

  /* ===== 施工実績の絞り込み（works.html） ===== */
  (function () {
    const buttons = Array.from(document.querySelectorAll('.works-filter-btn'));
    const cards = Array.from(document.querySelectorAll('.work-card[data-cat]'));
    if (!buttons.length || !cards.length) return;

    buttons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const filter = btn.dataset.filter;
        buttons.forEach(function (b) {
          b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
        });
        cards.forEach(function (card) {
          const show = filter === 'all' || card.dataset.cat === filter;
          card.hidden = !show;
          // 絞り込みで出てきたカードが透明のまま残らないようにする
          if (show) card.classList.add('in');
        });
      });
    });
  })();

  /* ===== お問い合わせフォーム（contact.html） =====
     送信の仕組み（メールが届く設定）はまだ組み込んでいない。
     入力チェックだけ行い、試作版であることを画面に表示する。 */
  (function () {
    const form = document.getElementById('contact-form');
    if (!form) return;
    const status = document.getElementById('form-status');

    // 採用ページから来たときは「採用について」を最初から選んでおく
    const type = new URLSearchParams(window.location.search).get('type');
    const select = form.querySelector('select[name="type"]');
    if (type && select && select.querySelector('option[value="' + type + '"]')) {
      select.value = type;
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      // 見えない欄（迷惑メール対策）に入力があれば、自動プログラムとみなして何もしない
      const hp = form.querySelector('input[name="website"]');
      if (hp && hp.value) return;
      const fields = Array.from(form.querySelectorAll('input:not([name="website"]), select, textarea'));
      let firstInvalid = null;
      fields.forEach(function (field) {
        const ok = field.checkValidity();
        field.setAttribute('aria-invalid', ok ? 'false' : 'true');
        if (!ok && !firstInvalid) firstInvalid = field;
      });

      if (firstInvalid) {
        status.classList.add('is-error');
        status.textContent = '入力されていない項目、または正しくない項目があります。赤い枠の項目をご確認ください。';
        firstInvalid.focus();
        return;
      }

      status.classList.remove('is-error');
      status.textContent = '入力内容に問題はありません。※現在は試作版のため、送信はされません。お急ぎの方はお電話でご連絡ください。';
    });
  })();
})();