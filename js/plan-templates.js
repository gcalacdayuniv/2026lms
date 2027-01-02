// js/plan-templates.js
// Lecturer: Manage > Course Plans. Course Plans: make one once (name + topics + syllabus file), a class only chooses one
// (Course Plan of the class > Choose a Course Plan). The topics are edited with the Course Plan page (CoursePlan.open(templateId, name)).
// Data: GET /api/plan-templates, POST /api/plan-template, POST /api/plan-template-delete.
import { apiFetch, apiPost, AppState } from './globals.js';
import { UI } from './ui-feedback.js';
import { escapeHtml as esc } from './html-utils.js';
import { emptyState } from './empty-state.js';
import { CoursePlan } from './course-plan.js';
import { Colleagues } from './colleagues.js';

const $ = (id) => document.getElementById(id);

export const PlanTemplates = {
    o: null, list: [], shared: [], bound: false,

    init: () => {
        if (PlanTemplates.bound) return;
        PlanTemplates.bound = true;
        document.addEventListener('click', (e) => {
            const t = e.target;
            if (!t.closest) return;
            if (t.closest('#openPlanTemplatesBtn')) { e.preventDefault(); PlanTemplates.open(); return; }
            if (!PlanTemplates.o || !PlanTemplates.o.el.isConnected) return;
            const row = t.closest('[data-tpl]');
            if (t.closest('#ptNew')) PlanTemplates.form(null);
            else if (t.closest('#ptSave')) PlanTemplates.save(t.closest('#ptSave').dataset.id);
            else if (row && t.closest('.tpl-open')) { const x = PlanTemplates.find(row.dataset.tpl); CoursePlan.open(x.templateId, x.name); }
            else if (row && t.closest('.tpl-edit')) PlanTemplates.form(PlanTemplates.find(row.dataset.tpl));
            else if (row && t.closest('.tpl-copy')) PlanTemplates.copy(row.dataset.tpl);
            else if (row && t.closest('.tpl-share')) PlanTemplates.toggleShare(PlanTemplates.find(row.dataset.tpl));
            else if (row && t.closest('.tpl-del')) PlanTemplates.remove(PlanTemplates.find(row.dataset.tpl));
        });
        // after the topics were edited, the counts on this list are out of date
        document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#closeCoursePlanBtn') && PlanTemplates.o && PlanTemplates.o.el.isConnected) setTimeout(PlanTemplates.load, 300); });
    },

    find: (id) => PlanTemplates.list.find(x => x.templateId === id) || PlanTemplates.shared.find(x => x.templateId === id),

    open: () => {
        PlanTemplates.o = UI.overlay({
            id: 'planTemplatesModal', label: 'Course Plans', z: 60, padClass: 'p-0 sm:p-4',
            panelClass: 'bg-white sm:max-w-xl h-full sm:h-auto sm:max-h-[92vh] rounded-none sm:rounded-lg shadow-xl p-4 flex flex-col',
            html: `<div class="shrink-0 flex items-center gap-3 mb-3 border-b pb-3"><h3 class="flex-1 text-lg font-bold text-gray-800"><i class="fa-solid fa-book-open text-emerald-600 mr-2" aria-hidden="true"></i>Course Plans</h3><button type="button" data-overlay-close class="w-11 h-11 text-gray-500" aria-label="Close"><i class="fa-solid fa-xmark text-xl" aria-hidden="true"></i></button></div>
                <div class="flex-1 overflow-y-auto min-h-0"><p class="text-xs text-gray-600 mb-3">Write the weekly topics (and attach the syllabus file) once. A class only chooses a Course Plan; it cannot edit it.</p>
                <button type="button" id="ptNew" class="w-full min-h-[48px] rounded-md bg-emerald-600 text-white font-bold mb-3"><i class="fa-solid fa-plus mr-1" aria-hidden="true"></i>New Course Plan</button>
                <div id="ptList"></div></div>`
        });
        PlanTemplates.o.panel.style.paddingTop = 'max(1rem, env(safe-area-inset-top))';
        PlanTemplates.load();
    },

    load: async () => {
        const box = $('ptList');
        if (!box) return;
        try { const r = await apiFetch(`/api/plan-templates?lecturerId=${encodeURIComponent(AppState.user.User_ID)}&_t=${Date.now()}`); PlanTemplates.list = r.templates || []; PlanTemplates.shared = r.shared || []; }
        catch (err) { box.innerHTML = `<p class="text-sm text-red-600 font-bold">${esc(err.message || 'Could not load the plans.')}</p>`; return; }
        const btn = 'min-h-[44px] px-3 rounded-md border text-sm font-bold';
        box.innerHTML = (PlanTemplates.list.length ? PlanTemplates.list.map(x => `<article class="mb-3 p-3 rounded-lg border border-gray-200" data-tpl="${esc(x.templateId)}">
            <p class="font-bold text-gray-800 break-words">${esc(x.name)} <span class="inline-block align-middle text-[11px] font-bold px-2 py-0.5 rounded-full ${x.shared || (x.sharedWith || []).length ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}"><i class="fa-solid ${x.shared || (x.sharedWith || []).length ? 'fa-user-group' : 'fa-lock'} mr-1" aria-hidden="true"></i>${x.shared ? 'All lecturers' : (x.sharedWith || []).length ? `Shared with ${x.sharedWith.length}` : 'Private'}</span></p>
            <p class="text-xs text-gray-500 mb-2">${esc(x.courseCode || 'Any course')} · ${x.topics} topic${x.topics === 1 ? '' : 's'} · ${x.hasSyllabus ? 'syllabus attached' : 'no syllabus'} · ${x.classes ? `used by ${x.classes} class${x.classes === 1 ? '' : 'es'}` : 'not used yet'}</p>
            <div class="flex flex-wrap gap-2"><button type="button" class="tpl-open ${btn} border-emerald-600 bg-emerald-600 text-white">Topics</button>
            <button type="button" class="tpl-share ${btn} border-gray-300 bg-white text-gray-700">Share</button>
            <button type="button" class="tpl-edit ${btn} border-gray-300 bg-white text-gray-700">Rename</button>
            <button type="button" class="tpl-del ${btn} border-red-300 bg-white text-red-700">Delete</button></div></article>`).join('')
            : emptyState({ icon: 'fa-solid fa-book-open', title: 'No Course Plans yet', hint: 'Make one here, then choose it from a class.' })) + PlanTemplates.shareList();
    },

    shareList: () => {
        if (!PlanTemplates.shared.length) return '';
        const btn = 'min-h-[44px] px-3 rounded-md border text-sm font-bold';
        return `<h4 class="text-xs font-bold uppercase tracking-wide text-gray-500 mt-5 mb-2"><i class="fa-solid fa-user-group mr-1" aria-hidden="true"></i>Shared by other lecturers</h4>` + PlanTemplates.shared.map(x => `<article class="mb-3 p-3 rounded-lg border border-gray-200" data-tpl="${esc(x.templateId)}">
            <p class="font-bold text-gray-800 break-words">${esc(x.name)}</p>
            <p class="text-xs text-gray-500 mb-2">${esc(x.owner || 'Another lecturer')} · ${esc(x.courseCode || 'Any course')} · ${x.topics} topic${x.topics === 1 ? '' : 's'} · ${x.hasSyllabus ? 'syllabus attached' : 'no syllabus'}</p>
            <button type="button" class="tpl-copy ${btn} border-emerald-600 bg-white text-emerald-700">Copy to my plans</button></article>`).join('');
    },

    copy: async (id) => {
        const x = PlanTemplates.find(id); if (!x) return;
        try { await apiPost('/api/plan-copy', { templateId: id }); await PlanTemplates.load(); UI.success('Copied. It is private until you share it.'); }
        catch (err) { UI.error(err.message || 'Could not copy the plan.'); }
    },

    // Share screen: all lecturers and/or chosen lecturers; nothing ticked = private.
    toggleShare: async (x) => {
        if (!x) return;
        let lecturers = [];
        try { lecturers = (await apiFetch('/api/plan-lecturers')).lecturers || []; } catch (err) { UI.error(err.message || 'Could not load the lecturers.'); return; }
        const picked = new Set(x.sharedWith || []);
        let mates = [];
        try { mates = await Colleagues.list(); } catch (err) { /* the plain list still works */ }
        const mateIds = new Set(mates.map(m => m.id));
        const rowOf = (l) => `<label class="shr-row flex items-center gap-3 min-h-[44px] px-2 rounded-lg border border-gray-200 mb-2 text-sm text-gray-800" data-name="${esc(l.name.toLowerCase())}"><input type="checkbox" class="shr-one w-5 h-5" value="${esc(l.id)}" ${picked.has(l.id) ? 'checked' : ''}><span class="break-words">${esc(l.name)}</span></label>`;
        const mateRows = lecturers.filter(l => mateIds.has(l.id)).map(rowOf).join('');
        const otherRows = lecturers.filter(l => !mateIds.has(l.id)).map(rowOf).join('');
        const rows = (mateRows ? `<h4 class="text-xs font-bold uppercase tracking-wide text-gray-600 mb-1">My colleagues</h4>${mateRows}` : '') + (otherRows ? `${mateRows ? '<h4 class="text-xs font-bold uppercase tracking-wide text-gray-600 mt-3 mb-1">Other lecturers</h4>' : ''}${otherRows}` : '');
        const f = UI.overlay({
            id: 'ptShare', label: 'Share plan', z: 150, padClass: 'p-0 sm:p-4',
            panelClass: 'bg-white sm:max-w-md h-full sm:h-auto sm:max-h-[92vh] rounded-none sm:rounded-lg shadow-xl p-4 flex flex-col',
            html: `<div class="shrink-0 flex items-center gap-3 mb-3 border-b pb-3"><h3 class="flex-1 text-lg font-bold text-gray-800">Share "${esc(x.name)}"</h3><button type="button" data-overlay-close class="w-11 h-11 text-gray-500" aria-label="Close"><i class="fa-solid fa-xmark text-xl" aria-hidden="true"></i></button></div>
                <div class="flex-1 overflow-y-auto min-h-0"><p class="text-xs text-gray-600 mb-3">Chosen lecturers can see the plan's name, code and owner, choose it for their classes (read-only) or copy it. Their students see its topics and syllabus. Nothing ticked = private. Your colleagues are listed first (add them in the Inbox under Colleagues).</p>
                <label class="flex items-center gap-3 min-h-[44px] px-2 rounded-lg border border-emerald-200 bg-emerald-50 mb-3 text-sm font-bold text-emerald-900"><input type="checkbox" id="shrAll" class="w-5 h-5" ${x.shared ? 'checked' : ''}>All lecturers</label>
                ${lecturers.length ? `<input id="shrSearch" type="search" placeholder="Find a lecturer" style="font-size:16px" class="min-h-[44px] w-full px-3 mb-2 border border-gray-300 rounded-lg" aria-label="Find a lecturer"><div id="shrList">${rows}</div>` : '<p class="text-sm text-gray-500">No other lecturers yet.</p>'}</div>
                <button type="button" id="shrSave" class="shrink-0 mt-3 w-full min-h-[48px] rounded-md bg-emerald-600 text-white font-bold">Save sharing</button>`
        });
        const el = f.panel || f.el;
        el.querySelector('#shrSearch')?.addEventListener('input', (e) => { const q = e.target.value.trim().toLowerCase(); el.querySelectorAll('.shr-row').forEach(r => { r.style.display = !q || r.dataset.name.includes(q) ? '' : 'none'; }); });
        el.querySelector('#shrAll').addEventListener('change', (e) => { el.querySelectorAll('.shr-one').forEach(c => { c.disabled = e.target.checked; }); });
        el.querySelectorAll('.shr-one').forEach(c => { c.disabled = x.shared; });
        el.querySelector('#shrSave').addEventListener('click', async () => {
            const everyone = el.querySelector('#shrAll').checked;
            const lecturerIds = everyone ? [] : [...el.querySelectorAll('.shr-one:checked')].map(c => c.value);
            try { await apiPost('/api/plan-share', { templateId: x.templateId, everyone, lecturerIds }); f.close(); await PlanTemplates.load(); UI.success(everyone ? 'Shared with all lecturers.' : lecturerIds.length ? `Shared with ${lecturerIds.length} lecturer${lecturerIds.length === 1 ? '' : 's'}.` : 'Now private. Classes already using it keep it.'); }
            catch (err) { UI.error(err.message || 'Could not change sharing.'); }
        });
    },

    form: (x) => {
        const f = UI.overlay({
            id: 'ptForm', label: x ? 'Rename plan' : 'New Course Plan', z: 150, padClass: 'p-0 sm:p-4',
            panelClass: 'bg-white sm:max-w-md h-full sm:h-auto rounded-none sm:rounded-lg shadow-xl p-4',
            html: `<div class="flex items-center gap-3 mb-3 border-b pb-3"><h3 class="flex-1 text-lg font-bold text-gray-800">${x ? 'Rename plan' : 'New Course Plan'}</h3><button type="button" data-overlay-close class="w-11 h-11 text-gray-500" aria-label="Close"><i class="fa-solid fa-xmark text-xl" aria-hidden="true"></i></button></div>
                <label class="block mb-3 text-xs font-bold text-gray-600" for="ptName">Name<input id="ptName" type="text" maxlength="120" value="${esc(x ? x.name : '')}" placeholder="FINMAN 7 plan" style="font-size:16px" class="min-h-[44px] mt-1 w-full px-3 border border-gray-300 rounded-lg text-base font-normal"></label>
                <label class="block mb-3 text-xs font-bold text-gray-600" for="ptCode">Course code (optional)<input id="ptCode" type="text" maxlength="60" value="${esc(x ? x.courseCode : '')}" placeholder="FINMAN 7" style="font-size:16px" class="min-h-[44px] mt-1 w-full px-3 border border-gray-300 rounded-lg text-base font-normal"></label>
                <button type="button" id="ptSave" data-id="${esc(x ? x.templateId : '')}" class="w-full min-h-[48px] rounded-md bg-emerald-600 text-white font-bold">${x ? 'Save' : 'Create and add topics'}</button>`
        });
        PlanTemplates.formO = f;
        $('ptName').focus();
    },

    save: async (id) => {
        const name = $('ptName').value.trim(), courseCode = $('ptCode').value.trim();
        if (!name) { UI.fieldError('ptName', 'Give the plan a name.'); return; }
        try {
            const r = await apiPost('/api/plan-template', { lecturerId: AppState.user.User_ID, templateId: id || undefined, name, courseCode, shared: $('ptShared') ? $('ptShared').checked : undefined });
            PlanTemplates.formO.close();
            await PlanTemplates.load();
            if (!id) CoursePlan.open(r.templateId, name);
            else UI.success('Saved.');
        } catch (err) { UI.fieldError('ptName', err.message || 'Could not save the plan.'); }
    },

    remove: async (x) => {
        if (!(await UI.confirm({ title: 'Delete this plan?', message: 'Its topics and syllabus are removed. A plan used by a class cannot be deleted.', confirmText: 'Delete', danger: true }))) return;
        try { await apiPost('/api/plan-template-delete', { templateId: x.templateId }); await PlanTemplates.load(); UI.success('Deleted.'); }
        catch (err) { UI.error(err.message || 'Could not delete the plan.'); }
    }
};
