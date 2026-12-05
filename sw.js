/* Memocab service worker
   HTML 走「先连网、失败才用快取」，所以推上 GitHub 之后重开一次就是新版；
   图示之类不会变的档案走「先快取」，开启速度快，离线也能用。 */
const CACHE = 'memocab-v34';
const ASSETS = ['./', './index.html', './manifest.json', './icon.svg', './config.js',
                './apple-touch-icon.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(ASSETS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isDocument(req) {
  return req.mode === 'navigate' ||
         (req.headers.get('accept') || '').includes('text/html');
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;

  /* config.js 也走「先连网」：改了 Firebase 设置之后，重开一次就生效 */
  if (new URL(req.url).pathname.endsWith('/config.js')) {
    e.respondWith(
      fetch(req)
        .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); return res; })
        .catch(() => caches.match(req))
    );
    return;
  }

  if (isDocument(req)) {
    e.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put('./index.html', copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('./index.html').then(hit => hit || caches.match('./')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(hit =>
      hit || fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        return res;
      })
    )
  );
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
