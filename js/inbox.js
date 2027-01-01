// js/inbox.js
// Inbox and direct messages (student <-> lecturer). Envelope button in the dashboard header with an unread badge; the Inbox and each thread are
// full-screen app pages on phones. Data: /api/inbox, inbox-unread, message-contacts, conversation-start, conversation, message-send,
// conversation-read, message-delete, message-file (worker/messages.js). All text is escaped; files are fetched on tap and saved as a download.
import { escapeHtml as esc, safeUrl } from './html-utils.js';
import { getLoadableAvatarSrc } from './components-utils.js';
import { UI } from './ui-feedback.js';
import { emptyState } from './empty-state.js';
import { AppState, apiFetch, apiPost, fileToBase64 } from './globals.js';
import { saveFromApi } from './file-save.js';
import { Bulletin } from './bulletin.js';

const MAX_FILE = 4 * 1024 * 1024, MAX_FILES = 3;
const ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.heic,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.zip';
const state = { kind: 'direct', o: null, view: 'list', convId: null, timer: null, badgeTimer: null, lastId: 0, pending: [], contacts: [], sending: false };

const when = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : ''; };
const day = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' }) : ''; };
const kb = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const initials = (name) => esc((String(name).split(',').pop().trim()[0] || '?').toUpperCase());
const shortName = (name) => { const p = String(name || '').split(','); return p.length > 1 ? `${p[1].trim()} ${p[0].trim()}` : String(name || ''); };
const avatar = (p, size = 'w-11 h-11') => p.role === 'group'
    ? `<span aria-hidden="true" class="${size} rounded-full bg-violet-100 text-violet-800 flex items-center justify-center shrink-0"><i class="fa-solid fa-user-group"></i></span>`
    : p.avatar
    ? `<img src="${safeUrl(getLoadableAvatarSrc(p.avatar, 128))}" alt="" loading="lazy" decoding="async" data-avatar-initials="${initials(p.name)}" data-avatar-size="${size}" class="${size} rounded-full object-cover aspect-square shrink-0">`
    : `<span aria-hidden="true" class="${size} rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center shrink-0">${initials(p.name)}</span>`;

const stopTimer = () => { clearInterval(state.timer); state.timer = null; };
const q = (sel) => state.o && state.o.panel.querySelector(sel);

// ---- unread badge on the envelope
const paintBadge = (n) => {
    const b = document.getElementById('inboxBadge'), btn = document.getElementById('inboxBtn');
    if (!b) return;
    b.textContent = n > 99 ? '99+' : String(n);
    b.classList.toggle('hidden', !n);
    if (btn) btn.setAttribute('aria-label', n ? `Messages, ${n} unread` : 'Messages');
};
const pollBadge = async () => {
    if (!AppState.user || document.hidden || !document.getElementById('inboxBtn')) return;
    try { paintBadge((await apiFetch('/api/inbox-unread')).unread || 0); } catch (_) { /* quiet: it is only a badge */ }
};

// ---- screens
const header = (title, sub, back) => `<div class="flex items-center gap-3 mb-3 border-b pb-3 app-page-header shrink-0">
    <div class="min-w-0 flex-1 flex items-center gap-3">${sub && sub.avatar ? avatar(sub.avatar, 'w-9 h-9') : ''}<div class="min-w-0"><h3 class="text-lg font-bold text-gray-800 truncate">${title}</h3>${sub && sub.text ? `<p class="keep-sub text-xs text-gray-500 truncate">${sub.text}</p>` : ''}</div></div>
    <button type="button" id="inboxBack" data-back="${back}" aria-label="${back === 'list' ? 'Back to inbox' : 'Back'}" class="app-page-close order-first sm:order-last text-gray-500 sm:text-gray-400 hover:text-gray-800 min-w-[44px] min-h-[44px] flex items-center justify-center">
        <i class="fa-solid fa-arrow-left text-xl ${back === 'list' ? '' : 'sm:hidden'}" aria-hidden="true"></i>${back === 'list' ? '' : '<i class="fa-solid fa-xmark text-xl hidden sm:inline" aria-hidden="true"></i>'}
    </button></div>`;

