// js/inbox.js
// One Inbox for everything: chats (student <-> lecturer, group chats) and each class's Announcements in a single list, with a Messenger-style
// search bar (filters the list and finds people to start a chat). Envelope button in the dashboard header with an unread badge; every screen is a
// full-screen app page on phones and follows the keyboard. Screens: list, channel (a class's announcements), compose, thread, info (tap the
// thread header: members, files, report), report. Under the last message each person has read their small photo shows (tap: who has seen it).
// Data: worker/messages.js, group-chats.js, announcements.js. All text is escaped; files are fetched on tap and saved as a download.
import { escapeHtml as esc, safeUrl } from './html-utils.js';
import { getLoadableAvatarSrc } from './components-utils.js';
import { UI } from './ui-feedback.js';
import { emptyState } from './empty-state.js';
import { AppState, apiFetch, apiPost, fileToBase64 } from './globals.js';
import { saveFromApi } from './file-save.js';
import { Bulletin } from './bulletin.js';
import { Colleagues } from './colleagues.js';
import { Push } from './push.js';
import { Live } from './live.js';

const MAX_FILE = 4 * 1024 * 1024, MAX_FILES = 3;
const ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.heic,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.zip';
const REASONS = ['Harassment or bullying', 'Inappropriate content', 'Spam', 'Other'];
const state = { kind: 'direct', listTick: 0, thTick: 0, badgeTick: 0, o: null, view: 'list', convId: null, channel: null, conv: null, timer: null, listTimer: null, badgeTimer: null, lastId: 0, lastDay: '', pending: [], sending: false, items: { convs: [], channels: [] }, query: '' };

const when = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : ''; };
const day = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' }) : ''; };
const kb = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const initials = (name) => esc((String(name).split(',').pop().trim()[0] || '?').toUpperCase());
const shortName = (name) => { const p = String(name || '').split(','); return p.length > 1 ? `${p[1].trim()} ${p[0].trim()}` : String(name || ''); };
const isLecturer = () => String((AppState.user && AppState.user.role) || '').toLowerCase() === 'lecturer';

// a round picture: photo (loadable Drive thumbnail, initials if it fails), group icon, or initials
const avatar = (p, size = 'w-11 h-11', textSize = '') => p.role === 'group'
    ? `<span aria-hidden="true" class="${size} rounded-full bg-violet-100 text-violet-800 flex items-center justify-center shrink-0"><i class="fa-solid fa-user-group"></i></span>`
    : p.role === 'channel'
    ? `<span aria-hidden="true" class="${size} rounded-full bg-amber-100 text-amber-800 flex items-center justify-center shrink-0"><i class="fa-solid fa-bullhorn"></i></span>`
    : p.avatar
    ? `<img src="${safeUrl(getLoadableAvatarSrc(p.avatar, 128))}" alt="" loading="lazy" decoding="async" data-avatar-initials="${initials(p.name)}" data-avatar-size="${size} ${textSize}" class="${size} rounded-full object-cover aspect-square shrink-0">`
    : `<span aria-hidden="true" class="${size} ${textSize} rounded-full bg-blue-100 text-blue-800 font-bold flex items-center justify-center shrink-0">${initials(p.name)}</span>`;

const stopTimer = () => { clearInterval(state.timer); state.timer = null; };
const stopList = () => { clearInterval(state.listTimer); state.listTimer = null; };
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

// ---- page header. `info`: the title block is a button that opens the chat details
const header = (title, sub, back, info) => {
    const inner = `${sub && sub.avatar ? avatar(sub.avatar, 'w-9 h-9') : ''}<span class="min-w-0 text-left"><span class="block text-lg font-bold text-gray-800 truncate">${title}</span>${sub && sub.text ? `<span class="block text-xs text-gray-600 truncate">${sub.text}</span>` : ''}</span>`;
    return `<div class="flex items-center gap-3 mb-3 border-b pb-3 app-page-header shrink-0">
    ${info ? `<button type="button" id="inboxInfoBtn" class="min-w-0 flex-1 flex items-center gap-3 min-h-[44px] text-left">${inner}<span class="sr-only"> - chat details</span><i class="fa-solid fa-circle-info text-gray-400 ml-auto shrink-0" aria-hidden="true"></i></button>`
        : `<div class="min-w-0 flex-1 flex items-center gap-3">${inner}</div>`}
    <button type="button" id="inboxBack" data-back="${back}" ${back === 'close' ? '' : 'data-nav-back'} aria-label="${back === 'close' ? 'Close' : 'Back'}" class="app-page-close order-first sm:order-last text-gray-500 sm:text-gray-400 hover:text-gray-800 min-w-[44px] min-h-[44px] flex items-center justify-center">
        <i class="fa-solid fa-arrow-left text-xl ${back === 'close' ? 'sm:hidden' : ''}" aria-hidden="true"></i>${back === 'close' ? '<i class="fa-solid fa-xmark text-xl hidden sm:inline" aria-hidden="true"></i>' : ''}
    </button></div>`;
};

// ---- the list: chats + class announcements, one search bar
const lastActivity = (it) => (it.kind === 'channel' ? it.lastAt : (it.last && it.last.at) || '') || '';

