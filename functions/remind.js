/* 提醒的执行部分：给 index.js 用，也给测试直接呼叫（测试时把「发送」换成假的） */
const L = require('./logic');

/* 发到这个人开着提醒的装置；装置已经失效（删了 App、关了通知）就顺手清掉 */
async function sendToDevices(userRef, send, payload, onlyDevice) {
  const snap = onlyDevice ? [await userRef.collection('devices').doc(onlyDevice).get()]
    : (await userRef.collection('devices').where('on', '==', true).get()).docs;
  let sent = 0;
  for (const d of snap) {
    const v = d.exists ? d.data() : null;
    if (!v || !v.sub || !v.sub.endpoint) continue;
    try { await send(v.sub, payload); sent++; }
    catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) await d.ref.delete().catch(() => {});
      else console.warn('push failed', userRef.id, d.id, e && (e.statusCode || e.message));
    }
  }
  return sent;
}

async function countDue(userRef, now) {
  const s = await userRef.collection('entries').where('due', '<=', now.toISOString()).get();
  return s.docs.filter(x => { const d = x.data(); return L.isLive(d) && !d.archived; }).length;
}
async function addedToday(userRef, now, tz) {
  const s = await userRef.collection('entries').where('created', '>=', L.startOfDayIso(now, tz)).limit(50).get();
  return s.docs.some(x => L.isLive(x.data()));
}

async function tickUser(userDoc, send, now) {
  const d = userDoc.data() || {}, tz = L.validTz(d.tz), parts = L.localParts(now, tz);
  const stateRef = userDoc.ref.collection('meta').doc('remind');
  const state = (await stateRef.get()).data() || {};
  const fire = L.toFire(d.reminders, parts, state);
  if (!fire.length) return 0;
  // 先记下「今天这个时间发过了」，就算下一分钟又跑一次也不会重复发
  const mark = {};
  fire.forEach(r => { mark[r.id] = parts.ymd + '@' + r.time; });
  await stateRef.set(mark, {merge: true});
  const m = L.msgs(d.lang);
  let due = null, sent = 0;
  for (const r of fire) {
    let msg, view;
    if (r.kind === 'new') {
      if (await addedToday(userDoc.ref, now, tz)) continue;
      msg = m.newWord; view = 'add';
    } else {
      if (due === null) due = await countDue(userDoc.ref, now);
      if (r.onlyIfDue !== false && !due) continue;
      msg = due ? m.review(due) : m.reviewNone; view = 'review';
    }
    if (due === null) due = await countDue(userDoc.ref, now);
    sent += await sendToDevices(userDoc.ref, send, {title: msg.title, body: msg.body, view, badge: due, tag: 'memocab-' + (r.kind === 'new' ? 'new' : 'review')});
  }
  return sent;
}

async function tick(db, send, now) {
  const users = await db.collection('users').where('remind', '==', true).get();
  let sent = 0;
  for (const u of users.docs) {
    try { sent += await tickUser(u, send, now); } catch (e) { console.error('remind', u.id, e); }
  }
  return sent;
}

module.exports = {tick, tickUser, sendToDevices};