const showList = async (tab = 'messages') => {
    state.view = 'list'; state.convId = null; stopTimer();
    const p = state.o.panel;
    const tabBtn = (id, key, label) => `<button type="button" role="tab" id="${id}" data-tab="${key}" aria-selected="${tab === key}" class="flex-1 min-h-[44px] text-sm font-bold border-b-2 ${tab === key ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-600'}">${label}<span data-tab-badge="${key}" class="hidden ml-1.5 min-w-[20px] h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-black leading-5 inline-block text-center align-middle"></span></button>`;
    p.innerHTML = `${header('<i class="fa-solid fa-envelope text-blue-600 mr-2" aria-hidden="true"></i>Inbox', null, 'close')}
        <div role="tablist" aria-label="Inbox sections" class="flex mb-3 border-b border-gray-200 shrink-0">${tabBtn('inboxTabMsg', 'messages', 'Messages')}${tabBtn('inboxTabBul', 'bulletin', 'Bulletin')}</div>
        <div id="inboxBody" class="flex-1 min-h-0 flex flex-col"></div>`;
    apiFetch('/api/inbox-unread').then(d => {
        paintBadge(d.unread || 0);
        const set = (k, n) => { const el = q(`[data-tab-badge="${k}"]`); if (el) { el.textContent = n; el.classList.toggle('hidden', !n || tab === k); } };
        set('messages', d.messages || 0); set('bulletin', d.bulletin || 0);
    }).catch(() => {});
    const body = q('#inboxBody');
    if (tab === 'bulletin') return Bulletin.render(body, pollBadge);
    body.innerHTML = `<button type="button" id="inboxNew" class="w-full min-h-[44px] mb-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shrink-0"><i class="fa-solid fa-pen-to-square mr-2" aria-hidden="true"></i>New message</button>
        <div id="inboxList" class="flex-1 overflow-y-auto" aria-live="polite"><p class="text-sm text-gray-500 p-4 text-center">Loading...</p></div>`;
    try {
        const d = await apiFetch('/api/inbox');
        const list = q('#inboxList');
        if (!list) return;
        list.innerHTML = d.conversations.length ? `<ul class="divide-y divide-gray-100">${d.conversations.map(c => {
            const l = c.last;
            const line = !l ? 'No messages yet' : l.deleted ? 'Message deleted' : `${l.mine ? 'You: ' : ''}${esc(l.body) || (l.files ? `<i class="fa-solid fa-paperclip" aria-hidden="true"></i> ${l.files} file${l.files > 1 ? 's' : ''}` : '')}`;
            return `<li><button type="button" data-conv="${esc(c.convId)}" class="w-full text-left flex items-center gap-3 py-3 px-1 min-h-[64px] hover:bg-gray-50">
                ${avatar(c.other)}<span class="min-w-0 flex-1"><span class="flex items-baseline gap-2"><span class="font-bold text-gray-800 truncate ${c.unread ? '' : 'font-semibold'}">${esc(shortName(c.other.name))}</span>${c.classTag ? `<span class="text-[11px] text-gray-600 truncate shrink min-w-0">${esc(c.classTag)}${c.observer ? ' - observing' : ''}${c.left ? ' - left' : ''}</span>` : ''}<span class="ml-auto text-[11px] text-gray-500 shrink-0">${l ? esc(when(l.at)) : ''}</span></span>
                <span class="block text-sm truncate ${c.unread ? 'text-gray-900 font-semibold' : 'text-gray-600'}">${line}</span></span>
                ${c.unread ? `<span class="min-w-[22px] h-[22px] px-1.5 rounded-full bg-red-600 text-white text-xs font-black flex items-center justify-center" aria-label="${c.unread} unread">${c.unread}</span>` : ''}
            </button></li>`;
        }).join('')}</ul>` : emptyState({ icon: 'fa-regular fa-envelope-open', title: 'No messages yet', hint: AppState.user.role.toLowerCase() === 'lecturer' ? 'Tap New message to write to a student of your classes.' : 'Tap New message to write to a lecturer of your classes.' });
    } catch (e) { const l = q('#inboxList'); if (l) l.innerHTML = `<p class="text-sm text-red-700 p-4 text-center">${esc(e.message)} <button type="button" id="inboxRetry" class="underline font-bold min-h-[44px]">Try again</button></p>`; }
};

