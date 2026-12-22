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
      '.feature-left-text h2, .strengths-left h2, .job-text h3'
    ).forEach(function (el) {
      splitChars(el);
      el.classList.add('anim-chars');
    });

    // 写真：緑のバーが横切って現れる
    document.querySelectorAll(
      '.work-card, .service-detail-img, .feature-left,' +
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
      '.schedule-items, .strengths-tags, .contact-form, .news-items, .news-list'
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
    // 最初の確認で全部が画面内に入っていた場合（短いページ・縦長の画面）でも
    // エラーにならないよう、タイマーの入れ物を先に用意しておく
    let safety = null;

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
        if (safety) clearInterval(safety);
      }
    }

    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    // Belt-and-suspenders: some layout changes (webfonts swapping in,
    // images loading and pushing content) move elements without firing
    // a scroll or resize event. A slow poll catches those too, and it
    // clears itself the moment nothing is left pending.
    if (pending.length) safety = setInterval(check, 1000);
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

      if (pageHero && y < vh * 1.2) {
        // 画像の縦位置（CSSの --hero-y）は残したまま、スクロール分だけ足す
        pageHero.style.setProperty('--hero-shift', (y * 0.35).toFixed(1) + 'px');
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

  /* ===== 選ばれる理由（トップページ）：dono.co.jp のサービス欄を参考にした切り替え =====
     - パソコン（横901px以上・縦620px以上・動きOK）：.is-pin
       セクションを画面に固定し、スクロール量に合わせて1項目ずつ開く。
     - それ以外（スマホ・低い画面・動きを減らす設定）：.is-flow
       全項目を縦に並べ、各項目が画面に入るのに合わせて写真と文章が現れる。 */
  (function () {
    const sec = document.querySelector('[data-st-sec]');
    if (!sec) return;
    const list = sec.querySelector('[data-st]');
    const rows = Array.from(sec.querySelectorAll('[data-st-row]'));
    const grunge = sec.querySelector('.strength-grunge');
    const n = rows.length;
    if (!list || !n) return;
    sec.style.setProperty('--st-n', n);

    let mode = '';
    let open = -1;
    function clamp01(v) { return Math.max(0, Math.min(1, v)); }

    // 開いている行に合わせて、各行の位置（--y）と開いた行の高さ（--st-open）を計算する
    function layout() {
      if (mode !== 'pin') return;
      const c = window.innerHeight * 0.09; // CSS の --st-c（9vh）と同じ値
      const openH = Math.max(c * 3, list.clientHeight - (n - 1) * c);
      sec.style.setProperty('--st-open', openH.toFixed(1) + 'px');
      rows.forEach(function (row, k) {
        const y = k * c + (k > open ? openH - c : 0);
        row.style.setProperty('--y', y.toFixed(1) + 'px');
      });
    }

    function setOpen(i) {
      if (i === open) return;
      open = i;
      rows.forEach(function (row, k) {
        const on = k === i;
        row.classList.toggle('is-open', on);
        row.querySelector('.st-name button').setAttribute('aria-expanded', on ? 'true' : 'false');
        // 閉じている行の中身は、キーボード操作や読み上げでも飛ばす
        const panel = row.querySelector('.st-panel');
        if (on) panel.removeAttribute('inert'); else panel.setAttribute('inert', '');
        if (!on) row.style.setProperty('--sl', 0);
      });
      layout();
    }

    function update() {
      const vh = window.innerHeight;
      if (mode === 'pin') {
        const r = sec.getBoundingClientRect();
        if (r.top > vh || r.bottom < 0) return;
        const p = clamp01(-r.top / Math.max(1, r.height - vh)) * n;
        const i = Math.min(n - 1, Math.floor(p));
        setOpen(i);
        rows[i].style.setProperty('--sl', Math.min(1, p - i).toFixed(3));
        // 背景の質感も少しだけ動かして奥行きを出す
        if (grunge) grunge.style.setProperty('--grid-y', ((p / n - 0.5) * -60).toFixed(1) + 'px');
        return;
      }
      let best = -1;
      let bestD = Infinity;
      rows.forEach(function (row, k) {
        const b = row.getBoundingClientRect();
        if (b.bottom < -vh * 0.2 || b.top > vh * 1.2) return;
        if (canAnimate) {
          row.style.setProperty('--sp', clamp01((vh * 0.92 - b.top) / (vh * 0.55)).toFixed(3));
          row.style.setProperty('--sp2', clamp01((vh * 0.8 - b.top) / (vh * 0.55)).toFixed(3));
          row.style.setProperty('--sl', clamp01((vh * 0.6 - b.top) / Math.max(1, b.height)).toFixed(3));
        }
        const d = Math.abs(b.top + Math.min(b.height, vh) / 2 - vh / 2);
        if (b.top < vh * 0.75 && b.bottom > vh * 0.25 && d < bestD) { bestD = d; best = k; }
      });
      rows.forEach(function (row, k) { row.classList.toggle('is-on', k === best); });
    }

    function setMode() {
      const pin = canAnimate && window.innerWidth >= 901 && window.innerHeight >= 620;
      const next = pin ? 'pin' : 'flow';
      if (next !== mode) {
        mode = next;
        sec.classList.toggle('is-pin', pin);
        sec.classList.toggle('is-flow', !pin);
        open = -1;
        if (pin) {
          rows.forEach(function (row) { row.classList.remove('is-on'); });
          setOpen(0);
        } else {
          rows.forEach(function (row) {
            row.classList.remove('is-open');
            row.querySelector('.st-name button').setAttribute('aria-expanded', 'true');
            row.querySelector('.st-panel').removeAttribute('inert');
            row.style.removeProperty('--y');
            const v = canAnimate ? 0 : 1;
            row.style.setProperty('--sp', v);
            row.style.setProperty('--sp2', v);
            row.style.setProperty('--sl', v);
          });
        }
      }
      layout();
      update();
    }

    // パソコンで項目名を押したら、その項目が開く位置までスクロールする
    rows.forEach(function (row, k) {
      row.querySelector('.st-name button').addEventListener('click', function () {
        if (mode !== 'pin') return;
        const top = sec.getBoundingClientRect().top + window.scrollY +
          (k + 0.35) / n * (sec.offsetHeight - window.innerHeight);
        window.scrollTo({ top: top, behavior: 'smooth' });
      });
    });

    let ticking = false;
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; update(); });
    }, { passive: true });
    window.addEventListener('resize', setMode);
    setMode();
  })();

  /* ===== 採用ページ「仕事の特徴」：溶接の線がつなぐ演出 =====
     - 縦線：画面の6割の高さを基準に、読み進めた分だけ緑の線が伸びる（--fill）
     - 線がつなぎ目に届いた項目：.is-lit（火花・番号が光る・写真がカラーに）
     - 画面に入った項目：.is-in（写真と文章がすべり込み、文章が1文ずつ現れる）
     - 写真：スクロールに合わせてゆっくり寄る（--zoom）
     動きを減らす設定では何もしない（CSSの初期状態のまま、全部表示される）。 */
  (function () {
    const sec = document.querySelector('[data-job]');
    if (!sec || !canAnimate) return;
    const wrap = sec.querySelector('.job-items');
    const line = sec.querySelector('.job-line');
    const items = Array.from(sec.querySelectorAll('.job-item'));
    if (!wrap || !line || !items.length) return;

    // 文章を1文ずつに分ける（改行<br>と「。」の位置で区切る）
    sec.querySelectorAll('.job-text p').forEach(function (p) {
      const parts = [];
      p.innerHTML.split(/<br\s*\/?>/i).forEach(function (seg) {
        seg.replace(/。/g, '。\u0000').split('\u0000').forEach(function (x) {
          if (x.trim()) parts.push(x.trim());
        });
      });
      p.innerHTML = parts.map(function (x, i) {
        return '<span class="job-ln" style="--li:' + i + '"><span>' + x + '</span></span>';
      }).join('');
    });

    // つなぎ目に火花を8本ずつ入れる
    items.forEach(function (item) {
      const node = item.querySelector('.job-node');
      if (!node) return;
      for (let k = 0; k < 8; k++) {
        const sp = document.createElement('span');
        sp.className = 'job-spark';
        sp.style.setProperty('--a', (k * 45 + (k % 2 ? 12 : -8)) + 'deg');
        sp.style.setProperty('--d', (34 + (k % 3) * 10) + 'px');
        sp.style.setProperty('--k', k);
        node.appendChild(sp);
      }
    });

    sec.classList.add('is-anim');

    function clamp01(v) { return Math.max(0, Math.min(1, v)); }

    function update() {
      const vh = window.innerHeight;
      const wr = wrap.getBoundingClientRect();
      if (wr.bottom < -vh || wr.top > vh * 2) return;
      const lr = line.getBoundingClientRect();
      const fillPx = Math.max(0, Math.min(lr.height, vh * 0.6 - lr.top));
      line.style.setProperty('--fill', (fillPx / Math.max(1, lr.height)).toFixed(4));
      line.style.setProperty('--fill-px', fillPx.toFixed(1) + 'px');
      // 先端の光は、線が伸びている途中だけ見せる
      line.style.setProperty('--tip', fillPx > 0 && fillPx < lr.height ? 1 : 0);

      items.forEach(function (item) {
        const r = item.getBoundingClientRect();
        if (r.top < vh * 0.82) item.classList.add('is-in');
        const node = item.querySelector('.job-node');
        const nr = node.getBoundingClientRect();
        const nodeY = nr.top + nr.height / 2 - lr.top;
        if (fillPx >= nodeY - 2) item.classList.add('is-lit');
        const img = item.querySelector('.job-photo img');
        if (img && r.bottom > 0 && r.top < vh) {
          const q = clamp01((vh - r.top) / (vh + r.height));
          img.style.setProperty('--zoom', (1.16 - 0.16 * q).toFixed(4));
        }
      });
    }

    let ticking = false;
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () { ticking = false; update(); });
    }, { passive: true });
    window.addEventListener('resize', update);
    update();
    // 画像の読み込みなどで位置がずれても追いつけるように、ゆっくり見直す
    const safety = setInterval(function () {
      update();
      if (items.every(function (it) { return it.classList.contains('is-lit'); })) clearInterval(safety);
    }, 1000);
  })();

  /* ===== よくある質問：なめらかに開閉する =====
     <details> は本来一瞬で開閉するので、答えの高さを動かして開け閉めする。
     見た目（緑の線・アイコン）は .is-open で切り替える。
     動きを減らす設定では、ふつうの一瞬の開閉のまま（見た目だけ切り替える）。 */
  (function () {
    const items = document.querySelectorAll('.faq-item');
    if (!items.length) return;
    items.forEach(function (d) {
      const sum = d.querySelector('summary');
      const body = d.querySelector('.faq-a');
      if (!sum || !body) return;
      let anim = null;
      d.classList.toggle('is-open', d.open);
      // JSを使わない開閉（動きを減らす設定・ページ内検索で開いた場合など）にも見た目を合わせる
      d.addEventListener('toggle', function () {
        if (!anim) d.classList.toggle('is-open', d.open);
      });
      if (!canAnimate || !body.animate) return;

      sum.addEventListener('click', function (e) {
        e.preventDefault();
        // 開閉の途中でもう一度押されたときは、今の高さから続ける
        const from = anim ? body.offsetHeight : 0;
        if (anim) anim.cancel();
        const closing = d.classList.contains('is-open');
        if (closing) {
          d.classList.remove('is-open');
          anim = body.animate([{ height: (from || body.offsetHeight) + 'px' }, { height: '0px' }],
            { duration: 420, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' });
        } else {
          d.open = true;
          d.classList.add('is-open');
          const to = body.scrollHeight;
          anim = body.animate([{ height: (from && from < to ? from : 0) + 'px' }, { height: to + 'px' }],
            { duration: 560, easing: 'cubic-bezier(0.16, 0.84, 0.44, 1)' });
        }
        // 動きが終わったら後片付け（終わりの合図が来ない環境もあるので、時間でも確実に行う）
        const mine = anim;
        const done = function () {
          if (anim !== mine) return;
          anim = null;
          if (closing) d.open = false;
        };
        anim.onfinish = done;
        setTimeout(done, (closing ? 420 : 560) + 80);
      });
    });
  })();

  /* ===== スマホ用メニュー（全ページ共通） ===== */
  (function () {
    const header = document.querySelector('.site-header');
    const toggle = document.querySelector('.menu-toggle');
    if (!header || !toggle) return;
    const label = toggle.querySelector('.menu-toggle-label');
    // 閉じるときの動き（項目が下から順に消え、面が上へ縮む）にかかる時間。CSSの menuItemOut / menuPanelOut と合わせる
    const CLOSE_MS = 650;
    let closeTimer = null;

    function setOpen(open) {
      clearTimeout(closeTimer);
      if (open) {
        header.classList.remove('is-closing');
        header.classList.add('is-open');
      } else if (header.classList.contains('is-open')) {
        if (canAnimate && window.matchMedia('(max-width: 900px)').matches) {
          // 動きが終わるまでメニューを出したままにして、終わったら閉じる
          header.classList.add('is-closing');
          closeTimer = setTimeout(function () {
            header.classList.remove('is-open', 'is-closing');
          }, CLOSE_MS);
        } else {
          header.classList.remove('is-open', 'is-closing');
        }
      }
      document.body.classList.toggle('menu-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (label) label.textContent = open ? '閉じる' : 'メニュー';
    }

    toggle.addEventListener('click', function () {
      // 閉じる動きの途中で押されたら、もう一度開く
      const isOpen = header.classList.contains('is-open') && !header.classList.contains('is-closing');
      setOpen(!isOpen);
    });
    // メニュー内のリンクを押したら閉じる（同じページ内の移動でも閉じるように）
    header.querySelectorAll('.global-nav a').forEach(function (a) {
      a.addEventListener('click', function () { setOpen(false); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && header.classList.contains('is-open') && !header.classList.contains('is-closing')) {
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