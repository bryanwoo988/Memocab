/* =====================================================================
   Memocab 复习提醒 · Cloudflare Worker（免费方案就够用）

   整个文件直接贴进 Cloudflare 的网页编辑器就能用，不需要安装任何东西。
   步骤见 README.md 的「开启复习提醒」。

   要在 Cloudflare 设定的东西：
     秘密 FIREBASE_SA   Firebase「服务账号」金钥 .json 文件的完整内容
     秘密 VAPID_KEYS    推播金钥（第一次打开这个 Worker 的网址，页面会帮你产生）
     Cron 触发          * * * * *  （每分钟检查一次）

   它做的事：
     - 每分钟：找出开启提醒的账号，时间到了就用 Web Push 发通知到开启提醒的装置
     - POST /test：App 里按「发送测试通知」，马上发一则到那台装置（要带登录凭证）
     - GET  /key ：给 App 拿推播的公开金钥
     - GET  /    ：设定检查页

   资料位置（都在 Firestore）：
     users/{uid}                {reminders:[...], remind:true/false, tz, lang}
     users/{uid}/entries/{id}   词条（App 同步上来的）
     users/{uid}/devices/{id}   {sub: PushSubscription, on:true, label}
     users/{uid}/meta/remind    {提醒id: '2026-12-05@21:00'}  今天发过了没
   ===================================================================== */

const APP_URL = 'https://bryanwoo988.github.io/Memocab/';
const ALLOWED_ORIGINS = 'https://bryanwoo988.github.io';

