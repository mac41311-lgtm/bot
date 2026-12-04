/* Czas pracy – obliczenia (bez wyglądu). Działa w telefonie i w testach (Node). */
(function (root) {
  'use strict';

  var TYPES = {
    work: 'Praca',
    vac: 'Urlop',
    vacOD: 'Urlop na żądanie',
    sick: 'L4',
    otOff: 'Wolne za nadgodziny',
    other: 'Inne wolne'
  };
  var WEEKDAY = ['niedziela', 'poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota'];
  var WD_SHORT = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
  var MONTH = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień',
    'wrzesień', 'październik', 'listopad', 'grudzień'];
  var MONTH_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia',
    'września', 'października', 'listopada', 'grudnia'];

  var DEFAULTS = {
    normMin: 480,                       // norma dnia w minutach (8 h)
    breakMin: 0,                        // dodatkowa przerwa NIEwliczana do czasu pracy
    shifts: ['06:00', '14:00', '22:00'],// godziny rozpoczęcia zmian (przyciski Start)
    workDays: [1, 2, 3, 4, 5],          // pn–pt (0 = niedziela)
    round: 15,                          // zaokrąglanie odchyleń od planu; 1 = co do minuty
    notify: true,                       // powiadomienie o godzinie wyjścia
    vacDefault: 26                      // wymiar urlopu (dni)
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function newState() {
    return { v: 1, settings: clone(DEFAULTS), days: {}, adj: [], vacYears: {}, meta: {} };
  }

  function normalize(s) {
    var n = newState();
    if (!s || typeof s !== 'object') return n;
    n.settings = Object.assign(n.settings, s.settings || {});
    if (s.days && typeof s.days === 'object') n.days = s.days;
    if (Array.isArray(s.adj)) n.adj = s.adj;
    if (s.vacYears && typeof s.vacYears === 'object') n.vacYears = s.vacYears;
    if (s.meta && typeof s.meta === 'object') n.meta = s.meta;
    return n;
  }

  /* ---------- daty i godziny ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function keyOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function dateOf(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(k, n) { var d = dateOf(k); d.setDate(d.getDate() + n); return keyOf(d); }
  // numer dnia (do liczenia różnic – odporne na zmianę czasu letni/zimowy)
  function dayIndex(k) { var p = k.split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000); }
  function toMin(t) {
    if (!t) return null;
    var p = String(t).split(':');
    return (+p[0]) * 60 + (+p[1]);
  }
  function hm(min) {
    min = ((Math.round(min) % 1440) + 1440) % 1440;
    return pad(Math.floor(min / 60)) + ':' + pad(min % 60);
  }
  function nowInfo(d) {
    d = d || new Date();
    var k = keyOf(d), m = d.getHours() * 60 + d.getMinutes();
    return { key: k, min: m, abs: dayIndex(k) * 1440 + m };
  }
  function absOf(k, min) { return dayIndex(k) * 1440 + min; }
  function epochMs(k, min) { var d = dateOf(k); d.setMinutes(min); return d.getTime(); }

  // "2 h 30 min", "45 min", "−1 h"
  function dur(min, opt) {
    min = Math.round(min) || 0;
    var sign = min < 0 ? '−' : (opt && opt.plus && min > 0 ? '+' : '');
    var a = Math.abs(min), h = Math.floor(a / 60), m = a % 60;
    if (h && m) return sign + h + ' h ' + m + ' min';
    if (h) return sign + h + ' h';
    return sign + m + ' min';
  }

  /* ---------- święta w Polsce ---------- */
  function easter(y) {
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4,
      f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
      h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, month - 1, day);
  }
  var holCache = {};
  function holidays(y) {
    if (holCache[y]) return holCache[y];
    var map = {};
    function add(m, d, name) { map[y + '-' + pad(m) + '-' + pad(d)] = name; }
    add(1, 1, 'Nowy Rok');
    add(1, 6, 'Trzech Króli');
    add(5, 1, 'Święto Pracy');
    add(5, 3, 'Święto Konstytucji 3 Maja');
    add(8, 15, 'Wniebowzięcie NMP');
    add(11, 1, 'Wszystkich Świętych');
    add(11, 11, 'Święto Niepodległości');
    if (y >= 2025) add(12, 24, 'Wigilia');
    add(12, 25, 'Boże Narodzenie');
    add(12, 26, 'Drugi dzień Bożego Narodzenia');
    var e = easter(y);
    function off(n, name) { var d = new Date(e.getTime()); d.setDate(d.getDate() + n); map[keyOf(d)] = name; }
    off(0, 'Wielkanoc');
    off(1, 'Poniedziałek Wielkanocny');
    off(49, 'Zielone Świątki');
    off(60, 'Boże Ciało');
    holCache[y] = map;
    return map;
  }
  function holidayName(k) { return holidays(+k.slice(0, 4))[k] || null; }

  function isWorkday(k, st) {
    return st.settings.workDays.indexOf(dateOf(k).getDay()) >= 0 && !holidayName(k);
  }
  function defaultNorm(k, st) { return isWorkday(k, st) ? st.settings.normMin : 0; }

  /* ---------- liczenie dnia ---------- */
  // zaokrąglenie do najbliższej wielokrotności r (połówki w stronę zera)
  function roundDev(dev, r) {
    if (!r || r <= 1) return dev;
    var q = Math.ceil(Math.abs(dev) / r - 0.5) * r;
    if (!q) return 0;
    return dev < 0 ? -q : q;
  }

  /*
   * Wynik dla jednego dnia:
   *  state: 'open' (trwa), 'closed' (jest koniec), 'auto' (brak końca – liczony z planu),
   *         'future' (zaplanowany), 'empty' (bez startu)
   *  start/end/planned – minuty od północy dnia (koniec po północy > 1440)
   *  diff – ile ten dzień dodaje (+) lub zabiera (−) z nadgodzin
   */
  function calc(k, d, st, now) {
    var r = { key: k, type: d.type || 'work', diff: 0, worked: 0 };
    if (r.type === 'otOff') { r.diff = -(d.norm != null ? d.norm : st.settings.normMin); return r; }
    if (r.type !== 'work') return r;
    if (!d.start) { r.state = 'empty'; return r; }
    var s = toMin(d.start);
    var norm = d.norm != null ? d.norm : defaultNorm(k, st);
    var brk = d.brk != null ? d.brk : st.settings.breakMin;
    var use = Math.max(0, Math.min(d.use || 0, norm));
    r.start = s; r.norm = norm; r.brk = brk; r.use = use;
    r.planned = s + norm + brk - use;
    var e;
    if (d.end) {
      e = toMin(d.end);
      if (e < s) e += 1440;               // nocna zmiana – koniec następnego dnia
      r.state = 'closed';
    } else {
      var el = now.abs - absOf(k, s);     // minuty od startu
      var span = (norm > 0 ? Math.max(norm + brk - use, 0) : 600) + 360;
      if (el < -720) { r.state = 'future'; return r; }
      if (el <= span) { r.state = 'open'; r.elapsed = el; return r; }
      if (norm === 0) { r.state = 'missing'; return r; } // dzień wolny bez końca – nie zgadujemy
      e = r.planned;
      r.state = 'auto';
    }
    r.end = e;
    r.worked = Math.max(0, e - s - brk);
    var dev = r.worked - (norm - use);    // odchylenie od planu
    r.diff = roundDev(dev, st.settings.round) - use;
    return r;
  }

  function balance(st, now) {
    var sum = 0, i;
    for (i = 0; i < st.adj.length; i++) sum += st.adj[i].min || 0;
    for (var k in st.days) {
      if (!Object.prototype.hasOwnProperty.call(st.days, k)) continue;
      sum += calc(k, st.days[k], st, now).diff || 0;
    }
    return sum;
  }

  // trwająca zmiana (może być z wczoraj – nocna)
  function currentOpen(st, now) {
    var best = null;
    for (var k in st.days) {
      var d = st.days[k];
      if ((d.type || 'work') !== 'work' || !d.start || d.end) continue;
      var c = calc(k, d, st, now);
      if (c.state !== 'open') continue;
      if (!best || absOf(k, c.start) > absOf(best.key, best.start)) best = c;
    }
    return best;
  }

  // ostatnia zakończona zmiana, jeśli skończyła się w ciągu `within` minut
  function lastClosed(st, now, within) {
    var best = null, bestEnd = -Infinity;
    for (var k in st.days) {
      var d = st.days[k];
      if ((d.type || 'work') !== 'work' || !d.start) continue;
      var c = calc(k, d, st, now);
      if (c.state !== 'closed' && c.state !== 'auto') continue;
      var ea = absOf(k, c.end);
      if (ea <= now.abs && now.abs - ea <= within && ea > bestEnd) { best = c; bestEnd = ea; }
    }
    return best;
  }

  // propozycje startu: godziny zmian (najbliższe wystąpienie) + główna propozycja
  function startOptions(st, now) {
    var list = [];
    (st.settings.shifts || []).forEach(function (t) {
      var m = toMin(t);
      if (m == null || isNaN(m)) return;
      // najbliższa zmiana, która zaczęła się najwyżej 2 h temu albo dopiero będzie
      var delta = m - now.min;
      if (delta < -120) delta += 1440; else if (delta >= 1320) delta -= 1440;
      var at = now.min + delta;
      var key = at < 0 ? addDays(now.key, -1) : (at >= 1440 ? addDays(now.key, 1) : now.key);
      list.push({ hm: hm(m), key: key, delta: delta });
    });
    list.sort(function (a, b) { return a.delta - b.delta; });
    var primary = null;
    list.forEach(function (o) {
      if (o.delta >= -45 && o.delta <= 120 && (!primary || o.delta < primary.delta)) primary = o;
    });
    return { list: list, primary: primary };
  }

  /* ---------- urlopy ---------- */
  function hasVacIn(st, y) {
    for (var k in st.days) {
      if (k.slice(0, 4) === String(y) && (st.days[k].type === 'vac' || st.days[k].type === 'vacOD')) return true;
    }
    return false;
  }

  function vacYear(st, y, now, depth) {
    depth = depth || 0;
    var conf = st.vacYears[y] || {};
    var days = conf.days != null ? conf.days : st.settings.vacDefault;
    var before = conf.before || 0;
    var carry, carryAuto = conf.carry == null;
    if (!carryAuto) carry = conf.carry;
    else if (depth < 6 && (st.vacYears[y - 1] || hasVacIn(st, y - 1))) carry = Math.max(0, vacYear(st, y - 1, now, depth + 1).left);
    else carry = 0;
    var used = 0, od = 0, planned = 0, counts = { sick: 0, sickWork: 0, otOff: 0, other: 0 };
    var today = now ? now.key : keyOf(new Date());
    for (var k in st.days) {
      if (k.slice(0, 4) !== String(y)) continue;
      var t = st.days[k].type;
      if (t === 'vac' || t === 'vacOD') {
        used++;
        if (t === 'vacOD') od++;
        if (k > today) planned++;
      } else if (counts[t] != null) {
        counts[t]++;
        if (t === 'sick' && isWorkday(k, st)) counts.sickWork++;
      }
    }
    var total = days + carry;
    return {
      year: y, days: days, carry: carry, carryAuto: carryAuto, before: before,
      inApp: used, used: used + before, od: od, planned: planned,
      total: total, left: total - used - before, counts: counts
    };
  }

  function workdaysBetween(st, from, to) {
    if (to < from) { var x = from; from = to; to = x; }
    var out = [], k = from, guard = 0;
    while (k <= to && guard++ < 400) {
      if (isWorkday(k, st)) out.push(k);
      k = addDays(k, 1);
    }
    return out;
  }

  /* ---------- nieobecności: urlop, L4, wolne ---------- */
  var ABSENCES = ['vac', 'vacOD', 'sick', 'otOff', 'other'];
  function isAbsence(t) { return ABSENCES.indexOf(t) >= 0; }

  // wszystkie dni kalendarzowe od–do (włącznie)
  function daysBetween(from, to) {
    if (to < from) { var x = from; from = to; to = x; }
    var out = [], k = from, guard = 0;
    while (k <= to && guard++ < 400) { out.push(k); k = addDays(k, 1); }
    return out;
  }

  // dni, które zapisze nieobecność: L4 jak zwolnienie – kalendarzowe; reszta – tylko robocze
  function absenceDays(st, type, from, to) {
    return type === 'sick' ? daysBetween(from, to) : workdaysBetween(st, from, to);
  }

  function nextWorkday(st, k) {
    var x = addDays(k, 1), i = 0;
    while (!isWorkday(x, st) && i++ < 14) x = addDays(x, 1);
    return x;
  }

  // okresy tych samych nieobecności w roku, np. urlop 21–31 grudnia
  function absenceGroups(st, y) {
    var ks = Object.keys(st.days).filter(function (k) {
      return k.slice(0, 4) === String(y) && isAbsence(st.days[k].type);
    }).sort();
    var groups = [], last = {};
    ks.forEach(function (k) {
      var t = st.days[k].type, g = last[t];
      if (g && (k === addDays(g.to, 1) || k === nextWorkday(st, g.to))) { g.to = k; g.keys.push(k); }
      else { g = { type: t, from: k, to: k, keys: [k] }; groups.push(g); last[t] = g; }
    });
    return groups;
  }

  /* ---------- plan odbioru nadgodzin ---------- */
  // dzień z samym planem: praca bez startu, z polem plan (minuty do odebrania)
  function isPlan(d) { return !!d && (d.type || 'work') === 'work' && !d.start && d.plan > 0; }

  // plany od dziś w przód (dzisiejszy tylko, jeśli dzień jeszcze się nie zaczął)
  function plans(st, now) {
    return Object.keys(st.days).sort().filter(function (k) { return k >= now.key && isPlan(st.days[k]); })
      .map(function (k) { return { key: k, min: st.days[k].plan }; });
  }

  // usuwa plany z minionych dni (nikt ich nie wykonał); zwraca true, jeśli coś usunięto
  function prunePlans(st, now) {
    var changed = false;
    for (var k in st.days) {
      if (k < now.key && isPlan(st.days[k])) {
        if (st.days[k].note) delete st.days[k].plan; else delete st.days[k];
        changed = true;
      }
    }
    return changed;
  }

  // `count` kolejnych dni roboczych od `fromKey` (włącznie)
  function nextWorkdays(st, fromKey, count) {
    var out = [], k = fromKey, guard = 0;
    while (out.length < count && guard++ < 90) {
      if (isWorkday(k, st)) out.push(k);
      k = addDays(k, 1);
    }
    return out;
  }

  // rozkłada `total` minut na `n` dni: po równo, w kawałkach po 5 min, nadwyżka na pierwsze dni
  function spread(total, n) {
    total = Math.max(0, Math.round(total) || 0);
    n = Math.max(1, n);
    var base = Math.floor(total / n / 5) * 5, out = [], rest = total - base * n, i;
    for (i = 0; i < n; i++) out.push(base);
    for (i = 0; rest >= 5; i = (i + 1) % n) { out[i] += 5; rest -= 5; }
    out[0] += rest;
    return out;
  }

  // podgląd: ile odbierasz którego dnia i o której wychodzisz
  function planPreview(st, keys, total, startHM, now) {
    var parts = spread(total, keys.length);
    return keys.map(function (k, i) {
      var d = st.days[k];
      var c = d && d.start && !d.end ? calc(k, d, st, now) : null;
      var open = !!c && c.state === 'open';
      var s = open ? c.start : toMin(startHM);
      var norm = open ? c.norm : defaultNorm(k, st);
      var brk = open ? c.brk : st.settings.breakMin;
      var use = Math.min(parts[i], norm);
      return {
        key: k, want: parts[i], use: use, norm: norm, start: s, open: open,
        exit: s + norm + brk - use, full: norm > 0 && use >= norm, capped: parts[i] > norm
      };
    });
  }

  /* ---------- podsumowanie miesiąca ---------- */
  function monthStats(st, y, m, now) {
    var prefix = y + '-' + pad(m) + '-';
    var r = { worked: 0, plus: 0, minus: 0, adj: 0, workDays: 0, vac: 0, sick: 0, otOff: 0, other: 0 };
    for (var k in st.days) {
      if (k.indexOf(prefix) !== 0) continue;
      var c = calc(k, st.days[k], st, now);
      if (c.type === 'work' && (c.state === 'closed' || c.state === 'auto')) { r.worked += c.worked; r.workDays++; }
      if (c.diff > 0) r.plus += c.diff; else if (c.diff < 0) r.minus += c.diff;
      if (c.type === 'vac' || c.type === 'vacOD') r.vac++;
      else if (c.type !== 'work' && r[c.type] != null) r[c.type]++;
    }
    st.adj.forEach(function (a) { if (a.date && a.date.indexOf(prefix) === 0) r.adj += a.min || 0; });
    return r;
  }

  // "6, 14:00; 22.00" -> ["06:00","14:00","22:00"]
  function parseTimes(text) {
    var out = [];
    String(text || '').split(/[\s,;]+/).forEach(function (p) {
      var m = /^(\d{1,2})(?:[:.](\d{2}))?$/.exec(p);
      if (!m) return;
      var h = +m[1], mi = m[2] ? +m[2] : 0;
      if (h > 23 || mi > 59) return;
      var t = pad(h) + ':' + pad(mi);
      if (out.indexOf(t) < 0) out.push(t);
    });
    return out.sort();
  }

  var api = {
    TYPES: TYPES, WEEKDAY: WEEKDAY, WD_SHORT: WD_SHORT, MONTH: MONTH, MONTH_GEN: MONTH_GEN, DEFAULTS: DEFAULTS,
    newState: newState, normalize: normalize, pad: pad, keyOf: keyOf, dateOf: dateOf, addDays: addDays,
    dayIndex: dayIndex, toMin: toMin, hm: hm, nowInfo: nowInfo, absOf: absOf, epochMs: epochMs, dur: dur,
    roundDev: roundDev, easter: easter, holidays: holidays, holidayName: holidayName, isWorkday: isWorkday,
    defaultNorm: defaultNorm, calc: calc, balance: balance, currentOpen: currentOpen, lastClosed: lastClosed,
    startOptions: startOptions, vacYear: vacYear, workdaysBetween: workdaysBetween, monthStats: monthStats,
    parseTimes: parseTimes, isPlan: isPlan, plans: plans, prunePlans: prunePlans, nextWorkdays: nextWorkdays,
    spread: spread, planPreview: planPreview, ABSENCES: ABSENCES, isAbsence: isAbsence, daysBetween: daysBetween,
    absenceDays: absenceDays, nextWorkday: nextWorkday, absenceGroups: absenceGroups
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CP = api;
})(this);
