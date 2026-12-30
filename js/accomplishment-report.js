// js/accomplishment-report.js
// Lecturer: Manage > Accomplishment Report. Lists the online class days of a period (marked on the attendance screen, with their
// Meet id and screenshot, set on the class screen), and makes a Word and a PDF file like the faculty's revised 2024 form.
// One document per unit = college + department, each with its own chairperson and dean (a lecturer may be shared to several colleges or departments,
// and the people change, so everything stays editable); every course class gets its unit in Edit class (class screen). The Meet id and the screenshot of a day are set on the class screen; the output text is made automatically; days of the same course with the same topics always share one row.
// Data: GET /api/accomplishment-data, GET/POST /api/report-profile, POST /api/class-mode-link, GET/POST /api/class-mode-proof.
import { apiFetch, apiPost, AppState } from './globals.js';
import { UI } from './ui-feedback.js';
import { escapeHtml as esc } from './html-utils.js';
import { emptyState } from './empty-state.js';
import { getLocalDateString } from './date-utils.js';
import { halfMonth, shiftHalf, coveredDates, buildReport, problems, shortDate, groupByUnit, unitLabel, coursesOf, fileName } from './accomplishment-model.js';

const $ = (id) => document.getElementById(id);
const UNIT_FIELDS = [
    ['college', 'College', 'ACCOUNTANCY AND BUSINESS ADMINISTRATION'], ['department', 'Home department', 'FINANCIAL MANAGEMENT DEPARTMENT'],
    ['chairName', 'Checked by (chairperson name)', 'Name'], ['chairTitle', 'Chairperson title', 'Chairperson, Financial Mgmt. Dept.'],
    ['deanName', 'Approved by (dean)', 'Name'], ['deanTitle', 'Dean title', 'Dean, CABA']
];
const MIME = { jpg: 'image/jpeg', png: 'image/png' };

const bytesOf = (b64) => { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const sizeOf = (bytes, type) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: MIME[type] }));
    const im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); resolve({ w: im.naturalWidth, h: im.naturalHeight }); };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read a picture.')); };
    im.src = url;
});
const picture = async (bytes, mime) => { const type = /png/i.test(mime || '') ? 'png' : 'jpg'; return { bytes, type, ...(await sizeOf(bytes, type)) }; };

const download = (blob, name) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};

// The PDF is not saved straight away: this screen lets the person open it in a browser tab first (the phone's own PDF viewer), then Download.
// "View" is a real link (a tap, so pop-up blockers allow it); the file is only in memory until the screen is closed.
const showPdf = (blob, name) => {
    const url = URL.createObjectURL(blob);
    const kb = Math.max(1, Math.round(blob.size / 1024));
    const dlg = UI.overlay({
        id: 'accPdfReady', label: 'Report ready', z: 160, padClass: 'p-4',
        panelClass: 'bg-white rounded-xl shadow-2xl max-w-sm p-5',
        onClose: () => setTimeout(() => URL.revokeObjectURL(url), 300000),
        html: `<div class="text-center">
            <div class="mx-auto w-14 h-14 rounded-full bg-red-100 text-red-700 flex items-center justify-center text-2xl mb-3"><i class="fa-solid fa-file-pdf" aria-hidden="true"></i></div>
            <h3 class="text-lg font-bold text-gray-800">Report is ready</h3>
            <p class="text-xs text-gray-500 mt-1 break-words">${esc(name)} · ${kb} KB</p>
            <p class="text-sm text-gray-600 mt-3">Look it over first. Check the dates, topics and screenshots, then download it.</p>
            <div class="grid gap-2 mt-4">
                <a id="accPdfView" href="${url}" target="_blank" rel="noopener" class="min-h-[48px] flex items-center justify-center rounded-md bg-blue-700 text-white font-bold"><i class="fa-solid fa-eye mr-2" aria-hidden="true"></i>View in browser</a>
                <a id="accPdfDownload" href="${url}" download="${esc(name)}" class="min-h-[48px] flex items-center justify-center rounded-md border border-gray-300 bg-white text-gray-800 font-bold"><i class="fa-solid fa-download mr-2" aria-hidden="true"></i>Download</a>
                <button type="button" data-overlay-close class="min-h-[44px] rounded-md text-sm font-bold text-gray-600">Close</button>
            </div></div>`
    });
    return dlg;
};

