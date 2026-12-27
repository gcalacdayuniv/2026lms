// js/ui-feedback.js
// Non-blocking toasts and a promise-based confirm modal (replaces alert()/confirm()).

import { fieldError } from './form-ux.js';

const ICONS = {
    success: 'fa-circle-check',
    error: 'fa-circle-xmark',
    warning: 'fa-triangle-exclamation',
    info: 'fa-circle-info'
};

const COLORS = {
    success: 'bg-green-700',
    error: 'bg-red-600',
    warning: 'bg-orange-700',
    info: 'bg-blue-600'
};

const MAX_TOASTS = 3;   // newest in front, older ones behind; a 4th pushes the oldest out


// ---- Shared overlay: a dialog above the page with a dimmed backdrop. Backdrop tap, Escape (the top-most overlay only), and any
// element with data-overlay-close close it; focus goes in and returns to the button that opened it.
//   const o = UI.overlay({ id, label, html, z, panelClass, backdropClass, padClass (default p-4; 'p-0 sm:p-4' for full-screen on phones), alignClass (default items-center; 'items-end sm:items-center' for a bottom sheet), onClose });   o.el, o.panel, o.close()
const overlayStack = [];
const onOverlayKey = (e) => {
    while (overlayStack.length && !overlayStack[overlayStack.length - 1].el.isConnected) overlayStack.pop();   // one removed by other code
    if (e.key !== 'Escape' || !overlayStack.length) return;
    e.stopPropagation();
    overlayStack[overlayStack.length - 1].close();
};
window.addEventListener('keydown', onOverlayKey, true);

const overlay = ({ id, label = 'Dialog', html = '', z = 150, panelClass = 'bg-white sm:max-w-xl rounded-none sm:rounded-lg shadow-xl p-4', backdropClass = 'bg-gray-900 bg-opacity-60', padClass = 'p-4', alignClass = 'items-center', onClose = null } = {}) => {
    if (id) document.getElementById(id)?.remove();
    const root = document.createElement('div');
    if (id) root.id = id;
    root.className = `fixed inset-0 flex ${alignClass} justify-center fade-in ${padClass}`;
    root.style.zIndex = String(z);
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', label);
    root.innerHTML = `<div data-overlay-bg class="absolute inset-0 ${backdropClass}"></div><div data-overlay-panel class="relative z-10 w-full ${panelClass}">${html}</div>`;
    const opener = document.activeElement;
    const api = {
        el: root,
        panel: root.querySelector('[data-overlay-panel]'),
        close: () => {
            const i = overlayStack.indexOf(api);
            if (i >= 0) overlayStack.splice(i, 1);
            if (!root.isConnected) return;
            root.remove();
            if (opener && opener.focus && document.contains(opener)) opener.focus();
            if (onClose) onClose();
        }
    };
    root.querySelector('[data-overlay-bg]').addEventListener('click', api.close);
    root.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-overlay-close]')) api.close(); });
    overlayStack.push(api);
    document.body.appendChild(root);
    const first = api.panel.querySelector('textarea, input:not([type="hidden"]), select, button');
    if (first) first.focus();
    return api;
};

// ---- Toasts -----------------------------------------------------------------------------------------------------------
// Rules (README "Toasts"): stays 4 s + 1 s per word (10 s per 10 words) unless the caller asks for longer; the timer pauses while a
// mouse is over the toast, while focus is inside it, and while the tab is hidden; bottom of the screen on phones, bottom right on
// wide / landscape screens; at most 3, newest in front; the same message again adds a count instead of a new toast; announced politely
// (screen-reader live region) with a short sound and a short vibration (UI.toastFeedback(false) mutes both); Undo / Redo live in the
// toast. An error that BLOCKS the person (a field they must fix) is not a toast: show it next to the field (js/form-ux.js, UI.fieldError).
const FEEDBACK_KEY = 'toastFeedback';
const feedbackOn = () => { try { return localStorage.getItem(FEEDBACK_KEY) !== 'off'; } catch (e) { return true; } };
const PITCH = { success: 659, info: 523, warning: 392, error: 330 };
let audioCtx = null;
const feedback = (type) => {
    if (!feedbackOn() || document.visibilityState === 'hidden') return;
    if (!(navigator.userActivation && navigator.userActivation.hasBeenActive)) return;   // browsers refuse sound and vibration before a tap
    try { if (navigator.vibrate) navigator.vibrate(type === 'error' ? [30, 40, 30] : 25); } catch (e) { /* not supported */ }
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        audioCtx = audioCtx || new AC();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        const t = audioCtx.currentTime, o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = PITCH[type] || PITCH.info;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t + 0.18);
    } catch (e) { /* no sound */ }
};

