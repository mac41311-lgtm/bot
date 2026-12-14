// Test ekranów w przeglądarce (telefon 393x851): NODE_PATH=/opt/npm-tools/node_modules node test/ui.test.js [katalog_na_zrzuty]
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

const OUT = process.argv[2] || path.resolve(__dirname, '../../shots');
fs.mkdirSync(OUT, { recursive: true });
const URL = 'file://' + path.resolve(__dirname, '../app/src/main/assets/index.html');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errors = [];
  async function phone(time) {
    const ctx = await browser.newContext({
      viewport: { width: 393, height: 851 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      locale: 'pl-PL', timezoneId: 'Europe/Warsaw'
    });
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', e => errors.push(String(e)));
    await page.clock.install({ time: new Date(time) });
    await page.goto(URL);
    await page.waitForTimeout(150);
    return page;
  }
  const shot = (page, name, full) => page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: !!full });
  const text = page => page.locator('#view').innerText();
  async function setTime(page, t) { await page.clock.setSystemTime(new Date(t)); await page.evaluate(() => window.__cp.render()); }

  // --- dzień z odbiorem 30 min ---
  let p = await phone('2026-12-04T05:52:00+01:00');
  assert.ok(await p.locator('#sheet .panel').isVisible(), 'arkusz powitalny');
  await shot(p, '01_powitanie');
  await p.selectOption('#w-bal-h', '2');
  await p.selectOption('#w-bal-m', '30');
  await p.fill('#w-used', '5');
  await p.click('[data-a="sheetOk"]');
  await p.waitForTimeout(250);
  await shot(p, '02_start');
  let t = await text(p);
  assert.ok(t.includes('2h 30min'), 'saldo 2 h 30 min: ' + t);
  assert.ok((await p.locator('.mbtn.go').innerText()).includes('05:52'), 'Start = dokładna minuta z zegara');

  await p.click('.chip[data-t="06:00"]');          // zmiana 06:00 nadal jako osobny przycisk
  await p.waitForTimeout(800);
  await shot(p, '03_trwa');
  assert.equal(await p.locator('.stencil .exit').innerText(), '14:00');

  await p.click('.tile[data-v="30"]');
  await p.waitForTimeout(200);
  assert.equal(await p.locator('.stencil .exit').innerText(), '13:30');
  assert.ok((await text(p)).includes('Zostanie Ci 2 h.'), 'zostanie 2 h');
  await shot(p, '04_odbior30');
  await shot(p, '04b_odbior30_caly', true);

  await setTime(p, '2026-12-04T13:31:00+01:00');
  await shot(p, '05_mozesz_wychodzic');
  assert.ok((await p.locator('.stencil .cnt').innerText()).startsWith('Możesz wychodzić'));
  await p.click('.mbtn.stop');
  await p.waitForTimeout(250);
  await shot(p, '06_po_koncu');
  t = await text(p);
  assert.ok(t.includes('Odebrane z nadgodzin: 29 min'), 'odebrane 29 (co do minuty): ' + t);
  assert.ok(t.includes('2h 1min'), 'saldo 2 h 1 min');
  assert.ok((await p.locator('#toast').innerText()).includes('Zapisano koniec 13:31'));

  // cofnij i zrób jeszcze raz
  await p.click('#toast [data-a="undo"]');
  await p.waitForTimeout(150);
  assert.ok(await p.locator('.mbtn.stop').isVisible(), 'cofnięcie końca');
  await p.click('.mbtn.stop');
  await p.waitForTimeout(150);

  // historia
  await p.click('#tabs [data-v="hist"]');
  await p.waitForTimeout(150);
  await shot(p, '07_historia');
  t = await text(p);
  assert.ok(t.includes('06:00–13:31'), 'wiersz dnia');

  // urlop od–do
  await p.click('#tabs [data-v="vac"]');
  await p.waitForTimeout(150);
  await shot(p, '08_urlopy');
  await p.click('.mbtn.sun[data-a="absAdd"]');
  await p.fill('#a-from', '2026-12-21');
  await p.dispatchEvent('#a-from', 'change');
  await p.fill('#a-to', '2026-12-31');
  await p.dispatchEvent('#a-to', 'change');
  await p.waitForTimeout(100);
  await shot(p, '09_dodaj_urlop');
  assert.ok((await p.locator('#a-prev').innerText()).startsWith('7 dni roboczych'), await p.locator('#a-prev').innerText());
  await p.click('[data-a="sheetOk"]');
  await p.waitForTimeout(250);
  await shot(p, '10_urlopy_po');
  t = await text(p);
  assert.ok(t.includes('14'), 'zostało 26-5-7=14: ' + t);

  await p.click('#tabs [data-v="set"]');
  await p.waitForTimeout(150);
  await shot(p, '11_ustawienia');

  // edycja dnia z historii
  await p.click('#tabs [data-v="hist"]');
  await p.click('.hrow[data-k="2026-12-04"]');
  await p.waitForTimeout(250);
  await shot(p, '12_edycja');
  await p.fill('#e-end', '14:30');
  await p.dispatchEvent('#e-end', 'change');
  assert.ok((await p.locator('#e-prev').innerText()).includes('Nadgodziny: +30 min'), await p.locator('#e-prev').innerText());
  await p.click('[data-a="sheetOk"]');
  await p.click('#tabs [data-v="today"]');
  await p.waitForTimeout(150);
  assert.ok((await text(p)).includes('3h'), 'saldo 3 h po poprawce');
  await p.context().close();

  // --- nocna zmiana ---
  p = await phone('2026-12-04T21:50:00+01:00');
  await p.click('.sbtn[data-a="sheetClose"]');
  assert.ok((await p.locator('.mbtn.go').innerText()).includes('21:50'));
  await p.click('.chip[data-t="22:00"]');
  await setTime(p, '2026-12-05T06:09:00+01:00');
  await shot(p, '13_noc_rano');
  assert.equal(await p.locator('.stencil .exit').innerText().then(s => s.slice(0, 5)), '06:00');
  await p.click('[data-a="end"][data-t="plan"]');
  await p.waitForTimeout(150);
  await shot(p, '14_noc_po');
  t = await text(p);
  assert.ok(t.includes('Ostatnia zmiana: 22:00–06:00'), 'ostatnia zmiana: ' + t);
  await p.context().close();

  // --- sobota ---
  p = await phone('2026-12-05T08:00:00+01:00');
  await p.click('.sbtn[data-a="sheetClose"]');
  await shot(p, '15_sobota');
  await p.click('.mbtn.go');
  await setTime(p, '2026-12-05T10:15:00+01:00');
  await shot(p, '16_sobota_trwa');
  assert.equal(await p.locator('.stencil .exit').innerText(), '2:15');
  await p.context().close();

  // --- pomyłki, L4 od–do, kalendarz, instrukcja ---
  p = await phone('2026-12-04T06:00:00+01:00');
  await p.click('.sbtn[data-a="sheetClose"]');
  await p.click('.mbtn.go');
  await setTime(p, '2026-12-04T14:02:00+01:00');
  await p.click('.mbtn.stop');
  await p.waitForTimeout(150);
  await shot(p, '30_pomylka_po_koncu');
  await p.click('[data-a="reopen"]');                                // przypadkowy KONIEC – cofnij
  await p.waitForTimeout(150);
  assert.ok(await p.locator('.mbtn.stop').isVisible(), 'Cofnij koniec przywraca trwający dzień');
  await p.click('.mbtn.stop');
  await p.click('[data-a="delDay"]');                                // a teraz usuń cały dzień
  await p.waitForTimeout(150);
  assert.ok(await p.locator('.mbtn.go').isVisible(), 'po usunięciu dnia znów jest START');
  await p.click('#toast [data-a="undo"]');                           // i cofnij usunięcie
  await p.waitForTimeout(150);
  assert.ok((await text(p)).includes('Dziś przepracowane'));

  await p.click('#tabs [data-v="vac"]');
  await p.click('.mbtn.sun[data-a="absAdd"]');
  await p.click('#a-type [data-v="sick"]');
  await p.fill('#a-from', '2026-12-10');
  await p.dispatchEvent('#a-from', 'change');
  await p.fill('#a-to', '2026-12-16');
  await p.dispatchEvent('#a-to', 'change');
  await p.waitForTimeout(100);
  await shot(p, '31_L4_od_do');
  assert.ok((await p.locator('#a-prev').innerText()).startsWith('7 dni L4'), await p.locator('#a-prev').innerText());
  await p.click('[data-a="sheetOk"]');
  await p.waitForTimeout(200);
  await shot(p, '32_urlop_i_L4');
  assert.ok((await text(p)).includes('10–16 grudnia'), await text(p));
  assert.ok((await text(p)).includes('L4, w tym 5 roboczych'), await text(p));
  await p.click('#tabs [data-v="hist"]');
  await p.waitForTimeout(150);
  await shot(p, '33_kalendarz', true);
  assert.equal(await p.locator('.cd.c-sick').count(), 7);
  // zmiana okresu: L4 skrócone do 10–11 grudnia
  await p.click('#tabs [data-v="vac"]');
  await p.click('.hrow.vg[data-t="sick"]');
  await p.click('[data-a="absEdit"]');
  await p.fill('#a-to', '2026-12-11');
  await p.dispatchEvent('#a-to', 'change');
  await p.click('[data-a="sheetOk"]');
  await p.waitForTimeout(150);
  assert.ok((await text(p)).includes('10–11 grudnia'));
  await p.click('#tabs [data-v="hist"]');
  assert.equal(await p.locator('.cd.c-sick').count(), 2);
  // dzień z kalendarza: dotknięcie otwiera edycję
  await p.click('.cd[data-k="2026-12-04"]');
  await p.waitForTimeout(200);
  assert.equal(await p.locator('#e-date').inputValue(), '2026-12-04');
  await shot(p, '34_edycja_z_kalendarza');
  await p.click('.sbtn[data-a="delDay"]');
  await p.waitForTimeout(150);
  assert.ok(!(await p.locator('.cd[data-k="2026-12-04"]').getAttribute('class')).includes('c-work'));
  // usunięcie całego okresu
  await p.click('#tabs [data-v="vac"]');
  await p.click('.hrow.vg[data-t="sick"]');
  await p.click('[data-a="absDel"]');
  await p.waitForTimeout(150);
  await p.click('#tabs [data-v="hist"]');
  assert.equal(await p.locator('.cd.c-sick').count(), 0);
  // instrukcja
  await p.click('#tabs [data-v="set"]');
  await p.click('[data-a="help"]');
  await p.waitForTimeout(200);
  await shot(p, '35_jak_to_dziala');
  assert.ok((await p.locator('#sheet').innerText()).includes('Aplikacja nie musi być włączona'));
  await p.context().close();

  // --- odbiór nadgodzin: zaczynam o 7:00, odbieram wszystko dziś ---
  p = await phone('2026-12-04T06:30:00+01:00');
  await p.selectOption('#w-bal-h', '2');
  await p.selectOption('#w-bal-m', '30');
  await p.click('[data-a="sheetOk"]');
  await p.waitForTimeout(200);
  await shot(p, '20_start_z_odbiorem');
  await p.click('.mbtn.blue');
  await p.waitForTimeout(250);
  await p.fill('#pl-start', '07:00');
  await p.dispatchEvent('#pl-start', 'change');
  await p.waitForTimeout(100);
  await shot(p, '21_odbior_dzis');
  assert.equal(await p.locator('#pl-out .exit').innerText(), '12:30');
  await p.click('[data-a="pStart"]');
  await p.waitForTimeout(800);
  await shot(p, '22_po_starcie_z_odbiorem');
  assert.equal(await p.locator('.stencil .exit').innerText(), '12:30');
  assert.ok((await text(p)).includes('Zostanie Ci 0 min'), await text(p));
  await p.context().close();

  // --- rozłożenie 2 h 30 min na 3 dni ---
  p = await phone('2026-12-04T06:30:00+01:00');
  await p.selectOption('#w-bal-h', '2');
  await p.selectOption('#w-bal-m', '30');
  await p.click('[data-a="sheetOk"]');
  await p.waitForTimeout(200);
  await p.click('.mbtn.blue');
  await p.fill('#pl-start', '07:00');
  await p.dispatchEvent('#pl-start', 'change');
  await p.click('[data-a="pDay"][data-k="2026-12-07"]');
  await p.click('[data-a="pDay"][data-k="2026-12-08"]');
  await p.waitForTimeout(150);
  await shot(p, '23_rozloz_na_3_dni');
  assert.equal(await p.locator('.prow').count(), 3);
  assert.deepEqual(await p.locator('.prow b').allInnerTexts(), ['14:10', '14:10', '14:10']);
  await p.click('[data-a="pSave"]');
  await p.waitForTimeout(250);
  await shot(p, '24_plan_zapisany');
  t = await text(p);
  assert.ok(t.includes('Plan na dziś: odbierasz 50 min'), t);
  assert.ok(t.includes('W planie: pn 7.12 50 min, wt 8.12 50 min'), t);
  await p.click('.mbtn.go');                      // Start 06:30 (teraz) – plan dnia od razu się liczy
  await p.waitForTimeout(800);
  assert.equal(await p.locator('.stencil .exit').innerText(), '13:40');
  await p.click('#tabs [data-v="hist"]');
  await p.waitForTimeout(150);
  await shot(p, '25_historia_z_planem');
  assert.equal(await p.locator('.hrow.t-plan').count(), 2);
  // ponowne otwarcie planu pokazuje zapisane dni; „Usuń plan” je kasuje
  await p.click('.hrow.t-plan >> nth=0');
  await p.waitForTimeout(200);
  assert.equal(await p.locator('#pl-days .chip.on').count(), 3);
  await p.click('[data-a="pClear"]');
  await p.waitForTimeout(200);
  assert.equal(await p.locator('.hrow.t-plan').count(), 0);
  await p.context().close();

  // --- mały ekran (320x592): Koniec ma być widoczny bez przewijania ---
  p = await phone('2026-12-04T06:48:00+01:00');
  await p.setViewportSize({ width: 320, height: 592 });
  await p.click('.sbtn[data-a="sheetClose"]');
  await p.click('.mbtn.go');
  await p.click('.tile[data-v="30"]');
  await p.waitForTimeout(200);
  await shot(p, '17_maly_ekran');
  const kb = await p.locator('.mbtn.stop').boundingBox(), tb = await p.locator('#tabs').boundingBox();
  assert.ok(kb.y + kb.height <= tb.y, 'Koniec zasłonięty: ' + JSON.stringify(kb) + ' pasek ' + tb.y);
  await p.context().close();

  await browser.close();
  if (errors.length) { console.error('Błędy w konsoli:\n' + errors.join('\n')); process.exit(1); }
  console.log('UI OK, zrzuty w ' + OUT);
})().catch(e => { console.error(e); process.exit(1); });
