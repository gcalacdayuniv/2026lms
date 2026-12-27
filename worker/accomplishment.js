// worker/accomplishment.js
// Accomplishment report for online classes (teaching-related functions). Lecturer only.
// A "unit" = college + department with its own chairperson and dean. A lecturer shared to several colleges or departments has several
// units; every course class is assigned to one unit; one report document is made per unit.
//   GET  /api/report-profile?lecturerId            -> { profile: { facultyName, position }, units: [{ unitId, college, department, chairName, chairTitle, deanName, deanTitle }], suggestedName }
//   POST /api/report-profile { lecturerId, facultyName, position, units: [...] }   saves it (units without unitId are new; units left out are removed with their course assignments)
//   GET  /api/report-course-unit?courseId  -> { unitId }
//   POST /api/report-course-unit { courseId, unitId }   assigns one of the lecturer's courses to a unit ('' = none)
//   GET  /api/accomplishment-data?lecturerId&from&to  -> { days: [...online days with unitId...], courses: [{ courseId, code, title, unitId }] }
// The proof picture of a day is read/changed with /api/class-mode-proof; the Meet id with /api/class-mode-link.
import { json } from './http.js';
import { ensureClassModes, ensureCoursePlan, ensureReportProfile } from './schema.js';

const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
const clean = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const MAX_DAYS = 62;
const MAX_ROWS = 120;
const MAX_UNITS = 16;
const FIELDS = [['facultyName', 'Faculty_Name', 120], ['position', 'Position', 80]];
const UNIT_FIELDS = [['college', 'College', 120], ['department', 'Department', 120], ['chairName', 'Chair_Name', 120], ['chairTitle', 'Chair_Title', 160], ['deanName', 'Dean_Name', 120], ['deanTitle', 'Dean_Title', 160]];

// Names are stored "Last, Given"; the report shows "GIVEN LAST".
export const reportName = (stored) => {
    const s = String(stored || '').trim();
    const i = s.indexOf(',');
    return (i < 0 ? s : `${s.slice(i + 1).trim()} ${s.slice(0, i).trim()}`).replace(/\s+/g, ' ').toUpperCase();
};
const unitOut = (r) => ({ unitId: r.Unit_ID, college: r.College, department: r.Department || '', chairName: r.Chair_Name || '', chairTitle: r.Chair_Title || '', deanName: r.Dean_Name || '', deanTitle: r.Dean_Title || '' });

// The date of the next class of a course after `date`: the first day (within 14) whose weekday is in ScheduleDay ("Mon/Thu", "Monday"...);
// a week later when the schedule cannot be read.
export const nextClassDate = (date, scheduleDay) => {
    const names = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const sched = String(scheduleDay || '').toLowerCase();
    const days = names.map((n, i) => (sched.includes(n) ? i : -1)).filter(i => i >= 0);
    const d = new Date(`${date}T12:00:00Z`);
    for (let k = 1; k <= 14; k++) {
        const x = new Date(d.getTime() + k * 86400000);
        if (days.includes(x.getUTCDay()) || (!days.length && k === 7)) return x.toISOString().slice(0, 10);
    }
    return new Date(d.getTime() + 7 * 86400000).toISOString().slice(0, 10);
};