const rowHtml = (it) => {
    if (it.kind === 'channel') return `<li><button type="button" data-channel="${esc(it.id)}" data-code="${esc(it.code)}" class="w-full text-left flex items-center gap-3 py-3 px-1 min-h-[64px] hover:bg-gray-50">
        ${avatar({ role: 'channel' })}<span class="min-w-0 flex-1"><span class="flex items-baseline gap-2"><span class="font-bold text-gray-800 truncate">${esc(it.code)} announcements</span><span class="ml-auto text-[11px] text-gray-600 shrink-0">${it.lastAt ? esc(when(it.lastAt)) : ''}</span></span>
        <span class="block text-sm truncate ${it.unread ? 'text-gray-900 font-semibold' : 'text-gray-600'}">${esc(it.lastTitle)}</span></span>
        ${it.unread ? `<span class="min-w-[22px] h-[22px] px-1.5 rounded-full bg-red-600 text-white text-xs font-black flex items-center justify-center" aria-label="${it.unread} unread">${it.unread}</span>` : ''}</button></li>`;
    const c = it, l = c.last;
    const line = !l ? 'No messages yet' : l.deleted ? 'Message deleted' : `${l.mine ? 'You: ' : ''}${esc(l.body) || (l.files ? `<i class="fa-solid fa-paperclip" aria-hidden="true"></i> ${l.files} file${l.files > 1 ? 's' : ''}` : '')}`;
    return `<li><button type="button" data-conv="${esc(c.convId)}" class="w-full text-left flex items-center gap-3 py-3 px-1 min-h-[64px] hover:bg-gray-50">
        ${avatar(c.other)}<span class="min-w-0 flex-1"><span class="flex items-baseline gap-2"><span class="font-bold text-gray-800 truncate">${esc(c.other.role === 'group' ? c.other.name : shortName(c.other.name))}</span>${c.classTag ? `<span class="text-[11px] text-gray-600 truncate shrink min-w-0">${esc(c.classTag)}${c.observer ? ' - observing' : ''}${c.left ? ' - left' : ''}</span>` : ''}<span class="ml-auto text-[11px] text-gray-600 shrink-0">${l ? esc(when(l.at)) : ''}</span></span>
        <span class="block text-sm truncate ${c.unread ? 'text-gray-900 font-semibold' : 'text-gray-600'}">${line}</span></span>
        ${c.unread ? `<span class="min-w-[22px] h-[22px] px-1.5 rounded-full bg-red-600 text-white text-xs font-black flex items-center justify-center" aria-label="${c.unread} unread">${c.unread}</span>` : ''}
    </button></li>`;
};

const paintList = (people) => {
    const box = q('#inboxBody');
    if (!box || state.view !== 'list') return;
    const term = state.query.trim().toLowerCase();
    const all = [...state.items.convs.map(c => ({ ...c, kind: c.kind })), ...state.items.channels.map(c => ({ ...c, kind: 'channel' }))];
    const shown = all.filter(it => !term || (it.kind === 'channel' ? `${it.code} announcements` : `${it.other.name} ${it.classTag || ''}`).toLowerCase().includes(term))
        .sort((a, b) => lastActivity(b).localeCompare(lastActivity(a)));
    let html = shown.length ? `<ul class="divide-y divide-gray-100">${shown.map(rowHtml).join('')}</ul>` : '';
    if (term) {
        html += `<h4 class="text-[11px] font-bold text-gray-600 uppercase tracking-wider mt-4 mb-1 px-1">People</h4>`;
        html += people === undefined ? '<p class="text-sm text-gray-500 px-1 py-2">Searching...</p>'
            : people.length ? `<ul class="divide-y divide-gray-100">${people.map(c => `<li><button type="button" data-contact="${esc(c.id)}" class="w-full text-left flex items-center gap-3 py-2 px-1 min-h-[56px] hover:bg-gray-50">${avatar(c, 'w-10 h-10')}<span class="min-w-0"><span class="block font-semibold text-gray-800 truncate">${esc(shortName(c.name))}</span><span class="block text-xs text-gray-600 truncate">${esc(c.classes.join(', '))}</span></span></button></li>`).join('')}</ul>`
            : '<p class="text-sm text-gray-500 px-1 py-2">Nobody found in your classes.</p>';
        if (state.hits && state.hits.length) {
            html += `<h4 class="text-[11px] font-bold text-gray-600 uppercase tracking-wider mt-4 mb-1 px-1">Messages</h4><ul class="divide-y divide-gray-100">${state.hits.map(h => {
                const c = state.items.convs.find(x => x.convId === h.convId);
                if (!c) return '';
                return `<li><button type="button" data-conv="${esc(h.convId)}" class="w-full text-left flex items-center gap-3 py-2 px-1 min-h-[56px] hover:bg-gray-50">${avatar(c.other, 'w-10 h-10')}<span class="min-w-0 flex-1"><span class="flex items-baseline gap-2"><span class="font-semibold text-gray-800 truncate">${esc(shortName(c.other.name))}</span><span class="ml-auto text-xs text-gray-600 shrink-0">${esc(when(h.createdAt))}</span></span><span class="block text-sm text-gray-700 truncate">${h.mine ? 'You: ' : ''}${esc(h.snippet)}</span></span></button></li>`;
            }).join('')}</ul>`;
        }
    } else if (!shown.length) {
        html = emptyState({ icon: 'fa-regular fa-envelope-open', title: 'No messages yet', hint: `Search for ${isLecturer() ? 'a student of your classes' : 'a lecturer or classmate'} to start a chat.` });
    }
    if (box.dataset.sig === html) return;   // nothing changed: do not repaint (no flicker, keeps the scroll place)
    const keep = box.scrollTop;
    box.dataset.sig = html;
    box.innerHTML = html;
    box.scrollTop = keep;
};

