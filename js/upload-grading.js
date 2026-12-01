// js/upload-grading.js
// "Uploads to grade": every upload of a class in one list, so the lecturer grades without opening each student's summary.
// Filter by status (Not graded / Graded / All), term and name or title. Rows of a group upload share one file and are shown once:
// by default one grade goes to every member; "Grade each member" gives every member their own grade.
// A second tab, Requirements (js/upload-requirements.js), lists what each group or student must submit with a deadline and who has not.
// Each upload can be linked to a requirement here (the lecturer links it); Late and Duplicate show on the row.
// Data: GET /api/class-submissions (lecturer only). Saving uses POST /api/grade-submission (by file for everyone, by submission for one member).
import { apiFetch } from './globals.js';
import { UI } from './ui-feedback.js';
import { Skeleton } from './skeletons.js';
import { emptyState } from './empty-state.js';
import { escapeHtml as esc, safeUrl, fileViewUrl } from './html-utils.js';
import { LecturerToday } from './lecturer-today.js';
import { SubmissionEdit } from './submission-edit.js';
import { Requirements, STATUS_CHIP } from './upload-requirements.js';

const $ = (id) => document.getElementById(id);
const GRADE_FIELDS = [['Grade_Narrative', 'Narrative', 'ugNarr'], ['Grade_Individual', 'Individual', 'ugInd'], ['Grade_Report', 'Report', 'ugRep']];
const isGraded = (r) => GRADE_FIELDS.some(([k]) => r[k] != null);
const when = (s) => { const d = new Date(String(s || '').replace(' ', 'T') + 'Z'); return isNaN(d) ? '' : d.toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }); };
// The note without the "[Group Upload by ...]" tags the system adds.
const plainDesc = (d) => String(d || '').split(/\n\n\[(?:Group Upload by:|Uploaded by lecturer:)/)[0].replace(/\[(?:Group Upload by|Included Members): .*?\]/g, '').trim();
const shortName = (n) => String(n || '').trim() || 'Unknown student';
const gradesOf = (r) => Object.fromEntries(GRADE_FIELDS.filter(([k]) => r[k] != null).map(([k]) => [k, r[k]]));
const same = (a, b) => GRADE_FIELDS.every(([k]) => (a[k] ?? null) === (b[k] ?? null));

// One entry per file: a group upload has a row per member with the same File_URL. `members` keeps each member's own grades.
export const groupUploads = (rows) => {
    const by = new Map();
    for (const r of rows || []) {
        const key = r.File_URL || r.Submission_ID;
        let g = by.get(key);
        if (!g) { g = { key, id: r.Submission_ID, fileUrl: r.File_URL || '', title: r.Title || '', term: r.Term || '', type: r.Type || '', time: r.Timestamp || '', desc: r.Description || '', reqId: '', members: [] }; by.set(key, g); }
        g.members.push({ id: r.Submission_ID, name: shortName(r.Name), grades: gradesOf(r) });
        if (!g.reqId && r.Requirement_ID) g.reqId = r.Requirement_ID;
        if (String(r.Timestamp || '') > g.time) g.time = r.Timestamp;
    }
    for (const g of by.values()) {
        g.names = g.members.map(m => m.name);
        // the shared grade is the first member's when everyone has the same, otherwise the members differ
        g.mixed = g.members.some(m => !same(m.grades, g.members[0].grades));
        g.grades = g.mixed ? {} : { ...g.members[0].grades };
    }
    return [...by.values()];
};
// A group is graded when every member has a grade.
const gradedG = (g) => g.members.every(m => GRADE_FIELDS.some(([k]) => m.grades[k] != null));

export const UploadGrading = {
    s: null,
    nextTab: null,   // set by the lecturer bell: open straight on the Requirements tab

    open: (courseId) => {
        if (!courseId) return;
        UI.overlay({
            id: 'uploadGradingModal', label: 'Uploads to grade', z: 195, padClass: 'p-0',
            panelClass: 'sheet-panel page-full bg-white h-full overflow-y-auto p-4 sm:rounded-none',
            onClose: () => { UploadGrading.s = null; },
            html: `
            <div class="max-w-3xl mx-auto">
                <div class="flex items-center justify-between gap-3 mb-3">
                    <h3 class="text-lg font-black text-gray-900"><i class="fa-solid fa-file-circle-check text-blue-600 mr-2" aria-hidden="true"></i>Uploads to grade</h3>
                    <button type="button" data-overlay-close aria-label="Close" class="min-w-[44px] min-h-[44px] rounded-full text-gray-500 hover:bg-gray-100 text-xl"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
                </div>
                <div role="tablist" aria-label="Uploads or requirements" class="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-lg mb-3">
                    <button type="button" role="tab" id="ugTabUploads" aria-selected="true" data-ug-tab="uploads" class="min-h-[44px] rounded-md text-sm font-bold bg-white shadow text-blue-700">Uploads</button>
                    <button type="button" role="tab" id="ugTabReq" aria-selected="false" data-ug-tab="req" class="min-h-[44px] rounded-md text-sm font-bold text-gray-700">Requirements</button>
                </div>
                <div id="ugUploadsPane">
                <div class="grid grid-cols-2 gap-2 mb-2">
                    <div><label for="ugStatus" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Show</label>
                        <select id="ugStatus" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="todo">Not graded</option><option value="done">Graded</option><option value="all">All uploads</option></select></div>
                    <div><label for="ugTerm" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Term</label>
                        <select id="ugTerm" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="">All terms</option><option value="MidTerm">Mid Term</option><option value="FinalTerm">Final Term</option></select></div>
                    <div class="col-span-2"><label for="ugSearch" class="sr-only">Search uploads by student or title</label>
                        <input id="ugSearch" type="search" placeholder="Search student or title" autocomplete="off" class="w-full min-h-[44px] border border-gray-300 rounded-md px-3 text-base bg-white"></div>
                    <div class="col-span-2"><label for="ugReq" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Requirement</label>
                        <select id="ugReq" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="">All uploads</option><option value="__none">Not linked to a requirement</option></select></div>
                </div>
                <p id="ugCount" class="text-sm font-bold text-gray-700 mb-2" aria-live="polite"></p>
                <div id="ugError" role="alert" class="hidden bg-red-100 text-red-700 p-2 rounded text-sm font-medium mb-3"></div>
                <div id="ugList">${Skeleton.list('Loading uploads…', 5)}</div>
                </div>
                <div id="ugReqPane" class="hidden"></div>
            </div>`
        });
        UploadGrading.s = { courseId, items: [], saved: new Set(), split: new Set(), tab: 'uploads' };
        Requirements.attach(courseId, () => UploadGrading.refreshLinks());
        UploadGrading.load();
        Requirements.refresh();
        const want = UploadGrading.nextTab; UploadGrading.nextTab = null;
        if (want === 'req') UploadGrading.showTab('req');
    },

    load: async () => {
        const s = UploadGrading.s; if (!s) return;
        try {
            const d = await apiFetch(`/api/class-submissions?courseId=${encodeURIComponent(s.courseId)}`);
            if (UploadGrading.s !== s) return;
            s.items = groupUploads(d.submissions);
            // members who already have different grades open in "each member" so the differences are visible
            s.items.forEach(g => { if (g.mixed) s.split.add(g.key); });
            $('ugError')?.classList.add('hidden');
            UploadGrading.paint();
        } catch (e) {
            const er = $('ugError'); if (er) { er.textContent = e.message || 'Could not load uploads.'; er.classList.remove('hidden'); }
            const l = $('ugList'); if (l) l.innerHTML = '';
        }
    },

    visible: () => {
        const s = UploadGrading.s; if (!s) return [];
        const st = $('ugStatus')?.value || 'todo', term = $('ugTerm')?.value || '', req = $('ugReq')?.value || '', q = ($('ugSearch')?.value || '').trim().toLowerCase();
        return s.items.filter(g => {
            if (term && g.term !== term) return false;
            if (req === '__none' ? !!g.reqId : (req && g.reqId !== req)) return false;
            // a row just saved stays in the Not graded view until the next repaint, so it does not jump away under the finger
            if (st === 'todo' && gradedG(g) && !s.saved.has(g.key)) return false;
            if (st === 'done' && !gradedG(g)) return false;
            return !q || g.title.toLowerCase().includes(q) || g.names.some(n => n.toLowerCase().includes(q));
        });
    },

    countText: () => {
        const s = UploadGrading.s; if (!s) return '';
        const todo = s.items.filter(g => !gradedG(g)).length;
        return `${todo} to grade · ${s.items.length} upload${s.items.length === 1 ? '' : 's'} in total`;
    },

    paint: () => {
        const s = UploadGrading.s, list = $('ugList'); if (!s || !list) return;
        $('ugCount').textContent = UploadGrading.countText();
        const rows = UploadGrading.visible();
        if (!rows.length) {
            const todo = ($('ugStatus')?.value || 'todo') === 'todo';
            list.innerHTML = s.items.length ? emptyState({ icon: 'fa-regular fa-circle-check', title: todo ? 'Nothing left to grade' : 'No uploads match', hint: todo ? 'Switch Show to All uploads to see everything.' : 'Change the filters above.', compact: true })
                : emptyState({ icon: 'fa-regular fa-file-lines', title: 'No uploads yet', hint: 'Uploads from students appear here.', compact: true });
            return;
        }
        list.innerHTML = `<ul class="space-y-3">${rows.map(UploadGrading.rowHtml).join('')}</ul>`;
    },

    // Three grade boxes. `scope` makes the ids unique; `vals` are the current grades, `fallback` what was typed before switching mode.
    boxes: (scope, vals, fallback = {}, member = '') => GRADE_FIELDS.map(([k, label, id]) => {
        const v = vals[k] != null ? vals[k] : fallback[k];
        return `<div><label for="${id}-${esc(scope)}" class="block text-[11px] font-bold text-gray-500 uppercase">${label}</label>
            <input id="${id}-${esc(scope)}" type="number" step="0.1" inputmode="decimal" data-ug="${k}"${member ? ` data-ug-m="${esc(member)}"` : ''} placeholder="—" value="${v != null && v !== '' ? esc(String(v)) : ''}" class="w-full min-h-[44px] px-2 text-base border border-gray-300 rounded-md bg-gray-50"></div>`;
    }).join(''),

    rowHtml: (g) => {
        const s = UploadGrading.s;
        const group = g.members.length > 1, split = group && s.split.has(g.key);
        const who = group ? `${esc(g.names.slice(0, 3).join('; '))}${g.names.length > 3 ? ` +${g.names.length - 3} more` : ''}` : esc(g.names[0]);
        const gradeArea = split
            ? `<ul class="mt-2 space-y-2">${g.members.map((m, i) => `<li data-ug-member class="rounded-md bg-gray-50 border border-gray-200 p-2"><p class="text-xs font-bold text-gray-800 mb-1">${esc(m.name)}</p><div class="grid grid-cols-3 gap-2">${UploadGrading.boxes(`${g.key}-${i}`, m.grades, g.typed || {}, m.id)}</div></li>`).join('')}</ul>`
            : `<div class="grid grid-cols-3 gap-2 mt-2">${UploadGrading.boxes(g.key, g.grades, g.typed || {})}</div>`;
        const done = gradedG(g), some = g.members.some(m => GRADE_FIELDS.some(([k]) => m.grades[k] != null));
        const state = done ? '<i class="fa-solid fa-circle-check mr-1" aria-hidden="true"></i>Graded' : some ? 'Some members graded' : 'Not graded yet';
        return `<li data-ug-row="${esc(g.key)}" class="p-3 bg-white border border-gray-200 rounded-lg shadow-sm">
            <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                    <p class="text-sm font-bold text-gray-900 break-words">${esc(g.title || 'Untitled')} <span class="text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded ml-1">${esc(g.term)}</span></p>
                    <p class="text-xs text-gray-700 mt-0.5">${group ? '<i class="fa-solid fa-users mr-1" aria-hidden="true"></i>' : ''}${who}</p>
                    <p class="text-[11px] text-gray-600 mt-0.5">${esc(when(g.time))}</p>
                    ${plainDesc(g.desc) ? `<p class="text-xs text-gray-600 mt-1 break-words line-clamp-2">${esc(plainDesc(g.desc))}</p>` : ''}
                </div>
                <div class="shrink-0 flex flex-col gap-1.5">
                    <a href="${safeUrl(fileViewUrl(g.fileUrl))}" target="_blank" rel="noopener noreferrer" class="min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center gap-1 rounded-md border border-gray-300 bg-gray-50 text-xs font-bold text-gray-700 hover:bg-gray-100"><i class="fa-solid ${g.type === 'url' ? 'fa-link' : 'fa-download'}" aria-hidden="true"></i>View</a>
                    <button type="button" data-ug-edit="${esc(g.key)}" class="min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center gap-1 rounded-md border border-blue-200 bg-white text-xs font-bold text-blue-700 hover:bg-blue-50"><i class="fa-solid fa-pen" aria-hidden="true"></i>Edit</button>
                </div>
            </div>
            <div class="mt-2 flex flex-wrap items-center gap-2"><div class="flex-1 min-w-[10rem]"><label for="ugLink-${esc(g.key)}" class="block text-[11px] font-bold text-gray-500 uppercase">Requirement</label>
                <select id="ugLink-${esc(g.key)}" data-ug-link="${esc(g.key)}" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white">${UploadGrading.linkOptions(g.reqId)}</select></div>
                <span data-ug-flags="${esc(g.key)}" class="flex flex-wrap gap-1.5">${UploadGrading.flagsHtml(g)}</span></div>
            ${group ? `<button type="button" data-ug-split="${esc(g.key)}" aria-pressed="${split}" class="mt-2 min-h-[44px] px-3 rounded-md border border-purple-200 bg-purple-50 text-xs font-bold text-purple-800 hover:bg-purple-100"><i class="fa-solid ${split ? 'fa-user-group' : 'fa-user'} mr-1" aria-hidden="true"></i>${split ? 'Same grade for all members' : 'Grade each member separately'}</button>` : ''}
            ${gradeArea}
            <div class="flex items-center justify-between gap-2 mt-2">
                <span data-ug-state class="text-xs font-bold ${done ? 'text-green-700' : 'text-gray-600'}">${state}</span>
                <button type="button" data-ug-save="${esc(g.key)}" class="min-h-[44px] px-4 rounded-md bg-blue-600 text-white text-sm font-bold hover:bg-blue-700">Save grades</button>
            </div></li>`;
    },

    linkOptions: (cur) => `<option value="">Not linked</option>${Requirements.list().map(r => `<option value="${esc(r.Requirement_ID)}"${r.Requirement_ID === cur ? ' selected' : ''}>${esc(r.Title)} · ${esc(r.Term === 'FinalTerm' ? 'Final' : 'Mid')}</option>`).join('')}`,

    // Late and Duplicate for an upload linked to a requirement (the list comes from /api/requirements).
    flagsHtml: (g) => {
        const r = g.reqId && Requirements.byId(g.reqId); if (!r) return '';
        const k = g.fileUrl || g.id;
        return `${(r.lateFiles || []).includes(k) ? STATUS_CHIP.late : ''}${(r.dupFiles || []).includes(k) ? STATUS_CHIP.duplicate : ''}`;
    },

    // The requirements changed: update the link boxes, flags and the filter without repainting rows (typed grades stay).
    refreshLinks: () => {
        const s = UploadGrading.s; if (!s) return;
        s.items.forEach(g => {
            const sel = document.querySelector(`[data-ug-link="${CSS.escape(g.key)}"]`); if (sel) sel.innerHTML = UploadGrading.linkOptions(g.reqId);
            const fl = document.querySelector(`[data-ug-flags="${CSS.escape(g.key)}"]`); if (fl) fl.innerHTML = UploadGrading.flagsHtml(g);
        });
        const f = $('ugReq'); if (f) { const cur = f.value; f.innerHTML = `<option value="">All uploads</option><option value="__none">Not linked to a requirement</option>${Requirements.list().map(r => `<option value="${esc(r.Requirement_ID)}">${esc(r.Title)}</option>`).join('')}`; f.value = [...f.options].some(o => o.value === cur) ? cur : ''; }
        if (s.tab === 'req') Requirements.repaint();
    },

    linkTo: async (key, value, sel) => {
        const s = UploadGrading.s; const g = s && s.items.find(x => x.key === key); if (!g) return;
        sel.disabled = true;
        try {
            if (await Requirements.link(g.id, value)) { g.reqId = value; g.members.forEach(m => { m.reqId = value; }); UI.success(value ? 'Linked.' : 'Unlinked.'); }
            else sel.value = g.reqId || '';
        } catch (e) { sel.value = g.reqId || ''; UI.error(e.message || 'Could not link.'); }
        finally { sel.disabled = false; UploadGrading.refreshLinks(); }
    },

    showTab: (tab) => {
        const s = UploadGrading.s; if (!s) return;
        s.tab = tab;
        $('ugUploadsPane')?.classList.toggle('hidden', tab !== 'uploads'); $('ugReqPane')?.classList.toggle('hidden', tab !== 'req');
        [['ugTabUploads', 'uploads'], ['ugTabReq', 'req']].forEach(([id, t]) => {
            const b = $(id); if (!b) return; const on = t === tab;
            b.setAttribute('aria-selected', String(on)); b.className = `min-h-[44px] rounded-md text-sm font-bold ${on ? 'bg-white shadow text-blue-700' : 'text-gray-700'}`;
        });
        if (tab === 'req') Requirements.paint($('ugReqPane'));
    },

    // Switch one row between "same grade for all" and "each member"; what was typed is carried over.
    toggleSplit: (key) => {
        const s = UploadGrading.s; const g = s && s.items.find(x => x.key === key); if (!g) return;
        const row = document.querySelector(`[data-ug-row="${CSS.escape(key)}"]`); if (!row) return;
        if (!s.split.has(key)) {   // to each member: the typed common grades prefill members that have none
            const typed = {}; GRADE_FIELDS.forEach(([k]) => { const el = row.querySelector(`[data-ug="${k}"]:not([data-ug-m])`); if (el && el.value.trim() !== '') typed[k] = el.value.trim(); });
            g.typed = typed; s.split.add(key);
        } else { g.typed = null; s.split.delete(key); }
        row.outerHTML = UploadGrading.rowHtml(g);
        document.querySelector(`[data-ug-split="${CSS.escape(key)}"]`)?.focus();
    },

    save: async (key, btn) => {
        const s = UploadGrading.s; const g = s && s.items.find(x => x.key === key); if (!g) return;
        const row = btn.closest('[data-ug-row]');
        const read = (scope) => Object.fromEntries(GRADE_FIELDS.map(([k]) => { const v = scope.querySelector(`[data-ug="${k}"]`).value.trim(); return [k, v === '' ? null : parseFloat(v)]; }));
        const post = (submissionId, fileUrl, gr) => apiFetch('/api/grade-submission', { method: 'POST', body: JSON.stringify({ submissionId, fileUrl, gradeNarrative: gr.Grade_Narrative, gradeIndividual: gr.Grade_Individual, gradeReport: gr.Grade_Report }) });
        const valid = (gr) => Object.values(gr).every(v => v === null || Number.isFinite(v));
        const split = g.members.length > 1 && s.split.has(key);

        // what to send: one call for everyone (by file), or one call per member (by submission)
        const jobs = split
            ? [...row.querySelectorAll('li[data-ug-member]')].map(li => ({ member: g.members.find(m => m.id === li.querySelector('[data-ug-m]').dataset.ugM), grades: read(li) }))
            : [{ member: null, grades: read(row) }];
        if (!jobs.every(j => valid(j.grades))) { UI.error('Enter numbers only.'); return; }
        // Members with different grades and nothing typed for "everyone": do not wipe them by accident.
        if (!split && g.mixed && jobs[0].grades && Object.values(jobs[0].grades).every(v => v === null)) { UI.error('Members have different grades. Type a grade for everyone, or grade each member.'); return; }

        btn.disabled = true; const old = btn.textContent; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>';
        let done = 0;
        try {
            for (const j of jobs) {
                if (j.member) await post(j.member.id, null, j.grades); else await post(g.id, g.fileUrl || null, j.grades);
                const clean = Object.fromEntries(Object.entries(j.grades).filter(([, v]) => v !== null));
                if (j.member) j.member.grades = clean; else g.members.forEach(m => { m.grades = { ...clean }; });
                done++;
            }
            g.mixed = g.members.some(m => !same(m.grades, g.members[0].grades)); g.grades = g.mixed ? {} : { ...g.members[0].grades };
            s.saved.add(key); g.typed = null;
            const st = row.querySelector('[data-ug-state]'); const all = gradedG(g);
            st.className = `text-xs font-bold ${all ? 'text-green-700' : 'text-gray-600'}`;
            st.innerHTML = all ? '<i class="fa-solid fa-circle-check mr-1" aria-hidden="true"></i>Saved' : 'Some members graded';
            $('ugCount').textContent = UploadGrading.countText();
            LecturerToday.refresh();   // the bell's "waiting for a grade" count
            UI.success('Grades saved.');
        } catch (e) {
            UI.error(done ? `Saved ${done} of ${jobs.length} members, then it stopped: ${e.message || 'could not save'}. Press Save again.` : (e.message || 'Could not save.'));
        } finally { btn.disabled = false; btn.textContent = old; }
    },

    // Term, title and note of an upload (a group upload changes for every member). The list reloads after saving, keeping the filters.
    edit: (key) => {
        const g = UploadGrading.s && UploadGrading.s.items.find(x => x.key === key); if (!g) return;
        SubmissionEdit.openFor({ Submission_ID: g.id, Term: g.term, Title: g.title, Description: g.desc }, () => UploadGrading.load());
    },

    init: () => {
        document.addEventListener('click', (e) => {
            if (e.target.closest('#openUploadGradingBtn')) { UploadGrading.open(window.location.hash.replace('#class-', '')); return; }
            const tb = e.target.closest('[data-ug-tab]'); if (tb) { UploadGrading.showTab(tb.dataset.ugTab); return; }
            const sv = e.target.closest('[data-ug-save]'); if (sv) { UploadGrading.save(sv.dataset.ugSave, sv); return; }
            const sp = e.target.closest('[data-ug-split]'); if (sp) { UploadGrading.toggleSplit(sp.dataset.ugSplit); return; }
            const ed = e.target.closest('[data-ug-edit]'); if (ed) UploadGrading.edit(ed.dataset.ugEdit);
        });
        document.addEventListener('change', (e) => {
            if (e.target.matches && e.target.matches('[data-ug-link]')) { UploadGrading.linkTo(e.target.dataset.ugLink, e.target.value, e.target); return; }
            if (e.target.id === 'ugStatus' || e.target.id === 'ugTerm' || e.target.id === 'ugReq') { if (UploadGrading.s) UploadGrading.s.saved.clear(); UploadGrading.paint(); }
        });
        document.addEventListener('input', (e) => { if (e.target.id === 'ugSearch') UploadGrading.paint(); });
        // Enter in a grade box saves that row
        document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-ug]')) { e.preventDefault(); e.target.closest('[data-ug-row]')?.querySelector('[data-ug-save]')?.click(); } });
    }
};
