// js/upload-grading.js
// "Uploads to grade": every upload of a class in one list, so the lecturer grades without opening each student's summary.
// Filter by status (Not graded / Graded / All), term and name or title. Rows of a group upload share one file and are shown once.
// Data: GET /api/class-submissions (lecturer only). Saving uses the same POST /api/grade-submission as the history cards.
import { apiFetch } from './globals.js';
import { UI } from './ui-feedback.js';
import { Skeleton } from './skeletons.js';
import { emptyState } from './empty-state.js';
import { escapeHtml as esc, safeUrl, fileViewUrl } from './html-utils.js';
import { LecturerToday } from './lecturer-today.js';
import { SubmissionEdit } from './submission-edit.js';

const $ = (id) => document.getElementById(id);
const GRADE_FIELDS = [['Grade_Narrative', 'Narrative', 'ugNarr'], ['Grade_Individual', 'Individual', 'ugInd'], ['Grade_Report', 'Report', 'ugRep']];
const isGraded = (r) => GRADE_FIELDS.some(([k]) => r[k] != null);
const when = (s) => { const d = new Date(String(s || '').replace(' ', 'T') + 'Z'); return isNaN(d) ? '' : d.toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }); };
// The note without the "[Group Upload by ...]" tags the system adds.
const plainDesc = (d) => String(d || '').split(/\n\n\[(?:Group Upload by:|Uploaded by lecturer:)/)[0].replace(/\[(?:Group Upload by|Included Members): .*?\]/g, '').trim();
const shortName = (n) => String(n || '').trim() || 'Unknown student';

// One entry per file: a group upload has a row per member with the same File_URL (grading one grades them all, as the server does).
export const groupUploads = (rows) => {
    const by = new Map();
    for (const r of rows || []) {
        const key = r.File_URL || r.Submission_ID;
        let g = by.get(key);
        if (!g) { g = { key, id: r.Submission_ID, fileUrl: r.File_URL || '', title: r.Title || '', term: r.Term || '', type: r.Type || '', time: r.Timestamp || '', desc: r.Description || '', names: [], grades: {} }; by.set(key, g); }
        g.names.push(shortName(r.Name));
        GRADE_FIELDS.forEach(([k]) => { if (g.grades[k] == null && r[k] != null) g.grades[k] = r[k]; });
        if (String(r.Timestamp || '') > g.time) g.time = r.Timestamp;
    }
    return [...by.values()];
};
const gradedG = (g) => GRADE_FIELDS.some(([k]) => g.grades[k] != null);

export const UploadGrading = {
    s: null,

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
                <div class="grid grid-cols-2 gap-2 mb-2">
                    <div><label for="ugStatus" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Show</label>
                        <select id="ugStatus" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="todo">Not graded</option><option value="done">Graded</option><option value="all">All uploads</option></select></div>
                    <div><label for="ugTerm" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Term</label>
                        <select id="ugTerm" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"><option value="">All terms</option><option value="MidTerm">Mid Term</option><option value="FinalTerm">Final Term</option></select></div>
                    <div class="col-span-2"><label for="ugSearch" class="sr-only">Search uploads by student or title</label>
                        <input id="ugSearch" type="search" placeholder="Search student or title" autocomplete="off" class="w-full min-h-[44px] border border-gray-300 rounded-md px-3 text-base bg-white"></div>
                </div>
                <p id="ugCount" class="text-sm font-bold text-gray-700 mb-2" aria-live="polite"></p>
                <div id="ugError" role="alert" class="hidden bg-red-100 text-red-700 p-2 rounded text-sm font-medium mb-3"></div>
                <div id="ugList">${Skeleton.list('Loading uploads…', 5)}</div>
            </div>`
        });
        UploadGrading.s = { courseId, items: [], saved: new Set() };
        UploadGrading.load();
    },

    load: async () => {
        const s = UploadGrading.s; if (!s) return;
        try {
            const d = await apiFetch(`/api/class-submissions?courseId=${encodeURIComponent(s.courseId)}`);
            if (UploadGrading.s !== s) return;
            s.items = groupUploads(d.submissions);
            $('ugError')?.classList.add('hidden');
            UploadGrading.paint();
        } catch (e) {
            const er = $('ugError'); if (er) { er.textContent = e.message || 'Could not load uploads.'; er.classList.remove('hidden'); }
            const l = $('ugList'); if (l) l.innerHTML = '';
        }
    },

    visible: () => {
        const s = UploadGrading.s; if (!s) return [];
        const st = $('ugStatus')?.value || 'todo', term = $('ugTerm')?.value || '', q = ($('ugSearch')?.value || '').trim().toLowerCase();
        return s.items.filter(g => {
            if (term && g.term !== term) return false;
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

    rowHtml: (g) => {
        const who = g.names.length > 1 ? `${esc(g.names.slice(0, 3).join('; '))}${g.names.length > 3 ? ` +${g.names.length - 3} more` : ''}` : esc(g.names[0]);
        const inputs = GRADE_FIELDS.map(([k, label, id]) => `<div><label for="${id}-${esc(g.key)}" class="block text-[11px] font-bold text-gray-500 uppercase">${label}</label>
            <input id="${id}-${esc(g.key)}" type="number" step="0.1" inputmode="decimal" data-ug="${k}" placeholder="—" value="${g.grades[k] != null ? esc(String(g.grades[k])) : ''}" class="w-full min-h-[44px] px-2 text-base border border-gray-300 rounded-md bg-gray-50"></div>`).join('');
        return `<li data-ug-row="${esc(g.key)}" class="p-3 bg-white border border-gray-200 rounded-lg shadow-sm">
            <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                    <p class="text-sm font-bold text-gray-900 break-words">${esc(g.title || 'Untitled')} <span class="text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded ml-1">${esc(g.term)}</span></p>
                    <p class="text-xs text-gray-700 mt-0.5">${g.names.length > 1 ? '<i class="fa-solid fa-users mr-1" aria-hidden="true"></i>' : ''}${who}</p>
                    <p class="text-[11px] text-gray-600 mt-0.5">${esc(when(g.time))}</p>
                    ${plainDesc(g.desc) ? `<p class="text-xs text-gray-600 mt-1 break-words line-clamp-2">${esc(plainDesc(g.desc))}</p>` : ''}
                </div>
                <div class="shrink-0 flex flex-col gap-1.5">
                    <a href="${safeUrl(fileViewUrl(g.fileUrl))}" target="_blank" rel="noopener noreferrer" class="min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center gap-1 rounded-md border border-gray-300 bg-gray-50 text-xs font-bold text-gray-700 hover:bg-gray-100"><i class="fa-solid ${g.type === 'url' ? 'fa-link' : 'fa-download'}" aria-hidden="true"></i>View</a>
                    <button type="button" data-ug-edit="${esc(g.key)}" class="min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center gap-1 rounded-md border border-blue-200 bg-white text-xs font-bold text-blue-700 hover:bg-blue-50"><i class="fa-solid fa-pen" aria-hidden="true"></i>Edit</button>
                </div>
            </div>
            <div class="grid grid-cols-3 gap-2 mt-2">${inputs}</div>
            <div class="flex items-center justify-between gap-2 mt-2">
                <span data-ug-state class="text-xs font-bold ${gradedG(g) ? 'text-green-700' : 'text-gray-600'}">${gradedG(g) ? '<i class="fa-solid fa-circle-check mr-1" aria-hidden="true"></i>Graded' : 'Not graded yet'}</span>
                <button type="button" data-ug-save="${esc(g.key)}" class="min-h-[44px] px-4 rounded-md bg-blue-600 text-white text-sm font-bold hover:bg-blue-700">Save grades</button>
            </div></li>`;
    },

    save: async (key, btn) => {
        const s = UploadGrading.s; const g = s && s.items.find(x => x.key === key); if (!g) return;
        const row = btn.closest('[data-ug-row]');
        const val = (k) => { const v = row.querySelector(`[data-ug="${k}"]`).value.trim(); return v === '' ? null : parseFloat(v); };
        const grades = Object.fromEntries(GRADE_FIELDS.map(([k]) => [k, val(k)]));
        if (Object.values(grades).some(v => v !== null && !Number.isFinite(v))) { UI.error('Enter numbers only.'); return; }
        btn.disabled = true; const old = btn.textContent; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>';
        try {
            await apiFetch('/api/grade-submission', { method: 'POST', body: JSON.stringify({ submissionId: g.id, fileUrl: g.fileUrl || null, gradeNarrative: grades.Grade_Narrative, gradeIndividual: grades.Grade_Individual, gradeReport: grades.Grade_Report }) });
            g.grades = Object.fromEntries(Object.entries(grades).filter(([, v]) => v !== null));
            s.saved.add(key);
            const st = row.querySelector('[data-ug-state]'); const done = gradedG(g);
            st.className = `text-xs font-bold ${done ? 'text-green-700' : 'text-gray-600'}`; st.innerHTML = done ? '<i class="fa-solid fa-circle-check mr-1" aria-hidden="true"></i>Saved' : 'Not graded yet';
            $('ugCount').textContent = UploadGrading.countText();
            LecturerToday.refresh();   // the bell's "waiting for a grade" count
            UI.success('Grades saved.');
        } catch (e) { UI.error(e.message || 'Could not save.'); }
        finally { btn.disabled = false; btn.textContent = old; }
    },

    // Term, title and note of an upload (a group upload changes for every member). The list reloads after saving, keeping the filters.
    edit: (key) => {
        const g = UploadGrading.s && UploadGrading.s.items.find(x => x.key === key); if (!g) return;
        SubmissionEdit.openFor({ Submission_ID: g.id, Term: g.term, Title: g.title, Description: g.desc }, () => UploadGrading.load());
    },

    init: () => {
        document.addEventListener('click', (e) => {
            if (e.target.closest('#openUploadGradingBtn')) { UploadGrading.open(window.location.hash.replace('#class-', '')); return; }
            const sv = e.target.closest('[data-ug-save]'); if (sv) { UploadGrading.save(sv.dataset.ugSave, sv); return; }
            const ed = e.target.closest('[data-ug-edit]'); if (ed) UploadGrading.edit(ed.dataset.ugEdit);
        });
        document.addEventListener('change', (e) => { if (e.target.id === 'ugStatus' || e.target.id === 'ugTerm') { if (UploadGrading.s) UploadGrading.s.saved.clear(); UploadGrading.paint(); } });
        document.addEventListener('input', (e) => { if (e.target.id === 'ugSearch') UploadGrading.paint(); });
        // Enter in a grade box saves that row
        document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-ug]')) { e.preventDefault(); e.target.closest('[data-ug-row]')?.querySelector('[data-ug-save]')?.click(); } });
    }
};