const loadList = async (quiet) => {
    try {
        const [inbox, bulletin] = await Promise.all([apiFetch('/api/inbox'), apiFetch('/api/bulletin').catch(() => null)]);
        state.items = { convs: inbox.conversations, channels: Bulletin.channels(bulletin) };
        paintBadge((inbox.unread || 0) + state.items.channels.reduce((a, c) => a + c.unread, 0));
        if (state.view === 'list') paintList(state.query.trim() ? state.people : undefined);
    } catch (e) {
        const box = q('#inboxBody');
        if (!quiet && box) box.innerHTML = `<p class="text-sm text-red-700 p-4 text-center">${esc(e.message)} <button type="button" id="inboxRetry" class="underline font-bold min-h-[44px]">Try again</button></p>`;
    }
};

let searchT = null;
const onSearch = (value) => {
    state.query = value; state.people = undefined; state.hits = [];
    paintList();
    clearTimeout(searchT);
    if (!value.trim()) return;
    searchT = setTimeout(async () => {
        try {
            const d = await apiFetch(`/api/message-contacts?q=${encodeURIComponent(value.trim())}`);
            if (state.query !== value) return;
            state.people = d.contacts; paintList(state.people);
            apiFetch(`/api/message-search?q=${encodeURIComponent(value.trim())}`).then(r => { if (state.query === value) { state.hits = r.hits || []; paintList(state.people); } }).catch(() => {});
        } catch (e) { if (state.query === value) { state.people = []; paintList([]); } }
    }, 250);
};

const showList = async () => {
    state.view = 'list'; state.convId = null; state.channel = null; stopTimer();
    state.o.panel.innerHTML = `${header('<i class="fa-solid fa-envelope text-blue-600 mr-2" aria-hidden="true"></i>Inbox', null, 'close')}
        <div class="flex items-center gap-2 mb-3 shrink-0">
            <div class="relative flex-1"><i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden="true"></i>
                <label for="inboxSearch" class="sr-only">Search chats and people</label>
                <input id="inboxSearch" type="search" autocomplete="off" placeholder="Search" value="${esc(state.query)}" class="w-full min-h-[44px] rounded-full bg-gray-100 border border-transparent focus:border-blue-400 focus:bg-white pl-10 pr-4" style="font-size:16px;padding-left:2.5rem;-webkit-appearance:none;appearance:none"></div>
            ${isLecturer() ? '<button type="button" id="colBtn" aria-label="Colleagues" class="relative min-w-[44px] min-h-[44px] rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 shrink-0"><i class="fa-solid fa-user-group" aria-hidden="true"></i><span id="colBadge" class="hidden absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[11px] font-bold leading-[18px] text-center"></span></button>' : ''}
            ${isLecturer() ? '<button type="button" id="annCompose" aria-label="New announcement" class="min-w-[44px] min-h-[44px] rounded-full bg-blue-600 hover:bg-blue-700 text-white shrink-0"><i class="fa-solid fa-bullhorn" aria-hidden="true"></i></button>' : ''}
        </div>
        <div id="pushRow" class="shrink-0"></div>
        <div id="inboxBody" class="flex-1 overflow-y-auto" aria-live="polite"><p class="text-sm text-gray-500 p-4 text-center">Loading...</p></div>`;
    Push.row(q('#pushRow'));
    if (isLecturer()) apiFetch('/api/inbox-unread').then(d => { const b = q('#colBadge'); if (b && d.requests) { b.textContent = String(d.requests); b.classList.remove('hidden'); b.parentElement.setAttribute('aria-label', `Colleagues, ${d.requests} request${d.requests === 1 ? '' : 's'}`); } }).catch(() => {});
    await loadList(false);
    if (state.view !== 'list') return;   // the person already opened a chat while the list was loading
    stopList();
    state.listTimer = setInterval(() => { if (!document.hidden && state.view === 'list' && (!Live.connected || ++state.listTick % 3 === 0)) loadList(true); }, 20000);   // live: only a safety check every minute
};

const showChannel = (classId, code) => {
    state.view = 'channel'; state.channel = { id: classId, code }; stopList();
    state.o.panel.innerHTML = `${header(`${esc(code)} announcements`, null, 'list')}<div id="inboxBody" class="flex-1 min-h-0 flex flex-col"></div>`;
    Bulletin.renderClass(q('#inboxBody'), classId, code, pollBadge);
};

const showColleagues = () => {
    state.view = 'colleagues'; stopList();
    state.o.panel.innerHTML = `${header('<i class="fa-solid fa-user-group text-blue-600 mr-2" aria-hidden="true"></i>Colleagues', null, 'list')}<div id="inboxBody" class="flex-1 min-h-0 flex flex-col"></div>`;
    Colleagues.render(q('#inboxBody'), {
        avatar, onChange: pollBadge,
        onMessage: async (id) => { try { openThread((await apiPost('/api/conversation-start', { userId: id })).convId); } catch (err) { UI.error(err.message); } }
    });
};

const showCompose = () => {
    state.view = 'compose'; stopList();
    state.o.panel.innerHTML = `${header('New announcement', null, 'list')}<div id="inboxBody" class="flex-1 min-h-0 flex flex-col"></div>`;
    Bulletin.compose(q('#inboxBody'), pollBadge, { onDone: showList });
};