export async function handleAccomplishment(request, env, path, url, corsHeaders) {
    if (path !== '/api/report-profile' && path !== '/api/accomplishment-data' && path !== '/api/report-course-unit') return null;

    if (path === '/api/report-course-unit') {
        await ensureReportProfile(env);
        if (request.method === 'GET') {
            const cid = url.searchParams.get('courseId');
            if (!cid) return json(corsHeaders, { error: 'Missing courseId' }, 400);
            const r = await env.DB.prepare('SELECT Unit_ID FROM Report_Course_Unit WHERE Course_ID = ?').bind(cid).first();
            return json(corsHeaders, { success: true, unitId: r ? r.Unit_ID : '' });
        }
        if (request.method !== 'POST') return null;
        const { courseId, unitId } = await request.json();
        if (!courseId) return json(corsHeaders, { error: 'Missing courseId' }, 400);
        const course = await env.DB.prepare('SELECT Lecturer_ID FROM Courses WHERE Course_ID = ?').bind(courseId).first();
        if (unitId) {
            const u = await env.DB.prepare('SELECT User_ID FROM Report_Units WHERE Unit_ID = ?').bind(String(unitId)).first();
            if (!u || !course || u.User_ID !== course.Lecturer_ID) return json(corsHeaders, { error: 'That college is not one of yours.' }, 403);
            await env.DB.prepare('INSERT INTO Report_Course_Unit (Course_ID, Unit_ID) VALUES (?, ?) ON CONFLICT(Course_ID) DO UPDATE SET Unit_ID = excluded.Unit_ID').bind(courseId, String(unitId)).run();
        } else await env.DB.prepare('DELETE FROM Report_Course_Unit WHERE Course_ID = ?').bind(courseId).run();
        return json(corsHeaders, { success: true });
    }

    if (path === '/api/report-profile') {
        await ensureReportProfile(env);
        if (request.method === 'GET') {
            const lecturerId = url.searchParams.get('lecturerId');
            if (!lecturerId) return json(corsHeaders, { error: 'Missing lecturerId' }, 400);
            const row = await env.DB.prepare("SELECT * FROM Report_Profile WHERE User_ID = ?").bind(lecturerId).first();
            const user = await env.DB.prepare("SELECT Name FROM Users WHERE User_ID = ?").bind(lecturerId).first();
            const profile = {};
            FIELDS.forEach(([k, col]) => { profile[k] = (row && row[col]) || ''; });
            const units = ((await env.DB.prepare('SELECT * FROM Report_Units WHERE User_ID = ? ORDER BY Sort_Order, College, Department').bind(lecturerId).all()).results || []).map(unitOut);
            return json(corsHeaders, { success: true, profile, units, suggestedName: reportName(user && user.Name) });
        }
        if (request.method === 'POST') {
            const body = await request.json();
            if (!body.lecturerId) return json(corsHeaders, { error: 'Missing lecturerId' }, 400);
            const v = FIELDS.map(([k, , max]) => clean(body[k], max));
            await env.DB.prepare(`INSERT INTO Report_Profile (User_ID, ${FIELDS.map(f => f[1]).join(', ')}, Updated_At) VALUES (?, ${FIELDS.map(() => '?').join(', ')}, ?)
                ON CONFLICT(User_ID) DO UPDATE SET ${FIELDS.map(f => `${f[1]} = excluded.${f[1]}`).join(', ')}, Updated_At = excluded.Updated_At`)
                .bind(body.lecturerId, ...v, new Date().toISOString()).run();
            if (Array.isArray(body.units)) {
                const mine = new Set(((await env.DB.prepare('SELECT Unit_ID FROM Report_Units WHERE User_ID = ?').bind(body.lecturerId).all()).results || []).map(r => r.Unit_ID));
                const list = body.units.map(u => ({ unitId: u && mine.has(String(u.unitId)) ? String(u.unitId) : '', ...Object.fromEntries(UNIT_FIELDS.map(([k, , max]) => [k, clean(u && u[k], max)])) }))
                    .filter(u => u.college).slice(0, MAX_UNITS);
                list.forEach(u => { if (!u.unitId) u.unitId = crypto.randomUUID(); });
                const keep = new Set(list.map(u => u.unitId));
                const stmts = [];
                list.forEach((u, n) => stmts.push(env.DB.prepare(`INSERT INTO Report_Units (Unit_ID, User_ID, ${UNIT_FIELDS.map(f => f[1]).join(', ')}, Sort_Order) VALUES (?, ?, ${UNIT_FIELDS.map(() => '?').join(', ')}, ?)
                    ON CONFLICT(Unit_ID) DO UPDATE SET ${UNIT_FIELDS.map(f => `${f[1]} = excluded.${f[1]}`).join(', ')}, Sort_Order = excluded.Sort_Order`)
                    .bind(u.unitId, body.lecturerId, ...UNIT_FIELDS.map(([k]) => u[k]), n)));
                [...mine].filter(id => !keep.has(id)).forEach(id => {
                    stmts.push(env.DB.prepare('DELETE FROM Report_Course_Unit WHERE Unit_ID = ?').bind(id));
                    stmts.push(env.DB.prepare('DELETE FROM Report_Units WHERE Unit_ID = ? AND User_ID = ?').bind(id, body.lecturerId));
                });
                await env.DB.batch(stmts);
                const saved = ((await env.DB.prepare('SELECT * FROM Report_Units WHERE User_ID = ? ORDER BY Sort_Order').bind(body.lecturerId).all()).results || []).map(unitOut);
                return json(corsHeaders, { success: true, units: saved });
            }
            return json(corsHeaders, { success: true });
        }
        return null;
    }

    if (request.method !== 'GET') return null;
    const lecturerId = url.searchParams.get('lecturerId');
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (!lecturerId || !isDate(from) || !isDate(to) || to < from) return json(corsHeaders, { error: 'Choose a start and an end date.' }, 400);
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > MAX_DAYS) return json(corsHeaders, { error: `Choose a period of at most ${MAX_DAYS} days.` }, 400);
    await Promise.all([ensureClassModes(env), ensureCoursePlan(env), ensureReportProfile(env)]);

    const rows = (await env.DB.prepare(
        `SELECT m.Course_ID, m.Date, m.Proof_File_ID, m.Meet_Link, c.CourseCode, c.CourseTitle, c.Target_Course, c.Target_Year, c.Target_Section, c.TimePeriod, c.ScheduleDay, ru.Unit_ID
         FROM Class_Modes m JOIN Courses c ON c.Course_ID = m.Course_ID LEFT JOIN Report_Course_Unit ru ON ru.Course_ID = c.Course_ID
         WHERE c.Lecturer_ID = ? AND m.Mode = 'online' AND m.Date >= ? AND m.Date <= ? ORDER BY m.Date, c.TimePeriod LIMIT ${MAX_ROWS}`
    ).bind(lecturerId, from, to).all()).results || [];

    const days = [];
    for (const r of rows) {
        const topics = (await env.DB.prepare(
            `SELECT t.Contents, t.AR_Task, t.AR_Output FROM Plan_Day_Links l JOIN Plan_Topics t ON t.Topic_ID = l.Topic_ID AND t.Course_ID = l.Course_ID
             WHERE l.Course_ID = ? AND l.Date = ? ORDER BY t.Sort_Order`
        ).bind(r.Course_ID, r.Date).all()).results || [];
        const att = await env.DB.prepare("SELECT COUNT(*) AS n FROM Attendance WHERE Course_ID = ? AND Date = ?").bind(r.Course_ID, r.Date).first();
        const rec = await env.DB.prepare("SELECT COUNT(*) AS n FROM Attendance WHERE Course_ID = ? AND Date = ? AND COALESCE(Performance_Points, 0) > 0").bind(r.Course_ID, r.Date).first();
        // quizzes / activities dated from this class up to (not including) the next scheduled class of the course
        const next = nextClassDate(r.Date, r.ScheduleDay);
        const asm = (await env.DB.prepare("SELECT Title, Category FROM Assessments WHERE Course_ID = ? AND Date >= ? AND Date < ? ORDER BY Date, Created_At").bind(r.Course_ID, r.Date, next).all()).results || [];
        const meetId = String(r.Meet_Link || '').replace(/^https?:\/\/meet\.google\.com\//i, '');
        days.push({
            courseId: r.Course_ID, date: r.Date, courseCode: r.CourseCode || '', courseTitle: r.CourseTitle || '',
            section: [r.Target_Course, [r.Target_Year, r.Target_Section].filter(Boolean).join('-')].filter(Boolean).join(' '),
            unitId: r.Unit_ID || '', time: r.TimePeriod || '', meetId, hasProof: !!r.Proof_File_ID,
            topics: topics.map(t => ({ contents: String(t.Contents || '').trim(), task: String(t.AR_Task || '').trim(), output: String(t.AR_Output || '').trim() })).filter(t => t.contents || t.task || t.output),
            attendanceTaken: !!(att && att.n), recitation: !!(rec && rec.n),
            assessments: asm.map(a => ({ title: clean(a.Title, 120), category: clean(a.Category, 40) })).filter(a => a.title)
        });
    }
    const cs = (await env.DB.prepare(
        `SELECT c.Course_ID, c.CourseCode, c.CourseTitle, c.Target_Course, c.Target_Year, c.Target_Section, ru.Unit_ID FROM Courses c LEFT JOIN Report_Course_Unit ru ON ru.Course_ID = c.Course_ID
         WHERE c.Lecturer_ID = ? AND COALESCE(c.Archived, 0) = 0 ORDER BY c.CourseCode, c.Target_Course, c.Target_Year, c.Target_Section LIMIT 80`
    ).bind(lecturerId).all()).results || [];
    return json(corsHeaders, { success: true, days, courses: cs.map(c => ({
        courseId: c.Course_ID, code: c.CourseCode || '', title: c.CourseTitle || '',
        section: [c.Target_Course, [c.Target_Year, c.Target_Section].filter(Boolean).join('-')].filter(Boolean).join(' '), unitId: c.Unit_ID || '' })) });
}
