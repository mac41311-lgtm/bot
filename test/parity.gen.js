// Generuje losowe przypadki do porównania obliczeń: aplikacja (JS) == widżet (Java).
// Użycie: TZ=Europe/Warsaw node test/parity.gen.js test/out/parity.json [liczba]
const L = require('../app/src/main/assets/logic.js');
const fs = require('fs');
const path = require('path');

const out = process.argv[2] || path.join(__dirname, 'out', 'parity.json');
const COUNT = +(process.argv[3] || 400);
let seed = +(process.env.SEED || 20261204);
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));

// święta, zmiana czasu (marzec/październik), sylwester, zwykłe dni
const BASES = ['2026-12-04', '2026-12-07', '2026-12-23', '2026-12-24', '2026-12-27', '2027-01-01', '2027-03-26',
  '2027-03-28', '2027-03-29', '2026-03-29', '2026-10-25', '2027-05-27', '2026-06-04', '2026-11-11'];

function randSettings() {
  return {
    normMin: pick([480, 480, 480, 450, 420, 600]),
    breakMin: pick([0, 0, 0, 15, 30]),
    shifts: pick([['06:00', '14:00', '22:00'], ['07:00'], [], ['05:30', '13:30', '21:30'], ['23:00', '00:00'], ['06:00', '18:00']]),
    workDays: pick([[1, 2, 3, 4, 5], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6], [0, 1, 2, 3, 4, 5, 6], [2, 3, 4]]),
    round: pick([1, 5, 10, 15, 15, 15, 30]),
    notify: pick([true, false])
  };
}

function randDay() {
  const t = pick(['work', 'work', 'work', 'work', 'work', 'work', 'vac', 'vacOD', 'sick', 'otOff', 'other', '']);
  const d = {};
  if (t || rnd() < 0.5) d.type = t || 'work';
  if ((d.type || 'work') === 'work') {
    if (rnd() < 0.12) { d.plan = pick([30, 50, 90]); return d; }
    if (rnd() < 0.05) return d;
    const s = ri(0, 287) * 5;
    d.start = L.hm(s);
    if (rnd() < 0.65) d.end = L.hm(s + ri(0, 900)); else if (rnd() < 0.5) d.end = null;
    const use = pick([0, 0, 0, 15, 30, 60, 90, 150, 480, 600, null]);
    if (use !== null || rnd() < 0.3) d.use = use;
    const norm = pick([undefined, undefined, undefined, 480, 0, 450, null]);
    if (norm !== undefined) d.norm = norm;
    const brk = pick([undefined, undefined, 0, 30, null]);
    if (brk !== undefined) d.brk = brk;
  } else if (d.type === 'otOff') {
    const norm = pick([undefined, 480, 240]);
    if (norm !== undefined) d.norm = norm;
  }
  if (rnd() < 0.1) d.note = 'notatka ąę';
  return d;
}

const cases = [];
for (let i = 0; i < COUNT; i++) {
  const base = pick(BASES);
  const state = L.newState();
  Object.assign(state.settings, randSettings());
  for (let j = ri(0, 10); j > 0; j--) state.days[L.addDays(base, ri(-6, 3))] = randDay();
  for (let j = ri(0, 2); j > 0; j--) state.adj.push({ id: j, date: base, min: ri(-300, 600) });
  const k = L.addDays(base, ri(-1, 2)), m = ri(0, 1439);
  const now = { key: k, min: m, abs: L.dayIndex(k) * 1440 + m };

  const calcs = {};
  Object.keys(state.days).forEach(key => {
    const c = L.calc(key, state.days[key], state, now);
    const e = { state: c.state || '', diff: c.diff };
    if (c.state === 'closed' || c.state === 'auto') Object.assign(e, { worked: c.worked, planned: c.planned, end: c.end });
    if (c.state === 'open') e.planned = c.planned;
    calcs[key] = e;
  });
  const cur = L.currentOpen(state, now);
  const so = L.startOptions(state, now);
  const lc = L.lastClosed(state, now, 14 * 60);
  const workdays = {};
  for (let j = -3; j <= 10; j++) { const wk = L.addDays(base, j); workdays[wk] = L.isWorkday(wk, state); }

  cases.push({
    state,
    now: { key: now.key, min: now.min },
    expect: {
      balance: L.balance(state, now),
      calcs,
      open: cur ? { key: cur.key, start: cur.start, planned: cur.planned, use: cur.use, norm: cur.norm,
        exitMs: L.epochMs(cur.key, cur.planned) } : null,
      primary: so.primary ? { key: so.primary.key, hm: so.primary.hm } : null,
      options: so.list.map(o => ({ key: o.key, hm: o.hm, delta: o.delta })),
      last: lc ? { key: lc.key, start: lc.start, end: lc.end } : null,
      workdays,
      plans: Object.keys(state.days).filter(key => L.isPlan(state.days[key])),
      durs: [0, 5, 45, 60, 61, 150, -45, -61, 1440].map(x => [x, L.dur(x), L.dur(x, { plus: true })])
    }
  });
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(cases));
console.log('przypadki: ' + cases.length + ' -> ' + out);
