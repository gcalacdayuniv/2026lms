// js/accomplishment-report.js
// Lecturer: Admin Tools > Accomplishment Report. Lists the online class days of a period (marked on the attendance screen, with their
// Meet link and screenshot), lets the lecturer check the wording, and makes a Word and a PDF file like the faculty's revised 2024 form.
// One document per college (each college has its own department, chairperson and dean); every course is assigned to a college here.
// Data: GET /api/accomplishment-data, GET/POST /api/report-profile, POST /api/report-course-college, POST /api/class-mode-link, GET /api/class-mode-proof.
import { apiFetch, apiPost, AppState } from './globals.js';
import { UI } from './ui-feedback.js';
import { escapeHtml as esc } from './html-utils.js';
import { emptyState } from './empty-state.js';
import { getLocalDateString } from './date-utils.js';
import { halfMonth, buildReport, rowFor, problems, shortDate, groupByCollege, coursesOf, fileName } from './accomplishment-model.js';

const $ = (id) => document.getElementById(id);
const COLLEGE_FIELDS = [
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
    o: null, days: [], courses: [], profile: {}, colleges: [], outputs: {}, busy: false, token: 0,

    init: () => {
        document.addEventListener('click', (e) => {
            if (e.target.closest('#openAccReportBtn')) { e.preventDefault(); AccomplishmentReport.open(); return; }
            if (!AccomplishmentReport.o || !AccomplishmentReport.o.el.isConnected) return;
            const t = e.target;
            if (t.closest('#accHalf1')) AccomplishmentReport.setPeriod(true);
            else if (t.closest('#accHalf2')) AccomplishmentReport.setPeriod(false);
            else if (t.closest('#accSaveProfile')) AccomplishmentReport.saveProfile(true);
            else if (t.closest('#accAddCollege')) AccomplishmentReport.addCollege();
            else if (t.closest('[data-acc-del-college]')) AccomplishmentReport.removeCollege(t.closest('[data-acc-del-college]').dataset.accDelCollege);
            else if (t.closest('[data-acc-make]')) { const b = t.closest('[data-acc-make]'); AccomplishmentReport.make(b.dataset.accMake, b.dataset.accCollege); }
        });
        document.addEventListener('change', (e) => {
            if (!AccomplishmentReport.o || !AccomplishmentReport.o.el.isConnected) return;
            const t = e.target;
            if (t.id === 'accFrom' || t.id === 'accTo') AccomplishmentReport.load();
            else if (t.matches && t.matches('[data-acc-link]')) AccomplishmentReport.saveLink(t);
            else if (t.matches && t.matches('[data-acc-pick]')) AccomplishmentReport.paintDays();
            else if (t.matches && t.matches('[data-acc-out]')) AccomplishmentReport.outputs[t.dataset.accOut] = t.value;
            else if (t.matches && t.matches('[data-acc-course]')) AccomplishmentReport.assign(t);
        });
    },

    open: async () => {
        const hm = halfMonth(getLocalDateString());
        AccomplishmentReport.o = UI.overlay({
            id: 'accReportModal', label: 'Accomplishment Report', z: 150, padClass: 'p-0 sm:p-4',
            panelClass: 'bg-white sm:max-w-2xl h-full sm:h-auto sm:max-h-[94vh] rounded-none sm:rounded-lg shadow-xl p-4 flex flex-col',
            html: `<div class="shrink-0 flex items-center gap-3 mb-3 border-b pb-3">
                    <div class="min-w-0 flex-1"><h3 class="text-lg font-bold text-gray-800 truncate"><i class="fa-solid fa-file-signature text-indigo-600 mr-2" aria-hidden="true"></i>Accomplishment Report</h3><p class="text-xs text-gray-500">Online classes, one document per college</p></div>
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
                        <summary class="px-3 py-3 text-sm font-bold text-gray-700 cursor-pointer min-h-[44px]">Report details and colleges (saved once)</summary>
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

    // ---------- saved details: name + position, and one block per college ----------
    loadProfile: async () => {
        try {
            const r = await apiFetch(`/api/report-profile?lecturerId=${encodeURIComponent(AccomplishmentReport.uid())}&_t=${Date.now()}`);
            AccomplishmentReport.profile = { ...r.profile, facultyName: r.profile.facultyName || r.suggestedName || '' };
            AccomplishmentReport.colleges = r.colleges || [];
        } catch (err) { AccomplishmentReport.profile = {}; AccomplishmentReport.colleges = []; UI.error(err.message || 'Could not load the report details.'); }
        AccomplishmentReport.paintProfile();
    },

    paintProfile: () => {
        const box = $('accProfileBox');
        if (!box) return;
        const field = (attrs, label, val, hint, ro) => `<label class="block mb-2 text-xs font-bold text-gray-600">${esc(label)}<input type="text" ${attrs} value="${esc(val || '')}" placeholder="${esc(hint)}" maxlength="160" ${ro ? 'readonly' : ''} class="min-h-[44px] mt-1 w-full px-2 border border-gray-300 rounded-lg text-base font-normal ${ro ? 'bg-gray-50' : ''}"></label>`;
        box.innerHTML = field('data-acc-prof="facultyName"', 'Faculty name', AccomplishmentReport.profile.facultyName, 'GIVEN NAME M. SURNAME, MBA')
            + field('data-acc-prof="position"', 'Position', AccomplishmentReport.profile.position, 'Instructor')
            + '<h4 class="text-[11px] font-bold text-gray-500 uppercase tracking-wider mt-3 mb-2">Colleges (one report document each)</h4>'
            + (AccomplishmentReport.colleges.length ? '' : '<p class="text-xs text-gray-500 mb-2">Add the college of each class you teach. Each college has its own department, chairperson and dean.</p>')
            + AccomplishmentReport.colleges.map((c, n) => `<div class="border border-gray-200 rounded-lg p-3 mb-3" data-acc-col="${n}">
                ${COLLEGE_FIELDS.map(([k, label, hint]) => field(`data-acc-cf="${k}"`, label, c[k], hint, k === 'college' && c.saved)).join('')}
                <button type="button" data-acc-del-college="${n}" class="min-h-[44px] px-3 rounded-md border border-red-300 text-red-700 text-sm font-bold bg-white">Remove this college</button></div>`).join('')
            + '<div class="grid grid-cols-2 gap-2"><button type="button" id="accAddCollege" class="min-h-[44px] rounded-md border border-gray-300 bg-white text-sm font-bold text-gray-700">Add a college</button>'
            + '<button type="button" id="accSaveProfile" class="min-h-[44px] rounded-md border border-indigo-600 text-indigo-700 font-bold bg-white">Save details</button></div>';
    },

    readProfile: () => {
        const p = {};
        document.querySelectorAll('#accProfileBox [data-acc-prof]').forEach(el => { p[el.dataset.accProf] = el.value.trim(); });
        const colleges = [...document.querySelectorAll('#accProfileBox [data-acc-col]')].map(blk => {
            const c = {}; blk.querySelectorAll('[data-acc-cf]').forEach(el => { c[el.dataset.accCf] = el.value.trim(); });
            c.saved = !!blk.querySelector('[data-acc-cf="college"][readonly]');
            return c;
        }).filter(c => c.college);
        return { profile: p, colleges };
    },

    addCollege: () => {
        const cur = AccomplishmentReport.readProfile();
        AccomplishmentReport.profile = { ...AccomplishmentReport.profile, ...cur.profile };
        AccomplishmentReport.colleges = [...document.querySelectorAll('#accProfileBox [data-acc-col]')].map(blk => { const c = {}; blk.querySelectorAll('[data-acc-cf]').forEach(el => { c[el.dataset.accCf] = el.value.trim(); }); c.saved = !!blk.querySelector('[data-acc-cf="college"][readonly]'); return c; });
        AccomplishmentReport.colleges.push({ college: '', department: '', chairName: '', chairTitle: '', deanName: '', deanTitle: '' });
        AccomplishmentReport.paintProfile();
        const last = document.querySelectorAll('#accProfileBox [data-acc-cf="college"]'); if (last.length) last[last.length - 1].focus();
    },

    removeCollege: async (n) => {
        if (!(await UI.confirm({ title: 'Remove this college?', message: 'Its courses will have no college until you assign them again.', confirmText: 'Remove', danger: true }))) return;
        const blocks = [...document.querySelectorAll('#accProfileBox [data-acc-col]')];
        blocks[Number(n)]?.remove();
        await AccomplishmentReport.saveProfile(true);
        await AccomplishmentReport.loadProfile();
        await AccomplishmentReport.load();
    },

    saveProfile: async (say) => {
        const cur = AccomplishmentReport.readProfile();
        const colleges = [...document.querySelectorAll('#accProfileBox [data-acc-col]')].map(blk => { const c = {}; blk.querySelectorAll('[data-acc-cf]').forEach(el => { c[el.dataset.accCf] = el.value.trim(); }); return c; }).filter(c => c.college);
        try {
            await apiPost('/api/report-profile', { lecturerId: AccomplishmentReport.uid(), ...cur.profile, colleges });
            AccomplishmentReport.profile = cur.profile;
            AccomplishmentReport.colleges = colleges.map(c => ({ ...c, saved: true }));
            if (say) { UI.success('Details saved.'); AccomplishmentReport.paintProfile(); AccomplishmentReport.paintDays(); }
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
    picked: (college) => {
        const off = new Set([...document.querySelectorAll('#accDays [data-acc-pick]:not(:checked)')].map(el => el.dataset.accPick));
        return AccomplishmentReport.days.filter(d => (d.college || '') === college && !off.has(AccomplishmentReport.key(d)));
    },

    // the college chosen for a course (saved at once)
    assign: async (sel) => {
        const courseId = sel.dataset.accCourse, college = sel.value;
        try {
            await apiPost('/api/report-course-college', { courseId, college });
            AccomplishmentReport.courses.forEach(c => { if (c.courseId === courseId) c.college = college; });
            AccomplishmentReport.days.forEach(d => { if (d.courseId === courseId) d.college = college; });
            UI.success(college ? `Course assigned to ${college}.` : 'Course has no college now.');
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
            <label class="block mt-2 text-xs font-bold text-gray-600">Meet link<input type="url" inputmode="url" data-acc-link="${esc(k)}" value="${esc(d.meetLink)}" placeholder="https://meet.google.com/..." class="min-h-[44px] mt-1 w-full px-2 border border-gray-300 rounded-lg text-base font-normal"></label>
            <label class="block mt-2 text-xs font-bold text-gray-600">Output (you can edit it)<textarea data-acc-out="${esc(k)}" rows="4" style="font-size:16px" class="mt-1 w-full px-2 py-2 border border-gray-300 rounded-lg text-base font-normal">${esc(out)}</textarea></label>
        </div>`;
    },

    paintDays: () => {
        const box = $('accDays');
        if (!box) return;
        // keep unticked days unticked while the list is painted again
        const off = new Set([...box.querySelectorAll('[data-acc-pick]:not(:checked)')].map(el => el.dataset.accPick));
        const { days, courses, colleges } = AccomplishmentReport;
        const names = colleges.map(c => c.college).filter(Boolean);
        let html = '';
        if (days.length || courses.length) {
            html += `<details class="mb-3 border border-gray-200 rounded-lg" ${names.length && courses.every(c => c.college) ? '' : 'open'}><summary class="px-3 py-3 text-sm font-bold text-gray-700 cursor-pointer min-h-[44px]">College of each course</summary><div class="px-3 pb-3">`
                + (names.length ? courses.map(c => `<label class="block mb-2 text-xs font-bold text-gray-600">${esc(c.code)} <span class="font-normal">${esc(c.title)}</span>
                    <select data-acc-course="${esc(c.courseId)}" class="min-h-[44px] mt-1 w-full px-2 border border-gray-300 rounded-lg text-base font-normal bg-white"><option value="">Not set</option>${names.map(n => `<option value="${esc(n)}" ${c.college === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`).join('')
                    : '<p class="text-xs text-gray-500">Add a college in "Report details and colleges" first, then choose the college of each course here.</p>')
                + '</div></details>';
        }
        const g = groupByCollege(days, colleges.map(c => ({ ...c })));
        if (!days.length) html += emptyState({ icon: 'fa-solid fa-video', title: 'No online classes in this period', hint: 'On the attendance screen, switch the day to Online, then add its screenshot and Meet link.' });
        g.groups.forEach(grp => {
            const merged = { ...AccomplishmentReport.profile, ...grp.details };
            const probs = problems(grp.days, merged);
            html += `<section class="mb-5" data-acc-group="${esc(grp.college)}"><h4 class="text-sm font-extrabold text-gray-800 mb-2">${esc(grp.college)} <span class="font-normal text-gray-500">· ${grp.days.length} online day${grp.days.length === 1 ? '' : 's'}</span></h4>
                ${probs.length ? `<div class="rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs p-3 mb-3"><p class="font-bold mb-1">Check before you print</p><ul class="list-disc ml-4">${probs.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
                ${grp.days.map(AccomplishmentReport.dayCard).join('')}
                <div class="grid grid-cols-2 gap-2"><button type="button" data-acc-make="docx" data-acc-college="${esc(grp.college)}" class="min-h-[48px] rounded-md bg-blue-700 text-white font-bold disabled:opacity-40"><i class="fa-solid fa-file-word mr-1" aria-hidden="true"></i>Word file</button>
                <button type="button" data-acc-make="pdf" data-acc-college="${esc(grp.college)}" class="min-h-[48px] rounded-md bg-red-700 text-white font-bold disabled:opacity-40"><i class="fa-solid fa-file-pdf mr-1" aria-hidden="true"></i>PDF file</button></div></section>`;
        });
        if (g.none.length) html += `<section class="mb-5"><h4 class="text-sm font-extrabold text-amber-800 mb-2">No college chosen <span class="font-normal">· ${g.none.length} online day${g.none.length === 1 ? '' : 's'}</span></h4>
            <p class="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-3">${esc([...new Set(g.none.map(d => d.courseCode))].join(', '))}: choose the college of ${g.none.length === 1 ? 'this course' : 'these courses'} above to put ${g.none.length === 1 ? 'it' : 'them'} in a report.</p></section>`;
        box.innerHTML = html;
        box.querySelectorAll('[data-acc-pick]').forEach(el => { if (off.has(el.dataset.accPick)) el.checked = false; });
        AccomplishmentReport.paintSummary();
    },

    paintSummary: () => {
        document.querySelectorAll('#accDays [data-acc-make]').forEach(b => { b.disabled = AccomplishmentReport.busy || !AccomplishmentReport.picked(b.dataset.accCollege).length; });
    },

    saveLink: async (input) => {
        const [courseId, date] = input.dataset.accLink.split('|');
        const link = input.value.trim();
        const day = AccomplishmentReport.days.find(d => d.courseId === courseId && d.date === date);
        if (day && day.meetLink === link) return;
        try {
            await apiPost('/api/class-mode-link', { courseId, date, link });
            if (day) day.meetLink = link;
            delete AccomplishmentReport.outputs[`${courseId}|${date}`];
            const out = document.querySelector(`[data-acc-out="${CSS.escape(courseId + '|' + date)}"]`);
            if (out && day) out.value = rowFor(day).output;
            UI.success('Meet link saved.');
        } catch (err) { UI.fieldError(input, err.message || 'Could not save the link.'); }
    },

    make: async (kind, college) => {
        if (AccomplishmentReport.busy) return;
        const days = AccomplishmentReport.picked(college);
        const btn = document.querySelector(`#accDays [data-acc-make="${kind}"][data-acc-college="${CSS.escape(college)}"]`);
        if (!days.length) { UI.fieldError(btn, 'Tick at least one online day.'); return; }
        AccomplishmentReport.busy = true; AccomplishmentReport.paintSummary();
        const label = btn.innerHTML; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1" aria-hidden="true"></i>Making it...';
        try {
            const cur = AccomplishmentReport.readProfile();
            const det = AccomplishmentReport.colleges.find(c => c.college === college) || {};
            const profile = { ...cur.profile, ...det };
            const from = $('accFrom').value, to = $('accTo').value;
            const model = buildReport({ from, to, days, courses: coursesOf(AccomplishmentReport.courses, college), profile });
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
            if (kind === 'docx') { const { buildDocx } = await import('./accomplishment-docx.js'); download(await buildDocx(model, banner, shots), fileName(college, from, to, 'docx')); }
            else { const { buildPdf } = await import('./accomplishment-pdf.js'); download(await buildPdf(model, banner, shots), fileName(college, from, to, 'pdf')); }
            UI.success(shots.some(s => !s) ? 'Report made. Some days have no screenshot.' : 'Report made.');
        } catch (err) { UI.error(err.message || 'Could not make the report.'); }
        finally { AccomplishmentReport.busy = false; btn.innerHTML = label; AccomplishmentReport.paintSummary(); }
    }
};
