/* Memocab service worker（更新方式跟 MyPoint 一样）
   - 打开 App：马上用存好的那份（不等网络），同时在背景拿新的；有新版时页面几秒内会自动换好或出现「更新」
   - 其他档案：先用存好的（快），同时在背景拿新的
   - 页面会问「你是哪一版」，跟自己不一样就知道有新版（见 index.html 的 startUpdates）
   发布新版时：把 CACHE 和 index.html 的 SW_VERSION 改成同一个新数字。 */
const CACHE = 'memocab-v45';
/* Firebase 程序（750 KB）和字体很少改：放在另外的快取，换新版时不用重新下载 */
const LONG = 'memocab-long-v1';
const VENDOR = ['./vendor/firebase-app-compat.js', './vendor/firebase-auth-compat.js', './vendor/firebase-firestore-compat.js', './vendor/qrcode.js'];
const ASSETS = ['./', './index.html', './manifest.json', './icon.svg', './config.js',
                './apple-touch-icon.png', './icon-192.png', './icon-512.png'];

/* 安装时直接跟服务器拿（跳过浏览器快取），新版才真的是新的 */
self.addEventListener('install', e => {
  e.waitUntil(Promise.all([
    caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, {cache: 'reload'})))).catch(() => {}),
    /* 还没存过的 vendor 档案才下载（离线也能登录、出二维码） */
    caches.open(LONG).then(c => Promise.all(VENDOR.map(u => c.match(u).then(h => h || c.add(u))))).catch(() => {})
  ]));
  self.skipWaiting();
});
self.addEventListener('message', e => {
  if (e.data === 'version' && e.source) e.source.postMessage({version: CACHE});
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== LONG).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  /* Google 字体：有存就直接用，背景再更新 */
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(LONG).then(c => c.match(req).then(hit => {
      const net = fetch(req).then(r => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()).catch(() => {}); return r; });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    })));
    return;
  }
  if (u.origin !== self.location.origin) return;
  /* vendor/ 里的档案：有存就直接用，背景再确认有没有改 */
  if (u.pathname.includes('/vendor/')) {
    e.respondWith(caches.open(LONG).then(c => c.match(req, {ignoreSearch: true}).then(hit => {
      const net = fetch(req.url, {cache: 'no-cache'}).then(r => { if (r.ok) c.put(req, r.clone()).catch(() => {}); return r; });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    })));
    return;
  }
  const keep = key => r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(key, c)).catch(() => {}); } return r; };

  const scope = new URL(self.registration.scope);
  const isApp = u.pathname === scope.pathname || u.pathname === scope.pathname + 'index.html';
  if (req.mode === 'navigate' && !isApp) return;   /* 其它页面直接走网络，不要存成首页 */
  if (req.mode === 'navigate') {
    const key = new Request(new URL('./', self.registration.scope).href);
    const net = fetch(req.url, {cache: 'no-cache', credentials: 'same-origin'}).then(r => r.ok ? keep(key)(r) : Promise.reject(r));
    e.waitUntil(net.catch(() => {}));
    /* 打开 App：有存好的就马上显示，不等网络。新版本由页面的更新检查负责（几秒内自动换好或出现「更新」）。 */
    e.respondWith(caches.match(key, {ignoreSearch: true})
      .then(hit => hit || caches.match('./index.html', {ignoreSearch: true})).then(hit => hit || net));
    return;
  }
  /* config.js 先连网：改了设定，重开一次就生效 */
  if (u.pathname.endsWith('/config.js')) {
    e.respondWith(fetch(req.url, {cache: 'no-cache'}).then(keep(req)).catch(() => caches.match(req, {ignoreSearch: true})));
    return;
  }
  const fresh = fetch(req.url, {cache: 'no-cache', credentials: 'same-origin'}).then(keep(req));
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(caches.match(req, {ignoreSearch: true}).then(hit => hit || fresh));
});

/* ---------- 提醒通知 ----------
   云端在你设的时间送来一则推播：{title, body, view, badge, tag}
   iPhone 规定每则推播都一定要显示通知，所以这里不管内容都会显示。 */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = {body: e.data ? e.data.text() : ''}; }
  const jobs = [self.registration.showNotification(d.title || 'Memocab', {
    body: d.body || '', icon: './icon-192.png', badge: './icon-192.png',
    tag: d.tag || 'memocab', renotify: true, data: {view: d.view || 'review'}
  })];
  /* 主画面图标上的红色数字 = 该复习的数量 */
  if (typeof d.badge === 'number' && self.navigator && self.navigator.setAppBadge) {
    jobs.push((d.badge > 0 ? self.navigator.setAppBadge(d.badge) : self.navigator.clearAppBadge()).catch(() => {}));
  }
  e.waitUntil(Promise.all(jobs));
});

/* 点通知：App 开着就切过去，没开就打开，直接到「复习」（或记新词） */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const view = (e.notification.data && e.notification.data.view) || 'review';
  const url = new URL('./?view=' + view, self.registration.scope).href;
  e.waitUntil(clients.matchAll({type: 'window', includeUncontrolled: true}).then(list => {
    for (const c of list) {
      if (c.url.indexOf(self.registration.scope) === 0) {
        c.postMessage({type: 'open-view', view: view});
        return c.focus();
      }
    }
    return clients.openWindow(url);
  }));
});
