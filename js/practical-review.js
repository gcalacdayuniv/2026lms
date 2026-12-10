// js/practical-review.js
// Saved practical / major-term activity grades: pick an activity and see each group (or student) with the total,
// every criterion and its points, time used and notes. Lecturer-only (GET /api/practical-grades).
import { apiFetch } from './globals.js';
import { UI } from './ui-feedback.js';
import { escapeHtml } from './html-utils.js';
import { fmt, PracticalGrade } from './course-practical.js';
import { loadExcelJS } from './class-grade-export.js';
import { downloadBlob } from './download-utils.js';
import { emptyState } from './empty-state.js';

const $ = (id) => document.getElementById(id);
const num = (n) => String(Math.round(Number(n) * 100) / 100);
// Day a grade was saved (Philippine time), e.g. 2026-12-01, for the Date filter.
const dayOf = (s) => { const d = new Date(String(s || '').replace(' ', 'T') + 'Z'); return isNaN(d) ? '' : new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(d); };
const dayLabel = (k) => new Date(k + 'T12:00:00Z').toLocaleDateString('en-PH', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });
const when = (s) => { const d = new Date(String(s || '').replace(' ', 'T') + 'Z'); return isNaN(d) ? '' : d.toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }); };

// One sheet for one activity: a row per student with every criterion, the total, notes and when it was saved.
// ExcelJS is passed in so this also runs in tests. Criteria columns follow the order first met, matched by name.
export const buildPracticalXlsx = (ExcelJS, { activity, rows }) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(String(activity || 'Activity').replace(/[\\/?*\[\]:]/g, ' ').slice(0, 31) || 'Activity');
    const crit = [];   // { name, max }
    rows.forEach(g => (g.Criteria || []).forEach(c => { if (!crit.some(x => x.name === c.name)) crit.push({ name: c.name, max: Number(c.max) }); }));
    const head = ['Student', 'Group', ...crit.map(c => `${c.name} (${num(c.max)})`), 'Total', 'Highest', 'Notes', 'Time used (min)', 'Saved'];
    ws.addRow(head).font = { bold: true };
    [...rows].sort((a, b) => String(a.Group_Name || '').localeCompare(String(b.Group_Name || '')) || String(a.Name || '').localeCompare(String(b.Name || ''))).forEach(g => {
        const byName = new Map((g.Criteria || []).map(c => [c.name, c.score]));
        const free = String(g.Notes || '').split('\n').filter((l, i) => !(i === 0 && (g.Criteria || []).length)).join('\n');   // the first line repeats the criteria
        ws.addRow([g.Name || g.Student_ID, g.Group_Name || '', ...crit.map(c => (byName.has(c.name) ? Number(byName.get(c.name)) : '')), g.Score == null ? '' : Number(g.Score), g.Max_Score == null ? '' : Number(g.Max_Score), free, g.Elapsed_Seconds ? Math.round(g.Elapsed_Seconds / 6) / 10 : '', when(g.Updated_At)]);
    });
    ws.columns.forEach((c, i) => { c.width = i === 0 ? 28 : i === head.length - 3 ? 36 : 14; });
    ws.views = [{ state: 'frozen', xSplit: 1, ySplit: 1 }];
    return wb;
};

