// js/upload-requirements.js
// Submission requirements for a class (shown in the Requirements tab of Submissions): what must be handed in, by when, and by whom
// (every group of a group set, or every student). Shows who has not submitted, who is late and who has uploaded twice (duplicate).
// Data: /api/requirements, /api/requirement-status, /api/requirement-save, /api/requirement-delete, /api/link-submission (lecturer only).
import { apiFetch } from './globals.js';
import { UI } from './ui-feedback.js';
import { Skeleton } from './skeletons.js';
import { emptyState } from './empty-state.js';
import { escapeHtml as esc } from './html-utils.js';
import { RequirementReminder } from './requirement-reminder.js';

const $ = (id) => document.getElementById(id);
export const CATEGORIES = ['Narrative', 'Individual', 'Report'];
const TERM_LABEL = { MidTerm: 'Mid Term', FinalTerm: 'Final Term' };
const fmt = (s, tz) => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }); };
export const deadlineText = (d) => (d ? `Due ${fmt(`${d}:00+08:00`)}` : 'No deadline');
const uploadTime = (t) => fmt(String(t || '').replace(' ', 'T') + 'Z');
const isOverdue = (d) => !!d && Date.now() > Date.parse(`${d}:00+08:00`);

const chip = (cls, icon, text) => `<span class="inline-flex items-center gap-1 text-[11px] font-black px-2 py-0.5 rounded-full ${cls}"><i class="fa-solid ${icon}" aria-hidden="true"></i>${esc(text)}</span>`;
export const STATUS_CHIP = {
    missing: chip('bg-red-100 text-red-800', 'fa-circle-xmark', 'Not submitted'),
    late: chip('bg-amber-100 text-amber-900', 'fa-clock', 'Late'),
    submitted: chip('bg-green-100 text-green-800', 'fa-circle-check', 'Submitted'),
    duplicate: chip('bg-purple-100 text-purple-800', 'fa-clone', 'Duplicate upload')
};

let st = { courseId: null, list: [], view: null, detail: null, sets: null, onChange: null };

