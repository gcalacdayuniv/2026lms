// js/student-today.js
// The student's Today schedule, opened from the bell in the dashboard header (no space taken on the dashboard): classes meeting today, online / no-class days, today's attendance,
// the topic of the day (first line only), and how many exams are waiting. Data: GET /api/student-today.
import { escapeHtml as esc } from './html-utils.js';
import { UI } from './ui-feedback.js';
import { emptyState } from './empty-state.js';
import { AppState } from './globals.js';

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
        <div class="flex flex-wrap items-baseline gap-x-2"><span class="font-black text-gray-900">${esc(c.code)}</span><span class="text-sm font-bold text-gray-700">${esc(c.title)}</span>${c.section ? `<span class="text-xs font-bold text-indigo-900 bg-indigo-100 rounded px-1.5 py-0.5">${esc(c.section)}</span>` : ''}</div>
        ${c.time || c.room ? `<div class="text-xs text-gray-600 mt-0.5">${esc([c.time, c.room ? 'Room ' + c.room : ''].filter(Boolean).join(' · '))}</div>` : ''}
        ${chips.length ? `<div class="flex flex-wrap gap-1.5 mt-1.5">${chips.join('')}</div>` : ''}
        ${c.topic ? `<div class="text-sm text-gray-800 mt-1.5"><i class="fa-solid fa-book-open text-gray-500 mr-1.5" aria-hidden="true"></i><span class="font-bold">Topic:</span> ${esc(c.topic)}</div>` : ''}
    </button></li>`;
};

// ---- What goes in the bell -------------------------------------------------------------------------------------
// today: the /api/student-today answer (or null); exams: the student's assigned exams.
const CLOSING_HOURS = 48;     // an exam that closes within this many hours is listed
const EXAM_OFFSET = '+08:00'; // exam open / close times are Philippine time (same rule as worker/exams.js scheduleMs)

const closeMs = (v) => {
    const t = String(v || '').trim();
    if (!t) return null;
    let ms;
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) ms = Date.parse(`${t}T23:59:59.999${EXAM_OFFSET}`);
    else if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/.test(t)) { const u = t.replace(' ', 'T'); ms = Date.parse(`${u}${u.length === 16 ? ':00' : ''}${EXAM_OFFSET}`); }
    else ms = Date.parse(t);
    return Number.isFinite(ms) ? ms : null;
};
const leftText = (ms) => {
    const min = Math.max(1, Math.round(ms / 60000));
    if (min < 60) return `${min} min`;
    const h = Math.round(min / 60);
    return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};

// Open exams (not yet taken) that close within CLOSING_HOURS, soonest first.
export const closingExams = (exams, now = Date.now()) => (exams || [])
    .filter(e => e.status !== 'Completed')
    .map(e => ({ e, left: (closeMs(e.toDate) ?? Infinity) - now }))
    .filter(x => x.left > 0 && x.left <= CLOSING_HOURS * 3600000)
    .sort((a, b) => a.left - b.left)
    .map(x => ({ title: x.e.examTitle || 'Exam', code: x.e.courseCode || '', courseTitle: x.e.courseTitle || '', section: x.e.section || '', left: x.left }));

// Scores the student has not looked at yet: remembered on this device per student ("id:score", so a changed score counts as new).
const isLecturer = () => String((AppState.user && AppState.user.role) || '').toLowerCase() === 'lecturer';
const seenKey = () => `bellSeen:${(AppState.user && AppState.user.User_ID) || ''}`;
const readSeen = () => { try { return new Set(JSON.parse(localStorage.getItem(seenKey()) || '[]')); } catch (e) { return new Set(); } };
const sig = (g) => `${g.id}:${g.score}`;

// "Jan 5, 5:00 PM": deadlines are stored as Manila time.
const dueText = (d) => {
    const ms = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(d || '')) ? Date.parse(`${d}:00+08:00`) : NaN;
    return Number.isFinite(ms) ? new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' }) : '';
};

const summary = (today, exams) => {
    const classes = (today && today.classes) || [];
    const openList = (exams || []).filter(e => e.status !== 'Completed');
    const open = openList.length;
    const day = today && today.date ? new Date(`${today.date}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'Today';
    const alerts = (today && today.alerts) || {};
    const seen = readSeen();
    const grades = (alerts.grades || []).map(g => ({ ...g, isNew: !seen.has(sig(g)) }));
    return {
        classes, open, openList, day, grades,
        requirements: alerts.requirements || [],
        earlier: (today && today.earlier) || { grades: [], submitted: [] },
        newGrades: grades.filter(g => g.isNew).length,
        absences: alerts.absences || [],
        closing: closingExams(exams),
        noClass: classes.filter(c => c.noClass),
        online: classes.filter(c => c.online && !c.noClass)
    };
};