export const PracticalReview = {
    s: null,

    open: async (courseId) => {
        if (!courseId) return;
        UI.overlay({
            id: 'practicalReviewModal', label: 'Saved practical grades', z: 195, padClass: 'p-0',
            panelClass: 'sheet-panel page-full bg-white h-full overflow-y-auto p-4 sm:rounded-none',
            onClose: () => { PracticalReview.s = null; },
            html: `
            <div class="max-w-3xl mx-auto">
                <div class="flex items-center justify-between gap-3 mb-3">
                    <h3 class="text-lg font-black text-gray-900"><i class="fa-solid fa-list-check text-emerald-600 mr-2" aria-hidden="true"></i>Saved practical grades</h3>
                    <button type="button" data-overlay-close aria-label="Close" class="min-w-[44px] min-h-[44px] rounded-full text-gray-500 hover:bg-gray-100 text-xl"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
                </div>
                <label for="prvActivity" class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Activity</label>
                <div class="flex gap-2 mb-3">
                    <select id="prvActivity" class="flex-1 min-w-0 border border-gray-300 rounded-md px-3 py-2 text-base bg-white"><option>Loading...</option></select>
                    <button type="button" id="prvExport" class="min-h-[44px] px-3 rounded-md bg-emerald-700 text-white text-sm font-bold whitespace-nowrap hover:bg-emerald-800"><i class="fa-solid fa-file-excel mr-1" aria-hidden="true"></i>Excel</button>
                </div>
                <div id="prvActions" class="hidden flex gap-2 mb-3">
                    <button type="button" id="prvCopy" class="flex-1 min-h-[44px] px-3 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-sm font-bold"><i class="fa-solid fa-table-list mr-1" aria-hidden="true"></i>Send to Record Scores</button>
                    <button type="button" id="prvDelAct" class="flex-1 min-h-[44px] px-3 rounded-md bg-red-50 text-red-700 border border-red-200 text-sm font-bold"><i class="fa-solid fa-trash mr-1" aria-hidden="true"></i>Delete activity</button>
                </div>
                <div id="prvFilters" class="hidden grid grid-cols-2 gap-2 mb-3">
                    <div><label for="prvDate" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Date</label>
                        <select id="prvDate" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"></select></div>
                    <div><label for="prvGroup" class="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-1">Group</label>
                        <select id="prvGroup" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white"></select></div>
                    <div class="col-span-2"><label for="prvSearch" class="sr-only">Search saved grades by name</label>
                        <input id="prvSearch" type="search" placeholder="Search name or group" autocomplete="off" class="w-full min-h-[44px] border border-gray-300 rounded-md px-3 text-base bg-white"></div>
                </div>
                <div id="prvError" role="alert" class="hidden bg-red-100 text-red-700 p-2 rounded text-sm font-medium mb-3"></div>
                <div id="prvList"></div>
            </div>`
        });
        PracticalReview.s = { courseId, grades: [] };
        PracticalReview.load();
    },

    load: async () => {
        const s = PracticalReview.s; if (!s) return;
        try {
            const r = await apiFetch(`/api/practical-grades?courseId=${encodeURIComponent(s.courseId)}`);
            if (PracticalReview.s !== s) return;
            s.grades = r.grades || [];
            const acts = [...new Set(s.grades.map(g => g.Activity))];   // newest first (the API sorts by update time)
            $('prvActivity').innerHTML = acts.length ? acts.map(a => `<option value="${escapeHtml(a)}">${escapeHtml(a)}</option>`).join('') : '<option value="">No saved grades yet</option>';
            PracticalReview.paint();
        } catch (e) { const el = $('prvError'); if (el) { el.textContent = (e && e.message) || 'Could not load the grades.'; el.classList.remove('hidden'); } }
    },

    // Date and Group lists follow the chosen activity; a choice that no longer exists falls back to All.
    paintFilters: (all) => {
        const box = $('prvFilters'); if (!box) return;
        box.classList.toggle('hidden', all.length < 2);
        const days = [...new Set(all.map(g => dayOf(g.Updated_At)).filter(Boolean))].sort().reverse();
        const groups = [...new Set(all.map(g => g.Group_Name).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const hasSolo = all.some(g => !g.Group_Name);
        const fill = (sel, html, keep) => { if (sel.dataset.sig === html) return; sel.dataset.sig = html; sel.innerHTML = html; sel.value = [...sel.options].some(o => o.value === keep) ? keep : ''; };
        fill($('prvDate'), '<option value="">All dates</option>' + days.map(d => `<option value="${d}">${escapeHtml(dayLabel(d))}</option>`).join(''), $('prvDate').value);
        fill($('prvGroup'), '<option value="">All groups</option>' + groups.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('') + (hasSolo && groups.length ? '<option value="__solo">Individuals</option>' : ''), $('prvGroup').value);
    },

    // Members of one group saved together share a card when their grade and criteria are identical.
    cards: (grades) => {
        const map = new Map();
        grades.forEach(g => {
            const k = g.Group_Name ? [g.Group_Name, g.Score, JSON.stringify(g.Criteria), g.Notes || ''].join('|') : 'solo|' + g.Student_ID;
            if (!map.has(k)) map.set(k, { title: g.Group_Name || '', rows: [] });
            map.get(k).rows.push(g);
        });
        return [...map.values()];
    },

    paint: () => {
        const s = PracticalReview.s, box = $('prvList'); if (!s || !box) return;
        const act = $('prvActivity').value, all = s.grades.filter(g => g.Activity === act);
        PracticalReview.paintFilters(all);
        $('prvActions').classList.toggle('hidden', !all.length);
        const day = $('prvDate').value, grp = $('prvGroup').value, q = ($('prvSearch').value || '').trim().toLowerCase();
        const list = all.filter(g => (!day || dayOf(g.Updated_At) === day)
            && (!grp || (grp === '__solo' ? !g.Group_Name : g.Group_Name === grp))
            && (!q || `${g.Name || ''} ${g.Student_ID || ''} ${g.Group_Name || ''}`.toLowerCase().includes(q)));
        if (all.length && !list.length) { box.innerHTML = emptyState({ icon: 'fa-solid fa-filter', title: 'No grades match', hint: 'Change the date or group, or clear the search.', compact: true }); return; }
        if (!list.length) { box.innerHTML = emptyState({ icon: 'fa-solid fa-clipboard-list', title: 'No saved grades yet', hint: 'Open the Activity caller, draw a group or student, then tap Grade.', compact: true }); return; }
        const cards = PracticalReview.cards(list).sort((a, b) => (a.title || a.rows[0].Name || '').localeCompare(b.title || b.rows[0].Name || ''));
        s.shown = cards;
        const scored = list.filter(g => g.Score != null);
        const avg = scored.length ? num(scored.reduce((a, g) => a + Number(g.Score), 0) / scored.length) : '';
        const max = list[0].Max_Score;
        box.innerHTML = `<p class="text-sm text-gray-600 mb-3">${cards.length} card${cards.length === 1 ? '' : 's'}, ${list.length} student${list.length === 1 ? '' : 's'}${avg !== '' ? ` · average ${avg}${max ? ' / ' + num(max) : ''}` : ''}</p>` +
            cards.map((c, idx) => {
                const g = c.rows[0], parts = g.Criteria || [];
                const names = c.rows.map(r => escapeHtml(r.Name || r.Student_ID)).join(', ');
                const mx = g.Max_Score != null ? g.Max_Score : parts.reduce((a, p) => a + Number(p.max), 0);
                return `<article class="rounded-xl border border-gray-200 p-3 mb-3">
                    <div class="flex items-start justify-between gap-3">
                        <div class="min-w-0"><p class="font-black text-gray-900 break-words">${escapeHtml(c.title || g.Name || g.Student_ID)}</p>
                            ${c.title ? `<p class="text-sm text-gray-600 break-words">${names}</p>` : ''}</div>
                        <p class="shrink-0 text-right"><span class="text-2xl font-black text-emerald-600 tabular-nums">${g.Score == null ? '-' : num(g.Score)}</span>${mx ? `<span class="text-sm font-bold text-gray-500"> / ${num(mx)}</span>` : ''}</p>
                    </div>
                    ${parts.length ? `<ul class="mt-2 space-y-1.5">${parts.map(p => `<li><div class="flex justify-between text-sm"><span class="font-medium text-gray-700">${escapeHtml(p.name)}</span><span class="font-bold tabular-nums">${num(p.score)} / ${num(p.max)}</span></div>
                        <div class="h-1.5 rounded bg-gray-100 overflow-hidden"><div class="h-full bg-emerald-500" style="width:${Math.max(0, Math.min(100, Number(p.max) ? p.score / p.max * 100 : 0))}%"></div></div></li>`).join('')}</ul>` : ''}
                    ${g.Notes && !parts.length ? `<p class="mt-2 text-sm text-gray-700 whitespace-pre-wrap">${escapeHtml(g.Notes)}</p>` : (g.Notes && g.Notes.split('\n').slice(1).join('\n') ? `<p class="mt-2 text-sm text-gray-700 whitespace-pre-wrap">${escapeHtml(g.Notes.split('\n').slice(1).join('\n'))}</p>` : '')}
                    <div class="mt-2 flex items-center justify-between gap-2"><p class="text-xs text-gray-500">${escapeHtml(when(g.Updated_At))}${g.Timer_Seconds ? ` · time used ${fmt(g.Elapsed_Seconds || 0)} of ${fmt(g.Timer_Seconds)}` : ''}${g.Assessment_ID ? ' · copied to Record Scores' : ' · not in Record Scores'}</p>
                        <div class="flex gap-2 shrink-0"><button type="button" data-prv-del="${idx}" aria-label="Delete this grade" class="min-h-[44px] min-w-[44px] px-3 rounded-md bg-red-50 text-red-700 border border-red-200 text-sm font-bold"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
                        <button type="button" data-prv-edit="${idx}" class="min-h-[44px] px-4 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-sm font-bold"><i class="fa-solid fa-pen mr-1" aria-hidden="true"></i>Edit</button></div></div>
                </article>`;
            }).join('');
    },

    exportXlsx: async () => {
        const s = PracticalReview.s, act = $('prvActivity') && $('prvActivity').value;
        const rows = s ? s.grades.filter(g => g.Activity === act) : [];
        if (!rows.length) { UI.error('Nothing to export for this activity yet.'); return; }
        const btn = $('prvExport'); if (btn) btn.disabled = true;
        try {
            const ExcelJS = await loadExcelJS();
            const buffer = await buildPracticalXlsx(ExcelJS, { activity: act, rows }).xlsx.writeBuffer();
            await downloadBlob(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${String(act).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'activity'}_grades.xlsx`);
        } catch (e) { UI.error((e && e.message) || 'Could not make the Excel file.'); }
        if (btn) btn.disabled = false;
    },

    // Delete one card (its students) or the whole activity. When the grade was copied to Record Scores, ask whether to take that score out too.
    remove: async (rows, whole) => {
        const s = PracticalReview.s; if (!s || !rows.length) return;
        const act = rows[0].Activity, linked = rows.some(r => r.Assessment_ID && r.Score != null);
        const who = whole ? `the whole activity "${act}" (${rows.length} grade${rows.length === 1 ? '' : 's'})` : (rows.length === 1 ? (rows[0].Name || rows[0].Student_ID) + "'s grade" : `the grade of ${rows.length} students`);
        const okDel = await UI.confirm({ title: 'Delete grade?', message: `Delete ${who}? This cannot be undone.`, confirmText: 'Delete', danger: true });
        if (!okDel) return;
        let removeScores = false;
        if (linked) removeScores = await UI.confirm({ title: 'Also remove it from Record Scores?', message: 'The copied score is removed only where it was not changed after copying.', confirmText: 'Remove it too', cancelText: 'Keep the score' });
        try {
            const r = await apiFetch('/api/practical-grade-delete', { method: 'POST', body: JSON.stringify({ courseId: s.courseId, activity: act, studentIds: whole ? undefined : rows.map(x => x.Student_ID), removeScores }) });
            UI.success(`Deleted ${r.deleted} grade${r.deleted === 1 ? '' : 's'}${r.scoresRemoved ? ` and ${r.scoresRemoved} score${r.scoresRemoved === 1 ? '' : 's'} in Record Scores` : ''}.`);
            await PracticalReview.load();
        } catch (e) { UI.error((e && e.message) || 'Could not delete.'); }
    },

    // Send every grade of the chosen activity to an assessment in Record Scores.
    sendToScores: async () => {
        const s = PracticalReview.s, act = $('prvActivity') && $('prvActivity').value; if (!s || !act) return;
        let list = [];
        try { list = (await apiFetch(`/api/assessments?courseId=${encodeURIComponent(s.courseId)}`)).assessments || []; } catch (e) { UI.error((e && e.message) || 'Could not load the assessments.'); return; }
        if (!list.length) { UI.error('This class has no assessment yet. Create one in Record Scores first.'); return; }
        const last = (s.grades.find(g => g.Activity === act && g.Assessment_ID) || {}).Assessment_ID || PracticalGrade.linkFor(s.courseId, act);
        const o = UI.overlay({
            id: 'prvCopyModal', label: 'Send to Record Scores', z: 420, padClass: 'p-4', panelClass: 'bg-white rounded-2xl shadow-xl w-full max-w-sm p-5',
            html: `<h3 class="text-base font-black text-gray-900 mb-1">Send to Record Scores</h3>
                <p class="text-sm text-gray-600 mb-3">Every grade of "${escapeHtml(act)}" replaces that student's score in the assessment you choose.</p>
                <label for="prvCopyTo" class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Assessment</label>
                <select id="prvCopyTo" class="w-full min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white mb-4">${list.map(a => `<option value="${escapeHtml(a.Assessment_ID)}" ${a.Assessment_ID === last ? 'selected' : ''}>${escapeHtml(a.Title || 'Untitled')} (${escapeHtml(String(a.Term || ''))}, ${a.Max_Score} pts)</option>`).join('')}</select>
                <div class="flex gap-2"><button type="button" data-overlay-close class="min-h-[44px] px-4 rounded-md bg-gray-100 text-gray-700 font-bold">Cancel</button>
                <button type="button" id="prvCopyGo" class="flex-1 min-h-[44px] rounded-md bg-blue-600 text-white font-bold hover:bg-blue-700">Send</button></div>`
        });
        const go = o.panel.querySelector('#prvCopyGo');
        go.addEventListener('click', async () => {
            go.disabled = true;
            try {
                const assessmentId = o.panel.querySelector('#prvCopyTo').value;
                const r = await apiFetch('/api/practical-copy-scores', { method: 'POST', body: JSON.stringify({ courseId: s.courseId, activity: act, assessmentId }) });
                PracticalGrade.rememberLink(s.courseId, act, assessmentId);
                o.close(); UI.success(`Sent ${r.copied} score${r.copied === 1 ? '' : 's'} to Record Scores.`);
                await PracticalReview.load();
            } catch (e) { go.disabled = false; UI.error((e && e.message) || 'Could not send the scores.'); }
        });
    },

    // Reopen a saved card in the grading screen with its criteria and scores; saving replaces the old grade.
    edit: (idx) => {
        const s = PracticalReview.s, c = s && s.shown && s.shown[idx]; if (!c) return;
        const g = c.rows[0];
        PracticalGrade.open({
            courseId: s.courseId, targets: c.rows.map(r => ({ User_ID: r.Student_ID, Name: r.Name || r.Student_ID })),
            groupName: c.title || '', setId: g.Set_ID || '',
            edit: { activity: g.Activity, assessmentId: g.Assessment_ID || '', criteria: g.Criteria || [], score: g.Score, notes: g.Notes || '' }
        });
    },

    init: () => {
        document.addEventListener('click', (e) => {
            if (e.target.closest('#prvExport')) { PracticalReview.exportXlsx(); return; }
            if (e.target.closest('#prvCopy')) { PracticalReview.sendToScores(); return; }
            if (e.target.closest('#prvDelAct')) { const s = PracticalReview.s, a = $('prvActivity') && $('prvActivity').value; if (s && a) PracticalReview.remove(s.grades.filter(g => g.Activity === a), true); return; }
            const dl = e.target.closest('[data-prv-del]'); if (dl) { const c = PracticalReview.s && PracticalReview.s.shown && PracticalReview.s.shown[Number(dl.dataset.prvDel)]; if (c) PracticalReview.remove(c.rows, false); return; }
            const ed = e.target.closest('[data-prv-edit]'); if (ed) { PracticalReview.edit(Number(ed.dataset.prvEdit)); return; }
            if (e.target.closest('#openPracticalReviewBtn, #gcReview')) PracticalReview.open(window.location.hash.replace('#class-', ''));
        });
        document.addEventListener('change', (e) => {
            if (e.target.id === 'prvActivity') { ['prvDate', 'prvGroup'].forEach(id => { const el = $(id); if (el) { el.dataset.sig = ''; el.value = ''; } }); const q = $('prvSearch'); if (q) q.value = ''; PracticalReview.paint(); }
            else if (e.target.id === 'prvDate' || e.target.id === 'prvGroup') PracticalReview.paint();
        });
        document.addEventListener('input', (e) => { if (e.target.id === 'prvSearch') PracticalReview.paint(); });
        // A grade was just saved: refresh the review if it is open.
        document.addEventListener('practical-saved', () => { if ($('practicalReviewModal')) PracticalReview.load(); });
    }
};
