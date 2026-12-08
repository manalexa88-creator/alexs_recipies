/*
  סקריפט לגיליון "רשימת קניות שבועית בסיסית", לשונית "מתכונים".
  האפליקציה שולחת אליו שני סוגי שמירה:

  1. קישור (ברירת המחדל): כותב לעמודה L (קישור) של מתכון שאין בו אופן הכנה.
     לא כותב אם: יש למתכון אופן הכנה (עמודה K), או שבעמודה L כבר יש קישור
     שאינו הקישור שהאפליקציה מבקשת להחליף ("החלפה" שולחת את הקישור הקודם).

  2. הערה (action: "note"): כותב לעמודה G (הערות) של המתכון, מכל מתכון.
     לא כותב אם ההערה בגיליון השתנתה בינתיים, כלומר היא לא זהה להערה
     שהאפליקציה הציגה ("previous"). כך עריכה בטלפון לא דורסת שינוי בגיליון.

  בשני המקרים הוא לא נוגע בשום תא אחר, ולא כותב אם:
    - הקוד הסודי לא נכון;
    - לא נמצאה בדיוק שורה אחת עם שם המתכון.
  הקוד הסודי נשמר בהגדרות הסקריפט (Script Properties) בשם TOKEN. הוא לא נשמר כאן.
*/
const SHEET_GID = 1026030611; // הלשונית "מתכונים"
const COL_NOTES = 7;          // G
const COL_STEPS = 11;         // K
const COL_LINK = 12;          // L

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token || body.token !== token) return reply({ ok: false, error: 'token' });

    const name = String(body.name || '').trim();
    if (!name) return reply({ ok: false, error: 'name' });
    const isNote = body.action === 'note';
    const value = isNote ? String(body.note == null ? '' : body.note).trim() : String(body.link || '').trim();
    if (!isNote && !/^https?:\/\/\S+$/i.test(value)) return reply({ ok: false, error: 'link' });
    if (isNote && value.length > 2000) return reply({ ok: false, error: 'long' });

    const sheet = SpreadsheetApp.getActive().getSheets().filter(function (s) { return s.getSheetId() === SHEET_GID; })[0];
    if (!sheet) return reply({ ok: false, error: 'server' });

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const values = sheet.getDataRange().getValues();
      if (String(values[0][0]).trim() !== 'מתכון') return reply({ ok: false, error: 'server' });
      const rows = [];
      for (let i = 1; i < values.length; i++) {
        if (String(values[i][0]).trim() === name) rows.push(i);
      }
      if (rows.length !== 1) return reply({ ok: false, error: 'name' });
      const row = values[rows[0]];
      const previous = String(body.previous || '').trim();

      if (isNote) {
        if (String(row[COL_NOTES - 1]).trim() !== previous) return reply({ ok: false, error: 'changed' });
        // text that starts like a formula is stored as plain text
        sheet.getRange(rows[0] + 1, COL_NOTES).setValue(/^[=+\-@]/.test(value) ? "'" + value : value);
      } else {
        const current = String(row[COL_LINK - 1]).trim();
        if (String(row[COL_STEPS - 1]).trim() || current !== previous) return reply({ ok: false, error: 'taken' });
        sheet.getRange(rows[0] + 1, COL_LINK).setValue(value);
      }
    } finally {
      lock.releaseLock();
    }
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: 'server' });
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
