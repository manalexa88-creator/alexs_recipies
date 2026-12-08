/* Parsing the published sheet: CSV text -> recipes -> chapters.
   Recipe text is never altered: lines are only split on line breaks,
   trimmed at both ends, and empty lines are skipped. */
(function (root) {
  'use strict';

  // RFC 4180 parser: quoted fields may contain commas, line breaks and "" (an escaped quote).
  function parseCSV(text) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else inQuotes = false;
        } else {
          field += c;
        }
      } else if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field); field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        rows.push(row); row = [];
      } else {
        field += c;
      }
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  const CHAPTERS = [
    { type: 'סלט', title: 'סלטים' },
    { type: 'מנה ראשונה', title: 'מנות ראשונות' },
    { type: 'מנה חמה', title: 'מנות חמות' },
    { type: 'ירקות בתנור', title: 'ירקות בתנור' },
    { type: 'מרק', title: 'מרקים' },
    { type: 'קינוח', title: 'קינוחים' },
  ];
  const OTHER_TITLE = 'שונות';

  function lines(cell) {
    return String(cell || '').split(/\r\n|\r|\n/).map(function (l) { return l.trim(); }).filter(Boolean);
  }

  // Alex, 8.12.2026: a "בלי תנור" note is never shown (the steps already say whether the oven is used).
  // Drops a sentence that starts with "בלי תנור" (up to its full stop); the rest of the note stays as written.
  function visibleNote(text) {
    return String(text || '').split(/(?<=\.)\s+/).filter(function (sentence) {
      return !/^בלי תנור/.test(sentence.trim());
    }).join(' ').trim();
  }

  function isSectionHeader(line) {
    return /:$/.test(line);
  }

  // Columns A..L, see CLAUDE.md. Column J (shopping list) is read but never shown.
  function rowsToRecipes(rows) {
    const out = [];
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const cell = function (n) { return (r[n] || '').trim(); };
      const name = cell(0);
      if (!name) continue;
      out.push({
        name: name,
        type: cell(1),
        heat: cell(2),
        time: cell(3),
        ahead: cell(4),
        qty: cell(5),
        notes: visibleNote(cell(6)),
        notesRaw: cell(6),        // as written in the sheet, used when saving an edit
        site: cell(7),
        ingredients: lines(r[8]).map(function (t) { return { text: t, header: isSectionHeader(t) }; }),
        steps: lines(r[10]),
        link: cell(11),
      });
    }
    return out;
  }

  // Chapters in the fixed order, alphabetical inside each, "שונות" last, empty chapters dropped.
  function toChapters(recipes) {
    const known = CHAPTERS.map(function (c) { return { title: c.title, type: c.type, recipes: [] }; });
    const other = { title: OTHER_TITLE, type: null, recipes: [] };
    recipes.forEach(function (rec) {
      const ch = known.find(function (c) { return c.type === rec.type; }) || other;
      ch.recipes.push(rec);
    });
    // inside each chapter: alphabetical by name (Hebrew collation), Alex's decision of 8.12.2026
    const byName = function (a, b) { return a.name.localeCompare(b.name, 'he'); };
    return known.concat([other]).filter(function (c) { return c.recipes.length; })
      .map(function (c) { c.recipes.sort(byName); return c; });
  }

  // True when the first row looks like the sheet's header row (guards against saving an error page).
  function looksLikeSheet(rows) {
    return rows.length > 0 && (rows[0][0] || '').trim() === 'מתכון' && rows[0].length >= 12;
  }

  const api = { parseCSV: parseCSV, rowsToRecipes: rowsToRecipes, toChapters: toChapters,
    looksLikeSheet: looksLikeSheet, isSectionHeader: isSectionHeader, visibleNote: visibleNote, CHAPTERS: CHAPTERS, OTHER_TITLE: OTHER_TITLE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RecipeData = api;
})(this);