// ---- the thread
const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const planCard = (m) => !m.plan ? '' : m.plan.gone || !m.plan.id
    ? `<div class="mt-1 rounded-lg px-2 py-1.5 text-sm italic ${m.mine ? 'bg-blue-700' : 'bg-white border border-gray-200'}">This Course Plan is no longer available.</div>`
    : `<div class="mt-1 rounded-lg px-2 py-2 ${m.mine ? 'bg-blue-700' : 'bg-white border border-gray-200 text-gray-900'}"><span class="flex items-center gap-2 font-bold"><i class="fa-solid fa-clipboard-list shrink-0" aria-hidden="true"></i><span class="min-w-0 break-words">${esc(m.plan.name)}</span></span>${m.plan.code ? `<span class="block text-xs mt-0.5">${esc(m.plan.code)}</span>` : ''}
        ${m.mine ? '<span class="block text-xs mt-1">Shared with this colleague</span>' : `<button type="button" data-plancopy="${esc(m.plan.id)}" class="mt-2 min-h-[44px] px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold">Copy to my plans</button>`}</div>`;
// reaction chips under each of the newest messages (the server sends the last 60 messages' reactions on every poll)
const paintReactions = (map) => {
    const box = q('#inboxThread');
    if (!box) return;
    box.querySelectorAll('[data-rx]').forEach(el => {
        const list = (map && map[el.dataset.rx]) || [];
        const html = list.map(r => `<button type="button" data-chip="${el.dataset.rx}" data-emoji="${r.emoji}" aria-label="${r.emoji} ${r.count}${r.mine ? ', yours. Tap to remove' : ''}" ${state.canReact ? '' : 'disabled'} class="min-h-[44px] -my-2 px-1 inline-flex items-center"><span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-white text-gray-800 border ${r.mine ? 'border-blue-500' : 'border-gray-300'}">${r.emoji} ${r.count}</span></button>`).join('');
        if (el.dataset.sig !== html) { el.dataset.sig = html; el.innerHTML = html; }
    });
};
const react = async (msgId, emoji) => { try { await apiPost('/api/message-react', { msgId: Number(msgId), emoji }); await fetchThread(false); } catch (err) { UI.error(err.message); } };

const bubble = (m) => {
    if (m.system) return `<p class="text-center my-2" data-msg="${m.id}"><span class="inline-block px-3 py-1 rounded-full bg-gray-100 text-xs font-semibold text-gray-700">${esc(m.body)}</span></p>`;
    const files = m.files.map(f => `<button type="button" data-file="${esc(f.fileId)}" data-name="${esc(f.name)}" class="flex items-center gap-2 mt-1 px-2 min-h-[44px] rounded-lg ${m.mine ? 'bg-blue-700' : 'bg-white border border-gray-200'} text-left max-w-full"><i class="fa-solid fa-file shrink-0" aria-hidden="true"></i><span class="min-w-0"><span class="block text-sm font-semibold truncate">${esc(f.name)}</span><span class="block text-[11px] opacity-80">${kb(f.size || 0)} - tap to download</span></span></button>`).join('');
    const body = m.deleted ? '<span class="italic opacity-80">Message deleted</span>' : (m.body ? `<span class="whitespace-pre-wrap break-words">${esc(m.body)}</span>` : '');
    return `<div class="flex ${m.mine ? 'justify-end' : 'justify-start'} mb-2" data-msg="${m.id}">
        <div class="max-w-[85%] rounded-2xl px-3 py-2 ${m.mine ? 'bg-blue-600 text-white rounded-br-sm' : 'bg-gray-100 text-gray-900 rounded-bl-sm'}">
            ${state.kind === 'group' && !m.mine && m.senderName ? `<span class="block text-xs font-bold text-violet-800 mb-0.5">${esc(shortName(m.senderName))}</span>` : ''}${body}${planCard(m)}${files}
            <div data-rx="${m.id}" class="flex flex-wrap gap-x-1"></div>
            <div class="flex items-center gap-2 mt-1 text-[11px] ${m.mine ? 'text-white' : 'text-gray-700'}"><span>${esc(when(m.at))}</span>${state.canReact && !m.deleted ? `<button type="button" data-react="${m.id}" aria-label="React to this message" class="min-w-[32px] min-h-[32px] -my-1.5 opacity-80 hover:opacity-100"><i class="fa-regular fa-face-smile" aria-hidden="true"></i></button>` : ''}${m.mine && !m.deleted ? `<button type="button" data-del="${m.id}" aria-label="Delete this message" class="ml-auto min-w-[32px] min-h-[32px] -my-1.5 -mr-1 opacity-80 hover:opacity-100"><i class="fa-regular fa-trash-can" aria-hidden="true"></i></button>` : ''}</div>
        </div></div>`;
};

// Read receipts: under the newest message each other person has read, their small photo; tap = everyone who has seen that message
const miniAvatar = (p) => avatar(p, 'w-5 h-5 ring-2 ring-white', 'text-[10px]');
const paintReceipts = (people) => {
    const box = q('#inboxThread');
    if (!box) return;
    const ids = [...box.querySelectorAll('[data-msg]')].map(n => Number(n.dataset.msg));
    const anchors = new Map();
    for (const p of (people || []).filter(x => !x.me)) {
        const a = ids.filter(id => id <= p.read).pop();
        if (a) anchors.set(a, [...(anchors.get(a) || []), p]);
    }
    const sig = JSON.stringify([...anchors].map(([id, l]) => [id, l.map(p => p.id || p.name)]));
    if (box.dataset.rsig === sig && box.querySelectorAll('[data-rcpt]').length === anchors.size) return;   // unchanged: leave the "seen" marks alone
    box.dataset.rsig = sig;
    box.querySelectorAll('[data-rcpt]').forEach(n => n.remove());
    for (const [id, list] of anchors) {
        const el = box.querySelector(`[data-msg="${id}"]`);
        if (!el) continue;
        const names = list.map(p => shortName(p.name)).join(', ');
        el.insertAdjacentHTML('afterend', `<div data-rcpt="${id}" class="flex justify-end -mt-1 mb-1 pr-1"><button type="button" data-seenby="${id}" aria-label="Seen by ${esc(names)}" class="flex items-center min-h-[44px] -my-3 px-1"><span class="flex -space-x-1.5">${list.slice(0, 4).map(miniAvatar).join('')}</span>${list.length > 4 ? `<span class="ml-1 text-[11px] font-bold text-gray-700">+${list.length - 4}</span>` : ''}</button></div>`);
    }
};

