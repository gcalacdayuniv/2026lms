// js/upload-grading.js
// "Submissions": every upload of a class in one list, so the lecturer grades without opening each student's summary.
// Search by name or title; a collapsible Filters card: status (Not graded / Graded / All), term, requirement, group, and a sort order. Every row shows the class (code, title, year and section) and its group. Rows of a group upload share one file and are shown once:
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
        if (!g) { g = { key, id: r.Submission_ID, fileUrl: r.File_URL || '', title: r.Title || '', term: r.Term || '', type: r.Type || '', time: r.Timestamp || '', desc: r.Description || '', reqId: '', assess: {}, members: [] }; by.set(key, g); }
        g.members.push({ id: r.Submission_ID, name: shortName(r.Name), group: String(r.Group_Name || '').trim(), grades: gradesOf(r) });
        if (!g.reqId && r.Requirement_ID) g.reqId = r.Requirement_ID;
        if (Number(r.No_Grade) === 1) g.noGrade = true;   // not meant for grading
        GRADE_FIELDS.forEach(([k]) => { const v = r['Assess_' + k.replace('Grade_', '')]; if (v && !g.assess[k]) g.assess[k] = v; });
        if (String(r.Timestamp || '') > g.time) g.time = r.Timestamp;
    }
    for (const g of by.values()) {
        g.names = g.members.map(m => m.name);
        g.groups = [...new Set(g.members.map(m => m.group).filter(Boolean))];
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
            id: 'uploadGradingModal', label: 'Submissions', z: 195, padClass: 'p-0',
            panelClass: 'sheet-panel page-full bg-white h-full overflow-y-auto p-4 sm:rounded-none',
            onClose: () => { UploadGrading.s = null; },
            html: `
            <div class="max-w-3xl mx-auto">
                <div class="flex items-center justify-between gap-3 mb-3">
                    <h3 class="text-lg font-black text-gray-900"><i class="fa-solid fa-file-circle-check text-blue-600 mr-2" aria-hidden="true"></i>Submissions</h3>
                    <button type="button" data-overlay-close aria-label="Close" class="min-w-[44px] min-h-[44px] rounded-full text-gray-500 hover:bg-gray-100 text-xl"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
                </div>
                <div role="tablist" aria-label="Uploads or requirements" class="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-lg mb-3">
                    <button type="button" role="tab" id="ugTabUploads" aria-selected="true" data-ug-tab="uploads" class="min-h-[44px] rounded-md text-sm font-bold bg-white shadow text-blue-700">Uploads</button>
                    <button type="button" role="tab" id="ugTabReq" aria-selected="false" data-ug-tab="req" class="min-h-[44px] rounded-md text-sm font-bold text-gray-700">Requirements</button>
                </div>
                <div id="ugUploadsPane">
                <div class="mb-2"><label for="ugSearch" class="sr-only">Search uploads by student or title</label>
                    <input id="ugSearch" type="search" placeholder="Search student or title" autocomplete="off" class="w-full min-h-[44px] border border-gray-300 rounded-md px-3 text-base bg-white"></div>
                <details id="ugFilters" class="mb-2 border border-gray-200 rounded-lg bg-gray-50">
                    <summary class="min-h-[44px] px-3 flex items-center gap-2 text-sm font-bold text-gray-800 cursor-pointer"><i class="fa-solid fa-sliders text-gray-500" aria-hidden="true"></i><span>Filters and sorting</span><span id="ugFilterInfo" class="font-normal text-xs text-gray-500 truncate"></span></summary>
                    <div class="grid grid-cols-2 gap-2 px-3 pb-3">
                        <div><label for="ugStatus" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Show</label>
                            <select id="ugStatus" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="todo">Not graded</option><option value="done">Graded</option><option value="none">Not for grading</option><option value="all">All uploads</option></select></div>
                        <div><label for="ugTerm" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Term</label>
                            <select id="ugTerm" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="">All terms</option><option value="MidTerm">Mid Term</option><option value="FinalTerm">Final Term</option></select></div>
                        <div><label for="ugGroup" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Group</label>
                            <select id="ugGroup" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="">All groups</option></select></div>
                        <div><label for="ugSort" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Sort by</label>
                            <select id="ugSort" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="new">Newest first</option><option value="old">Oldest first</option><option value="group">Group</option><option value="name">Student name</option><option value="title">Title</option></select></div>
                        <div class="col-span-2"><label for="ugReq" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Requirement</label>
                            <select id="ugReq" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="">All uploads</option><option value="__none">Not linked to a requirement</option></select></div>
                    </div>
                </details>
                <div class="flex items-center justify-between gap-2 mb-2">
                    <p id="ugCount" class="text-sm font-bold text-gray-700" aria-live="polite"></p>
                    <button type="button" id="ugPickBtn" aria-pressed="false" class="shrink-0 min-h-[44px] px-3 rounded-md border border-blue-200 bg-white text-xs font-bold text-blue-700 hover:bg-blue-50"><i class="fa-regular fa-square-check mr-1" aria-hidden="true"></i>Select several</button>
                </div>
                <div id="ugError" role="alert" class="hidden bg-red-100 text-red-700 p-2 rounded text-sm font-medium mb-3"></div>
                <div id="ugList">${Skeleton.list('Loading uploads…', 5)}</div>
                <div id="ugBulkBar" class="hidden sticky bottom-0 -mx-1 mt-3 p-3 bg-white border-t-2 border-blue-200 shadow-[0_-4px_12px_rgba(0,0,0,0.08)] rounded-t-xl">
                    <div class="flex items-center justify-between gap-2 mb-2">
                        <p id="ugBulkCount" class="text-sm font-black text-gray-900" aria-live="polite"></p>
                        <div class="flex gap-2">
                            <button type="button" id="ugPickAll" class="min-h-[44px] px-3 rounded-md border border-gray-300 text-xs font-bold text-gray-700 hover:bg-gray-100">All shown</button>
                            <button type="button" id="ugPickNone" class="min-h-[44px] px-3 rounded-md border border-gray-300 text-xs font-bold text-gray-700 hover:bg-gray-100">Clear</button>
                        </div>
                    </div>
                    <p class="text-xs text-gray-700 mb-1">Same grade for every selected upload. Leave a box empty to keep each upload's own grade.</p>
                    <div class="grid grid-cols-3 gap-2">${UploadGrading.boxes('bulk', {})}</div>
                    <p class="text-[11px] font-bold text-gray-500 uppercase mt-2">Also record in</p>
                    ${GRADE_FIELDS.map(([k, n]) => `<label for="ugBulkAs-${k}" class="block text-xs text-gray-700 mt-1">${n}</label><select id="ugBulkAs-${k}" data-ug-bulkas="${k}" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="__keep">Keep each upload's own link</option></select>`).join('')}
                    <button type="button" id="ugBulkApply" class="mt-2 w-full min-h-[44px] rounded-md bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 disabled:opacity-50">Apply to selected</button>
                </div>
                </div>
                <div id="ugReqPane" class="hidden"></div>
            </div>`
        });
        UploadGrading.s = { courseId, items: [], saved: new Set(), split: new Set(), tab: 'uploads', pick: false, picked: new Set(), assess: [] };
        Requirements.attach(courseId, () => UploadGrading.refreshLinks());
        UploadGrading.load();
        UploadGrading.loadAssess();
        Requirements.refresh();
        const want = UploadGrading.nextTab; UploadGrading.nextTab = null;
        if (want === 'req') UploadGrading.showTab('req');
    },

    // The class's assessments (Record Scores): an upload's grade can be copied into one of them.
    loadAssess: async () => {
        const s = UploadGrading.s; if (!s) return;
        try {
            const r = await apiFetch(`/api/assessments?courseId=${encodeURIComponent(s.courseId)}`);
            if (UploadGrading.s !== s) return;
            s.assess = r.assessments || [];
            document.querySelectorAll('select[data-ug-as]').forEach(sel => {
                const g = s.items.find(x => x.key === sel.dataset.ugAs); sel.innerHTML = UploadGrading.assessOptions(g ? g.assess[sel.dataset.ugF] || '' : '');
            });
            document.querySelectorAll('select[data-ug-bulkas]').forEach(b => { b.innerHTML = UploadGrading.assessOptions('__keep', true); });
        } catch (e) { /* grading still works without the list */ }
    },
    assessNote: (g) => {
        const n = GRADE_FIELDS.filter(([k]) => g.assess[k]).length;
        return n ? `Saving puts ${n === 1 ? 'that grade' : 'those grades'} in Record Scores${g.members.length > 1 ? ' for every member' : ''}. A box set to "Do not copy" is skipped.` : 'Pick an assessment for each grade you want counted in the Class Grade.';
    },
    // The three choices of a row as { Grade_Narrative: id|'' ... }; null when the list has not loaded.
    readLinks: (row) => { const sels = [...row.querySelectorAll('select[data-ug-as]')]; return sels.length ? Object.fromEntries(sels.map(x => [x.dataset.ugF, x.value])) : null; },
    assessOptions: (cur, bulk) => `${bulk ? `<option value="__keep"${cur === '__keep' ? ' selected' : ''}>Keep each upload's own link</option>` : ''}<option value=""${cur === '' ? ' selected' : ''}>${bulk ? 'Not in Record Scores' : 'Do not copy to Record Scores'}</option>${((UploadGrading.s && UploadGrading.s.assess) || []).map(a => `<option value="${esc(a.Assessment_ID)}"${a.Assessment_ID === cur ? ' selected' : ''}>${esc(a.Title || 'Untitled')} (${esc(String(a.Term || ''))}, ${esc(String(a.Max_Score))} pts)</option>`).join('')}`,

    load: async () => {
        const s = UploadGrading.s; if (!s) return;
        try {
            const d = await apiFetch(`/api/class-submissions?courseId=${encodeURIComponent(s.courseId)}`);
            if (UploadGrading.s !== s) return;
            s.items = groupUploads(d.submissions);
            s.course = d.course || null;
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
        const grp = $('ugGroup')?.value || '', sort = $('ugSort')?.value || 'new';
        const rows = s.items.filter(g => {
            if (term && g.term !== term) return false;
            if (grp === '__none' ? g.groups.length : (grp && !g.groups.includes(grp))) return false;
            if (req === '__none' ? !!g.reqId : (req && g.reqId !== req)) return false;
            // a row just saved stays in the Not graded view until the next repaint, so it does not jump away under the finger
            if (st === 'none') return !!g.noGrade && (!q || g.title.toLowerCase().includes(q) || g.names.some(n => n.toLowerCase().includes(q)) || g.groups.some(n => n.toLowerCase().includes(q)));
            if (g.noGrade && st !== 'all') return false;   // not meant for grading: only under Not for grading / All uploads
            if (st === 'todo' && gradedG(g) && !s.saved.has(g.key)) return false;
            if (st === 'done' && !gradedG(g)) return false;
            return !q || g.title.toLowerCase().includes(q) || g.names.some(n => n.toLowerCase().includes(q)) || g.groups.some(n => n.toLowerCase().includes(q));
        });
        const cmp = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
        const by = {
            old: (a, b) => cmp(a.time, b.time),
            group: (a, b) => (a.groups.length ? 0 : 1) - (b.groups.length ? 0 : 1) || cmp(a.groups[0] || '', b.groups[0] || '') || cmp(b.time, a.time),
            name: (a, b) => cmp(a.names[0], b.names[0]) || cmp(b.time, a.time),
            title: (a, b) => cmp(a.title, b.title) || cmp(b.time, a.time)
        }[sort];
        return by ? rows.sort(by) : rows;   // "new" keeps the server order (newest first)
    },

    // Group choices come from the uploads themselves; the chosen one stays selected. The closed Filters card says what is active.
    paintFilters: () => {
        const s = UploadGrading.s, sel = $('ugGroup'); if (!s || !sel) return;
        const cur = sel.value, names = [...new Set(s.items.flatMap(g => g.groups))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const hasNone = s.items.some(g => !g.groups.length);
        sel.innerHTML = `<option value="">All groups</option>${names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}${hasNone && names.length ? '<option value="__none">No group</option>' : ''}`;
        sel.value = [...sel.options].some(o => o.value === cur) ? cur : '';
        const label = (id) => { const e = $(id); return e && e.value ? e.options[e.selectedIndex].textContent : ''; };
        const info = $('ugFilterInfo');
        if (info) info.textContent = [label('ugStatus'), label('ugTerm'), label('ugGroup') && 'Group: ' + label('ugGroup'), $('ugReq')?.value && 'Requirement', ($('ugSort')?.value || 'new') !== 'new' && 'Sorted: ' + label('ugSort')].filter(Boolean).join(' · ');
    },

    // Mark an upload (a group upload: every member) as not meant for grading, or put it back. It leaves the to-grade list and the bell count.
    setNoGrade: async (key, flag, btn) => {
        const s = UploadGrading.s; if (!s) return;
        const g = s.items.find(x => x.key === key); if (!g) return;
        if (btn) btn.disabled = true;
        try {
            await apiFetch('/api/submission-no-grade', { method: 'POST', body: JSON.stringify({ submissionId: g.id, fileUrl: g.fileUrl || null, noGrade: flag }) });
            g.noGrade = flag; s.picked.delete(key);
            UI.success(flag ? 'Marked as not for grading.' : 'Back in the grading list.');
            UploadGrading.paint(); LecturerToday.refresh();
        } catch (err) { UI.error(err.message || 'Could not save.'); if (btn) btn.disabled = false; }
    },

    countText: () => {
        const s = UploadGrading.s; if (!s) return '';
        const todo = s.items.filter(g => !g.noGrade && !gradedG(g)).length, none = s.items.filter(g => g.noGrade).length;
        return `${todo} to grade · ${s.items.length} upload${s.items.length === 1 ? '' : 's'} in total${none ? ` · ${none} not for grading` : ''}`;
    },

    paint: () => {
        const s = UploadGrading.s, list = $('ugList'); if (!s || !list) return;
        $('ugCount').textContent = UploadGrading.countText();
        UploadGrading.paintFilters();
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
        if (g.noGrade) return `<li data-ug-row="${esc(g.key)}" class="p-3 bg-gray-50 border border-gray-200 rounded-lg">
            <div class="flex items-start justify-between gap-2"><div class="min-w-0 flex-1">
                <p class="text-sm font-bold text-gray-900 break-words">${esc(g.title || 'Untitled')} <span class="text-[10px] font-black uppercase tracking-wider bg-gray-700 text-white px-1.5 py-0.5 rounded ml-1">Not for grading</span></p>
                <p class="text-xs text-gray-700 mt-0.5">${group ? '<i class="fa-solid fa-users mr-1" aria-hidden="true"></i>' : ''}${who}</p>
                ${UploadGrading.classLine(g)}
                <p class="text-[11px] text-gray-600 mt-0.5">${esc(when(g.time))}</p></div>
                <a href="${safeUrl(fileViewUrl(g.fileUrl))}" target="_blank" rel="noopener noreferrer" class="shrink-0 min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center gap-1 rounded-md border border-gray-300 bg-white text-xs font-bold text-gray-800 hover:bg-gray-100"><i class="fa-regular fa-eye" aria-hidden="true"></i>View</a></div>
            <button type="button" data-ug-nograde="${esc(g.key)}" data-flag="0" class="mt-2 w-full min-h-[44px] px-3 rounded-md border border-blue-200 bg-white text-sm font-bold text-blue-700 hover:bg-blue-50"><i class="fa-solid fa-rotate-left mr-1" aria-hidden="true"></i>Put back to grading</button></li>`;
        const done = gradedG(g), some = g.members.some(m => GRADE_FIELDS.some(([k]) => m.grades[k] != null));
        const state = done ? '<i class="fa-solid fa-circle-check mr-1" aria-hidden="true"></i>Graded' : some ? 'Some members graded' : 'Not graded yet';
        const pick = s.pick ? `<label class="shrink-0 -ml-1 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"><span class="sr-only">Select ${esc(g.title || 'upload')}</span><input type="checkbox" data-ug-pick="${esc(g.key)}" class="w-5 h-5"${s.picked.has(g.key) ? ' checked' : ''}></label>` : '';
        return `<li data-ug-row="${esc(g.key)}" class="p-3 bg-white border ${s.pick && s.picked.has(g.key) ? 'border-blue-500 ring-1 ring-blue-300' : 'border-gray-200'} rounded-lg shadow-sm">
            <div class="flex items-start justify-between gap-2">
                ${pick}<div class="min-w-0 flex-1">
                    <p class="text-sm font-bold text-gray-900 break-words">${esc(g.title || 'Untitled')} <span class="text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded ml-1">${esc(g.term)}</span></p>
                    <p class="text-xs text-gray-700 mt-0.5">${group ? '<i class="fa-solid fa-users mr-1" aria-hidden="true"></i>' : ''}${who}</p>
                    ${UploadGrading.classLine(g)}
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
            <div class="mt-2" data-ug-asbox><p class="text-[11px] font-bold text-gray-500 uppercase">Also record in Record Scores</p>
                ${GRADE_FIELDS.map(([k, n]) => `<div class="flex items-center gap-2 mt-1"><label for="ugAs-${esc(g.key)}-${k}" class="w-20 shrink-0 text-xs font-bold text-gray-700">${n}</label><select id="ugAs-${esc(g.key)}-${k}" data-ug-as="${esc(g.key)}" data-ug-f="${k}" class="flex-1 min-w-0 min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white">${UploadGrading.assessOptions(g.assess[k] || '')}</select></div>`).join('')}
                <p data-ug-asnote="${esc(g.key)}" class="text-[11px] text-gray-600 mt-1">${UploadGrading.assessNote(g)}</p></div>
            ${group ? `<button type="button" data-ug-split="${esc(g.key)}" aria-pressed="${split}" class="mt-2 min-h-[44px] px-3 rounded-md border border-purple-200 bg-purple-50 text-xs font-bold text-purple-800 hover:bg-purple-100"><i class="fa-solid ${split ? 'fa-user-group' : 'fa-user'} mr-1" aria-hidden="true"></i>${split ? 'Same grade for all members' : 'Grade each member separately'}</button>` : ''}
            ${gradeArea}
            <div class="flex items-center justify-between gap-2 mt-2">
                <span data-ug-state class="text-xs font-bold ${done ? 'text-green-700' : 'text-gray-600'}">${state}</span>
                <button type="button" data-ug-save="${esc(g.key)}" class="min-h-[44px] px-4 rounded-md bg-blue-600 text-white text-sm font-bold hover:bg-blue-700">Save grades</button>
            </div>
            <button type="button" data-ug-nograde="${esc(g.key)}" data-flag="1" class="mt-2 w-full min-h-[44px] px-3 rounded-md border border-gray-300 bg-white text-xs font-bold text-gray-700 hover:bg-gray-50"><i class="fa-solid fa-ban mr-1" aria-hidden="true"></i>Not for grading (photo, reference, no mark needed)</button></li>`;
    },

    // Class (code, title, year and section) and the group of the uploader(s), under the name.
    classLine: (g) => {
        const c = (UploadGrading.s && UploadGrading.s.course) || {};
        const cls = [c.code, c.title, c.section].filter(Boolean).join(' · ');
        const grp = g.groups.length ? `<span class="font-bold text-purple-800 bg-purple-100 rounded px-1.5 py-0.5">Group: ${esc(g.groups.join(', '))}</span>` : '';
        return cls || grp ? `<p data-ug-class class="text-[11px] text-gray-600 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">${cls ? `<span>${esc(cls)}</span>` : ''}${grp}</p>` : '';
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

    // Grade boxes holding something that is not a number: the message sits next to each box (the first one gets focus).
    badGrades: (scope) => {
        const bad = [...scope.querySelectorAll('[data-ug]')].filter(i => i.value.trim() !== '' && !Number.isFinite(parseFloat(i.value)));
        if (!bad.length) { UI.error('Enter numbers only.'); return; }
        bad.reverse().forEach(el => UI.fieldError(el, 'Enter a number, like 85.'));
    },

    save: async (key, btn) => {
        const s = UploadGrading.s; const g = s && s.items.find(x => x.key === key); if (!g) return;
        const row = btn.closest('[data-ug-row]');
        const read = (scope) => Object.fromEntries(GRADE_FIELDS.map(([k]) => { const v = scope.querySelector(`[data-ug="${k}"]`).value.trim(); return [k, v === '' ? null : parseFloat(v)]; }));
        const assessments = UploadGrading.readLinks(row);   // null: list not loaded, leave the links alone
        const post = (submissionId, fileUrl, gr) => apiFetch('/api/grade-submission', { method: 'POST', body: JSON.stringify({ submissionId, fileUrl, gradeNarrative: gr.Grade_Narrative, gradeIndividual: gr.Grade_Individual, gradeReport: gr.Grade_Report, ...(assessments ? { assessments } : {}) }) });
        const valid = (gr) => Object.values(gr).every(v => v === null || Number.isFinite(v));
        const split = g.members.length > 1 && s.split.has(key);

        // what to send: one call for everyone (by file), or one call per member (by submission)
        const jobs = split
            ? [...row.querySelectorAll('li[data-ug-member]')].map(li => ({ member: g.members.find(m => m.id === li.querySelector('[data-ug-m]').dataset.ugM), grades: read(li) }))
            : [{ member: null, grades: read(row) }];
        if (!jobs.every(j => valid(j.grades))) { UploadGrading.badGrades(row); return; }
        // Members with different grades and nothing typed for "everyone": do not wipe them by accident.
        if (!split && g.mixed && jobs[0].grades && Object.values(jobs[0].grades).every(v => v === null)) { UI.fieldError(row.querySelector('[data-ug]'), 'Members have different grades. Type a grade for everyone, or grade each member.'); return; }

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
            if (assessments) g.assess = { ...assessments };
            const note = row.querySelector('[data-ug-asnote]'); if (note) note.textContent = UploadGrading.assessNote(g);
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

    // Select several: tick uploads, type the grade once, apply it to all of them.
    setPick: (on) => {
        const s = UploadGrading.s; if (!s) return;
        s.pick = on; if (!on) s.picked.clear();
        const b = $('ugPickBtn'); if (b) { b.setAttribute('aria-pressed', String(on)); b.innerHTML = on ? '<i class="fa-solid fa-xmark mr-1" aria-hidden="true"></i>Done selecting' : '<i class="fa-regular fa-square-check mr-1" aria-hidden="true"></i>Select several'; }
        $('ugBulkBar')?.classList.toggle('hidden', !on);
        UploadGrading.paint(); UploadGrading.pickCount();
    },
    pickCount: () => {
        const s = UploadGrading.s; if (!s) return;
        const n = s.picked.size; const el = $('ugBulkCount'); if (el) el.textContent = n ? `${n} selected` : 'Tick the uploads to grade together';
        const ap = $('ugBulkApply'); if (ap) ap.disabled = !n;
    },
    pickSet: (key, on) => {
        const s = UploadGrading.s; if (!s) return;
        on ? s.picked.add(key) : s.picked.delete(key);
        const row = document.querySelector(`[data-ug-row="${CSS.escape(key)}"]`);
        if (row) { row.classList.toggle('border-blue-500', on); row.classList.toggle('ring-1', on); row.classList.toggle('ring-blue-300', on); row.classList.toggle('border-gray-200', !on); }
        UploadGrading.pickCount();
    },
    pickAll: (on) => {
        const s = UploadGrading.s; if (!s) return;
        UploadGrading.visible().forEach(g => on ? s.picked.add(g.key) : s.picked.delete(g.key));
        UploadGrading.paint(); UploadGrading.pickCount();
    },
    applyBulk: async () => {
        const s = UploadGrading.s; if (!s || !s.picked.size) return;
        const bar = $('ugBulkBar');
        const typed = Object.fromEntries(GRADE_FIELDS.map(([k]) => { const v = bar.querySelector(`[data-ug="${k}"]`).value.trim(); return [k, v === '' ? undefined : parseFloat(v)]; }));
        const set = Object.entries(typed).filter(([, v]) => v !== undefined);
        if (!set.length) { UI.fieldError(bar.querySelector('[data-ug]'), 'Type at least one grade to apply.'); return; }
        if (set.some(([, v]) => !Number.isFinite(v))) { UploadGrading.badGrades(bar); return; }
        const picked = s.items.filter(g => s.picked.has(g.key) && !g.noGrade);
        const what = set.map(([k, v]) => `${k.replace('Grade_', '')} ${v}`).join(', ');
        if (!await UI.confirm({ title: 'Apply grades', message: `Give ${what} to ${picked.length} upload${picked.length === 1 ? '' : 's'}? Existing grades in those boxes are replaced.`, confirmText: 'Apply' })) return;
        let link = null;   // the assessments to copy to for the upload being applied
        const post = (submissionId, fileUrl, gr) => apiFetch('/api/grade-submission', { method: 'POST', body: JSON.stringify({ submissionId, fileUrl, gradeNarrative: gr.Grade_Narrative ?? null, gradeIndividual: gr.Grade_Individual ?? null, gradeReport: gr.Grade_Report ?? null, ...(link ? { assessments: link } : {}) }) });
        const bulkAs = Object.fromEntries(GRADE_FIELDS.map(([k]) => [k, ($('ugBulkAs-' + k) || { value: '__keep' }).value]));
        const ap = $('ugBulkApply'); ap.disabled = true; const old = ap.textContent; ap.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>';
        let done = 0;
        try {
            for (const g of picked) {
                link = Object.fromEntries(GRADE_FIELDS.map(([k]) => [k, bulkAs[k] === '__keep' ? (g.assess[k] || '') : bulkAs[k]]));
                // typed boxes replace; boxes left empty keep what the upload (or each member) already has
                if (g.mixed) { for (const m of g.members) { const gr = { ...m.grades, ...Object.fromEntries(set) }; await post(m.id, null, gr); m.grades = gr; } }
                else { const gr = { ...g.grades, ...Object.fromEntries(set) }; await post(g.id, g.fileUrl || null, gr); g.members.forEach(m => { m.grades = { ...gr }; }); g.grades = { ...gr }; }
                g.mixed = g.members.some(m => !same(m.grades, g.members[0].grades)); if (!g.mixed) g.grades = { ...g.members[0].grades };
                g.assess = { ...link };
                s.saved.add(g.key); done++;
            }
            LecturerToday.refresh();
            UI.success(`Grades applied to ${done} upload${done === 1 ? '' : 's'}.`);
            s.picked.clear(); bar.querySelectorAll('[data-ug]').forEach(i => { i.value = ''; });
            UploadGrading.paint(); UploadGrading.pickCount();
        } catch (e) {
            UI.error(done ? `Applied to ${done} of ${picked.length}, then it stopped: ${e.message || 'could not save'}. Apply again for the rest.` : (e.message || 'Could not save.'));
            UploadGrading.paint();
        } finally { ap.textContent = old; UploadGrading.pickCount(); }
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
            const ng = e.target.closest('[data-ug-nograde]'); if (ng) { UploadGrading.setNoGrade(ng.dataset.ugNograde, ng.dataset.flag === '1', ng); return; }
            const sp = e.target.closest('[data-ug-split]'); if (sp) { UploadGrading.toggleSplit(sp.dataset.ugSplit); return; }
            const ed = e.target.closest('[data-ug-edit]'); if (ed) { UploadGrading.edit(ed.dataset.ugEdit); return; }
            if (e.target.closest('#ugPickBtn')) { UploadGrading.setPick(!(UploadGrading.s && UploadGrading.s.pick)); return; }
            if (e.target.closest('#ugPickAll')) { UploadGrading.pickAll(true); return; }
            if (e.target.closest('#ugPickNone')) { UploadGrading.pickAll(false); return; }
            if (e.target.closest('#ugBulkApply')) UploadGrading.applyBulk();
        });
        document.addEventListener('change', (e) => {
            if (e.target.matches && e.target.matches('[data-ug-pick]')) { UploadGrading.pickSet(e.target.dataset.ugPick, e.target.checked); return; }
            if (e.target.matches && e.target.matches('[data-ug-link]')) { UploadGrading.linkTo(e.target.dataset.ugLink, e.target.value, e.target); return; }
            if (['ugStatus', 'ugTerm', 'ugReq', 'ugGroup', 'ugSort'].includes(e.target.id)) { if (UploadGrading.s) UploadGrading.s.saved.clear(); UploadGrading.paint(); }
        });
        document.addEventListener('uploads-changed', async () => { if (UploadGrading.s) { await UploadGrading.loadAssess(); UploadGrading.load(); } });
        document.addEventListener('input', (e) => { if (e.target.id === 'ugSearch') UploadGrading.paint(); });
        // Enter in a grade box saves that row
        document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-ug]')) { e.preventDefault(); e.target.closest('[data-ug-row]')?.querySelector('[data-ug-save]')?.click(); } });
    }
};
