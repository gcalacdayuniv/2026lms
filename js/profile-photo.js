// js/profile-photo.js
// Changing the profile photo after registration (README "Profile photos").
//   Lecturer / admin: pick a photo and it replaces the current one at once.
//   Student: the photo is only a REQUEST. The current photo stays until a lecturer of the student approves it; while a request is waiting the
//            student cannot send another one (the button is off and says so). A denied request shows the lecturer's reason and the student may try again.
//   Lecturer: the bell shows "N photo requests" (data-photo-review); the review screen shows the current and the new photo side by side
//            with Approve / Don't approve (optional reason).
// Worker: worker/avatar.js. Server answers are the truth; this screen only mirrors them.
import { apiFetch, AppState } from './globals.js';
import { UI } from './ui-feedback.js';
import { escapeHtml as esc, safeUrl } from './html-utils.js';
import { getLoadableAvatarSrc } from './components-utils.js';
import { AuthModule } from './auth.js';

const $ = (id) => document.getElementById(id);
const isLecturer = () => String((AppState.user && AppState.user.role) || '').toLowerCase() === 'lecturer';
const SEEN_KEY = 'photoDecisionSeen';

let state = null;   // last GET /api/avatar-status answer (students)

const when = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }); };
const thumb = (url, w = 400) => safeUrl(getLoadableAvatarSrc(url, w));

// Put a new picture into the header button and the profile panel without a reload (an account with no photo yet gets the page redrawn).
const applyAvatar = (url) => {
    if (!AppState.user) return;
    AppState.setUser({ ...AppState.user, Avatar: url });
    const imgs = [...document.querySelectorAll('#profileToggleBtn img, #profilePanel img.view-avatar-btn')];
    if (!imgs.length) { window.location.reload(); return; }
    imgs.forEach((img) => { img.src = thumb(url, img.classList.contains('view-avatar-btn') ? 1000 : 160); if (img.dataset.src !== undefined) img.dataset.src = thumb(url, 1000); });
};

// ---- Student: what the profile panel says ---------------------------------------------------------------------------------
const paintStatus = () => {
    const btn = $('changePhotoBtn'), msg = $('photoStatus');
    if (!btn) return;
    if (isLecturer()) { if (msg) { msg.textContent = ''; msg.classList.add('hidden'); } return; }
    const pending = state && state.pending, last = state && state.last;
    btn.disabled = !!pending;
    btn.setAttribute('aria-disabled', pending ? 'true' : 'false');
    btn.classList.toggle('opacity-60', !!pending);
    btn.querySelector('span').textContent = pending ? 'Waiting for approval' : 'Change photo';
    if (!msg) return;
    let text = '', cls = '';
    if (pending) { text = `Your new photo (sent ${when(pending.requestedAt)}) is waiting for your lecturer to approve or deny it. Your current photo stays until then.`; cls = 'text-amber-700'; }
    else if (last && last.status === 'Denied') { text = `Your last photo was not approved${last.reason ? `: ${last.reason}` : '.'} You can send a new one.`; cls = 'text-red-700'; }
    msg.textContent = text;
    msg.className = `mt-2 text-sm font-semibold ${cls}${text ? '' : ' hidden'}`;
};

const refreshStatus = async () => {
    if (!AppState.user || isLecturer()) return null;
    try {
        state = await apiFetch(`/api/avatar-status?userId=${encodeURIComponent(AppState.user.User_ID)}&_t=${Date.now()}`);
    } catch (e) { return state; }
    if (state.avatar && state.avatar !== AppState.user.Avatar) applyAvatar(state.avatar);   // approved on another device or while away
    paintStatus();
    return state;
};

// Tell the student once what was decided (a toast, not a blocking error: nothing has to be fixed right now).
const announceDecision = () => {
    const last = state && state.last;
    if (!last || !last.requestId) return;
    let seen = ''; try { seen = localStorage.getItem(SEEN_KEY) || ''; } catch (e) { /* private mode */ }
    if (seen === last.requestId) return;
    try { localStorage.setItem(SEEN_KEY, last.requestId); } catch (e) { /* private mode */ }
    if (last.status === 'Approved') UI.success('Your new profile photo was approved.');
    else if (last.status === 'Denied') UI.warning(`Your new profile photo was not approved${last.reason ? `: ${last.reason}` : '.'} You can send a new one.`);
};

