// js/message-reports.js
// Manage > Message reports (Admin only): reports sent from a chat's details page, each with the reported message and the few before it.
// GET /api/message-reports, POST /api/message-report-handle (worker/messages.js).
import { escapeHtml as esc } from './html-utils.js';
import { UI } from './ui-feedback.js';
import { emptyState } from './empty-state.js';
import { apiFetch, apiPost } from './globals.js';

const when = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : ''; };
const shortName = (name) => { const p = String(name || '').split(','); return p.length > 1 ? `${p[1].trim()} ${p[0].trim()}` : String(name || ''); };

const card = (r) => `<article class="rounded-xl border ${r.handled ? 'border-gray-200 bg-gray-50' : 'border-red-200 bg-white'} p-3 mb-3" data-report="${esc(r.id)}">
    <div class="flex items-start gap-2"><h4 class="flex-1 font-bold text-gray-900">${esc(r.reason)}</h4><span class="inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${r.handled ? 'bg-green-100 text-green-900' : 'bg-red-600 text-white'}">${r.handled ? 'Handled' : 'Open'}</span></div>
    <p class="text-xs text-gray-600">${esc(r.chat)} - reported by ${esc(shortName(r.reporter))} - ${esc(when(r.at))}</p>
    ${r.note ? `<p class="text-sm text-gray-800 mt-2 whitespace-pre-wrap break-words">${esc(r.note)}</p>` : ''}
    ${r.context.length ? `<div class="mt-2 rounded-lg bg-gray-100 p-2 text-sm">${r.context.map(m => `<p class="${m.id === r.reportedMsgId ? 'font-bold text-red-800' : 'text-gray-800'} break-words"><span class="text-xs text-gray-600">${esc(shortName(m.from))}:</span> ${esc(m.body)}</p>`).join('')}</div>` : ''}
    ${r.handled ? '' : `<button type="button" data-handle="${esc(r.id)}" class="mt-2 min-h-[44px] px-4 rounded-lg bg-gray-800 text-white text-sm font-bold">Mark as handled</button>`}
</article>`;

export const MessageReports = {
    init: () => document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#openMsgReportsBtn')) MessageReports.open(); }),
    open: async () => {
        const o = UI.overlay({ id: 'msgReportsPage', label: 'Message reports', z: 90, padClass: 'p-0 sm:p-4', panelClass: 'bg-white rounded-none sm:rounded-lg shadow-xl w-full sm:max-w-lg h-full sm:h-[85vh] p-4 sm:p-5 sheet-panel app-page flex flex-col', html: '' });
        const load = async () => {
            o.panel.innerHTML = `<div class="flex items-center gap-3 mb-3 border-b pb-3 app-page-header shrink-0"><h3 class="min-w-0 flex-1 truncate text-lg font-bold text-gray-800"><i class="fa-regular fa-flag text-red-600 mr-2" aria-hidden="true"></i>Message reports</h3>
                <button type="button" id="msgRepBack" aria-label="Back" class="app-page-close order-first sm:order-last text-gray-500 min-w-[44px] min-h-[44px] flex items-center justify-center"><i class="fa-solid fa-arrow-left text-xl sm:hidden" aria-hidden="true"></i><i class="fa-solid fa-xmark text-xl hidden sm:inline" aria-hidden="true"></i></button></div>
                <div id="msgRepList" class="flex-1 overflow-y-auto"><p class="text-sm text-gray-500 p-4 text-center">Loading...</p></div>`;
            try {
                const d = await apiFetch('/api/message-reports');
                const box = o.panel.querySelector('#msgRepList');
                if (box) box.innerHTML = d.reports.length ? d.reports.map(card).join('') : emptyState({ icon: 'fa-regular fa-flag', title: 'No reports', hint: 'Reports from chats show here.' });
            } catch (err) { const box = o.panel.querySelector('#msgRepList'); if (box) box.innerHTML = `<p class="text-sm text-red-700 p-4 text-center">${esc(err.message)}</p>`; }
        };
        o.panel.addEventListener('click', async (e) => {
            if (e.target.closest('#msgRepBack')) return o.close();
            const h = e.target.closest('[data-handle]');
            if (h) { h.disabled = true; try { await apiPost('/api/message-report-handle', { reportId: h.dataset.handle }); await load(); } catch (err) { h.disabled = false; UI.error(err.message); } }
        });
        load();
    }
};