const openSheet = (title, rowsHtml) => {
    closeSheet();
    const p = state.o.panel;
    p.insertAdjacentHTML('beforeend', `<div id="inboxSheetBg" class="absolute inset-0 bg-gray-900/40 z-20"></div>
        <div id="inboxSheet" role="dialog" aria-label="${esc(title)}" class="absolute inset-x-0 bottom-0 z-30 bg-white rounded-t-2xl shadow-2xl p-4 max-h-[60%] overflow-y-auto">
            <div class="flex items-center mb-2"><h4 class="flex-1 font-bold text-gray-800">${esc(title)}</h4><button type="button" id="inboxSheetClose" aria-label="Close" class="min-w-[44px] min-h-[44px] text-gray-500"><i class="fa-solid fa-xmark text-lg" aria-hidden="true"></i></button></div>${rowsHtml}</div>`);
};
const closeSheet = () => { const p = state.o && state.o.panel; if (!p) return; p.querySelector('#inboxSheet')?.remove(); p.querySelector('#inboxSheetBg')?.remove(); };

const appendMessages = (messages, replace) => {
    const box = q('#inboxThread');
    if (!box) return;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
    if (replace) { box.innerHTML = ''; state.lastDay = ''; delete box.dataset.rsig; }
    let html = '';
    for (const m of messages) {
        if (box.querySelector(`[data-msg="${m.id}"]`)) continue;
        const d = day(m.at);
        if (d !== state.lastDay) { html += `<p class="text-center text-[11px] font-bold text-gray-600 my-3">${esc(d)}</p>`; state.lastDay = d; }
        html += bubble(m);
        state.lastId = Math.max(state.lastId, m.id);
    }
    if (html) box.insertAdjacentHTML('beforeend', html);
    if (replace && !messages.length) box.innerHTML = '<p class="text-center text-sm text-gray-600 mt-8">No messages yet. Say hello.</p>';
    else box.querySelector('p.mt-8')?.remove();
    if (replace || (html && near)) box.scrollTop = box.scrollHeight;
};

const renderPending = () => {
    const el = q('#inboxPending');
    if (!el) return;
    el.innerHTML = state.pending.map((f, i) => `<span class="inline-flex items-center gap-1 pl-2 pr-1 min-h-[36px] rounded-full bg-gray-100 text-sm"><i class="fa-solid fa-paperclip text-gray-500" aria-hidden="true"></i><span class="max-w-[140px] truncate">${esc(f.name)}</span><button type="button" data-unattach="${i}" aria-label="Remove ${esc(f.name)}" class="min-w-[32px] min-h-[32px] text-gray-500"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></span>`).join(' ');
    el.classList.toggle('hidden', !state.pending.length);
};

// One request at a time: a live event, the timer and a send can all ask at once; the extra asks become ONE more run afterwards.
let threadBusy = false, threadAgain = false;
const fetchThread = async (initial) => {
    if (!state.convId) return;
    if (threadBusy && !initial) { threadAgain = true; return; }
    threadBusy = true;
    try { await fetchThreadNow(initial); }
    finally { threadBusy = false; if (threadAgain) { threadAgain = false; fetchThread(false).catch(() => {}); } }
};
const fetchThreadNow = async (initial) => {
    const id = state.convId;
    const d = await apiFetch(`/api/conversation?convId=${encodeURIComponent(id)}${initial ? '' : `&after=${state.lastId}`}`);
    if (id !== state.convId || state.view !== 'thread') return;
    state.conv = d;
    state.canReact = d.myRole === 'member' && !d.left;
    if (initial) {
        state.lastId = 0;
        state.kind = d.kind === 'group' ? 'group' : 'direct';
        const group = state.kind === 'group';
        const hd = q('#inboxHdr');
        if (hd) hd.innerHTML = header(esc(group ? d.other.name : shortName(d.other.name)), { avatar: d.other, text: group ? `${d.members.length} students${d.classTag ? ' - ' + esc(d.classTag) : ''}` : d.kind === 'peer' && d.myRole === 'observer' ? `Conversation between students${d.classTag ? ' - ' + esc(d.classTag) : ''}` : `${d.other.role === 'lecturer' ? 'Lecturer' : 'Student'}${d.classTag ? ' - ' + esc(d.classTag) : ''}` }, 'list', true);
        const foot = q('#inboxFoot'), form = q('#inboxForm');
        const readOnly = (group && (d.myRole === 'observer' || d.left)) || (d.kind === 'peer' && d.myRole === 'observer');
        if (form) form.classList.toggle('hidden', readOnly);
        if (foot) {
            foot.classList.toggle('hidden', !readOnly);
            foot.innerHTML = d.left ? '<p class="text-sm text-gray-600 py-2">You are no longer in this group. You can read what was said before you left.</p>'
                : readOnly && !group ? '<p class="text-sm text-gray-600 py-2">You are reading this conversation.</p>'
                : readOnly ? '<button type="button" id="inboxJoin" class="min-h-[44px] px-4 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-bold text-sm">Join chat to write</button>' : '';
        }
    }
    appendMessages(d.messages, initial);
    paintReactions(d.reactions);
    paintReceipts(d.people);
    const pb = q('#inboxPlan'); if (pb) pb.classList.toggle('hidden', !(isLecturer() && d.kind === 'direct' && d.other && d.other.role === 'lecturer' && state.canReact));
    if (d.messages.some(m => !m.mine && m.id > d.myRead)) { apiPost('/api/conversation-read', { convId: id }).then(pollBadge).catch(() => {}); }
};

