// sw.js - service worker of the installed app.
// Pages, scripts and styles: network first (so a new deploy shows at once), the last copy when offline or slow.
// API calls and anything else are never touched.
const CACHE = 'portal-shell-v299';
const SHELL = ['./', 'index.html', 'terms.html', 'styles.css', 'dark.css', 'tailwind.css', 'js/theme-boot.js', 'manifest.webmanifest', 'icons/icon-192.png', 'vendor/fontawesome/fontawesome.css'];
const CDN_HOSTS = ['cdnjs.cloudflare.com'];
const NETWORK_WAIT_MS = 4000;

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE)
            .then(cache => cache.addAll(SHELL).catch(() => {}))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

const fromNetwork = (request) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('slow')), NETWORK_WAIT_MS);
    fetch(request).then(res => { clearTimeout(timer); resolve(res); }, err => { clearTimeout(timer); reject(err); });
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    const sameOrigin = url.origin === self.location.origin;
    if (!sameOrigin && !CDN_HOSTS.includes(url.hostname)) return;   // the API and other sites go straight to the network

    event.respondWith((async () => {
        const cache = await caches.open(CACHE);
        try {
            const res = await fromNetwork(request);
            if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
            return res;
        } catch (err) {
            const cached = await cache.match(request, { ignoreSearch: false });
            if (cached) return cached;
            if (request.mode === 'navigate') {
                const shell = await cache.match('index.html') || await cache.match('./');
                if (shell) return shell;
            }
            throw err;
        }
    })());
});

// Web Push (worker/push.js): show the alert; a tap brings the app forward and opens the Inbox.
self.addEventListener('push', (event) => {
    let d = {};
    try { d = event.data ? event.data.json() : {}; } catch (_) { d = {}; }
    event.waitUntil(self.registration.showNotification(d.title || 'PLV Portal', { body: d.body || '', tag: d.tag || undefined, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const target = (event.notification.data && event.notification.data.url) || './';
    event.waitUntil((async () => {
        const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const c of all) { if ('focus' in c) { await c.focus(); c.postMessage({ type: 'open-inbox' }); return; } }
        await self.clients.openWindow(target);
    })());
});