const showPicker = async () => {
    state.view = 'pick';
    const p = state.o.panel;
    p.innerHTML = `${header('New message', null, 'list')}
        <label for="inboxSearch" class="sr-only">Search by name</label>
        <input id="inboxSearch" type="search" autocomplete="off" placeholder="Search by name" class="w-full border border-gray-300 rounded-lg px-3 min-h-[44px] mb-3" style="font-size:16px">
        <div id="inboxContacts" class="flex-1 overflow-y-auto" aria-live="polite"></div>`;
    let t = null;
    const load = async () => {
        const box = q('#inboxContacts'), term = (q('#inboxSearch') || {}).value || '';
        if (!box) return;
        try {
            const d = await apiFetch(`/api/message-contacts?q=${encodeURIComponent(term.trim())}`);
            if (!q('#inboxContacts')) return;
            box.innerHTML = d.contacts.length ? `<ul class="divide-y divide-gray-100">${d.contacts.map(c => `<li><button type="button" data-contact="${esc(c.id)}" class="w-full text-left flex items-center gap-3 py-2 px-1 min-h-[56px] hover:bg-gray-50">${avatar(c, 'w-10 h-10')}<span class="min-w-0"><span class="block font-semibold text-gray-800 truncate">${esc(shortName(c.name))}</span><span class="block text-xs text-gray-500 truncate">${esc(c.classes.join(', '))}</span></span></button></li>`).join('')}</ul>`
                : emptyState({ icon: 'fa-solid fa-user-slash', title: 'Nobody found', hint: term ? 'Try another name.' : 'You can message people of your own classes.' });
        } catch (e) { box.innerHTML = `<p class="text-sm text-red-700 p-4 text-center">${esc(e.message)}</p>`; }
    };
    q('#inboxSearch').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 250); });
    load();
};

const bubble = (m) => {
    if (m.system) return `<p class="text-center my-2" data-msg="${m.id}"><span class="inline-block px-3 py-1 rounded-full bg-gray-100 text-xs font-semibold text-gray-700">${esc(m.body)}</span></p>`;
    const files = m.files.map(f => `<button type="button" data-file="${esc(f.fileId)}" data-name="${esc(f.name)}" class="flex items-center gap-2 mt-1 px-2 min-h-[44px] rounded-lg ${m.mine ? 'bg-blue-700' : 'bg-white border border-gray-200'} text-left max-w-full"><i class="fa-solid fa-file shrink-0" aria-hidden="true"></i><span class="min-w-0"><span class="block text-sm font-semibold truncate">${esc(f.name)}</span><span class="block text-[11px] opacity-80">${kb(f.size || 0)} - tap to download</span></span></button>`).join('');
    const body = m.deleted ? '<span class="italic opacity-80">Message deleted</span>' : (m.body ? `<span class="whitespace-pre-wrap break-words">${esc(m.body)}</span>` : '');
    return `<div class="flex ${m.mine ? 'justify-end' : 'justify-start'} mb-2" data-msg="${m.id}">
        <div class="max-w-[85%] rounded-2xl px-3 py-2 ${m.mine ? 'bg-blue-600 text-white rounded-br-sm' : 'bg-gray-100 text-gray-900 rounded-bl-sm'}">
            ${state.kind === 'group' && !m.mine && m.senderName ? `<span class="block text-xs font-bold text-violet-800 mb-0.5">${esc(shortName(m.senderName))}</span>` : ''}${body}${files}
            <div class="flex items-center gap-2 mt-1 text-[11px] ${m.mine ? 'text-white' : 'text-gray-700'}"><span>${esc(when(m.at))}</span>${m.mine && !m.deleted ? `<span data-seen="${m.id}"></span><button type="button" data-del="${m.id}" aria-label="Delete this message" class="ml-auto min-w-[32px] min-h-[32px] -my-1.5 -mr-1 opacity-80 hover:opacity-100"><i class="fa-regular fa-trash-can" aria-hidden="true"></i></button>` : ''}</div>
        </div></div>`;
};

