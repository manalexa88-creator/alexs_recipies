/*
  סקריפט לגיליון "רשימת קניות שבועית בסיסית".
  הוא מקבל מהאפליקציה קישור למתכון ששמור בו אין אופן הכנה, וכותב אותו בעמודה L (קישור).
  הוא לא נוגע בשום תא אחר, ולא כותב אם:
    - הקוד הסודי לא נכון;
    - הקישור לא מתחיל ב־http:// או https://;
    - לא נמצאה בדיוק שורה אחת עם שם המתכון;
    - יש למתכון אופן הכנה (עמודה K);
    - כבר יש בעמודה L קישור, והוא לא הקישור שהאפליקציה מבקשת להחליף ("החלפה" בודקת את הקישור הקודם).
  הקוד הסודי נשמר בהגדרות הסקריפט (Script Properties) בשם TOKEN. הוא לא נשמר כאן.
*/
const SHEET_GID = 1026030611; // הלשונית "מתכונים"

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token || body.token !== token) return reply({ ok: false, error: 'token' });

    const link = String(body.link || '').trim();
    if (!/^https?:\/\/\S+$/i.test(link)) return reply({ ok: false, error: 'link' });
    const name = String(body.name || '').trim();
    if (!name) return reply({ ok: false, error: 'name' });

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
      const current = String(row[11]).trim();
      if (String(row[10]).trim() || current !== previous) return reply({ ok: false, error: 'taken' });
      sheet.getRange(rows[0] + 1, 12).setValue(link); // עמודה L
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
