// Accomplishment report (online classes): turns the lecturer's online days into the wording and layout data of the report.
// Pure functions (no browser), so tools/tests/accomplishment-model.test.mjs can run them. The Word and PDF builders only draw this model.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT = MONTHS.map(m => m.slice(0, 3));
const parts = (iso) => { const [y, m, d] = String(iso).split('-').map(Number); return { y, m, d }; };

// "2026-10-15" -> "Oct 15, 2026"
export const shortDate = (iso) => { const p = parts(iso); return `${SHORT[p.m - 1]} ${p.d}, ${p.y}`; };
// "2026-10-15" -> "October 15, 2026"
export const longDate = (iso) => { const p = parts(iso); return `${MONTHS[p.m - 1]} ${p.d}, ${p.y}`; };

// "October 1-15, 2026", or "September 28 - October 3, 2026", or across years.
export const coveredDates = (from, to) => {
    const a = parts(from), b = parts(to);
    if (from === to) return longDate(from);
    if (a.y === b.y && a.m === b.m) return `${MONTHS[a.m - 1]} ${a.d}-${b.d}, ${a.y}`;
    if (a.y === b.y) return `${MONTHS[a.m - 1]} ${a.d} - ${MONTHS[b.m - 1]} ${b.d}, ${a.y}`;
    return `${longDate(from)} - ${longDate(to)}`;
};

// "7:00 AM - 10:00 AM" -> "7:00AM - 10:00AM" (the form writes the time without the space before AM/PM)
export const tightTime = (t) => String(t || '').replace(/\s*(AM|PM)/gi, (m, ap) => ap.toUpperCase()).replace(/\s*-\s*/, ' - ').trim();

// Default period: the half of the month that today falls in (1-15 or 16-end), as ISO dates.
export const halfMonth = (todayIso) => {
    const p = parts(todayIso), pad = (n) => String(n).padStart(2, '0');
    const last = new Date(Date.UTC(p.y, p.m, 0)).getUTCDate();
    return p.d <= 15 ? { from: `${p.y}-${pad(p.m)}-01`, to: `${p.y}-${pad(p.m)}-15` } : { from: `${p.y}-${pad(p.m)}-16`, to: `${p.y}-${pad(p.m)}-${pad(last)}` };
};

const sentence = (s) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.replace(/[.\s]+$/, ''); };
const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);   // keep acronyms and names as typed

const lines = (t) => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
export const meetUrl = (id) => (id ? `https://meet.google.com/${id}` : '');

