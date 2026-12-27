// js/accomplishment-report.js
// Lecturer: Admin Tools > Accomplishment Report. Lists the online class days of a period (marked on the attendance screen, with their
// Meet link and screenshot), lets the lecturer check the wording, and makes a Word and a PDF file like the faculty's revised 2024 form.
// One document per unit = college + department, each with its own chairperson and dean (a lecturer may be shared to several colleges or departments,
// and the people change, so everything stays editable); every course class is assigned to a unit here. The Meet id and the screenshot of a day can be set/changed here too.
// Data: GET /api/accomplishment-data, GET/POST /api/report-profile, POST /api/report-course-unit, POST /api/class-mode-link, GET/POST /api/class-mode-proof.
import { apiFetch, apiPost, AppState } from './globals.js';
import { UI } from './ui-feedback.js';
import { escapeHtml as esc } from './html-utils.js';
import { emptyState } from './empty-state.js';
import { getLocalDateString } from './date-utils.js';
import { halfMonth, buildReport, rowFor, problems, shortDate, groupByUnit, unitLabel, coursesOf, fileName } from './accomplishment-model.js';
import { shrink } from './class-mode.js';

const $ = (id) => document.getElementById(id);
const UNIT_FIELDS = [
    ['college', 'College', 'ACCOUNTANCY AND BUSINESS ADMINISTRATION'], ['department', 'Home department', 'FINANCIAL MANAGEMENT DEPARTMENT'],
    ['chairName', 'Checked by (chairperson)', 'Name'], ['chairTitle', 'Chairperson title', 'Chairperson, Financial Mgmt. Dept.'],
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

export const AccomplishmentReport = {
    o: null, days: [], courses: [], profile: {}, units: [], outputs: {}, busy: false, token: 0,

    init: () => {
        document.addEventListener('click', (e) => {
            if (e.target.closest('#openAccReportBtn')) { e.preventDefault(); AccomplishmentReport.open(); return; }
            if (!AccomplishmentReport.o || !AccomplishmentReport.o.el.isConnected) return;
            const t = e.target;
            if (t.closest('#accHalf1')) AccomplishmentReport.setPeriod(true);
            else if (t.closest('#accHalf2')) AccomplishmentReport.setPeriod(false);
            else if (t.closest('#accSaveProfile')) AccomplishmentReport.saveProfile(true);
            else if (t.closest('#accAddUnit')) AccomplishmentReport.addUnit();
            else if (t.closest('[data-acc-del-unit]')) AccomplishmentReport.removeUnit(t.closest('[data-acc-del-unit]').dataset.accDelUnit);
            else if (t.closest('[data-acc-shot]')) document.querySelector(`[data-acc-shotfile="${CSS.escape(t.closest('[data-acc-shot]').dataset.accShot)}"]`)?.click();
            else if (t.closest('[data-acc-make]')) { const b = t.closest('[data-acc-make]'); AccomplishmentReport.make(b.dataset.accMake, b.dataset.accUnit); }
        });
        document.addEventListener('change', (e) => {
            if (!AccomplishmentReport.o || !AccomplishmentReport.o.el.isConnected) return;
            const t = e.target;
            if (t.id === 'accFrom' || t.id === 'accTo') AccomplishmentReport.load();
            else if (t.matches && t.matches('[data-acc-link]')) AccomplishmentReport.saveLink(t);
            else if (t.matches && t.matches('[data-acc-pick]')) AccomplishmentReport.paintDays();
            else if (t.matches && t.matches('[data-acc-out]')) AccomplishmentReport.outputs[t.dataset.accOut] = t.value;
            else if (t.matches && t.matches('[data-acc-course]')) AccomplishmentReport.assign(t);
            else if (t.matches && t.matches('[data-acc-shotfile]')) AccomplishmentReport.changeShot(t);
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
                    <div class="grid grid-cols-2 gap-2 mb-2">
                        <label class="block text-xs font-bold text-gray-600">From<input type="date" id="accFrom" value="${hm.from}" class="min-h-[44px] mt-1 w-full px-2 border border-gray-300 rounded-lg text-base font-normal"></label>
                        <label class="block text-xs font-bold text-gray-600">To<input type="date" id="accTo" value="${hm.to}" class="min-h-[44px] mt-1 w-full px-2 border border-gray-300 rounded-lg text-base font-normal"></label>
                    </div>
                    <div class="flex gap-2 mb-3">
                        <button type="button" id="accHalf1" class="flex-1 min-h-[44px] rounded-md border border-gray-300 bg-white text-sm font-bold text-gray-700">1st to 15th</button>
                        <button type="button" id="accHalf2" class="flex-1 min-h-[44px] rounded-md border border-gray-300 bg-white text-sm font-bold text-gray-700">16th to end</button>
                    </div>
                    <details id="accDetails" class="mb-3 border border-gray-200 rounded-lg">
                        <summary class="px-3 py-3 text-sm font-bold text-gray-700 cursor-pointer min-h-[44px]">Report details, colleges and departments</summary>
                        <div id="accProfileBox" class="px-3 pb-3"></div>
                    </details>
                    <div id="accDays"><div class="skel h-24 rounded-lg"></div></div>
                </div>`
        });
        AccomplishmentReport.o.panel.style.paddingTop = 'max(1rem, env(safe-area-inset-top))';
        AccomplishmentReport.outputs = {};
        await AccomplishmentReport.loadProfile();
        await AccomplishmentReport.load();
    },

    uid: () => AppState.user.User_ID,

    setPeriod: (first) => {
        const base = ($('accFrom').value || getLocalDateString()).slice(0, 8);
        const hm = halfMonth(base + (first ? '01' : '20'));
        $('accFrom').value = hm.from; $('accTo').value = hm.to;
        AccomplishmentReport.load();
    },

    // ---------- saved details: name + position, and one block per unit (college + department) ----------
    loadProfile: async () => {
        try {
            const r = await apiFetch(`/api/report-profile?lecturerId=${encodeURIComponent(AccomplishmentReport.uid())}&_t=${Date.now()}`);
            AccomplishmentReport.profile = { ...r.profile, facultyName: r.profile.facultyName || r.suggestedName || '' };
            AccomplishmentReport.units = r.units || [];
        } catch (err) { AccomplishmentReport.profile = {}; AccomplishmentReport.units = []; UI.error(err.message || 'Could not load the report details.'); }
        AccomplishmentReport.paintProfile();
    },

    paintProfile: () => {
        const box = $('accProfileBox');
        if (!box) return;
        const field = (attrs, label, val, hint) => `<label class="block mb-2 text-xs font-bold text-gray-600">${esc(label)}<input type="text" ${attrs} value="${esc(val || '')}" placeholder="${esc(hint)}" maxlength="160" class="min-h-[44px] mt-1 w-full px-2 border border-gray-300 rounded-lg text-base font-normal"></label>`;
        box.innerHTML = field('data-acc-prof="facultyName"', 'Faculty name', AccomplishmentReport.profile.facultyName, 'GIVEN NAME M. SURNAME, MBA')
            + field('data-acc-prof="position"', 'Position', AccomplishmentReport.profile.position, 'Instructor')
            + '<h4 class="text-[11px] font-bold text-gray-500 uppercase tracking-wider mt-3 mb-2">Colleges and departments (one report document each)</h4>'
            + (AccomplishmentReport.units.length ? '' : '<p class="text-xs text-gray-500 mb-2">Add each college and department you teach for. Each has its own chairperson and dean, and you can change them any time.</p>')
            + AccomplishmentReport.units.map((u, n) => `<div class="border border-gray-200 rounded-lg p-3 mb-3" data-acc-unit="${n}" data-unit-id="${esc(u.unitId || '')}">
                ${UNIT_FIELDS.map(([k, label, hint]) => field(`data-acc-uf="${k}"`, label, u[k], hint)).join('')}
                <button type="button" data-acc-del-unit="${n}" class="min-h-[44px] px-3 rounded-md border border-red-300 text-red-700 text-sm font-bold bg-white">Remove this one</button></div>`).join('')
            + '<div class="grid grid-cols-2 gap-2"><button type="button" id="accAddUnit" class="min-h-[44px] rounded-md border border-gray-300 bg-white text-sm font-bold text-gray-700">Add college / department</button>'
            + '<button type="button" id="accSaveProfile" class="min-h-[44px] rounded-md border border-indigo-600 text-indigo-700 font-bold bg-white">Save details</button></div>';
    },

    readUnits: () => [...document.querySelectorAll('#accProfileBox [data-acc-unit]')].map(blk => {
        const u = { unitId: blk.dataset.unitId || '' };
        blk.querySelectorAll('[data-acc-uf]').forEach(el => { u[el.dataset.accUf] = el.value.trim(); });
        return u;
    }),

    readProfile: () => {
        const p = {};
        document.querySelectorAll('#accProfileBox [data-acc-prof]').forEach(el => { p[el.dataset.accProf] = el.value.trim(); });
        return { profile: p, units: AccomplishmentReport.readUnits() };
    },

    addUnit: () => {
        const cur = AccomplishmentReport.readProfile();
        AccomplishmentReport.profile = { ...AccomplishmentReport.profile, ...cur.profile };
        AccomplishmentReport.units = [...cur.units, { unitId: '', college: '', department: '', chairName: '', chairTitle: '', deanName: '', deanTitle: '' }];
        AccomplishmentReport.paintProfile();
        const last = document.querySelectorAll('#accProfileBox [data-acc-uf="college"]'); if (last.length) last[last.length - 1].focus();
    },

    removeUnit: async (n) => {
        if (!(await UI.confirm({ title: 'Remove this college / department?', message: 'Its course classes will have none until you assign them again.', confirmText: 'Remove', danger: true }))) return;
        document.querySelectorAll('#accProfileBox [data-acc-unit]')[Number(n)]?.remove();
        if (await AccomplishmentReport.saveProfile(false)) { await AccomplishmentReport.load(); UI.success('Removed.'); }
    },

    saveProfile: async (say) => {
        const cur = AccomplishmentReport.readProfile();
        const units = cur.units.filter(u => u.college || u.department);
        try {
            const r = await apiPost('/api/report-profile', { lecturerId: AccomplishmentReport.uid(), ...cur.profile, units });
            AccomplishmentReport.profile = cur.profile;
            AccomplishmentReport.units = (r && r.units) || units;
            AccomplishmentReport.paintProfile();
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

    // the college / department chosen for a course class (saved at once)
    assign: async (sel) => {
        const courseId = sel.dataset.accCourse, unitId = sel.value;
        try {
            await apiPost('/api/report-course-unit', { courseId, unitId });
            AccomplishmentReport.courses.forEach(c => { if (c.courseId === courseId) c.unitId = unitId; });
            AccomplishmentReport.days.forEach(d => { if (d.courseId === courseId) d.unitId = unitId; });
            UI.success(unitId ? 'Class assigned.' : 'Class has no college now.');
            AccomplishmentReport.paintDays();
        } catch (err) { UI.fieldError(sel, err.message || 'Could not save the college.'); }
    },

    dayCard: (d) => {
        const k = AccomplishmentReport.key(d);
        const out = AccomplishmentReport.outputs[k] ?? rowFor(d).output;
        return `<div class="border border-gray-200 rounded-lg p-3 mb-3">
            <label class="flex items-start gap-3 min-h-[44px]"><input type="checkbox" data-acc-pick="${esc(k)}" checked class="mt-1 w-5 h-5">
                <span class="min-w-0"><span class="block font-bold text-gray-800">${esc(shortDate(d.date))} <span class="font-normal text-gray-500">${esc(d.time)}</span></span>
                <span class="block text-sm text-gray-600">${esc(d.courseCode)}${d.section ? ' · ' + esc(d.section) : ''}</span>
                <span class="block text-xs ${d.hasProof ? 'text-green-700' : 'text-amber-700'} font-bold mt-0.5"><i class="fa-solid ${d.hasProof ? 'fa-image' : 'fa-triangle-exclamation'} mr-1" aria-hidden="true"></i>${d.hasProof ? 'Screenshot saved' : 'No screenshot yet'}</span></span></label>
            <button type="button" data-acc-shot="${esc(k)}" class="min-h-[44px] mt-1 px-3 rounded-md border border-gray-300 bg-white text-sm font-bold text-gray-700"><i class="fa-solid fa-camera mr-1" aria-hidden="true"></i>${d.hasProof ? 'Change screenshot' : 'Add screenshot'}</button>
            <input type="file" accept="image/*" data-acc-shotfile="${esc(k)}" class="hidden" aria-label="Screenshot file">
            <label class="block mt-2 text-xs font-bold text-gray-600">Google Meet id <span class="font-normal">(meet.google.com/…)</span><input type="text" autocapitalize="none" autocomplete="off" data-acc-link="${esc(k)}" value="${esc(d.meetId)}" placeholder="abc-defg-hij" maxlength="120" class="min-h-[44px] mt-1 w-full px-2 border border-gray-300 rounded-lg text-base font-normal"></label>
            <label class="block mt-2 text-xs font-bold text-gray-600">Output (you can edit it)<textarea data-acc-out="${esc(k)}" rows="4" style="font-size:16px" class="mt-1 w-full px-2 py-2 border border-gray-300 rounded-lg text-base font-normal">${esc(out)}</textarea></label>
        </div>`;
    },

    paintDays: () => {
        const box = $('accDays');
        if (!box) return;
        // keep unticked days unticked while the list is painted again
        const off = new Set([...box.querySelectorAll('[data-acc-pick]:not(:checked)')].map(el => el.dataset.accPick));
        const { days, courses, units } = AccomplishmentReport;
        let html = '';
        if (days.length || courses.length) {
            html += `<details class="mb-3 border border-gray-200 rounded-lg" ${units.length && courses.every(c => c.unitId) ? '' : 'open'}><summary class="px-3 py-3 text-sm font-bold text-gray-700 cursor-pointer min-h-[44px]">College and department of each class</summary><div class="px-3 pb-3">`
                + (units.length ? courses.map(c => `<label class="block mb-2 text-xs font-bold text-gray-600">${esc(c.code)} <span class="font-normal">${esc(c.title)}${c.section ? ' · ' + esc(c.section) : ''}</span>
                    <select data-acc-course="${esc(c.courseId)}" class="min-h-[44px] mt-1 w-full px-2 border border-gray-300 rounded-lg text-base font-normal bg-white"><option value="">Not set</option>${units.map(u => `<option value="${esc(u.unitId)}" ${c.unitId === u.unitId ? 'selected' : ''}>${esc(unitLabel(u))}</option>`).join('')}</select></label>`).join('')
                    : '<p class="text-xs text-gray-500">Add a college and department in "Report details" first, then choose it for each class here.</p>')
                + '</div></details>';
        }
        const g = groupByUnit(days, units);
        if (!days.length) html += emptyState({ icon: 'fa-solid fa-video', title: 'No online classes in this period', hint: 'On the attendance screen, switch the day to Online, then add its screenshot and Meet id.' });
        g.groups.forEach(grp => {
            const merged = { ...AccomplishmentReport.profile, ...grp.unit };
            const probs = problems(grp.days, merged);
            const id = esc(grp.unit.unitId);
            html += `<section class="mb-5" data-acc-group="${id}"><h4 class="text-sm font-extrabold text-gray-800 mb-2">${esc(grp.label)} <span class="font-normal text-gray-500">· ${grp.days.length} online day${grp.days.length === 1 ? '' : 's'}</span></h4>
                ${probs.length ? `<div class="rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs p-3 mb-3"><p class="font-bold mb-1">Check before you print</p><ul class="list-disc ml-4">${probs.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
                ${grp.days.map(AccomplishmentReport.dayCard).join('')}
                <div class="grid grid-cols-2 gap-2"><button type="button" data-acc-make="docx" data-acc-unit="${id}" class="min-h-[48px] rounded-md bg-blue-700 text-white font-bold disabled:opacity-40"><i class="fa-solid fa-file-word mr-1" aria-hidden="true"></i>Word file</button>
                <button type="button" data-acc-make="pdf" data-acc-unit="${id}" class="min-h-[48px] rounded-md bg-red-700 text-white font-bold disabled:opacity-40"><i class="fa-solid fa-file-pdf mr-1" aria-hidden="true"></i>PDF file</button></div></section>`;
        });
        if (g.none.length) html += `<section class="mb-5"><h4 class="text-sm font-extrabold text-amber-800 mb-2">No college chosen <span class="font-normal">· ${g.none.length} online day${g.none.length === 1 ? '' : 's'}</span></h4>
            <p class="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3">${esc([...new Set(g.none.map(d => d.courseCode))].join(', '))}: choose the college and department of ${g.none.length === 1 ? 'this class' : 'these classes'} above to put ${g.none.length === 1 ? 'it' : 'them'} in a report.</p></section>`;
        box.innerHTML = html;
        box.querySelectorAll('[data-acc-pick]').forEach(el => { if (off.has(el.dataset.accPick)) el.checked = false; });
        AccomplishmentReport.paintSummary();
    },

    paintSummary: () => {
        document.querySelectorAll('#accDays [data-acc-make]').forEach(b => { b.disabled = AccomplishmentReport.busy || !AccomplishmentReport.picked(b.dataset.accUnit).length; });
    },

    saveLink: async (input) => {
        const [courseId, date] = input.dataset.accLink.split('|');
        const link = input.value.trim();
        const day = AccomplishmentReport.days.find(d => d.courseId === courseId && d.date === date);
        if (day && (day.meetId || '') === link) return;
        try {
            const r = await apiPost('/api/class-mode-link', { courseId, date, link });
            const id = (r && r.meetId) || (link ? link : '');
            if (day) day.meetId = id;
            input.value = id;
            delete AccomplishmentReport.outputs[`${courseId}|${date}`];
            const out = document.querySelector(`[data-acc-out="${CSS.escape(courseId + '|' + date)}"]`);
            if (out && day) out.value = rowFor(day).output;
            UI.success('Meet id saved.');
        } catch (err) { UI.fieldError(input, err.message || 'Enter the Meet id, like abc-defg-hij.'); }
    },

    // replace the screenshot of one online day
    changeShot: async (input) => {
        const file = input.files && input.files[0];
        if (!file) return;
        const [courseId, date] = input.dataset.accShotfile.split('|');
        try {
            const base64 = await shrink(file);
            await apiPost('/api/class-mode-proof', { courseId, date, base64, mimeType: 'image/jpeg' });
            const day = AccomplishmentReport.days.find(d => d.courseId === courseId && d.date === date);
            if (day) day.hasProof = true;
            UI.success('Screenshot saved.');
            AccomplishmentReport.paintDays();
        } catch (err) { UI.error(err.message || 'Could not save the picture.'); }
        input.value = '';
    },

    make: async (kind, unitId) => {
        if (AccomplishmentReport.busy) return;
        const days = AccomplishmentReport.picked(unitId);
        const btn = document.querySelector(`#accDays [data-acc-make="${kind}"][data-acc-unit="${CSS.escape(unitId)}"]`);
        if (!days.length) { UI.fieldError(btn, 'Tick at least one online day.'); return; }
        AccomplishmentReport.busy = true; AccomplishmentReport.paintSummary();
        const label = btn.innerHTML; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1" aria-hidden="true"></i>Making it...';
        try {
            const cur = AccomplishmentReport.readProfile();
            const unit = AccomplishmentReport.units.find(u => u.unitId === unitId) || {};
            const profile = { ...cur.profile, ...unit };
            const name = unitLabel(unit);
            const from = $('accFrom').value, to = $('accTo').value;
            const model = buildReport({ from, to, days, courses: coursesOf(AccomplishmentReport.courses, unitId), profile });
            model.rows.forEach((r, i) => { const o = AccomplishmentReport.outputs[AccomplishmentReport.key(days[i])]; if (o && o.trim()) r.output = o.trim(); });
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
            else { const { buildPdf } = await import('./accomplishment-pdf.js'); download(await buildPdf(model, banner, shots), fileName(name, from, to, 'pdf')); }
            UI.success(shots.some(s => !s) ? 'Report made. Some days have no screenshot.' : 'Report made.');
        } catch (err) { UI.error(err.message || 'Could not make the report.'); }
        finally { AccomplishmentReport.busy = false; btn.innerHTML = label; AccomplishmentReport.paintSummary(); }
    }
};
