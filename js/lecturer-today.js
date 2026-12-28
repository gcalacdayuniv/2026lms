// js/lecturer-today.js
// The lecturer's bell (same dropdown as the student's): today's classes with attendance taken or not, uploads waiting for a grade,
// password reset requests, and what is still unsaved on this device. Data: GET /api/lecturer-today (own classes only).
import { apiFetch, AppState } from './globals.js';
import { escapeHtml as esc } from './html-utils.js';
import { emptyState } from './empty-state.js';
import { BellUI, openBellDropdown } from './student-today.js';
import { resetRequestCount, refreshResetBadge } from './password-requests.js';
import { UnsavedCenter } from './unsaved-center.js';
import { UploadGrading } from './upload-grading.js';

const { GAP, icon, text, label, chip } = BellUI;
const isLecturer = () => String((AppState.user && AppState.user.role) || '').toLowerCase() === 'lecturer';

let data = null;          // the last /api/lecturer-today answer
let dlg = null;           // the open dropdown, if any

const summary = () => {
    const classes = (data && data.classes) || [];
    const waiting = (data && data.waiting) || [];
    const notSubmitted = (data && data.notSubmitted) || [];
    const day = data && data.date ? new Date(`${data.date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'Today';
    // A class that meets today and has no attendance yet is something to do; no-class days are not.
    const toMark = classes.filter(c => !c.noClass && !c.attendanceTaken);
    let unsaved = 0; try { unsaved = UnsavedCenter.count(); } catch (e) { unsaved = 0; }
    return { classes, waiting, notSubmitted, essays: (data && data.essays) || [], day, toMark, resets: resetRequestCount(), unsaved, photos: (data && data.photoRequests) || 0 };
};

const dueText = (d) => {
    const ms = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(d || '')) ? Date.parse(`${d}:00+08:00`) : NaN;
    return Number.isFinite(ms) ? new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : '';
};

// "Due in 2 days · Dec 5, 5:00 PM" / "Overdue 3 days · ..." (Manila time, whole days on the Manila calendar).
const dueIn = (d, overdue) => {
    const abs = dueText(d);
    if (!abs) return '';
    const day = (ms) => Math.floor((ms + 8 * 3600000) / 86400000);
    const diff = day(Date.parse(`${d}:00+08:00`)) - day(Date.now());
    const phrase = diff === 0 ? (overdue ? 'Overdue today' : 'Due today') : diff === 1 ? 'Due tomorrow' : diff > 1 ? `${diff} days left` : `Overdue ${-diff} day${diff === -1 ? '' : 's'}`;
    return `${phrase} (${abs})`;
};

const classRow = (c) => {
    const chips = [];
    if (c.noClass) chips.push(chip('bg-gray-200 text-gray-800', 'fa-ban', 'No class today'));
    else {
        if (c.online) chips.push(chip('bg-indigo-100 text-indigo-800', 'fa-video', 'Online class'));
        chips.push(c.attendanceTaken ? chip('bg-green-100 text-green-800', 'fa-circle-check', 'Attendance taken') : chip('bg-amber-100 text-amber-900', 'fa-clipboard-user', 'Attendance not taken yet'));
    }
    const sub = [c.time, c.room ? 'Room ' + c.room : '', c.students ? `${c.students} student${c.students === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ');
    // The link opens the class and then its attendance page (same shortcut as the dashboard cards).
    return `<li><a href="#class-${esc(c.courseId)}" ${c.noClass ? '' : 'data-intent="openAttendanceDatesBtn" '}class="${GAP}" aria-label="Open ${esc(c.code)} ${esc(c.title)} ${esc(c.section || '')}">
        <span class="min-w-0 flex-1"><span class="flex flex-wrap items-baseline gap-x-2"><span class="font-black text-gray-900">${esc(c.code)}</span><span class="text-sm font-bold text-gray-700">${esc(c.title)}</span>${c.section ? `<span class="text-xs font-bold text-blue-900 bg-blue-100 rounded px-1.5 py-0.5">${esc(c.section)}</span>` : ''}</span>
        ${sub ? `<span class="block text-xs text-gray-600 mt-0.5">${esc(sub)}</span>` : ''}
        <span class="flex flex-wrap gap-1.5 mt-1.5">${chips.join('')}</span></span></a></li>`;
};

export const lecturerPanelHtml = () => {
    const m = summary();
    if (!m.classes.length && !m.waiting.length && !m.notSubmitted.length && !m.essays.length && !m.resets && !m.unsaved && !m.photos) return emptyState({ icon: 'fa-regular fa-bell', title: 'All caught up', hint: 'Classes today, uploads waiting for a grade and requests show up here.', compact: true });
    const out = [];
    const heads = [], device = [];
    if (m.resets) heads.push(`<li><button type="button" data-dash-tab="admin" class="${GAP}">${icon('red', 'fa-key')}${text(`${m.resets} password reset request${m.resets === 1 ? '' : 's'}`, 'Open Admin to answer them.')}</button></li>`);
    if (m.photos) heads.push(`<li><button type="button" data-photo-review class="${GAP}">${icon('blue', 'fa-camera')}${text(`${m.photos} new profile photo${m.photos === 1 ? '' : 's'} to approve`, 'Students are waiting for your answer.')}</button></li>`);
    if (m.unsaved) device.push(`<li><button type="button" class="open-unsaved ${GAP}">${icon('amber', 'fa-triangle-exclamation')}${text(`${m.unsaved} item${m.unsaved === 1 ? '' : 's'} unsaved on this device`, 'Attendance, scans or exam answers not confirmed by the server.')}</button></li>`);
    // Requirements with groups / students that have not submitted: the link opens the class on its Requirements tab.
    if (m.notSubmitted.length) heads.push(...m.notSubmitted.map(n => {
        const head = n.missing ? `${n.code}: ${n.missing === n.total && n.total > 1 ? 'nobody has' : n.missing + ' of ' + n.total + ' ' + n.who + (n.total === 1 ? '' : 's') + ' not'} submitted`.replace('nobody has submitted', 'nobody has submitted yet') : `${n.code}: all submitted`;
        const sub = [n.title, n.courseTitle, n.section, dueIn(n.deadline, n.overdue), n.late ? `${n.late} late` : ''].filter(Boolean).join(' · ');
        return `<li><a href="#class-${esc(n.courseId)}" data-intent="openUploadGradingBtn" data-ug-tab-after="req" class="${GAP}" aria-label="Open ${esc(n.code)} ${esc(n.courseTitle)} requirements">${icon(n.overdue ? 'red' : 'amber', n.missing ? 'fa-file-circle-exclamation' : 'fa-clock')}${text(head, sub)}</a></li>`;
    }));
    if (m.waiting.length) heads.push(...m.waiting.map(w => `<li><a href="#class-${esc(w.courseId)}" data-intent="openUploadGradingBtn" class="${GAP}" aria-label="Open ${esc(w.code)} ${esc(w.title)}">${icon('blue', 'fa-file-circle-check')}${text(`${w.code}: ${w.ungraded} upload${w.ungraded === 1 ? '' : 's'} not graded`, [w.title, w.section].filter(Boolean).join(' · '))}</a></li>`));
    if (m.essays.length) heads.push(...m.essays.map(x => `<li><a href="#class-${esc(x.courseId)}" data-intent="openExamManagerBtn" class="${GAP}" aria-label="Open ${esc(x.code)} exams to mark written answers">${icon('blue', 'fa-pen-to-square')}${text(`${x.code}: ${x.pending} written answer${x.pending === 1 ? '' : 's'} to mark`, [x.examTitle, x.courseTitle, x.section].filter(Boolean).join(' · '))}</a></li>`));
    if (heads.length) out.unshift(label('Needs action') + `<ul>${heads.join('')}</ul>`);
    if (m.classes.length) out.push(label('Today') + `<ul class="divide-y divide-gray-100">${m.classes.map(classRow).join('')}</ul>`);
    if (device.length) out.push(label('On this device') + `<ul>${device.join('')}</ul>`);
    return out.join('');
};

// The bell counts things to do: classes still to mark, classes with uploads waiting, requests, unsaved items.
const paintBell = () => {
    if (!isLecturer()) return;
    const m = summary();
    const n = m.toMark.length + m.waiting.length + m.notSubmitted.length + m.essays.length + m.resets + m.unsaved + m.photos;
    const badge = document.getElementById('todayBellBadge');
    if (badge) { badge.textContent = n > 9 ? '9+' : String(n); badge.classList.toggle('hidden', !n); }
    const btn = document.getElementById('todayBellBtn');
    if (btn) btn.setAttribute('aria-label', n ? `Notifications, ${n} to do` : 'Notifications');
};

const repaintOpen = () => {
    const host = dlg && dlg.el.isConnected ? dlg.el.querySelector('#studentTodayCard') : null;
    if (host) host.innerHTML = lecturerPanelHtml();
};

export const LecturerToday = {
    // Quiet refresh: a failed call keeps what was there (the bell is a convenience, never an error).
    refresh: async () => {
        if (!isLecturer() || !AppState.user.User_ID) return;
        try {
            data = await apiFetch(`/api/lecturer-today?lecturerId=${encodeURIComponent(AppState.user.User_ID)}&_t=${Date.now()}`);
        } catch (e) { /* keep the last answer */ }
        paintBell(); repaintOpen();
        refreshResetBadge().then(() => { paintBell(); repaintOpen(); }).catch(() => {});
    },
    open: () => {
        dlg = openBellDropdown({ day: summary().day, bodyHtml: lecturerPanelHtml() });
        // Any row that goes somewhere closes the dropdown; the dashboard handlers still get the same click.
        dlg.panel.addEventListener('click', (ev) => {
            const a = ev.target.closest('a[href], [data-dash-tab], .open-unsaved, [data-photo-review]');
            if (!a) return;
            UploadGrading.nextTab = a.dataset && a.dataset.ugTabAfter ? a.dataset.ugTabAfter : null;   // read once by UploadGrading.open
            setTimeout(dlg.close, 0);
        });
        LecturerToday.refresh();   // attendance may have been taken since the last load
    },
    init: () => {
        document.addEventListener('click', (e) => { if (e.target.closest('#todayBellBtn') && isLecturer()) LecturerToday.open(); });
        // The unsaved count changes without a server call: keep the badge honest.
        window.addEventListener('focus', paintBell);
        document.addEventListener('photo-requests-changed', () => LecturerToday.refresh());
    }
};
