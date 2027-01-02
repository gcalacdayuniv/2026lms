// Colleagues (lecturers): find a lecturer, send/answer requests, message, remove, block. Shown inside the Inbox (js/inbox.js).
// Colleagues.render(el, { avatar, onMessage, onChange }) paints the screen into `el`; Colleagues.list() is used by the Course Plan Share screen.
import { escapeHtml as esc } from './html-utils.js';
import { UI } from './ui-feedback.js';
import { emptyState } from './empty-state.js';
import { apiFetch, apiPost } from './globals.js';

const shortName = (name) => { const p = String(name || '').split(','); return p.length > 1 ? `${p[1].trim()} ${p[0].trim()}` : String(name || ''); };
const btn = (cls, attrs, label, tone = 'gray') => `<button type="button" ${attrs} class="${cls} min-h-[44px] px-3 rounded-lg text-sm font-bold ${tone === 'blue' ? 'bg-blue-600 text-white hover:bg-blue-700' : tone === 'red' ? 'border border-red-300 text-red-700 hover:bg-red-50' : 'border border-gray-300 text-gray-700 hover:bg-gray-50'}">${label}</button>`;

export const Colleagues = {
    list: async () => (await apiFetch('/api/colleagues')).colleagues || [],

    render: async (el, opts = {}) => {
        const avatar = opts.avatar || (() => '');
        let data = { colleagues: [], incoming: [], outgoing: [], blocked: [] }, found = null, term = '', timer = null;
        const row = (p, actions, extra = '') => `<div class="py-2 border-b border-gray-100" data-person="${esc(p.id)}"><div class="flex items-center gap-3">${avatar({ ...p, role: 'lecturer' })}<span class="min-w-0 flex-1 font-semibold text-gray-800 truncate">${esc(shortName(p.name))}</span><span class="flex items-center gap-2 shrink-0">${actions}</span></div>${extra}</div>`;
        const section = (title, rows) => rows ? `<h3 class="text-xs font-bold uppercase tracking-wide text-gray-600 mt-4 mb-1">${title}</h3>${rows}` : '';
        const paint = () => {
            const body = el.querySelector('#colBody');
            if (!body) return;
            if (found) {
                body.innerHTML = found.length ? found.map(p => row(p, p.relation === 'colleague' ? '<span class="text-xs font-bold text-emerald-700">Colleague</span>'
                    : p.relation === 'sent' ? '<span class="text-xs font-bold text-gray-600">Requested</span>'
                    : p.relation === 'received' ? btn('', `data-act="accept" data-id="${esc(p.id)}"`, 'Accept', 'blue')
                    : btn('', `data-act="request" data-id="${esc(p.id)}"`, 'Add', 'blue'))).join('') : emptyState({ icon: 'fa-user-slash', title: 'No lecturer found', hint: 'Try the full name, or the exact Gmail address.' });
                return;
            }
            const inc = data.incoming.map(p => row(p, btn('', `data-act="accept" data-id="${esc(p.id)}"`, 'Accept', 'blue') + btn('', `data-act="decline" data-id="${esc(p.id)}"`, 'Decline'))).join('');
            const out = data.outgoing.map(p => row(p, btn('', `data-act="remove" data-id="${esc(p.id)}"`, 'Cancel'))).join('');
            const mine = data.colleagues.map(p => row(p, btn('', `data-act="message" data-id="${esc(p.id)}"`, 'Message', 'blue') + btn('', `data-act="more" data-id="${esc(p.id)}" aria-expanded="false" aria-label="More for ${esc(shortName(p.name))}"`, '<i class="fa-solid fa-ellipsis" aria-hidden="true"></i>'),
                `<div data-extra class="hidden flex gap-2 pt-2 pl-14">${btn('', `data-act="drop" data-id="${esc(p.id)}" data-name="${esc(shortName(p.name))}"`, 'Remove colleague')}${btn('', `data-act="block" data-id="${esc(p.id)}" data-name="${esc(shortName(p.name))}"`, 'Block', 'red')}</div>`)).join('');
            const blk = data.blocked.map(p => row(p, btn('', `data-act="unblock" data-id="${esc(p.id)}"`, 'Unblock'))).join('');
            body.innerHTML = section('Requests', inc) + section('Sent', out) + section('My colleagues', mine) + section('Blocked', blk)
                || emptyState({ icon: 'fa-user-group', title: 'No colleagues yet', hint: 'Search a lecturer above by name or Gmail and tap Add. Once they accept, you can message them and share Course Plans with them.' });
        };
        const load = async () => { try { data = await apiFetch('/api/colleagues'); } catch (e) { UI.error(e.message || 'Could not load colleagues.'); } paint(); if (opts.onChange) opts.onChange(data); };
        el.innerHTML = `<div class="relative mb-2 shrink-0"><i class="fa-solid fa-magnifying-glass absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" aria-hidden="true"></i>
            <label for="colSearch" class="sr-only">Find a lecturer by name or Gmail</label>
            <input id="colSearch" type="search" autocomplete="off" placeholder="Find a lecturer by name or Gmail" class="w-full min-h-[44px] rounded-full bg-gray-100 border border-transparent focus:border-blue-400 focus:bg-white pl-10 pr-4" style="font-size:16px;padding-left:2.5rem;-webkit-appearance:none;appearance:none"></div>
            <div id="colBody" class="flex-1 overflow-y-auto min-h-0" aria-live="polite"><p class="text-sm text-gray-500 p-4 text-center">Loading...</p></div>`;
        el.querySelector('#colSearch').addEventListener('input', (e) => {
            term = e.target.value.trim(); clearTimeout(timer);
            if (term.length < 2) { found = null; paint(); return; }
            timer = setTimeout(async () => { try { const r = await apiFetch(`/api/colleague-search?q=${encodeURIComponent(term)}`); if (term === e.target.value.trim()) { found = r.people || []; paint(); } } catch (_) { /* keep the last list */ } }, 250);
        });
        const act = async (path, body, msg) => { try { await apiPost(path, body); if (msg) UI.success(msg); if (term.length >= 2) found = (await apiFetch(`/api/colleague-search?q=${encodeURIComponent(term)}`)).people || []; await load(); } catch (e) { UI.error(e.message || 'Something went wrong.'); } };
        el.addEventListener('click', async (e) => {
            const b = e.target.closest('[data-act]');
            if (!b) return;
            const id = b.dataset.id, a = b.dataset.act;
            if (a === 'request') return act('/api/colleague-request', { userId: id }, 'Request sent.');
            if (a === 'accept') return act('/api/colleague-respond', { userId: id, accept: true }, 'You are now colleagues.');
            if (a === 'decline') return act('/api/colleague-respond', { userId: id, accept: false });
            if (a === 'remove') return act('/api/colleague-remove', { userId: id });
            if (a === 'unblock') return act('/api/colleague-block', { userId: id, block: false }, 'Unblocked.');
            if (a === 'message') { if (opts.onMessage) opts.onMessage(id); return; }
            if (a === 'more') { const x = b.closest('[data-person]').querySelector('[data-extra]'); if (x) { x.classList.toggle('hidden'); b.setAttribute('aria-expanded', String(!x.classList.contains('hidden'))); } return; }
            if (a === 'drop' || a === 'block') {
                const name = b.dataset.name, drop = a === 'drop';
                const ok = await UI.confirm({ title: `${drop ? 'Remove' : 'Block'} ${name}?`, message: drop ? 'You will no longer be colleagues: no new messages, and they are not listed when you share a plan. Old messages stay readable.' : 'They cannot find you, send requests or message you. They are not told.', confirmText: drop ? 'Remove' : 'Block', danger: true });
                if (ok) return act(drop ? '/api/colleague-remove' : '/api/colleague-block', drop ? { userId: id } : { userId: id, block: true }, drop ? 'Removed.' : 'Blocked.');
            }
        });
        await load();
    }
};
