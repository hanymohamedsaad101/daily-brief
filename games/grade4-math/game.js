/* لعبة مراجعة الرياضيات — الصف الرابع الابتدائي — الترم الأول
   الأسئلة مستخرجة من 9 نماذج امتحانات (نصف العام 2026/2027) — صفحة Miss Rehab / Math */
(function () {
  'use strict';

  var EXAMS = window.EXAMS || [];
  var root = document.getElementById('root');
  var LETTERS = ['أ', 'ب', 'ج', 'د'];
  var TOTAL = EXAMS.reduce(function (n, e) { return n + e.questions.length; }, 0);

  var st = {
    screen: 'start',
    name: '',
    scope: 'all',
    queue: [],
    idx: 0,
    answers: [],
    elapsed: 0,
    muted: localStorage.getItem('g4m-muted') === '1',
    timerId: null
  };

  /* ------------------------------------------------ helpers */
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function fmt(s) {
    return esc(s).replace(/⟦([^⟧]*)⟧/g, function (m, t) { return '<bdi class="m">' + t + '</bdi>'; });
  }
  function ar2en(s) {
    return String(s)
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); });
  }
  function clean(s) {
    return ar2en(s).replace(/[٬,\u066c\s\u00a0]/g, '').replace(/[−–—]/g, '-');
  }
  function desep(s) {
    var out = ar2en(String(s)).replace(/\u066c/g, '،');
    var prev;
    do { prev = out; out = out.replace(/(\d),(?=\d{3}(?!\d))/g, '$1'); } while (out !== prev);
    return out;
  }
  function numbers(s) {
    var m = desep(s).replace(/[−–—]/g, '-').match(/-?\d+(?:\.\d+)?/g);
    return m ? m.map(Number) : [];
  }
  function fmtNum(n) {
    if (typeof n !== 'number') return String(n);
    return n.toLocaleString('en-US');
  }
  function clock(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function correctText(item) {
    var q = item.q;
    if (q.k === 'mcq') return fmt(q.o[q.a]);
    if (q.k === 'num') return fmtNum(q.v) + (q.unit ? ' ' + fmt(q.unit) : '');
    return q.v.map(function (v) { return fmtNum(v); }).join('، ');
  }
  function checkAnswer(item, given) {
    var q = item.q;
    if (q.k === 'mcq') return given === q.a;
    if (q.k === 'num') {
      var t = clean(given);
      if (!t || !/^-?\d+(\.\d+)?$/.test(t)) return false;
      return Number(t) === q.v;
    }
    var got = numbers(given);
    if (!got.length) return false;
    if (q.k === 'seq') {
      if (got.length !== q.v.length) return false;
      for (var i = 0; i < got.length; i++) if (got[i] !== q.v[i]) return false;
      return true;
    }
    if (q.k === 'set') {
      if (got.length !== q.v.length) return false;
      var a = got.slice().sort(function (x, y) { return x - y; });
      var b = q.v.slice().sort(function (x, y) { return x - y; });
      for (var j = 0; j < a.length; j++) if (a[j] !== b[j]) return false;
      return true;
    }
    return false;
  }

  /* ------------------------------------------------ sound */
  var ac = null;
  function audio() {
    if (!ac) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (C) { try { ac = new C(); } catch (e) { ac = null; } }
    }
    if (ac && ac.state === 'suspended') { try { ac.resume(); } catch (e) {} }
    return ac;
  }
  function tone(freq, dur, type, delay) {
    if (st.muted) return;
    var a = audio(); if (!a) return;
    var t0 = a.currentTime + (delay || 0);
    var o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(a.destination);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }
  function sndGood() { tone(523.25, 0.15, 'sine', 0); tone(659.25, 0.15, 'sine', 0.1); tone(783.99, 0.22, 'sine', 0.2); }
  function sndBad() { tone(233.08, 0.2, 'triangle', 0); tone(174.61, 0.3, 'triangle', 0.16); }
  function sndTap() { tone(440, 0.06, 'sine', 0); }

  /* ------------------------------------------------ state flow */
  function buildQueue(scope) {
    if (scope === 'all') {
      var all = [];
      EXAMS.forEach(function (ex) {
        ex.questions.forEach(function (q, i) { all.push({ ex: ex, q: q, i: i }); });
      });
      return all;
    }
    var ex = EXAMS.filter(function (e) { return String(e.n) === String(scope); })[0];
    return ex.questions.map(function (q, i) { return { ex: ex, q: q, i: i }; });
  }

  function startTimer() {
    stopTimer();
    st.timerId = setInterval(function () {
      st.elapsed++;
      var el = document.getElementById('clock');
      if (el) el.textContent = clock(st.elapsed);
    }, 1000);
  }
  function stopTimer() { if (st.timerId) { clearInterval(st.timerId); st.timerId = null; } }

  function scoreSoFar() {
    return st.answers.filter(function (a) { return a && a.ok; }).length;
  }

  function startGame(scope, name) {
    st.scope = scope;
    st.name = name;
    st.queue = buildQueue(scope);
    st.answers = new Array(st.queue.length);
    st.idx = 0;
    st.elapsed = 0;
    st.screen = 'quiz';
    audio();
    startTimer();
    renderQuestion();
  }

  /* ------------------------------------------------ screens */
  function starSvg(on) {
    return '<svg class="g5-star' + (on ? ' is-on' : '') + '" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.2-5.9 3.2 1.2-6.5L2.5 9.5l6.6-.9z"/></svg>';
  }

  function renderStart() {
    st.screen = 'start';
    stopTimer();
    var scopeBtns = '<button class="scope-btn is-on" data-scope="all">كل النماذج<small>' + TOTAL + ' سؤال</small></button>';
    EXAMS.forEach(function (e) {
      scopeBtns += '<button class="scope-btn" data-scope="' + e.n + '">' + e.paper +
        '<small>' + e.questions.length + ' سؤال</small></button>';
    });
    root.innerHTML =
      '<div class="g5-shell">' +
      '<p class="g5-kicker">رياضيات · الصف الرابع الابتدائي · الترم الأول 2026/2027</p>' +
      '<h1 class="g5-title">لعبة مراجعة الرياضيات</h1>' +
      '<p class="g5-lead">أسئلة من 9 نماذج امتحانات نصف العام، بنفس ترتيب الورق. اختار نموذج واحد تتمرن عليه، أو خد كل النماذج مرة واحدة.</p>' +
      '<div class="g5-counts">' +
      '<div class="g5-count"><strong>' + EXAMS.length + '</strong><span>نماذج امتحانات</span></div>' +
      '<div class="g5-count"><strong>' + TOTAL + '</strong><span>سؤال</span></div>' +
      '<div class="g5-count"><strong>30</strong><span>درجة للنموذج</span></div>' +
      '</div>' +
      '<label class="g5-label" for="nm">اسمك</label>' +
      '<input id="nm" class="g5-input" type="text" autocomplete="off" placeholder="اكتب اسمك هنا" value="' + esc(st.name) + '">' +
      '<label class="g5-label">هتلعب إيه؟</label>' +
      '<div class="scope-grid" id="scopes">' + scopeBtns + '</div>' +
      '<button class="g5-btn g5-btn-primary g5-btn-big" id="go" style="margin-top:16px">يلا نبدأ</button>' +
      '<p class="g5-hint">الوقت بيتحسب بهدوء من غير مؤقت بيضغط عليك. لو غلطت في سؤال، هنوريك الإجابة الصح على طول.</p>' +
      '</div>';

    var chosen = 'all';
    root.querySelectorAll('.scope-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        chosen = b.getAttribute('data-scope');
        root.querySelectorAll('.scope-btn').forEach(function (x) { x.classList.remove('is-on'); });
        b.classList.add('is-on');
        sndTap();
      });
    });
    document.getElementById('go').addEventListener('click', function () {
      var nm = document.getElementById('nm').value.trim();
      if (!nm) { document.getElementById('nm').focus(); document.getElementById('nm').classList.add('shake'); return; }
      startGame(chosen, nm);
    });
    document.getElementById('nm').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') document.getElementById('go').click();
    });
  }

  function renderQuestion() {
    var item = st.queue[st.idx];
    var q = item.q;
    var total = st.queue.length;
    var ans = st.answers[st.idx];
    var answered = !!ans;

    var bar =
      '<div class="g5-bar">' +
      '<div class="g5-bar-side">' +
      '<span class="g5-chip">' + (st.scope === 'all' ? item.ex.paper : 'نموذج ' + item.ex.n) + '</span>' +
      '<button class="g5-sound" id="mute" title="الصوت" aria-label="الصوت">' + (st.muted ? '🔇' : '🔊') + '</button>' +
      '</div>' +
      '<div class="g5-bar-side">' +
      '<span class="g5-stat">⭐ ' + scoreSoFar() + '</span>' +
      '<span class="g5-progress-text" id="clock">' + clock(st.elapsed) + '</span>' +
      '</div>' +
      '</div>' +
      '<div class="g5-progress"><span style="width:' + Math.round(((st.idx + (answered ? 1 : 0)) / total) * 100) + '%"></span></div>' +
      '<p class="g5-progress-text" style="margin:0 0 10px">سؤال ' + (st.idx + 1) + ' من ' + total + ' · ' + esc(st.name) + '</p>';

    var prompt =
      '<div class="g5-prompt">' +
      '<div class="g5-prompt-num">' + (st.idx + 1) + '</div>' +
      '<div class="g5-prompt-text">' +
      '<h2>' + fmt(q.q) + '</h2>' +
      '<div class="g5-subline"><span class="g5-kind">' + esc(q.sec) + '</span>' +
      '<span class="g5-subline-text">' + esc(item.ex.paper) + ' · ' + (item.i + 1) + ' من ' + item.ex.questions.length + '</span></div>' +
      '</div></div>';

    var area = '';
    if (q.k === 'mcq') {
      area = '<div class="g5-options">';
      q.o.forEach(function (opt, i) {
        var cls = 'g5-option';
        if (answered) {
          if (i === q.a) cls += ' is-right';
          else if (i === ans.given) cls += ' is-wrong';
          else cls += ' is-dim';
        }
        area += '<button class="' + cls + '" data-opt="' + i + '"' + (answered ? ' disabled' : '') + '>' +
          '<span class="g5-letter">' + LETTERS[i] + '</span>' +
          '<span class="g5-option-text">' + fmt(opt) + '</span></button>';
      });
      area += '</div>';
    } else {
      var ph = q.k === 'num' ? 'مثال: 1,175' : 'اكتب الأرقام بينهم فاصلة، مثال: 12، 24';
      var val = answered ? esc(ans.raw) : '';
      area = '<label class="g5-label" for="ans">' + (q.k === 'num' ? 'اكتب الإجابة بالرقم' : 'اكتب الإجابة') + '</label>' +
        '<div class="answer-row">' +
        '<input id="ans" class="g5-input" type="text" inputmode="' + (q.k === 'num' ? 'decimal' : 'text') + '" autocomplete="off" placeholder="' + ph + '" value="' + val + '"' + (answered ? ' disabled' : '') + '>' +
        (answered ? '' : '<button class="g5-btn g5-btn-primary" id="ok">تأكيد</button>') +
        '</div>' +
        (answered ? '' : '<p class="g5-hint">' + (q.k === 'num' ? 'اكتب الرقم بس من غير وحدة القياس.' : 'لو الإجابة كذا رقم، افصل بينهم بفاصلة.') + '</p>');
    }

    var fb = answered ? feedbackHtml(item, ans) : '';

    var nav =
      '<div class="g5-nav">' +
      '<button class="g5-btn g5-btn-ghost" id="back"' + (st.idx === 0 ? ' disabled' : '') + '>السؤال اللي فات</button>' +
      (answered
        ? '<button class="g5-btn g5-btn-primary" id="next">' + (st.idx === st.queue.length - 1 ? 'شوف النتيجة' : 'السؤال اللي بعدها') + '</button>'
        : '<button class="g5-btn g5-btn-ghost" id="next" disabled>السؤال اللي بعدها</button>') +
      '</div>';

    root.innerHTML = '<div class="g5-shell">' + bar + prompt + area + fb + nav + '</div>';

    document.getElementById('mute').addEventListener('click', function () {
      st.muted = !st.muted;
      localStorage.setItem('g4m-muted', st.muted ? '1' : '0');
      this.textContent = st.muted ? '🔇' : '🔊';
      if (!st.muted) sndTap();
    });
    document.getElementById('back').addEventListener('click', function () {
      if (st.idx > 0) { st.idx--; sndTap(); renderQuestion(); }
    });
    document.getElementById('next').addEventListener('click', function () {
      if (!st.answers[st.idx]) return;
      if (st.idx === st.queue.length - 1) { renderResult(); return; }
      st.idx++; sndTap(); renderQuestion();
    });

    if (!answered) {
      if (q.k === 'mcq') {
        root.querySelectorAll('.g5-option').forEach(function (b) {
          b.addEventListener('click', function () { answer(item, parseInt(b.getAttribute('data-opt'), 10), null); });
        });
      } else {
        var inp = document.getElementById('ans');
        var okBtn = document.getElementById('ok');
        var submit = function () {
          var raw = inp.value.trim();
          if (!raw) { inp.focus(); inp.classList.add('shake'); setTimeout(function () { inp.classList.remove('shake'); }, 400); return; }
          answer(item, raw, raw);
        };
        okBtn.addEventListener('click', submit);
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
        inp.focus();
      }
    }
  }

  function answer(item, given, raw) {
    if (st.answers[st.idx]) return;
    var ok = checkAnswer(item, given);
    st.answers[st.idx] = { ok: ok, given: given, raw: raw === null ? (item.q.k === 'mcq' ? String(given) : '') : raw };
    if (ok) sndGood(); else sndBad();
    renderQuestion();
    var fb = document.getElementById('fb');
    if (fb && fb.scrollIntoView) { try { fb.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {} }
  }

  function feedbackHtml(item, ans) {
    var q = item.q;
    var head = ans.ok ? 'صح 👏' : 'الإجابة الصح: ' + correctText(item);
    var body = q.note ? fmt(q.note) : '';
    return '<div class="g5-feedback ' + (ans.ok ? 'is-good' : 'is-bad') + '" id="fb">' +
      '<div class="g5-feedback-head">' + head + '</div>' +
      (body ? '<p class="g5-feedback-body">' + body + '</p>' : '') +
      '</div>';
  }

  function renderResult() {
    stopTimer();
    st.screen = 'result';
    var total = st.queue.length;
    var ok = scoreSoFar();
    var bad = total - ok;
    var pct = Math.round((ok / total) * 100);
    var stars = pct >= 90 ? 3 : pct >= 70 ? 2 : pct >= 50 ? 1 : 0;
    var starsHtml = [0, 1, 2].map(function (i) { return starSvg(i < stars); }).join('');

    var wrong = [];
    st.queue.forEach(function (item, i) {
      var a = st.answers[i];
      if (a && !a.ok) wrong.push({ item: item, a: a, i: i });
    });

    var mistakes = '';
    if (wrong.length) {
      mistakes = '<div class="g5-mistakes"><h3 class="g5-mistakes-title">اللي غلطت فيه (' + wrong.length + ')</h3><ul>';
      wrong.forEach(function (w) {
        mistakes += '<li>' +
          '<span class="g5-mistake-tag">نموذج ' + w.item.ex.n + ' · سؤال ' + (w.i + 1) + ' · ' + esc(w.item.q.sec) + '</span>' +
          '<span class="g5-mistake-q">' + fmt(w.item.q.q) + '</span>' +
          '<span class="g5-mistake-a">الإجابة الصح: ' + correctText(w.item) + '</span>' +
          '</li>';
      });
      mistakes += '</ul></div>';
    }

    var perModel = '';
    if (st.scope === 'all') {
      var rows = EXAMS.map(function (ex) {
        var idxs = [];
        st.queue.forEach(function (item, i) { if (item.ex.n === ex.n) idxs.push(i); });
        var good = idxs.filter(function (i) { return st.answers[i] && st.answers[i].ok; }).length;
        return '<li><span class="g5-mistake-tag">' + ex.paper + '</span><span class="g5-mistake-q">' +
          good + ' من ' + idxs.length + '</span></li>';
      }).join('');
      perModel = '<div class="g5-mistakes"><h3 class="g5-mistakes-title">نتيجتك في كل نموذج</h3><ul>' + rows + '</ul></div>';
    }

    root.innerHTML =
      '<div class="g5-shell g5-result">' +
      '<p class="g5-kicker">خلصت يا ' + esc(st.name) + '</p>' +
      '<h1 class="g5-title">نتيجتك</h1>' +
      '<div class="g5-stars">' + starsHtml + '</div>' +
      '<div class="g5-score-big"><strong>' + pct + '%</strong><span>صح</span></div>' +
      '<p class="g5-score-line">' + ok + ' صح من ' + total + ' · ' + bad + ' غلط · الوقت ' + clock(st.elapsed) + '</p>' +
      (bad === 0 ? '<div class="g5-perfect">كل الإجابات صح 🎉</div>' : '') +
      mistakes + perModel +
      '<div class="g5-nav">' +
      '<button class="g5-btn g5-btn-primary" id="again">جرّب تاني</button>' +
      '<button class="g5-btn g5-btn-ghost" id="other">نماذج تانية</button>' +
      '</div></div>';

    document.getElementById('again').addEventListener('click', function () { startGame(st.scope, st.name); });
    document.getElementById('other').addEventListener('click', function () { renderStart(); });
  }

  /* ------------------------------------------------ boot */
  if (!EXAMS.length) {
    root.innerHTML = '<p>الأسئلة مش محمّلة.</p>';
    return;
  }
  renderStart();
})();