const GAP = 'w-full min-h-[44px] flex items-start gap-3 text-left px-2 py-2 rounded-lg hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-indigo-500';
const TONE = { red: 'bg-red-100 text-red-700', amber: 'bg-amber-100 text-amber-800', blue: 'bg-blue-100 text-blue-700', indigo: 'bg-indigo-100 text-indigo-700', gray: 'bg-gray-200 text-gray-700', green: 'bg-green-100 text-green-800' };
const icon = (tone, fa) => `<span class="mt-0.5 w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${TONE[tone]}"><i class="fa-solid ${fa}" aria-hidden="true"></i></span>`;
const text = (title, sub) => `<span class="min-w-0 flex-1"><span class="block text-sm font-bold text-gray-900">${esc(title)}</span>${sub ? `<span class="block text-xs text-gray-600 mt-0.5">${esc(sub)}</span>` : ''}</span>`;
const label = (t) => `<h3 class="text-[11px] font-black text-gray-600 uppercase tracking-wider mt-3 mb-1 px-1">${esc(t)}</h3>`;

const classButton = (courseId, code, courseTitle, inner, aria, extra = '') =>
    `<button type="button" data-course-id="${esc(courseId)}" data-course-title="${esc(code)} | ${esc(courseTitle)}"${extra} ${aria ? ` aria-label="${esc(aria)}"` : ''} class="student-active-course ${GAP}">${inner}</button>`;

// Pieces shared with the lecturer bell (js/lecturer-today.js): same look, same dropdown.
export const BellUI = { GAP, icon, text, label, chip };

// The dropdown under the bell: right-aligned below the header, small caret, tap outside or Esc to close.
export const openBellDropdown = ({ day, bodyHtml }) => {
    const o = UI.overlay({
        id: 'todayDlg', label: `Notifications, ${day}`, z: 160, padClass: 'pt-[68px] px-2 sm:px-4', alignClass: 'items-start',
        backdropClass: 'bg-gray-900 bg-opacity-20',
        panelClass: 'relative bg-white w-full sm:w-96 rounded-xl shadow-2xl border border-gray-200 p-3 max-h-[75vh] overflow-y-auto',
        html: `<span aria-hidden="true" class="absolute -top-1.5 right-6 sm:right-5 w-3 h-3 bg-white border-l border-t border-gray-200 rotate-45"></span>
            <div class="flex items-center justify-between mb-1"><h2 class="text-sm font-black text-indigo-900 uppercase tracking-wider"><i class="fa-regular fa-bell mr-1.5" aria-hidden="true"></i>Today &middot; ${esc(day)}</h2>
            <button type="button" data-overlay-close class="min-w-[44px] min-h-[44px] rounded-lg text-gray-500 hover:bg-gray-100" aria-label="Close"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>
            <div id="studentTodayCard">${bodyHtml}</div>`
    });
    o.el.style.justifyContent = 'flex-end';
    return o;
};

// Under the "N exams waiting" line: which class each one is for.
const examLines = (list) => {
    const shown = list.slice(0, 5).map(e => `<span class="block text-xs font-medium text-blue-900 mt-0.5">${esc([e.courseCode, e.examTitle || 'Exam'].filter(Boolean).join(': ') + (e.section ? ' · ' + e.section : ''))}</span>`);
    return shown.join('') + (list.length > 5 ? `<span class="block text-xs font-medium text-blue-900 mt-0.5">+${list.length - 5} more</span>` : '');
};

// One score row (opens the class, then the score list of that term + category). dot = blue dot for a score not seen yet.
const gradeRow = (g, dot) => `<li>${classButton(g.courseId, g.code, g.courseTitle,
    `${icon('blue', 'fa-square-poll-vertical')}${text(`${g.code}: ${g.title}`, [g.courseTitle, g.section, `${g.score} / ${g.max}${g.date ? ' · ' + g.date : ''}`].filter(Boolean).join(' · '))}${dot ? '<span class="mt-2 w-2.5 h-2.5 shrink-0 rounded-full bg-blue-600" title="New"></span>' : ''}`,
    null, ` data-grade-term="${esc(String(g.term || '').toLowerCase())}" data-grade-category="${esc(g.category)}"`)}</li>`;