// 4 s + 10 s per 10 words (1 s per word, so it grows smoothly).
export const toastDuration = (message) => 4000 + String(message ?? '').trim().split(/\s+/).filter(Boolean).length * 1000;

const stack = [];            // oldest -> newest
let expanded = false;        // pointer or focus inside the stack: spread the toasts out so each can be read and tapped

const announce = (text) => {
    const live = UI.getHost().querySelector('#toastLive');
    if (!live) return;
    live.textContent = '';
    setTimeout(() => { live.textContent = text; }, 40);
};

const layout = () => {
    const host = UI.host;
    if (!host) return;
    let off = 0;
    for (let k = stack.length - 1, i = 0; k >= 0; k--, i++) {
        const t = stack[k];
        const h = t.el.offsetHeight;
        t.el.style.setProperty('--off', `${expanded ? off : i * 10}px`);
        t.el.style.setProperty('--sc', expanded ? '1' : String(1 - i * 0.05));
        t.el.style.setProperty('--op', expanded ? '1' : String(Math.max(0.35, 1 - i * 0.3)));
        t.el.style.setProperty('--z', String(100 - i));
        t.el.toggleAttribute('data-behind', !expanded && i > 0);
        off += h + 8;
    }
    // Stay above the fixed bars at the bottom (class tab bar, round buttons, the offline pill) so a toast never hides them.
    const hr = host.getBoundingClientRect();
    let lift = 0;
    document.querySelectorAll('#classTabBar, #dashTabBar, .class-tabbar, [data-toast-avoid]').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom < innerHeight * 0.5 || r.right <= hr.left || r.left >= hr.right) return;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none' || (cs.position !== 'fixed' && cs.position !== 'sticky')) return;
        lift = Math.max(lift, innerHeight - r.top + 8 - 16);
    });
    host.style.setProperty('--toast-lift', `${Math.max(0, Math.round(lift))}px`);
};

const setExpanded = (v) => { if (expanded !== v) { expanded = v; layout(); } };

const sync = (t) => {   // start / pause the timer from the pause reasons
    clearTimeout(t.timer);
    if (!t.duration) return;                        // 0 = stays until tapped
    const now = Date.now();
    if (t.started) { t.remaining -= now - t.started; t.started = 0; }
    if (t.pauses.size) return;
    t.started = now;
    t.timer = setTimeout(() => t.close('expired'), Math.max(0, t.remaining));
};

const render = (t) => {
    t.textEl.textContent = t.message;
    t.badge.textContent = t.count > 1 ? `×${t.count}` : '';
    t.badge.hidden = t.count <= 1;
    t.actionHost.textContent = '';
    if (t.action && t.action.label) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'ml-2 px-2.5 min-h-[44px] sm:min-h-[32px] rounded bg-white bg-opacity-25 hover:bg-opacity-40 text-xs font-black uppercase tracking-wide';
        btn.textContent = t.action.label;
        btn.addEventListener('click', (ev) => { ev.stopPropagation(); const a = t.action; if (!a.keep) t.close('action'); if (a.onClick) a.onClick(); });
        t.actionHost.appendChild(btn);
    }
    t.el.className = `ux-toast pointer-events-auto flex items-center gap-3 text-white px-4 py-3 rounded-lg shadow-lg cursor-pointer ${COLORS[t.type] || COLORS.info}`;
};

const makeToast = (message, type, duration, action, opts = {}) => {
    const el = document.createElement('div');
    el.setAttribute('data-toast', type);
    const icon = document.createElement('i');
    icon.className = `fa-solid ${ICONS[type] || ICONS.info}`;
    icon.setAttribute('aria-hidden', 'true');
    const textEl = document.createElement('div');
    textEl.className = 'text-sm font-bold flex-1 break-words';
    const badge = document.createElement('span');
    badge.className = 'ux-toast-count text-xs font-black rounded-full bg-white bg-opacity-25 px-2 py-0.5';
    const actionHost = document.createElement('span');
    el.append(icon, textEl, badge, actionHost);
    const t = {
        el, textEl, badge, actionHost, type, message: String(message ?? ''), action, count: 1, onClose: opts.onClose || null,
        duration, base: duration, remaining: duration, started: 0, timer: null, pauses: new Set(), closed: false,
        key: `${type}|${String(message ?? '')}|${action && action.label ? action.label : ''}`
    };
    t.close = (reason = 'dismissed') => {
        if (t.closed) return;
        t.closed = true;
        clearTimeout(t.timer);
        const i = stack.indexOf(t);
        if (i >= 0) stack.splice(i, 1);
        el.classList.add('ux-toast-out');
        setTimeout(() => el.remove(), 200);
        if (!stack.length) expanded = false;
        layout();
        if (t.onClose) { try { t.onClose(reason); } catch (e) { /* caller's problem */ } }
    };
    // Mouse / pen hover and keyboard focus pause the timer (a finger tap dismisses, so touch is ignored).
    el.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') { t.pauses.add('hover'); sync(t); } });
    el.addEventListener('pointerleave', () => { t.pauses.delete('hover'); sync(t); });
    el.addEventListener('focusin', () => { t.pauses.add('focus'); sync(t); });
    el.addEventListener('focusout', () => { t.pauses.delete('focus'); sync(t); });
    el.addEventListener('click', () => t.close('dismissed'));
    t.render = () => render(t);
    render(t);
    return t;
};

