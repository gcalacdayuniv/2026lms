// js/registration-list.js
// Manage > Registration List. Any lecturer adds a code (form in the modal, see course-dashboard.js). An Admin also gets the list of codes
// under the form: rename (students and classes follow), hide/show (a hidden code leaves the registration and class drop-downs) and delete.
// Data: GET /api/programs-admin, POST /api/program-update, POST /api/program-delete.
import { apiFetch, apiPost, AppState } from './globals.js';
import { UI } from './ui-feedback.js';
import { escapeHtml as esc } from './html-utils.js';

const $ = (id) => document.getElementById(id);

export const RegistrationList = {
    list: [],
    bound: false,

    init: () => {
        if (RegistrationList.bound) return;
        RegistrationList.bound = true;
        document.addEventListener('click', (e) => {
            const t = e.target;
            if (!t.closest) return;
            if (t.closest('#openApModalBtn')) RegistrationList.load();
            const row = t.closest('[data-prog]');
            if (!row) return;
            const p = RegistrationList.list.find(x => x.programId === row.dataset.prog);
            if (!p) return;
            if (t.closest('.prog-hide')) RegistrationList.update(p, { hidden: !p.hidden }, p.hidden ? 'Shown again.' : 'Hidden from the registration list.');
            else if (t.closest('.prog-edit')) RegistrationList.edit(row, p);
            else if (t.closest('.prog-del')) RegistrationList.remove(p);
            else if (t.closest('.prog-save')) RegistrationList.save(row, p);
            else if (t.closest('.prog-cancel')) RegistrationList.paint();
        });
        // a new code was added: refresh
        document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#addProgramBtn')) setTimeout(RegistrationList.load, 1200); });
    },

    isAdmin: () => !!(AppState.user && AppState.user.isAdmin),

    load: async () => {
        const box = $('apAdminList');
        if (!box || !RegistrationList.isAdmin()) return;
        try { RegistrationList.list = (await apiFetch(`/api/programs-admin?_t=${Date.now()}`)).programs || []; }
        catch (err) { box.innerHTML = `<p class="text-sm text-red-700">${esc(err.message || 'Could not load the list.')}</p>`; return; }
        RegistrationList.paint();
    },

    paint: () => {
        const box = $('apAdminList');
        if (!box) return;
        const btn = 'min-h-[44px] min-w-[44px] px-3 rounded-md border text-sm font-bold';
        box.innerHTML = `<div class="pt-4 border-t border-gray-200"></div><h4 class="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 px-1">Codes in the list (Admin)</h4>` + (RegistrationList.list.length ? RegistrationList.list.map(p => `
            <article class="mb-2 p-3 rounded-lg border ${p.hidden ? 'border-dashed border-gray-300 bg-gray-50' : 'border-gray-200'}" data-prog="${esc(p.programId)}">
                <div class="flex items-center gap-2 flex-wrap">
                    <p class="flex-1 min-w-0 font-bold text-gray-800 break-words">${esc(p.code)} ${p.hidden ? '<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-200 text-gray-600 align-middle">Hidden</span>' : ''}</p>
                </div>
                <p class="text-xs text-gray-500 mb-2">${p.students} student${p.students === 1 ? '' : 's'} · ${p.classes} class${p.classes === 1 ? '' : 'es'}</p>
                <div class="flex gap-2 flex-wrap prog-actions">
                    <button type="button" class="prog-edit ${btn} border-gray-300 bg-white text-gray-700">Edit</button>
                    <button type="button" class="prog-hide ${btn} border-gray-300 bg-white text-gray-700">${p.hidden ? 'Show' : 'Hide'}</button>
                    <button type="button" class="prog-del ${btn} border-red-300 bg-white text-red-700">Delete</button>
                </div>
            </article>`).join('') : '<p class="text-sm text-gray-500">No codes yet.</p>');
    },

    edit: (row, p) => {
        row.querySelector('.prog-actions').innerHTML = `<input type="text" class="prog-input min-h-[44px] w-full px-3 mb-2 border border-gray-300 rounded-lg uppercase" style="font-size:16px" maxlength="40" value="${esc(p.code)}" aria-label="Code">
            <p class="w-full text-xs text-gray-500 mb-2">${p.students || p.classes ? 'Students and classes that use this code change with it.' : 'No student or class uses this code yet.'}</p>
            <button type="button" class="prog-save min-h-[44px] px-4 rounded-md bg-emerald-600 text-white text-sm font-bold">Save</button>
            <button type="button" class="prog-cancel min-h-[44px] px-4 rounded-md border border-gray-300 bg-white text-sm font-bold text-gray-700">Cancel</button>`;
        row.querySelector('.prog-input').focus();
    },

    save: async (row, p) => {
        const code = row.querySelector('.prog-input').value.trim();
        if (!code) { UI.fieldError(row.querySelector('.prog-input'), 'Type a code.'); return; }
        if (code.toUpperCase() === p.code) { RegistrationList.paint(); return; }
        await RegistrationList.update(p, { programCode: code }, 'Renamed.');
    },

    update: async (p, change, done) => {
        try { await apiPost('/api/program-update', { programId: p.programId, ...change }); await RegistrationList.load(); UI.success(done); }
        catch (err) { UI.error(err.message || 'Could not save.'); }
    },

    remove: async (p) => {
        const used = p.students || p.classes;
        if (!(await UI.confirm({ title: `Delete ${p.code}?`, message: used ? `${p.students} student(s) and ${p.classes} class(es) keep the text "${p.code}", but it will not be offered in the list any more. Hide it instead if you only want to stop new use.` : 'It is removed from the list.', confirmText: 'Delete' }))) return;
        try { await apiPost('/api/program-delete', { programId: p.programId }); await RegistrationList.load(); UI.success('Deleted.'); }
        catch (err) { UI.error(err.message || 'Could not delete.'); }
    }
};