/* ---------------- 提醒的判断逻辑 ----------------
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

const hm = s => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); if (!m) return -1; return +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : -1; };

/* 现在该响的提醒：今天有勾、时间到了（15 分钟内）、今天这个时间还没发过 */
function toFire(reminders, parts, state) {
  return (Array.isArray(reminders) ? reminders : []).filter(r => {
    if (!r || !r.on || !r.id) return false;
    const t = hm(r.time);
    if (t < 0) return false;
    const days = Array.isArray(r.days) && r.days.length ? r.days : [0, 1, 2, 3, 4, 5, 6];
    if (days.indexOf(parts.dow) < 0) return false;
    if (t > parts.min || parts.min - t >= LATE_MIN) return false;
    return !state || state[r.id] !== parts.ymd + '@' + r.time;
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

/* ---------------- 小工具 ---------------- */
const te = new TextEncoder(), td = new TextDecoder();
function b64u(bytes) {
  const b = new Uint8Array(bytes); let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64u(str) {   // 一般 base64 和 base64url 都吃
  let s = String(str).replace(/-/g, '+').replace(/_/g, '/').replace(/\s+/g, '');
  s += '='.repeat((4 - s.length % 4) % 4);
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
}
const jsonB64 = o => b64u(te.encode(JSON.stringify(o)));

/* ---------------- 设定 ---------------- */
function readSA(env) {
  try {
    const s = typeof env.FIREBASE_SA === 'string' ? JSON.parse(env.FIREBASE_SA) : env.FIREBASE_SA;
    if (s && s.project_id && s.client_email && s.private_key) return s;
  } catch (e) {}
  return null;
}
function readVapid(env) {
  try {
    const k = typeof env.VAPID_KEYS === 'string' ? JSON.parse(env.VAPID_KEYS) : env.VAPID_KEYS;
    if (k && unb64u(k.publicKey).length === 65 && unb64u(k.privateKey).length === 32) return k;
  } catch (e) {}
  return null;
}
async function newVapidKeys() {
  const kp = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const raw = await crypto.subtle.exportKey('raw', kp.publicKey);
  return {publicKey: b64u(raw), privateKey: jwk.d};
}

/* ---------------- Web Push（VAPID 签名 + RFC 8291 加密） ---------------- */
let vapidCache = null;
async function vapidKey(k) {
  if (vapidCache && vapidCache.pub === k.publicKey) return vapidCache.key;
  const p = unb64u(k.publicKey);
  const key = await crypto.subtle.importKey('jwk',
    {kty: 'EC', crv: 'P-256', d: k.privateKey, x: b64u(p.slice(1, 33)), y: b64u(p.slice(33, 65)), ext: true},
    {name: 'ECDSA', namedCurve: 'P-256'}, false, ['sign']);
  vapidCache = {pub: k.publicKey, key};
  return key;
}
async function vapidHeader(endpoint, k, subject) {
  const unsigned = jsonB64({typ: 'JWT', alg: 'ES256'}) + '.' +
    jsonB64({aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject});
  const sig = await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, await vapidKey(k), te.encode(unsigned));
  return 'vapid t=' + unsigned + '.' + b64u(sig) + ', k=' + k.publicKey;
}
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}
async function encryptPayload(sub, text) {
  const uaPub = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const eph = await crypto.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, {name: 'ECDH', namedCurve: 'P-256'}, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({name: 'ECDH', public: uaKey}, eph.privateKey, 256));
  const ikm = await hmac(await hmac(auth, shared), concat(te.encode('WebPush: info\0'), uaPub, asPub, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(te.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(te.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv: nonce}, aes, concat(te.encode(text), new Uint8Array([2]))));
  return concat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([asPub.length]), asPub, ct);   // record size 4096
}
async function sendPush(env, sub, payload) {
  const k = readVapid(env);
  if (!k) throw new Error('VAPID_KEYS is not set');
  const r = await fetch(sub.endpoint, {method: 'POST', body: await encryptPayload(sub, JSON.stringify(payload)), headers: {
    'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '3600', Urgency: 'high',
    Authorization: await vapidHeader(sub.endpoint, k, env.APP_URL || APP_URL)}});
  if (!r.ok) {
    const e = new Error('push ' + r.status + ' ' + (await r.text().catch(() => '')).slice(0, 200));
    e.statusCode = r.status;
    throw e;
  }
}

/* ---------------- Google 登录凭证（服务账号）+ Firestore REST ---------------- */
let tokenCache = null;
async function googleToken(env, sa) {
  if (env.FIRESTORE_EMULATOR_HOST) return 'owner';
  if (tokenCache && tokenCache.who === sa.client_email && tokenCache.exp > Date.now() + 120000) return tokenCache.token;
  const der = unb64u(sa.private_key.replace(/-----[^-]+-----/g, ''));
  const key = await crypto.subtle.importKey('pkcs8', der, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const unsigned = jsonB64({alg: 'RS256', typ: 'JWT'}) + '.' + jsonB64({iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600});
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, te.encode(unsigned));
  const r = await fetch('https://oauth2.googleapis.com/token', {method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + unsigned + '.' + b64u(sig)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('Google sign-in failed: ' + (j.error_description || j.error || r.status));
  tokenCache = {who: sa.client_email, token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000};
  return j.access_token;
}

function decV(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) return decF(v.mapValue.fields);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decV);
  return null;
}
const decF = f => { const o = {}; for (const k in f || {}) o[k] = decV(f[k]); return o; };
function encV(v) {
  if (v === null || v === undefined) return {nullValue: null};
  if (typeof v === 'string') return {stringValue: v};
  if (typeof v === 'boolean') return {booleanValue: v};
  if (typeof v === 'number') return Number.isInteger(v) ? {integerValue: String(v)} : {doubleValue: v};
  if (Array.isArray(v)) return {arrayValue: {values: v.map(encV)}};
  const f = {}; for (const k in v) f[k] = encV(v[k]);
  return {mapValue: {fields: f}};
}
const fieldPath = k => /^[A-Za-z_][A-Za-z_0-9]*$/.test(k) ? k : '`' + k.replace(/[`\\]/g, '\\$&') + '`';
const where = (field, op, value) => ({fieldFilter: {field: {fieldPath: field}, op, value: encV(value)}});
const relPath = name => name.slice(name.indexOf('/documents/') + 10);   // projects/p/databases/(default)/documents/users/x -> /users/x

function firestore(env, sa) {
  const pid = sa.project_id;
  const base = (env.FIRESTORE_EMULATOR_HOST ? 'http://' + env.FIRESTORE_EMULATOR_HOST : 'https://firestore.googleapis.com') +
    '/v1/projects/' + pid + '/databases/(default)/documents';
  async function call(method, path, body) {
    const r = await fetch(base + path, {method, body: body ? JSON.stringify(body) : undefined,
      headers: {Authorization: 'Bearer ' + await googleToken(env, sa), 'Content-Type': 'application/json'}});
    if (r.status === 404 && method === 'GET') return null;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('Firestore ' + method + ' ' + path + ' → ' + r.status + ' ' + (j.error && j.error.message || ''));
    return j;
  }
  return {
    pid,
    async get(path) { const j = await call('GET', path); return j && {path: relPath(j.name), data: decF(j.fields)}; },
    /* parent '' = 最上层；'/users/abc' = 那个人底下 */
    async query(parent, collection, filters, opts) {
      const sq = {from: [{collectionId: collection}]};
      if (filters.length === 1) sq.where = filters[0];
      else if (filters.length) sq.where = {compositeFilter: {op: 'AND', filters}};
      if (opts && opts.limit) sq.limit = opts.limit;
      if (opts && opts.select) sq.select = {fields: opts.select.map(f => ({fieldPath: f}))};
      const rows = await call('POST', parent + ':runQuery', {structuredQuery: sq});
      return rows.filter(x => x.document).map(x => ({path: relPath(x.document.name), data: decF(x.document.fields)}));
    },
    patch(path, obj) {   // 只改这几个字段（合并，不会盖掉其他字段）
      const mask = Object.keys(obj).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(fieldPath(k))).join('&');
      const fields = {}; for (const k in obj) fields[k] = encV(obj[k]);
      return call('PATCH', path + '?' + mask, {fields});
    },
    del(path) { return call('DELETE', path); }
  };
}

/* ---------------- 提醒的执行部分 ---------------- */

/* 发到这个人开着提醒的装置；装置已经失效（删了 App、关了通知）就顺手清掉 */
async function sendToDevices(env, db, userPath, payload, onlyDevice) {
  let devs;
  if (onlyDevice) { const d = await db.get(userPath + '/devices/' + encodeURIComponent(onlyDevice)); devs = d ? [d] : []; }
  else devs = await db.query(userPath, 'devices', [where('on', 'EQUAL', true)]);
  let sent = 0;
  for (const d of devs) {
    const sub = d.data.sub;
    if (!sub || !sub.endpoint || !sub.keys) continue;
    try { await sendPush(env, sub, payload); sent++; }
    catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await db.del(d.path).catch(() => {});
      else console.warn('push failed', userPath, d.path, e.message);
    }
  }
  return sent;
}

async function countDue(db, userPath, now) {
  const rows = await db.query(userPath, 'entries', [where('due', 'LESS_THAN_OR_EQUAL', now.toISOString())],
    {select: ['text', 'archived', 'deleted', 'purged']});
  return rows.filter(x => isLive(x.data) && !x.data.archived).length;
}
async function addedToday(db, userPath, now, tz) {
  const rows = await db.query(userPath, 'entries', [where('created', 'GREATER_THAN_OR_EQUAL', startOfDayIso(now, tz))],
    {select: ['text', 'deleted', 'purged'], limit: 50});
  return rows.some(x => isLive(x.data));
}

async function tickUser(env, db, user, now) {
  const d = user.data, tz = validTz(d.tz), parts = localParts(now, tz);
  if (!toFire(d.reminders, parts, null).length) return 0;   // 没有到时间的，就连「今天发过没」都不用读
  const statePath = user.path + '/meta/remind';
  const st = await db.get(statePath);
  const fire = toFire(d.reminders, parts, st ? st.data : {});
  if (!fire.length) return 0;
  // 先记下「今天这个时间发过了」，就算下一分钟又跑一次也不会重复发
  const mark = {};
  fire.forEach(r => { mark[r.id] = parts.ymd + '@' + r.time; });
  await db.patch(statePath, mark);
  const m = msgs(d.lang);
  let due = null, sent = 0;
  for (const r of fire) {
    let msg, view;
    if (r.kind === 'new') {
      if (await addedToday(db, user.path, now, tz)) continue;
      msg = m.newWord; view = 'add';
    } else {
      if (due === null) due = await countDue(db, user.path, now);
      if (r.onlyIfDue !== false && !due) continue;
      msg = due ? m.review(due) : m.reviewNone; view = 'review';
    }
    if (due === null) due = await countDue(db, user.path, now);
    sent += await sendToDevices(env, db, user.path, {title: msg.title, body: msg.body, view, badge: due,
      tag: 'memocab-' + (r.kind === 'new' ? 'new' : 'review')});
  }
  return sent;
}

async function tick(env, now) {
  const sa = readSA(env);
  if (!sa || !readVapid(env)) { console.warn('Memocab: FIREBASE_SA or VAPID_KEYS is missing — open the worker URL to check'); return 0; }
  const db = firestore(env, sa);
  const users = await db.query('', 'users', [where('remind', 'EQUAL', true)], {select: ['reminders', 'tz', 'lang']});
  let sent = 0;
  for (const u of users) {
    try { sent += await tickUser(env, db, u, now); } catch (e) { console.error('remind', u.path, e.message); }
  }
  return sent;
}

/* ---------------- 验证 App 送来的 Firebase 登录凭证 ---------------- */
let jwksCache = null;
async function googleKeys() {
  if (jwksCache && jwksCache.exp > Date.now()) return jwksCache.keys;
  const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  const j = await r.json();
  jwksCache = {keys: j.keys || [], exp: Date.now() + 3600000};
  return jwksCache.keys;
}
async function verifyIdToken(env, token, pid) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('bad token');
  const header = JSON.parse(td.decode(unb64u(parts[0]))), claims = JSON.parse(td.decode(unb64u(parts[1])));
  const emulator = env.FIRESTORE_EMULATOR_HOST && env.EMULATOR_AUTH === '1';   // 只有本机测试才会跳过签名检查
  if (!emulator) {
    if (header.alg !== 'RS256') throw new Error('bad token');
    const jwk = (await googleKeys()).find(k => k.kid === header.kid);
    if (!jwk) throw new Error('bad token');
    const key = await crypto.subtle.importKey('jwk', jwk, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
    const okSig = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64u(parts[2]), te.encode(parts[0] + '.' + parts[1]));
    if (!okSig) throw new Error('bad token');
  }
  const now = Math.floor(Date.now() / 1000);
  if (claims.aud !== pid || claims.iss !== 'https://securetoken.google.com/' + pid || !claims.sub ||
      !(claims.exp > now) || claims.iat > now + 300) throw new Error('bad token');
  return claims.sub;
}

