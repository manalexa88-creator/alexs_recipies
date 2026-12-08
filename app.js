/* ספר המתכונים של אלכס: screens, navigation with page flips, checkmarks, wake lock, offline copy. */
(function () {
  'use strict';

  const CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vT2KafhZzSNMdCBgPWtILxgU0X0wdcs83Mv2e0pkJ02_ZW86NWQlkKaiCquntcNCYwsExrP5y7WAFeh/pub?gid=1026030611&single=true&output=csv';
  const STORE = 'alex-recipes:';
  const DAY_MS = 24 * 60 * 60 * 1000;
  const FETCH_TIMEOUT_MS = 12000;

  const TEXT = {
    title: 'ספר המתכונים של אלכס',
    missing: 'חסר מתכון',
    noSteps: 'אין אופן הכנה',
    google: 'חיפוש בגוגל',
    original: 'למתכון המקורי',
    clear: 'נקה סימונים',
    toc: 'תוכן העניינים',
    prev: 'הקודם',
    next: 'הבא',
    retry: 'נסה שוב',
    loadError: 'לא הצלחתי לטעון את המתכונים. בדקי את החיבור ונסי שוב',
    attach: 'שיוך קישור למתכון',
    linkLabel: 'קישור למתכון',
    linkPlaceholder: 'הדביקי כאן קישור',
    codeLabel: 'קוד שמירה',
    save: 'שמירה',
    cancel: 'ביטול',
    saving: 'שומרת…',
    saveErr: {
      link: 'זה לא נראה כמו קישור. קישור מתחיל ב־https://',
      token: 'קוד השמירה לא נכון',
      name: 'לא מצאתי את המתכון הזה בגיליון',
      taken: 'בגיליון כבר יש למתכון הזה קישור או אופן הכנה',
      offline: 'אין חיבור לאינטרנט. נסי שוב כשיהיה חיבור',
      server: 'לא הצלחתי לשמור. נסי שוב',
    },
    stale: function (d) { return 'מוצג עותק שמור מ־' + d; },
  };

  const CONFIG = window.RECIPE_CONFIG || {};
  const stage = document.getElementById('stage');
  const D = window.RecipeData;

  const state = {
    status: 'loading',   // loading | ready | error
    chapters: [],
    flat: [],            // recipes in table-of-contents order (this is the paging order)
    staleDate: null,     // set when showing the saved copy
    query: '',
    tocScroll: 0,
    current: null,       // { kind, index }
  };

  /* ---------- small helpers ---------- */

  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }

  function storeGet(key) {
    try { return localStorage.getItem(STORE + key); } catch (e) { return null; }
  }
  function storeSet(key, val) {
    try { localStorage.setItem(STORE + key, val); } catch (e) { /* storage unavailable: keep working */ }
  }
  function storeDel(key) {
    try { localStorage.removeItem(STORE + key); } catch (e) { /* ignore */ }
  }

  function formatDate(ms) {
    const d = new Date(ms);
    return d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear();
  }

  /* ---------- data ---------- */

  function applyCSV(text) {
    const rows = D.parseCSV(text);
    if (!D.looksLikeSheet(rows)) throw new Error('not the recipe sheet');
    const recipes = D.rowsToRecipes(rows);
    mergePendingLinks(recipes);
    state.chapters = D.toChapters(recipes);
    state.flat = [];
    state.chapters.forEach(function (c) { c.recipes.forEach(function (r) { state.flat.push(r); }); });
  }

  // Links saved from the app are written to the sheet at once, but the published CSV
  // lags a few minutes; until the sheet shows the link, the app uses its own copy.
  function pendingLinks() {
    try { return JSON.parse(storeGet('links') || '{}') || {}; } catch (e) { return {}; }
  }
  function mergePendingLinks(recipes) {
    const pending = pendingLinks();
    let changed = false;
    recipes.forEach(function (r) {
      if (!pending[r.name]) return;
      if (r.link) { delete pending[r.name]; changed = true; }
      else r.link = pending[r.name];
    });
    if (changed) storeSet('links', JSON.stringify(pending));
  }

  async function saveLink(recipe, link, token) {
    if (navigator.onLine === false) return 'offline';
    let res;
    try {
      // text/plain keeps this a "simple" request, which Apps Script accepts from another site
      res = await fetch(CONFIG.saveUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: token, name: recipe.name, link: link }) });
    } catch (e) { return 'offline'; }
    let data = null;
    try { data = await res.json(); } catch (e) { return 'server'; }
    if (!data || !data.ok) return (data && data.error) || 'server';
    const pending = pendingLinks();
    pending[recipe.name] = link;
    storeSet('links', JSON.stringify(pending));
    recipe.link = link;
    return 'ok';
  }

  async function fetchCSV() {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(CSV_URL, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadData() {
    state.status = 'loading';
    try {
      const text = await fetchCSV();
      applyCSV(text);
      storeSet('csv', text);
      storeSet('csv-date', String(Date.now()));
      state.staleDate = null;
      state.status = 'ready';
    } catch (err) {
      const saved = storeGet('csv');
      const savedAt = Number(storeGet('csv-date'));
      let ok = false;
      if (saved) {
        try { applyCSV(saved); ok = true; } catch (e) { ok = false; }
      }
      if (ok) {
        state.staleDate = savedAt ? formatDate(savedAt) : '';
        state.status = 'ready';
      } else {
        state.status = 'error';
      }
    }
  }

  /* ---------- checkmarks (per recipe, reset 24h after the first one) ---------- */

  function checksKey(recipe) { return 'checks:' + recipe.name; }

  function loadChecks(recipe) {
    let rec = null;
    try { rec = JSON.parse(storeGet(checksKey(recipe)) || 'null'); } catch (e) { rec = null; }
    if (!rec || typeof rec.first !== 'number') return { first: null, ing: [], steps: [] };
    if (Date.now() - rec.first >= DAY_MS) {
      storeDel(checksKey(recipe));
      return { first: null, ing: [], steps: [] };
    }
    return { first: rec.first, ing: rec.ing || [], steps: rec.steps || [] };
  }

  function saveChecks(recipe, checks) {
    if (!checks.ing.length && !checks.steps.length) { storeDel(checksKey(recipe)); return; }
    if (checks.first === null) checks.first = Date.now();
    storeSet(checksKey(recipe), JSON.stringify(checks));
  }

  /* ---------- wake lock ---------- */

  // wantAwake is what the current screen needs; requests are async, so a lock that arrives
  // after the user already left the recipe is released at once.
  let wakeLock = null;
  let wantAwake = false;
  async function keepAwake(on) {
    wantAwake = on;
    try {
      if (on) {
        if (wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
        const lock = await navigator.wakeLock.request('screen');
        if (!wantAwake || wakeLock) { await lock.release(); return; } // left the recipe meanwhile, or a duplicate
        lock.addEventListener('release', function () { if (wakeLock === lock) wakeLock = null; });
        wakeLock = lock;
      } else if (wakeLock) {
        const l = wakeLock; wakeLock = null;
        await l.release();
      }
    } catch (e) { /* not supported or refused: carry on silently */ }
  }

  /* ---------- screens ---------- */

  function staleLine() {
    return state.staleDate !== null ? h('p', { class: 'stale', text: TEXT.stale(state.staleDate) }) : null;
  }

  function coverPage() {
    return h('section', { class: 'page cover' }, [
      h('div', { class: 'cover-inner' }, [
        h('div', { class: 'cover-ornament', 'aria-hidden': 'true' }),
        h('h1', { class: 'cover-title', text: TEXT.title }),
        h('div', { class: 'cover-ornament', 'aria-hidden': 'true' }),
        h('button', { class: 'btn btn-cover', type: 'button', text: TEXT.toc, onclick: function () { go('#toc'); } }),
      ]),
    ]);
  }

  function loadingPage() {
    return h('section', { class: 'page' }, [
      h('div', { class: 'page-scroll center' }, [h('div', { class: 'spinner', role: 'status', 'aria-label': 'טוען' })]),
    ]);
  }

  function errorPage() {
    return h('section', { class: 'page' }, [
      h('div', { class: 'page-scroll center' }, [
        h('p', { class: 'error-text', text: TEXT.loadError }),
        h('button', { class: 'btn btn-primary', type: 'button', text: TEXT.retry, onclick: retry }),
      ]),
    ]);
  }

  async function retry() {
    show(loadingPage(), null);
    await loadData();
    route(null);
  }

  function matches(recipe, q) {
    if (!q) return true;
    const hay = (recipe.name + '\n' + recipe.ingredients.map(function (i) { return i.text; }).join('\n')).toLowerCase();
    return hay.indexOf(q) !== -1;
  }

  function tocPage() {
    const list = h('div', { class: 'toc-list' });
    const empty = h('p', { class: 'toc-empty', hidden: true, text: 'לא נמצאו מתכונים' });

    function fill() {
      list.textContent = '';
      const q = state.query.trim().toLowerCase();
      let shown = 0;
      state.chapters.forEach(function (ch) {
        const items = ch.recipes.filter(function (r) { return matches(r, q); });
        if (!items.length) return;
        shown += items.length;
        list.appendChild(h('section', { class: 'chapter' }, [
          h('h2', { class: 'chapter-title', text: ch.title }),
          h('ol', { class: 'chapter-list' }, items.map(function (r) {
            const idx = state.flat.indexOf(r);
            return h('li', null, [h('a', { class: 'toc-link', href: '#r/' + idx, text: r.name })]);
          })),
        ]));
      });
      empty.hidden = shown > 0;
    }

    const input = h('input', {
      class: 'search', type: 'search', dir: 'auto', placeholder: 'חיפוש', 'aria-label': 'חיפוש לפי שם מתכון או מרכיב',
      autocomplete: 'off', enterkeyhint: 'search',
      oninput: function (e) { state.query = e.target.value; fill(); },
    });
    input.value = state.query;
    fill();

    const scroller = h('div', { class: 'page-scroll' }, [
      h('header', { class: 'toc-head' }, [
        h('h1', { class: 'toc-title', text: TEXT.title }),
        h('h2', { class: 'toc-sub', text: TEXT.toc }),
        staleLine(),
        input,
      ]),
      list, empty,
    ]);
    scroller.addEventListener('scroll', function () { state.tocScroll = scroller.scrollTop; }, { passive: true });
    requestAnimationFrame(function () { scroller.scrollTop = state.tocScroll; });
    return h('section', { class: 'page toc' }, [scroller]);
  }

  function googleButton(recipe) {
    const url = 'https://www.google.com/search?q=' + encodeURIComponent(recipe.name + ' מתכון');
    return h('a', { class: 'btn btn-secondary', href: url, target: '_blank', rel: 'noopener', text: TEXT.google });
  }

  const ICONS = {
    'arrow-right': 'M5 12h14M13 6l6 6-6 6',
    'arrow-left': 'M19 12H5M11 6l-6 6 6 6',
    external: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  };
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'icon icon-' + name);
    const p = document.createElementNS(ns, 'path');
    p.setAttribute('d', ICONS[name]);
    svg.appendChild(p);
    return svg;
  }

  // Steps are marked in order: a step can be marked only after the one before it,
  // and only the last marked step can be unmarked.
  function stepAllowed(checks, i, wantChecked) {
    const marked = function (n) { return checks.steps.indexOf(n) !== -1; };
    return wantChecked ? (i === 0 || marked(i - 1)) : !marked(i + 1);
  }

  // "Attach a link" for a recipe without steps: writes it to column L of the sheet (forever).
  function linkForm(r) {
    if (!CONFIG.saveUrl || r.link) return null;
    const msg = h('p', { class: 'form-msg', role: 'status' });
    const linkIn = h('input', { type: 'url', class: 'field', dir: 'ltr', inputmode: 'url', autocomplete: 'off',
      placeholder: TEXT.linkPlaceholder, 'aria-label': TEXT.linkLabel });
    const codeIn = h('input', { type: 'password', class: 'field', autocomplete: 'off',
      placeholder: TEXT.codeLabel, 'aria-label': TEXT.codeLabel });
    codeIn.hidden = !!storeGet('token');
    const saveBtn = h('button', { class: 'btn btn-primary', type: 'submit', text: TEXT.save });
    let openBtn;
    const form = h('form', { class: 'link-fields', hidden: true, novalidate: true }, [
      linkIn, codeIn, msg,
      h('div', { class: 'form-actions' }, [
        saveBtn,
        h('button', { class: 'btn btn-secondary', type: 'button', text: TEXT.cancel, onclick: function () {
          form.hidden = true; openBtn.hidden = false; msg.textContent = '';
        } }),
      ]),
    ]);
    openBtn = h('button', { class: 'btn btn-secondary', type: 'button', text: TEXT.attach, onclick: function () {
      form.hidden = false; openBtn.hidden = true; linkIn.focus();
    } });
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      msg.textContent = '';
      const link = linkIn.value.trim();
      if (!/^https?:\/\/\S+$/i.test(link)) { msg.textContent = TEXT.saveErr.link; linkIn.focus(); return; }
      const token = storeGet('token') || codeIn.value.trim();
      if (!token) { codeIn.hidden = false; msg.textContent = TEXT.saveErr.token; codeIn.focus(); return; }
      saveBtn.disabled = true; saveBtn.textContent = TEXT.saving;
      const result = await saveLink(r, link, token);
      saveBtn.disabled = false; saveBtn.textContent = TEXT.save;
      if (result === 'ok') { storeSet('token', token); route(null); return; }
      if (result === 'token') { storeDel('token'); codeIn.value = ''; codeIn.hidden = false; }
      msg.textContent = TEXT.saveErr[result] || TEXT.saveErr.server;
    });
    return h('div', { class: 'link-form' }, [openBtn, form]);
  }

  function recipePage(index) {
    const r = state.flat[index];
    const checks = loadChecks(r);
    const hasIng = r.ingredients.length > 0;
    const hasSteps = r.steps.length > 0;
    let clearBtn = null;

    function checkbox(list, i) {
      const input = h('input', { type: 'checkbox', class: 'check-input' });
      input.checked = checks[list].indexOf(i) !== -1;
      input.addEventListener('change', function () {
        Object.assign(checks, loadChecks(r)); // picks up a 24h reset that happened while the page was open
        const arr = checks[list];
        const at = arr.indexOf(i);
        if (list === 'steps' && !stepAllowed(checks, i, input.checked)) { input.checked = !input.checked; syncPage(); return; }
        if (input.checked && at === -1) arr.push(i);
        if (!input.checked && at !== -1) arr.splice(at, 1);
        saveChecks(r, checks);
        syncPage();
      });
      return input;
    }

    const page = h('section', { class: 'page recipe' });

    function syncPage() {
      const fresh = loadChecks(r);
      page.querySelectorAll('[data-list]').forEach(function (inp) {
        const i = Number(inp.dataset.i);
        inp.checked = fresh[inp.dataset.list].indexOf(i) !== -1;
        if (inp.dataset.list === 'steps') {
          // steps go in order: only the next step can be marked, only the last marked one can be unmarked
          inp.disabled = !stepAllowed(fresh, i, !inp.checked);
          inp.closest('.check').classList.toggle('locked', inp.disabled);
        }
      });
      if (clearBtn) clearBtn.disabled = !fresh.ing.length && !fresh.steps.length;
    }

    const tags = [];
    if (r.heat) tags.push(h('span', { class: 'tag' }, ['חום תנור ', h('bdi', { text: r.heat + '°' })]));
    if (r.time) tags.push(h('span', { class: 'tag' }, ['בתנור ', h('bdi', { text: r.time }), ' דקות']));
    if (r.qty) tags.push(h('span', { class: 'tag' }, ['כמות: ', r.qty]));

    const body = [h('div', { class: 'title-row' }, [
      h('h1', { class: 'recipe-title', text: r.name }),
      r.link ? h('a', { class: 'btn btn-original', href: r.link, target: '_blank', rel: 'noopener' }, [TEXT.original, icon('external')]) : null,
    ])];
    if (tags.length) body.push(h('div', { class: 'tags' }, tags));
    if (r.ahead) body.push(h('div', { class: 'note' }, [h('h3', { text: 'הכנה מראש' }), h('p', { text: r.ahead })]));
    if (r.notes) body.push(h('div', { class: 'note' }, [h('h3', { text: 'הערות' }), h('p', { text: r.notes })]));

    if (!hasIng && !hasSteps) {
      body.push(h('div', { class: 'missing' }, [h('p', { class: 'missing-text', text: TEXT.missing }), googleButton(r), linkForm(r)]));
    }

    if (hasIng || hasSteps) {
      clearBtn = h('button', { class: 'btn btn-small', type: 'button', text: TEXT.clear, onclick: function () {
        storeDel(checksKey(r)); checks.first = null; checks.ing = []; checks.steps = []; syncPage();
      } });
    }

    if (hasIng) {
      body.push(h('div', { class: 'section-head' }, [h('h2', { text: 'מרכיבים' }), clearBtn]));
      body.push(h('ul', { class: 'ingredients' }, r.ingredients.map(function (item, i) {
        if (item.header) return h('li', { class: 'part-title', text: item.text });
        const cb = checkbox('ing', i); cb.dataset.list = 'ing'; cb.dataset.i = i;
        return h('li', null, [h('label', { class: 'check' }, [cb, h('span', { class: 'check-text', text: item.text })])]);
      })));
    }

    if (hasSteps) {
      body.push(h('div', { class: 'section-head' }, [h('h2', { text: 'אופן הכנה' }), hasIng ? null : clearBtn]));
      body.push(h('ol', { class: 'steps' }, r.steps.map(function (text, i) {
        const cb = checkbox('steps', i); cb.dataset.list = 'steps'; cb.dataset.i = i;
        return h('li', null, [h('label', { class: 'check' }, [cb, h('span', { class: 'step-num', text: String(i + 1) }), h('span', { class: 'check-text', text: text })])]);
      })));
    } else if (hasIng) {
      body.push(h('div', { class: 'missing' }, [h('p', { class: 'missing-text', text: TEXT.noSteps }), googleButton(r), linkForm(r)]));
    }

    if (r.site) {
      body.push(h('footer', { class: 'source' }, [h('p', { class: 'source-name' }, ['מקור: ', r.site])]));
    }

    const prevIdx = index - 1;
    const nextIdx = index + 1;
    page.appendChild(h('div', { class: 'top-bar' }, [
      h('a', { class: 'btn btn-bar', href: '#toc', text: TEXT.toc }),
      staleLine(),
    ]));
    page.appendChild(h('div', { class: 'page-scroll' }, [h('article', { class: 'recipe-body' }, body)]));
    page.appendChild(h('nav', { class: 'bottom-bar' }, [
      // RTL: "previous" sits on the right and points right, "next" sits on the left and points left
      h('button', { class: 'btn btn-arrow', type: 'button', 'aria-label': TEXT.prev, title: TEXT.prev, disabled: prevIdx < 0,
        onclick: function () { go('#r/' + prevIdx); } }, [icon('arrow-right')]),
      h('span', { class: 'page-num', text: (index + 1) + ' / ' + state.flat.length }),
      h('button', { class: 'btn btn-arrow', type: 'button', 'aria-label': TEXT.next, title: TEXT.next, disabled: nextIdx >= state.flat.length,
        onclick: function () { go('#r/' + nextIdx); } }, [icon('arrow-left')]),
    ]));
    page._sync = syncPage;
    syncPage();
    return page;
  }

  /* ---------- page flip ---------- */

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let finishFlip = null;

  // dir: 'next' (current page turns over to the right, revealing the one under it),
  //      'prev' (the previous page turns back from the right onto this one), or null (no animation).
  function show(newPage, dir) {
    if (finishFlip) finishFlip();
    const old = stage.querySelector('.page:not(.leaving)');
    if (!old || !dir || reduceMotion) {
      stage.textContent = '';
      stage.appendChild(newPage);
      return;
    }
    let mover;
    if (dir === 'next') {
      stage.insertBefore(newPage, old);
      mover = old;
      old.classList.add('leaving', 'flip-out');
    } else {
      stage.appendChild(newPage);
      mover = newPage;
      old.classList.add('leaving');
      newPage.classList.add('flip-in');
    }
    stage.classList.add('flipping');
    let done = false;
    finishFlip = function () {
      if (done) return;
      done = true;
      finishFlip = null;
      stage.classList.remove('flipping');
      if (old.parentNode) old.parentNode.removeChild(old);
      newPage.classList.remove('flip-in');
    };
    mover.addEventListener('animationend', finishFlip, { once: true });
    setTimeout(finishFlip, 900);
  }

  /* ---------- routing ---------- */

  function go(hash) {
    if (location.hash === hash) route(null);
    else location.hash = hash;
  }

  function parseRoute() {
    const m = /^#r\/(\d+)$/.exec(location.hash);
    if (m) return { kind: 'recipe', index: Number(m[1]) };
    if (location.hash === '#toc') return { kind: 'toc' };
    return { kind: 'cover' };
  }

  function order(r) {
    if (!r) return -2;
    if (r.kind === 'cover') return -2;
    if (r.kind === 'toc') return -1;
    return r.index;
  }

  function route(forcedDir) {
    let next = parseRoute();
    if (next.kind !== 'cover' && state.status === 'loading') { show(loadingPage(), null); return; }
    if (next.kind !== 'cover' && state.status === 'error') { state.current = next; show(errorPage(), null); keepAwake(false); return; }
    if (next.kind === 'recipe' && !(next.index >= 0 && next.index < state.flat.length)) {
      history.replaceState(null, '', '#toc');
      next = { kind: 'toc' };
    }
    const prev = state.current;
    const dir = forcedDir !== undefined && forcedDir !== null ? forcedDir
      : prev ? (order(next) > order(prev) ? 'next' : order(next) < order(prev) ? 'prev' : null) : null;
    state.current = next;
    let page;
    if (next.kind === 'cover') page = coverPage();
    else if (next.kind === 'toc') page = tocPage();
    else page = recipePage(next.index);
    show(page, dir);
    keepAwake(next.kind === 'recipe');
  }

  window.addEventListener('hashchange', function () { route(null); });

  /* ---------- gestures & keys ---------- */

  let touch = null;
  stage.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 1) { touch = null; return; }
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }, { passive: true });
  stage.addEventListener('touchend', function (e) {
    if (!touch || !state.current || state.current.kind !== 'recipe') { touch = null; return; }
    const t = e.changedTouches[0];
    const dx = t.clientX - touch.x;
    const dy = t.clientY - touch.y;
    touch = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    turn(dx > 0 ? 1 : -1); // finger moves right = the left-hand page turns over = next
  }, { passive: true });

  function turn(step) {
    if (!state.current || state.current.kind !== 'recipe') return;
    const i = state.current.index + step;
    if (i >= 0 && i < state.flat.length) go('#r/' + i);
  }

  document.addEventListener('keydown', function (e) {
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') turn(1);
    if (e.key === 'ArrowRight') turn(-1);
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState !== 'visible') return;
    const cur = state.current;
    if (cur && cur.kind === 'recipe') {
      keepAwake(true);
      const p = stage.querySelector('.page.recipe:not(.leaving)');
      if (p && p._sync) p._sync(); // a 24h reset may have happened while away
    }
  });

  /* ---------- start ---------- */

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () { /* offline shell unavailable */ });
  }

  route(null);
  loadData().then(function () {
    const cur = parseRoute();
    if (cur.kind !== 'cover') { state.current = null; route(null); }
  });

  // test hook (harmless in production)
  window.__recipes = { state: state, wake: function () { return { held: !!wakeLock, want: wantAwake, vis: document.visibilityState }; }, reload: function () { return loadData().then(function () { route(null); }); } };
})();
