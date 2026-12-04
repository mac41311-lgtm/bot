/* Czas pracy – ekrany i obsługa dotyku */
(function () {
  'use strict';
  var L = window.CP;
  var N = window.Android || null;   // most do Androida: zapis w telefonie, powiadomienia

  var state = null;
  var tab = 'today';
  var histYM = null, vacY = null;
  var lastSched = null, lastMin = -1, touching = false, fresh = false;
  var sheetOk = null, sheetClose = null, toastTimer = null, toastUndo = null;

  /* ---------- drobiazgi ---------- */
  function $(s) { return document.querySelector(s); }
  function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function now() { return L.nowInfo(new Date()); }
  function dni(n) { return n === 1 ? 'dzień' : 'dni'; }
  function fmtDay(k) { var d = L.dateOf(k); return d.getDate() + ' ' + L.MONTH_GEN[d.getMonth()]; }
  function fmtDayW(k) { var d = L.dateOf(k); return L.WD_SHORT[d.getDay()] + ' ' + d.getDate() + '.' + L.pad(d.getMonth() + 1); }
  function relDay(k, n) {
    if (k === n.key) return '';
    if (k === L.addDays(n.key, -1)) return 'wczoraj';
    if (k === L.addDays(n.key, 1)) return 'jutro';
    return fmtDayW(k);
  }
  // "2 h 30 min" z mniejszymi jednostkami
  function durH(min, plus) {
    min = Math.round(min) || 0;
    var sign = min < 0 ? '−' : (plus && min > 0 ? '+' : '');
    var a = Math.abs(min), h = Math.floor(a / 60), m = a % 60, out = sign;
    if (h) out += h + '<small>h</small>' + (m ? ' ' : '');
    if (m || !h) out += m + '<small>min</small>';
    return out;
  }
  function cls(x) { return x > 0 ? 'pos' : (x < 0 ? 'neg' : 'zero'); }

  /* ---------- most do Androida ---------- */
  function nLoad() { try { return N && N.load ? (N.load() || '') : ''; } catch (e) { return ''; } }
  function nSave(raw) { try { if (N && N.save) N.save(raw); } catch (e) { console.log('save ' + e); } }
  function nSched(ts, title, text) { try { if (N && N.scheduleExit) N.scheduleExit(String(ts), title, text); } catch (e) { console.log('sched ' + e); } }
  function nCancel() { try { if (N && N.cancelExit) N.cancelExit(); } catch (e) { } }
  function nNotifOk() { try { return N && N.notifEnabled ? !!N.notifEnabled() : true; } catch (e) { return true; } }
  function buzz() {
    try { if (N && N.haptic) N.haptic(); else if (navigator.vibrate) navigator.vibrate(12); } catch (e) { }
  }

  /* ---------- zapis ---------- */
  function load() {
    var raw = nLoad();
    if (!raw) { try { raw = localStorage.getItem('czaspracy') || ''; } catch (e) { } }
    if (!raw) return null;
    try {
      var st = L.normalize(JSON.parse(raw));
      L.prunePlans(st, now());
      return st;
    } catch (e) { return null; }
  }
  // dane mogły się zmienić poza aplikacją (widżet) – wczytaj je jeszcze raz
  function reload() { var st = load(); if (st) state = st; }
  function save() {
    var raw = JSON.stringify(state);
    nSave(raw);
    try { localStorage.setItem('czaspracy', raw); } catch (e) { }
  }
  // zmiana danych + zapis + odświeżenie + (opcjonalnie) komunikat z „Cofnij”
  function commit(fn, msg) {
    var prev = JSON.stringify(state);
    fn();
    save();
    render();
    if (msg) toast(msg, function () { state = L.normalize(JSON.parse(prev)); save(); render(); });
  }

  /* ---------- ekran główny ---------- */
  function render() {
    var n = now();
    lastMin = n.abs;
    var html;
    if (tab === 'today') html = viewToday(n);
    else if (tab === 'hist') html = viewHist(n);
    else if (tab === 'vac') html = viewVac(n);
    else html = viewSet(n);
    $('#view').innerHTML = html;
    $$('#tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === tab); });
    fresh = false;
    syncAlarm(n);
  }

  function balBlock(bal) {
    var neg = bal < 0;
    return '<section class="bal ' + cls(bal) + '"><p class="lbl">' +
      (neg ? 'Do odrobienia' : 'Nadgodziny do wykorzystania') + '</p><p class="num">' + durH(Math.abs(bal)) + '</p></section>';
  }

  function mbtn(kind, action, label, time, attrs) {
    return '<button class="mbtn ' + kind + '" data-a="' + action + '" ' + (attrs || '') + '><span>' + label +
      '</span><b>' + time + '</b></button>';
  }

  function viewToday(n) {
    var bal = L.balance(state, n);
    var cur = L.currentOpen(state, n);
    var d = L.dateOf(n.key);
    var hol = L.holidayName(n.key);
    var out = '<header class="dayhead"><h1>' + cap(L.WEEKDAY[d.getDay()]) + ', ' + d.getDate() + ' ' +
      L.MONTH_GEN[d.getMonth()] + '</h1>';
    if (hol) out += '<p class="sub">' + esc(hol) + ', dzień wolny</p>';
    else if (!L.isWorkday(n.key, state)) out += '<p class="sub">Dzień wolny</p>';
    out += '</header>';
    var day = state.days[n.key];
    if (cur) out += blockOpen(cur, bal, n);
    else if (day && day.type && day.type !== 'work') out += blockAbsence(n.key, day, bal);
    else if (day && day.start) out += blockDone(L.calc(n.key, day, state, n), bal, n);
    else out += blockStart(bal, n);
    out += vacLine(n);
    out += widgetCard();
    return out;
  }

  function dayLabel(k, n) {
    if (k === n.key) return 'Dziś';
    if (k === L.addDays(n.key, 1)) return 'Jutro';
    return fmtDayW(k);
  }

  // przyszłe plany odbioru (bez dzisiejszego)
  function planLine(n) {
    var ps = L.plans(state, n).filter(function (p) { return p.key !== n.key; });
    if (!ps.length) return '';
    return '<button class="planline" data-a="plan">W planie: ' + ps.slice(0, 4).map(function (p) {
      return dayLabel(p.key, n).toLowerCase() + ' ' + L.dur(p.min);
    }).join(', ') + (ps.length > 4 ? '…' : '') + '</button>';
  }

  function widgetCard() {
    if (!N || !N.pinWidget || state.meta.widgetHint) return '';
    try { if (N.widgetCount && N.widgetCount() > 0) return ''; } catch (e) { }
    return '<section class="newcard"><p><b>Nowość:</b> START i KONIEC prosto z ekranu głównego telefonu, bez otwierania aplikacji.</p>' +
      '<div class="chips"><button class="chip" data-a="widgetAdd">Dodaj widżet</button>' +
      '<button class="chip ghost" data-a="widgetHintOff">Nie teraz</button></div></section>';
  }

  function blockStart(bal, n) {
    var o = L.startOptions(state, n), nowHM = L.hm(n.min);
    var today = state.days[n.key];
    var todayPlan = L.isPlan(today) ? today.plan : 0;
    var out = balBlock(bal) + planLine(n) + '<section class="start">';
    if (!L.isWorkday(n.key, state)) out += '<p class="note">Jeśli dziś przyjdziesz, cały czas pracy policzy się jako nadgodziny.</p>';
    if (todayPlan) out += '<p class="note">Plan na dziś: odbierasz ' + L.dur(todayPlan) + '. Start od razu to uwzględni.</p>';
    if (o.primary) out += mbtn('go', 'start', 'Start', o.primary.hm, 'data-k="' + o.primary.key + '" data-t="' + o.primary.hm + '"');
    else out += mbtn('go', 'start', 'Start', nowHM, 'data-k="' + n.key + '" data-t="' + nowHM + '"');
    out += '<div class="chips">';
    o.list.forEach(function (x) {
      if (o.primary && x.hm === o.primary.hm && x.key === o.primary.key) return;
      var rel = relDay(x.key, n);
      out += '<button class="chip" data-a="start" data-k="' + x.key + '" data-t="' + x.hm + '">' + (rel ? rel + ' ' : '') + x.hm + '</button>';
    });
    if (o.primary) out += '<button class="chip" data-a="start" data-k="' + n.key + '" data-t="' + nowHM + '">Teraz ' + nowHM + '</button>';
    out += '<button class="chip ghost" data-a="startOther">Inna godzina</button></div>';
    if (bal > 0 || L.plans(state, n).length) {
      out += '<button class="mbtn blue" data-a="plan"><span>Odbierz nadgodziny<small>' +
        (bal > 0 ? 'masz ' + L.dur(bal) + ', policz, o której wyjdziesz' : 'zmień plan odbioru') + '</small></span><b>›</b></button>';
    }
    out += '</section>';
    var lc = L.lastClosed(state, n, 14 * 60);
    if (lc && lc.key !== n.key) {
      out += '<p class="last">Ostatnia zmiana: ' + L.hm(lc.start) + '–' + L.hm(lc.end) + ', ' +
        (lc.diff ? (lc.diff > 0 ? 'nadgodziny ' : 'odebrane ') + L.dur(Math.abs(lc.diff)) : 'równo z normą') + '.</p>';
    }
    out += '<section class="off"><p class="lbl">Dziś nie pracujesz?</p><div class="chips">';
    ['vac', 'vacOD', 'sick', 'otOff', 'other'].forEach(function (t) {
      out += '<button class="chip" data-a="absent" data-v="' + t + '">' + L.TYPES[t] + '</button>';
    });
    out += '<button class="chip ghost" data-a="absAdd">Kilka dni (od–do)</button>';
    return out + '</div></section>';
  }

  function blockOpen(c, bal, n) {
    var nowHM = L.hm(n.min);
    var toStart = L.absOf(c.key, c.start) - n.abs;
    var startTxt = 'Start ' + L.hm(c.start) + (relDay(c.key, n) ? ' (' + relDay(c.key, n) + ')' : '');
    var out = '';
    if (c.norm > 0) {
      var left = L.absOf(c.key, c.planned) - n.abs;
      var over = left <= 0 && toStart <= 0;
      var cnt;
      if (toStart > 0) cnt = 'Start za ' + L.dur(toStart);
      else if (left > 0) cnt = 'Zostało ' + L.dur(left);
      else cnt = 'Możesz wychodzić' + (left < -1 ? ', jesteś ' + L.dur(-left) + ' po czasie' : '');
      var exitDay = Math.floor(c.planned / 1440) > 0 ? '<small>' + (relDay(L.addDays(c.key, 1), n) || 'dziś') + '</small>' : '';
      out += '<section class="stencil' + (over ? ' over' : '') + (fresh ? ' fresh' : '') + '"><p class="lbl">Wychodzisz o</p>' +
        '<p class="exit">' + L.hm(c.planned) + exitDay + '</p><p class="cnt">' + cnt + '</p></section>';
      out += '<p class="meta">' + startTxt + ', norma ' + L.dur(c.norm) + (c.brk ? ', przerwa ' + L.dur(c.brk) : '') + '</p>';

      // odbiór nadgodzin
      var all = Math.max(0, Math.min(bal, c.norm));
      var opts = [[0, 'Nic'], [15, '15 min'], [30, '30 min'], [60, '1 h'], [90, '1,5 h'], [120, '2 h']];
      var matched = false;
      out += '<section class="use"><p class="lbl">Odbierasz dziś z nadgodzin</p><div class="grid">';
      opts.forEach(function (o) {
        var on = c.use === o[0];
        if (on) matched = true;
        out += '<button class="tile' + (on ? ' on' : '') + '" data-a="use" data-v="' + o[0] + '">' + o[1] + '</button>';
      });
      var allOn = !matched && all > 0 && c.use === all;
      if (allOn) matched = true;
      out += '<button class="tile' + (allOn ? ' on' : '') + '" data-a="use" data-v="' + all + '"' + (all > 0 ? '' : ' disabled') +
        '>Wszystko' + (all > 0 ? '<small>' + L.dur(all) + '</small>' : '') + '</button>';
      out += '<button class="tile' + (matched ? '' : ' on') + '" data-a="useOther">' + (matched ? 'Inne' : L.dur(c.use)) + '</button></div>';
      var after = bal - c.use;
      if (!c.use) out += '<p class="after">' + (bal >= 0 ? 'Masz ' + L.dur(bal) + ' nadgodzin.' : 'Do odrobienia: ' + L.dur(-bal) + '.') + '</p>';
      else if (after >= 0) out += '<p class="after">Zostanie Ci ' + L.dur(after) + '.</p>';
      else out += '<p class="after neg">Zabraknie ' + L.dur(-after) + ', będzie do odrobienia.</p>';
      out += '<button class="linkbtn" data-a="plan">Rozłóż nadgodziny na kilka dni</button>' + planLine(n) + '</section>';

      out += '<section class="end">' + (toStart > 0 ? '' : mbtn('stop', 'end', 'Koniec', nowHM, 'data-t="now"'));
      if (left < -5) out += '<button class="mbtn2" data-a="end" data-t="plan">Wyszedłem o ' + L.hm(c.planned) + '</button>';
    } else {
      // dzień wolny – liczy się każda minuta
      var el = Math.max(0, n.abs - L.absOf(c.key, c.start) - c.brk);
      out += '<section class="stencil free' + (fresh ? ' fresh' : '') + '"><p class="lbl">Dzień wolny, wszystko to nadgodziny</p>' +
        '<p class="exit">' + Math.floor(el / 60) + ':' + L.pad(el % 60) + '</p><p class="cnt">' +
        (toStart > 0 ? 'Start za ' + L.dur(toStart) : 'Przepracowane do teraz') + '</p></section>';
      out += '<p class="meta">' + startTxt + '</p><section class="end">' + (toStart > 0 ? '' : mbtn('stop', 'end', 'Koniec', nowHM, 'data-t="now"'));
    }
    out += '<div class="fix"><p class="lbl">Pomyłka?</p><div class="chips">' +
      '<button class="chip" data-a="editStart">Zmień start</button>' +
      '<button class="chip" data-a="endOther">Koniec o innej godzinie</button>' +
      '<button class="chip" data-a="cancelDay">Anuluj start</button></div></div></section>';
    return out;
  }

  function blockDone(c, bal, n) {
    var out = '<section class="done">';
    if (c.state === 'future' || c.state === 'empty') {
      out += '<p class="lbl">Zaplanowane</p><p class="num txt">Start ' + (c.start != null ? L.hm(c.start) : '') + '</p>';
    } else if (c.state === 'missing') {
      out += '<p class="lbl">Brakuje godziny końca</p><p class="num txt">Start ' + L.hm(c.start) + '</p>';
    } else {
      out += '<p class="lbl">Dziś przepracowane</p><p class="num">' + durH(c.worked) + '</p>' +
        '<p class="meta">' + L.hm(c.start) + '–' + L.hm(c.end) + (c.state === 'auto' ? ', koniec z planu' : '') + '</p>' +
        '<p class="diff ' + cls(c.diff) + '">' + (c.diff > 0 ? 'Nadgodziny: +' + L.dur(c.diff) :
          c.diff < 0 ? 'Odebrane z nadgodzin: ' + L.dur(-c.diff) : 'Równo z normą') + '</p>';
    }
    // „Cofnij koniec” tylko, gdy dzień może jeszcze trwać (inaczej zamknąłby się sam z planu)
    var span = (c.norm > 0 ? Math.max(c.norm + c.brk - c.use, 0) : 600) + 360;
    var canReopen = c.state === 'closed' && n.abs - L.absOf(c.key, c.start) <= span;
    out += '<div class="fix"><p class="lbl">Pomyłka?</p><div class="chips">' +
      (canReopen ? '<button class="chip" data-a="reopen" data-k="' + c.key + '">Cofnij koniec</button>' : '') +
      '<button class="chip" data-a="edit" data-k="' + c.key + '">Zmień godziny</button>' +
      '<button class="chip" data-a="delDay" data-k="' + c.key + '">Usuń dzień</button></div></div></section>';
    return out + balBlock(bal);
  }

  function blockAbsence(k, d, bal) {
    var out = '<section class="done"><p class="lbl">Dziś</p><p class="num txt">' + L.TYPES[d.type] + '</p>';
    if (d.type === 'vac' || d.type === 'vacOD') {
      var v = L.vacYear(state, +k.slice(0, 4), now());
      out += '<p class="meta">Zostało ' + v.left + ' ' + dni(v.left) + ' urlopu.</p>';
    }
    if (d.type === 'otOff') out += '<p class="meta">Odebrane z nadgodzin: ' + L.dur(d.norm != null ? d.norm : state.settings.normMin) + '.</p>';
    var g = L.absenceGroups(state, +k.slice(0, 4)).filter(function (x) { return x.keys.indexOf(k) >= 0; })[0];
    if (g && g.keys.length > 1) out += '<p class="meta">Cały okres: ' + rangeTxt(g.from, g.to) + ' (' + g.keys.length + ' ' + dni(g.keys.length) +
      (g.type === 'sick' ? ', w tym ' + workCount(g.keys) + ' roboczych' : '') + ').</p>';
    out += '<div class="fix"><p class="lbl">Pomyłka?</p><div class="chips">' +
      (g && g.keys.length > 1 ? '<button class="chip" data-a="absGroup" data-v="' + g.from + '" data-t="' + g.type + '">Zmień okres</button>' : '') +
      '<button class="chip" data-a="edit" data-k="' + k + '">Zmień dzień</button>' +
      '<button class="chip" data-a="delDay" data-k="' + k + '">Usuń wpis</button></div></div></section>';
    return out + balBlock(bal);
  }

  function vacLine(n) {
    var y = +n.key.slice(0, 4), v = L.vacYear(state, y, n);
    return '<button class="vacline" data-a="tab" data-v="vac"><span><i class="dot"></i>Urlop ' + y + '</span><b>zostało ' +
      v.left + ' z ' + v.total + ' ' + dni(v.total) + '</b></button>';
  }

  /* ---------- historia ---------- */
  function shortDiff(x) {
    var a = Math.abs(x), h = Math.floor(a / 60), m = a % 60;
    return (x < 0 ? '−' : '+') + (h ? h + 'h' : '') + (m ? m : '');
  }
  var CAL_SUB = { vac: 'urlop', vacOD: 'żąd.', sick: 'L4', otOff: 'wolne', other: 'inne' };

  function calendar(y, m, n) {
    var days = new Date(y, m, 0).getDate(), off = (new Date(y, m - 1, 1).getDay() + 6) % 7;
    var out = '<section class="cal" aria-label="Kalendarz"><div class="calhead">' +
      ['pn', 'wt', 'śr', 'cz', 'pt', 'sb', 'nd'].map(function (d) { return '<span>' + d + '</span>'; }).join('') + '</div><div class="calgrid">';
    for (var i = 0; i < off; i++) out += '<span class="cd blank"></span>';
    for (var d = 1; d <= days; d++) {
      var k = y + '-' + L.pad(m) + '-' + L.pad(d), e = state.days[k], cl = 'cd', sub = '', act = 'edit';
      if (e && L.isPlan(e)) { cl += ' c-plan'; sub = 'plan'; act = 'plan'; }
      else if (e) {
        var c = L.calc(k, e, state, n);
        cl += ' c-' + c.type;
        if (c.type !== 'work') sub = CAL_SUB[c.type] || '';
        else if (c.state === 'open') sub = '…';
        else if (c.state === 'missing') { sub = '!'; cl += ' c-warn'; }
        else if (c.state === 'closed' || c.state === 'auto') { sub = c.diff ? shortDiff(c.diff) : '•'; cl += ' ' + cls(c.diff); }
      } else {
        if (!L.isWorkday(k, state)) cl += ' off';
        if (L.holidayName(k)) cl += ' hol';
      }
      if (k === n.key) cl += ' today';
      out += '<button class="' + cl + '" data-a="' + act + '" data-k="' + k + '"><b>' + d + '</b>' + (sub ? '<i>' + sub + '</i>' : '') + '</button>';
    }
    out += '</div><div class="legend"><span><i class="lg c-work"></i>praca</span><span><i class="lg c-vac"></i>urlop</span>' +
      '<span><i class="lg c-sick"></i>L4</span><span><i class="lg c-otOff"></i>wolne za nadgodziny</span><span><i class="lg c-other"></i>inne</span></div></section>';
    return out;
  }

  function viewHist(n) {
    if (!histYM) { var d0 = L.dateOf(n.key); histYM = { y: d0.getFullYear(), m: d0.getMonth() + 1 }; }
    var y = histYM.y, m = histYM.m, ms = L.monthStats(state, y, m, n);
    var out = '<header class="phead"><button class="nav" data-a="histMove" data-v="-1" aria-label="Poprzedni miesiąc">‹</button><h1>' +
      cap(L.MONTH[m - 1]) + ' ' + y + '</h1><button class="nav" data-a="histMove" data-v="1" aria-label="Następny miesiąc">›</button></header>';
    out += calendar(y, m, n) + '<p class="hint">Dotknij dzień, żeby poprawić godziny albo usunąć wpis.</p>';
    out += '<section class="stats"><div><p class="lbl">Przepracowane</p><p class="v">' + durH(ms.worked) + '</p></div>' +
      '<div><p class="lbl">Nadgodziny</p><p class="v pos">' + durH(ms.plus, true) + '</p></div>' +
      '<div><p class="lbl">Odebrane</p><p class="v neg">' + durH(-ms.minus) + '</p></div></section>';
    var counts = [];
    if (ms.workDays) counts.push('dni pracy: ' + ms.workDays);
    if (ms.vac) counts.push('urlop: ' + ms.vac);
    if (ms.sick) counts.push('L4: ' + ms.sick);
    if (ms.otOff) counts.push('wolne za nadgodziny: ' + ms.otOff);
    if (ms.other) counts.push('inne wolne: ' + ms.other);
    if (ms.adj) counts.push('korekty salda: ' + L.dur(ms.adj, { plus: true }));
    if (counts.length) out += '<p class="counts">' + cap(counts.join(', ')) + '.</p>';
    out += '<div class="btnrow"><button class="addrow" data-a="dayAdd">Dodaj dzień pracy</button>' +
      '<button class="addrow" data-a="absAdd">Urlop, L4 od–do</button></div>';

    // wiersze: wpisy + puste dni robocze (od pierwszego wpisu do dziś) + korekty
    var prefix = y + '-' + L.pad(m) + '-', rows = [];
    var allKeys = Object.keys(state.days).sort();
    var first = allKeys[0];
    var last = new Date(y, m, 0).getDate();
    for (var i = last; i >= 1; i--) {
      var k = prefix + L.pad(i);
      state.adj.forEach(function (a) { if (a.date === k) rows.push(adjRow(a)); });
      if (state.days[k]) rows.push(histRow(k, n));
      else if (first && k >= first && k <= n.key && L.isWorkday(k, state)) rows.push(histRow(k, n));
    }
    out += rows.length ? '<section class="list">' + rows.join('') + '</section>' :
      '<p class="empty">Brak wpisów w tym miesiącu. Dni zapisują się same, gdy naciskasz Start i Koniec.</p>';
    return out;
  }

  function histRow(k, n) {
    var d = state.days[k], dt = L.dateOf(k);
    var head = '<span class="hd"><b>' + dt.getDate() + '</b><i>' + L.WD_SHORT[dt.getDay()] + '</i></span>';
    if (!d) return '<button class="hrow empty" data-a="edit" data-k="' + k + '">' + head +
      '<span class="hm">Brak wpisu<small>Dotknij, żeby uzupełnić</small></span><span class="hv">+</span></button>';
    if (L.isPlan(d)) return '<button class="hrow t-plan" data-a="plan">' + head + '<span class="hm">Plan: odbiór ' + L.dur(d.plan) +
      '<small>' + (k === n.key ? 'na dziś, uwzględni się przy starcie' : 'zaplanowane') + '</small></span><span class="hv tag-plan"></span></button>';
    var c = L.calc(k, d, state, n), mid, val = '', vc = '';
    var note = d.note ? esc(d.note) : '';
    if (c.type === 'work') {
      if (c.state === 'open') { mid = L.hm(c.start) + '–…<small>w trakcie</small>'; }
      else if (c.state === 'future' || c.state === 'empty') { mid = 'Praca' + (d.start ? ' od ' + d.start : '') + '<small>zaplanowane</small>'; }
      else if (c.state === 'missing') { mid = L.hm(c.start) + '–?<small>brak godziny końca, uzupełnij</small>'; vc = 'warn'; val = '!'; }
      else {
        mid = L.hm(c.start) + '–' + L.hm(c.end) + '<small>' + L.dur(c.worked) + (c.state === 'auto' ? ', koniec z planu' : '') +
          (note ? ', ' + note : '') + '</small>';
        val = c.diff ? L.dur(c.diff, { plus: true }) : '0';
        vc = cls(c.diff);
      }
    } else {
      mid = L.TYPES[c.type] + (note ? '<small>' + note + '</small>' : (k > n.key ? '<small>zaplanowane</small>' : ''));
      if (c.type === 'otOff') { val = L.dur(c.diff, { plus: true }); vc = 'neg'; }
      else { val = ''; vc = 'tag-' + c.type; }
    }
    return '<button class="hrow t-' + c.type + '" data-a="edit" data-k="' + k + '">' + head + '<span class="hm">' + mid +
      '</span><span class="hv ' + vc + '">' + val + '</span></button>';
  }

  function adjRow(a) {
    var dt = L.dateOf(a.date);
    return '<button class="hrow adj" data-a="adjOpen" data-id="' + a.id + '"><span class="hd"><b>' + dt.getDate() + '</b><i>' +
      L.WD_SHORT[dt.getDay()] + '</i></span><span class="hm">' + esc(a.note || 'Korekta salda') +
      '<small>zmiana salda nadgodzin</small></span><span class="hv ' + cls(a.min) + '">' + L.dur(a.min, { plus: true }) + '</span></button>';
  }

  /* ---------- urlop i L4 ---------- */
  function rangeTxt(a, b) {
    var da = L.dateOf(a), db = L.dateOf(b);
    if (a === b) return fmtDay(a);
    if (da.getMonth() === db.getMonth()) return da.getDate() + '–' + db.getDate() + ' ' + L.MONTH_GEN[db.getMonth()];
    return fmtDay(a) + ' – ' + fmtDay(b);
  }

  function viewVac(n) {
    if (!vacY) vacY = +n.key.slice(0, 4);
    var y = vacY, v = L.vacYear(state, y, n), c = v.counts;
    var out = '<header class="phead"><button class="nav" data-a="vacMove" data-v="-1" aria-label="Poprzedni rok">‹</button><h1>Urlop i L4 ' + y +
      '</h1><button class="nav" data-a="vacMove" data-v="1" aria-label="Następny rok">›</button></header>';
    out += '<section class="vacbig"><p class="lbl">Zostało urlopu</p><p class="num">' + v.left + '<small>' + dni(v.left) + '</small></p>' +
      '<p class="meta">z ' + v.total + ' ' + dni(v.total) + (v.carry ? ' (' + v.days + ' + ' + v.carry + ' zaległego)' : '') +
      (v.planned ? ', w tym zaplanowane: ' + v.planned : '') + '</p></section>';
    out += '<section class="stats"><div><p class="lbl">Wzięty urlop</p><p class="v">' + v.used + '</p></div>' +
      '<div><p class="lbl">Na żądanie</p><p class="v' + (v.od > 4 ? ' neg' : '') + '">' + v.od + '<small>z 4</small></p></div>' +
      '<div><p class="lbl">L4</p><p class="v">' + c.sick + '<small>' + dni(c.sick) + '</small></p>' +
      (c.sick ? '<p class="sub">w tym ' + c.sickWork + ' roboczych</p>' : '') + '</div></section>';
    if (c.sick) out += '<p class="counts">L4 liczy się w dniach kalendarzowych (tak jak chorobowe i limit 33 dni w roku), ' +
      'ale widzisz też, ile z nich to dni robocze.</p>';
    out += '<button class="mbtn sun" data-a="absAdd"><span>Dodaj urlop, L4 albo wolne</span><b>+</b></button>';
    var gs = L.absenceGroups(state, y);
    if (gs.length) {
      out += '<p class="hint">Dotknij okres, żeby zmienić daty albo go usunąć.</p><section class="list">';
      gs.slice().reverse().forEach(function (g) {
        out += '<button class="hrow vg" data-a="absGroup" data-v="' + g.from + '" data-t="' + g.type + '"><span class="hd"><b>' + g.keys.length +
          '</b><i>' + dni(g.keys.length) + '</i></span><span class="hm">' + rangeTxt(g.from, g.to) + '<small>' + L.TYPES[g.type] +
          (g.type === 'sick' ? ', w tym ' + workCount(g.keys) + ' roboczych' : '') +
          (g.from > n.key ? ', zaplanowane' : '') + '</small></span><span class="hv tag-' + g.type + '"></span></button>';
      });
      out += '</section>';
    } else {
      out += '<p class="empty">W ' + y + ' nie ma jeszcze urlopu ani L4 w aplikacji.' + (v.before ? '' : ' Urlop wzięty wcześniej wpisz niżej jako liczbę dni.') + '</p>';
    }
    out += '<section class="settings">' +
      srow('vacDays', 'Wymiar urlopu', v.days + ' ' + dni(v.days)) +
      srow('vacCarry', 'Zaległy z ' + (y - 1), v.carry + ' ' + dni(v.carry), v.carryAuto ? 'liczony sam z poprzedniego roku' : '') +
      srow('vacBefore', 'Wykorzystane przed aplikacją', v.before + ' ' + dni(v.before)) + '</section>';
    var other = [];
    if (c.otOff) other.push('wolne za nadgodziny: ' + c.otOff + ' ' + dni(c.otOff));
    if (c.other) other.push('inne wolne: ' + c.other + ' ' + dni(c.other));
    if (other.length) out += '<p class="counts">Poza tym w ' + y + ': ' + other.join(', ') + '.</p>';
    return out;
  }

  /* ---------- ustawienia ---------- */
  function srow(action, label, value, hint) {
    return '<button class="srow" data-a="' + action + '"><span>' + label + (hint ? '<small>' + hint + '</small>' : '') +
      '</span><b>' + value + '</b></button>';
  }

  function viewSet(n) {
    var s = state.settings, bal = L.balance(state, n);
    var notifHint = s.notify && N && !nNotifOk() ? 'telefon blokuje powiadomienia, dotknij, żeby włączyć' :
      'przypomni, gdy możesz wychodzić';
    var wd = [1, 2, 3, 4, 5, 6, 0].filter(function (i) { return s.workDays.indexOf(i) >= 0; })
      .map(function (i) { return L.WD_SHORT[i]; }).join(', ');
    var out = '<header class="phead"><h1>Ustawienia</h1></header><section class="settings">' +
      srow('help', 'Jak to działa', '›', 'krótka instrukcja') +
      srow('setNorm', 'Norma dnia', L.dur(s.normMin), s.breakMin ? 'plus przerwa ' + L.dur(s.breakMin) : '') +
      srow('setShifts', 'Godziny zmian', s.shifts.length ? s.shifts.join(', ') : 'brak') +
      srow('setDays', 'Dni pracujące', wd || 'brak') +
      srow('setRound', 'Zaokrąglanie', s.round > 1 ? 'do ' + s.round + ' min' : 'co do minuty') +
      '<button class="srow" data-a="notifToggle"><span>Powiadomienie o wyjściu<small>' + notifHint + '</small></span>' +
      '<i class="switch' + (s.notify ? ' on' : '') + '" role="switch" aria-checked="' + !!s.notify + '"></i></button>' +
      srow('setBalance', 'Saldo nadgodzin', (bal < 0 ? '−' : '') + L.dur(Math.abs(bal)), 'ustaw, jeśli nie zgadza się z kadrami') +
      (N && N.pinWidget ? srow('widgetAdd', 'Widżet na ekranie głównym', widgetCount() > 0 ? 'dodany' : 'dodaj',
        'START i KONIEC bez otwierania aplikacji') : '') +
      srow('backup', 'Kopia zapasowa', 'wyślij / wczytaj') + '</section>' +
      '<button class="addrow danger" data-a="resetAsk">Usuń wszystkie dane</button>' +
      '<p class="foot">Dane są zapisane tylko w tym telefonie.' + (N && N.version ? ' Wersja ' + esc(N.version()) + '.' : '') + '</p>';
    return out;
  }

  /* ---------- powiadomienie o wyjściu ---------- */
  function syncAlarm(n) {
    if (!N || !N.scheduleExit) return;
    var cur = L.currentOpen(state, n), want = null, text = '';
    if (cur && state.settings.notify && cur.norm > 0) {
      var ts = L.epochMs(cur.key, cur.planned);
      if (ts > Date.now() + 30000) {
        want = ts;
        var bal = L.balance(state, n);
        text = 'Koniec pracy o ' + L.hm(cur.planned) + '.' + (cur.use ? ' Odbierasz ' + L.dur(cur.use) + ', zostanie ' + L.dur(bal - cur.use) + '.' : '');
      }
    }
    if (want === lastSched) return;
    lastSched = want;
    if (want) nSched(want, 'Możesz wychodzić', text); else nCancel();
  }
  function askNotif() {
    if (!N || !N.requestNotif || !state.settings.notify || state.meta.askedNotif) return;
    state.meta.askedNotif = true;
    save();
    try { N.requestNotif(); } catch (e) { }
  }

  /* ---------- akcje ---------- */
  function openDay(n) { return L.currentOpen(state, n || now()); }

  function doStart(k, t, force) {
    var prev = state.days[k];
    if (!force && prev && !L.isPlan(prev) && (prev.start || (prev.type && prev.type !== 'work'))) {
      sheetConfirm('Nadpisać wpis z ' + fmtDay(k) + '?', 'Ten dzień ma już wpis (' + (prev.start ? 'start ' + prev.start : L.TYPES[prev.type]) +
        '). Start ' + t + ' go zastąpi.', 'Nadpisz', function () { doStart(k, t, true); });
      return;
    }
    fresh = true;
    commit(function () {
      state.days[k] = {
        type: 'work', start: t, end: null, use: L.isPlan(prev) ? prev.plan : 0, norm: L.defaultNorm(k, state),
        brk: state.settings.breakMin, note: prev && prev.note ? prev.note : ''
      };
    }, 'Zapisano start ' + t + (L.isPlan(prev) ? ', odbierasz ' + L.dur(prev.plan) : ''));
    buzz();
    askNotif();
  }

  function doEnd(t) {
    var n = now(), c = openDay(n);
    if (!c) return;
    var e;
    if (t === 'now') e = n.abs - L.dayIndex(c.key) * 1440;
    else if (t === 'plan') e = c.planned;
    else { e = L.toMin(t); if (e < c.start) e += 1440; }
    if (e < c.start) e = c.start;
    commit(function () { state.days[c.key].end = L.hm(e); }, 'Zapisano koniec ' + L.hm(e));
    buzz();
  }

  var A = {
    tab: function (b) { tab = b.getAttribute('data-v'); closeSheet(); window.scrollTo(0, 0); render(); },
    start: function (b) { doStart(b.getAttribute('data-k'), b.getAttribute('data-t')); },
    startOther: function () {
      var n = now();
      sheetTime('Start o innej godzinie', n.key, L.hm(n.min), true, function (k, t) { doStart(k, t); });
    },
    absent: function (b) {
      var n = now(), t = b.getAttribute('data-v'), k = n.key;
      commit(function () { state.days[k] = { type: t, norm: state.settings.normMin }; }, 'Zapisano: ' + L.TYPES[t]);
      if (t === 'vacOD') {
        var v = L.vacYear(state, +k.slice(0, 4), n);
        if (v.od > 4) toast('To już ' + v.od + '. dzień na żądanie w tym roku (przysługują 4).', toastUndo);
      }
    },
    use: function (b) {
      var c = openDay(); if (!c) return;
      var v = +b.getAttribute('data-v');
      commit(function () { state.days[c.key].use = v; });
      buzz();
    },
    useOther: function () {
      var c = openDay(); if (!c) return;
      sheetAmount('Ile odbierasz dziś', c.use || 0, Math.floor(c.norm / 60), function (v) {
        commit(function () { state.days[c.key].use = Math.min(v, c.norm); });
      });
    },
    end: function (b) { doEnd(b.getAttribute('data-t')); },
    endOther: function () {
      var n = now(), c = openDay(n); if (!c) return;
      sheetTime('Koniec o innej godzinie', null, L.hm(n.min), false, function (k, t) { doEnd(t); });
    },
    editStart: function () {
      var c = openDay(); if (!c) return;
      sheetTime('Zmień godzinę startu', null, L.hm(c.start), false, function (k, t) {
        commit(function () { state.days[c.key].start = t; }, 'Zapisano start ' + t);
      });
    },
    cancelDay: function () {
      var c = openDay(); if (!c) return;
      commit(function () { delete state.days[c.key]; }, 'Start anulowany');
    },
    edit: function (b) { sheetDay(b.getAttribute('data-k')); },
    dayAdd: function () {
      var n = now(), k = n.key, i = 0;
      while (state.days[k] && i++ < 31) k = L.addDays(k, -1);
      sheetDay(state.days[k] ? n.key : k, true);
    },
    delDay: function (b) {
      var k = b.getAttribute('data-k');
      closeSheet();
      commit(function () { delete state.days[k]; }, 'Usunięto wpis z ' + fmtDay(k));
    },
    histMove: function (b) {
      var d = +b.getAttribute('data-v'), m = histYM.m + d, y = histYM.y;
      if (m < 1) { m = 12; y--; } else if (m > 12) { m = 1; y++; }
      histYM = { y: y, m: m };
      render();
    },
    vacMove: function (b) { vacY += +b.getAttribute('data-v'); render(); },
    absAdd: function () { sheetAbs({ from: now().key }); },
    absGroup: function (b) { sheetAbsGroup(b.getAttribute('data-v'), b.getAttribute('data-t')); },
    absEdit: function (b) {
      var g = findGroup(b.getAttribute('data-v'), b.getAttribute('data-t'));
      if (g) sheetAbs({ type: g.type, from: g.from, to: g.to, replace: g.keys, note: (state.days[g.from] || {}).note || '' });
    },
    reopen: function (b) {
      var k = b.getAttribute('data-k');
      commit(function () { if (state.days[k]) state.days[k].end = null; }, 'Cofnięto koniec, praca trwa');
    },
    help: function () { sheetHelp(); },
    vacDays: function () {
      var y = vacY, v = L.vacYear(state, y, now());
      sheetNum('Wymiar urlopu w ' + y, v.days, 0, 60,
        '20 dni przy stażu pracy poniżej 10 lat, 26 dni przy co najmniej 10 latach. Do stażu wlicza się szkoła.', function (x) {
          commit(function () {
            state.vacYears[y] = Object.assign({}, state.vacYears[y], { days: x });
            if (y >= +now().key.slice(0, 4)) state.settings.vacDefault = x;
          }, 'Zapisano wymiar urlopu: ' + x + ' ' + dni(x));
        });
    },
    vacCarry: function () {
      var y = vacY, v = L.vacYear(state, y, now());
      sheetNum('Zaległy urlop z ' + (y - 1), v.carry, 0, 99,
        'Niewykorzystane dni z poprzedniego roku. Trzeba je wziąć do 30 września.', function (x) {
          commit(function () { state.vacYears[y] = Object.assign({}, state.vacYears[y], { carry: x }); }, 'Zapisano zaległy urlop');
        }, '<button class="sbtn wide" data-a="vacCarryAuto">Licz samo z poprzedniego roku</button>');
    },
    vacCarryAuto: function () {
      var y = vacY;
      closeSheet();
      commit(function () {
        var c = Object.assign({}, state.vacYears[y]);
        delete c.carry;
        state.vacYears[y] = c;
      }, 'Zaległy urlop liczy się sam');
    },
    vacBefore: function () {
      var y = vacY, v = L.vacYear(state, y, now());
      sheetNum('Wykorzystane przed aplikacją', v.before, 0, 99,
        'Dni urlopu z ' + y + ', które wziąłeś, zanim zacząłeś używać aplikacji.', function (x) {
          commit(function () { state.vacYears[y] = Object.assign({}, state.vacYears[y], { before: x }); }, 'Zapisano');
        });
    },
    absDel: function (b) {
      var keys = b.getAttribute('data-v').split(','), t = (state.days[keys[0]] || {}).type;
      closeSheet();
      commit(function () { keys.forEach(function (k) { delete state.days[k]; }); },
        'Usunięto: ' + (L.TYPES[t] || 'wpisy') + ', ' + keys.length + ' ' + dni(keys.length));
    },
    setNorm: function () { sheetNorm(); },
    setShifts: function () { sheetShifts(); },
    setDays: function () { sheetWorkdays(); },
    setRound: function () { sheetRound(); },
    notifToggle: function () {
      var s = state.settings;
      if (s.notify && N && !nNotifOk()) { try { N.openNotifSettings(); } catch (e) { } return; }
      commit(function () { s.notify = !s.notify; if (s.notify) state.meta.askedNotif = false; },
        s.notify ? 'Powiadomienie wyłączone' : 'Powiadomienie włączone');
      if (state.settings.notify) askNotif();
    },
    setBalance: function () { sheetBalance(); },
    adjOpen: function (b) {
      var id = b.getAttribute('data-id'), a = state.adj.filter(function (x) { return String(x.id) === id; })[0];
      if (!a) return;
      openSheet(esc(a.note || 'Korekta salda'), '<p class="hint">' + fmtDay(a.date) + ': ' + L.dur(a.min, { plus: true }) +
        ' do salda nadgodzin.</p><button class="sbtn danger wide" data-a="adjDel" data-id="' + esc(id) + '">Usuń korektę</button>', null);
    },
    adjDel: function (b) {
      var id = b.getAttribute('data-id');
      closeSheet();
      commit(function () { state.adj = state.adj.filter(function (x) { return String(x.id) !== id; }); }, 'Usunięto korektę');
    },
    backup: function () { sheetBackup(); },
    exportShare: function () {
      var raw = JSON.stringify(state);
      if (N && N.share) { try { N.share(raw); } catch (e) { } return; }
      var ta = $('#imp'); if (ta) { ta.value = raw; ta.select(); }
      try { navigator.clipboard.writeText(raw); toast('Skopiowano kopię do schowka'); } catch (e) { }
    },
    importDo: function () {
      var raw = ($('#imp') || {}).value || '', s;
      try { s = JSON.parse(raw); } catch (e) { s = null; }
      if (!s || typeof s !== 'object' || typeof s.days !== 'object') { fieldError('#imp', 'To nie wygląda na kopię z tej aplikacji. Wklej cały tekst kopii.'); return; }
      closeSheet();
      commit(function () { state = L.normalize(s); state.meta.welcomed = true; }, 'Wczytano kopię (' + Object.keys(state.days).length + ' dni)');
    },
    plan: function () { sheetPlan(); },
    pDay: function (b) {
      var k = b.getAttribute('data-k'), i = pl.sel.indexOf(k);
      if (i >= 0) pl.sel.splice(i, 1); else pl.sel.push(k);
      planRender();
    },
    pAmt: function (b) {
      var v = b.getAttribute('data-v');
      pl.other = v === 'other';
      if (!pl.other) pl.amt = v === 'all' ? 'all' : +v;
      planRender();
    },
    pSave: function () { planApply(false); },
    pStart: function () { planApply(true); },
    pClear: function () {
      closeSheet();
      commit(function () { L.plans(state, now()).forEach(function (p) { clearPlan(p.key); }); }, 'Usunięto plan odbioru');
    },
    widgetAdd: function () {
      var ok = false;
      try { ok = !!N.pinWidget(); } catch (e) { }
      state.meta.widgetHint = true;
      save();
      render();
      if (!ok) sheetWidgetHelp();
    },
    widgetHintOff: function () { state.meta.widgetHint = true; save(); render(); },
    resetAsk: function () {
      sheetConfirm('Usunąć wszystkie dane?', 'Znikną wszystkie dni, urlopy i saldo. Przez kilka sekund będzie można to cofnąć.', 'Usuń wszystko', function () {
        commit(function () { state = L.newState(); state.meta.welcomed = true; }, 'Usunięto wszystkie dane');
      }, true);
    },
    undo: function () {
      var f = toastUndo;
      hideToast();
      if (f) f();
    },
    // arkusze
    sheetOk: function () { if (sheetOk && sheetOk() === false) return; closeSheet(); },
    sheetClose: function () { closeSheet(); },
    segPick: function (b) { segPick(b); },
    segToggle: function (b) { b.classList.toggle('on'); },
    numStep: function (b) {
      var i = $('#f-num'), v = (parseInt(i.value, 10) || 0) + (+b.getAttribute('data-v'));
      i.value = Math.max(+i.min, Math.min(+i.max, v));
    }
  };

  /* ---------- arkusze (okienka od dołu) ---------- */
  function openSheet(title, body, ok, mount, okLabel, onClose) {
    var sh = $('#sheet');
    sh.innerHTML = '<div class="scrim" data-a="sheetClose"></div><div class="panel" role="dialog" aria-modal="true" aria-label="' + esc(title.replace(/<[^>]+>/g, '')) + '">' +
      '<h2>' + title + '</h2>' + body + '<div class="sbtns">' +
      (ok ? '<button class="sbtn main" data-a="sheetOk">' + (okLabel || 'Zapisz') + '</button>' : '') +
      '<button class="sbtn" data-a="sheetClose">' + (ok ? 'Anuluj' : 'Zamknij') + '</button></div></div>';
    sh.hidden = false;
    sheetOk = ok || null;
    sheetClose = onClose || null;
    if (mount) mount(sh.querySelector('.panel'));
    void sh.offsetWidth;
    sh.classList.add('open');
  }
  function closeSheet() {
    var sh = $('#sheet');
    if (sh.hidden) return;
    sh.classList.remove('open');
    sh.hidden = true;
    sh.innerHTML = '';
    sheetOk = null;
    var f = sheetClose; sheetClose = null;
    if (f) f();
  }
  function field(label, inner, id) {
    return '<label class="field"' + (id ? ' id="' + id + '"' : '') + '><span>' + label + '</span>' + inner + '</label>';
  }
  function fieldError(sel, msg) {
    var el = $(sel); if (!el) return;
    var p = el.parentNode.querySelector('.err');
    if (!p) { p = document.createElement('p'); p.className = 'err'; el.parentNode.appendChild(p); }
    p.textContent = msg;
    el.classList.add('bad');
  }
  function hmSelect(id, min, maxH, step) {
    min = Math.max(0, Math.round(min || 0));
    var h = Math.floor(min / 60), m = min % 60, o = '<div class="hmsel"><select id="' + id + '-h" aria-label="godziny">';
    for (var i = 0; i <= maxH; i++) o += '<option value="' + i + '"' + (i === h ? ' selected' : '') + '>' + i + ' h</option>';
    o += '</select><select id="' + id + '-m" aria-label="minuty">';
    for (var j = 0; j < 60; j += step) o += '<option value="' + j + '"' + (j === m - m % step ? ' selected' : '') + '>' + j + ' min</option>';
    return o + '</select></div>';
  }
  function readHM(id) { return (+$('#' + id + '-h').value) * 60 + (+$('#' + id + '-m').value); }
  function setHM(id, min) {
    var h = $('#' + id + '-h'), m = $('#' + id + '-m');
    if (h) h.value = String(Math.floor(min / 60));
    if (m) m.value = String(min % 60 - (min % 60) % 15);
  }
  function segPick(b) {
    $$('#' + b.parentNode.id + ' button').forEach(function (x) { x.classList.toggle('on', x === b); });
  }
  function segVal(id) { var b = $('#' + id + ' .on'); return b ? b.getAttribute('data-v') : null; }

  function sheetConfirm(title, text, okLabel, fn, danger) {
    openSheet(title, '<p class="hint">' + text + '</p>', function () { setTimeout(fn, 0); }, function (sh) {
      if (danger) sh.querySelector('[data-a="sheetOk"]').classList.add('dangerfill');
    }, okLabel);
  }

  function sheetTime(title, k, t, withDate, cb) {
    var body = (withDate ? field('Dzień', '<input type="date" id="f-date" value="' + k + '">') : '') +
      field('Godzina', '<input type="time" id="f-time" value="' + t + '">');
    openSheet(title, body, function () {
      var tv = ($('#f-time').value || '').slice(0, 5);
      if (!/^\d\d:\d\d$/.test(tv)) { fieldError('#f-time', 'Wybierz godzinę.'); return false; }
      var kv = withDate ? $('#f-date').value : k;
      if (withDate && !/^\d{4}-\d\d-\d\d$/.test(kv)) { fieldError('#f-date', 'Wybierz dzień.'); return false; }
      setTimeout(function () { cb(kv, tv); }, 0);
    });
  }

  function sheetAmount(title, min, maxH, cb) {
    openSheet(title, field('Odbierasz', hmSelect('f-amt', min, Math.max(1, maxH), 5)), function () { cb(readHM('f-amt')); });
  }

  function sheetNum(title, val, min, max, hint, cb, extra) {
    var body = '<div class="stepper"><button type="button" data-a="numStep" data-v="-1" aria-label="mniej">−</button>' +
      '<input type="number" inputmode="numeric" id="f-num" value="' + val + '" min="' + min + '" max="' + max + '">' +
      '<button type="button" data-a="numStep" data-v="1" aria-label="więcej">+</button></div>' +
      (hint ? '<p class="hint">' + hint + '</p>' : '') + (extra || '');
    openSheet(title, body, function () {
      var v = parseInt($('#f-num').value, 10);
      if (isNaN(v) || v < min || v > max) { fieldError('#f-num', 'Wpisz liczbę od ' + min + ' do ' + max + '.'); return false; }
      cb(v);
    });
  }

  function sheetDay(k0, forceNew) {
    var exists = !!state.days[k0] && !forceNew;
    var d = exists ? JSON.parse(JSON.stringify(state.days[k0])) :
      { type: 'work', start: '', end: '', norm: L.defaultNorm(k0, state), brk: state.settings.breakMin, use: 0 };
    if (!d.type) d.type = 'work';
    if (d.norm == null) d.norm = d.type === 'work' ? L.defaultNorm(k0, state) : state.settings.normMin;
    var types = Object.keys(L.TYPES).map(function (t) {
      return '<button type="button" data-a="segPick" data-v="' + t + '" class="' + (d.type === t ? 'on' : '') + '">' + L.TYPES[t] + '</button>';
    }).join('');
    var body = field('Dzień', '<input type="date" id="e-date" value="' + k0 + '">') +
      '<div class="seg three" id="e-type">' + types + '</div>' +
      '<div id="e-work"><div class="two">' + field('Start', '<input type="time" id="e-start" value="' + (d.start || '') + '">') +
      field('Koniec', '<input type="time" id="e-end" value="' + (d.end || '') + '">') + '</div></div>' +
      field('<span id="e-norm-lbl">Norma tego dnia</span>', hmSelect('e-norm', d.norm, 16, 15), 'e-normf') +
      '<p class="preview" id="e-prev"></p>' +
      field('Notatka', '<input type="text" id="e-note" maxlength="80" value="' + esc(d.note || '') + '" placeholder="np. zostałem na zleceniu">') +
      (exists ? '<button class="sbtn danger wide" data-a="delDay" data-k="' + k0 + '">Usuń wpis</button>' : '');

    function collect() {
      var t = segVal('e-type') || 'work', k = $('#e-date').value;
      var nd = { type: t, note: $('#e-note').value.trim() };
      if (t === 'work') {
        nd.start = ($('#e-start').value || '').slice(0, 5);
        nd.end = ($('#e-end').value || '').slice(0, 5) || null;
        nd.norm = readHM('e-norm');
        nd.brk = d.brk != null ? d.brk : state.settings.breakMin;
        nd.use = d.use || 0;
      } else if (t === 'otOff') nd.norm = readHM('e-norm');
      else nd.norm = state.settings.normMin;
      return { k: k, d: nd };
    }
    function update() {
      var x = collect(), t = x.d.type, p = $('#e-prev');
      $('#e-work').hidden = t !== 'work';
      $('#e-normf').hidden = t !== 'work' && t !== 'otOff';
      $('#e-norm-lbl').textContent = t === 'otOff' ? 'Ile odbierasz' : 'Norma tego dnia';
      if (t === 'work') {
        if (!x.d.start) { p.textContent = 'Wpisz godzinę startu.'; return; }
        var c = L.calc(x.k || k0, x.d, state, now());
        if (c.state === 'open') p.textContent = 'W trakcie. Wyjście o ' + L.hm(c.planned) + '.';
        else if (c.state === 'future') p.textContent = 'Zaplanowany dzień pracy.';
        else if (c.state === 'missing') p.textContent = 'Wpisz godzinę końca.';
        else p.textContent = 'Przepracowane ' + L.dur(c.worked) + (c.state === 'auto' ? ' (koniec z planu ' + L.hm(c.end) + ')' : '') + '. ' +
          (c.diff > 0 ? 'Nadgodziny: +' + L.dur(c.diff) + '.' : c.diff < 0 ? 'Odebrane z nadgodzin: ' + L.dur(-c.diff) + '.' : 'Równo z normą.');
      } else if (t === 'otOff') p.textContent = 'Odejmie ' + L.dur(x.d.norm) + ' od nadgodzin.';
      else if (t === 'vac' || t === 'vacOD') p.textContent = 'Liczy się jako dzień urlopu.';
      else p.textContent = 'Nie zmienia nadgodzin ani urlopu.';
    }
    openSheet(exists ? 'Edytuj dzień' : 'Dodaj dzień', body, function () {
      var x = collect();
      if (!/^\d{4}-\d\d-\d\d$/.test(x.k)) { fieldError('#e-date', 'Wybierz dzień.'); return false; }
      if (x.d.type === 'work' && !x.d.start) { fieldError('#e-start', 'Wpisz start.'); return false; }
      commit(function () {
        if (exists && x.k !== k0) delete state.days[k0];
        state.days[x.k] = x.d;
      }, 'Zapisano ' + fmtDay(x.k));
    }, function (sh) {
      sh.addEventListener('input', update);
      sh.addEventListener('change', update);
      sh.addEventListener('click', function (e) { if (e.target.closest('#e-type')) setTimeout(update, 0); });
      var di = $('#e-date');
      di.addEventListener('change', function () {
        if (!exists && /^\d{4}-\d\d-\d\d$/.test(di.value)) { setHM('e-norm', L.defaultNorm(di.value, state)); update(); }
      });
      update();
    });
  }

  function workCount(keys) { return keys.filter(function (k) { return L.isWorkday(k, state); }).length; }

  function findGroup(from, type) {
    return L.absenceGroups(state, +from.slice(0, 4)).filter(function (x) { return x.from === from && x.type === type; })[0];
  }

  // urlop, L4 albo wolne od–do (o.replace = dni zmienianego okresu)
  function sheetAbs(o) {
    o = o || {};
    var n = now(), rep = o.replace || [], isDate = function (x) { return /^\d{4}-\d\d-\d\d$/.test(x); };
    var body = '<div class="seg three" id="a-type">' + L.ABSENCES.map(function (t) {
      return '<button type="button" data-a="segPick" data-v="' + t + '" class="' + (t === (o.type || 'vac') ? 'on' : '') + '">' + L.TYPES[t] + '</button>';
    }).join('') + '</div><div class="two">' + field('Od', '<input type="date" id="a-from" value="' + (o.from || n.key) + '">') +
      field('Do', '<input type="date" id="a-to" value="' + (o.to || o.from || n.key) + '">') + '</div>' +
      field('Notatka (nie musi być)', '<input type="text" id="a-note" maxlength="60" value="' + esc(o.note || '') + '" placeholder="np. opieka nad dzieckiem">') +
      '<p class="preview" id="a-prev"></p>';
    function pick() {
      var t = segVal('a-type') || 'vac', a = $('#a-from').value, b = $('#a-to').value;
      return { t: t, ks: isDate(a) && isDate(b) ? L.absenceDays(state, t, a, b) : null };
    }
    function update() {
      var x = pick(), t = x.t, ks = x.ks, p = $('#a-prev'), txt;
      if (!ks) { p.textContent = 'Wybierz daty od i do.'; return; }
      if (!ks.length) { p.textContent = 'W tym okresie nie ma dni roboczych.'; return; }
      var clash = ks.filter(function (k) { return state.days[k] && rep.indexOf(k) < 0 && state.days[k].type !== t; }).length;
      if (t === 'sick') {
        var wd = ks.filter(function (k) { return L.isWorkday(k, state); }).length;
        txt = ks.length + ' ' + dni(ks.length) + ' L4 (liczone kalendarzowo, jak zwolnienie), w tym ' + wd + ' roboczych.';
      } else if (t === 'vac' || t === 'vacOD') {
        var v = L.vacYear(state, +ks[0].slice(0, 4), now());
        var isVac = function (k) { var d = state.days[k]; return !!d && (d.type === 'vac' || d.type === 'vacOD'); };
        var left = v.left - ks.length + ks.filter(isVac).length + rep.filter(function (k) { return isVac(k) && ks.indexOf(k) < 0; }).length;
        txt = ks.length + ' ' + dni(ks.length) + ' roboczych (bez weekendów i świąt). Zostanie ' + left + ' ' + dni(left) + ' urlopu.';
        if (t === 'vacOD' && v.od + ks.length - ks.filter(function (k) { return state.days[k] && state.days[k].type === 'vacOD'; }).length > 4) {
          txt += ' Uwaga: na żądanie przysługują 4 dni w roku.';
        }
      } else if (t === 'otOff') {
        txt = ks.length + ' ' + dni(ks.length) + ' roboczych. Odejmie ' + L.dur(ks.length * state.settings.normMin) + ' z nadgodzin.';
      } else {
        txt = ks.length + ' ' + dni(ks.length) + ' roboczych. Nie zmienia nadgodzin ani urlopu.';
      }
      if (clash) txt += ' ' + clash + ' ' + dni(clash) + ' ma już inny wpis i zostanie zastąpione.';
      p.textContent = txt;
    }
    openSheet(rep.length ? 'Zmień okres' : 'Urlop, L4 albo wolne', body, function () {
      var x = pick();
      if (!x.ks) { fieldError('#a-to', 'Wybierz daty.'); return false; }
      if (!x.ks.length) { fieldError('#a-to', 'W tym okresie nie ma dni roboczych.'); return false; }
      var note = $('#a-note').value.trim(), ks = x.ks, t = x.t;
      commit(function () {
        rep.forEach(function (k) { delete state.days[k]; });
        ks.forEach(function (k) {
          var e = { type: t, norm: state.settings.normMin };
          if (note) e.note = note;
          state.days[k] = e;
        });
      }, (rep.length ? 'Zmieniono: ' : 'Zapisano: ') + L.TYPES[t] + ', ' + rangeTxt(ks[0], ks[ks.length - 1]) + ' (' + ks.length + ' ' + dni(ks.length) + ')');
    }, function (panel) {
      panel.addEventListener('input', update);
      panel.addEventListener('change', update);
      panel.addEventListener('click', function (e) { if (e.target.closest('#a-type')) setTimeout(update, 0); });
      $('#a-from').addEventListener('change', function () { if ($('#a-to').value < $('#a-from').value) $('#a-to').value = $('#a-from').value; update(); });
      update();
    }, rep.length ? 'Zapisz' : 'Dodaj');
  }

  function sheetAbsGroup(from, type) {
    var g = findGroup(from, type);
    if (!g) return;
    var note = (state.days[g.from] || {}).note || '';
    var list = g.keys.map(function (k) { return '<li>' + cap(L.WD_SHORT[L.dateOf(k).getDay()]) + ' ' + fmtDay(k) + '</li>'; }).join('');
    openSheet(L.TYPES[g.type] + ': ' + rangeTxt(g.from, g.to), '<p class="hint">' + g.keys.length + ' ' + dni(g.keys.length) +
      (g.type === 'sick' ? ', w tym ' + workCount(g.keys) + ' roboczych' : '') +
      (note ? ', ' + esc(note) : '') + '.</p><ul class="days">' + list + '</ul>' +
      '<button class="sbtn main wide" data-a="absEdit" data-v="' + g.from + '" data-t="' + g.type + '">Zmień daty</button>' +
      '<button class="sbtn danger wide" data-a="absDel" data-v="' + g.keys.join(',') + '">Usuń cały okres</button>', null);
  }

  function sheetHelp() {
    openSheet('Jak to działa', '<ul class="help">' +
      '<li><b>Aplikacja nie musi być włączona.</b> Nic nie działa w tle, dane są zapisane w telefonie. Potrzebujesz jej tylko na początku i na końcu pracy, a do tego wystarczy widżet.</li>' +
      '<li><b>Rano START, po pracy KONIEC.</b> W aplikacji albo na widżecie. Zapomnisz KONIEC? Dzień zamknie się sam o planowanej godzinie wyjścia. Zapomnisz START? Dodaj dzień w Historii.</li>' +
      '<li><b>Pomyłka?</b> Po każdym dotknięciu przez kilka sekund jest „Cofnij”. Później: na ekranie Dziś przyciski pod „Pomyłka?”, a każdy dzień poprawisz albo usuniesz w Historii (dotknij go w kalendarzu).</li>' +
      '<li><b>Odbiór nadgodzin:</b> „Odbierz nadgodziny” pokaże, o której wychodzisz. Zaznacz kilka dni, żeby je rozłożyć.</li>' +
      '<li><b>Urlop, L4, inne wolne:</b> zakładka „Urlop i L4” → „Dodaj” → od–do. Okres zmienisz albo usuniesz jednym dotknięciem. Urlop liczy się w dniach roboczych. L4 w kalendarzowych, bo tak liczy się chorobowe i limit 33 dni w roku; obok widać, ile z nich to dni robocze.</li>' +
      '<li><b>Powiadomienie</b> „Możesz wychodzić” przyjdzie samo, nawet przy zamkniętej aplikacji. Widżet odświeża się sam.</li>' +
      '<li><b>Kopia zapasowa</b> (Ustawienia): wyślij ją sobie co jakiś czas. Bez niej dane znikną po odinstalowaniu aplikacji.</li></ul>', null);
  }

  function sheetNorm() {
    var s = state.settings;
    var brk = [0, 15, 30, 45, 60].map(function (m) {
      return '<option value="' + m + '"' + (m === s.breakMin ? ' selected' : '') + '>' + (m ? L.dur(m) : 'brak') + '</option>';
    }).join('');
    openSheet('Norma dnia', field('Ile godzin dziennie', hmSelect('n-norm', s.normMin, 16, 15)) +
      field('Dodatkowa przerwa poza czasem pracy', '<select id="n-brk">' + brk + '</select>') +
      '<p class="hint">15 minut przerwy wlicza się do 8 godzin, więc jej tu nie dodawaj. Wpisz tylko przerwę, o którą dłużej jesteś w pracy.</p>',
      function () {
        var nm = readHM('n-norm');
        if (nm < 60) { fieldError('#n-norm-h', 'Norma musi mieć co najmniej 1 h.'); return false; }
        commit(function () { s.normMin = nm; s.breakMin = +$('#n-brk').value; }, 'Zapisano normę ' + L.dur(nm));
      });
  }

  function sheetShifts() {
    openSheet('Godziny zmian', field('O której zaczynasz zmiany', '<input type="text" id="s-shifts" value="' +
      state.settings.shifts.join(', ') + '" placeholder="6:00, 14:00, 22:00">') +
      '<p class="hint">Oddziel przecinkami. Przycisk Start sam podpowie najbliższą zmianę. Bez godzin Start zapisze aktualną godzinę.</p>',
      function () {
        var sh = L.parseTimes($('#s-shifts').value);
        commit(function () { state.settings.shifts = sh; }, 'Zapisano godziny zmian');
      });
  }

  function sheetWorkdays() {
    var wd = state.settings.workDays;
    var b = [1, 2, 3, 4, 5, 6, 0].map(function (i) {
      return '<button type="button" data-a="segToggle" data-v="' + i + '" class="' + (wd.indexOf(i) >= 0 ? 'on' : '') + '">' + cap(L.WD_SHORT[i]) + '</button>';
    }).join('');
    openSheet('Dni pracujące', '<div class="seg seven" id="wd">' + b + '</div><p class="hint">W pozostałe dni i w święta cały czas pracy liczy się jako nadgodziny.</p>',
      function () {
        var v = $$('#wd .on').map(function (x) { return +x.getAttribute('data-v'); });
        commit(function () { state.settings.workDays = v; }, 'Zapisano dni pracujące');
      });
  }

  function sheetRound() {
    var r = state.settings.round;
    var b = [[1, 'Co do minuty'], [5, 'Do 5 min'], [10, 'Do 10 min'], [15, 'Do 15 min'], [30, 'Do 30 min']].map(function (o) {
      return '<button type="button" data-a="segPick" data-v="' + o[0] + '" class="' + (o[0] === r ? 'on' : '') + '">' + o[1] + '</button>';
    }).join('');
    openSheet('Zaokrąglanie', '<div class="seg one" id="rnd">' + b + '</div>' +
      '<p class="hint">Gdy wyjdziesz parę minut po czasie albo przed czasem, różnica się zaokrągla. Przy 15 min: do 7 minut nie liczy się wcale, od 8 minut liczy się 15. ' +
      'Odbiór wybrany na ekranie Dziś liczy się zawsze dokładnie.</p>',
      function () {
        var v = +(segVal('rnd') || 15);
        commit(function () { state.settings.round = v; }, 'Zapisano zaokrąglanie');
      });
  }

  function sheetBalance() {
    var bal = L.balance(state, now());
    openSheet('Ustaw saldo', '<p class="hint">W aplikacji jest teraz: <b>' + (bal < 0 ? 'do odrobienia ' : '') + L.dur(Math.abs(bal)) +
      '</b>. Wpisz, ile masz naprawdę (np. według kadr), a aplikacja wyrówna różnicę.</p>' +
      '<div class="seg two" id="b-sign"><button type="button" data-a="segPick" data-v="1" class="' + (bal >= 0 ? 'on' : '') + '">Nadgodziny</button>' +
      '<button type="button" data-a="segPick" data-v="-1" class="' + (bal < 0 ? 'on' : '') + '">Do odrobienia</button></div>' +
      field('Ile', hmSelect('b-amt', Math.abs(bal), 200, 5)),
      function () {
        var target = (+(segVal('b-sign') || 1)) * readHM('b-amt');
        var diff = target - L.balance(state, now());
        if (!diff) return;
        commit(function () { state.adj.push({ id: Date.now(), date: now().key, min: diff, note: 'Korekta salda' }); },
          'Saldo ustawione: ' + (target < 0 ? 'do odrobienia ' : '') + L.dur(Math.abs(target)));
      }, null, 'Ustaw');
  }

  function sheetBackup() {
    openSheet('Kopia zapasowa', '<p class="hint">Dane są tylko w tym telefonie. Wyślij sobie kopię, np. na maila albo do Dysku Google, zanim zmienisz telefon albo odinstalujesz aplikację.</p>' +
      '<button class="sbtn main wide" data-a="exportShare">Wyślij kopię</button>' +
      field('Wczytaj kopię: wklej tu cały jej tekst', '<textarea id="imp" rows="4"></textarea>') +
      '<button class="sbtn wide" data-a="importDo">Wczytaj kopię</button>', null);
  }

  /* ---------- odbiór i rozłożenie nadgodzin ---------- */
  var pl = null;

  function widgetCount() { try { return N && N.widgetCount ? N.widgetCount() : 0; } catch (e) { return 0; } }

  function clearPlan(k) {
    var d = state.days[k];
    if (!L.isPlan(d)) return;
    if (d.note) delete d.plan; else delete state.days[k];
  }

  // najczęstsza godzina startu z ostatnich dni
  function usualStart() {
    var cnt = {}, best = null;
    Object.keys(state.days).sort().slice(-40).forEach(function (k) {
      var d = state.days[k];
      if ((d.type || 'work') === 'work' && d.start) cnt[d.start] = (cnt[d.start] || 0) + 1;
    });
    Object.keys(cnt).forEach(function (t) { if (!best || cnt[t] > cnt[best]) best = t; });
    return best;
  }

  // dni do wyboru: trwająca zmiana + kolejne dni robocze bez innych wpisów
  function planCandidates(n) {
    var cur = L.currentOpen(state, n), out = [];
    if (cur && cur.norm > 0) out.push(cur.key);
    L.nextWorkdays(state, n.key, 16).forEach(function (k) {
      if (out.length >= 8 || out.indexOf(k) >= 0) return;
      var d = state.days[k];
      if (!d || L.isPlan(d) || ((d.type || 'work') === 'work' && !d.start)) out.push(k);
    });
    return out;
  }

  function planTotal() { return pl.amt === 'all' ? Math.max(0, pl.bal) : pl.amt; }

  function sheetPlan() {
    var n = now(), bal = L.balance(state, n), cur = L.currentOpen(state, n);
    var days = planCandidates(n);
    if (!days.length) { toast('Nie ma wolnych dni roboczych do zaplanowania.'); return; }
    var ex = L.plans(state, n);
    var sel = ex.map(function (p) { return p.key; }).filter(function (k) { return days.indexOf(k) >= 0; });
    if (cur && cur.use > 0 && sel.indexOf(cur.key) < 0) sel.unshift(cur.key);
    if (!sel.length) sel = [days[0]];
    var planned = ex.reduce(function (a, p) { return a + p.min; }, 0) + (cur ? cur.use : 0);
    var o = L.startOptions(state, n);
    pl = {
      days: days, sel: sel, bal: bal, cur: cur, hadPlans: ex.length > 0, other: false,
      amt: planned > 0 ? (planned === bal ? 'all' : planned) : (bal > 0 ? 'all' : 30),
      start: cur ? L.hm(cur.start) : (o.primary ? o.primary.hm : (usualStart() || state.settings.shifts[0] || '07:00'))
    };
    var body = '<p class="hint">' + (bal >= 0 ? 'Masz <b>' + L.dur(bal) + '</b> nadgodzin.' : 'Masz <b>' + L.dur(-bal) + '</b> do odrobienia.') + '</p>' +
      field('Zaczynasz o', '<input type="time" id="pl-start" value="' + pl.start + '">') +
      (cur ? '<p class="meta">Dziś liczy się od prawdziwego startu: ' + L.hm(cur.start) + '.</p>' : '') +
      '<p class="lbl gap">Ile odbierasz</p><div class="grid" id="pl-amt"></div><div id="pl-other"></div>' +
      '<p class="lbl gap">Kiedy <span class="lblsub">(zaznacz kilka dni, żeby rozłożyć)</span></p><div class="chips tight" id="pl-days"></div>' +
      '<div id="pl-out"></div><div id="pl-btns"></div>';
    openSheet('Odbierz nadgodziny', body, null, function (panel) {
      var si = panel.querySelector('#pl-start');
      function upd() { if (/^\d\d:\d\d/.test(si.value)) { pl.start = si.value.slice(0, 5); planRender(true); } }
      si.addEventListener('input', upd);
      si.addEventListener('change', upd);
      panel.addEventListener('change', function (e) {
        if (e.target.id === 'pl-oh' || e.target.id === 'pl-om') { pl.amt = readHM('pl-o'); planRender(true); }
      });
      planRender();
    });
  }

  function planRender(keepOther) {
    var n = now(), total = planTotal();
    var presets = [[30, '30 min'], [60, '1 h'], [90, '1,5 h'], [120, '2 h'], [180, '3 h'], [240, '4 h']];
    var isPreset = pl.amt === 'all' || presets.some(function (p) { return p[0] === pl.amt; });
    var amt = '<button class="tile' + (pl.amt === 'all' && !pl.other ? ' on' : '') + '" data-a="pAmt" data-v="all"' + (pl.bal > 0 ? '' : ' disabled') +
      '>Wszystko' + (pl.bal > 0 ? '<small>' + L.dur(pl.bal) + '</small>' : '') + '</button>';
    presets.forEach(function (p) {
      amt += '<button class="tile' + (pl.amt === p[0] && !pl.other ? ' on' : '') + '" data-a="pAmt" data-v="' + p[0] + '">' + p[1] + '</button>';
    });
    amt += '<button class="tile' + (pl.other || !isPreset ? ' on' : '') + '" data-a="pAmt" data-v="other">' + (!isPreset ? L.dur(pl.amt) : 'Inne') + '</button>';
    $('#pl-amt').innerHTML = amt;
    if (!keepOther) $('#pl-other').innerHTML = pl.other ? field('Inna ilość', hmSelect('pl-o', typeof pl.amt === 'number' ? pl.amt : 0, 40, 5)) : '';
    $('#pl-days').innerHTML = pl.days.map(function (k) {
      return '<button class="chip' + (pl.sel.indexOf(k) >= 0 ? ' on' : '') + '" data-a="pDay" data-k="' + k + '">' + dayLabel(k, n) +
        (k === n.key || k === L.addDays(n.key, 1) ? ' <small>' + fmtDayW(k) + '</small>' : '') + '</button>';
    }).join('');

    var keys = pl.sel.slice().sort(), out = '', btns = '';
    if (!keys.length) {
      out = '<p class="preview">Zaznacz co najmniej jeden dzień.</p>';
    } else {
      var rows = L.planPreview(state, keys, total, pl.start, n);
      var used = rows.reduce(function (a, r) { return a + r.use; }, 0);
      if (rows.length === 1) {
        var r = rows[0];
        out = '<section class="stencil mini"><p class="lbl">' + (r.full ? dayLabel(r.key, n) + ' masz' : 'Wychodzisz o') + '</p>' +
          '<p class="exit">' + (r.full ? 'wolne' : L.hm(r.exit)) + '</p><p class="cnt">' + dayLabel(r.key, n) + ', odbierasz ' + L.dur(r.use) + '</p></section>';
      } else {
        out = '<div class="plist">' + rows.map(function (r) {
          return '<div class="prow"><span>' + dayLabel(r.key, n) +
            (r.key === n.key || r.key === L.addDays(n.key, 1) ? ' <small>' + fmtDayW(r.key) + '</small>' : '') + '</span><span>' + (r.use ? L.dur(r.use) : '—') + '</span><b>' + (r.full ? 'wolne' : L.hm(r.exit)) + '</b></div>';
        }).join('') + '</div>';
      }
      var left = pl.bal - used;
      out += '<p class="after' + (left < 0 ? ' neg' : '') + '">' + (left >= 0 ? 'Zostanie Ci ' + L.dur(left) + '.' : 'Zabraknie ' + L.dur(-left) + ', będzie do odrobienia.') + '</p>';
      if (rows.some(function (r) { return r.capped; })) out += '<p class="after neg">Jednego dnia możesz odebrać najwyżej ' + L.dur(rows[0].norm) + '. Zaznacz więcej dni.</p>';
      var today = state.days[n.key];
      var canStart = rows.some(function (r) { return r.key === n.key && !r.open && !r.full; }) && !(today && today.start);
      var tr = rows.filter(function (r) { return r.key === n.key; })[0];
      if (canStart) btns += '<button class="mbtn go" data-a="pStart"><span>Start ' + pl.start + '</span><b class="sm">wyjście ' + L.hm(tr.exit) + '</b></button>';
      var onlyToday = rows.length === 1 && rows[0].open;
      btns += '<button class="sbtn ' + (canStart ? '' : 'main ') + 'wide" data-a="pSave">' + (onlyToday ? 'Zapisz' : canStart ? 'Tylko zapisz plan' : 'Zapisz plan') + '</button>';
    }
    if (pl.hadPlans) btns += '<button class="sbtn danger wide" data-a="pClear">Usuń plan</button>';
    $('#pl-out').innerHTML = out;
    $('#pl-btns').innerHTML = btns;
  }

  function planApply(startNow) {
    var n = now(), keys = pl.sel.slice().sort();
    if (!keys.length) return;
    var rows = L.planPreview(state, keys, planTotal(), pl.start, n);
    var cur = L.currentOpen(state, n), msg, startStr = pl.start;
    commit(function () {
      L.plans(state, n).forEach(function (p) { clearPlan(p.key); });
      if (cur && keys.indexOf(cur.key) < 0 && state.days[cur.key]) state.days[cur.key].use = 0;
      rows.forEach(function (r) {
        var d = state.days[r.key], note = d && d.note ? d.note : '';
        if (r.open) { d.use = r.use; return; }
        if (startNow && r.key === n.key && !r.full) {
          state.days[r.key] = { type: 'work', start: startStr, end: null, use: r.use, norm: r.norm, brk: state.settings.breakMin, note: note };
          return;
        }
        if (r.full) state.days[r.key] = { type: 'otOff', norm: r.norm, note: note };
        else if (r.use > 0) state.days[r.key] = { type: 'work', plan: r.use, note: note };
      });
      closeSheet();
    }, (function () {
      var t = rows.filter(function (r) { return r.key === n.key; })[0];
      if (startNow && t) return 'Zapisano start ' + startStr + ', wyjście ' + L.hm(t.exit);
      if (rows.length === 1 && rows[0].open) return 'Odbierasz dziś ' + L.dur(rows[0].use) + ', wyjście ' + L.hm(rows[0].exit);
      if (rows.length === 1) return 'Zapisano plan: ' + dayLabel(rows[0].key, n).toLowerCase() + ' ' + L.dur(rows[0].use);
      return 'Zapisano plan: ' + rows.length + ' dni, razem ' + L.dur(rows.reduce(function (a, r) { return a + r.use; }, 0));
    })());
    if (startNow) { fresh = true; buzz(); askNotif(); }
  }

  function sheetWidgetHelp() {
    openSheet('Widżet na ekran główny', '<p class="hint">Telefon nie pozwolił dodać widżetu automatycznie. Zrób to ręcznie:</p>' +
      '<ol class="steps"><li>Przytrzymaj palec na pustym miejscu ekranu głównego.</li><li>Wybierz <b>Widżety</b>.</li>' +
      '<li>Znajdź <b>Czas pracy</b> i przeciągnij go na ekran.</li></ol>', null);
  }

  function sheetWelcome() {
    var n = now(), y = +n.key.slice(0, 4), s = state.settings;
    openSheet('Na start', '<p class="hint">Uzupełnij, co już masz. Wszystko zmienisz później.</p>' +
      field('Nadgodziny do odbioru, które już masz', hmSelect('w-bal', 0, 80, 5)) +
      '<div class="two">' + field('Urlop na ' + y + ' (dni)', '<input type="number" inputmode="numeric" id="w-vac" value="' + s.vacDefault + '" min="0" max="60">') +
      field('Już wykorzystane', '<input type="number" inputmode="numeric" id="w-used" value="0" min="0" max="60">') + '</div>' +
      field('O której zaczynasz zmiany', '<input type="text" id="w-shifts" value="' + s.shifts.join(', ') + '">') +
      '<p class="hint">Np. 6:00, 14:00, 22:00. Te godziny będą na przycisku Start.</p>',
      function () {
        var bal = readHM('w-bal'), vac = parseInt($('#w-vac').value, 10), used = parseInt($('#w-used').value, 10);
        var sh = L.parseTimes($('#w-shifts').value);
        if (isNaN(vac) || vac < 0) vac = s.vacDefault;
        if (isNaN(used) || used < 0) used = 0;
        commit(function () {
          state.settings.vacDefault = vac;
          state.vacYears[y] = Object.assign({}, state.vacYears[y], { days: vac, before: used });
          if (sh.length) state.settings.shifts = sh;
          if (bal) state.adj.push({ id: Date.now(), date: n.key, min: bal, note: 'Saldo na start' });
          state.meta.welcomed = true;
        });
      }, null, 'Gotowe', function () {
        // zamknięte bez „Gotowe” też liczy się jako obejrzane
        if (!state.meta.welcomed) { state.meta.welcomed = true; save(); }
      });
  }

  /* ---------- komunikat z „Cofnij” ---------- */
  function toast(msg, undo) {
    var t = $('#toast');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button data-a="undo">Cofnij</button>' : '');
    t.classList.add('show');
    toastUndo = undo || null;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 6000);
  }
  function hideToast() {
    $('#toast').classList.remove('show');
    toastUndo = null;
  }

  /* ---------- zdarzenia ---------- */
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-a]') : null;
    if (!b || b.disabled) return;
    var f = A[b.getAttribute('data-a')];
    if (f) { e.preventDefault(); f(b); }
  });
  document.addEventListener('touchstart', function (e) {
    touching = true;
    // dotknięcie gdzie indziej chowa komunikat, żeby nie zasłaniał przycisków
    if ($('#toast').classList.contains('show') && !e.target.closest('#toast')) hideToast();
  }, { passive: true });
  document.addEventListener('touchend', function () { setTimeout(function () { touching = false; }, 400); }, { passive: true });
  document.addEventListener('touchcancel', function () { touching = false; }, { passive: true });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && $('#sheet').hidden) { reload(); render(); } });

  // co kilka sekund: nowa minuta = odśwież ekran Dziś
  setInterval(function () {
    if (touching || !$('#sheet').hidden) return;
    var n = now();
    if (n.abs !== lastMin) { reload(); if (tab === 'today') render(); else { lastMin = n.abs; syncAlarm(n); } }
  }, 5000);

  // Android: przycisk Wstecz i powrót do aplikacji
  window.onAndroidBack = function () {
    if (!$('#sheet').hidden) { closeSheet(); return true; }
    if (tab !== 'today') { tab = 'today'; render(); return true; }
    return false;
  };
  window.onAndroidResume = function () { if ($('#sheet').hidden) { reload(); render(); } };

  /* ---------- start ---------- */
  state = load();
  var first = !state;
  if (!state) state = L.newState();
  render();
  if (first || !state.meta.welcomed) sheetWelcome();
  window.__cp = { get state() { return state; }, render: render };   // do testów
})();
