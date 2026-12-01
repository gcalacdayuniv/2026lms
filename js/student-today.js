// js/student-today.js
// The student's Today schedule, opened from the bell in the dashboard header (no space taken on the dashboard): classes meeting today, online / no-class days, today's attendance,
// the topic of the day (first line only), and how many exams are waiting. Data: GET /api/student-today.
import { escapeHtml as esc } from './html-utils.js';
import { UI } from './ui-feedback.js';
import { emptyState } from './empty-state.js';

const ATT = {
    Present: ['bg-green-100 text-green-800', 'fa-circle-check'],
    Late: ['bg-amber-100 text-amber-900', 'fa-clock'],
    Excused: ['bg-blue-100 text-blue-800', 'fa-file-circle-check'],
    Absent: ['bg-red-100 text-red-800', 'fa-circle-xmark']
};

const chip = (cls, icon, text) => `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${cls}"><i class="fa-solid ${icon}" aria-hidden="true"></i>${esc(text)}</span>`;

const rowHtml = (c) => {
    const chips = [];
    if (c.noClass) chips.push(chip('bg-gray-200 text-gray-800', 'fa-ban', 'No class today'));
    if (c.online && !c.noClass) chips.push(chip('bg-indigo-100 text-indigo-800', 'fa-video', 'Online class'));
    if (c.attendance) { const [cls, icon] = ATT[c.attendance] || ['bg-gray-100 text-gray-800', 'fa-user-check']; chips.push(chip(cls, icon, c.attendance)); }
    // The whole row is a button: it opens the class summary (same hook as the class cards below).
    return `<li class="first:pt-0 last:pb-0"><button type="button" data-course-id="${esc(c.courseId)}" data-course-title="${esc(c.code)} | ${esc(c.title)}" aria-label="Open ${esc(c.code)} ${esc(c.title)}" class="student-active-course w-full min-h-[44px] text-left py-2.5 rounded-lg hover:bg-indigo-100 focus:outline-none focus:ring-2 focus:ring-indigo-500">
        <div class="flex flex-wrap items-baseline gap-x-2"><span class="font-black text-gray-900">${esc(c.code)}</span><span class="text-sm font-bold text-gray-700">${esc(c.title)}</span></div>
        ${c.time || c.room ? `<div class="text-xs text-gray-600 mt-0.5">${esc([c.time, c.room ? 'Room ' + c.room : ''].filter(Boolean).join(' · '))}</div>` : ''}
        ${chips.length ? `<div class="flex flex-wrap gap-1.5 mt-1.5">${chips.join('')}</div>` : ''}
        ${c.topic ? `<div class="text-sm text-gray-800 mt-1.5"><i class="fa-solid fa-book-open text-gray-500 mr-1.5" aria-hidden="true"></i><span class="font-bold">Topic:</span> ${esc(c.topic)}</div>` : ''}
    </button></li>`;
};

// today: the /api/student-today answer (or null); exams: the student's assigned exams.
const summary = (today, exams) => {
    const classes = (today && today.classes) || [];
    const open = (exams || []).filter(e => e.status !== 'Completed').length;
    const day = today && today.date ? new Date(`${today.date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'Today';
    return { classes, open, day };
};

export const todayPanelHtml = (today, exams = []) => {
    const { classes, open } = summary(today, exams);
    if (!classes.length && !open) return emptyState({ icon: 'fa-regular fa-calendar-check', title: 'Nothing scheduled today', hint: 'Classes meeting today and waiting exams show up here.', compact: true });
    return `${open ? `<button type="button" id="todayExamsBtn" class="w-full min-h-[44px] text-left text-sm font-bold text-blue-900 bg-blue-100 hover:bg-blue-200 rounded-lg px-3 py-2 mb-2"><i class="fa-solid fa-file-pen mr-1.5" aria-hidden="true"></i>${open} exam${open === 1 ? '' : 's'} waiting for you</button>` : ''}
        ${classes.length ? `<ul class="divide-y divide-indigo-200">${classes.map(rowHtml).join('')}</ul>` : ''}`;
};

let data = { today: null, exams: [] };

// The bell shows how many things are waiting today (classes + one for the exam line).
const paintBell = () => {
    const { classes, open } = summary(data.today, data.exams);
    const n = classes.length + (open ? 1 : 0);
    const badge = document.getElementById('todayBellBadge');
    if (badge) { badge.textContent = n > 9 ? '9+' : String(n); badge.classList.toggle('hidden', !n); }
    const btn = document.getElementById('todayBellBtn');
    if (btn) btn.setAttribute('aria-label', n ? `Today's schedule, ${n} item${n === 1 ? '' : 's'}` : "Today's schedule");
};

export const StudentToday = {
    // Called whenever the dashboard data (saved copy or fresh) is painted.
    set: (today, exams) => { data = { today, exams: exams || [] }; paintBell(); },
    open: () => {
        const { day } = summary(data.today, data.exams);
        // A dropdown under the bell (like a social app's notifications): right-aligned below the header, tap outside to close.
        const o = UI.overlay({
            id: 'todayDlg', label: `Today, ${day}`, z: 160, padClass: 'pt-[68px] px-2 sm:px-4', alignClass: 'items-start',
            backdropClass: 'bg-gray-900 bg-opacity-20',
            panelClass: 'relative bg-white w-full sm:w-96 rounded-xl shadow-2xl border border-gray-200 p-3 max-h-[75vh] overflow-y-auto',
            html: `<span aria-hidden="true" class="absolute -top-1.5 right-6 sm:right-5 w-3 h-3 bg-white border-l border-t border-gray-200 rotate-45"></span>
                <div class="flex items-center justify-between mb-1"><h2 class="text-sm font-black text-indigo-900 uppercase tracking-wider"><i class="fa-regular fa-bell mr-1.5" aria-hidden="true"></i>Today &middot; ${esc(day)}</h2>
                <button type="button" data-overlay-close class="min-w-[44px] min-h-[44px] rounded-lg text-gray-500 hover:bg-gray-100" aria-label="Close"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>
                <div id="studentTodayCard">${todayPanelHtml(data.today, data.exams)}</div>`
        });
        o.el.style.justifyContent = 'flex-end';
        // A class row or the exam line closes the dropdown; the document-level handlers still get the same click.
        o.panel.addEventListener('click', (ev) => { if (ev.target.closest('button[data-course-id], #todayExamsBtn')) setTimeout(o.close, 0); });
    },
    init: () => {
        document.addEventListener('click', (e) => {
            if (e.target.closest('#todayBellBtn')) { StudentToday.open(); return; }
            if (!e.target.closest('#todayExamsBtn')) return;
            // wait for the sheet to close, then scroll the exam list into view
            setTimeout(() => {
                const sec = document.getElementById('studentExamsSection');
                if (sec) sec.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
            }, 60);
        });
    }
};