export const Requirements = {
    attach: (courseId, onChange) => { st = { courseId, list: [], view: null, detail: null, sets: null, onChange }; },
    list: () => st.list,
    byId: (id) => st.list.find(r => r.Requirement_ID === id),

    // Reload the list; the uploads list repaints its link boxes and Late / Duplicate chips from it.
    refresh: async () => {
        if (!st.courseId) return;
        const courseId = st.courseId;
        try {
            const d = await apiFetch(`/api/requirements?courseId=${encodeURIComponent(courseId)}&_t=${Date.now()}`);
            if (st.courseId !== courseId) return;
            st.list = d.requirements || [];
        } catch (e) { /* keep the last list */ }
        if (st.onChange) st.onChange(st.list);
    },

    paint: async (host) => {
        if (!host) return;
        if (st.view) { await Requirements.paintDetail(host); return; }
        const all = st.list, rows = all.filter(r => !r.Closed), closed = all.filter(r => r.Closed);
        host.innerHTML = `<div class="flex items-center justify-between gap-2 mb-3">
                <p class="text-sm font-bold text-gray-700">${rows.length} open requirement${rows.length === 1 ? '' : 's'}${closed.length ? ` · ${closed.length} closed` : ''}</p>
                <button type="button" data-rq-new class="min-h-[44px] px-4 rounded-md bg-blue-600 text-white text-sm font-bold hover:bg-blue-700"><i class="fa-solid fa-plus mr-1" aria-hidden="true"></i>New requirement</button>
            </div>
            ${rows.some(r => !Object.values(Requirements.linksOf(r)).some(Boolean)) ? `<button type="button" data-rq-scoreall class="mb-3 w-full min-h-[44px] px-3 rounded-md border border-green-200 bg-white text-sm font-bold text-green-800 hover:bg-green-50"><i class="fa-solid fa-table-list mr-1" aria-hidden="true"></i>Create Record Scores for all (${rows.filter(r => !Object.values(Requirements.linksOf(r)).some(Boolean)).length})</button>` : ''}
            ${rows.some(r => (r.counts || {}).missing > 0) ? `<div class="mb-3 p-2 bg-blue-50 border border-blue-100 rounded-lg">
                <p class="text-xs font-bold text-blue-900 mb-1.5">Remind the class about everything not yet submitted</p>
                <div class="grid grid-cols-2 gap-2">
                    <button type="button" data-rq-copy class="min-h-[44px] px-2 rounded-md bg-white border border-blue-200 text-sm font-bold text-blue-800 hover:bg-blue-100"><i class="fa-regular fa-copy mr-1" aria-hidden="true"></i>Copy message</button>
                    <button type="button" data-rq-mail class="min-h-[44px] px-2 rounded-md bg-white border border-blue-200 text-sm font-bold text-blue-800 hover:bg-blue-100"><i class="fa-regular fa-envelope mr-1" aria-hidden="true"></i>Email</button>
                </div></div>` : ''}
            ${rows.length ? `<ul class="space-y-3">${rows.map(Requirements.cardHtml).join('')}</ul>`
                : emptyState({ icon: 'fa-regular fa-clipboard', title: all.length ? 'No open requirements' : 'No requirements yet', hint: all.length ? 'Everything is closed. Open the Closed list below to reopen one.' : 'Add what each group or student must submit, with a deadline, to see who has not submitted.', compact: true })}
            ${closed.length ? `<details id="rqClosedBox" class="mt-4 border border-gray-200 rounded-lg bg-gray-50"><summary class="min-h-[44px] px-3 flex items-center gap-2 text-sm font-bold text-gray-800 cursor-pointer"><i class="fa-solid fa-lock text-gray-500" aria-hidden="true"></i>Closed (${closed.length})</summary><ul class="space-y-3 p-2">${closed.map(Requirements.cardHtml).join('')}</ul></details>` : ''}`;
    },

    cardHtml: (r) => {
        const c = r.counts || { total: 0, submitted: 0, missing: 0, late: 0, duplicate: 0 };
        const warn = !r.Closed && c.missing > 0 && isOverdue(r.Deadline);
        return `<li><button type="button" data-rq-open="${esc(r.Requirement_ID)}" class="w-full text-left min-h-[44px] p-3 ${r.Closed ? 'opacity-75 ' : ''}bg-white border ${warn ? 'border-red-300' : 'border-gray-200'} rounded-lg shadow-sm hover:border-blue-300">
            <span class="flex flex-wrap items-center gap-1.5">
                <span class="text-sm font-bold text-gray-900 break-words">${esc(r.Title)}</span>
                <span class="text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded">${esc(TERM_LABEL[r.Term] || r.Term)}</span>
                <span class="text-[10px] font-black uppercase tracking-wider bg-gray-100 text-gray-800 px-1.5 py-0.5 rounded">${esc(r.Category)}</span>
                ${r.Closed ? '<span class="text-[10px] font-black uppercase tracking-wider bg-gray-700 text-white px-1.5 py-0.5 rounded"><i class="fa-solid fa-lock mr-1" aria-hidden="true"></i>Closed</span>' : ''}
            </span>
            <span class="block text-xs text-gray-700 mt-1"><i class="fa-solid fa-users mr-1" aria-hidden="true"></i>${esc(r.SetName || '')} · <span class="${warn ? 'text-red-700 font-bold' : ''}">${esc(deadlineText(r.Deadline))}${warn ? ' (passed)' : ''}</span>${r.Notify ? ' · <i class="fa-regular fa-bell" aria-hidden="true"></i> Students reminded' : ''}</span>
            <span class="flex flex-wrap gap-1.5 mt-2">
                ${chip('bg-green-100 text-green-800', 'fa-circle-check', `${c.submitted} of ${c.total} submitted`)}
                ${c.missing ? chip('bg-red-100 text-red-800', 'fa-circle-xmark', `${c.missing} not submitted`) : ''}
                ${c.late ? chip('bg-amber-100 text-amber-900', 'fa-clock', `${c.late} late`) : ''}
                ${c.duplicate ? chip('bg-purple-100 text-purple-800', 'fa-clone', `${c.duplicate} duplicate`) : ''}
            </span></button></li>`;
    },

    paintDetail: async (host) => {
        host.innerHTML = Skeleton.list('Loading…', 4);
        const id = st.view, courseId = st.courseId;
        try {
            st.detail = await apiFetch(`/api/requirement-status?courseId=${encodeURIComponent(courseId)}&requirementId=${encodeURIComponent(id)}&_t=${Date.now()}`);
        } catch (e) { st.view = null; host.innerHTML = ''; UI.error(e.message || 'Could not load.'); return Requirements.paint(host); }
        if (st.view !== id) return;
        const d = st.detail, r = d.requirement, c = d.counts;
        const order = { missing: 0, late: 1, submitted: 2 };
        const parties = [...d.parties].sort((a, b) => (order[a.status] - order[b.status]) || (Number(b.duplicate) - Number(a.duplicate)) || String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
        host.innerHTML = `<button type="button" data-rq-back class="min-h-[44px] px-2 -ml-2 text-sm font-bold text-blue-700 hover:underline"><i class="fa-solid fa-arrow-left mr-1" aria-hidden="true"></i>All requirements</button>
            <div class="mb-3">
                <h4 class="text-base font-black text-gray-900 break-words">${esc(r.Title)}</h4>
                <p class="text-xs text-gray-700 mt-0.5">${esc(TERM_LABEL[r.Term] || r.Term)} · ${esc(r.Category)} · ${esc(deadlineText(r.Deadline))}</p>
                ${r.Closed ? '<p class="text-xs font-bold text-gray-800 bg-gray-100 border border-gray-200 rounded px-2 py-1 mt-1.5"><i class="fa-solid fa-lock mr-1" aria-hidden="true"></i>Closed: no reminders, and students can no longer tag uploads to it.</p>' : ''}
                <p class="text-sm font-bold text-gray-800 mt-1">${c.submitted} of ${c.total} submitted${c.missing ? ` · <span class="text-red-700">${c.missing} not submitted</span>` : ''}${c.late ? ` · ${c.late} late` : ''}${c.duplicate ? ` · ${c.duplicate} duplicate` : ''}</p>
                ${d.unplaced ? `<p class="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-1.5">${d.unplaced} enrolled student${d.unplaced === 1 ? ' is' : 's are'} not in any group of this set, so no group is waiting on them.</p>` : ''}
                ${d.orphans ? `<p class="text-xs text-gray-700 mt-1">${d.orphans} linked upload${d.orphans === 1 ? '' : 's'} from students outside this set are not counted.</p>` : ''}
                <div class="flex gap-2 mt-2">
                    <button type="button" data-rq-edit="${esc(r.Requirement_ID)}" class="min-h-[44px] px-3 rounded-md border border-blue-200 bg-white text-sm font-bold text-blue-700 hover:bg-blue-50"><i class="fa-solid fa-pen mr-1" aria-hidden="true"></i>Edit</button>
                    <button type="button" data-rq-score="${esc(r.Requirement_ID)}" class="min-h-[44px] px-3 rounded-md border border-green-200 bg-white text-sm font-bold text-green-800 hover:bg-green-50"><i class="fa-solid fa-table-list mr-1" aria-hidden="true"></i>Record Score</button>
                    <button type="button" data-rq-close="${esc(r.Requirement_ID)}" data-closed="${r.Closed ? '0' : '1'}" class="min-h-[44px] px-3 rounded-md border border-gray-300 bg-white text-sm font-bold text-gray-800 hover:bg-gray-50"><i class="fa-solid ${r.Closed ? 'fa-lock-open' : 'fa-lock'} mr-1" aria-hidden="true"></i>${r.Closed ? 'Reopen' : 'Close'}</button>
                    <button type="button" data-rq-delete="${esc(r.Requirement_ID)}" class="min-h-[44px] px-3 rounded-md border border-red-200 bg-white text-sm font-bold text-red-700 hover:bg-red-50"><i class="fa-solid fa-trash mr-1" aria-hidden="true"></i>Delete</button>
                </div>
            </div>
            ${parties.length ? `<ul class="space-y-2">${parties.map(Requirements.partyHtml).join('')}</ul>` : emptyState({ icon: 'fa-solid fa-users', title: 'Nobody is expected to submit', hint: 'This group set has no groups yet, or the class has no students.', compact: true })}`;
    },

    partyHtml: (p) => {
        const names = p.members.length > 1 ? p.members.join('; ') : '';
        const ups = p.uploads.map(u => `<li class="flex items-center justify-between gap-2 py-1">
            <span class="min-w-0 text-xs text-gray-800 break-words"><span class="font-bold">${esc(u.title || 'Untitled')}</span> · ${esc(uploadTime(u.time))}${u.late ? ` ${chip('bg-amber-100 text-amber-900', 'fa-clock', 'Late')}` : ''}</span>
            <button type="button" data-rq-unlink="${esc(u.submissionId)}" class="shrink-0 min-h-[44px] px-3 rounded-md border border-gray-300 bg-white text-xs font-bold text-gray-700 hover:bg-gray-100" aria-label="Unlink ${esc(u.title || 'upload')} from this requirement">Unlink</button></li>`).join('');
        return `<li class="p-3 bg-white border ${p.status === 'missing' ? 'border-red-200' : 'border-gray-200'} rounded-lg">
            <div class="flex flex-wrap items-center justify-between gap-2"><span class="text-sm font-bold text-gray-900 break-words">${esc(p.name)}</span><span class="flex flex-wrap gap-1.5">${STATUS_CHIP[p.status]}${p.duplicate ? STATUS_CHIP.duplicate : ''}</span></div>
            ${names ? `<p class="text-[11px] text-gray-600 mt-0.5 break-words">${esc(names)}</p>` : ''}
            ${p.duplicate ? '<p class="text-xs text-purple-900 mt-1">More than one upload for this. Keep one and unlink the others.</p>' : ''}
            ${ups ? `<ul class="mt-1 divide-y divide-gray-100">${ups}</ul>` : ''}</li>`;
    },

    // New or edit form: title, term, category, deadline and who must submit.
    form: async (existing) => {
        if (!st.sets) {
            try { st.sets = (await apiFetch(`/api/group-sets?courseId=${encodeURIComponent(st.courseId)}`)).sets || []; } catch (e) { st.sets = []; }
        }
        const r = existing || { Title: '', Term: 'MidTerm', Category: 'Report', Deadline: '', Set_ID: 'individual' };
        const sel = (v, cur) => (v === cur ? ' selected' : '');
        const o = UI.overlay({
            id: 'requirementFormModal', label: existing ? 'Edit requirement' : 'New requirement', z: 205, padClass: 'p-0 sm:p-4', alignClass: 'items-end sm:items-center',
            panelClass: 'bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-xl shadow-xl p-4 max-h-[92vh] overflow-y-auto',
            html: `<div class="flex items-center justify-between mb-3"><h3 class="text-lg font-black text-gray-900">${existing ? 'Edit requirement' : 'New requirement'}</h3>
                <button type="button" data-overlay-close aria-label="Close" class="min-w-[44px] min-h-[44px] rounded-full text-gray-500 hover:bg-gray-100 text-xl"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>
                <div id="rqError" role="alert" class="hidden bg-red-100 text-red-700 p-2 rounded text-sm font-medium mb-3"></div>
                <div class="space-y-3">
                    <div><label for="rqTitle" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">What must be submitted</label>
                        <input id="rqTitle" type="text" maxlength="150" value="${esc(r.Title)}" placeholder="e.g. Group Report 1" class="w-full min-h-[44px] border border-gray-300 rounded-md px-3 text-base"></div>
                    <div class="grid grid-cols-2 gap-2">
                        <div><label for="rqTerm" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Term</label>
                            <select id="rqTerm" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="MidTerm"${sel('MidTerm', r.Term)}>Mid Term</option><option value="FinalTerm"${sel('FinalTerm', r.Term)}>Final Term</option></select></div>
                        <div><label for="rqCategory" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Category</label>
                            <select id="rqCategory" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white">${CATEGORIES.map(c => `<option value="${c}"${sel(c, r.Category)}>${c}</option>`).join('')}</select></div>
                    </div>
                    <div><label for="rqDeadline" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Deadline (Philippine time, optional)</label>
                        <input id="rqDeadline" type="datetime-local" value="${esc(r.Deadline || '')}" class="w-full min-h-[44px] border border-gray-300 rounded-md px-3 text-base"></div>
                    <div><label for="rqSet" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Who must submit</label>
                        <select id="rqSet" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white">
                            <option value="individual"${sel('individual', r.Set_ID)}>Each student</option>
                            ${st.sets.map(s => `<option value="${esc(s.Set_ID)}"${sel(s.Set_ID, r.Set_ID)}>Each group in: ${esc(s.Name)}</option>`).join('')}
                        </select></div>
                    <label class="flex items-start gap-3 min-h-[44px] py-1 cursor-pointer"><input id="rqNotify" type="checkbox" class="mt-1 w-5 h-5 shrink-0"${existing && existing.Notify ? ' checked' : ''}><span class="text-sm text-gray-800"><span class="font-bold">Remind students in their bell</span> until their group (or they) submit this.</span></label>
                </div>
                <button type="button" id="rqSave" class="mt-4 w-full min-h-[44px] rounded-md bg-blue-600 text-white text-sm font-bold hover:bg-blue-700">Save requirement</button>`
        });
        $('rqSave').addEventListener('click', async () => {
            const body = { courseId: st.courseId, requirementId: existing ? existing.Requirement_ID : undefined, title: $('rqTitle').value.trim(), term: $('rqTerm').value, category: $('rqCategory').value, deadline: $('rqDeadline').value, setId: $('rqSet').value, notify: $('rqNotify').checked };
            const er = $('rqError');
            if (!body.title) { er.textContent = 'Enter what must be submitted.'; er.classList.remove('hidden'); return; }
            const btn = $('rqSave'); btn.disabled = true;
            try {
                await apiFetch('/api/requirement-save', { method: 'POST', body: JSON.stringify(body) });
                o.close(); UI.success('Requirement saved.');
                await Requirements.refresh(); Requirements.repaint();
            } catch (e) { er.textContent = e.message || 'Could not save.'; er.classList.remove('hidden'); btn.disabled = false; }
        });
    },

    // Each grade box of the requirement (Narrative / Individual / Report) can count in its own Record Score:
    // create a new one, pick an existing one, or do not count that box.
    linksOf: (r) => Object.fromEntries(CATEGORIES.map(b => [b, r['Assess_' + b] || (r.Category === b ? r.Assessment_ID : '') || ''])),
    scoreForm: async (r) => {
        let list = [];
        try { list = (await apiFetch(`/api/assessments?courseId=${encodeURIComponent(st.courseId)}`)).assessments || []; } catch (e) { /* new ones only */ }
        const have = Requirements.linksOf(r);
        const row = (b) => `<div class="mt-3 p-2 rounded-lg border border-gray-200 bg-gray-50" data-rs-box="${b}">
                <label for="rsPick-${b}" class="block text-sm font-bold text-gray-900 mb-1">${b} grade</label>
                <select id="rsPick-${b}" data-rs-pick="${b}" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="">Do not count</option><option value="__new"${!have[b] && r.Category === b ? ' selected' : ''}>Create a new one</option>${list.map(a => `<option value="${esc(a.Assessment_ID)}"${a.Assessment_ID === have[b] ? ' selected' : ''}>${esc(a.Title || 'Untitled')} (${esc(String(a.Term || ''))}, ${esc(String(a.Max_Score))} pts)</option>`).join('')}</select>
                <div data-rs-new="${b}" class="${!have[b] && r.Category === b ? '' : 'hidden'} mt-2 grid grid-cols-3 gap-2">
                    <div class="col-span-2"><label for="rsTitle-${b}" class="block text-[11px] font-bold text-gray-500 uppercase mb-1">Title</label><input id="rsTitle-${b}" type="text" maxlength="150" value="${esc(r.Title)}" class="w-full min-h-[44px] border border-gray-300 rounded-md px-3 text-base"></div>
                    <div><label for="rsMax-${b}" class="block text-[11px] font-bold text-gray-500 uppercase mb-1">Max</label><input id="rsMax-${b}" type="number" inputmode="decimal" min="1" step="any" value="20" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base"></div>
                </div></div>`;
        const o = UI.overlay({
            id: 'requirementScoreModal', label: 'Record Scores for this requirement', z: 205, padClass: 'p-0 sm:p-4', alignClass: 'items-end sm:items-center',
            panelClass: 'bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-xl shadow-xl p-4 max-h-[92vh] overflow-y-auto',
            html: `<div class="flex items-center justify-between mb-2"><h3 class="text-lg font-black text-gray-900">Record Scores</h3>
                <button type="button" data-overlay-close aria-label="Close" class="min-w-[44px] min-h-[44px] rounded-full text-gray-500 hover:bg-gray-100 text-xl"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>
                <p class="text-xs text-gray-700">Uploads linked to "${esc(r.Title)}" count in these Record Scores, one for each grade box you use. Grades already given are copied now; uploads linked later follow.</p>
                <div id="rsError" role="alert" class="hidden bg-red-100 text-red-700 p-2 rounded text-sm font-medium mt-3"></div>
                ${CATEGORIES.map(row).join('')}
                <button type="button" id="rsApply" class="mt-4 w-full min-h-[44px] rounded-md bg-green-700 text-white text-sm font-bold hover:bg-green-800">Apply to all uploads</button>`
        });
        o.panel.querySelectorAll('[data-rs-pick]').forEach(sel => sel.addEventListener('change', () => { o.panel.querySelector(`[data-rs-new="${sel.dataset.rsPick}"]`).classList.toggle('hidden', sel.value !== '__new'); }));
        $('rsApply').addEventListener('click', async () => {
            const er = $('rsError'), btn = $('rsApply'); er.classList.add('hidden');
            const boxes = {};
            for (const b of CATEGORIES) {
                const v = $('rsPick-' + b).value;
                if (v === '__new') boxes[b] = { title: $('rsTitle-' + b).value.trim(), maxScore: $('rsMax-' + b).value };
                else if (v) boxes[b] = { assessmentId: v };
                else if (have[b]) boxes[b] = null;   // was counted, now not
            }
            if (!Object.keys(boxes).length) { er.textContent = 'Choose a Record Score for at least one grade box.'; er.classList.remove('hidden'); return; }
            btn.disabled = true;
            try {
                const d = await apiFetch('/api/requirement-record-scores', { method: 'POST', body: JSON.stringify({ courseId: st.courseId, requirementId: r.Requirement_ID, boxes }) });
                o.close(); UI.success(`${d.createdCount ? `${d.createdCount} Record Score${d.createdCount === 1 ? '' : 's'} created. ` : ''}${d.uploads} student${d.uploads === 1 ? '' : 's'} linked, ${d.copied} grade${d.copied === 1 ? '' : 's'} copied.`);
                document.dispatchEvent(new CustomEvent('uploads-changed'));   // the Uploads tab reloads its links
                await Requirements.refresh(); Requirements.repaint();
            } catch (e) { er.textContent = e.message || 'Could not apply.'; er.classList.remove('hidden'); btn.disabled = false; }
        });
    },

    // One Record Score for every requirement that has none yet (same maximum score, title = requirement title).
    scoreAll: () => {
        const todo = st.list.filter(r => !Object.values(Requirements.linksOf(r)).some(Boolean));
        if (!todo.length) return;
        const o = UI.overlay({
            id: 'requirementScoreAllModal', label: 'Create Record Scores for all requirements', z: 205, padClass: 'p-0 sm:p-4', alignClass: 'items-end sm:items-center',
            panelClass: 'bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-xl shadow-xl p-4 max-h-[92vh] overflow-y-auto',
            html: `<div class="flex items-center justify-between mb-2"><h3 class="text-lg font-black text-gray-900">Record Scores for all</h3>
                <button type="button" data-overlay-close aria-label="Close" class="min-w-[44px] min-h-[44px] rounded-full text-gray-500 hover:bg-gray-100 text-xl"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>
                <p class="text-xs text-gray-700 mb-3">Creates a Record Score for each of the ${todo.length} requirement${todo.length === 1 ? '' : 's'} without one (title, term and category from the requirement) and applies it to the uploads linked to it. Requirements that already have one are left alone.</p>
                <div id="raError" role="alert" class="hidden bg-red-100 text-red-700 p-2 rounded text-sm font-medium mb-3"></div>
                <label for="raMax" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Maximum score for each</label>
                <input id="raMax" type="number" inputmode="decimal" min="1" step="any" value="20" class="w-full min-h-[44px] border border-gray-300 rounded-md px-3 text-base">
                <button type="button" id="raApply" class="mt-4 w-full min-h-[44px] rounded-md bg-green-700 text-white text-sm font-bold hover:bg-green-800">Create and apply</button>`
        });
        $('raApply').addEventListener('click', async () => {
            const er = $('raError'), btn = $('raApply'), max = $('raMax').value; er.classList.add('hidden');
            if (!(parseFloat(max) > 0)) { er.textContent = 'Enter a maximum score above 0.'; er.classList.remove('hidden'); return; }
            btn.disabled = true; let done = 0;
            try {
                for (const r of todo) {
                    btn.textContent = `Creating ${done + 1} of ${todo.length}...`;
                    await apiFetch('/api/requirement-record-scores', { method: 'POST', body: JSON.stringify({ courseId: st.courseId, requirementId: r.Requirement_ID, title: r.Title, maxScore: max }) });
                    done++;
                }
                o.close(); UI.success(`${done} Record Score${done === 1 ? '' : 's'} created and applied.`);
            } catch (e) {
                er.textContent = done ? `Created ${done} of ${todo.length}, then it stopped: ${e.message || 'could not save'}. Open this again for the rest.` : (e.message || 'Could not create.'); er.classList.remove('hidden');
                btn.disabled = false; btn.textContent = 'Create and apply';
            }
            if (done) { document.dispatchEvent(new CustomEvent('uploads-changed')); await Requirements.refresh(); Requirements.repaint(); }
        });
    },

    repaint: () => { const h = $('ugReqPane'); if (h && !h.classList.contains('hidden')) Requirements.paint(h); },

    // Link (or unlink with null) an upload; a second upload for the same group or student asks first.
    link: async (submissionId, requirementId) => {
        const send = (force) => apiFetch('/api/link-submission', { method: 'POST', body: JSON.stringify({ courseId: st.courseId, submissionId, requirementId: requirementId || null, force: !!force }) });
        try { await send(false); }
        catch (e) {
            if (!/already has an upload/i.test(e.message || '')) throw e;
            const ok = await UI.confirm({ title: 'Duplicate upload', message: 'This group or student already has an upload for this requirement. Link this one too? Both will be flagged as duplicates until you unlink one.', confirmText: 'Link anyway' });
            if (!ok) return false;
            await send(true);
        }
        await Requirements.refresh();
        return true;
    },

    init: () => {
        document.addEventListener('click', async (e) => {
            const host = $('ugReqPane'); if (!host || !host.contains(e.target)) return;
            if (e.target.closest('[data-rq-new]')) { Requirements.form(null); return; }
            const op = e.target.closest('[data-rq-open]'); if (op) { st.view = op.dataset.rqOpen; Requirements.paint(host); return; }
            if (e.target.closest('[data-rq-back]')) { st.view = null; st.detail = null; await Requirements.refresh(); Requirements.paint(host); return; }
            if (e.target.closest('[data-rq-copy]')) { RequirementReminder.copyChat(st.courseId); return; }
            if (e.target.closest('[data-rq-mail]')) { RequirementReminder.email(st.courseId); return; }
            if (e.target.closest('[data-rq-scoreall]')) { Requirements.scoreAll(); return; }
            const sc = e.target.closest('[data-rq-score]'); if (sc) { Requirements.scoreForm(Requirements.byId(sc.dataset.rqScore) || (st.detail && st.detail.requirement)); return; }
            const ed = e.target.closest('[data-rq-edit]'); if (ed) { Requirements.form(Requirements.byId(ed.dataset.rqEdit) || (st.detail && st.detail.requirement)); return; }
            const cls = e.target.closest('[data-rq-close]');
            if (cls) {
                const closed = cls.dataset.closed === '1'; cls.disabled = true;
                try {
                    await apiFetch('/api/requirement-close', { method: 'POST', body: JSON.stringify({ courseId: st.courseId, requirementId: cls.dataset.rqClose, closed }) });
                    UI.success(closed ? 'Requirement closed.' : 'Requirement reopened.');
                    await Requirements.refresh(); Requirements.repaint();
                } catch (err) { UI.error(err.message || 'Could not save.'); cls.disabled = false; }
                return;
            }
            const del = e.target.closest('[data-rq-delete]');
            if (del) {
                const ok = await UI.confirm({ title: 'Delete requirement', message: 'Delete this requirement? The uploads stay, they just become "not linked".', confirmText: 'Delete', danger: true });
                if (!ok) return;
                try { await apiFetch('/api/requirement-delete', { method: 'POST', body: JSON.stringify({ courseId: st.courseId, requirementId: del.dataset.rqDelete }) }); st.view = null; UI.success('Requirement deleted.'); await Requirements.refresh(); Requirements.paint(host); }
                catch (err) { UI.error(err.message || 'Could not delete.'); }
                return;
            }
            const un = e.target.closest('[data-rq-unlink]');
            if (un) {
                un.disabled = true;
                try { await Requirements.link(un.dataset.rqUnlink, null); UI.success('Unlinked.'); await Requirements.paint(host); }
                catch (err) { UI.error(err.message || 'Could not unlink.'); un.disabled = false; }
            }
        });
    }
};