/* ---------------- 网址 ---------------- */
function cors(env, req) {
  const origin = req.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || ALLOWED_ORIGINS).split(',').map(s => s.trim());
  return allowed.indexOf(origin) >= 0 ? {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin'} : {Vary: 'Origin'};
}
const json = (obj, status, h) => new Response(JSON.stringify(obj), {status: status || 200,
  headers: Object.assign({'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'}, h || {})});
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

async function setupPage(env, url) {
  const sa = readSA(env), vk = readVapid(env);
  const row = (good, title, detail) => '<div class="row"><b class="' + (good ? 'ok' : 'no') + '">' + (good ? '✓' : '✗') + '</b><div><h3>' +
    title + '</h3>' + detail + '</div></div>';
  let html = '';
  html += row(!!sa, 'FIREBASE_SA（Firebase 服务账号金钥）', sa
    ? '<p>已设定，Firebase 项目：<code>' + esc(sa.project_id) + '</code></p>'
    : '<p>' + (env.FIREBASE_SA ? '有设定，但内容不对：要贴上下载的 .json 文件的<b>完整内容</b>（从 { 到 }）。' : '还没设定。') + '</p>');
  if (vk) html += row(true, 'VAPID_KEYS（推播金钥）', '<p>已设定。</p>');
  else {
    const k = await newVapidKeys();
    html += row(false, 'VAPID_KEYS（推播金钥）', (env.VAPID_KEYS ? '<p>有设定，但内容不对。</p>' : '') +
      '<p>这是刚刚帮你产生的一组新金钥（只显示在这里，没有存在任何地方）。把下面这一整行复制，新增一个<b>秘密（Secret）</b>，名称填 <code>VAPID_KEYS</code>，值贴上它：</p>' +
      '<textarea readonly rows="3" onclick="this.select()">' + esc(JSON.stringify(k)) + '</textarea>' +
      '<p class="dim">每次重新整理这页都会产生不同的一组，用哪一组都可以，只要贴进去之后不再换就好。</p>');
  }
  if (sa && vk) {
    let detail;
    if (url.searchParams.get('check') === '1') {
      try {
        const db = firestore(env, sa);
        const n = (await db.query('', 'users', [where('remind', 'EQUAL', true)], {select: ['tz']})).length;
        detail = '<p>连接 Firestore 成功。开启提醒的账号：<b>' + n + '</b> 个。</p>';
        html += row(true, '连接测试', detail);
      } catch (e) { html += row(false, '连接测试', '<p>失败：<code>' + esc(e.message) + '</code></p>'); }
    } else html += row(true, '连接测试', '<p><a href="?check=1">按这里测试能不能读到 Firestore</a></p>');
  }
  const ready = sa && vk;
  return new Response('<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Memocab 提醒服务</title><style>body{font:16px/1.6 -apple-system,system-ui,sans-serif;max-width:640px;margin:32px auto;padding:0 18px;color:#152A33;background:#F6F4EE}' +
    'h1{font-size:22px}h3{margin:0 0 2px;font-size:16px}.row{display:flex;gap:12px;background:#fff;border-radius:14px;padding:14px 16px;margin:12px 0}' +
    '.row b{font-size:20px;width:22px}.ok{color:#2E8B57}.no{color:#C0392B}p{margin:4px 0}code{background:#EEF1F2;padding:1px 5px;border-radius:5px;word-break:break-all}' +
    'textarea{width:100%;box-sizing:border-box;font:13px ui-monospace,monospace;padding:8px;border-radius:8px;border:1px solid #ccd}.dim{color:#6b7a80;font-size:14px}</style></head><body>' +
    '<h1>🔔 Memocab 提醒服务</h1>' + html +
    (ready ? '<div class="row"><b class="ok">→</b><div><h3>最后一步</h3><p>把这一行放进 Memocab 的 <code>config.js</code>：</p><textarea readonly rows="2" onclick="this.select()">window.REMIND_URL = "' +
      esc(url.origin) + '";</textarea><p class="dim">另外记得在 Cloudflare 加上 Cron 触发：<code>* * * * *</code>（每分钟）。</p></div></div>' : '') +
    '</body></html>', {headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}});
}