const openThread = async (convId) => {
    state.view = 'thread'; state.kind = 'direct'; state.convId = convId; state.pending = []; state.lastId = 0; stopTimer(); stopList();
    state.o.panel.innerHTML = `<div id="inboxHdr">${header('Message', null, 'list')}</div>
        <div id="inboxThread" class="flex-1 overflow-y-auto px-1" aria-live="polite" tabindex="0" aria-label="Conversation"></div>
        <div id="inboxPending" class="hidden flex flex-wrap gap-2 pt-2 shrink-0"></div>
        <div id="inboxFoot" class="hidden pt-2 shrink-0 border-t mt-2 text-center"></div>
        <form id="inboxForm" class="flex items-end gap-2 pt-2 shrink-0 border-t mt-2">
            <input id="inboxFile" type="file" multiple accept="${ACCEPT}" class="hidden">
            <button type="button" id="inboxAttach" aria-label="Attach a file" class="min-w-[44px] min-h-[44px] rounded-full text-gray-600 hover:bg-gray-100"><i class="fa-solid fa-paperclip text-lg" aria-hidden="true"></i></button>
            <button type="button" id="inboxPlan" aria-label="Send a Course Plan" class="hidden min-w-[44px] min-h-[44px] rounded-full text-gray-600 hover:bg-gray-100"><i class="fa-solid fa-clipboard-list text-lg" aria-hidden="true"></i></button>
            <label for="inboxText" class="sr-only">Message</label>
            <textarea id="inboxText" rows="1" maxlength="4000" placeholder="Type a message" class="flex-1 border border-gray-300 rounded-2xl px-3 py-2 min-h-[44px] max-h-32 resize-none" style="font-size:16px"></textarea>
            <button type="submit" id="inboxSend" aria-label="Send" class="min-w-[44px] min-h-[44px] rounded-full bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"><i class="fa-solid fa-paper-plane" aria-hidden="true"></i></button>
        </form>`;
    threadBusy = false; threadAgain = false;
    try { await fetchThread(true); }
    catch (e) { const b = q('#inboxThread'); if (b && state.view === 'thread' && state.convId === convId) b.innerHTML = `<p class="text-sm text-red-700 p-4 text-center">${esc(e.message)}</p>`; return; }
    if (state.view !== 'thread' || state.convId !== convId) return;   // the person already went Back or opened another chat
    state.timer = setInterval(() => { if (!document.hidden && (!Live.connected || ++state.thTick % 12 === 0)) fetchThread(false).catch(() => {}); }, 5000);   // live: only a safety check every minute
};

// ---- chat details: who is in it, files, report
const showInfo = async () => {
    const d = state.conv;
    if (!d) return showList();
    state.view = 'info'; stopTimer();
    const group = d.kind === 'group';
    const title = group ? d.other.name : shortName(d.other.name);
    const latest = state.lastId;
    const people = d.people || [];
    const tag = (p) => p.me ? (p.observer ? 'You - lecturer, can read this chat' : 'You') : p.role === 'lecturer' ? (p.observer ? 'Lecturer - can read this chat' : 'Lecturer') : 'Student';
    const readTxt = (p) => (p.read >= latest && latest ? '<span class="text-[11px] font-bold text-green-800 shrink-0"><i class="fa-solid fa-check-double mr-1" aria-hidden="true"></i>Read</span>' : '<span class="text-[11px] text-gray-600 shrink-0">Not yet</span>');
    state.o.panel.innerHTML = `${header(esc(title), null, 'thread')}
        <div class="flex-1 overflow-y-auto">
            <div class="flex flex-col items-center text-center mb-4">${avatar(d.other, 'w-20 h-20', 'text-3xl')}<p class="mt-2 font-bold text-gray-900">${esc(title)}</p><p class="text-xs text-gray-600">${group ? `Group chat${d.classTag ? ' - ' + esc(d.classTag) : ''}` : d.kind === 'peer' && d.myRole === 'observer' ? 'Conversation between students' : `${d.other.role === 'lecturer' ? 'Lecturer' : 'Student'}${d.classTag ? ' - ' + esc(d.classTag) : ''}`}</p></div>
            <h4 class="text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-1 px-1">Members (${people.length})</h4>
            <ul class="divide-y divide-gray-100 mb-4">${people.map(p => `<li class="flex items-center gap-3 py-2 px-1 min-h-[56px]">${avatar(p, 'w-10 h-10')}<span class="min-w-0 flex-1"><span class="block font-semibold text-gray-800 truncate">${esc(shortName(p.name))}</span><span class="block text-xs text-gray-600 truncate">${esc(tag(p))}</span></span>${p.me ? '' : readTxt(p)}</li>`).join('')}</ul>
            <h4 class="text-[11px] font-bold text-gray-600 uppercase tracking-wider mb-1 px-1">Files</h4>
            <div id="inboxFiles" class="mb-4"><p class="text-sm text-gray-500 px-1 py-2">Loading...</p></div>
            <button type="button" id="inboxReport" class="w-full min-h-[44px] rounded-lg border border-red-300 text-red-700 font-bold text-sm mb-4"><i class="fa-regular fa-flag mr-2" aria-hidden="true"></i>Report this chat</button>
        </div>`;
    try {
        const f = await apiFetch(`/api/conversation-files?convId=${encodeURIComponent(state.convId)}`);
        const box = q('#inboxFiles');
        if (!box) return;
        box.innerHTML = f.files.length ? f.files.map(x => `<button type="button" data-file="${esc(x.fileId)}" data-name="${esc(x.name)}" class="w-full flex items-center gap-3 px-2 min-h-[56px] rounded-lg hover:bg-gray-50 text-left"><i class="fa-solid fa-file text-gray-500 shrink-0" aria-hidden="true"></i><span class="min-w-0"><span class="block text-sm font-semibold text-gray-800 truncate">${esc(x.name)}</span><span class="block text-[11px] text-gray-600 truncate">${kb(x.size || 0)} - ${esc(shortName(x.from))} - ${esc(when(x.at))}</span></span></button>`).join('')
            : '<p class="text-sm text-gray-500 px-1 py-2">No files shared yet.</p>';
    } catch (e) { const box = q('#inboxFiles'); if (box) box.innerHTML = `<p class="text-sm text-red-700 px-1 py-2">${esc(e.message)}</p>`; }
};

