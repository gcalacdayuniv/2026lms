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
        document.addEventListener('change', async (e) => {
            if (e.target && e.target.id === 'apImportFile' && e.target.files && e.target.files[0]) {
                const f = e.target.files[0];
                if (f.size > 200000) { UI.error('That file is too big for a list of codes.'); return; }
                $('apImportText').value = RegistrationList.codesFrom(await f.text()).join('\n');
                e.target.value = '';
            }
        });
        document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#apImportBtn')) RegistrationList.importList(); });
        // a new code was added: refresh
        document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#addProgramBtn')) setTimeout(RegistrationList.load, 1200); });
    },

    // Codes from pasted text or a CSV: split on new lines, commas, semicolons and tabs; a header word like "code" or "program" is dropped.
    // One line = CODE[, Full name]. A piece with a space in it is a full name; plain pieces are more codes ("BSIT, BSCS, BSA" = three codes).
    // Returns lines of text ("CODE, Full name") so the box can be shown and edited before importing.
    codesFrom: (text) => {
        const out = [];
        String(text || '').split(/\r?\n/).forEach((line, i) => {
            const parts = line.split(/[,;\t]+/).map(x => x.trim().replace(/^"|"$/g, '').trim()).filter(Boolean);
            if (!parts.length) return;
            if (i === 0 && /^(program|programs|course|courses|code|codes|program code|programcode)$/i.test(parts[0])) return;
            let cur = null;
            parts.forEach(pt => {
                if (cur && /\s/.test(pt) && !cur.name) cur.name = pt;
                else { cur = { code: pt, name: '' }; out.push(cur); }
            });
        });
        return out.map(x => x.name ? `${x.code}, ${x.name}` : x.code);
    },
    parseItems: (text) => RegistrationList.codesFrom(text).map(l => { const k = l.indexOf(', '); return k < 0 ? { code: l, name: '' } : { code: l.slice(0, k), name: l.slice(k + 2) }; }),

    importList: async () => {
        const box = $('apImportText'), out = $('apImportResult'), btn = $('apImportBtn');
        const codes = RegistrationList.parseItems(box.value);
        if (!codes.length) { UI.fieldError(box, 'Paste or choose at least one code.'); return; }
        btn.disabled = true;
        try {
            const r = await apiPost('/api/programs-import', { codes });
            out.textContent = `Added ${r.added}. ${r.existing} already in the list${r.namesFilled ? ` (${r.namesFilled} full name${r.namesFilled === 1 ? '' : 's'} filled in)` : ''}${r.invalid ? `, ${r.invalid} skipped (too long)` : ''}.`;
            out.className = 'text-sm font-medium mt-2 text-green-700';
            box.value = '';
            UI.success(`${r.added} code${r.added === 1 ? '' : 's'} added`);
            RegistrationList.load();
        } catch (err) { out.textContent = err.message || 'Could not import.'; out.className = 'text-sm font-medium mt-2 text-red-700'; }
        finally { btn.disabled = false; }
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
                    <p class="flex-1 min-w-0 font-bold text-gray-800 break-words">${esc(p.code)}${p.name ? ` <span class="font-normal text-gray-600">- ${esc(p.name)}</span>` : ''} ${p.hidden ? '<span class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-200 text-gray-600 align-middle">Hidden</span>' : ''}</p>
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
            <input type="text" class="prog-name min-h-[44px] w-full px-3 mb-2 border border-gray-300 rounded-lg" style="font-size:16px" maxlength="120" value="${esc(p.name || '')}" placeholder="Full name, e.g. Bachelor of Science in Accountancy" aria-label="Full name">
            <p class="w-full text-xs text-gray-500 mb-2">${p.students || p.classes ? 'Students and classes that use this code change with it.' : 'No student or class uses this code yet.'}</p>
            <button type="button" class="prog-save min-h-[44px] px-4 rounded-md bg-emerald-600 text-white text-sm font-bold">Save</button>
            <button type="button" class="prog-cancel min-h-[44px] px-4 rounded-md border border-gray-300 bg-white text-sm font-bold text-gray-700">Cancel</button>`;
        row.querySelector('.prog-input').focus();
    },

    save: async (row, p) => {
        const code = row.querySelector('.prog-input').value.trim();
        if (!code) { UI.fieldError(row.querySelector('.prog-input'), 'Type a code.'); return; }
        const name = row.querySelector('.prog-name').value.trim();
        if (code.toUpperCase() === p.code && name === (p.name || '')) { RegistrationList.paint(); return; }
        await RegistrationList.update(p, { programCode: code, programName: name }, 'Saved.');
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