async function handleTest(env, req, h) {
  const sa = readSA(env);
  if (!sa || !readVapid(env)) return json({error: 'reminder service is not set up'}, 503, h);
  const auth = req.headers.get('Authorization') || '';
  let uid;
  try { uid = await verifyIdToken(env, auth.replace(/^Bearer\s+/i, ''), sa.project_id); }
  catch (e) { return json({error: 'not signed in'}, 401, h); }
  const body = await req.json().catch(() => ({}));
  const device = typeof body.device === 'string' && /^[\w-]{1,64}$/.test(body.device) ? body.device : null;
  const m = msgs(body.lang).test;
  const db = firestore(env, sa);
  const sent = await sendToDevices(env, db, '/users/' + encodeURIComponent(uid),
    {title: m.title, body: m.body, view: 'review', tag: 'memocab-test'}, device);
  return json({sent}, 200, h);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), h = cors(env, req);
    try {
      if (req.method === 'OPTIONS') return new Response(null, {status: 204, headers: h});
      if (req.method === 'GET' && url.pathname === '/key') {
        const k = readVapid(env);
        return k ? json({publicKey: k.publicKey}, 200, h) : json({error: 'VAPID_KEYS is not set'}, 503, h);
      }
      if (req.method === 'POST' && url.pathname === '/test') return await handleTest(env, req, h);
      if (req.method === 'GET' && url.pathname === '/') return await setupPage(env, url);
      return json({error: 'not found'}, 404, h);
    } catch (e) {
      console.error(e);
      return json({error: e.message}, 500, h);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(tick(env, new Date(event.scheduledTime || Date.now())).then(n => { if (n) console.log('sent', n); }));
  }
};
