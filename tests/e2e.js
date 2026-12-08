// Browser checks of the acceptance criteria, in a phone-sized Chrome.
// Needs playwright-core (not part of the repo) and a local server:
//   BASE=http://127.0.0.1:4180/ EXPECTED=expected.json SHOTS=dir node tests/e2e.js
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.BASE || 'http://127.0.0.1:4180/';
const SHOTS = process.env.SHOTS || '.';
const RAW_EXPECTED = process.env.EXPECTED ? JSON.parse(fs.readFileSync(process.env.EXPECTED, 'utf8')) : null;
// inside each chapter the book is alphabetical (Hebrew collation)
const EXPECTED = RAW_EXPECTED && RAW_EXPECTED.map((c) => ({ ...c, recipes: [...c.recipes].sort((a, b) => a.name.localeCompare(b.name, 'he')) }));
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
async function marks(page, list) {
  return page.$$eval('.page:not(.leaving) .' + list + ' input.nb-box', (b) => b.map((x) => (x.checked ? 'V' : '-')).join(''));
}
async function tapRow(page, list, n) { await page.locator('.page:not(.leaving) .' + list + ' .row').nth(n).click(); }
async function drag(page, fromX, toX, steps) {
  await page.mouse.move(fromX, 500); await page.mouse.down();
  await page.mouse.move(fromX + Math.sign(toX - fromX) * 20, 502, { steps: 2 });
  await page.mouse.move(toX, 505, { steps: steps || 12 }); await page.mouse.up();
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

  await check('6', 'cover shows the title and opens on a tap', async () => {
    await page.waitForSelector('.cover');
    const t = (await page.textContent('.cover .big')).replace(/\s+/g, ' ').trim();
    assert(t === 'ספר המתכוניםשל אלכס' || t === 'ספר המתכונים של אלכס', 'title: ' + t);
    assert(await page.isVisible('.cover .open'), 'no opening button');
    assert(!(await page.$('.cover .hint')), 'hint should be gone');
    await page.screenshot({ path: path.join(SHOTS, '01-cover.png') });
  });

  await page.click('.cover .open');
  await waitReady(page);

  await check('א', 'TOC: all sheet recipes, in chapters, in the required order', async () => {
    assert(EXPECTED, 'no expected.json');
    const got = await page.$$eval('.chapter', (cs) => cs.map((c) => ({
      title: c.querySelector('.chapter-title').textContent,
      names: [...c.querySelectorAll('.toc-link .n')].map((a) => a.textContent),
    })));
    const want = EXPECTED.map((c) => ({ title: c.title, names: c.recipes.map((r) => r.name) }));
    assert(JSON.stringify(got) === JSON.stringify(want), 'TOC differs from sheet');
    await page.screenshot({ path: path.join(SHOTS, '02-toc.png') });
    return got.map((c) => c.title + ' ' + c.names.length).join(', ') + ' (סה"כ ' + got.reduce((s, c) => s + c.names.length, 0) + ')';
  });

  await check('8', 'search filters by name and by ingredient', async () => {
    await page.fill('.search input', 'חומוס');
    const byName = await page.$$eval('.toc-link .n', (a) => a.map((x) => x.textContent));
    assert(byName.length >= 2 && byName.every((n) => n.length), 'name search: ' + byName);
    await page.fill('.search input', 'מאצ');
    const byIng = await page.$$eval('.toc-link .n', (a) => a.map((x) => x.textContent));
    assert(byIng.length >= 1, 'ingredient search empty');
    await page.fill('.search input', '');
    return 'חומוס → ' + byName.length + ' מתכונים; "מאצ" → ' + byIng.join(', ');
  });

  await check('ב', 'every recipe: ingredients and steps line by line as in the sheet, section titles bold and not markable', async () => {
    const flat = EXPECTED.flatMap((c) => c.recipes);
    let headers = 0;
    for (let i = 0; i < flat.length; i++) {
      await page.evaluate((n) => { location.hash = '#r/' + n; }, i);
      await page.waitForFunction((n) => window.__recipes.state.current.index === n && !document.querySelector('.stage.flipping') && document.querySelectorAll('#stage > .page').length === 1, i);
      const d = await page.$eval('.page.recipe:not(.leaving)', (p) => ({
        name: p.querySelector('.recipe-title .title-text').textContent,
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
        if (isHeader) { headers++; assert(!x.box && Number(x.weight) >= 600, 'header style: ' + x.text); }
        else assert(x.box, 'missing box: ' + x.text);
      });
    }
    return flat.length + ' מתכונים, ' + headers + ' כותרות חלקים';
  });

  await check('ג-עין', 'recipe page: the name and the oven heat come first and are the largest', async () => {
    const i = EXPECTED.flatMap((c) => c.recipes).findIndex((r) => r.name === 'סלט קייל מושלם');
    await page.evaluate((n) => { location.hash = '#r/' + n; }, i);
    await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
    const m = await page.$eval('.page.recipe:not(.leaving)', (pg) => {
      const box = (el) => el.getBoundingClientRect();
      const t = box(pg.querySelector('.title')), h = box(pg.querySelector('.heat'));
      const size = (el) => parseFloat(getComputedStyle(el).fontSize);
      const others = [...pg.querySelectorAll('.fact:not(.heat), .note, .ahead, .h, .row, .source')];
      return {
        titleTop: t.top, heatTop: h.top, heatBottom: h.bottom,
        firstOther: Math.min(...others.map((e) => box(e).top)),
        titleSize: size(pg.querySelector('.title')), heatSize: size(pg.querySelector('.heat')),
        maxBody: Math.max(...[...pg.querySelectorAll('.row .t, .note-text, .ahead, .fact:not(.heat)')].map(size)),
      };
    });
    assert(m.titleTop < m.heatTop && m.titleTop < 80, 'title is not first: ' + JSON.stringify(m));
    assert(m.heatTop < 140 && m.heatTop <= m.firstOther + 4, 'heat is not right after the name: ' + JSON.stringify(m));
    assert(m.titleSize > m.heatSize && m.heatSize > m.maxBody, 'sizes: ' + JSON.stringify(m));
    return 'שם ' + m.titleSize + 'px בראש הדף, ואחריו חום התנור ' + m.heatSize + 'px (טקסט רגיל עד ' + m.maxBody + 'px)';
  });

  await check('AA', 'every visible text passes WCAG AA contrast (cover, index, recipe, missing recipe)', async () => {
    const audit = () => page.evaluate(() => {
      const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(',').map((x) => parseFloat(x)); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
      const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      const blend = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
      const bgOf = (el) => {
        const chain = []; for (let e = el; e; e = e.parentElement) chain.push(e);
        let c = { r: 241, g: 230, b: 204, a: 1 };            // notebook paper under everything
        for (let k = chain.length - 1; k >= 0; k--) { const b = parse(getComputedStyle(chain[k]).backgroundColor); if (b && b.a > 0) c = blend(b, c); }
        return c;
      };
      const bad = [];
      const page = document.querySelector('.page:not(.leaving)');
      page.querySelectorAll('*').forEach((el) => {
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        const ph = (el.tagName === 'INPUT' && el.placeholder && !el.value);
        if ((!own && !ph) || !el.getClientRects().length) return;
        const cs = getComputedStyle(el, ph ? '::placeholder' : null);
        if (cs.visibility === 'hidden' || +cs.opacity === 0) return;
        const fg = parse(cs.color); const bg = bgOf(el);
        const f = fg.a < 1 ? blend(fg, bg) : fg;
        const ratio = (Math.max(lum(f), lum(bg)) + 0.05) / (Math.min(lum(f), lum(bg)) + 0.05);
        const size = parseFloat(cs.fontSize), bold = +cs.fontWeight >= 700;
        const need = (size >= 24 || (bold && size >= 18.66)) ? 3 : 4.5;
        if (el.closest(':disabled, .miss')) { if (ratio < 3) bad.push(el.textContent.trim().slice(0, 20) + ' ' + ratio.toFixed(2)); return; }
        if (ratio < need) bad.push((ph ? 'placeholder ' : '') + (el.textContent.trim() || el.placeholder).slice(0, 24) + ' ' + ratio.toFixed(2) + '<' + need);
      });
      return bad;
    });
    const out = [];
    await page.goto(BASE + '?v=aa'); await page.waitForSelector('.cover');
    out.push(...(await audit()).map((x) => 'כריכה: ' + x));
    await page.click('.cover .open'); await waitReady(page);
    await page.waitForFunction(() => window.__recipes.state.current.kind === 'toc' && document.querySelectorAll('#stage > .page').length === 1);
    out.push(...(await audit()).map((x) => 'תוכן: ' + x));
    const flat = EXPECTED.flatMap((c) => c.recipes);
    for (const name of ['סלט קייל מושלם', 'סלקים צלויים', 'סלט חסה קיסר']) {
      const i = flat.findIndex((r) => r.name === name);
      await page.evaluate((n) => { location.hash = '#r/' + n; }, i);
      await page.waitForFunction(() => !document.querySelector('.stage.flipping') && document.querySelectorAll('#stage > .page').length === 1);
      out.push(...(await audit()).map((x) => name + ': ' + x));
    }
    assert(!out.length, out.join(' | '));
    return 'כל הטקסטים בחמשת המסכים עוברים AA';
  });

  await check('ז', '"למתכון המקורי" only with a link, opens it in a new tab', async () => {
    const flat = EXPECTED.flatMap((c) => c.recipes);
    let withL = 0, without = 0;
    for (let i = 0; i < flat.length; i++) {
      await page.evaluate((n) => { location.hash = '#r/' + n; }, i);
      await page.waitForFunction((n) => window.__recipes.state.current.index === n && !document.querySelector('.stage.flipping') && document.querySelectorAll('#stage > .page').length === 1, i);
      const a = await page.$('.page.recipe:not(.leaving) .title-row .linkicon');
      if (flat[i].link) {
        assert(a, 'missing button: ' + flat[i].name);
        assert(await a.getAttribute('aria-label') === 'למתכון המקורי', 'label');
        const box = await a.boundingBox(); assert(box.width >= 44 && box.height >= 44, 'icon smaller than 44px');
        const sameRow = await a.evaluate((el) => { const t = el.closest('.title-row').querySelector('.recipe-title').getBoundingClientRect(); const b = el.getBoundingClientRect(); return b.top < t.bottom && b.bottom > t.top; });
        assert(sameRow, 'button not beside the title: ' + flat[i].name);
        assert(await a.getAttribute('href') === flat[i].link, 'href: ' + flat[i].name);
        assert(await a.getAttribute('target') === '_blank', 'target');
        withL++;
      } else { assert(!a, 'button without link: ' + flat[i].name); without++; }
    }
    const i = flat.findIndex((r) => r.link);
    await page.evaluate((n) => { location.hash = '#r/' + n; }, i);
    await page.waitForFunction(() => !document.querySelector('.stage.flipping'));
    const [popup] = await Promise.all([page.waitForEvent('popup'), page.click('.page.recipe:not(.leaving) .title-row .linkicon')]);
    // a new tab opened; some recipe sites are slow, so the address is read best-effort
    await popup.waitForURL(/^https?:/, { timeout: 10000 }).catch(() => {});
    const url = popup.url() || '(נפתחה, עדיין נטענת)';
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
    const g = await page.$('.page.recipe:not(.leaving) .missing .gsearch');
    assert((await g.textContent()).trim() === 'חיפוש בגוגל', 'google label');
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

  await check('ד', 'arrows and finger drags move to the neighbouring recipe with a page turn (translate + opacity only)', async () => {
    await page.evaluate(() => { location.hash = '#r/5'; });
    await page.waitForFunction(() => !document.querySelector('.stage.flipping') && window.__recipes.state.current.index === 5);
    const idx = () => page.evaluate(() => window.__recipes.state.current.index);
    const settle = () => page.waitForFunction(() => !document.querySelector('.stage.flipping') && document.querySelectorAll('#stage > .page').length === 1);
    const at = async (n) => { await page.waitForFunction((k) => window.__recipes.state.current.index === k, n, { timeout: 2000 }).catch(() => {}); await settle(); };
    await page.click('.page:not(.leaving) .foot .arrow[aria-label="הדף הבא"]');
    await page.waitForSelector('.page.turn-top', { timeout: 500 });
    const mid = await page.$eval('.page.turn-top', (el) => ({ t: el.style.transform, rot: /rotate/.test(getComputedStyle(el).transform) }));
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(SHOTS, '04-turn-mid.png') });
    await settle();
    assert(await idx() === 6, 'הבא → ' + await idx());
    assert(/translateX/.test(mid.t), 'turn is not a translate: ' + mid.t);
    await page.click('.page:not(.leaving) .foot .arrow[aria-label="הדף הקודם"]');
    await at(5);
    assert(await idx() === 5, 'הקודם → ' + await idx());
    await drag(page, 60, 300); await at(6);             // finger moves right → next
    assert(await idx() === 6, 'drag right → ' + await idx());
    await drag(page, 320, 80); await at(5);             // finger moves left → previous
    assert(await idx() === 5, 'drag left → ' + await idx());
    await drag(page, 100, 160, 40); await settle();     // a third of the screen not reached, slowly: snaps back
    assert(await idx() === 5, 'short slow drag moved');
    const arrows = await page.$$eval('.page:not(.leaving) .foot .arrow', (b) => b.map((x) => ({ label: x.getAttribute('aria-label'), text: x.textContent.trim(), icon: !!x.querySelector('svg'), left: x.getBoundingClientRect().left, w: x.getBoundingClientRect().width, h: x.getBoundingClientRect().height })));
    assert(arrows[0].label === 'הדף הקודם' && arrows[1].label === 'הדף הבא', 'labels ' + JSON.stringify(arrows));
    assert(arrows.every((a) => a.icon && a.text === '' && a.w >= 44 && a.h >= 44), 'arrows are not 44px icons');
    assert(arrows[0].left > arrows[1].left, '"הדף הקודם" should be on the right');
    await page.evaluate(() => { location.hash = '#r/0'; }); await at(0);
    assert(await page.$eval('.page:not(.leaving) .foot .arrow[aria-label="הדף הקודם"]', (b) => b.disabled), 'prev enabled on the first page');
    const last = await page.evaluate(() => window.__recipes.state.flat.length - 1);
    await page.evaluate((n) => { location.hash = '#r/' + n; }, last); await at(last);
    assert(await page.$eval('.page:not(.leaving) .foot .arrow[aria-label="הדף הבא"]', (b) => b.disabled), 'next enabled on the last page');
    await page.screenshot({ path: path.join(SHOTS, '12-arrows.png') });
    await page.click('.page:not(.leaving) .foot .home');
    await page.waitForFunction(() => window.__recipes.state.current.kind === 'toc');
    await settle();
    return 'חצים, גרירה ימינה ושמאלה עוברים בהזזה; גרירה קצרה חוזרת; חצים דהויים בקצוות';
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
    const soups = await p.$$eval('.chapter', (cs) => { const c = cs.find((x) => x.querySelector('.chapter-title').textContent === 'מרקים'); return [...c.querySelectorAll('.toc-link .n')].map((a) => a.textContent); });
    await ctx.close();
    assert(soups.includes('בדיקה: שורה חדשה'), 'new row missing in מרקים');
    assert(JSON.stringify(soups) === JSON.stringify([...soups].sort((a, b) => a.localeCompare(b, 'he'))), 'מרקים not alphabetical');
    return 'שורה חדשה הופיעה בפרק מרקים במקומה לפי הא״ב (הדמיה; הבדיקה האמיתית בגיליון היא שלך)';
  });

  /* ---------- checkmarks with a controllable clock ---------- */
  await check('ה', 'marks survive closing, reset 24h after the first, "נקה סימונים" clears', async () => {
    const ctx = await browser.newContext(PHONE);
    await ctx.clock.install({ time: new Date('2026-12-08T10:00:00') });
    await serveFixture(ctx);
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    await openRecipeByName(p, 'בדיקה: מתכון מלא');
    await tapRow(p, 'ingredients', 0);
    await tapRow(p, 'steps', 0);
    assert(await marks(p, 'ingredients') === 'V---' && await marks(p, 'steps') === 'V--', 'tap did not mark');
    assert(await p.$eval('.page:not(.leaving) .ingredients .row', (r) => r.classList.contains('done')), 'no strike on the marked line');
    await p.close();
    const p2 = await ctx.newPage(); watch(p2);
    await p2.goto(BASE + '#toc'); await waitReady(p2);
    await openRecipeByName(p2, 'בדיקה: מתכון מלא');
    assert(await marks(p2, 'ingredients') === 'V---' && await marks(p2, 'steps') === 'V--', 'after reopen: ' + await marks(p2, 'ingredients') + await marks(p2, 'steps'));
    await openRecipeByName(p2, 'בדיקה: מתכון ארוך');
    assert(!(await marks(p2, 'ingredients')).includes('V'), 'leaked to other recipe');
    await openRecipeByName(p2, 'בדיקה: מתכון מלא');
    assert(await marks(p2, 'ingredients') === 'V---', 'lost after moving between recipes');
    await p2.screenshot({ path: path.join(SHOTS, '05-checked.png') });
    await ctx.clock.fastForward(23 * 3600 * 1000);
    await p2.reload(); await waitReady(p2);
    assert(await marks(p2, 'ingredients') === 'V---', 'cleared too early');
    await ctx.clock.fastForward(61 * 60 * 1000);
    await p2.reload(); await waitReady(p2);
    assert(await marks(p2, 'ingredients') === '----' && await marks(p2, 'steps') === '---', 'not cleared after 24h');
    await tapRow(p2, 'ingredients', 1);
    await p2.click('.page:not(.leaving) button.clear');
    assert(await marks(p2, 'ingredients') === '----', 'clear button');
    await p2.reload(); await waitReady(p2);
    assert(await marks(p2, 'ingredients') === '----', 'clear not saved');
    await ctx.close();
    return 'לחיצה על השורה מסמנת; נשמר אחרי סגירה ופתיחה ואחרי 23 שעות; התאפס אחרי 24 שעות; הכפתור מנקה';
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
    const facts = await p.$$eval('.page.recipe:not(.leaving) .facts > span', (t) => t.map((x) => x.textContent));
    assert(facts.length === 3, 'facts ' + facts);
    const note = await p.textContent('.page.recipe:not(.leaving) .note .note-text');
    const ahead = await p.textContent('.page.recipe:not(.leaving) .ahead');
    assert(note === 'בדיקה עם "מירכאות" ו־English words' && ahead.endsWith('בדיקה, עם פסיק'), 'notes ' + note + ' | ' + ahead);
    assert(!(await p.content()).includes('לא מוצג בדיקה'), 'shopping column shown');
    await ctx.close();
    return titles.join(' · ');
  });

  await check('ד2', 'steps (brief 20): only the first unmarked step can be marked; unmarking step 2 clears 3 and on; ingredients are free', async () => {
    const ctx = await browser.newContext(PHONE);
    await serveFixture(ctx);
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    await openRecipeByName(p, 'בדיקה: מתכון ארוך');
    const st = () => marks(p, 'steps');
    await tapRow(p, 'steps', 2);                                   // step 3 before steps 1-2
    assert((await st()).startsWith('---'), 'step 3 marked first: ' + await st());
    const blinking = await p.$$eval('.page:not(.leaving) .steps .row', (r) => r.map((x, i) => x.classList.contains('nudge') ? i : -1).filter((i) => i >= 0));
    assert(JSON.stringify(blinking) === '[0]', 'the step to mark should blink: ' + blinking);
    assert(!(await p.$$eval('.page:not(.leaving) .form-msg, .page:not(.leaving) [role="alert"]', (m) => m.some((x) => x.textContent.trim()))), 'a message appeared');
    await tapRow(p, 'steps', 0); await tapRow(p, 'steps', 1);
    await tapRow(p, 'steps', 3);                                   // step 4 before step 3
    assert((await st()).startsWith('VV--'), 'step 4 before 3: ' + await st());
    await tapRow(p, 'steps', 2); await tapRow(p, 'steps', 3); await tapRow(p, 'steps', 4);
    assert((await st()).startsWith('VVVVV-'), 'in order: ' + await st());
    await p.screenshot({ path: path.join(SHOTS, '13-steps-order.png') });
    await tapRow(p, 'steps', 1);                                   // unmark step 2
    assert((await st()).startsWith('V-----'), 'unmark 2 should clear 3 and on: ' + await st());
    await tapRow(p, 'ingredients', 5); await tapRow(p, 'ingredients', 2);   // ingredients in any order
    assert(await marks(p, 'ingredients') === '--V--V' + '-'.repeat(19), 'ingredients order-bound: ' + await marks(p, 'ingredients'));
    await p.reload(); await waitReady(p);
    assert((await st()).startsWith('V-----'), 'after reload: ' + await st());
    await ctx.close();
    return 'שלב 3 לפני 2 נחסם והשלב הנכון הבהב; ביטול שלב 2 ביטל את 3 ואילך; מרכיבים בכל סדר';
  });

  await check('21', 'missing recipe: link field + שמירה, http check, icon by the title, החלפה; the sheet decides', async () => {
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
    const cur = '.page.recipe:not(.leaving) ';
    await openRecipeByName(p, 'בדיקה: מתכון מלא');
    assert(!(await p.$(cur + '.link-form')), 'offered on a full recipe');
    await openRecipeByName(p, 'בדיקה: מרכיבים בלי הכנה');
    assert(await p.isVisible(cur + 'input[type=url]'), 'no field on "אין אופן הכנה"');
    await openRecipeByName(p, 'בדיקה: בלי מרכיבים ובלי הכנה');
    assert(await p.isVisible(cur + 'input[type=url]') && await p.isVisible(cur + 'button:text("שמירה")'), 'field and שמירה not shown');
    assert(!(await p.$(cur + '.linkicon')), 'icon before saving');
    await p.fill(cur + 'input[type=url]', 'not a link');
    await p.click(cur + 'button:text("שמירה")');
    assert((await p.textContent(cur + '.form-msg')).length > 0, 'no message for a bad link');
    assert(posts.length === 0, 'sent a bad link');
    await p.fill(cur + 'input[type=url]', 'https://example.com/beets');
    await p.fill(cur + 'input[type=password]', 'wrong');
    await p.click(cur + 'button:text("שמירה")');
    await p.waitForFunction(() => document.querySelector('.page.recipe .form-msg').textContent === 'קוד השמירה לא נכון');
    await p.fill(cur + 'input[type=password]', 'secret-code');
    await p.click(cur + 'button:text("שמירה")');
    await p.waitForSelector(cur + '.title-row .linkicon');
    let last = posts[posts.length - 1];
    assert(last.name === 'בדיקה: בלי מרכיבים ובלי הכנה' && last.link === 'https://example.com/beets' && last.previous === '', JSON.stringify(last));
    assert(await p.getAttribute(cur + '.title-row .linkicon', 'href') === 'https://example.com/beets', 'href');
    assert(await p.isVisible(cur + '.title-row .replace-icon') && !(await p.isVisible(cur + 'input[type=url]')), 'החלפה (pencil) not offered');
    const linkBox = await p.$eval(cur + '.title-row .linkbtn', (e) => e.getBoundingClientRect().width);
    const penBox = await p.$eval(cur + '.title-row .replace-icon', (e) => e.getBoundingClientRect().width);
    assert(linkBox > penBox, 'the link should lead, the pencil stay small');
    assert(await p.textContent(cur + '.missing-text') === 'חסר מתכון', 'recipe text changed');
    await p.screenshot({ path: path.join(SHOTS, '15-link-saved.png') });
    await p.reload(); await waitReady(p);
    assert(await p.getAttribute(cur + '.title-row .linkicon', 'href') === 'https://example.com/beets', 'lost before sheet caught up');
    // החלפה: sends the previous link, the code is remembered
    await p.click(cur + '.title-row .replace-icon');
    assert(await p.inputValue(cur + 'input[type=url]') === 'https://example.com/beets', 'not prefilled');
    assert(!(await p.isVisible(cur + 'input[type=password]')), 'asked for the code again');
    await p.fill(cur + 'input[type=url]', 'https://example.com/beets-2');
    await p.click(cur + 'button:text("שמירה")');
    await p.waitForFunction(() => document.querySelector('.page.recipe:not(.leaving) .title-row .linkicon') && document.querySelector('.page.recipe:not(.leaving) .title-row .linkicon').href.endsWith('beets-2'));
    last = posts[posts.length - 1];
    assert(last.previous === 'https://example.com/beets' && last.link === 'https://example.com/beets-2', JSON.stringify(last));
    // the sheet decides: a different link in the sheet wins over the phone's copy
    sheetCsv = FIXTURE.replace('בדיקה: בלי מרכיבים ובלי הכנה,מרק,,,,,הערת בדיקה,,,,,', 'בדיקה: בלי מרכיבים ובלי הכנה,מרק,,,,,הערת בדיקה,,,,,https://example.com/from-sheet');
    await p.reload(); await waitReady(p);
    assert(await p.getAttribute(cur + '.title-row .linkicon', 'href') === 'https://example.com/from-sheet', 'sheet did not win');
    const pending = await p.evaluate(() => localStorage.getItem('alex-recipes:links'));
    assert(pending === '{}', 'pending not cleared: ' + pending);
    await ctx.close();
    return 'שדה ושמירה; קישור לא תקין וקוד שגוי נחסמו; סמל ליד הכותרת; החלפה שולחת את הקישור הקודם; הגיליון קובע';
  });

  await check('הערות', 'notes: edit on the page (pencil), add on an empty panel, saved to the sheet script, the sheet decides', async () => {
    const ctx = await browser.newContext(PHONE);
    await ctx.addInitScript(() => {
      Object.defineProperty(window, 'RECIPE_CONFIG', { configurable: false, get: () => ({ saveUrl: 'https://script.google.com/macros/s/TEST/exec' }), set: () => {} });
    });
    const posts = [];
    let sheetCsv = FIXTURE;
    let answer = { ok: true };
    await ctx.route(CSV_GLOB, (r) => r.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', body: sheetCsv }));
    await ctx.route('https://script.google.com/**', async (r) => {
      const body = JSON.parse(r.request().postData()); posts.push(body);
      await r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(body.token === 'secret-code' ? answer : { ok: false, error: 'token' }) });
    });
    const p = await ctx.newPage(); watch(p);
    await p.goto(BASE + '#toc'); await waitReady(p);
    const cur = '.page.recipe:not(.leaving) ';
    // a recipe with a note: pencil → edit → save
    await openRecipeByName(p, 'בדיקה: מתכון מלא');
    assert(await p.isVisible(cur + '.note .note-pencil'), 'no pencil on the note');
    await p.click(cur + '.note .note-pencil');
    assert(await p.inputValue(cur + '.note-area') === 'בדיקה עם "מירכאות" ו־English words', 'editor not prefilled');
    await p.fill(cur + '.note-area', 'הערה חדשה מהטלפון');
    await p.fill(cur + '.note-editing input[type=password]', 'secret-code');
    await p.click(cur + '.note-editing button:text("שמירה")');
    await p.waitForSelector(cur + '.note .note-text');
    assert(await p.textContent(cur + '.note .note-text') === 'הערה חדשה מהטלפון', 'sticky not updated');
    let last = posts[posts.length - 1];
    assert(last.action === 'note' && last.note === 'הערה חדשה מהטלפון' && last.previous === 'בדיקה עם "מירכאות" ו־English words', JSON.stringify(last));
    await p.reload(); await waitReady(p);
    assert(await p.textContent(cur + '.note .note-text') === 'הערה חדשה מהטלפון', 'lost before the sheet caught up');
    // a recipe with no note: an empty panel; the sticky appears after saving (code remembered)
    await openRecipeByName(p, 'בדיקה: מתכון ארוך');
    assert(!(await p.$(cur + '.note:not(.note-empty)')) && await p.isVisible(cur + '.note-empty .note-area'), 'no empty panel');
    assert(!(await p.isVisible(cur + '.note-empty button:text("שמירה")')), 'save shown before typing');
    await p.screenshot({ path: path.join(SHOTS, '16-note-empty.png') });
    await p.fill(cur + '.note-empty .note-area', 'לנסות עם פחות סוכר');
    assert(!(await p.isVisible(cur + '.note-empty input[type=password]')), 'asked for the code again');
    await p.click(cur + '.note-empty button:text("שמירה")');
    await p.waitForSelector(cur + '.note .note-text');
    assert(await p.textContent(cur + '.note .note-text') === 'לנסות עם פחות סוכר', 'new sticky missing');
    await p.screenshot({ path: path.join(SHOTS, '17-note-added.png') });
    // the sheet changed meanwhile: the save is refused with a message, nothing is lost on screen
    answer = { ok: false, error: 'changed' };
    await p.click(cur + '.note .note-pencil');
    await p.fill(cur + '.note-area', 'ניסיון');
    await p.click(cur + '.note-editing button:text("שמירה")');
    await p.waitForFunction(() => /השתנתה בגיליון/.test((document.querySelector('.page.recipe:not(.leaving) .note-editing .form-msg') || {}).textContent || ''));
    await p.click(cur + '.note-editing button:text("ביטול")');
    assert(await p.textContent(cur + '.note .note-text') === 'לנסות עם פחות סוכר', 'cancel changed the note');
    // once the sheet shows something else, the sheet decides
    sheetCsv = FIXTURE.replace('בדיקה עם ""מירכאות"" ו־English words', 'נכתב בגיליון');
    await p.reload(); await waitReady(p);
    await openRecipeByName(p, 'בדיקה: מתכון מלא');
    assert(await p.textContent(cur + '.note .note-text') === 'נכתב בגיליון', 'sheet did not win');
    await ctx.close();
    return 'עריכה בעיפרון ושמירה; חלונית ריקה הופכת לפתק; קוד נזכר; שינוי בגיליון מוגן; הגיליון קובע';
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
    const pencil = await p.$('.page.recipe:not(.leaving) .note-pencil, .page.recipe:not(.leaving) .note-empty');
    await ctx.close();
    assert(!has, 'shown without config');
    assert(!pencil, 'note editing shown without config');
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
      const r = li.getBoundingClientRect(); const bar = document.querySelector('.page.recipe:not(.leaving) .foot').getBoundingClientRect();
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
    await page.waitForSelector('.page:not(.leaving) .stale');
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
    assert(r.width <= 430 && r.width >= 390 && Math.abs(r.left + r.width / 2 - 640) < 1, JSON.stringify(r));
  });

  await check('RTL', 'whole interface is right-to-left', async () => {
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