const paintSeen = (otherRead) => {
    const mine = [...(state.o ? state.o.panel.querySelectorAll('[data-seen]') : [])];
    mine.forEach(el => { el.textContent = ''; });
    const last = mine.filter(el => Number(el.dataset.seen) <= otherRead).pop();
    if (last) last.textContent = 'Seen';
};

const appendMessages = (messages, otherRead, replace) => {
    const box = q('#inboxThread');
    if (!box) return;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
    if (replace) { box.innerHTML = ''; state.lastDay = ''; }
    let html = '';
    for (const m of messages) {
        if (box.querySelector(`[data-msg="${m.id}"]`)) continue;
        const d = day(m.at);
        if (d !== state.lastDay) { html += `<p class="text-center text-[11px] font-bold text-gray-500 my-3">${esc(d)}</p>`; state.lastDay = d; }
        html += bubble(m);
        state.lastId = Math.max(state.lastId, m.id);
    }
    if (html) box.insertAdjacentHTML('beforeend', html);
    if (replace && !messages.length) box.innerHTML = '<p class="text-center text-sm text-gray-500 mt-8">No messages yet. Say hello.</p>';
    else box.querySelector('p.mt-8')?.remove();
    paintSeen(otherRead);
    if (replace || (html && near)) box.scrollTop = box.scrollHeight;
};

const renderPending = () => {
    const el = q('#inboxPending');
    if (!el) return;
    el.innerHTML = state.pending.map((f, i) => `<span class="inline-flex items-center gap-1 pl-2 pr-1 min-h-[36px] rounded-full bg-gray-100 text-sm"><i class="fa-solid fa-paperclip text-gray-500" aria-hidden="true"></i><span class="max-w-[140px] truncate">${esc(f.name)}</span><button type="button" data-unattach="${i}" aria-label="Remove ${esc(f.name)}" class="min-w-[32px] min-h-[32px] text-gray-500"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></span>`).join(' ');
    el.classList.toggle('hidden', !state.pending.length);
};

const fetchThread = async (initial) => {
    if (!state.convId) return;
    const id = state.convId;
    const d = await apiFetch(`/api/conversation?convId=${encodeURIComponent(id)}${initial ? '' : `&after=${state.lastId}`}`);
    if (id !== state.convId || state.view !== 'thread') return;
    if (initial) {
        state.lastId = 0;
        state.kind = d.kind === 'group' ? 'group' : 'direct';
        const hd = q('#inboxHdr');
        const group = state.kind === 'group';
        if (hd) hd.innerHTML = header(esc(group ? d.other.name : shortName(d.other.name)), { avatar: d.other, text: group ? `${d.members.length} students${d.classTag ? ' - ' + esc(d.classTag) : ''}` : `${d.other.role === 'lecturer' ? 'Lecturer' : 'Student'}${d.classTag ? ' - ' + esc(d.classTag) : ''}` }, 'list');
        const banner = q('#inboxBanner'), foot = q('#inboxFoot'), form = q('#inboxForm');
        if (group && banner) {
            banner.classList.remove('hidden');
            banner.textContent = d.myRole === 'observer' ? 'You are reading this chat. The students can see that you can read it.' : 'Your lecturer can read this chat.';
        }
        const readOnly = group && (d.myRole === 'observer' || d.left);
        if (form) form.classList.toggle('hidden', readOnly);
        if (foot) {
            foot.classList.toggle('hidden', !readOnly);
            foot.innerHTML = d.left ? '<p class="text-sm text-gray-600 py-2">You are no longer in this group. You can read what was said before you left.</p>'
                : readOnly ? '<button type="button" id="inboxJoin" class="min-h-[44px] px-4 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-bold text-sm">Join chat to write</button>' : '';
        }
    }
    appendMessages(d.messages, d.otherRead, initial);
    if (d.messages.some(m => !m.mine && m.id > d.myRead)) { apiPost('/api/conversation-read', { convId: id }).then(pollBadge).catch(() => {}); }
};

