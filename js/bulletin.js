// js/bulletin.js
// Announcements inside the Inbox: each class has an "Announcements" row in the one Inbox list; opening it shows that class's posts
// (worker/announcements.js). A post for "all my classes" shows under every class of its lecturer.
// Student: read-only, pinned first, "New" chips, marked read when shown. Lecturer: own posts with "Seen by N of M", pin, delete, and the
// New announcement form (class, title, text, pin, hide after, files). All text is escaped.
import { escapeHtml as esc } from './html-utils.js';
import { UI } from './ui-feedback.js';
import { emptyState } from './empty-state.js';
import { apiFetch, apiPost, fileToBase64 } from './globals.js';
import { saveFromApi } from './file-save.js';

const MAX_FILE = 4 * 1024 * 1024, MAX_FILES = 3;
const ACCEPT = '.png,.jpg,.jpeg,.gif,.webp,.heic,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.zip';
const when = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' }) : ''; };
const kb = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const chip = (cls, text) => `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${cls}">${text}</span>`;

const fileButtons = (p) => (p.files || []).map(f => `<button type="button" data-ann-file="${esc(f.fileId)}" data-name="${esc(f.name)}" class="flex items-center gap-2 mt-2 px-3 min-h-[44px] rounded-lg bg-gray-50 border border-gray-200 text-left max-w-full"><i class="fa-solid fa-file text-gray-500 shrink-0" aria-hidden="true"></i><span class="min-w-0"><span class="block text-sm font-semibold text-gray-800 truncate">${esc(f.name)}</span><span class="block text-[11px] text-gray-600">${kb(f.size || 0)} - tap to download</span></span></button>`).join('');

const card = (p, lecturer, fresh) => `<article class="rounded-xl border ${p.pinned ? 'border-amber-300 bg-amber-50' : 'border-gray-200 bg-white'} p-3 mb-3" data-ann="${esc(p.id)}">
    <div class="flex items-start gap-2"><h4 class="flex-1 font-bold text-gray-900 break-words">${p.pinned ? '<i class="fa-solid fa-thumbtack text-amber-700 mr-1" aria-label="Pinned"></i>' : ''}${esc(p.title)}</h4>${fresh ? chip('bg-red-600 text-white', 'New') : ''}</div>
    <p class="text-xs text-gray-600 mt-0.5">${lecturer ? (p.allClasses ? 'For all my classes' : '') : esc(p.author || '')}${lecturer && p.allClasses || !lecturer ? ' - ' : ''}${esc(when(p.createdAt))}${p.expiresAt && !p.expired ? ` - hides after ${esc(when(p.expiresAt))}` : ''}</p>
    ${p.expired ? `<p class="mt-1">${chip('bg-gray-200 text-gray-800', 'Hidden from students (expired)')}</p>` : ''}
    ${p.body ? `<p class="text-sm text-gray-800 mt-2 whitespace-pre-wrap break-words">${esc(p.body)}</p>` : ''}
    ${fileButtons(p)}
    ${lecturer ? `<div class="flex items-center gap-2 mt-3 pt-2 border-t border-gray-100"><span class="text-xs font-semibold text-gray-700 flex-1">Seen by ${p.seen} of ${p.total}</span>
        <button type="button" data-ann-pin="${esc(p.id)}" data-pinned="${p.pinned ? 1 : 0}" class="min-h-[44px] px-3 rounded-lg text-sm font-semibold text-gray-700 hover:bg-gray-100">${p.pinned ? 'Unpin' : 'Pin'}</button>
        <button type="button" data-ann-del="${esc(p.id)}" data-all="${p.allClasses ? 1 : 0}" class="min-h-[44px] px-3 rounded-lg text-sm font-semibold text-red-700 hover:bg-red-50">Delete</button></div>` : ''}
</article>`;

// posts of one class, from the /api/bulletin payload
const postsOf = (d, classId) => d.role === 'lecturer'
    ? d.posts.filter(p => p.courseId === classId || p.allClasses)
    : d.posts.filter(p => (p.appliesTo || []).some(c => c.id === classId));

