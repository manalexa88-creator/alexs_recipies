// Browser checks of the acceptance criteria, in a phone-sized Chrome.
// Needs playwright-core (not part of the repo) and a local server:
//   BASE=http://127.0.0.1:4180/ EXPECTED=expected.json SHOTS=dir node tests/e2e.js
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE || 'http://127.0.0.1:4180/';
const SHOTS = process.env.SHOTS || '.';
const EXPECTED = process.env.EXPECTED ? JSON.parse(fs.readFileSync(process.env.EXPECTED, 'utf8')) : null;
const CSV_GLOB = '**/spreadsheets/d/e/2PACX-*/pub?*';
const FIXTURE = fs.readFileSync(path.join(__dirname, 'fixture.csv'), 'utf8');
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, locale: 'he-IL' };

const results = [];
function record(id, name, ok, detail) {
  results.push({ id, name, ok, detail: detail || '' });
  console.log((ok ? 'PASS' : 'FAIL') + ' [' + id + '] ' + name + (detail ? ' — ' + detail : ''));
}
async function check(id, name, fn) {
  try { const d = await fn(); record(id, name, true, d); }
  catch (e) { record(id, name, false, e.message.split('\n')[0]); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

async function serveFixture(ctx, body) {
  await ctx.route(CSV_GLOB, (r) => r.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body: body || FIXTURE }));
}
async function waitReady(page) {
  await page.waitForFunction(() => window.__recipes && window.__recipes.state.status !== 'loading');
  await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
}
async function openRecipeByName(page, name) {
  const idx = await page.evaluate((n) => window.__recipes.state.flat.findIndex((r) => r.name === n), name);
  assert(idx >= 0, 'recipe not found: ' + name);
  await page.evaluate((i) => { location.hash = '#r/' + i; }, idx);
  await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
  return idx;
}
async function swipe(page, fromX, toX) {
  await page.evaluate(([a, b]) => {
    const el = document.getElementById('stage');
    const mk = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 400 });
    el.dispatchEvent(new TouchEvent('touchstart', { touches: [mk(a)], changedTouches: [mk(a)], bubbles: true }));
    el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [mk(b)], bubbles: true }));
  }, [fromX, toX]);
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const consoleErrors = [];
  const watch = (page) => {
    page.on('pageerror', (e) => consoleErrors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  };

  /* ---------- real sheet ---------- */
  const real = await browser.newContext(PHONE);
  await real.addInitScript(() => {
    window.__wake = [];
    if (navigator.wakeLock) {
      const orig = navigator.wakeLock.request.bind(navigator.wakeLock);
      navigator.wakeLock.request = async (t) => {
        window.__wake.push('request');
        let s;
        try { s = await orig(t); window.__wake.push('granted'); } catch (e) { window.__wake.push('denied:' + e.name); s = new EventTarget(); s.release = async () => {}; }
        const rel = s.release.bind(s);
        s.release = async () => { window.__wake.push('release'); return rel(); };
        window.__sentinel = s;
        return s;
      };
    }
  });
  const page = await real.newPage();
  watch(page);
  await page.goto(BASE);

  await check('6', 'cover shows the title and an opening button', async () => {
    await page.waitForSelector('.cover');
    const t = await page.textContent('.cover-title');
    assert(t === 'ספר המתכונים של אלכס', 'title: ' + t);
    assert(await page.isVisible('.btn-cover'), 'no button');
    await page.screenshot({ path: path.join(SHOTS, '01-cover.png') });
  });

  await page.click('.btn-cover');
  await waitReady(page);

  await check('א', 'TOC: all sheet recipes, in chapters, in the required order', async () => {
    assert(EXPECTED, 'no expected.json');
    const got = await page.$$eval('.chapter', (cs) => cs.map((c) => ({
      title: c.querySelector('.chapter-title').textContent,
      names: [...c.querySelectorAll('.toc-link')].map((a) => a.textContent),
    })));
    const want = EXPECTED.map((c) => ({ title: c.title, names: c.recipes.map((r) => r.name) }));
    assert(JSON.stringify(got) === JSON.stringify(want), 'TOC differs from sheet');
    await page.screenshot({ path: path.join(SHOTS, '02-toc.png') });
    return got.map((c) => c.title + ' ' + c.names.length).join(', ') + ' (סה"כ ' + got.reduce((s, c) => s + c.names.length, 0) + ')';
  });

  await check('8', 'search filters by name and by ingredient', async () => {
    await page.fill('.search', 'חומוס');
    const byName = await page.$$eval('.toc-link', (a) => a.map((x) => x.textContent));
    assert(byName.length >= 2 && byName.every((n) => n.length), 'name search: ' + byName);
    await page.fill('.search', 'מאצ');
    const byIng = await page.$$eval('.toc-link', (a) => a.map((x) => x.textContent));
    assert(byIng.length >= 1, 'ingredient search empty');
    await page.fill('.search', '');
    return 'חומוס → ' + byName.length + ' מתכונים; "מאצ" → ' + byIng.join(', ');
  });

  await check('ב', 'every recipe: ingredients and steps line by line as in the sheet, section titles bold without a box', async () => {
    const flat = EXPECTED.flatMap((c) => c.recipes);
    let headers = 0;
    for (let i = 0; i < flat.length; i++) {
      await page.evaluate((n) => { location.hash = '#r/' + n; }, i);
      await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
      const d = await page.$eval('.page.recipe:not(.leaving)', (p) => ({
        name: p.querySelector('.recipe-title').textContent,
        ing: [...p.querySelectorAll('.ingredients > li')].map((li) => ({
          text: li.textContent, header: li.classList.contains('part-title'),
          box: !!li.querySelector('input[type=checkbox]'), weight: getComputedStyle(li).fontWeight,
        })),
        steps: [...p.querySelectorAll('.steps .check-text')].map((s) => s.textContent),
        stepBoxes: p.querySelectorAll('.steps input[type=checkbox]').length,
        nums: [...p.querySelectorAll('.steps .step-num')].map((s) => s.textContent),
      }));
      const w = flat[i];
      assert(d.name === w.name, 'order/name at ' + i + ': ' + d.name);
      assert(JSON.stringify(d.ing.map((x) => x.text)) === JSON.stringify(w.ing), 'ingredients differ: ' + w.name);
      assert(JSON.stringify(d.steps) === JSON.stringify(w.steps), 'steps differ: ' + w.name);
      assert(d.stepBoxes === w.steps.length, 'step boxes: ' + w.name);
      assert(JSON.stringify(d.nums) === JSON.stringify(w.steps.map((_, k) => String(k + 1))), 'numbering: ' + w.name);
      d.ing.forEach((x) => {
        const isHeader = /:$/.test(x.text);
        assert(x.header === isHeader, 'header flag: ' + x.text);
        if (isHeader) { headers++; assert(!x.box && Number(x.weight) >= 700, 'header style: ' + x.text); }
        else assert(x.box, 'missing box: ' + x.text);
      });
    }
    return flat.length + ' מתכונים, ' + headers + ' כותרות חלקים';
  });

  await check('ז', '"למתכון המקורי" only with a link, opens it in a new tab', async () => {
    const flat = EXPECTED.flatMap((c) => c.recipes);
    let withL = 0, without = 0;
    for (let i = 0; i < flat.length; i++) {
      await page.evaluate((n) => { location.hash = '#r/' + n; }, i);
      await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
      const a = await page.$('.page.recipe:not(.leaving) .title-row .btn-original');
      if (flat[i].link) {
        assert(a, 'missing button: ' + flat[i].name);
        assert(await a.textContent() === 'למתכון המקורי', 'label');
        const sameRow = await a.evaluate((el) => { const t = el.parentNode.querySelector('.recipe-title').getBoundingClientRect(); const b = el.getBoundingClientRect(); return b.top < t.bottom && b.bottom > t.top; });
        assert(sameRow, 'button not beside the title: ' + flat[i].name);
        assert(await a.getAttribute('href') === flat[i].link, 'href: ' + flat[i].name);
        assert(await a.getAttribute('target') === '_blank', 'target');
        withL++;
      } else { assert(!a, 'button without link: ' + flat[i].name); without++; }
    }
    const i = flat.findIndex((r) => r.link);
    await page.evaluate((n) => { location.hash = '#r/' + n; }, i);
    await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.click('.page.recipe:not(.leaving) .title-row .btn-original')]);
    await popup.waitForURL(/^https?:/);
    const url = popup.url();
    await popup.close();
    await page.bringToFront();
    return withL + ' עם כפתור, ' + without + ' בלי; נפתחה לשונית חדשה: ' + url.slice(0, 60);
  });

  await check('ו', 'missing recipe / no steps texts and Google search', async () => {
    const flat = EXPECTED.flatMap((c) => c.recipes);
    const none = flat.findIndex((r) => !r.ing.length && !r.steps.length);
    const noSteps = flat.findIndex((r) => r.ing.length && !r.steps.length);
    await page.evaluate((n) => { location.hash = '#r/' + n; }, none);
    await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
    const t1 = await page.textContent('.page.recipe:not(.leaving) .missing-text');
    assert(t1 === 'חסר מתכון', t1);
    await page.screenshot({ path: path.join(SHOTS, '06-missing.png') });
    const g = await page.$('.page.recipe:not(.leaving) .missing a');
    assert(await g.textContent() === 'חיפוש בגוגל', 'google label');
    const href = await g.getAttribute('href');
    const q = new URL(href).searchParams.get('q');
    assert(q === flat[none].name + ' מתכון', 'query: ' + q);
    const [popup] = await Promise.all([page.waitForEvent('popup'), g.click()]);
    await popup.waitForURL(/^https?:/);
    const opened = popup.url(); await popup.close();
    await page.bringToFront();
    assert(/google\./.test(opened), 'opened ' + opened);
    await page.evaluate((n) => { location.hash = '#r/' + n; }, noSteps);
    await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
    const t2 = await page.textContent('.page.recipe:not(.leaving) .missing-text');
    assert(t2 === 'אין אופן הכנה', t2);
    assert(await page.$$eval('.page.recipe:not(.leaving) .ingredients input', (x) => x.length) > 0, 'ingredients missing');
    await page.screenshot({ path: path.join(SHOTS, '07-no-steps.png') });
    return '"' + flat[none].name + '" → חסר מתכון, חיפוש: "' + q + '"; "' + flat[noSteps].name + '" → אין אופן הכנה';
  });

  await check('ד', 'buttons and swipes move to the neighbouring recipe with a page-flip animation', async () => {
    await page.evaluate(() => { location.hash = '#r/5'; });
    await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
    const idx = () => page.evaluate(() => window.__recipes.state.current.index);
    await page.click('.page.recipe:not(.leaving) .bottom-bar button:last-child'); // הבא
    await page.waitForSelector('.flip-out', { timeout: 500 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOTS, '04-flip-mid.png') });
    await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
    assert(await idx() === 6, 'הבא → ' + await idx());
    await page.click('.page.recipe:not(.leaving) .bottom-bar button:first-child'); // הקודם
    await page.waitForSelector('.flip-in', { timeout: 500 });
    await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
    assert(await idx() === 5, 'הקודם → ' + await idx());
    await swipe(page, 60, 300); // finger moves right → next
    await page.waitForSelector('.flip-out', { timeout: 500 });
    await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
    assert(await idx() === 6, 'swipe right → ' + await idx());
    await swipe(page, 300, 60); // finger moves left → previous
    await page.waitForSelector('.flip-in', { timeout: 500 });
    await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
    assert(await idx() === 5, 'swipe left → ' + await idx());
    await swipe(page, 200, 220); // too short: nothing happens
    await page.waitForTimeout(100);
    assert(await idx() === 5, 'short swipe moved');
    const arrows = await page.$$eval('.page.recipe:not(.leaving) .bottom-bar button', (b) => b.map((x) => ({ label: x.getAttribute('aria-label'), text: x.textContent.trim(), icon: !!x.querySelector('svg'), left: x.getBoundingClientRect().left })));
    assert(arrows[0].label === 'הקודם' && arrows[1].label === 'הבא', 'labels ' + JSON.stringify(arrows));
    assert(arrows.every((a) => a.icon && a.text === ''), 'arrows are not icons');
    assert(arrows[0].left > arrows[1].left, '"הקודם" should be on the right');
    await page.screenshot({ path: path.join(SHOTS, '12-arrows.png') });
    assert(await page.isVisible('.page.recipe:not(.leaving) .top-bar a:text("תוכן העניינים")'), 'TOC button');
    await page.click('.page.recipe:not(.leaving) .top-bar a');
    await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
    await page.waitForFunction(() => window.__recipes.state.current.kind === 'toc');
    return 'הבא/הקודם/החלקה ימינה/החלקה שמאלה עברו; החלקה קצרה לא מדפדפת';
  });

  await check('י', 'screen wake lock requested on a recipe page and released on the TOC', async () => {
    await page.bringToFront();
    const waitWake = async (fn, label) => {
      try { await page.waitForFunction(fn, null, { timeout: 3000 }); }
      catch (e) { throw new Error(label + ': ' + await page.evaluate(() => window.__wake.join(','))); }
    };
    await page.evaluate(() => { window.__wake.length = 0; location.hash = '#r/0'; });
    await waitWake(() => window.__wake.includes('request'), 'request on recipe');
    await page.evaluate(() => { location.hash = '#toc'; });
    await page.waitForFunction(() => window.__recipes.state.current.kind === 'toc');
    await waitWake(() => window.__wake.includes('release'), 'release on TOC');
    // switching to another tab and back while a recipe is open re-acquires the lock
    await page.evaluate(() => { location.hash = '#r/1'; });
    await waitWake(() => window.__wake.filter((x) => x === 'request').length === 2, 'second request');
    // headless Chrome keeps every tab "visible", so simulate the phone hiding the page:
    // the system drops the lock, then the page becomes visible again
    await page.evaluate(async () => {
      await window.__sentinel.release();
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitWake(() => window.__wake.filter((x) => x === 'request').length >= 3, 're-acquire after returning');
    await page.evaluate(() => { location.hash = '#toc'; });
    return (await page.evaluate(() => window.__wake.join(' → ')));
  });

  await check('ט', 'a row added to the sheet appears without code changes', async () => {
    const csv = await (await fetch('https://docs.google.com/spreadsheets/d/e/2PACX-1vT2KafhZzSNMdCBgPWtILxgU0X0wdcs83Mv2e0pkJ02_ZW86NWQlkKaiCquntcNCYwsExrP5y7WAFeh/pub?gid=1026030611&single=true&output=csv')).text();
    const ctx = await browser.newContext(PHONE);
    await serveFixture(ctx, csv.replace(/\s*$/, '') + '\r\nבדיקה: שורה חדשה,מרק,,,,,,,פריט,,שלב,\r\n');
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    const soups = await p.$$eval('.chapter', (cs) => { const c = cs.find((x) => x.querySelector('.chapter-title').textContent === 'מרקים'); return [...c.querySelectorAll('.toc-link')].map((a) => a.textContent); });
    await ctx.close();
    assert(soups[soups.length - 1] === 'בדיקה: שורה חדשה', 'new row not last in מרקים');
    return 'שורה חדשה הופיעה בסוף פרק מרקים (הדמיה; הבדיקה האמיתית בגיליון היא שלך)';
  });

  /* ---------- checkmarks with a controllable clock ---------- */
  await check('ה', 'checkmarks survive closing, reset 24h after the first, "נקה סימונים" clears', async () => {
    const ctx = await browser.newContext(PHONE);
    await ctx.clock.install({ time: new Date('2026-12-08T10:00:00') });
    await serveFixture(ctx);
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    await openRecipeByName(p, 'בדיקה: מתכון מלא');
    const boxes = '.page.recipe:not(.leaving) input[type=checkbox]';
    await p.locator(boxes).nth(0).check();
    await p.locator(boxes).nth(3).check(); // a step
    await p.close();
    const p2 = await ctx.newPage(); watch(p2);
    await p2.goto(BASE + '#toc'); await waitReady(p2);
    await openRecipeByName(p2, 'בדיקה: מתכון מלא');
    const after = await p2.$$eval(boxes, (b) => b.map((x) => x.checked));
    assert(after[0] && after[3] && after.filter(Boolean).length === 2, 'after reopen: ' + after);
    // other recipe unaffected, and returning keeps the marks
    await openRecipeByName(p2, 'בדיקה: מתכון ארוך');
    assert((await p2.$$eval(boxes, (b) => b.filter((x) => x.checked).length)) === 0, 'leaked to other recipe');
    await openRecipeByName(p2, 'בדיקה: מתכון מלא');
    assert((await p2.$$eval(boxes, (b) => b.filter((x) => x.checked).length)) === 2, 'lost after moving between recipes');
    await p2.screenshot({ path: path.join(SHOTS, '05-checked.png') });
    // 23h later: still marked
    await ctx.clock.fastForward(23 * 3600 * 1000);
    await p2.reload(); await waitReady(p2);
    assert((await p2.$$eval(boxes, (b) => b.filter((x) => x.checked).length)) === 2, 'cleared too early');
    // 24h+ after the first mark: cleared
    await ctx.clock.fastForward(61 * 60 * 1000);
    await p2.reload(); await waitReady(p2);
    assert((await p2.$$eval(boxes, (b) => b.filter((x) => x.checked).length)) === 0, 'not cleared after 24h');
    // clear button
    await p2.locator(boxes).nth(1).check();
    await p2.click('text=נקה סימונים');
    assert((await p2.$$eval(boxes, (b) => b.filter((x) => x.checked).length)) === 0, 'clear button');
    await p2.reload(); await waitReady(p2);
    assert((await p2.$$eval(boxes, (b) => b.filter((x) => x.checked).length)) === 0, 'clear not saved');
    await ctx.close();
    return 'נשמר אחרי סגירה ופתיחה, נשמר אחרי 23 שעות, התאפס אחרי 24 שעות, הכפתור מנקה';
  });

  /* ---------- edge cases with the test file ---------- */
  await check('18', 'unknown or empty type → "שונות" at the end; empty chapters hidden', async () => {
    const ctx = await browser.newContext(PHONE);
    await serveFixture(ctx);
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    const titles = await p.$$eval('.chapter-title', (t) => t.map((x) => x.textContent));
    assert(JSON.stringify(titles) === JSON.stringify(['סלטים', 'מנות ראשונות', 'מרקים', 'קינוחים', 'שונות']), titles.join(','));
    await openRecipeByName(p, 'בדיקה: מתכון מלא');
    await p.screenshot({ path: path.join(SHOTS, '03-recipe-fixture.png') });
    const tags = await p.$$eval('.page.recipe:not(.leaving) .tag', (t) => t.map((x) => x.textContent));
    assert(tags.length === 3, 'tags ' + tags);
    const notes = await p.$$eval('.page.recipe:not(.leaving) .note p', (n) => n.map((x) => x.textContent));
    assert(notes[0] === 'בדיקה, עם פסיק' && notes[1] === 'בדיקה עם "מירכאות" ו־English words', 'notes ' + notes);
    assert(!(await p.content()).includes('לא מוצג בדיקה'), 'shopping column shown');
    await ctx.close();
    return titles.join(' · ');
  });

  await check('4', 'steps are marked in order; only the last marked step can be unmarked', async () => {
    const ctx = await browser.newContext(PHONE);
    await serveFixture(ctx);
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    await openRecipeByName(p, 'בדיקה: מתכון מלא');
    const steps = '.page.recipe:not(.leaving) .steps input';
    const st = () => p.$$eval(steps, (b) => b.map((x) => (x.checked ? 'V' : '-') + (x.disabled ? 'x' : '')).join(' '));
    assert(await st() === '- -x -x', 'start ' + await st());
    await p.locator(steps).nth(2).click({ force: true }); // try to skip ahead
    assert(await st() === '- -x -x', 'skipped ahead: ' + await st());
    await p.locator(steps).nth(0).check();
    assert(await st() === 'V - -x', 'after 1: ' + await st());
    await p.locator(steps).nth(1).check();
    assert(await st() === 'Vx V -', 'after 2: ' + await st());
    await p.locator(steps).nth(0).click({ force: true }); // try to unmark a middle step
    assert(await st() === 'Vx V -', 'unmarked middle: ' + await st());
    await p.locator(steps).nth(1).uncheck();
    assert(await st() === 'V - -x', 'unmark last: ' + await st());
    await p.reload(); await waitReady(p);
    assert(await st() === 'V - -x', 'after reload: ' + await st());
    await p.screenshot({ path: path.join(SHOTS, '13-steps-order.png') });
    await ctx.close();
    return 'דילוג קדימה חסום; ביטול רק של השלב האחרון; נשמר אחרי טעינה';
  });

  await check('2', 'attach a link to a recipe without steps: saved to the sheet script, shown beside the title, kept', async () => {
    const ctx = await browser.newContext(PHONE);
    await ctx.addInitScript(() => {
      Object.defineProperty(window, 'RECIPE_CONFIG', { configurable: false, get: () => ({ saveUrl: 'https://script.google.com/macros/s/TEST/exec' }), set: () => {} });
    });
    const posts = [];
    let sheetCsv = FIXTURE;
    await ctx.route(CSV_GLOB, (r) => r.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body: sheetCsv }));
    await ctx.route('https://script.google.com/**', async (r) => {
      const body = JSON.parse(r.request().postData());
      posts.push(body);
      const ok = body.token === 'secret-code';
      await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(ok ? { ok: true } : { ok: false, error: 'token' }) });
    });
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    // offered on both kinds of missing recipe, not on a full one
    await openRecipeByName(p, 'בדיקה: מתכון מלא');
    assert(!(await p.$('.page.recipe:not(.leaving) .link-form')), 'offered on a full recipe');
    await openRecipeByName(p, 'בדיקה: מרכיבים בלי הכנה');
    assert(await p.$('.page.recipe:not(.leaving) .link-form'), 'not offered on "אין אופן הכנה"');
    await openRecipeByName(p, 'בדיקה: בלי מרכיבים ובלי הכנה');
    const cur = '.page.recipe:not(.leaving) ';
    await p.click(cur + 'button:text("שיוך קישור למתכון")');
    // bad link
    await p.fill(cur + 'input[type=url]', 'not a link');
    await p.click(cur + 'button:text("שמירה")');
    assert((await p.textContent(cur + '.form-msg')).includes('לא נראה כמו קישור'), 'bad link message');
    assert(posts.length === 0, 'sent a bad link');
    // wrong code
    await p.fill(cur + 'input[type=url]', 'https://example.com/beets');
    await p.fill(cur + 'input[type=password]', 'wrong');
    await p.click(cur + 'button:text("שמירה")');
    await p.waitForFunction(() => document.querySelector('.page.recipe .form-msg').textContent === 'קוד השמירה לא נכון');
    await p.screenshot({ path: path.join(SHOTS, '14-link-form.png') });
    // right code
    await p.fill(cur + 'input[type=password]', 'secret-code');
    await p.click(cur + 'button:text("שמירה")');
    await p.waitForSelector(cur + '.title-row .btn-original');
    const last = posts[posts.length - 1];
    assert(last.name === 'בדיקה: בלי מרכיבים ובלי הכנה' && last.link === 'https://example.com/beets', JSON.stringify(last));
    assert(await p.getAttribute(cur + '.title-row .btn-original', 'href') === 'https://example.com/beets', 'href');
    assert(!(await p.$(cur + '.link-form')), 'form still offered after saving');
    assert(await p.textContent(cur + '.missing-text') === 'חסר מתכון', 'recipe text changed');
    await p.screenshot({ path: path.join(SHOTS, '15-link-saved.png') });
    // before the published sheet catches up, the app keeps showing the saved link
    await p.reload(); await waitReady(p);
    assert(await p.getAttribute(cur + '.title-row .btn-original', 'href') === 'https://example.com/beets', 'lost before sheet caught up');
    // the code is remembered: the next save does not ask for it
    await openRecipeByName(p, 'בדיקה: מרכיבים בלי הכנה');
    await p.click(cur + 'button:text("שיוך קישור למתכון")');
    assert(!(await p.isVisible(cur + 'input[type=password]')), 'asked for the code again');
    // once the sheet has it, the local copy is dropped and the sheet's value is used
    sheetCsv = FIXTURE.replace('בדיקה: בלי מרכיבים ובלי הכנה,מרק,,,,,הערת בדיקה,,,,,', 'בדיקה: בלי מרכיבים ובלי הכנה,מרק,,,,,הערת בדיקה,,,,,https://example.com/beets');
    await p.reload(); await waitReady(p);
    const pending = await p.evaluate(() => localStorage.getItem('alex-recipes:links'));
    assert(pending === '{}', 'pending not cleared: ' + pending);
    await ctx.close();
    return 'קישור לא תקין נחסם, קוד שגוי נדחה, שמירה עברה; הכפתור ליד הכותרת; נשמר עד שהגיליון מתעדכן';
  });

  await check('2b', 'no script address configured → the attach option is hidden', async () => {
    const ctx = await browser.newContext(PHONE);
    await ctx.addInitScript(() => {
      Object.defineProperty(window, 'RECIPE_CONFIG', { configurable: false, get: () => ({ saveUrl: '' }), set: () => {} });
    });
    await serveFixture(ctx);
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    await openRecipeByName(p, 'בדיקה: בלי מרכיבים ובלי הכנה');
    const has = await p.$('.page.recipe:not(.leaving) .link-form');
    await ctx.close();
    assert(!has, 'shown without config');
  });

  await check('ג', 'a long recipe scrolls inside its page and nothing spills to the next page', async () => {
    const ctx = await browser.newContext(PHONE);
    await serveFixture(ctx);
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    const idx = await openRecipeByName(p, 'בדיקה: מתכון ארוך');
    const m = await p.$eval('.page.recipe:not(.leaving)', (pg) => {
      const s = pg.querySelector('.page-scroll');
      return { pageH: pg.getBoundingClientRect().height, winH: innerHeight, sh: s.scrollHeight, ch: s.clientHeight,
        docScroll: document.scrollingElement.scrollHeight };
    });
    assert(m.pageH === m.winH, 'page height ' + m.pageH + ' vs ' + m.winH);
    assert(m.sh > m.ch, 'not scrollable');
    assert(m.docScroll <= m.winH, 'document itself scrolls');
    await p.$eval('.page.recipe:not(.leaving) .page-scroll', (s) => { s.scrollTop = s.scrollHeight; });
    const lastVisible = await p.$eval('.page.recipe:not(.leaving) .steps li:last-child', (li) => {
      const r = li.getBoundingClientRect(); const bar = document.querySelector('.page.recipe:not(.leaving) .bottom-bar').getBoundingClientRect();
      return r.bottom <= bar.top + 1;
    });
    assert(lastVisible, 'last step hidden behind bar');
    await p.screenshot({ path: path.join(SHOTS, '08-long-scrolled.png') });
    // next page
    const nextIdx = idx + 1;
    if (nextIdx < (await p.evaluate(() => window.__recipes.state.flat.length))) {
      await p.evaluate((n) => { location.hash = '#r/' + n; }, nextIdx);
      await p.waitForFunction(() => !document.querySelector('.stage.flipping'));
      const txt = await p.textContent('#stage');
      assert(!txt.includes('שורה ארוכה') && !txt.includes('שלב ארוך'), 'long recipe text on next page');
      const top = await p.$eval('.page.recipe:not(.leaving) .page-scroll', (s) => s.scrollTop);
      assert(top === 0, 'next page not at top');
    }
    await ctx.close();
    return 'גובה תוכן ' + m.sh + 'px בתוך דף של ' + m.ch + 'px; הדף הבא נקי ומתחיל מלמעלה';
  });

  await check('19', 'no file and no saved copy → error text and "נסה שוב" that recovers', async () => {
    const ctx = await browser.newContext(PHONE);
    let fail = true;
    await ctx.route(CSV_GLOB, (r) => fail ? r.abort() : r.fulfill({ status: 200, contentType: 'text/csv', body: FIXTURE }));
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    const t = await p.textContent('.error-text');
    assert(t === 'לא הצלחתי לטעון את המתכונים. בדקי את החיבור ונסי שוב', t);
    await p.screenshot({ path: path.join(SHOTS, '09-error.png') });
    fail = false;
    await p.click('text=נסה שוב');
    await p.waitForSelector('.toc-link');
    await ctx.close();
    return 'הודעה מדויקת; "נסה שוב" טען את הספר';
  });

  await check('12', 'no Wake Lock support → no error', async () => {
    const ctx = await browser.newContext(PHONE);
    await ctx.addInitScript(() => { delete Navigator.prototype.wakeLock; });
    await serveFixture(ctx);
    const p = await ctx.newPage();
    const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(BASE + '#r/0'); await waitReady(p);
    await p.waitForSelector('.recipe-title');
    await ctx.close();
    assert(!errs.length, errs.join('; '));
  });

  await check('ח', 'offline: app opens from the phone and shows the saved copy with its date', async () => {
    // the real context already loaded once online; let the service worker settle
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); await waitReady(page);
    await real.setOffline(true);
    await page.reload(); await waitReady(page);
    await page.evaluate(() => { location.hash = '#toc'; });
    await page.waitForSelector('.toc-link');
    const stale = await page.textContent('.stale');
    const d = new Date();
    const want = 'מוצג עותק שמור מ־' + d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear();
    assert(stale === want, stale + ' vs ' + want);
    const n = await page.$$eval('.toc-link', (a) => a.length);
    const font = await page.evaluate(() => document.fonts.check('900 20px "Frank Ruhl Libre"'));
    await page.screenshot({ path: path.join(SHOTS, '10-offline.png') });
    await page.evaluate(() => { location.hash = '#r/0'; });
    await page.waitForSelector('.top-bar .stale');
    await real.setOffline(false);
    return '"' + stale + '", ' + n + ' מתכונים, גופן כותרות זמין: ' + font;
  });

  await check('23', 'desktop: one page centered at page width', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, locale: 'he-IL' });
    await serveFixture(ctx);
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    await openRecipeByName(p, 'בדיקה: מתכון מלא');
    const r = await p.$eval('.page.recipe:not(.leaving)', (e) => e.getBoundingClientRect().toJSON());
    await p.screenshot({ path: path.join(SHOTS, '11-desktop.png') });
    await ctx.close();
    assert(r.width === 640 && Math.abs(r.left + r.width / 2 - 640) < 1, JSON.stringify(r));
  });

  await check('21', 'whole interface is right-to-left', async () => {
    assert(await page.evaluate(() => document.documentElement.dir === 'rtl' && getComputedStyle(document.body).direction === 'rtl'), 'not rtl');
  });

  await check('15', 'installable: manifest with fullscreen display and icons', async () => {
    const res = await page.evaluate(async () => (await fetch('manifest.webmanifest')).json());
    assert(res.display === 'fullscreen' && res.icons.length === 2, JSON.stringify(res));
    for (const i of res.icons.concat([{ src: 'icons/apple-touch-icon.png' }])) {
      const ok = await page.evaluate(async (s) => (await fetch(s)).ok, i.src);
      assert(ok, 'missing ' + i.src);
    }
  });

  record('-', 'no JavaScript errors in the console', consoleErrors.filter((e) => !/ERR_INTERNET_DISCONNECTED|ERR_FAILED|Failed to load resource/.test(e)).length === 0, consoleErrors.join(' | '));

  await browser.close();
  fs.writeFileSync(path.join(SHOTS, 'results.json'), JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.ok).length;
  console.log('\n' + (results.length - failed) + '/' + results.length + ' passed');
  process.exit(failed ? 1 : 0);
})();