const showReport = () => {
    state.view = 'report';
    state.o.panel.innerHTML = `${header('Report this chat', null, 'info')}
        <form id="inboxReportForm" class="flex-1 overflow-y-auto space-y-3" novalidate>
            <p class="text-sm text-gray-700">An Admin will review your report and the messages around it. The other people are not told who reported.</p>
            <fieldset><legend class="text-sm font-semibold text-gray-700 mb-1">Reason</legend>${REASONS.map((r, i) => `<label class="flex items-center gap-3 min-h-[44px] text-sm text-gray-800"><input type="radio" name="repReason" value="${esc(r)}" class="w-5 h-5" ${i === 0 ? 'checked' : ''}> ${esc(r)}</label>`).join('')}</fieldset>
            <div><label for="repNote" class="block text-sm font-semibold text-gray-700 mb-1">Details (optional)</label><textarea id="repNote" rows="4" maxlength="500" class="w-full border border-gray-300 rounded-lg px-3 py-2" style="font-size:16px"></textarea></div>
            <button type="submit" id="repSend" class="w-full min-h-[44px] rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold disabled:opacity-50">Send report</button>
        </form>`;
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
        stickToEnd();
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

const close = () => { stopTimer(); stopList(); clearTimeout(searchT); if (vvOff) { vvOff(); vvOff = null; } state.o = null; state.query = ''; state.people = undefined; pollBadge(); };

export const Inbox = {
    open: async (convId) => {
        if (state.o && state.o.el.isConnected) return;
        state.o = UI.overlay({ id: 'inboxPage', label: 'Messages', z: 90, padClass: 'p-0 sm:p-4', panelClass: 'relative bg-white rounded-none sm:rounded-lg shadow-xl w-full sm:max-w-lg h-full sm:h-[85vh] p-4 sm:p-5 sheet-panel app-page flex flex-col overflow-hidden', html: '', onClose: close });
        const panel = state.o.panel;
        panel.addEventListener('click', async (e) => {
            const t = e.target;
            if (t.closest('#inboxSheetClose') || t.closest('#inboxSheetBg')) return closeSheet();
            const back = t.closest('#inboxBack');
            if (back) {
                if (q('#inboxSheet')) return closeSheet();   // Back first closes an open bottom sheet
                const to = back.dataset.back;
                if (to === 'close') state.o.close(); else if (to === 'list') showList(); else if (to === 'thread') openThread(state.convId); else if (to === 'info') showInfo();
                return;
            }
            if (t.closest('#inboxInfoBtn')) return showInfo();
            if (t.closest('#inboxReport')) return showReport();
            if (t.closest('#annCompose')) return showCompose();
            if (t.closest('#colBtn')) return showColleagues();
            const join = t.closest('#inboxJoin');
            if (join) { join.disabled = true; try { await apiPost('/api/group-chat-join', { convId: state.convId }); await openThread(state.convId); } catch (err) { join.disabled = false; UI.error(err.message); } return; }
            if (t.closest('#inboxRetry')) return showList();
            const ch = t.closest('[data-channel]');
            if (ch) return showChannel(ch.dataset.channel, ch.dataset.code);
            const conv = t.closest('[data-conv]');
            if (conv) return openThread(conv.dataset.conv);
            const contact = t.closest('[data-contact]');
            if (contact) {
                contact.disabled = true;
                try { openThread((await apiPost('/api/conversation-start', { userId: contact.dataset.contact })).convId); }
                catch (err) { contact.disabled = false; UI.error(err.message); }
                return;
            }
            const rb = t.closest('[data-react]');
            if (rb) return openSheet('React', `<div class="flex flex-wrap gap-2">${REACTIONS.map(e => `<button type="button" data-pick="${e}" data-msg="${esc(rb.dataset.react)}" aria-label="React ${e}" class="min-w-[48px] min-h-[48px] rounded-full bg-gray-100 hover:bg-gray-200 text-2xl">${e}</button>`).join('')}</div>`);
            const pk = t.closest('[data-pick]');
            if (pk) { closeSheet(); return react(pk.dataset.msg, pk.dataset.pick); }
            const chip = t.closest('[data-chip]');
            if (chip) return react(chip.dataset.chip, chip.dataset.emoji);
            const pc = t.closest('[data-plancopy]');
            if (pc) { pc.disabled = true; try { await apiPost('/api/plan-copy', { templateId: pc.dataset.plancopy }); UI.success('Copied to your plans (Manage > Course Plans).'); } catch (err) { UI.error(err.message); } pc.disabled = false; return; }
            if (t.closest('#inboxPlan')) {
                let plans = [];
                try { plans = (await apiFetch('/api/plan-templates')).templates || []; } catch (err) { return UI.error(err.message); }
                return openSheet('Send a Course Plan', plans.length ? `<p class="text-xs text-gray-600 mb-2">Sending a plan also shares it with this colleague (they can choose it for a class or copy it).</p>${plans.map(pl => `<button type="button" data-sendplan="${esc(pl.templateId)}" class="w-full text-left flex items-center gap-3 min-h-[48px] px-2 border-b border-gray-100 hover:bg-gray-50"><i class="fa-solid fa-clipboard-list text-emerald-700" aria-hidden="true"></i><span class="min-w-0"><span class="block font-semibold text-gray-800 truncate">${esc(pl.name)}</span><span class="block text-xs text-gray-600">${pl.courseCode ? esc(pl.courseCode) + ' - ' : ''}${pl.topics} topic${pl.topics === 1 ? '' : 's'}</span></span></button>`).join('')}` : '<p class="text-sm text-gray-600">You have no Course Plans yet. Write one in Manage > Course Plans.</p>');
            }
            const sp = t.closest('[data-sendplan]');
            if (sp) { sp.disabled = true; try { await apiPost('/api/message-send', { convId: state.convId, planId: sp.dataset.sendplan }); closeSheet(); await fetchThread(false); stickToEnd(); } catch (err) { sp.disabled = false; UI.error(err.message); } return; }
            const seen = t.closest('[data-seenby]');
            if (seen && state.conv) {
                const id = Number(seen.dataset.seenby);
                const who = (state.conv.people || []).filter(p => !p.me && p.read >= id);
                return openSheet('Seen by', `<ul class="divide-y divide-gray-100">${who.map(p => `<li class="flex items-center gap-3 py-2 min-h-[56px]">${avatar(p, 'w-10 h-10')}<span class="min-w-0"><span class="block font-semibold text-gray-800 truncate">${esc(shortName(p.name))}</span><span class="block text-xs text-gray-600">${p.role === 'lecturer' ? 'Lecturer' : 'Student'}</span></span></li>`).join('')}</ul>`);
            }
            if (t.closest('#inboxAttach')) return q('#inboxFile').click();
            const un = t.closest('[data-unattach]');
            if (un) { state.pending.splice(Number(un.dataset.unattach), 1); return renderPending(); }
            const file = t.closest('[data-file]');
            if (file) return download(file.dataset.file, file.dataset.name, file);
            const del = t.closest('[data-del]');
            if (del && await UI.confirm({ title: 'Delete message', message: 'Delete this message for everyone in the chat?', confirmText: 'Delete', danger: true })) {
                try { await apiPost('/api/message-delete', { msgId: Number(del.dataset.del) }); await fetchThread(true); } catch (err) { UI.error(err.message); }
            }
        });
        panel.addEventListener('change', (e) => {
            if (e.target.id !== 'inboxFile') return;
            for (const f of e.target.files) {
                if (state.pending.length >= MAX_FILES) { UI.error(`Attach up to ${MAX_FILES} files per message.`); break; }
                if (f.size > MAX_FILE) { UI.error(`${f.name} is larger than 4 MB.`); continue; }
                state.pending.push(f);
            }
            e.target.value = ''; renderPending();
        });
        // a photo that fails to load falls back to the initials
        panel.addEventListener('error', (e) => {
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
        panel.addEventListener('focusin', (e) => { if (e.target.id === 'inboxText') setTimeout(stickToEnd, 350); });
        panel.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (e.target.id === 'inboxReportForm') {
                const btn = q('#repSend'); btn.disabled = true;
                try {
                    await apiPost('/api/message-report', { convId: state.convId, reason: (q('input[name="repReason"]:checked') || {}).value, note: q('#repNote').value });
                    UI.success('Report sent. Thank you.'); showInfo();
                } catch (err) { UI.error(err.message); btn.disabled = false; }
                return;
            }
            send();
        });
        panel.addEventListener('input', (e) => {
            if (e.target.id === 'inboxText') { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 128) + 'px'; }
            if (e.target.id === 'inboxSearch') onSearch(e.target.value);
        });
        panel.addEventListener('keydown', (e) => { if (e.target.id === 'inboxText' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(hover: hover)').matches) { e.preventDefault(); send(); } });
        if (convId) openThread(convId); else showList();
    },
    init: () => {
        document.addEventListener('click', (e) => { if (e.target.closest('#inboxBtn')) Inbox.open(); });
        document.addEventListener('inbox-badge-refresh', pollBadge);
        state.badgeTimer = setInterval(() => { Live.ensure(); if (!Live.connected || ++state.badgeTick % 4 === 0) pollBadge(); }, 30000);   // live: only a safety check every 2 minutes
        setInterval(Live.ensure, 10000);
        Live.on((ev) => {
            if (ev.t === 'down') return;
            pollBadge();
            if (!state.o) return;
            if (state.view === 'thread' && (ev.t === 'hello' || ev.convId === state.convId)) fetchThread(false).catch(() => {});
            else if (state.view === 'list') loadList(true);
        });
        Live.ensure();
        document.addEventListener('visibilitychange', () => { if (!document.hidden) pollBadge(); });
        window.addEventListener('focus', pollBadge);
        setTimeout(pollBadge, 1500);
    }
};