// "Seen earlier": older scores and requirements already submitted. Collapsed, not counted in the badge.
const earlierHtml = (e) => {
    const rows = (e.grades || []).map(g => gradeRow(g, false))
        .concat((e.submitted || []).map(r => `<li>${classButton(r.courseId, r.code, r.courseTitle, `${icon('green', 'fa-circle-check')}${text(`${r.code}: ${r.title} submitted`, [r.courseTitle, r.section, r.group ? 'Group ' + r.group : '', r.submittedAt].filter(Boolean).join(' · '))}${r.late === null || r.late === undefined ? '' : (r.late ? '<span class="self-center shrink-0 text-xs font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-800">Late</span>' : '<span class="self-center shrink-0 text-xs font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-800">On time</span>')}`, null)}</li>`));
    if (!rows.length) return '';
    return `<div class="mt-3 border-t border-gray-200 pt-1"><button type="button" id="bellEarlierBtn" aria-expanded="false" aria-controls="bellEarlierList" class="w-full min-h-[44px] flex items-center justify-between gap-2 px-2 rounded-lg text-sm font-bold text-gray-700 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"><span>Seen earlier (${rows.length})</span><i class="fa-solid fa-chevron-down text-xs" aria-hidden="true"></i></button><ul id="bellEarlierList" class="hidden">${rows.join('')}</ul></div>`;
};

export const todayPanelHtml = (today, exams = []) => {
    const m = summary(today, exams);
    const hasEarlier = !!((m.earlier.grades || []).length || (m.earlier.submitted || []).length);
    if (!m.classes.length && !m.open && !m.absences.length && !m.grades.length && !m.requirements.length && !hasEarlier) return emptyState({ icon: 'fa-regular fa-calendar-check', title: 'Nothing scheduled today', hint: 'Classes meeting today, exam deadlines and new grades show up here.', compact: true });
    const out = [];

    // 1. No class / online today comes first: it changes what the student does this morning.
    const flash = [];
    if (m.noClass.length) flash.push(`<div class="flex items-start gap-3 rounded-lg bg-gray-100 px-3 py-2">${icon('gray', 'fa-ban')}${text('No class today', m.noClass.map(c => c.code + (c.section ? ' (' + c.section + ')' : '')).join(', '))}</div>`);
    if (m.online.length) flash.push(`<div class="flex items-start gap-3 rounded-lg bg-indigo-50 px-3 py-2">${icon('indigo', 'fa-video')}${text('Online class today', m.online.map(c => c.code + (c.section ? ' (' + c.section + ')' : '')).join(', '))}</div>`);
    if (flash.length) out.push(`<div class="space-y-1.5">${flash.join('')}</div>`);

    // 2. Heads up: exams closing soon and absence warnings.
    const heads = [];
    m.closing.forEach(x => heads.push(`<li><button type="button" data-today-exams class="${GAP}">${icon('amber', 'fa-hourglass-half')}${text(`${x.code ? x.code + ': ' : ''}${x.title} closes in ${leftText(x.left)}`, [x.courseTitle, x.section].filter(Boolean).join(' · '))}</button></li>`));
    m.absences.forEach(a => heads.push(`<li>${classButton(a.courseId, a.code, a.courseTitle, `${icon('red', 'fa-user-xmark')}${text(`${a.absent} absences in ${a.code}`, [a.courseTitle, a.section].filter(Boolean).join(' · ') + ' — talk to your lecturer if you have a valid reason.')}`, null)}</li>`));
    // Requirements the student's group (or the student) has not submitted: the class code leads the line.
    m.requirements.forEach(r => heads.push(`<li>${classButton(r.courseId, r.code, r.courseTitle, `${icon(r.overdue ? 'red' : 'amber', 'fa-file-arrow-up')}${text(`${r.code}: ${r.title} not submitted`, [r.courseTitle, r.section, r.group ? 'Group ' + r.group : '', r.deadline ? (r.overdue ? 'Was due ' : 'Due ') + dueText(r.deadline) : ''].filter(Boolean).join(' · '))}`, null, ` data-want-requirement="${esc(r.requirementId)}"`)}</li>`));
    if (heads.length) out.push(label('Needs action') + `<ul>${heads.join('')}</ul>`);

    // 4. Classes today and the waiting-exams line.
    const todayPart = `${m.open ? `<button type="button" id="todayExamsBtn" class="w-full min-h-[44px] text-left text-sm font-bold text-blue-900 bg-blue-100 hover:bg-blue-200 rounded-lg px-3 py-2 mb-2"><i class="fa-solid fa-file-pen mr-1.5" aria-hidden="true"></i>${m.open} exam${m.open === 1 ? '' : 's'} waiting for you${examLines(m.openList)}</button>` : ''}
        ${m.classes.length ? `<ul class="divide-y divide-indigo-200">${m.classes.map(rowHtml).join('')}</ul>` : ''}`;
    if (m.classes.length || m.open) out.push(label('Today') + todayPart);
    // Updates: new grades (a blue dot marks the ones not seen yet).
    if (m.grades.length) out.push(label('Updates: new grades') + `<ul>${m.grades.map(g => gradeRow(g, g.isNew)).join('')}</ul>`);

    if (!out.length) out.push('<p class="px-2 py-3 text-sm font-bold text-gray-700">Nothing new right now.</p>');
    out.push(earlierHtml(m.earlier));
    return out.join('');
};

