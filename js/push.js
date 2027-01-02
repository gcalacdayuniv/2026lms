// Notifications (Web Push) on this device. Needs VAPID keys on the Worker (worker/push.js); without them the switch never shows.
// Push.status() -> 'on' | 'off' | 'denied' | 'ios-install' | 'none'; Push.enable() / Push.disable(); Push.row() paints the small row in the Inbox.
import { apiFetch, apiPost } from './globals.js';
import { UI } from './ui-feedback.js';

const unb64u = (str) => { const s = str.replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(s + '='.repeat((4 - s.length % 4) % 4)); return Uint8Array.from(bin, c => c.charCodeAt(0)); };
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
let serverKey;

const key = async () => {
    if (serverKey === undefined) { try { const d = await apiFetch('/api/push-key'); serverKey = d.enabled ? d.key : ''; } catch (_) { return ''; } }
    return serverKey;
};

export const Push = {
    status: async () => {
        if (!(await key())) return 'none';
        if (!supported()) return isIos() && !standalone() ? 'ios-install' : 'none';
        if (Notification.permission === 'denied') return 'denied';
        try {
            const reg = await navigator.serviceWorker.ready;
            return (await reg.pushManager.getSubscription()) && Notification.permission === 'granted' ? 'on' : 'off';
        } catch (_) { return 'none'; }
    },
    enable: async () => {
        try {
            if ((await Notification.requestPermission()) !== 'granted') { UI.error('Notifications are blocked. Allow them for this site in your browser settings.'); return false; }
            const reg = await navigator.serviceWorker.ready;
            const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(await key()) });
            await apiPost('/api/push-subscribe', sub.toJSON());
            UI.success('Notifications are on for this device.');
            return true;
        } catch (e) { UI.error(e.message || 'Could not turn on notifications.'); return false; }
    },
    disable: async () => {
        try {
            const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
            if (sub) { await apiPost('/api/push-unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
            UI.success('Notifications are off for this device.');
        } catch (e) { UI.error(e.message || 'Could not turn off notifications.'); }
    },
    // the row at the top of the Inbox list; `el` is its container, `again` repaints after a change
    row: async (el) => {
        const st = await Push.status();
        if (!el) return;
        const btn = (id, label) => `<button type="button" id="${id}" class="min-h-[44px] px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold shrink-0">${label}</button>`;
        el.innerHTML = st === 'off' ? `<div class="flex items-center gap-3 mb-3 p-3 rounded-lg bg-blue-50 border border-blue-100"><i class="fa-solid fa-bell text-blue-700" aria-hidden="true"></i><p class="flex-1 text-sm text-gray-800">Get an alert on this device when someone writes to you.</p>${btn('pushOn', 'Turn on')}</div>`
            : st === 'on' ? '<p class="text-xs text-gray-600 mb-2 px-1">Notifications are on for this device. <button type="button" id="pushOff" class="underline font-bold min-h-[44px] px-1">Turn off</button></p>'
            : st === 'denied' ? '<p class="text-xs text-gray-600 mb-2 px-1">Notifications are blocked for this site. Allow them in your browser settings to get alerts.</p>'
            : st === 'ios-install' ? '<p class="text-xs text-gray-700 mb-3 p-3 rounded-lg bg-blue-50 border border-blue-100">To get alerts on iPhone: tap Share, choose Add to Home Screen, then open the app from your Home Screen and turn notifications on here.</p>'
            : '';
        el.querySelector('#pushOn')?.addEventListener('click', async (e) => { e.target.disabled = true; await Push.enable(); Push.row(el); });
        el.querySelector('#pushOff')?.addEventListener('click', async (e) => { e.target.disabled = true; await Push.disable(); Push.row(el); });
    }
};

// a tap on a notification while the app is open: the service worker asks us to open the Inbox
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type === 'open-inbox') document.getElementById('inboxBtn')?.click(); });