// One row of the report table for one online day. day.topics = [{ contents, task, output }] from the Course Plan of that day.
//  Specific task: "Conduct online class", "Log attendance during the session" (always), then the task lines set on the plan topic
//  (or the topic's contents when none was set). Output: always the usual sentence (Google Meet link, contents covered, attendance,
//  interactive discussion), then the plan topic's output, recitation, and the quizzes / activities up to the next class.
export const rowFor = (day) => {
    const topics = day.topics || [];
    const where = day.section ? ` for ${day.section}` : '';
    const tasks = [`Conduct online class${where}`, 'Log attendance during the session'];
    topics.forEach(t => (lines(t.task).length ? lines(t.task) : lines(t.contents)).forEach(x => tasks.push(sentence(x))));
    const url = meetUrl(day.meetId);
    // The usual sentence is always kept; then what the Course Plan says about the topic (its output), the recitation held that day,
    // and every quiz / activity recorded from this class up to the next scheduled class are added.
    const contents = topics.map(t => lines(t.contents)).flat();
    let out = `Conducted a synchronous class via Google Meet${url ? ` (${url})` : ''}`;
    if (contents.length) out += ` to cover ${contents.map(t => lowerFirst(sentence(t))).join('; ')}`;
    out += '. Logged attendance in the class attendance record and screenshots, and evaluated students through interactive discussion.';
    const planned = topics.map(t => String(t.output || '').replace(/\s*\{link\}/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (planned.length) out += ` ${planned.map(o => (/[.!?]$/.test(o) ? o : `${o}.`)).join(' ')}`;
    const extra = [];
    if (day.recitation) extra.push('Conducted recitation to assess students\' understanding of the topic.');
    (day.assessments || []).forEach(a => extra.push(`Administered ${a.category && !new RegExp(a.category, 'i').test(a.title) ? `${a.category.toLowerCase()}: ` : ''}${sentence(a.title)}.`));
    if (extra.length) out = `${out.replace(/\s+$/, '')} ${extra.join(' ')}`;
    return { date: shortDate(day.date), time: tightTime(day.time), section: day.section || '', courseCode: day.courseCode || '', tasks, output: out };
};

// What the builders draw. `days` are the days to include (already sorted), `profile` the saved details.
export const buildReport = ({ from, to, days, courses, profile }) => ({
    covered: coveredDates(from, to),
    college: profile.college || '', department: profile.department || '', faculty: profile.facultyName || '',
    courses: (courses || []).filter(c => c.code || c.title),
    rows: days.map(rowFor),
    sign: {
        prepared: { name: profile.facultyName || '', title: profile.position || 'Instructor' },
        checked: { name: profile.chairName || '', title: profile.chairTitle || 'Chairperson' },
        approved: { name: profile.deanName || '', title: profile.deanTitle || 'Dean' }
    },
    shots: days.map(d => ({ courseId: d.courseId, date: d.date, title: `Screen Shot of Online Class held on ${longDate(d.date)}`, time: String(d.time || '').replace(/\s*-\s*/, ' - ') }))
});

export const CERTIFICATION = 'I hereby certify that the above screenshot/s/ was taken during my official schedule as lecturer of PLV are true and correct.';
// Each reminder is a list of pieces; bold pieces are drawn bold (like the form).
export const REMINDERS = [
    [{ t: 'Ensure ' }, { t: 'clear screenshot with date and time', b: 1 }, { t: ' of the conducted online class.' }],
    [{ t: 'Make sure that ' }, { t: "lecturer's camera is ON", b: 1 }, { t: ' during the class, including when capturing screenshots.' }]
];
export const reminderText = (r) => r.map(x => x.t).join('');

// One report document per unit (college + department, with its own chairperson and dean). Days are grouped by the unit of their course class;
// a day whose course has no unit goes to `none`. `units` are the saved units of the lecturer ({ unitId, college, department, ... }).
export const unitLabel = (u) => [u.college, u.department].filter(Boolean).join(' - ');
export const groupByUnit = (days, units) => {
    const groups = (units || []).map(u => ({ unit: u, label: unitLabel(u), days: days.filter(d => d.unitId === u.unitId) })).filter(g => g.days.length);
    return { groups, none: days.filter(d => !d.unitId || !(units || []).some(u => u.unitId === d.unitId)) };
};

// Courses facilitated shown in a unit's document: the lecturer's course classes assigned to that unit (one line per course code).
export const coursesOf = (courses, unitId) => {
    const seen = new Set();
    return (courses || []).filter(c => c.unitId === unitId).filter(c => { const k = `${c.code}|${c.title}`; if (seen.has(k)) return false; seen.add(k); return true; });
};

export const fileName = (label, from, to, ext) => `AR ${label} ${coveredDates(from, to)}.${ext}`.replace(/[^\w .,-]+/g, '').replace(/\s+/g, '_');

// Missing things the lecturer should fix before printing (shown on the screen, not blocking).
export const problems = (days, profile) => {
    const out = [];
    const miss = (label, n) => { if (n) out.push(`${n} online day${n > 1 ? 's' : ''} without ${label}`); };
    miss('a Meet id (set it on the class screen)', days.filter(d => !d.meetId).length);
    miss('a screenshot', days.filter(d => !d.hasProof).length);
    miss('a plan topic', days.filter(d => !(d.topics || []).length).length);
    if (!profile.department) out.push('Department not filled in');
    if (!profile.chairName || !profile.deanName) out.push('Chairperson or dean name not filled in');
    return out;
};