// ---- The picker ---------------------------------------------------------------------------------------------------------------
const openPicker = async () => {
    if (!AppState.user) return;
    const lecturer = isLecturer();
    if (!lecturer) { await refreshStatus(); if (state && state.pending) { UI.info('Your new photo is still waiting for your lecturer.'); return; } }
    let b64 = '';
    const dlg = UI.overlay({
        id: 'photoPickerModal', label: 'Change profile photo', z: 340, padClass: 'p-0 sm:p-4', alignClass: 'items-end sm:items-center',
        panelClass: 'bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-xl shadow-xl p-4 max-h-[92vh] overflow-y-auto',
        html: `<div class="flex items-center justify-between mb-2"><h3 class="text-lg font-black text-gray-900">Change profile photo</h3>
            <button type="button" data-overlay-close aria-label="Close" class="min-w-[44px] min-h-[44px] rounded-full text-gray-500 hover:bg-gray-100 text-xl"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>
            <p class="text-sm text-gray-700 mb-3">${lecturer ? 'The new photo replaces your current one right away.' : 'Your lecturer must approve a new photo first. Your current photo stays until then, and you cannot send another one while this one waits.'}</p>
            <div id="photoPickError" role="alert" class="hidden bg-red-100 text-red-700 p-2 rounded text-sm font-medium mb-3"></div>
            <div class="flex justify-center mb-3"><img id="photoPickPreview" alt="Preview of the new photo" class="hidden w-28 h-28 rounded-full object-cover aspect-square border-4 border-green-500 shadow"></div>
            <div class="grid grid-cols-2 gap-2">
                <button type="button" id="photoPickCamera" class="min-h-[44px] rounded-md border border-gray-300 bg-gray-50 text-sm font-bold text-gray-700 hover:bg-gray-100"><i class="fa-solid fa-camera mr-1.5" aria-hidden="true"></i>Camera</button>
                <button type="button" id="photoPickFile" class="min-h-[44px] rounded-md border border-gray-300 bg-gray-50 text-sm font-bold text-gray-700 hover:bg-gray-100"><i class="fa-solid fa-upload mr-1.5" aria-hidden="true"></i>Choose file</button>
            </div>
            <input type="file" id="photoPickCameraInput" accept="image/*" capture="user" class="hidden">
            <input type="file" id="photoPickFileInput" accept="image/*" class="hidden">
            <button type="button" id="photoPickSend" disabled class="mt-4 w-full min-h-[44px] rounded-md bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50">${lecturer ? 'Save photo' : 'Send for approval'}</button>`
    });
    const err = $('photoPickError'), send = $('photoPickSend'), prev = $('photoPickPreview');
    const fail = (m) => { err.textContent = m; err.classList.remove('hidden'); };
    $('photoPickCamera').addEventListener('click', () => $('photoPickCameraInput').click());
    $('photoPickFile').addEventListener('click', () => $('photoPickFileInput').click());
    const picked = async (ev) => {
        const file = ev.target.files && ev.target.files[0];
        if (!file) return;
        err.classList.add('hidden');
        if (!/^image\//.test(file.type)) { fail('Choose a picture (JPG or PNG).'); return; }
        try {
            b64 = await AuthModule.photoToBase64(file);
            prev.src = `data:image/jpeg;base64,${b64}`; prev.classList.remove('hidden');
            send.disabled = false;
        } catch (e) { fail('Could not read that photo. Try another one.'); }
    };
    $('photoPickCameraInput').addEventListener('change', picked);
    $('photoPickFileInput').addEventListener('change', picked);
    send.addEventListener('click', async () => {
        if (!b64) return;
        send.disabled = true; send.textContent = 'Sending…'; err.classList.add('hidden');
        try {
            const r = await apiFetch('/api/avatar-update', { method: 'POST', body: JSON.stringify({ userId: AppState.user.User_ID, avatarBase64: b64 }) });
            dlg.close();
            if (r.pending) { UI.success('Sent. Your lecturer will approve or deny your new photo.'); await refreshStatus(); }
            else { applyAvatar(r.avatar); UI.success('Profile photo updated.'); }
        } catch (e) {
            fail(e.message || 'Could not send the photo.');
            send.disabled = false; send.textContent = lecturer ? 'Save photo' : 'Send for approval';
            if (!lecturer) refreshStatus();
        }
    });
};

// ---- Lecturer: review screen ----------------------------------------------------------------------------------------------------
const cardHtml = (r) => `<li data-pr="${esc(r.requestId)}" class="border border-gray-200 rounded-xl p-3">
    <p class="font-bold text-gray-900 text-sm">${esc(r.name)}</p>
    <p class="text-xs text-gray-600">${esc([r.studentNumber, r.program].filter(Boolean).join(' · '))}${r.requestedAt ? ` · sent ${esc(when(r.requestedAt))}` : ''}</p>
    <div class="grid grid-cols-2 gap-3 my-3 text-center">
        <div><p class="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Now</p>${r.currentAvatar
            ? `<img src="${thumb(r.currentAvatar, 300)}" data-src="${thumb(r.currentAvatar, 1000)}" data-name="${esc(r.name)}" data-info="Current photo" alt="Current photo of ${esc(r.name)}" class="avatar-img view-avatar-btn mx-auto w-24 h-24 rounded-full object-cover aspect-square border-2 border-gray-200 cursor-pointer">`
            : '<div class="mx-auto w-24 h-24 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center"><i class="fa-solid fa-circle-user text-4xl" aria-hidden="true"></i></div>'}</div>
        <div><p class="text-[11px] font-bold text-green-700 uppercase tracking-wider mb-1">New</p>
            <img src="${thumb(r.newAvatar, 300)}" data-src="${thumb(r.newAvatar, 1000)}" data-name="${esc(r.name)}" data-info="New photo (waiting)" alt="New photo of ${esc(r.name)}" class="avatar-img view-avatar-btn mx-auto w-24 h-24 rounded-full object-cover aspect-square border-2 border-green-500 cursor-pointer"></div>
    </div>
    <div data-pr-reason class="hidden mb-2"><label for="prReason-${esc(r.requestId)}" class="block text-xs font-bold text-gray-600 mb-1">Reason for the student (optional)</label>
        <input id="prReason-${esc(r.requestId)}" maxlength="200" placeholder="For example: face not clear" class="w-full min-h-[44px] border border-gray-300 rounded-md px-3 text-base"></div>
    <div class="grid grid-cols-2 gap-2">
        <button type="button" data-pr-approve class="min-h-[44px] rounded-md bg-green-700 text-white text-sm font-bold hover:bg-green-800">Approve</button>
        <button type="button" data-pr-deny class="min-h-[44px] rounded-md border border-red-300 text-red-700 bg-white text-sm font-bold hover:bg-red-50">Don't approve</button>
    </div></li>`;

const openReview = async () => {
    if (!AppState.user) return;
    const dlg = UI.overlay({
        id: 'photoReviewModal', label: 'Photo requests', z: 340, padClass: 'p-0 sm:p-4', alignClass: 'items-end sm:items-center',
        panelClass: 'bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl shadow-xl p-4 max-h-[92vh] overflow-y-auto',
        html: `<div class="flex items-center justify-between mb-2"><h3 class="text-lg font-black text-gray-900">Photo requests</h3>
            <button type="button" data-overlay-close aria-label="Close" class="min-w-[44px] min-h-[44px] rounded-full text-gray-500 hover:bg-gray-100 text-xl"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>
            <p class="text-xs text-gray-700 mb-3">Students in your classes who sent a new profile photo. Their current photo stays until you approve the new one.</p>
            <div id="photoReviewError" role="alert" class="hidden bg-red-100 text-red-700 p-2 rounded text-sm font-medium mb-3"></div>
            <ul id="photoReviewList" class="space-y-3"><li class="text-sm text-gray-500">Loading…</li></ul>`
    });
    const list = $('photoReviewList'), err = $('photoReviewError');
    const empty = () => { if (!list.querySelector('[data-pr]')) list.innerHTML = '<li class="text-sm text-gray-600 py-6 text-center">No photo is waiting for you.</li>'; };
    try {
        const d = await apiFetch(`/api/avatar-requests?lecturerId=${encodeURIComponent(AppState.user.User_ID)}&_t=${Date.now()}`);
        list.innerHTML = (d.requests || []).map(cardHtml).join('');
        empty();
    } catch (e) { list.innerHTML = ''; err.textContent = e.message || 'Could not load the requests.'; err.classList.remove('hidden'); return; }
    list.addEventListener('click', async (ev) => {
        const card = ev.target.closest('[data-pr]');
        if (!card) return;
        const id = card.dataset.pr, name = card.querySelector('p').textContent;
        const decide = async (approve) => {
            card.querySelectorAll('button').forEach(b => { b.disabled = true; });
            err.classList.add('hidden');
            try {
                await apiFetch('/api/avatar-decide', { method: 'POST', body: JSON.stringify({ photoRequestId: id, approve, reason: approve ? '' : ($(`prReason-${id}`) || {}).value || '', lecturerId: AppState.user.User_ID }) });
                card.remove(); empty();
                UI.success(approve ? `Approved the new photo of ${name}.` : `Did not approve the new photo of ${name}.`);
                document.dispatchEvent(new CustomEvent('photo-requests-changed'));
            } catch (e) {
                err.textContent = e.message || 'Could not save your answer.'; err.classList.remove('hidden');
                card.querySelectorAll('button').forEach(b => { b.disabled = false; });
                if (/already answered/i.test(e.message || '')) { card.remove(); empty(); document.dispatchEvent(new CustomEvent('photo-requests-changed')); }
            }
        };
        if (ev.target.closest('[data-pr-approve]')) decide(true);
        else if (ev.target.closest('[data-pr-deny]')) {
            const box = card.querySelector('[data-pr-reason]');
            if (box.classList.contains('hidden')) {   // first tap: ask for an optional reason; second tap: send
                box.classList.remove('hidden'); card.querySelector('input').focus();
                card.querySelector('[data-pr-deny]').textContent = 'Confirm: don\'t approve';
            } else decide(false);
        }
    });
    return dlg;
};

export const ProfilePhoto = {
    // After the dashboard is drawn: a student's panel shows the state and hears about a new decision.
    check: async () => { if (await refreshStatus()) announceDecision(); },
    openReview, openPicker,
    init: () => {
        document.addEventListener('click', (e) => {
            if (!e.target.closest) return;
            if (e.target.closest('#changePhotoBtn')) openPicker();
            else if (e.target.closest('[data-photo-review]')) openReview();
            else if (e.target.closest('#profileToggleBtn')) {
                refreshStatus();
                const t = $('toastFeedbackToggle'); if (t) t.checked = UI.toastFeedbackOn();
            }
        });
        document.addEventListener('change', (e) => { if (e.target && e.target.id === 'toastFeedbackToggle') UI.toastFeedback(e.target.checked); });
    }
};