export const Bulletin = {
    // One row per class that has posts, for the Inbox list: { id, code, unread, lastAt, lastTitle }
    channels: (d) => {
        if (!d || !d.posts) return [];
        const out = new Map();
        const add = (cls, p) => {
            const c = out.get(cls.id) || { id: cls.id, code: cls.code, unread: 0, lastAt: '', lastTitle: '' };
            if (!p.read && d.role !== 'lecturer') c.unread++;
            if (String(p.createdAt) > c.lastAt) { c.lastAt = p.createdAt; c.lastTitle = p.title; }
            out.set(cls.id, c);
        };
        for (const p of d.posts) {
            const targets = d.role === 'lecturer' ? (p.allClasses ? d.classes : d.classes.filter(c => c.id === p.courseId)) : (p.appliesTo || []);
            targets.forEach(c => add(c, p));
        }
        return [...out.values()];
    },

    // Draw one class's announcements into `body`; `refreshBadge()` runs after posts are marked read.
    renderClass: async (body, classId, code, refreshBadge) => {
        body.innerHTML = '<p class="text-sm text-gray-500 p-4 text-center">Loading...</p>';
        let d;
        try { d = await apiFetch('/api/bulletin'); }
        catch (e) { body.innerHTML = `<p class="text-sm text-red-700 p-4 text-center">${esc(e.message)}</p>`; return; }
        if (!body.isConnected) return;
        const lecturer = d.role === 'lecturer';
        const posts = postsOf(d, classId);
        const fresh = new Set(lecturer ? [] : posts.filter(p => !p.read).map(p => p.id));
        body.innerHTML = `${lecturer ? '<button type="button" id="annNew" class="w-full min-h-[44px] mb-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shrink-0"><i class="fa-solid fa-bullhorn mr-2" aria-hidden="true"></i>New announcement</button>' : ''}
            <div class="flex-1 overflow-y-auto" id="annList">${posts.length ? posts.map(p => card(p, lecturer, fresh.has(p.id))).join('') : emptyState({ icon: 'fa-solid fa-bullhorn', title: 'No announcements', hint: lecturer ? 'Tap New announcement to post to this class.' : 'Announcements from your lecturer show here.' })}</div>`;
        if (fresh.size) apiPost('/api/announcement-read', { annIds: [...fresh] }).then(() => refreshBadge && refreshBadge()).catch(() => {});
        const again = () => Bulletin.renderClass(body, classId, code, refreshBadge);

        body.onclick = async (e) => {
            const t = e.target;
            const file = t.closest('[data-ann-file]');
            if (file) { file.disabled = true; try { await saveFromApi(`/api/announcement-file?fileId=${encodeURIComponent(file.dataset.annFile)}`, file.dataset.name); } catch (err) { UI.error(err.message); } file.disabled = false; return; }
            if (t.closest('#annNew')) return Bulletin.form(body, d.classes, refreshBadge, { classId, onDone: again });
            const pin = t.closest('[data-ann-pin]');
            if (pin) { try { await apiPost('/api/announcement-pin', { annId: pin.dataset.annPin, pinned: pin.dataset.pinned !== '1' }); again(); } catch (err) { UI.error(err.message); } return; }
            const del = t.closest('[data-ann-del]');
            if (del && await UI.confirm({ title: 'Delete announcement', message: del.dataset.all === '1' ? 'This post is for all your classes. It will be removed from every class.' : 'Students will no longer see it.', confirmText: 'Delete', danger: true })) {
                try { await apiPost('/api/announcement-delete', { annId: del.dataset.annDel }); again(); } catch (err) { UI.error(err.message); }
            }
        };
    },

    // The compose icon in the Inbox list: fetch my classes, then show the form.
    compose: async (body, refreshBadge, opts) => {
        body.innerHTML = '<p class="text-sm text-gray-500 p-4 text-center">Loading...</p>';
        try { const d = await apiFetch('/api/bulletin'); Bulletin.form(body, d.classes, refreshBadge, opts); }
        catch (e) { body.innerHTML = `<p class="text-sm text-red-700 p-4 text-center">${esc(e.message)}</p>`; }
    },

    form: (body, classes, refreshBadge, opts = {}) => {
        const pending = [];
        body.onclick = null;
        body.innerHTML = `<form id="annForm" class="flex-1 overflow-y-auto space-y-3" novalidate>
            <div><label for="annClass" class="block text-sm font-semibold text-gray-700 mb-1">Send to</label>
                <select id="annClass" class="w-full border border-gray-300 rounded-lg px-3 min-h-[44px] bg-white" style="font-size:16px"><option value="">All my classes</option>${classes.map(c => `<option value="${esc(c.id)}" ${c.id === opts.classId ? 'selected' : ''}>${esc(c.code)}</option>`).join('')}</select></div>
            <div><label for="annTitle" class="block text-sm font-semibold text-gray-700 mb-1">Title</label><input id="annTitle" maxlength="120" class="w-full border border-gray-300 rounded-lg px-3 min-h-[44px]" style="font-size:16px"><p id="annTitleErr" class="text-sm text-red-700 mt-1 hidden" role="alert"></p></div>
            <div><label for="annText" class="block text-sm font-semibold text-gray-700 mb-1">Message (optional)</label><textarea id="annText" rows="5" maxlength="4000" class="w-full border border-gray-300 rounded-lg px-3 py-2" style="font-size:16px"></textarea></div>
            <div><label for="annExpires" class="block text-sm font-semibold text-gray-700 mb-1">Hide after (optional)</label><input id="annExpires" type="date" class="w-full border border-gray-300 rounded-lg px-3 min-h-[44px]" style="font-size:16px"></div>
            <label class="flex items-center gap-3 min-h-[44px] text-sm font-semibold text-gray-700"><input id="annPin" type="checkbox" class="w-5 h-5"> Pin to the top</label>
            <div><input id="annFile" type="file" multiple accept="${ACCEPT}" class="hidden"><button type="button" id="annAttach" class="min-h-[44px] px-3 rounded-lg border border-gray-300 text-sm font-semibold text-gray-700"><i class="fa-solid fa-paperclip mr-2" aria-hidden="true"></i>Attach files (optional)</button><div id="annPending" class="flex flex-wrap gap-2 mt-2"></div></div>
            <div class="flex gap-2 pt-2"><button type="button" id="annCancel" class="flex-1 min-h-[44px] rounded-lg border border-gray-300 font-semibold text-gray-700">Cancel</button><button type="submit" id="annPost" class="flex-1 min-h-[44px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold disabled:opacity-50">Post</button></div>
        </form>`;
        const $ = (s) => body.querySelector(s);
        const done = () => (opts.onDone ? opts.onDone() : null);
        const paint = () => { $('#annPending').innerHTML = pending.map((f, i) => `<span class="inline-flex items-center gap-1 pl-2 pr-1 min-h-[36px] rounded-full bg-gray-100 text-sm"><span class="max-w-[160px] truncate">${esc(f.name)}</span><button type="button" data-ann-unattach="${i}" aria-label="Remove ${esc(f.name)}" class="min-w-[32px] min-h-[32px] text-gray-600"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></span>`).join(''); };
        $('#annAttach').onclick = () => $('#annFile').click();
        $('#annCancel').onclick = done;
        $('#annFile').onchange = (e) => {
            for (const f of e.target.files) {
                if (pending.length >= MAX_FILES) { UI.error(`Attach up to ${MAX_FILES} files.`); break; }
                if (f.size > MAX_FILE) { UI.error(`${f.name} is larger than 4 MB.`); continue; }
                pending.push(f);
            }
            e.target.value = ''; paint();
        };
        $('#annPending').onclick = (e) => { const b = e.target.closest('[data-ann-unattach]'); if (b) { pending.splice(Number(b.dataset.annUnattach), 1); paint(); } };
        $('#annForm').onsubmit = async (e) => {
            e.preventDefault();
            const title = $('#annTitle').value.trim(), err = $('#annTitleErr');
            err.classList.toggle('hidden', !!title);
            if (!title) { err.textContent = 'Give the announcement a title.'; $('#annTitle').focus(); return; }
            const btn = $('#annPost'); btn.disabled = true;
            try {
                const files = await Promise.all(pending.map(async f => ({ name: f.name, mimeType: f.type || 'application/octet-stream', base64: await fileToBase64(f) })));
                await apiPost('/api/announcement-post', { courseId: $('#annClass').value || null, title, body: $('#annText').value, pinned: $('#annPin').checked, expiresOn: $('#annExpires').value || null, files });
                UI.success('Announcement posted.');
                done();
            } catch (er) { UI.error(er.message); btn.disabled = false; }
        };
        $('#annTitle').focus();
    }
};
