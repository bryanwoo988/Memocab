/* Memocab service worker（更新方式跟 MyPoint 一样）
   - 打开 App：1.5 秒内拿得到网络上的新版就用新版，拿不到就先用存好的（离线、网慢也不会白屏）
   - 其他档案：先用存好的（快），同时在背景拿新的
   - 页面会问「你是哪一版」，跟自己不一样就知道有新版（见 index.html 的 startUpdates）
   发布新版时：把 CACHE 和 index.html 的 SW_VERSION 改成同一个新数字。 */
const CACHE = 'memocab-v41';
const ASSETS = ['./', './index.html', './manifest.json', './icon.svg', './config.js',
                './apple-touch-icon.png', './icon-192.png', './icon-512.png', './vendor/qrcode.js'];

/* 安装时直接跟服务器拿（跳过浏览器快取），新版才真的是新的 */
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, {cache: 'reload'})))).catch(() => {}));
  self.skipWaiting();
});
self.addEventListener('message', e => {
  if (e.data === 'version' && e.source) e.source.postMessage({version: CACHE});
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  const keep = key => r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(key, c)).catch(() => {}); } return r; };

  const scope = new URL(self.registration.scope);
  const isApp = u.pathname === scope.pathname || u.pathname === scope.pathname + 'index.html';
  if (req.mode === 'navigate' && !isApp) return;   /* 例如 ime-test.html：直接走网络，不要存成首页 */
  if (req.mode === 'navigate') {
    const key = new Request(new URL('./', self.registration.scope).href);
    const net = fetch(req.url, {cache: 'no-cache', credentials: 'same-origin'}).then(r => r.ok ? keep(key)(r) : Promise.reject(r));
    e.waitUntil(net.catch(() => {}));
    const late = new Promise((_, no) => setTimeout(no, 1500));
    e.respondWith(Promise.race([net, late]).catch(() => caches.match(key, {ignoreSearch: true})
      .then(hit => hit || caches.match('./index.html', {ignoreSearch: true})).then(hit => hit || net)));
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
