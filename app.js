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
    prev: 'הדף הקודם',
    next: 'הדף הבא',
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
      changed: 'ההערה השתנתה בגיליון בינתיים. סגרי ופתחי את האפליקציה ונסי שוב',
      long: 'ההערה ארוכה מדי',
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
    mergePendingNotes(recipes);
    state.chapters = D.toChapters(recipes);
    state.flat = [];
    state.chapters.forEach(function (c) { c.recipes.forEach(function (r) { state.flat.push(r); }); });
  }

  // Links saved from the app are written to the sheet at once, but the published CSV
  // lags a few minutes; until the sheet shows the link, the app uses its own copy.
  function pendingLinks() {
    try { return JSON.parse(storeGet('links') || '{}') || {}; } catch (e) { return {}; }
  }
  // A pending entry is { link, previous }. Until the published sheet shows the new link the app uses it;
  // once the sheet shows it, or shows anything else, the sheet decides (brief 21).
  function mergePendingLinks(recipes) {
    const pending = pendingLinks();
    let changed = false;
    recipes.forEach(function (r) {
      let e = pending[r.name];
      if (!e) return;
      if (typeof e === 'string') e = { link: e, previous: '' };
      if (r.link === (e.previous || '')) { r.link = e.link; return; }   // sheet not updated yet
      delete pending[r.name]; changed = true;                          // sheet caught up, or the sheet says otherwise
    });
    if (changed) storeSet('links', JSON.stringify(pending));
  }

  // Notes saved from the app wait here until the published sheet shows them (same rule as links: the sheet decides).
  function pendingNotes() {
    try { return JSON.parse(storeGet('notes') || '{}') || {}; } catch (e) { return {}; }
  }
  function mergePendingNotes(recipes) {
    const pending = pendingNotes();
    let changed = false;
    recipes.forEach(function (r) {
      const e = pending[r.name];
      if (!e) return;
      if (r.notesRaw === (e.previous || '')) { r.notesRaw = e.note; r.notes = D.visibleNote(e.note); return; }
      delete pending[r.name]; changed = true;
    });
    if (changed) storeSet('notes', JSON.stringify(pending));
  }

  async function saveNote(recipe, note, token, previous) {
    if (navigator.onLine === false) return 'offline';
    let res;
    try {
      res = await fetch(CONFIG.saveUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'note', token: token, name: recipe.name, note: note, previous: previous || '' }) });
    } catch (e) { return 'offline'; }
    let data = null;
    try { data = await res.json(); } catch (e) { return 'server'; }
    if (!data || !data.ok) return (data && data.error) || 'server';
    const pending = pendingNotes();
    pending[recipe.name] = { note: note, previous: previous || '' };
    storeSet('notes', JSON.stringify(pending));
    recipe.notesRaw = note; recipe.notes = D.visibleNote(note);
    return 'ok';
  }

  async function saveLink(recipe, link, token, previous) {
    if (navigator.onLine === false) return 'offline';
    let res;
    try {
      // text/plain keeps this a "simple" request, which Apps Script accepts from another site
      res = await fetch(CONFIG.saveUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: token, name: recipe.name, link: link, previous: previous || '' }) });
    } catch (e) { return 'offline'; }
    let data = null;
    try { data = await res.json(); } catch (e) { return 'server'; }
    if (!data || !data.ok) return (data && data.error) || 'server';
    const pending = pendingLinks();
    pending[recipe.name] = { link: link, previous: previous || '' };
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

  // Mockup A's cover: a cardboard notebook with a pasted label; a tap anywhere opens it.
  function coverPage() {
    return h('section', { class: 'page cover', 'aria-label': 'כריכה' }, [
      h('div', { class: 'board', 'aria-hidden': 'true' }),
      h('div', { class: 'spine', 'aria-hidden': 'true' }),
      h('button', { class: 'open', type: 'button', 'aria-label': 'פתיחת ' + TEXT.title, onclick: function () { go('#toc'); } }, [
        h('div', { class: 'label' }, [
          h('div', { class: 'small', text: 'מחברת מתכונים' }),
          h('h1', { class: 'big' }, ['ספר המתכונים', h('br'), 'של אלכס']),
        ]),
      ]),
    ]);
  }

  // Loading: a blank notebook page, nothing moving (only the cover animates by itself)
  function loadingPage() {
    return notebookPage('loading', 'טוען', [h('p', { class: 'nb-status', role: 'status', 'aria-label': 'טוען' })]);
  }

  function errorPage() {
    return notebookPage('error', TEXT.retry, [
      h('p', { class: 'error-text', text: TEXT.loadError }),
      h('button', { class: 'pen-btn', type: 'button', text: TEXT.retry, onclick: retry }),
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

  // chapter colours: the small coloured mark and the side tab of each chapter (tokens in styles.css)
  const CHAPTER_TONE = { 'סלטים': 'salad', 'מנות ראשונות': 'first', 'מנות חמות': 'hot', 'ירקות בתנור': 'oven', 'מרקים': 'soup', 'קינוחים': 'dessert', 'שונות': 'other' };
  const CHAPTER_TAB = { 'סלטים': 'סלטים', 'מנות ראשונות': 'ראשונות', 'מנות חמות': 'חמות', 'ירקות בתנור': 'תנור', 'מרקים': 'מרקים', 'קינוחים': 'קינוחים', 'שונות': 'שונות' };

  // A notebook page: paper, ruled lines with a red margin, and the content scrolling on the lines.
  function notebookPage(cls, label, content, extras) {
    const scroller = h('div', { class: 'page-scroll nb-scroll' }, content);
    const page = h('section', { class: 'page nb ' + cls, 'aria-label': label }, [h('div', { class: 'paper', 'aria-hidden': 'true' }), scroller].concat(extras || []));
    page._scroller = scroller;
    return page;
  }

  // Mockup A's index: handwritten chapters with a coloured mark, dotted leaders to the page number, side tabs.
  function tocPage() {
    const list = h('div', { class: 'toc-list' });
    const empty = h('p', { class: 'toc-empty', hidden: true, text: 'לא נמצאו מתכונים' });
    const sections = {};

    function fill() {
      list.textContent = '';
      const q = state.query.trim().toLowerCase();
      let shown = 0;
      state.chapters.forEach(function (ch) {
        const items = ch.recipes.filter(function (r) { return matches(r, q); });
        if (!items.length) return;
        shown += items.length;
        const sec = h('section', { class: 'chapter' }, [
          h('h2', { class: 'chap chapter-title' }, [h('i', { class: 'tone-' + CHAPTER_TONE[ch.title], 'aria-hidden': 'true' }), ch.title]),
          h('ol', { class: 'chapter-list' }, items.map(function (r) {
            const idx = state.flat.indexOf(r);
            const missing = !r.ingredients.length && !r.steps.length;
            return h('li', null, [h('a', { class: 'entry toc-link' + (missing ? ' miss' : ''), href: '#r/' + idx }, [
              h('span', { class: 'n', text: r.name }),
              h('span', { class: 'dots', 'aria-hidden': 'true' }),
              h('span', { class: 'p', 'aria-label': 'עמוד ' + (idx + 1), text: String(idx + 1) }),
            ])]);
          })),
        ]);
        sections[ch.title] = sec;
        list.appendChild(sec);
      });
      empty.hidden = shown > 0;
    }

    const input = h('input', {
      type: 'search', dir: 'auto', placeholder: 'מה מבשלים היום?', 'aria-label': 'חיפוש לפי שם מתכון או מרכיב',
      autocomplete: 'off', enterkeyhint: 'search',
      oninput: function (e) { state.query = e.target.value; fill(); },
    });
    input.value = state.query;
    fill();

    const tabs = h('nav', { class: 'tabs', 'aria-label': 'פרקים' }, state.chapters.map(function (ch) {
      return h('button', { type: 'button', class: 'tone-' + CHAPTER_TONE[ch.title], 'aria-label': ch.title, text: CHAPTER_TAB[ch.title] || ch.title,
        onclick: function () {
          if (state.query) { state.query = ''; input.value = ''; fill(); }
          const sec = sections[ch.title];
          if (sec) page._scroller.scrollTop = sec.offsetTop - 8;
        } });
    }));

    const page = notebookPage('toc', TEXT.toc, [
      h('header', { class: 'toc-head' }, [
        h('h1', { class: 'idx-title', text: TEXT.toc }),
        staleLine(),
        h('label', { class: 'search' }, [input]),
      ]),
      list, empty,
    ], [tabs]);
    const scroller = page._scroller;
    scroller.addEventListener('scroll', function () { state.tocScroll = scroller.scrollTop; }, { passive: true });
    requestAnimationFrame(function () { scroller.scrollTop = state.tocScroll; });
    return page;
  }

  // Mockup A: "חיפוש בגוגל" circled in pencil, like a note to self
  function googleButton(recipe) {
    const url = 'https://www.google.com/search?q=' + encodeURIComponent(recipe.name + ' מתכון');
    return h('a', { class: 'gsearch', href: url, target: '_blank', rel: 'noopener' }, [TEXT.google, ring('gsearch-ring')]);
  }

  // hand-drawn pen marks (SVG) used across the notebook
  function penSvg(cls, viewBox, d) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', viewBox); svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', cls);
    const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); svg.appendChild(p);
    return svg;
  }
  function ring(cls) { return penSvg(cls, '0 0 100 40', 'M88 9 C 70 0, 20 1, 8 14 C -2 27, 30 39, 62 37 C 92 34, 100 18, 80 6'); }
  function underline() { return penSvg('title-line', '0 0 200 10', 'M2 6 C 50 2, 90 9, 140 5 S 185 3, 198 6'); }

  const ICONS = {
    'arrow-right': 'M9 5l7 7-7 7',
    'arrow-left': 'M15 5l-7 7 7 7',
    link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2',
    pencil: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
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

  // Steps (brief 20): only the first unmarked step can be marked; unmarking a step also unmarks every later one.
  function doneSteps(checks) { let n = 0; while (checks.steps.indexOf(n) !== -1) n++; return n; }

  // Brief 21: on a recipe without steps, a field to paste a link and "שמירה". Once there is a link it shows
  // by the title and "החלפה" reopens the field. Saved to column L of the sheet (Apps Script).
  function linkForm(r) {
    if (!CONFIG.saveUrl) return null;
    const msg = h('p', { class: 'form-msg', role: 'status' });
    const linkIn = h('input', { type: 'url', class: 'nb-field', dir: 'ltr', inputmode: 'url', autocomplete: 'off',
      placeholder: TEXT.linkPlaceholder, 'aria-label': TEXT.linkLabel });
    const codeIn = h('input', { type: 'password', class: 'nb-field', autocomplete: 'off',
      placeholder: TEXT.codeLabel, 'aria-label': TEXT.codeLabel });
    codeIn.hidden = !!storeGet('token');
    const saveBtn = h('button', { class: 'pen-btn', type: 'submit', text: TEXT.save });
    const form = h('form', { class: 'link-fields', novalidate: true }, [
      h('div', { class: 'link-row' }, [linkIn, saveBtn]), codeIn, msg,
    ]);
    if (r.link) form.hidden = true;  // the pencil beside the title link opens it
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      msg.textContent = '';
      const link = linkIn.value.trim();
      if (!/^https?:\/\/\S+$/i.test(link)) { msg.textContent = TEXT.saveErr.link; linkIn.focus(); return; }
      const token = storeGet('token') || codeIn.value.trim();
      if (!token) { codeIn.hidden = false; msg.textContent = TEXT.saveErr.token; codeIn.focus(); return; }
      saveBtn.disabled = true; saveBtn.textContent = TEXT.saving;
      const result = await saveLink(r, link, token, r.link || '');
      saveBtn.disabled = false; saveBtn.textContent = TEXT.save;
      if (result === 'ok') { storeSet('token', token); route(null); return; }
      if (result === 'token') { storeDel('token'); codeIn.value = ''; codeIn.hidden = false; }
      msg.textContent = TEXT.saveErr[result] || TEXT.saveErr.server;
    });
    return h('div', { class: 'link-form' }, [form]);
  }

  // Notes (Alex, 8.12.2026): edited right on the recipe page and saved to column G of the sheet.
  // With a note: the sticky note has a small pencil. Without one: an empty panel; after saving, the sticky appears.
  function noteBlock(r) {
    const editable = !!CONFIG.saveUrl;
    const wrap = h('div', { class: 'note-wrap' });

    function sticky() {
      return h('div', { class: 'note' }, [
        h('b', { text: 'שימו לב' }),
        h('span', { class: 'note-text', text: r.notes }),
        editable ? h('button', { class: 'note-pencil', type: 'button', 'aria-label': 'עריכת ההערה', title: 'עריכת ההערה', onclick: function () { render(true); } }, [icon('pencil')]) : null,
      ]);
    }

    function editor(empty) {
      const area = h('textarea', { class: 'note-area', rows: empty ? 2 : 3, dir: 'auto', 'aria-label': empty ? 'הוספת הערה' : 'עריכת ההערה',
        placeholder: empty ? 'הוספת הערה…' : '' });
      area.value = empty ? '' : r.notes;
      const codeIn = h('input', { type: 'password', class: 'nb-field', autocomplete: 'off', placeholder: TEXT.codeLabel, 'aria-label': TEXT.codeLabel });
      codeIn.hidden = !!storeGet('token');
      const msg = h('p', { class: 'form-msg', role: 'status' });
      const saveBtn = h('button', { class: 'pen-btn', type: 'submit', text: TEXT.save });
      const cancelBtn = empty ? null : h('button', { class: 'pen-btn quiet', type: 'button', text: TEXT.cancel, onclick: function () { render(false); } });
      const actions = h('div', { class: 'note-actions' }, [saveBtn, cancelBtn]);
      const form = h('form', { class: 'note ' + (empty ? 'note-empty' : 'note-editing'), novalidate: true }, [
        empty ? null : h('b', { text: 'שימו לב' }), area, codeIn, msg, actions,
      ]);
      if (empty) {
        // the empty panel stays quiet until something is typed
        actions.hidden = true; codeIn.hidden = true;
        area.addEventListener('input', function () {
          const has = area.value.trim().length > 0;
          actions.hidden = !has; codeIn.hidden = !has || !!storeGet('token');
        });
      }
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        msg.textContent = '';
        const text = area.value.trim();
        if (empty && !text) { area.focus(); return; }
        const token = storeGet('token') || codeIn.value.trim();
        if (!token) { codeIn.hidden = false; msg.textContent = TEXT.saveErr.token; codeIn.focus(); return; }
        saveBtn.disabled = true; saveBtn.textContent = TEXT.saving;
        const result = await saveNote(r, text, token, r.notesRaw || '');
        saveBtn.disabled = false; saveBtn.textContent = TEXT.save;
        if (result === 'ok') { storeSet('token', token); render(false); return; }
        if (result === 'token') { storeDel('token'); codeIn.value = ''; codeIn.hidden = false; }
        msg.textContent = TEXT.saveErr[result] || TEXT.saveErr.server;
      });
      form._focus = function () { area.focus(); area.setSelectionRange(area.value.length, area.value.length); };
      return form;
    }

    function render(editing) {
      wrap.textContent = '';
      if (r.notes && !editing) wrap.appendChild(sticky());
      else if (editable) {
        const f = editor(!r.notes);
        wrap.appendChild(f);
        if (editing) f._focus();   // focus at once, so nothing typed elsewhere lands in the note
      }
    }
    render(false);
    return wrap.childNodes.length ? wrap : null;
  }

  // Mockup A's recipe page: handwritten title with a red underline, the oven heat circled in red pen,
  // a taped sticky note, ingredients and numbered steps on the ruled lines.
  function recipePage(index) {
    const r = state.flat[index];
    const hasIng = r.ingredients.length > 0;
    const hasSteps = r.steps.length > 0;
    const canReplace = !hasSteps && !!CONFIG.saveUrl;

    function row(list, i, content, extraCls) {
      const input = h('input', { type: 'checkbox', class: 'nb-box' });
      input.dataset.list = list; input.dataset.i = i;
      input.addEventListener('change', function () { tick(list, i, input); });
      return h('li', null, [h('label', { class: 'row ' + (extraCls || '') }, [input].concat(content))]);
    }

    function tick(list, i, input) {
      const checks = loadChecks(r); // picks up a 24h reset that happened while the page was open
      const arr = checks[list];
      if (list === 'steps') {
        const n = doneSteps(checks);
        if (input.checked && i !== n) { input.checked = false; nudge(n); return; }      // too early: point at the right one
        if (!input.checked) arr.splice(0, arr.length, ...arr.filter(function (k) { return k < i; })); // and every later step
        else arr.push(i);
      } else {
        const at = arr.indexOf(i);
        if (input.checked && at === -1) arr.push(i);
        if (!input.checked && at !== -1) arr.splice(at, 1);
      }
      saveChecks(r, checks);
      syncPage();
    }

    function nudge(n) {
      const el = page.querySelector('.steps [data-i="' + n + '"]');
      if (!el) return;
      const rowEl = el.closest('.row');
      rowEl.classList.remove('nudge'); void rowEl.offsetWidth; rowEl.classList.add('nudge');
    }

    function syncPage() {
      const fresh = loadChecks(r);
      const n = doneSteps(fresh);
      page.querySelectorAll('input.nb-box').forEach(function (inp) {
        const i = Number(inp.dataset.i);
        const on = fresh[inp.dataset.list].indexOf(i) !== -1;
        inp.checked = on;
        const rowEl = inp.closest('.row');
        rowEl.classList.toggle('done', on);
        if (inp.dataset.list === 'steps') rowEl.classList.toggle('current', i === n);
      });
      if (clearBtn) clearBtn.disabled = !fresh.ing.length && !fresh.steps.length;
    }

    const facts = [];
    if (r.heat) facts.push(h('span', { class: 'heat', 'aria-label': 'חום תנור ' + r.heat + ' מעלות' }, [h('bdi', { text: r.heat + '°' }), ring('heat-ring')]));
    if (r.time) facts.push(h('span', { class: 'fact' }, [h('b', { text: r.time }), ' דקות בתנור']));
    if (r.qty) facts.push(h('span', { class: 'fact qty', text: r.qty }));

    const body = [
      staleLine(),
      h('div', { class: 'title-row' }, [
        h('h1', { class: 'title recipe-title' }, [h('span', { class: 'title-text', text: r.name }), underline()]),
        r.link || canReplace ? h('div', { class: 'title-actions' }, [
          r.link ? h('a', { class: 'linkbtn linkicon', href: r.link, target: '_blank', rel: 'noopener', 'aria-label': TEXT.original, title: TEXT.original }, [icon('link'), h('span', { class: 'linkbtn-text', text: 'למתכון', 'aria-hidden': 'true' })]) : null,
          r.link && canReplace ? h('button', { class: 'replace-icon', type: 'button', 'aria-label': 'החלפת הקישור', title: 'החלפת הקישור', onclick: function () {
            const f = page.querySelector('.link-fields'); if (!f) return;
            f.hidden = false; const inp = f.querySelector('input[type=url]'); inp.value = r.link; inp.focus(); inp.select();
          } }, [icon('pencil')]) : null,
        ]) : null,
      ]),
    ];
    if (facts.length) body.push(h('div', { class: 'facts' }, facts));
    const notes = noteBlock(r);
    if (notes) body.push(notes);
    if (r.ahead) body.push(h('p', { class: 'ahead' }, [h('span', { text: 'מכינים מראש: ' }), r.ahead]));

    let clearBtn = null;
    if (hasIng || hasSteps) {
      clearBtn = h('button', { class: 'clear', type: 'button', text: TEXT.clear, onclick: function () {
        storeDel(checksKey(r)); syncPage();
      } });
    }

    if (!hasIng && !hasSteps) {
      body.push(h('div', { class: 'missing' }, [h('p', { class: 'missing-text', text: TEXT.missing }), googleButton(r), linkForm(r)]));
    }

    if (hasIng) {
      body.push(h('h2', { class: 'h' }, ['מרכיבים', h('small', null, [clearBtn])]));
      body.push(h('ul', { class: 'list ingredients' }, r.ingredients.map(function (item, i) {
        if (item.header) return h('li', { class: 'sec part-title', text: item.text });
        return row('ing', i, [h('span', { class: 't check-text', text: item.text })]);
      })));
    }

    if (hasSteps) {
      body.push(h('h2', { class: 'h' }, ['אופן הכנה', hasIng ? null : h('small', null, [clearBtn])]));
      body.push(h('ol', { class: 'list steps' }, r.steps.map(function (text, i) {
        return row('steps', i, [h('span', { class: 'num step-num', text: String(i + 1) }), h('span', { class: 't check-text', text: text })]);
      })));
    } else if (hasIng) {
      body.push(h('div', { class: 'missing' }, [h('p', { class: 'missing-text', text: TEXT.noSteps }), googleButton(r), linkForm(r)]));
    }

    if (r.site) body.push(h('p', { class: 'source' }, ['מקור: ', r.site]));

    const prevIdx = index - 1;
    const nextIdx = index + 1;
    // RTL: "previous" sits on the right and points right, "next" sits on the left and points left
    const foot = h('nav', { class: 'foot', 'aria-label': 'דפדוף' }, [
      h('button', { class: 'arrow', type: 'button', 'aria-label': TEXT.prev, title: TEXT.prev, disabled: prevIdx < 0,
        onclick: function () { go('#r/' + prevIdx); } }, [icon('arrow-right')]),
      h('span', { class: 'pg', text: 'עמ׳ ' + (index + 1) }),
      h('a', { class: 'home', href: '#toc', text: TEXT.toc }),
      h('button', { class: 'arrow', type: 'button', 'aria-label': TEXT.next, title: TEXT.next, disabled: nextIdx >= state.flat.length,
        onclick: function () { go('#r/' + nextIdx); } }, [icon('arrow-left')]),
    ]);
    const page = notebookPage('recipe', r.name, [h('article', { class: 'recipe-body' }, body)], [foot]);
    page.dataset.index = index;
    page._sync = syncPage;
    page.querySelectorAll('.row').forEach(function (el) { el.addEventListener('animationend', function () { el.classList.remove('nudge'); }); });
    syncPage();
    return page;
  }

  /* ---------- page turning (brief 16): translate + opacity only, follows the finger ---------- */
  // Hebrew book: the next page lies beneath on the left. Forward = the current page slides off to the right,
  // revealing the next; back = the previous page slides in from the right over the current one.
  // A shade on the page underneath carries the opacity change; the moving page stays opaque.

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TURN_MS = 360;
  let finishFlip = null;

  function shadeOf(page) {
    let sh = page.querySelector(':scope > .turn-shade');
    if (!sh) { sh = h('div', { class: 'turn-shade', 'aria-hidden': 'true' }); page.appendChild(sh); }
    return sh;
  }
  function clearTurn(page) {
    page.style.transition = ''; page.style.transform = ''; page.style.opacity = '';
    const sh = page.querySelector(':scope > .turn-shade'); if (sh) { sh.style.transition = ''; sh.style.opacity = ''; }
  }
  function stageWidth() { return stage.clientWidth || window.innerWidth; }

  // place a turn at progress p (0..1) without animation
  function poseTurn(oldPage, newPage, dir, p) {
    const w = stageWidth();
    if (dir === 'next') { oldPage.style.transform = 'translateX(' + (p * w) + 'px)'; shadeOf(newPage).style.opacity = String(1 - p); }
    else { newPage.style.transform = 'translateX(' + ((1 - p) * w) + 'px)'; shadeOf(oldPage).style.opacity = String(p); }
  }

  // animate a turn from progress `from` to its end (commit) or back to the start (cancel)
  function runTurn(oldPage, newPage, dir, from, commit, done) {
    const w = stageWidth();
    const left = commit ? 1 - from : from;
    const ms = Math.max(140, Math.round(TURN_MS * left));
    const tr = 'transform ' + ms + 'ms var(--nb-ease-out)';
    const op = 'opacity ' + ms + 'ms var(--nb-ease-out)';
    const mover = dir === 'next' ? oldPage : newPage;
    const under = dir === 'next' ? newPage : oldPage;
    mover.style.transition = tr; shadeOf(under).style.transition = op;
    requestAnimationFrame(function () {
      if (dir === 'next') { oldPage.style.transform = 'translateX(' + (commit ? w : 0) + 'px)'; shadeOf(newPage).style.opacity = commit ? '0' : '1'; }
      else { newPage.style.transform = 'translateX(' + (commit ? 0 : w) + 'px)'; shadeOf(oldPage).style.opacity = commit ? '1' : '0'; }
    });
    let ended = false;
    function end() { if (ended) return; ended = true; done(); }
    mover.addEventListener('transitionend', end, { once: true });
    setTimeout(end, ms + 80);
  }

  // dir: 'next', 'prev', or null (no animation)
  function show(newPage, dir) {
    if (finishFlip) finishFlip();
    const old = stage.querySelector('.page:not(.leaving)');
    if (!old || !dir) {
      stage.textContent = '';
      stage.appendChild(newPage);
      return;
    }
    if (dir === 'next' && old.classList.contains('cover')) {
      stage.insertBefore(newPage, old);
      old.classList.add('leaving', 'cover-out');
      stage.classList.add('flipping');
      let doneCover = false;
      finishFlip = function () {
        if (doneCover) return;
        doneCover = true; finishFlip = null;
        stage.classList.remove('flipping');
        if (old.parentNode) old.parentNode.removeChild(old);
      };
      old.addEventListener('animationend', finishFlip, { once: true });
      setTimeout(finishFlip, 700);
      return;
    }
    old.classList.add('leaving');
    stage.classList.add('flipping');
    let done = false;
    finishFlip = function () {
      if (done) return;
      done = true; finishFlip = null;
      stage.classList.remove('flipping');
      if (old.parentNode) old.parentNode.removeChild(old);
      clearTurn(newPage); newPage.classList.remove('turn-top', 'turn-under');
    };
    if (reduceMotion) {
      // reduced motion: a plain cross-fade
      stage.appendChild(newPage); newPage.classList.add('turn-top'); newPage.style.opacity = '0';
      newPage.style.transition = 'opacity 200ms ease';
      requestAnimationFrame(function () { requestAnimationFrame(function () { newPage.style.opacity = '1'; }); });
      newPage.addEventListener('transitionend', finishFlip, { once: true });
      setTimeout(finishFlip, 300);
      return;
    }
    if (dir === 'next') { stage.insertBefore(newPage, old); newPage.classList.add('turn-under'); old.classList.add('turn-top'); }
    else { stage.appendChild(newPage); newPage.classList.add('turn-top'); old.classList.add('turn-under'); }
    poseTurn(old, newPage, dir, 0);
    void newPage.offsetWidth;
    runTurn(old, newPage, dir, 0, true, finishFlip);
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

  let adopted = null; // a recipe page the finger already turned to

  function route(forcedDir) {
    let next = parseRoute();
    if (adopted && next.kind === 'recipe' && next.index === adopted.index) {
      state.current = next; adopted = null; keepAwake(true); return;
    }
    adopted = null;
    if (next.kind !== 'cover' && state.status === 'loading') {
      // still loading: the cover still opens properly, onto a loading page
      const fromCover = state.current && state.current.kind === 'cover';
      show(loadingPage(), fromCover ? 'next' : null);
      state.current = { kind: 'loading' };
      return;
    }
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
  // drag right = next page, drag left = previous; commits past a third of the width or on a fast flick

  let drag = null;
  let dragged = false;
  stage.addEventListener('pointerdown', function (e) {
    if (!e.isPrimary || e.button > 0 || finishFlip) return;
    if (!state.current || state.current.kind !== 'recipe') return;
    if (e.target.closest('input[type="url"], input[type="password"], input[type="search"], textarea')) return;
    drag = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, axis: null, to: null, page: null, dir: null };
    dragged = false;
  });
  stage.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    const cur = stage.querySelector('.page:not(.leaving)');
    if (!drag.axis) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      drag.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
      if (drag.axis === 'y') { drag = null; return; }          // vertical: the page scrolls as usual
      dragged = true;
      try { stage.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      const step = dx > 0 ? 1 : -1;                             // finger moves right = next
      const i = state.current.index + step;
      drag.cur = cur;
      if (i >= 0 && i < state.flat.length && !reduceMotion) {
        drag.to = i; drag.dir = step > 0 ? 'next' : 'prev';
        drag.page = recipePage(i);
        if (drag.dir === 'next') { stage.insertBefore(drag.page, cur); drag.page.classList.add('turn-under'); cur.classList.add('turn-top'); }
        else { stage.appendChild(drag.page); drag.page.classList.add('turn-top'); cur.classList.add('turn-under'); }
      }
    }
    const w = stageWidth();
    if (drag.to === null) { drag.cur.style.transform = 'translateX(' + (dx * 0.12) + 'px)'; return; }  // nowhere to go
    const p = Math.max(0, Math.min(1, (drag.dir === 'next' ? dx : -dx) / w));
    poseTurn(drag.cur, drag.page, drag.dir, p);
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.axis) return;
    setTimeout(function () { dragged = false; }, 0);
    const dx = e.clientX - d.x, w = stageWidth();
    if (d.to === null) {
      d.cur.style.transition = 'transform 200ms var(--nb-ease-out)'; d.cur.style.transform = '';
      setTimeout(function () { clearTurn(d.cur); }, 220);
      if (reduceMotion && Math.abs(dx) > w / 3) turn(dx > 0 ? 1 : -1);  // reduced motion: no drag, a fade on release
      return;
    }
    const along = d.dir === 'next' ? dx : -dx;
    const v = along / Math.max(1, performance.now() - d.t);
    const commit = along > w / 3 || v > 0.55;
    const p = Math.max(0, Math.min(1, along / w));
    stage.classList.add('flipping');
    runTurn(d.cur, d.page, d.dir, p, commit, function () {
      stage.classList.remove('flipping');
      if (commit) {
        d.cur.parentNode && d.cur.parentNode.removeChild(d.cur);
        clearTurn(d.page); d.page.classList.remove('turn-top', 'turn-under');
        adopted = { index: d.to };
        location.hash = '#r/' + d.to;
      } else {
        d.page.parentNode && d.page.parentNode.removeChild(d.page);
        clearTurn(d.cur); d.cur.classList.remove('turn-top', 'turn-under');
      }
    });
  }
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  // a drag is not a tap
  stage.addEventListener('click', function (e) { if (dragged) { e.preventDefault(); e.stopPropagation(); } }, true);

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