export const AccomplishmentReport = {
    o: null, days: [], courses: [], profile: {}, units: [], draft: null, d: null, opened: false, busy: false, token: 0,

    init: () => {
        document.addEventListener('click', (e) => {
            if (e.target.closest('#openAccReportBtn')) { e.preventDefault(); AccomplishmentReport.open(); return; }
            if (!AccomplishmentReport.o || !AccomplishmentReport.o.el.isConnected) return;
            const t = e.target;
            if (t.closest('#accPrev')) AccomplishmentReport.shift(-1);
            else if (t.closest('#accNext')) AccomplishmentReport.shift(1);
            else if (t.closest('#accDetailsBtn')) AccomplishmentReport.openDetails(0);
            else if (t.closest('#accDetPrev')) AccomplishmentReport.goDetails(-1);
            else if (t.closest('#accDetNext')) AccomplishmentReport.goDetails(1);
            else if (t.closest('#accSaveProfile')) AccomplishmentReport.saveProfile(true);
            else if (t.closest('#accAddUnit')) AccomplishmentReport.addUnit();
            else if (t.closest('[data-acc-del-unit]')) AccomplishmentReport.removeUnit(t.closest('[data-acc-del-unit]').dataset.accDelUnit);
            else if (t.closest('[data-acc-make]')) { const b = t.closest('[data-acc-make]'); AccomplishmentReport.make(b.dataset.accMake, b.dataset.accUnit); }
        });
        document.addEventListener('change', (e) => {
            if (!AccomplishmentReport.o || !AccomplishmentReport.o.el.isConnected) return;
            const t = e.target;
            if (t.id === 'accFrom' || t.id === 'accTo') { AccomplishmentReport.paintPeriod(); AccomplishmentReport.load(); }
            else if (t.matches && t.matches('[data-acc-pick]')) AccomplishmentReport.paintDays();
        });
    },

    open: async () => {
        const hm = halfMonth(getLocalDateString());
        AccomplishmentReport.o = UI.overlay({
            id: 'accReportModal', label: 'Accomplishment Report', z: 150, padClass: 'p-0 sm:p-4',
            panelClass: 'bg-white sm:max-w-2xl h-full sm:h-auto sm:max-h-[94vh] rounded-none sm:rounded-lg shadow-xl p-4 flex flex-col',
            html: `<div class="shrink-0 flex items-center gap-3 mb-3 border-b pb-3">
                    <div class="min-w-0 flex-1"><h3 class="text-lg font-bold text-gray-800 truncate"><i class="fa-solid fa-file-signature text-indigo-600 mr-2" aria-hidden="true"></i>Accomplishment Report</h3><p class="text-xs text-gray-500">Online classes, one document per college and department</p></div>
                    <button type="button" data-overlay-close class="app-page-close text-gray-500" aria-label="Close"><i class="fa-solid fa-xmark text-xl" aria-hidden="true"></i></button>
                </div>
                <div class="flex-1 overflow-y-auto min-h-0 pb-2">
                    <div class="flex items-center gap-2 mb-2">
                        <button type="button" id="accPrev" class="w-12 min-h-[48px] rounded-md border border-gray-300 bg-white text-gray-700" aria-label="Previous period"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
                        <p id="accPeriodLabel" class="flex-1 text-center font-bold text-gray-800" aria-live="polite"></p>
                        <button type="button" id="accNext" class="w-12 min-h-[48px] rounded-md border border-gray-300 bg-white text-gray-700" aria-label="Next period"><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
                    </div>
                    <details class="mb-3 border border-gray-200 rounded-lg">
                        <summary class="px-3 py-3 text-sm font-bold text-gray-700 cursor-pointer min-h-[44px]">Custom period</summary>
                        <div class="grid grid-cols-2 gap-2 px-3 pb-3">
                            <label class="block text-xs font-bold text-gray-600">From<input type="date" id="accFrom" value="${hm.from}" class="min-h-[44px] mt-1 w-full px-2 border border-gray-300 rounded-lg text-base font-normal"></label>
                            <label class="block text-xs font-bold text-gray-600">To<input type="date" id="accTo" value="${hm.to}" class="min-h-[44px] mt-1 w-full px-2 border border-gray-300 rounded-lg text-base font-normal"></label>
                        </div>
                    </details>
                    <button type="button" id="accDetailsBtn" class="w-full min-h-[48px] mb-3 rounded-md border border-indigo-600 text-indigo-700 font-bold bg-white"><i class="fa-solid fa-id-card mr-1" aria-hidden="true"></i>Report details (name, college, chairperson, dean)</button>
                    <div id="accDays"><div class="skel h-24 rounded-lg"></div></div>
                </div>`
        });
        AccomplishmentReport.o.panel.style.paddingTop = 'max(1rem, env(safe-area-inset-top))';
        AccomplishmentReport.paintPeriod();
        await AccomplishmentReport.loadProfile();
        await AccomplishmentReport.load();
    },

    uid: () => AppState.user.User_ID,

    // < and > move by half months (1st to 15th, 16th to the end of the month); the Custom period dates still work
    paintPeriod: () => { const l = $('accPeriodLabel'); if (l) l.textContent = coveredDates($('accFrom').value, $('accTo').value); },
    shift: (dir) => {
        const hm = shiftHalf($('accFrom').value || getLocalDateString(), dir);
        $('accFrom').value = hm.from; $('accTo').value = hm.to;
        AccomplishmentReport.load();
    },

    // ---------- report details: a form with one page for the lecturer and one per college / department ----------
    loadProfile: async () => {
        try {
            const r = await apiFetch(`/api/report-profile?lecturerId=${encodeURIComponent(AccomplishmentReport.uid())}&_t=${Date.now()}`);
            AccomplishmentReport.profile = { ...r.profile, facultyName: r.profile.facultyName || r.suggestedName || '' };
            AccomplishmentReport.units = r.units || [];
        } catch (err) { AccomplishmentReport.profile = {}; AccomplishmentReport.units = []; UI.error(err.message || 'Could not load the report details.'); }
    },

    openDetails: (page) => {
        AccomplishmentReport.draft = { profile: { ...AccomplishmentReport.profile }, units: AccomplishmentReport.units.map(u => ({ ...u })), page: page || 0 };
        AccomplishmentReport.d = UI.overlay({
            id: 'accDetailsModal', label: 'Report details', z: 170, padClass: 'p-0 sm:p-4',
            panelClass: 'bg-white sm:max-w-xl h-full sm:h-auto sm:max-h-[94vh] rounded-none sm:rounded-lg shadow-xl p-4 flex flex-col',
            html: `<div class="shrink-0 flex items-center gap-3 mb-3 border-b pb-3"><h3 id="accDetTitle" class="flex-1 text-lg font-bold text-gray-800 truncate"></h3>
                    <button type="button" data-overlay-close class="app-page-close text-gray-500" aria-label="Close"><i class="fa-solid fa-xmark text-xl" aria-hidden="true"></i></button></div>
                <div id="accProfileBox" class="flex-1 overflow-y-auto min-h-0 pb-2"></div>
                <div class="shrink-0 pt-3 border-t grid grid-cols-3 gap-2">
                    <button type="button" id="accDetPrev" class="min-h-[48px] rounded-md border border-gray-300 bg-white font-bold text-gray-700 disabled:opacity-40"><i class="fa-solid fa-chevron-left mr-1" aria-hidden="true"></i>Previous</button>
                    <button type="button" id="accSaveProfile" class="min-h-[48px] rounded-md bg-indigo-600 text-white font-bold">Save</button>
                    <button type="button" id="accDetNext" class="min-h-[48px] rounded-md border border-gray-300 bg-white font-bold text-gray-700 disabled:opacity-40">Next<i class="fa-solid fa-chevron-right ml-1" aria-hidden="true"></i></button>
                </div>`
        });
        AccomplishmentReport.d.panel.style.paddingTop = 'max(1rem, env(safe-area-inset-top))';
        AccomplishmentReport.paintDetails();
    },

    // reads the fields on the screen into the draft
    capture: () => {
        const dr = AccomplishmentReport.draft;
        if (!dr || !$('accProfileBox')) return;
        document.querySelectorAll('#accProfileBox [data-acc-prof]').forEach(el => { dr.profile[el.dataset.accProf] = el.value.trim(); });
        const u = dr.units[dr.page - 1];
        if (u) document.querySelectorAll('#accProfileBox [data-acc-uf]').forEach(el => { u[el.dataset.accUf] = el.value.trim(); });
    },

    paintDetails: () => {
        const dr = AccomplishmentReport.draft, box = $('accProfileBox');
        if (!dr || !box) return;
        const last = dr.units.length;
        dr.page = Math.max(0, Math.min(dr.page, last));
        const field = (attrs, label, val, hint) => `<label class="block mb-3 text-xs font-bold text-gray-600">${esc(label)}<input type="text" ${attrs} value="${esc(val || '')}" placeholder="${esc(hint)}" maxlength="160" style="font-size:16px" class="min-h-[44px] mt-1 w-full px-3 border border-gray-300 rounded-lg text-base font-normal"></label>`;
        const addBtn = '<button type="button" id="accAddUnit" class="w-full min-h-[44px] mt-2 rounded-md border border-gray-300 bg-white text-sm font-bold text-gray-700"><i class="fa-solid fa-plus mr-1" aria-hidden="true"></i>Add college / department</button>';
        if (dr.page === 0) {
            $('accDetTitle').textContent = `You · 1 of ${last + 1}`;
            box.innerHTML = field('data-acc-prof="facultyName"', 'Faculty name', dr.profile.facultyName, 'GIVEN NAME M. SURNAME, MBA') + field('data-acc-prof="position"', 'Position', dr.profile.position, 'Instructor')
                + (last ? '' : '<p class="text-xs text-gray-500 mb-2">Add each college and department you teach for. Each has its own chairperson and dean, and you can change them any time.</p>') + addBtn;
        } else {
            const u = dr.units[dr.page - 1];
            $('accDetTitle').textContent = `${unitLabel(u) || 'New college / department'} · ${dr.page + 1} of ${last + 1}`;
            box.innerHTML = UNIT_FIELDS.map(([k, label, hint]) => field(`data-acc-uf="${k}"`, label, u[k], hint)).join('')
                + `<button type="button" data-acc-del-unit="${dr.page - 1}" class="min-h-[44px] px-3 rounded-md border border-red-300 text-red-700 text-sm font-bold bg-white">Remove this college / department</button>` + addBtn;
        }
        $('accDetPrev').disabled = dr.page === 0;
        $('accDetNext').disabled = dr.page === last;
    },

    goDetails: (step) => { AccomplishmentReport.capture(); AccomplishmentReport.draft.page += step; AccomplishmentReport.paintDetails(); },

    addUnit: () => {
        AccomplishmentReport.capture();
        const dr = AccomplishmentReport.draft;
        dr.units.push({ unitId: '', college: '', department: '', chairName: '', chairTitle: '', deanName: '', deanTitle: '' });
        dr.page = dr.units.length;
        AccomplishmentReport.paintDetails();
        const f = document.querySelector('#accProfileBox [data-acc-uf="college"]'); if (f) f.focus();
    },

    removeUnit: async (n) => {
        if (!(await UI.confirm({ title: 'Remove this college / department?', message: 'Its course classes will have none until you choose it again in Edit class.', confirmText: 'Remove', danger: true }))) return;
        AccomplishmentReport.capture();
        const dr = AccomplishmentReport.draft;
        dr.units.splice(Number(n), 1);
        dr.page = Math.min(dr.page, dr.units.length);
        if (await AccomplishmentReport.saveProfile(false)) { await AccomplishmentReport.load(); UI.success('Removed.'); }
    },

    saveProfile: async (say) => {
        AccomplishmentReport.capture();
        const dr = AccomplishmentReport.draft;
        const cur = dr.units[dr.page - 1];
        const units = dr.units.filter(u => u.college || u.department);
        try {
            const r = await apiPost('/api/report-profile', { lecturerId: AccomplishmentReport.uid(), ...dr.profile, units });
            AccomplishmentReport.profile = { ...dr.profile };
            AccomplishmentReport.units = (r && r.units) || units;
            dr.units = AccomplishmentReport.units.map(u => ({ ...u }));
            const at = cur ? dr.units.findIndex(u => u.college === cur.college && u.department === cur.department) : -1;
            dr.page = cur ? (at >= 0 ? at + 1 : Math.min(dr.page, dr.units.length)) : 0;
            AccomplishmentReport.paintDetails();
            if (say) UI.success('Details saved.');
            AccomplishmentReport.paintDays();
            return true;
        } catch (err) { UI.error(err.message || 'Could not save the details.'); return false; }
    },

    // ---------- the period ----------
    load: async () => {
        const from = $('accFrom')?.value, to = $('accTo')?.value;
        const box = $('accDays');
        if (!box) return;
        if (!from || !to || to < from) { UI.fieldError('accTo', 'Choose an end date on or after the start date.'); return; }
        AccomplishmentReport.paintPeriod();
        const mine = ++AccomplishmentReport.token;
        box.innerHTML = '<div class="skel h-24 rounded-lg"></div>';
        try {
            const r = await apiFetch(`/api/accomplishment-data?lecturerId=${encodeURIComponent(AccomplishmentReport.uid())}&from=${from}&to=${to}&_t=${Date.now()}`);
            if (mine !== AccomplishmentReport.token) return;
            AccomplishmentReport.days = r.days || []; AccomplishmentReport.courses = r.courses || [];
        } catch (err) {
            if (mine !== AccomplishmentReport.token) return;
            AccomplishmentReport.days = []; box.innerHTML = '';
            UI.fieldError('accTo', err.message || 'Could not load the online days.');
            return;
        }
        AccomplishmentReport.paintDays();
    },

    key: (d) => `${d.courseId}|${d.date}`,
    picked: (unitId) => {
        const off = new Set([...document.querySelectorAll('#accDays [data-acc-pick]:not(:checked)')].map(el => el.dataset.accPick));
        return AccomplishmentReport.days.filter(d => (d.unitId || '') === unitId && !off.has(AccomplishmentReport.key(d)));
    },

    // a day to include: tick it or not (the Meet id and screenshot are set on the class screen)
    dayCard: (d) => {
        const k = AccomplishmentReport.key(d);
        return `<label class="flex items-start gap-3 min-h-[48px] py-2 border-b border-gray-100 last:border-0"><input type="checkbox" data-acc-pick="${esc(k)}" checked class="mt-1 w-5 h-5 shrink-0">
            <span class="min-w-0"><span class="block font-bold text-gray-800">${esc(shortDate(d.date))} <span class="font-normal text-gray-500">${esc(d.time)}</span></span>
            <span class="block text-sm text-gray-600">${esc(d.courseCode)}${d.section ? ' · ' + esc(d.section) : ''}</span>
            ${!d.hasProof || !d.meetId ? `<span class="block text-xs text-amber-700 font-bold mt-0.5"><i class="fa-solid fa-triangle-exclamation mr-1" aria-hidden="true"></i>${[!d.hasProof ? 'No screenshot' : '', !d.meetId ? 'No Meet id' : ''].filter(Boolean).join(', ')}</span>` : ''}</span></label>`;
    },

    paintDays: () => {
        const box = $('accDays');
        if (!box) return;
        // keep unticked days unticked while the list is painted again
        const off = new Set([...box.querySelectorAll('[data-acc-pick]:not(:checked)')].map(el => el.dataset.accPick));
        const wasOpen = new Set([...box.querySelectorAll('details[data-acc-group][open]')].map(el => el.dataset.accGroup));
        const { days, units } = AccomplishmentReport;
        let html = '';
        const g = groupByUnit(days, units);
        if (!days.length) html += emptyState({ icon: 'fa-solid fa-video', title: 'No online classes in this period', hint: 'On the attendance screen, switch the day to Online, then add its screenshot and Meet id.' });
        g.groups.forEach(grp => {
            const merged = { ...AccomplishmentReport.profile, ...grp.unit };
            const probs = problems(grp.days, merged);
            const id = esc(grp.unit.unitId);
            const open = AccomplishmentReport.opened ? wasOpen.has(grp.unit.unitId) : g.groups.length === 1;
            html += `<details class="mb-3 border border-gray-200 rounded-lg" data-acc-group="${id}" ${open ? 'open' : ''}>
                <summary class="px-3 py-3 min-h-[48px] cursor-pointer flex items-center gap-2"><span class="min-w-0 flex-1"><span class="block text-sm font-extrabold text-gray-800">${esc(grp.label)}</span><span class="block text-xs text-gray-500">${grp.days.length} online day${grp.days.length === 1 ? '' : 's'}</span></span>${probs.length ? '<i class="fa-solid fa-triangle-exclamation text-amber-600" aria-label="Needs attention"></i>' : ''}</summary>
                <div class="px-3 pb-3">
                ${probs.length ? `<div class="rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs p-3 mb-3"><p class="font-bold mb-1">Check before you print</p><ul class="list-disc ml-4">${probs.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
                <p class="text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Days to include</p>
                ${grp.days.map(AccomplishmentReport.dayCard).join('')}
                <div class="grid grid-cols-2 gap-2 mt-3"><button type="button" data-acc-make="docx" data-acc-unit="${id}" class="min-h-[48px] rounded-md bg-blue-700 text-white font-bold disabled:opacity-40"><i class="fa-solid fa-file-word mr-1" aria-hidden="true"></i>Word file</button>
                <button type="button" data-acc-make="pdf" data-acc-unit="${id}" class="min-h-[48px] rounded-md bg-red-700 text-white font-bold disabled:opacity-40"><i class="fa-solid fa-file-pdf mr-1" aria-hidden="true"></i>PDF file</button></div></div></details>`;
        });
        if (g.none.length) html += `<section class="mb-5"><h4 class="text-sm font-extrabold text-amber-800 mb-2">No college chosen <span class="font-normal">· ${g.none.length} online day${g.none.length === 1 ? '' : 's'}</span></h4>
            <p class="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3">${esc([...new Set(g.none.map(d => d.courseCode))].join(', '))}: open ${g.none.length === 1 ? 'this class' : 'these classes'} and choose the College / department in Edit class to put ${g.none.length === 1 ? 'it' : 'them'} in a report.</p></section>`;
        box.innerHTML = html;
        AccomplishmentReport.opened = true;
        box.querySelectorAll('[data-acc-pick]').forEach(el => { if (off.has(el.dataset.accPick)) el.checked = false; });
        AccomplishmentReport.paintSummary();
    },

    paintSummary: () => {
        document.querySelectorAll('#accDays [data-acc-make]').forEach(b => { b.disabled = AccomplishmentReport.busy || !AccomplishmentReport.picked(b.dataset.accUnit).length; });
    },

    make: async (kind, unitId) => {
        if (AccomplishmentReport.busy) return;
        const days = AccomplishmentReport.picked(unitId);
        const btn = document.querySelector(`#accDays [data-acc-make="${kind}"][data-acc-unit="${CSS.escape(unitId)}"]`);
        if (!days.length) { UI.fieldError(btn, 'Tick at least one online day.'); return; }
        AccomplishmentReport.busy = true; AccomplishmentReport.paintSummary();
        const label = btn.innerHTML; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1" aria-hidden="true"></i>Making it...';
        try {
            const unit = AccomplishmentReport.units.find(u => u.unitId === unitId) || {};
            const profile = { ...AccomplishmentReport.profile, ...unit };
            const name = unitLabel(unit);
            const from = $('accFrom').value, to = $('accTo').value;
            const model = buildReport({ from, to, days, courses: coursesOf(AccomplishmentReport.courses, unitId), profile, combine: true });
            const bannerRes = await fetch('img/plv-banner.jpg');
            if (!bannerRes.ok) throw new Error('The header picture is missing.');
            const banner = await picture(new Uint8Array(await bannerRes.arrayBuffer()), 'image/jpeg');
            const shots = [];
            for (const d of days) {
                if (!d.hasProof) { shots.push(null); continue; }
                try { const p = await apiFetch(`/api/class-mode-proof?courseId=${encodeURIComponent(d.courseId)}&date=${d.date}&_t=${Date.now()}`); shots.push(await picture(bytesOf(p.base64), p.mimeType)); }
                catch (e) { shots.push(null); }
            }
            if (kind === 'docx') { const { buildDocx } = await import('./accomplishment-docx.js'); download(await buildDocx(model, banner, shots), fileName(name, from, to, 'docx')); }
            else { const { buildPdf } = await import('./accomplishment-pdf.js'); showPdf(await buildPdf(model, banner, shots), fileName(name, from, to, 'pdf')); }
            if (kind === 'docx' || shots.some(s => !s)) UI.success(shots.some(s => !s) ? 'Report made. Some days have no screenshot.' : 'Report made.');
        } catch (err) { UI.error(err.message || 'Could not make the report.'); }
        finally { AccomplishmentReport.busy = false; btn.innerHTML = label; AccomplishmentReport.paintSummary(); }
    }
};
