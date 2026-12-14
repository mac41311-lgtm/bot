// Testy obliczeń: node test/logic.test.js
const assert = require('assert');
const L = require('../app/src/main/assets/logic.js');

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; }
  catch (e) { console.error('FAIL ' + name + '\n  ' + e.message); process.exitCode = 1; }
}
function at(key, hhmm) { const d = L.dateOf(key); d.setMinutes(L.toMin(hhmm)); return L.nowInfo(d); }
function st(days, extra) { const s = L.newState(); s.settings.round = 15; s.days = days || {}; Object.assign(s, extra || {}); return s; }
const W = (start, end, more) => Object.assign({ type: 'work', start, end: end || null, use: 0, norm: 480, brk: 0 }, more || {});

t('Wielkanoc', () => {
  assert.equal(L.keyOf(L.easter(2024)), '2024-03-31');
  assert.equal(L.keyOf(L.easter(2025)), '2025-04-20');
  assert.equal(L.keyOf(L.easter(2026)), '2026-04-05');
  assert.equal(L.keyOf(L.easter(2027)), '2027-03-28');
});
t('święta', () => {
  assert.equal(L.holidayName('2026-06-04'), 'Boże Ciało');
  assert.equal(L.holidayName('2026-05-24'), 'Zielone Świątki');
  assert.equal(L.holidayName('2026-04-06'), 'Poniedziałek Wielkanocny');
  assert.equal(L.holidayName('2026-12-24'), 'Wigilia');
  assert.equal(L.holidayName('2024-12-24'), null);
  assert.equal(L.holidayName('2026-12-04'), null);
});
t('zaokrąglanie', () => {
  const c = [[7, 15, 0], [8, 15, 15], [-7, 15, 0], [-8, 15, -15], [22, 15, 15], [23, 15, 30],
    [15, 30, 0], [16, 30, 30], [-29, 15, -30], [5, 1, 5], [0, 15, 0], [-31, 15, -30]];
  c.forEach(([d, r, e]) => assert.strictEqual(L.roundDev(d, r), e, d + '/' + r));
});
t('dur', () => {
  assert.equal(L.dur(150), '2 h 30 min');
  assert.equal(L.dur(-45), '−45 min');
  assert.equal(L.dur(60, { plus: true }), '+1 h');
  assert.equal(L.dur(0), '0 min');
  assert.equal(L.dur(-0), '0 min');
});
const K = '2026-12-04'; // piątek
t('zwykły dzień = 0', () => {
  const s = st({ [K]: W('06:00', '14:00') });
  const c = L.calc(K, s.days[K], s, at('2026-12-05', '10:00'));
  assert.equal(c.state, 'closed'); assert.equal(c.worked, 480); assert.equal(c.diff, 0);
});
t('30 min dłużej = +30', () => {
  const s = st({ [K]: W('06:00', '14:30') });
  assert.equal(L.calc(K, s.days[K], s, at('2026-12-05', '10:00')).diff, 30);
});
t('4 min po czasie = 0 (zaokrąglanie 15)', () => {
  const s = st({ [K]: W('06:00', '14:04') });
  assert.equal(L.calc(K, s.days[K], s, at('2026-12-05', '10:00')).diff, 0);
});
t('co do minuty', () => {
  const s = st({ [K]: W('06:00', '14:04') }); s.settings.round = 1;
  assert.equal(L.calc(K, s.days[K], s, at('2026-12-05', '10:00')).diff, 4);
});
t('odbiór 30 min', () => {
  const now = at('2026-12-05', '10:00');
  let s = st({ [K]: W('06:00', '13:30', { use: 30 }) });
  assert.equal(L.calc(K, s.days[K], s, now).diff, -30);
  s = st({ [K]: W('06:00', '13:34', { use: 30 }) });
  assert.equal(L.calc(K, s.days[K], s, now).diff, -30);
  s = st({ [K]: W('06:00', '13:38', { use: 30 }) });
  assert.equal(L.calc(K, s.days[K], s, now).diff, -15);
});
t('godzina wyjścia z odbiorem i przerwą', () => {
  const s = st({ [K]: W('06:00', null, { use: 30, brk: 30 }) });
  const c = L.calc(K, s.days[K], s, at(K, '07:00'));
  assert.equal(c.state, 'open'); assert.equal(L.hm(c.planned), '14:00'); assert.equal(c.diff, 0);
});
t('brak końca następnego dnia = koniec z planu', () => {
  const s = st({ [K]: W('06:00', null, { use: 30 }) });
  const c = L.calc(K, s.days[K], s, at('2026-12-05', '10:00'));
  assert.equal(c.state, 'auto'); assert.equal(L.hm(c.end), '13:30'); assert.equal(c.diff, -30);
});
t('nocna zmiana', () => {
  const s = st({ [K]: W('22:00', '06:00') });
  const c = L.calc(K, s.days[K], s, at('2026-12-05', '10:00'));
  assert.equal(c.worked, 480); assert.equal(c.diff, 0);
  const s2 = st({ [K]: W('22:00') });
  const cur = L.currentOpen(s2, at('2026-12-05', '02:00'));
  assert.ok(cur); assert.equal(cur.key, K); assert.equal(L.hm(cur.planned), '06:00');
});
t('koniec = start daje 0, nie 24 h', () => {
  const s = st({ [K]: W('06:00', '06:00') });
  assert.equal(L.calc(K, s.days[K], s, at('2026-12-05', '10:00')).worked, 0);
});
t('sobota – wszystko nadgodziny', () => {
  const S = '2026-12-05';
  const s = st({ [S]: { type: 'work', start: '08:00', end: '12:00', use: 0 } });
  assert.equal(L.calc(S, s.days[S], s, at('2026-12-06', '10:00')).diff, 240);
});
t('sobota bez końca – nie zgadujemy', () => {
  const S = '2026-12-05';
  const s = st({ [S]: { type: 'work', start: '08:00', use: 0 } });
  assert.equal(L.calc(S, s.days[S], s, at(S, '15:00')).state, 'open');
  assert.equal(L.calc(S, s.days[S], s, at('2026-12-07', '10:00')).state, 'missing');
});
t('wolne za nadgodziny = −8 h', () => {
  const s = st({ [K]: { type: 'otOff', norm: 480 } });
  assert.equal(L.calc(K, s.days[K], s, at(K, '10:00')).diff, -480);
});
t('saldo', () => {
  const s = st({
    '2026-12-01': W('06:00', '14:30'),               // +30
    '2026-12-02': W('06:00', '15:00'),               // +60
    '2026-12-03': W('06:00', '13:30', { use: 30 }),  // −30
    '2026-12-04': W('06:00', null, { use: 30 })      // trwa – nie liczy się jeszcze
  }, { adj: [{ date: '2026-12-01', min: 120 }] });
  assert.equal(L.balance(s, at(K, '09:00')), 180);
  assert.equal(L.balance(s, at('2026-12-05', '09:00')), 150);
});
t('propozycja startu', () => {
  const s = st();
  let o = L.startOptions(s, at(K, '05:52'));
  assert.equal(o.primary.hm, '06:00'); assert.equal(o.primary.key, K);
  o = L.startOptions(s, at(K, '21:50'));
  assert.equal(o.primary.hm, '22:00'); assert.equal(o.primary.key, K);
  o = L.startOptions(s, at(K, '07:30'));
  assert.equal(o.primary, null);
  o = L.startOptions(s, at(K, '12:30'));
  assert.equal(o.primary.hm, '14:00');
  o = L.startOptions(s, at(K, '05:52'));
  assert.equal(o.list.find(x => x.hm === '22:00').key, K); // dzisiejsza 22:00, nie wczorajsza
  o = L.startOptions(s, at(K, '13:00'));
  assert.deepEqual(o.list.map(x => x.hm + '@' + x.key), ['14:00@' + K, '22:00@' + K, '06:00@2026-12-05']);
  o = L.startOptions(s, at('2026-12-05', '00:30'));        // nocna zmiana zaczęta 2,5 h temu – już nie
  assert.equal(o.list.find(x => x.hm === '22:00').key, '2026-12-05');
  s.settings.shifts = ['23:00'];
  o = L.startOptions(s, at('2026-12-05', '00:30'));        // zaczęła się 1,5 h temu – wczoraj
  assert.equal(o.list[0].key, K); assert.equal(o.primary, null);
});
t('urlop – liczenie', () => {
  const s = st({
    '2026-03-02': { type: 'vac' }, '2026-03-03': { type: 'vacOD' }, '2026-12-28': { type: 'vac' },
    '2026-05-05': { type: 'sick' }
  }, { vacYears: { 2026: { days: 26, before: 5 } } });
  const v = L.vacYear(s, 2026, at(K, '10:00'));
  assert.equal(v.used, 8); assert.equal(v.left, 18); assert.equal(v.od, 1); assert.equal(v.planned, 1);
  assert.equal(v.counts.sick, 1);
  const v27 = L.vacYear(s, 2027, at(K, '10:00'));
  assert.equal(v27.carry, 18); assert.equal(v27.total, 44);
});
t('urlop od–do pomija weekendy i święta', () => {
  const d = L.workdaysBetween(st(), '2026-12-21', '2026-12-31');
  assert.deepEqual(d, ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
});
t('godziny zmian z tekstu', () => {
  assert.deepEqual(L.parseTimes('6, 14:00;22.00 25:00 x'), ['06:00', '14:00', '22:00']);
});
t('ostatnia zmiana', () => {
  const s = st({ '2026-12-03': W('22:00', '06:00') });
  const lc = L.lastClosed(s, at(K, '07:00'), 14 * 60);
  assert.ok(lc); assert.equal(L.hm(lc.end), '06:00');
});
t('podsumowanie miesiąca', () => {
  const s = st({
    '2026-12-01': W('06:00', '14:30'), '2026-12-02': W('06:00', '13:00', { use: 60 }),
    '2026-12-03': { type: 'vac' }
  });
  const m = L.monthStats(s, 2026, 12, at(K, '10:00'));
  assert.equal(m.worked, 930); assert.equal(m.plus, 30); assert.equal(m.minus, -60); assert.equal(m.vac, 1);
});

t('rozkładanie nadgodzin', () => {
  assert.deepEqual(L.spread(150, 3), [50, 50, 50]);
  assert.deepEqual(L.spread(100, 3), [35, 35, 30]);
  assert.deepEqual(L.spread(103, 3), [38, 35, 30]);
  assert.deepEqual(L.spread(30, 1), [30]);
  assert.deepEqual(L.spread(7, 2), [7, 0]);
  [[150, 4], [17, 5], [480, 2], [1, 1], [0, 3]].forEach(([tot, n]) =>
    assert.equal(L.spread(tot, n).reduce((a, b) => a + b, 0), tot, tot + '/' + n));
});
t('kolejne dni robocze', () => {
  assert.deepEqual(L.nextWorkdays(st(), K, 4), [K, '2026-12-07', '2026-12-08', '2026-12-09']);
  assert.deepEqual(L.nextWorkdays(st(), '2026-12-23', 3), ['2026-12-23', '2026-12-28', '2026-12-29']);
});
t('podgląd planu: start 7:00, 2 h 30 min na 3 dni', () => {
  const s = st();
  const r = L.planPreview(s, [K, '2026-12-07', '2026-12-08'], 150, '07:00', at(K, '06:30'));
  assert.deepEqual(r.map(x => x.use), [50, 50, 50]);
  assert.deepEqual(r.map(x => L.hm(x.exit)), ['14:10', '14:10', '14:10']);
});
t('podgląd planu: dziś trwa – liczy od prawdziwego startu', () => {
  const s = st({ [K]: W('06:00') });
  const r = L.planPreview(s, [K], 150, '07:00', at(K, '09:00'));
  assert.ok(r[0].open); assert.equal(L.hm(r[0].exit), '11:30');
});
t('podgląd planu: za dużo na jeden dzień = cały dzień wolny', () => {
  const r = L.planPreview(st(), ['2026-12-07'], 600, '07:00', at(K, '09:00'));
  assert.equal(r[0].use, 480); assert.ok(r[0].full); assert.ok(r[0].capped);
});
t('plany: lista i sprzątanie starych', () => {
  const s = st({ '2026-12-03': { type: 'work', plan: 30 }, [K]: { type: 'work', plan: 40 }, '2026-12-07': { type: 'work', plan: 50 } });
  assert.deepEqual(L.plans(s, at(K, '06:00')).map(p => p.key + ':' + p.min), [K + ':40', '2026-12-07:50']);
  assert.ok(L.isPlan(s.days[K]));
  assert.equal(L.calc(K, s.days[K], s, at(K, '06:00')).diff, 0);   // plan nie zmienia salda
  assert.ok(L.prunePlans(s, at(K, '06:00')));
  assert.ok(!s.days['2026-12-03']);
});

t('L4 od–do liczy dni kalendarzowe, urlop tylko robocze', () => {
  const s = st();
  assert.equal(L.absenceDays(s, 'sick', '2026-12-10', '2026-12-16').length, 7);
  assert.equal(L.absenceDays(s, 'vac', '2026-12-10', '2026-12-16').length, 5);
  assert.equal(L.absenceDays(s, 'other', '2026-12-16', '2026-12-10').length, 5);   // odwrócone daty
  assert.deepEqual(L.daysBetween('2026-12-31', '2027-01-02'), ['2026-12-31', '2027-01-01', '2027-01-02']);
});
t('okresy nieobecności', () => {
  const s = st();
  L.absenceDays(s, 'vac', '2026-12-21', '2026-12-31').forEach(k => s.days[k] = { type: 'vac' });   // przez święta
  L.absenceDays(s, 'sick', '2026-12-03', '2026-12-09').forEach(k => s.days[k] = { type: 'sick' });
  s.days['2026-12-15'] = { type: 'vac' };
  s.days['2026-12-16'] = { type: 'other' };
  const g = L.absenceGroups(s, 2026);
  assert.deepEqual(g.map(x => x.type + ' ' + x.from + '..' + x.to + ' ' + x.keys.length),
    ['sick 2026-12-03..2026-12-09 7', 'vac 2026-12-15..2026-12-15 1', 'other 2026-12-16..2026-12-16 1',
      'vac 2026-12-21..2026-12-31 7']);
});

console.log(passed + ' testów OK' + (process.exitCode ? ' (są błędy)' : ''));
