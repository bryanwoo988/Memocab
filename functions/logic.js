/* 提醒的判断逻辑（纯函数，方便测试）
   reminder = {id, on, kind:'review'|'new', time:'HH:MM', days:[0..6]（0=星期日）, onlyIfDue} */

const LATE_MIN = 15;   // 排程偶尔会晚几分钟；15 分钟内都算准时，过了就不补发

function validTz(tz) {
  try { new Intl.DateTimeFormat('en-US', {timeZone: tz}); return tz; } catch (e) { return 'Asia/Kuala_Lumpur'; }
}

/* 某个时刻在某个时区的「几号、几点、星期几」 */
function localParts(date, tz) {
  const f = new Intl.DateTimeFormat('en-US', {timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short'});
  const p = {};
  f.formatToParts(date).forEach(x => { p[x.type] = x.value; });
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  const h = parseInt(p.hour, 10) % 24, m = parseInt(p.minute, 10);
  return {ymd: p.year + '-' + p.month + '-' + p.day, dow, min: h * 60 + m, y: +p.year, mo: +p.month, d: +p.day};
}

/* 那个时区「今天 00:00」是 UTC 的哪一刻（ISO 字串，跟词条的 created 同格式，可以直接比大小） */
function startOfDayIso(date, tz) {
  const p = localParts(date, tz);
  const localAsUtc = Date.UTC(p.y, p.mo - 1, p.d) + p.min * 60000;
  const offsetMin = Math.round((localAsUtc - Math.floor(date.getTime() / 60000) * 60000) / 60000);   // 时区比 UTC 快几分钟
  return new Date(Date.UTC(p.y, p.mo - 1, p.d) - offsetMin * 60000).toISOString();
}

const hm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); if (!m) return -1; const v = +m[1] * 60 + +m[2]; return +m[1] < 24 && +m[2] < 60 ? v : -1; };

/* 现在该响的提醒：今天有勾、时间到了（15 分钟内）、今天这个时间还没发过 */
function toFire(reminders, parts, state) {
  return (Array.isArray(reminders) ? reminders : []).filter(r => {
    if (!r || !r.on || !r.id) return false;
    const t = hm(r.time);
    if (t < 0) return false;
    const days = Array.isArray(r.days) && r.days.length ? r.days : [0, 1, 2, 3, 4, 5, 6];
    if (days.indexOf(parts.dow) < 0) return false;
    if (t > parts.min || parts.min - t >= LATE_MIN) return false;
    return (state || {})[r.id] !== parts.ymd + '@' + r.time;
  });
}

const isLive = d => d && d.text && !d.purged && !d.deleted;

const MSG = {
  zh: {
    review: n => ({title: '📖 有 ' + n + ' 个词等你复习', body: '花几分钟复习一下，会记得更牢。'}),
    reviewNone: {title: '📖 复习时间到了', body: '现在没有到期的词，去记几个新词吧。'},
    newWord: {title: '✏️ 今天还没记新词', body: '今天学到了什么？花一分钟记下来。'},
    test: {title: '🔔 提醒已开启', body: '这台装置会在你设定的时间收到 Memocab 的提醒。'}
  },
  ms: {
    review: n => ({title: '📖 ' + n + ' perkataan menunggu ulang kaji', body: 'Luangkan beberapa minit supaya lebih kuat diingat.'}),
    reviewNone: {title: '📖 Masa untuk ulang kaji', body: 'Tiada perkataan yang perlu diulang sekarang — catat beberapa perkataan baharu.'},
    newWord: {title: '✏️ Belum catat perkataan baharu hari ini', body: 'Apa yang anda pelajari hari ini? Ambil seminit untuk mencatatnya.'},
    test: {title: '🔔 Peringatan dihidupkan', body: 'Peranti ini akan menerima peringatan Memocab pada masa yang anda tetapkan.'}
  },
  en: {
    review: n => ({title: '📖 ' + n + (n === 1 ? ' word is' : ' words are') + ' waiting for review', body: 'A few minutes now makes them stick.'}),
    reviewNone: {title: '📖 Time to review', body: 'Nothing is due right now — add a few new words.'},
    newWord: {title: '✏️ No new words yet today', body: 'What did you learn today? Take a minute to note it down.'},
    test: {title: '🔔 Reminders are on', body: 'This device will get Memocab reminders at the times you set.'}
  }
};
const msgs = lang => MSG[lang] || MSG.en;

module.exports = {validTz, localParts, startOfDayIso, toFire, isLive, msgs, hm, LATE_MIN};