const openThread = async (convId) => {
    state.view = 'thread'; state.kind = 'direct'; state.convId = convId; state.pending = []; state.lastId = 0; stopTimer();
    state.o.panel.innerHTML = `<div id="inboxHdr">${header('Message', null, 'list')}</div>
        <p id="inboxBanner" class="hidden mb-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 shrink-0"></p>
        <div id="inboxThread" class="flex-1 overflow-y-auto px-1" aria-live="polite" tabindex="0" aria-label="Conversation"></div>
        <div id="inboxPending" class="hidden flex flex-wrap gap-2 pt-2 shrink-0"></div>
        <div id="inboxFoot" class="hidden pt-2 shrink-0 border-t mt-2 text-center"></div>
        <form id="inboxForm" class="flex items-end gap-2 pt-2 shrink-0 border-t mt-2">
            <input id="inboxFile" type="file" multiple accept="${ACCEPT}" class="hidden">
            <button type="button" id="inboxAttach" aria-label="Attach a file" class="min-w-[44px] min-h-[44px] rounded-full text-gray-600 hover:bg-gray-100"><i class="fa-solid fa-paperclip text-lg" aria-hidden="true"></i></button>
            <label for="inboxText" class="sr-only">Message</label>
            <textarea id="inboxText" rows="1" maxlength="4000" placeholder="Type a message" class="flex-1 border border-gray-300 rounded-2xl px-3 py-2 min-h-[44px] max-h-32 resize-none" style="font-size:16px"></textarea>
            <button type="submit" id="inboxSend" aria-label="Send" class="min-w-[44px] min-h-[44px] rounded-full bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"><i class="fa-solid fa-paper-plane" aria-hidden="true"></i></button>
        </form>`;
    try { await fetchThread(true); }
    catch (e) { const b = q('#inboxThread'); if (b) b.innerHTML = `<p class="text-sm text-red-700 p-4 text-center">${esc(e.message)}</p>`; return; }
    state.timer = setInterval(() => { if (!document.hidden) fetchThread(false).catch(() => {}); }, 5000);
};

const send = async () => {
    if (state.sending) return;
    const ta = q('#inboxText'), btn = q('#inboxSend');
    const text = ta.value.trim();
    if (!text && !state.pending.length) return;
    state.sending = true; btn.disabled = true;
    try {
        const files = await Promise.all(state.pending.map(async f => ({ name: f.name, mimeType: f.type || 'application/octet-stream', base64: await fileToBase64(f) })));
        await apiPost('/api/message-send', { convId: state.convId, body: text, files });
        ta.value = ''; ta.style.height = ''; state.pending = []; renderPending();
        await fetchThread(false);
        const box = q('#inboxThread'); if (box) box.scrollTop = box.scrollHeight;
    } catch (e) { UI.error(e.message || 'The message was not sent. Your text is still here, try again.'); }   // the text and files stay in the box for a retry
    finally { state.sending = false; const b = q('#inboxSend'); if (b) b.disabled = false; }
};

const download = async (fileId, name, btn) => {
    btn.disabled = true;
    try { await saveFromApi(`/api/message-file?fileId=${encodeURIComponent(fileId)}`, name); }
    catch (e) { UI.error(e.message); } finally { btn.disabled = false; }
};

const stickToEnd = () => { const box = q('#inboxThread'); if (box) box.scrollTop = box.scrollHeight; };
// Size the full-screen overlay to the visible part of the screen (iOS keeps the layout viewport and slides it under the keyboard).
let vvOff = null;
const fitToKeyboard = (el) => {
    const vv = window.visualViewport;
    if (!vv) return;
    const apply = () => {
        if (!el.isConnected) return;
        const atEnd = (() => { const b = q('#inboxThread'); return !b || b.scrollHeight - b.scrollTop - b.clientHeight < 80; })();
        el.style.top = vv.offsetTop + 'px'; el.style.bottom = 'auto'; el.style.height = vv.height + 'px';
        if (atEnd) requestAnimationFrame(stickToEnd);
        if (window.scrollY) window.scrollTo(0, 0);
    };
    vv.addEventListener('resize', apply); vv.addEventListener('scroll', apply);
    vvOff = () => { vv.removeEventListener('resize', apply); vv.removeEventListener('scroll', apply); };
    apply();
};

const close = () => { stopTimer(); if (vvOff) { vvOff(); vvOff = null; } state.o = null; pollBadge(); };