let data = { today: null, exams: [] };

// The bell shows what is new or waiting: classes today, the exam line, closing exams, absence warnings, requirements not submitted, unseen grades.
const paintBell = () => {
    const m = summary(data.today, data.exams);
    const n = m.classes.length + (m.open ? 1 : 0) + m.closing.length + m.absences.length + m.requirements.length + m.newGrades;
    const badge = document.getElementById('todayBellBadge');
    if (badge) { badge.textContent = n > 9 ? '9+' : String(n); badge.classList.toggle('hidden', !n); }
    const btn = document.getElementById('todayBellBtn');
    if (btn) btn.setAttribute('aria-label', n ? `Notifications, ${n} item${n === 1 ? '' : 's'}` : 'Notifications');
};

const markGradesSeen = () => {
    const grades = (((data.today || {}).alerts || {}).grades || []);
    if (!grades.length) return;
    try { localStorage.setItem(seenKey(), JSON.stringify(grades.map(sig))); } catch (e) { /* private window: they stay "new" */ }
};

// A grade row opens the class summary and then the score list of that term + category (the same list the summary tile opens).
let pendingScores = null;

export const StudentToday = {
    // Read once by the class-summary opener (js/course.js) and cleared, so it never goes stale.
    takePending: () => { const p = pendingScores; pendingScores = null; return p; },
    // After the summary has loaded: tap the matching tile (same path as tapping it by hand).
    openScores: (p) => {
        // A "not submitted" row: open the upload form of this class with that requirement chosen (read by CourseDashboard.loadRequirementChoices).
        if (p && p.requirementId) {
            document.body.dataset.wantRequirement = p.requirementId;
            const b = document.getElementById('openSubmitDocModalBtn'); if (b) b.click();
            return;
        }
        if (!p || !p.term || !p.category) return;
        const tile = [...document.querySelectorAll('#studentSummaryModal .view-scores-trigger')].find(t => t.dataset.term === p.term && t.dataset.category === p.category);
        if (tile) tile.click();
    },
    // Called whenever the dashboard data (saved copy or fresh) is painted.
    set: (today, exams) => { data = { today, exams: exams || [] }; paintBell(); },
    open: () => {
        const { day } = summary(data.today, data.exams);
        const o = openBellDropdown({ day, bodyHtml: todayPanelHtml(data.today, data.exams) });
        // Grades shown now count as seen: the blue dots stay in this view, the badge drops them.
        markGradesSeen(); paintBell();
        // A row that opens something closes the dropdown; the document-level handlers still get the same click.
        o.panel.addEventListener('click', (ev) => {
            const g = ev.target.closest('[data-grade-term]');
            const eb = ev.target.closest('#bellEarlierBtn');
            if (eb) {   // Seen earlier: open / close the list
                const list = document.getElementById('bellEarlierList'), open = list.classList.toggle('hidden') === false;
                eb.setAttribute('aria-expanded', String(open)); eb.querySelector('i').className = `fa-solid ${open ? 'fa-chevron-up' : 'fa-chevron-down'} text-xs`;
                return;
            }
            const w = ev.target.closest('[data-want-requirement]');
            pendingScores = g ? { term: g.dataset.gradeTerm, category: g.dataset.gradeCategory } : (w ? { requirementId: w.dataset.wantRequirement } : null);
            if (ev.target.closest('button[data-course-id], #todayExamsBtn, [data-today-exams]')) setTimeout(o.close, 0);
        });
    },
    init: () => {
        document.addEventListener('click', (e) => {
            if (e.target.closest('#todayBellBtn')) { if (!isLecturer()) StudentToday.open(); return; }
            if (!e.target.closest('#todayExamsBtn, [data-today-exams]')) return;
            // wait for the dropdown to close, then scroll the exam list into view
            setTimeout(() => {
                const sec = document.getElementById('studentExamsSection');
                if (sec) sec.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
            }, 60);
        });
    }
};