// A hidden tab pauses every toast; coming back resumes them.
document.addEventListener('visibilitychange', () => {
    stack.forEach((t) => { if (document.visibilityState === 'hidden') t.pauses.add('tab'); else t.pauses.delete('tab'); sync(t); });
});
window.addEventListener('resize', () => { if (stack.length) layout(); });

const deferredJobs = new Set();   // deletes waiting out their Undo window (UI.deferred)
export const UI = {
    host: null,

    getHost: () => {
        if (UI.host && document.body.contains(UI.host)) return UI.host;
        const host = document.createElement('div');
        host.id = 'toastHost';   // positioned by styles.css (bottom on phones, bottom right when wide)
        host.setAttribute('role', 'region');
        host.setAttribute('aria-label', 'Notifications');
        host.innerHTML = '<div id="toastLive" class="ux-sr" role="status" aria-live="polite" aria-atomic="true"></div>';
        host.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') setExpanded(true); });
        host.addEventListener('pointerleave', () => { if (!host.contains(document.activeElement)) setExpanded(false); });
        host.addEventListener('focusin', () => setExpanded(true));
        host.addEventListener('focusout', () => setTimeout(() => { if (!host.contains(document.activeElement) && !host.matches(':hover')) setExpanded(false); }, 0));
        document.body.appendChild(host);
        UI.host = host;
        return host;
    },

    // UI.toast(message, type, minimumMs, action, { onClose(reason) })   reason: 'expired' | 'dismissed' | 'action' | 'evicted'
    //   minimumMs: the toast stays at least 4 s + 1 s per word anyway; pass more to keep it longer, 0 to keep it until tapped.
    //   action: { label, onClick, keep? }  one button (Undo, Redo ...). Returns a function that closes the toast;
    //   .update({ message, type, action }) changes it in place (Undo -> Redo) and starts its timer again.
    toast: (message, type = 'info', duration, action = null, opts = {}) => {
        const host = UI.getHost();
        const text = String(message ?? '');
        // A full-screen plan (the Seat floor plan) marks itself data-quiet-toasts: plain news (success / info, no button) is only announced
        // to screen readers there, because a card would cover the seats. Errors, warnings and Undo toasts still show.
        if (!action && (type === 'success' || type === 'info') && [...document.querySelectorAll('[data-quiet-toasts]')].some(e => e.getClientRects().length)) {   // only while it is on screen
            announce(text);
            const quiet = () => {}; quiet.update = () => {};
            return quiet;
        }
        const wanted = duration === 0 ? 0 : Math.max(toastDuration(text), Number(duration) || 0);
        const key = `${type}|${text}|${action && action.label ? action.label : ''}`;
        const same = stack.find(x => x.key === key && !x.closed);
        if (same && !opts.onClose) {   // the same message again: count it, bring it to the front, start its timer over
            same.count += 1;
            same.remaining = same.duration;
            stack.splice(stack.indexOf(same), 1); stack.push(same);
            host.appendChild(same.el);
            same.render(); sync(same); layout();
            announce(`${text} (${same.count} times)`);
            feedback(type);
            return same.close;
        }
        while (stack.length >= MAX_TOASTS) stack[0].close('evicted');
        const t = makeToast(text, type, wanted, action, opts);
        stack.push(t);
        host.appendChild(t.el);
        if (document.visibilityState === 'hidden') t.pauses.add('tab');
        sync(t); layout();
        announce(text);
        feedback(type);
        const closer = (reason) => t.close(typeof reason === 'string' ? reason : 'dismissed');
        closer.update = (patch = {}) => {
            if (t.closed) return;
            if (patch.message != null) t.message = String(patch.message);
            if (patch.type) t.type = patch.type;
            if ('action' in patch) t.action = patch.action;
            t.key = `${t.type}|${t.message}|${t.action && t.action.label ? t.action.label : ''}`;
            t.count = 1; t.remaining = t.duration;
            t.render(); sync(t); layout(); announce(t.message);
        };
        t.close.update = closer.update;
        return closer;
    },

    // A toast with an Undo button. With onRedo, tapping Undo runs onUndo and the same toast turns into "Undone ... [Redo]";
    // Redo runs onRedo and it turns back, so the person can flip between the two. (4th argument: { undone, redone } messages.)
    undo: (message, onUndo, duration = 7000, onRedo = null, words = {}) => {
        if (!onRedo) return UI.toast(message, 'success', duration, { label: 'Undo', onClick: onUndo });
        let t = null;
        const undoAct = { label: 'Undo', keep: true, onClick: async () => { await onUndo(); t.update({ message: words.undone || 'Undone.', action: redoAct }); } };
        const redoAct = { label: 'Redo', keep: true, onClick: async () => { await onRedo(); t.update({ message, action: undoAct }); } };
        t = UI.toast(message, 'success', duration, undoAct);
        return t;
    },

    // Delete with a chance to change your mind. The caller has ALREADY hidden the thing on screen; nothing is sent to the server
    // until the Undo window ends. Undo -> restore() puts it back on screen and nothing is sent. Window over (the toast timer ran
    // out, it was tapped away, or another toast pushed it out) -> commit() runs (it may be async; if it throws, the error is shown
    // and restore() is called). The toast timer pauses on hover / focus / hidden tab, and so does the window. Leaving the page or
    // calling UI.flushDeferred() commits at once, so a delete is never lost and never silently dropped.
    deferred: (message, { commit, restore, ms = 7000 }) => {
        const job = { done: false, close: null };
        const finish = () => { job.done = true; deferredJobs.delete(job); };
        job.run = async () => {
            if (job.done) return;
            finish();
            if (job.close) job.close('flushed');
            try { await commit(); }
            catch (err) { UI.error((err && err.message) || 'Could not finish the delete.'); try { restore && restore(); } catch (e) { /* screen is gone */ } }
        };
        deferredJobs.add(job);
        job.close = UI.toast(message, 'success', ms, {
            label: 'Undo',
            onClick: () => { if (job.done) return; finish(); try { restore && restore(); } catch (e) { /* screen is gone */ } }
        }, { onClose: (reason) => { if (reason !== 'action' && reason !== 'flushed') job.run(); } });
        return job;
    },
    flushDeferred: () => Promise.all([...deferredJobs].map(j => j.run())),

    // An error that blocks the person (a field they must fix) goes next to that field, not in a toast: UI.fieldError(inputOrId, 'message').
    fieldError,

    // Turn the toast sound + vibration off / on for this phone (stored in this browser only).
    toastFeedbackOn: feedbackOn,
    toastFeedback: (on) => { try { localStorage.setItem(FEEDBACK_KEY, on === false ? 'off' : 'on'); } catch (e) { /* private mode */ } },

    success: (message, duration) => UI.toast(message, 'success', duration),
    error: (message, duration = 5000) => UI.toast(message, 'error', duration),
    warning: (message, duration = 4500) => UI.toast(message, 'warning', duration),
    info: (message, duration) => UI.toast(message, 'info', duration),

    overlay,
    closeOverlay: (id) => { const o = overlayStack.find(x => x.el.id === id); if (o) o.close(); else document.getElementById(id)?.remove(); },

    // A message the person must read and dismiss (a native alert() replacement). Resolves when it closes.
    // UI.notice({ title, message, tone: 'info' | 'success' | 'warning' | 'error', buttonText })
    noticeCount: 0,
    notice: ({ title = 'Notice', message = '', tone = 'info', buttonText = 'OK' } = {}) => new Promise((resolve) => {
        const icons = { success: 'fa-circle-check text-green-600', error: 'fa-circle-xmark text-red-600', warning: 'fa-triangle-exclamation text-orange-500', info: 'fa-circle-info text-blue-600' };
        const dlg = UI.overlay({
            id: `uiNotice${++UI.noticeCount}`, label: title, z: 300, onClose: () => resolve(),
            panelClass: 'bg-white rounded-xl shadow-2xl max-w-md p-6 text-center',
            html: `<i class="fa-solid ${icons[tone] || icons.info} text-4xl mb-3" aria-hidden="true"></i>
                <h3 class="text-lg font-black text-gray-800 mb-2" data-notice-title></h3>
                <p class="text-sm text-gray-600 whitespace-pre-line text-left sm:text-center max-h-[50vh] overflow-y-auto" data-notice-message></p>
                <button type="button" data-overlay-close data-notice-button class="mt-5 w-full min-h-[44px] rounded-lg bg-blue-600 text-white font-bold"></button>`
        });
        dlg.panel.querySelector('[data-notice-title]').textContent = title;
        dlg.panel.querySelector('[data-notice-message]').textContent = message;
        const btn = dlg.panel.querySelector('[data-notice-button]');
        btn.textContent = buttonText; btn.focus();
    }),

    confirm: ({
        title = 'Please confirm',
        message = '',
        confirmText = 'Confirm',
        cancelText = 'Cancel',
        danger = false
    } = {}) => new Promise((resolve) => {
        const previousFocus = document.activeElement;

        const overlay = document.createElement('div');
        overlay.className = 'fixed inset-0 z-[300] flex items-center justify-center p-4 fade-in';
        // Inline z-index: the Tailwind CDN builds z-[300] a moment late, and a11y.js ranks dialogs by z-index.
        overlay.style.zIndex = '300';
        overlay.setAttribute('role', 'alertdialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-labelledby', 'uiConfirmTitle');
        overlay.setAttribute('aria-describedby', 'uiConfirmMessage');

        const backdrop = document.createElement('div');
        backdrop.className = 'absolute inset-0 bg-gray-900 bg-opacity-60 backdrop-blur-sm';

        const card = document.createElement('div');
        card.className = 'bg-white rounded-lg shadow-xl w-full max-w-sm p-5 relative z-10 scale-up';

        const head = document.createElement('div');
        head.className = 'flex items-start gap-3 mb-4';

        const iconWrap = document.createElement('div');
        iconWrap.className = `flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${danger ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'}`;
        iconWrap.innerHTML = `<i class="fa-solid ${danger ? 'fa-triangle-exclamation' : 'fa-circle-question'} text-lg"></i>`;

        const textWrap = document.createElement('div');
        const titleEl = document.createElement('h3');
        titleEl.id = 'uiConfirmTitle';
        titleEl.className = 'text-base font-black text-gray-800';
        titleEl.textContent = title;
        const msgEl = document.createElement('p');
        msgEl.id = 'uiConfirmMessage';
        msgEl.className = 'text-sm text-gray-600 mt-1 whitespace-pre-line';
        msgEl.textContent = message;
        textWrap.appendChild(titleEl);
        textWrap.appendChild(msgEl);

        head.appendChild(iconWrap);
        head.appendChild(textWrap);

        const actions = document.createElement('div');
        actions.className = 'flex flex-col-reverse sm:flex-row sm:justify-end gap-2';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'px-4 py-2 rounded-md text-sm font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 border border-gray-300 focus:outline-none focus:ring-2 focus:ring-gray-400 transition';
        cancelBtn.textContent = cancelText;

        const okBtn = document.createElement('button');
        okBtn.type = 'button';
        okBtn.className = `px-4 py-2 rounded-md text-sm font-bold text-white focus:outline-none focus:ring-2 focus:ring-offset-1 transition ${danger ? 'bg-red-600 hover:bg-red-700 focus:ring-red-500' : 'bg-blue-600 hover:bg-blue-700 focus:ring-blue-500'}`;
        okBtn.textContent = confirmText;

        actions.appendChild(cancelBtn);
        actions.appendChild(okBtn);
        card.appendChild(head);
        card.appendChild(actions);
        overlay.appendChild(backdrop);
        overlay.appendChild(card);
        document.body.appendChild(overlay);

        const finish = (result) => {
            document.removeEventListener('keydown', onKey, true);
            overlay.remove();
            if (previousFocus && typeof previousFocus.focus === 'function' && document.body.contains(previousFocus)) {
                previousFocus.focus();
            }
            resolve(result);
        };

        const onKey = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                finish(false);
            } else if (e.key === 'Tab') {
                e.preventDefault();
                e.stopPropagation();
                const order = [cancelBtn, okBtn];
                const idx = order.indexOf(document.activeElement);
                const next = e.shiftKey ? (idx <= 0 ? order.length - 1 : idx - 1) : (idx + 1) % order.length;
                order[next].focus();
            }
        };

        document.addEventListener('keydown', onKey, true);
        backdrop.addEventListener('click', () => finish(false));
        cancelBtn.addEventListener('click', () => finish(false));
        okBtn.addEventListener('click', () => finish(true));

        // Destructive actions default focus to Cancel; others to Confirm.
        (danger ? cancelBtn : okBtn).focus();
    })
};

// Leaving the page or switching away commits the waiting deletes at once.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') UI.flushDeferred(); });
window.addEventListener('pagehide', () => { UI.flushDeferred(); });
