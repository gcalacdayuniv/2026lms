// js/accomplishment-report.js
// Lecturer: Admin Tools > Accomplishment Report. Lists the online class days of a period (marked on the attendance screen, with their
// Meet link and screenshot), lets the lecturer check the wording, and makes a Word and a PDF file like the faculty's revised 2024 form.
// Data: GET /api/accomplishment-data, GET/POST /api/report-profile, POST /api/class-mode-link, GET /api/class-mode-proof.
import { apiFetch, apiPost, AppState } from './globals.js';
import { UI } from './ui-feedback.js';
import { escapeHtml as esc } from './html-utils.js';
import { emptyState } from './empty-state.js';
import { getLocalDateString } from './date-utils.js';
import { halfMonth, buildReport, rowFor, problems, shortDate, coveredDates } from './accomplishment-model.js';

const $ = (id) => document.getElementById(id);
const PROFILE_FIELDS = [
    ['facultyName', 'Faculty name', 'GIVEN NAME M. SURNAME, MBA'], ['position', 'Position', 'Instructor'],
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
    o: null, days: [], courses: [], profile: {}, outputs: {}, busy: false, token: 0,

    init: () => {
        document.addEventListener('click', (e) => {
            if (e.target.closest('#openAccReportBtn')) { e.preventDefault(); AccomplishmentReport.open(); return; }
            if (!AccomplishmentReport.o || !AccomplishmentReport.o.el.isConnected) return;
            const t = e.target;
            if (t.closest('#accHalf1')) AccomplishmentReport.setPeriod(true);
            else if (t.closest('#accHalf2')) AccomplishmentReport.setPeriod(false);
            else if (t.closest('#accSaveProfile')) AccomplishmentReport.saveProfile(true);
            else if (t.closest('#accWord')) AccomplishmentReport.make('docx');
            else if (t.closest('#accPdf')) AccomplishmentReport.make('pdf');
        });
        document.addEventListener('change', (e) => {
            if (!AccomplishmentReport.o || !AccomplishmentReport.o.el.isConnected) return;
            const t = e.target;
            if (t.id === 'accFrom' || t.id === 'accTo') AccomplishmentReport.load();
            else if (t.matches && t.matches('[data-acc-link]')) AccomplishmentReport.saveLink(t);
            else if (t.matches && t.matches('[data-acc-pick]')) AccomplishmentReport.paintSummary();
            else if (t.matches && t.matches('[data-acc-out]')) AccomplishmentReport.outputs[t.dataset.accOut] = t.value;
        });
    },

    open: async () => {
        const today = getLocalDateString();
        const hm = halfMonth(today);
        AccomplishmentReport.o = UI.overlay({
            id: 'accReportModal', label: 'Accomplishment Report', z: 150, padClass: 'p-0 sm:p-4',
            panelClass: 'bg-white sm:max-w-2xl h-full sm:h-auto sm:max-h-[94vh] rounded-none sm:rounded-lg shadow-xl p-4 flex flex-col',
            html: `<div class="shrink-0 flex items-center gap-3 mb-3 border-b pb-3">
                    <div class="min-w-0 flex-1"><h3 class="text-lg font-bold text-gray-800 truncate"><i class="fa-solid fa-file-signature text-indigo-600 mr-2" aria-hidden="true"></i>Accomplishment Report</h3><p class="text-xs text-gray-500">Online classes, with the screenshot of each day</p></div>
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
                        <summary class="px-3 py-3 text-sm font-bold text-gray-700 cursor-pointer min-h-[44px]">Report details (saved once)</summary>
                        <div id="accProfileBox" class="px-3 pb-3"></div>
                    </details>
                    <div id="accProblems" class="mb-3"></div>
                    <div id="accDays"><div class="skel h-24 rounded-lg"></div></div>
                </div>
                <div class="shrink-0 border-t pt-3">
                    <p id="accSummary" class="text-xs text-gray-500 mb-2"></p>
                    <div class="grid grid-cols-2 gap-2">
                        <button type="button" id="accWord" class="min-h-[48px] rounded-md bg-blue-700 text-white font-bold disabled:opacity-40"><i class="fa-solid fa-file-word mr-1" aria-hidden="true"></i>Word file</button>
                        <button type="button" id="accPdf" class="min-h-[48px] rounded-md bg-red-700 text-white font-bold disabled:opacity-40"><i class="fa-solid fa-file-pdf mr-1" aria-hidden="true"></i>PDF file</button>
                    </div>
                </div>`
        });
        AccomplishmentReport.o.panel.style.paddingTop = 'max(1rem, env(safe-area-inset-top))';
        AccomplishmentReport.outputs = {};
        await AccomplishmentReport.loadProfile();
        await AccomplishmentReport.load();
    },

    uid: () => AppState.user.User_ID,

    setPeriod: (first) => {
        const hm = halfMonth(first ? ($('accFrom').value || getLocalDateString()).slice(0, 8) + '01' : ($('accFrom').value || getLocalDateString()).slice(0, 8) + '20');
        $('accFrom').value = hm.from; $('accTo').value = hm.to;
        AccomplishmentReport.load();
    },

    loadProfile: async () => {
        try {
            const r = await apiFetch(`/api/report-profile?lecturerId=${encodeURIComponent(AccomplishmentReport.uid())}&_t=${Date.now()}`);
            AccomplishmentReport.profile = { ...r.profile, facultyName: r.profile.facultyName || r.suggestedName || '' };
        } catch (err) { AccomplishmentReport.profile = {}; UI.error(err.message || 'Could not load the report details.'); }
        const box = $('accProfileBox');
        if (!box) return;
        box.innerHTML = PROFILE_FIELDS.map(([k, label, hint]) => `<label class="block mb-2 text-xs font-bold text-gray-600">${esc(label)}
            <input type="text" data-acc-prof="${k}" value="${esc(AccomplishmentReport.profile[k] || '')}" placeholder="${esc(hint)}" maxlength="160" class="min-h-[44px] mt-1 w-full px-2 border border-gray-300 rounded-lg text-base font-normal"></label>`).join('')
            + '<button type="button" id="accSaveProfile" class="w-full min-h-[44px] rounded-md border border-indigo-600 text-indigo-700 font-bold bg-white">Save details</button>';
    },

    readProfile: () => {
        const p = {};
        document.querySelectorAll('#accProfileBox [data-acc-prof]').forEach(el => { p[el.dataset.accProf] = el.value.trim(); });
        return p;
    },

    saveProfile: async (say) => {
        const p = AccomplishmentReport.readProfile();
        try { await apiPost('/api/report-profile', { lecturerId: AccomplishmentReport.uid(), ...p }); AccomplishmentReport.profile = p; if (say) UI.success('Details saved.'); AccomplishmentReport.paintProblems(); return true; }
        catch (err) { UI.error(err.message || 'Could not save the details.'); return false; }
    },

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

    paintDays: () => {
        const box = $('accDays');
        if (!box) return;
        const days = AccomplishmentReport.days;
        if (!days.length) {
            box.innerHTML = emptyState({ icon: 'fa-solid fa-video', title: 'No online classes in this period', hint: 'On the attendance screen, switch the day to Online, then add its screenshot and Meet link.' });
        } else {
            box.innerHTML = days.map(d => {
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
            }).join('');
        }
        AccomplishmentReport.paintProblems();
        AccomplishmentReport.paintSummary();
    },

    picked: () => {
        const on = new Set([...document.querySelectorAll('#accDays [data-acc-pick]:checked')].map(el => el.dataset.accPick));
        return AccomplishmentReport.days.filter(d => on.has(AccomplishmentReport.key(d)));
    },

    paintProblems: () => {
        const el = $('accProblems');
        if (!el) return;
        const list = problems(AccomplishmentReport.days, { ...AccomplishmentReport.profile, ...AccomplishmentReport.readProfile() });
        el.innerHTML = list.length ? `<div class="rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs p-3"><p class="font-bold mb-1">Check before you print</p><ul class="list-disc ml-4">${list.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '';
    },

    paintSummary: () => {
        const n = AccomplishmentReport.picked().length;
        const s = $('accSummary');
        if (s) s.textContent = `${n} online day${n === 1 ? '' : 's'} in the report. Page 1 is the form, then one page of screenshot per day.`;
        ['accWord', 'accPdf'].forEach(id => { const b = $(id); if (b) b.disabled = !n || AccomplishmentReport.busy; });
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
            AccomplishmentReport.paintProblems();
        } catch (err) { UI.fieldError(input, err.message || 'Could not save the link.'); }
    },

    make: async (kind) => {
        if (AccomplishmentReport.busy) return;
        const days = AccomplishmentReport.picked();
        if (!days.length) { UI.fieldError(kind === 'docx' ? 'accWord' : 'accPdf', 'Tick at least one online day.'); return; }
        AccomplishmentReport.busy = true; AccomplishmentReport.paintSummary();
        const btn = $(kind === 'docx' ? 'accWord' : 'accPdf');
        const label = btn.innerHTML; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1" aria-hidden="true"></i>Making it...';
        try {
            const profile = AccomplishmentReport.readProfile();
            if (JSON.stringify(profile) !== JSON.stringify(AccomplishmentReport.profile)) await AccomplishmentReport.saveProfile(false);
            const from = $('accFrom').value, to = $('accTo').value;
            const model = buildReport({ from, to, days, courses: AccomplishmentReport.courses, profile });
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
            const base = `Accomplishment Report ${coveredDates(from, to).replace(/[^\w-]+/g, ' ').trim().replace(/\s+/g, '_')}`;
            if (kind === 'docx') { const { buildDocx } = await import('./accomplishment-docx.js'); download(await buildDocx(model, banner, shots), `${base}.docx`); }
            else { const { buildPdf } = await import('./accomplishment-pdf.js'); download(await buildPdf(model, banner, shots), `${base}.pdf`); }
            UI.success(shots.some(s => !s) ? 'Report made. Some days have no screenshot.' : 'Report made.');
        } catch (err) { UI.error(err.message || 'Could not make the report.'); }
        finally { AccomplishmentReport.busy = false; btn.innerHTML = label; AccomplishmentReport.paintSummary(); }
    }
};
