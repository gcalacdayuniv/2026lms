// js/version-check.js
// Version checking: the page compares its own version (js/version.js) with the one in the live sw.js (the cache name on the server).
// A different one means a new deploy: the screen says so and the app reloads on the new files. Checked on start, when the app comes back to
// the front, when the phone goes online again and every 5 minutes. Never reloads over unsaved work, a running exam, or a field being typed in:
// then a banner offers "Update now" and the app reloads on its own as soon as it is safe.
import { APP_VERSION } from './version.js';
import { UnsavedCenter } from './unsaved-center.js';
import { ExamSecure } from './exam-secure.js';
import { UI } from './ui-feedback.js';

const EVERY_MS = 5 * 60 * 1000;
const RETRY_MS = 10 * 1000;
const MIN_GAP_MS = 20 * 1000;
let last = 0, pending = false, timer = null, reloading = false;

// The version on the server, or '' when it cannot be read (offline: nothing to compare).
export const serverVersion = async () => {
    try {
        const res = await fetch(`sw.js?_v=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return '';
        const m = /const\s+CACHE\s*=\s*['"]([^'"]+)['"]/.exec(await res.text());
        return m ? m[1] : '';
    } catch (e) { return ''; }
};

// Safe = nothing would be lost by a reload.
export const safeToReload = () => {
    try { if (UnsavedCenter.count() > 0) return false; } catch (e) { /* ignore */ }
    try { if (ExamSecure.active) return false; } catch (e) { /* ignore */ }
    const overlay = document.getElementById('accessibleExamOverlay');
    if (overlay && !overlay.classList.contains('hidden')) return false;
    const el = document.activeElement;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== 'checkbox' && el.type !== 'radio' && !el.readOnly && el.value) return false;
    return true;
};

const banner = () => {
    let b = document.getElementById('updateBanner');
    if (b) return b;
    b = document.createElement('div');
    b.id = 'updateBanner';
    b.setAttribute('role', 'status');
    b.setAttribute('data-toast-avoid', '');
    b.className = 'fixed left-3 right-3 bottom-20 sm:left-auto sm:w-96 z-[390] bg-blue-700 text-white rounded-lg shadow-lg p-3 flex items-center gap-3';
    b.innerHTML = '<span id="updateBannerText" class="flex-1 text-sm font-bold">A new version is ready.</span><button type="button" id="updateNowBtn" class="min-h-[44px] px-4 bg-white text-blue-800 rounded-md text-sm font-black">Update now</button>';
    document.body.appendChild(b);
    return b;
};

export const reloadNow = async () => {
    if (reloading) return;
    reloading = true;
    try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) await reg.update(); } catch (e) { /* the reload still gets fresh files */ }
    location.reload();
};

const apply = () => {
    if (reloading) return;
    const b = banner();
    if (safeToReload()) {
        document.getElementById('updateBannerText').textContent = 'New version found. Updating...';
        document.getElementById('updateNowBtn').classList.add('hidden');
        setTimeout(reloadNow, 1200);
    } else {
        document.getElementById('updateBannerText').textContent = 'A new version is ready. It will update when your work is saved.';
        document.getElementById('updateNowBtn').classList.remove('hidden');
        b.classList.remove('hidden');
        clearTimeout(timer); timer = setTimeout(apply, RETRY_MS);   // updates by itself as soon as it is safe
    }
};

export const VersionCheck = {
    // Tapped on the profile page: check now and say what was found.
    manual: async () => {
        if (reloading) return;
        if (!navigator.onLine) { UI.error('You are offline. Connect to the internet to check.'); return; }
        const v = await serverVersion();
        if (!v) { UI.error('Could not check right now. Try again in a moment.'); return; }
        last = Date.now();
        if (v === APP_VERSION) { UI.success(`You have the latest version (${APP_VERSION.replace(/^portal-shell-/, '')}).`); return; }
        pending = true; apply();
    },
    check: async (force = false) => {
        if (pending || reloading || !navigator.onLine) return;
        if (!force && Date.now() - last < MIN_GAP_MS) return;
        last = Date.now();
        const v = await serverVersion();
        if (v && v !== APP_VERSION) { pending = true; apply(); }
    },
    init: () => {
        document.addEventListener('click', (e) => { if (e.target.closest('#updateNowBtn')) reloadNow(); else if (e.target.closest('#appVersionLabel')) VersionCheck.manual(); });
        document.addEventListener('visibilitychange', () => { if (!document.hidden) VersionCheck.check(); });
        window.addEventListener('online', () => VersionCheck.check(true));
        setInterval(() => VersionCheck.check(true), EVERY_MS);
        setTimeout(() => VersionCheck.check(true), 3000);
    }
};
