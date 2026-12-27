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
// The half month before (-1) or after (1) the one that holds `iso`: 1st to 15th, 16th to the end of the month.
export const shiftHalf = (iso, dir) => {
    const p = parts(iso), pad = (n) => String(n).padStart(2, '0');
    const first = p.d <= 15;
    let y = p.y, m = p.m, firstHalf;
    if (dir > 0) { if (first) firstHalf = false; else { firstHalf = true; m += 1; } }
    else if (first) { firstHalf = false; m -= 1; } else firstHalf = true;
    if (m > 12) { m = 1; y += 1; } else if (m < 1) { m = 12; y -= 1; }
    return halfMonth(`${y}-${pad(m)}-${firstHalf ? '01' : '20'}`);
};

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
//  (or the topic's contents when none was set). Output: Google Meet sentence, plan outputs, attendance + recitation sentence, quizzes / activities.
// "A", "A and B", "A, B and C"
const joinList = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

// When one report row covers several topics (two weeks taught in one online day) their lines often start the same way
// ("Discuss ...", "Facilitate an interactive discussion on ..."). Exact repeats are dropped, and lines that start with the same word
// are merged into one: the words they share once, then what differs joined with commas and "and".
export const mergeSimilar = (list) => {
    const seen = new Set(), items = [];
    list.map(x => String(x || '').replace(/\s+/g, ' ').trim()).filter(Boolean).forEach(x => { const k = x.toLowerCase(); if (!seen.has(k)) { seen.add(k); items.push(x); } });
    const groups = [];
    items.forEach(x => {
        const w = x.split(' ')[0].toLowerCase();
        const g = groups.find(q => q.w === w);
        if (g) g.items.push(x); else groups.push({ w, items: [x] });
    });
    return groups.map(g => {
        if (g.items.length < 2) return g.items[0];
        const ws = g.items.map(x => x.split(' '));
        let n = 0;
        while (ws.every(a => a[n] !== undefined && a[n].toLowerCase() === ws[0][n].toLowerCase())) n++;
        const rest = ws.map(a => a.slice(n).join(' ')).filter(Boolean);
        if (rest.length < ws.length) return g.items[0];   // one line is only the shared words: keep the first line
        return `${ws[0].slice(0, n).join(' ')} ${joinList(rest.map((r, i) => (i ? lowerFirst(r) : r)))}`;
    });
};

// Days that cover the same topics of the same course (several class sections, different schedules) can share one row.
// Each group is sorted from the oldest date to the newest; groups follow the order of their oldest day.
const sameTopics = (d) => `${d.courseCode}|${(d.topics || []).map(t => [t.contents, t.task, t.output].join('~')).join('||')}`;
export const combineDays = (days) => {
    const sorted = [...days].sort((a, b) => `${a.date} ${a.time || ''}`.localeCompare(`${b.date} ${b.time || ''}`));
    const groups = [];
    sorted.forEach(d => {
        const k = sameTopics(d);
        const g = (d.topics || []).length ? groups.find(q => q.k === k) : null;
        if (g) g.days.push(d); else groups.push({ k, days: [d] });
    });
    return groups.map(g => g.days);
};

export const rowFor = (day) => rowGroup([day]);

// One row for one day, or for several days that share the topics (their sections are named in the first task line,
// every schedule is listed in the dates cell, every Meet link is named in the first sentence).
export const rowGroup = (ds) => {
    const day = ds[0];
    const topics = day.topics || [];
    const sections = [...new Set(ds.map(d => d.section).filter(Boolean))];
    const where = sections.length ? ` for ${joinList(sections)}` : '';
    const tasks = [`Conduct online class${where}`, 'Log attendance during the session'];
    const taskLines = topics.map(t => (lines(t.task).length ? lines(t.task) : lines(t.contents)).map(sentence)).flat();
    (topics.length > 1 ? mergeSimilar(taskLines) : taskLines).forEach(x => tasks.push(x));
    // several days share the row: every link is followed by the section it was used for
    const urls = [...new Set(ds.map(d => (meetUrl(d.meetId) ? `${meetUrl(d.meetId)}${ds.length > 1 && d.section ? ` (${d.section})` : ''}` : '')).filter(Boolean))];
    // 1. Conducted a synchronous class via Google Meet (link) to cover ...  2. the Course Plan output of each topic of the day, joined with "," and "and"
    // 3. Logged attendance ... through recitation.  4. the quizzes / activities recorded from this class up to the next scheduled class.
    const contents = topics.map(t => lines(t.contents)).flat();
    const parts = [`Conducted a synchronous class via Google Meet${urls.length ? (ds.length > 1 ? ` ${urls.join(', ')}` : ` (${urls[0]})`) : ''}${contents.length ? ` to cover ${mergeSimilar(contents.map(sentence)).map(lowerFirst).join('; ')}` : ''}.`];
    const planned = mergeSimilar(topics.map(t => String(t.output || '').replace(/\s*\{link\}/g, '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).map(x => x.replace(/[.!?]+$/, ''))).flat());
    if (planned.length) parts.push(`${joinList(planned.map((x, i) => (i ? lowerFirst(x) : x)))}.`);
    parts.push('Logged attendance in the class attendance record and screenshots, and evaluated students through recitation.');
    const seen = new Set();
    ds.map(d => d.assessments || []).flat().forEach(a => {
        const k = `${a.category}|${a.title}`.toLowerCase();
        if (seen.has(k)) return;
        seen.add(k);
        parts.push(`Administered ${a.category && !new RegExp(a.category, 'i').test(a.title) ? `${a.category.toLowerCase()}: ` : ''}${sentence(a.title)}.`);
    });
    const out = parts.join(' ');
    // the dates cell: date, time and section of every day, a blank line between days
    const dateLines = ds.map(d => [shortDate(d.date), tightTime(d.time), d.section || ''].filter((x, i) => x || i < 2)).reduce((acc, l, i) => (i ? [...acc, '', ...l] : l), []);
    return { date: shortDate(day.date), time: tightTime(day.time), section: day.section || '', dateLines, courseCode: day.courseCode || '', tasks, output: out };
};

// NSTP is not tied to a college: the college box is left out and the home department box takes its place.
export const isNstp = (college) => /^\s*(nstp|national service training)/i.test(String(college || ''));

// What the builders draw. `days` are the days to include (already sorted), `profile` the saved details.
export const buildReport = ({ from, to, days, courses, profile, combine }) => ({
    covered: coveredDates(from, to),
    nstp: isNstp(profile.college), college: profile.college || '', department: profile.department || '', faculty: profile.facultyName || '',
    courses: (courses || []).filter(c => c.code || c.title),
    rows: (combine ? combineDays(days) : days.map(d => [d])).map(rowGroup),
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
