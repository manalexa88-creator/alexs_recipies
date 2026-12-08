// Unit tests for csv.js. Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const D = require('../csv.js');

const fixture = fs.readFileSync(path.join(__dirname, 'fixture.csv'), 'utf8');

test('quoted fields keep commas, line breaks and escaped quotes', () => {
  const rows = D.parseCSV('a,"b, c","d\nline 2","say ""hi"""\r\nx,y,,\n');
  assert.deepStrictEqual(rows, [['a', 'b, c', 'd\nline 2', 'say "hi"'], ['x', 'y', '', '']]);
});

test('last row without trailing newline is kept', () => {
  assert.deepStrictEqual(D.parseCSV('a,b\nc,d'), [['a', 'b'], ['c', 'd']]);
});

test('fixture: rows without a name are skipped, columns map A..L', () => {
  const recipes = D.rowsToRecipes(D.parseCSV(fixture));
  assert.strictEqual(recipes.length, 7);
  const r = recipes[0];
  assert.strictEqual(r.name, 'בדיקה: מתכון מלא');
  assert.strictEqual(r.heat, '180');
  assert.strictEqual(r.time, '25');
  assert.strictEqual(r.ahead, 'בדיקה, עם פסיק');
  assert.strictEqual(r.notes, 'בדיקה עם "מירכאות" ו־English words');
  assert.strictEqual(r.link, 'https://example.com/test-recipe');
  assert.deepStrictEqual(r.ingredients, [
    { text: 'חלק בדיקה:', header: true },
    { text: 'פריט בדיקה 1, עם פסיק', header: false },
    { text: 'פריט בדיקה "2"', header: false },
    { text: 'פריט בדיקה 3 עם רווחים', header: false },
    { text: 'חלק שני לבדיקה:', header: true },
    { text: 'פריט בדיקה 4 olive oil', header: false },
  ]);
  assert.deepStrictEqual(r.steps, ['שלב בדיקה 1', 'שלב בדיקה 2: עם נקודתיים באמצע', 'שלב בדיקה 3']);
  assert.ok(!JSON.stringify(r).includes('לא מוצג בדיקה'), 'column J is never carried');
});

test('chapters: fixed order, alphabetical inside, "שונות" last, empty chapters dropped', () => {
  const ch = D.toChapters(D.rowsToRecipes(D.parseCSV(fixture)));
  assert.deepStrictEqual(ch.map((c) => c.title), ['סלטים', 'מנות ראשונות', 'מרקים', 'קינוחים', 'שונות']);
  assert.deepStrictEqual(ch[2].recipes.map((r) => r.name), ['בדיקה: בלי מרכיבים ובלי הכנה', 'בדיקה: מרכיבים בלי הכנה']);
  const names = ch[4].recipes.map((r) => r.name);
  assert.deepStrictEqual(names, names.slice().sort((a, b) => a.localeCompare(b, 'he')));
  assert.deepStrictEqual(ch[4].recipes.map((r) => r.name), ['בדיקה: סוג לא מוכר', 'בדיקה: סוג ריק']);
});

test('a "בלי תנור" note is never shown; the rest of the note stays word for word', () => {
  assert.strictEqual(D.visibleNote('בלי תנור'), '');
  assert.strictEqual(D.visibleNote('בלי תנור, הכול במחבת'), '');
  assert.strictEqual(D.visibleNote('בלי תנור. כשעה ורבע בסך הכול. טבעוני'), 'כשעה ורבע בסך הכול. טבעוני');
  assert.strictEqual(D.visibleNote('אפייה קצרה. בלי תנור למרק. מגישים חם'), 'אפייה קצרה. מגישים חם');
  assert.strictEqual(D.visibleNote('התנור משמש רק לבטטה'), 'התנור משמש רק לבטטה');
});

test('an HTML error page is not mistaken for the sheet', () => {
  assert.strictEqual(D.looksLikeSheet(D.parseCSV('<html><body>error</body></html>')), false);
  assert.strictEqual(D.looksLikeSheet(D.parseCSV(fixture)), true);
});