export const Inbox = {
    open: async (convId) => {
        if (state.o && state.o.el.isConnected) return;
        state.o = UI.overlay({ id: 'inboxPage', label: 'Messages', z: 90, padClass: 'p-0 sm:p-4', panelClass: 'bg-white rounded-none sm:rounded-lg shadow-xl w-full sm:max-w-lg h-full sm:h-[85vh] p-4 sm:p-5 sheet-panel app-page flex flex-col', html: '', onClose: close });
        state.o.panel.addEventListener('click', async (e) => {
            const t = e.target;
            const back = t.closest('#inboxBack');
            if (back) { if (back.dataset.back === 'close') state.o.close(); else showList(); return; }
            const tab = t.closest('[data-tab]');
            if (tab) return showList(tab.dataset.tab);
            if (t.closest('#inboxNew')) return showPicker();
            const join = t.closest('#inboxJoin');
            if (join) { join.disabled = true; try { await apiPost('/api/group-chat-join', { convId: state.convId }); await openThread(state.convId); } catch (err) { join.disabled = false; UI.error(err.message); } return; }
            if (t.closest('#inboxRetry')) return showList();
            const conv = t.closest('[data-conv]');
            if (conv) return openThread(conv.dataset.conv);
            const contact = t.closest('[data-contact]');
            if (contact) {
                contact.disabled = true;
                try { openThread((await apiPost('/api/conversation-start', { userId: contact.dataset.contact })).convId); }
                catch (err) { contact.disabled = false; UI.error(err.message); }
                return;
            }
            if (t.closest('#inboxAttach')) return q('#inboxFile').click();
            const un = t.closest('[data-unattach]');
            if (un) { state.pending.splice(Number(un.dataset.unattach), 1); return renderPending(); }
            const file = t.closest('[data-file]');
            if (file) return download(file.dataset.file, file.dataset.name, file);
            const del = t.closest('[data-del]');
            if (del && await UI.confirm({ title: 'Delete message', message: 'Delete this message for both of you?', confirmText: 'Delete', danger: true })) {
                try { await apiPost('/api/message-delete', { msgId: Number(del.dataset.del) }); await fetchThread(true); } catch (err) { UI.error(err.message); }
            }
        });
        state.o.panel.addEventListener('change', (e) => {
            if (e.target.id !== 'inboxFile') return;
            for (const f of e.target.files) {
                if (state.pending.length >= MAX_FILES) { UI.error(`Attach up to ${MAX_FILES} files per message.`); break; }
                if (f.size > MAX_FILE) { UI.error(`${f.name} is larger than 4 MB.`); continue; }
                state.pending.push(f);
            }
            e.target.value = ''; renderPending();
        });
        // a photo that fails to load falls back to the initials
        state.o.panel.addEventListener('error', (e) => {
            const img = e.target;
            if (!img || img.tagName !== 'IMG' || !img.dataset.avatarInitials) return;
            const span = document.createElement('span');
            span.setAttribute('aria-hidden', 'true');
            span.className = `${img.dataset.avatarSize} rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center shrink-0`;
            span.textContent = img.dataset.avatarInitials;
            img.replaceWith(span);
        }, true);
        // Like Messenger: when the keyboard opens the page shrinks to the visible area, so the header stays and the latest messages stay above the composer.
        fitToKeyboard(state.o.el);
        state.o.panel.addEventListener('focusin', (e) => { if (e.target.id === 'inboxText') setTimeout(stickToEnd, 350); });
        state.o.panel.addEventListener('submit', (e) => { e.preventDefault(); send(); });
        state.o.panel.addEventListener('input', (e) => { if (e.target.id === 'inboxText') { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 128) + 'px'; } });
        state.o.panel.addEventListener('keydown', (e) => { if (e.target.id === 'inboxText' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(hover: hover)').matches) { e.preventDefault(); send(); } });
        if (convId) openThread(convId); else showList();
    },
    init: () => {
        document.addEventListener('click', (e) => { if (e.target.closest('#inboxBtn')) Inbox.open(); });
        document.addEventListener('inbox-badge-refresh', pollBadge);
        state.badgeTimer = setInterval(pollBadge, 30000);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) pollBadge(); });
        window.addEventListener('focus', pollBadge);
        setTimeout(pollBadge, 1500);
    }
};
