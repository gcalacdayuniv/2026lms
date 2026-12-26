// worker/accomplishment.js
// Accomplishment report for online classes (teaching-related functions). Lecturer only.
//   GET  /api/report-profile?lecturerId            -> { profile: { facultyName, position }, colleges: [{ college, department, chairName, chairTitle, deanName, deanTitle }], suggestedName }
//   POST /api/report-profile { lecturerId, facultyName, position, colleges: [...] }   saves it once, so it is not typed again (one report document per college)
//   POST /api/report-course-college { courseId, college }   assigns one of the lecturer's courses to a college ('' = none)
//   GET  /api/accomplishment-data?lecturerId&from&to  -> { days: [...online days, each with its college...], courses: [{ courseId, code, title, college }] }
// The proof picture of a day is read with the existing /api/class-mode-proof (owner-checked by courseId).
import { json } from './http.js';
import { ensureClassModes, ensureCoursePlan, ensureReportProfile } from './schema.js';

const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
const clean = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const MAX_DAYS = 62;
const MAX_ROWS = 120;
const FIELDS = [['facultyName', 'Faculty_Name', 120], ['position', 'Position', 80]];
const COLLEGE_FIELDS = [['department', 'Department', 120], ['chairName', 'Chair_Name', 120], ['chairTitle', 'Chair_Title', 160], ['deanName', 'Dean_Name', 120], ['deanTitle', 'Dean_Title', 160]];
const MAX_COLLEGES = 12;

// Names are stored "Last, Given"; the report shows "GIVEN LAST".
export const reportName = (stored) => {
    const s = String(stored || '').trim();
    const i = s.indexOf(',');
    return (i < 0 ? s : `${s.slice(i + 1).trim()} ${s.slice(0, i).trim()}`).replace(/\s+/g, ' ').toUpperCase();
};

export async function handleAccomplishment(request, env, path, url, corsHeaders) {
    if (path !== '/api/report-profile' && path !== '/api/accomplishment-data' && path !== '/api/report-course-college') return null;

    if (path === '/api/report-course-college') {
        if (request.method !== 'POST') return null;
        await ensureReportProfile(env);
        const { courseId, college } = await request.json();
        if (!courseId) return json(corsHeaders, { error: 'Missing courseId' }, 400);
        const c = clean(college, 120);
        if (!c) await env.DB.prepare('DELETE FROM Report_Course_College WHERE Course_ID = ?').bind(courseId).run();
        else await env.DB.prepare('INSERT INTO Report_Course_College (Course_ID, College) VALUES (?, ?) ON CONFLICT(Course_ID) DO UPDATE SET College = excluded.College').bind(courseId, c).run();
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
            let colleges = ((await env.DB.prepare('SELECT * FROM Report_Colleges WHERE User_ID = ? ORDER BY Sort_Order, College').bind(lecturerId).all()).results || [])
                .map(r => ({ college: r.College, department: r.Department || '', chairName: r.Chair_Name || '', chairTitle: r.Chair_Title || '', deanName: r.Dean_Name || '', deanTitle: r.Dean_Title || '' }));
            if (!colleges.length && row && row.College) colleges = [{ college: row.College, department: row.Department || '', chairName: row.Chair_Name || '', chairTitle: row.Chair_Title || '', deanName: row.Dean_Name || '', deanTitle: row.Dean_Title || '' }];   // saved before colleges existed
            return json(corsHeaders, { success: true, profile, colleges, suggestedName: reportName(user && user.Name) });
        }
        if (request.method === 'POST') {
            const body = await request.json();
            if (!body.lecturerId) return json(corsHeaders, { error: 'Missing lecturerId' }, 400);
            const v = FIELDS.map(([k, , max]) => clean(body[k], max));
            await env.DB.prepare(`INSERT INTO Report_Profile (User_ID, ${FIELDS.map(f => f[1]).join(', ')}, Updated_At) VALUES (?, ${FIELDS.map(() => '?').join(', ')}, ?)
                ON CONFLICT(User_ID) DO UPDATE SET ${FIELDS.map(f => `${f[1]} = excluded.${f[1]}`).join(', ')}, Updated_At = excluded.Updated_At`)
                .bind(body.lecturerId, ...v, new Date().toISOString()).run();
            if (Array.isArray(body.colleges)) {
                const seen = new Set();
                const list = body.colleges.map(c => ({ college: clean(c && c.college, 120), ...Object.fromEntries(COLLEGE_FIELDS.map(([k, , max]) => [k, clean(c && c[k], max)])) }))
                    .filter(c => c.college && !seen.has(c.college.toLowerCase()) && seen.add(c.college.toLowerCase())).slice(0, MAX_COLLEGES);
                const old = (await env.DB.prepare('SELECT College FROM Report_Colleges WHERE User_ID = ?').bind(body.lecturerId).all()).results || [];
                const keep = new Set(list.map(c => c.college));
                const stmts = [env.DB.prepare('DELETE FROM Report_Colleges WHERE User_ID = ?').bind(body.lecturerId),
                    ...list.map((c, n) => env.DB.prepare('INSERT INTO Report_Colleges (User_ID, College, Department, Chair_Name, Chair_Title, Dean_Name, Dean_Title, Sort_Order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
                        .bind(body.lecturerId, c.college, c.department, c.chairName, c.chairTitle, c.deanName, c.deanTitle, n))];
                // a removed college is also removed from this lecturer's courses
                old.filter(r => !keep.has(r.College)).forEach(r => stmts.push(env.DB.prepare('DELETE FROM Report_Course_College WHERE College = ? AND Course_ID IN (SELECT Course_ID FROM Courses WHERE Lecturer_ID = ?)').bind(r.College, body.lecturerId)));
                await env.DB.batch(stmts);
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
        `SELECT m.Course_ID, m.Date, m.Proof_File_ID, m.Meet_Link, c.CourseCode, c.CourseTitle, c.Target_Course, c.Target_Year, c.Target_Section, c.TimePeriod, rc.College AS Report_College
         FROM Class_Modes m JOIN Courses c ON c.Course_ID = m.Course_ID LEFT JOIN Report_Course_College rc ON rc.Course_ID = c.Course_ID
         WHERE c.Lecturer_ID = ? AND m.Mode = 'online' AND m.Date >= ? AND m.Date <= ? ORDER BY m.Date, c.TimePeriod LIMIT ${MAX_ROWS}`
    ).bind(lecturerId, from, to).all()).results || [];

    const days = [];
    for (const r of rows) {
        const topics = (await env.DB.prepare(
            `SELECT t.Contents FROM Plan_Day_Links l JOIN Plan_Topics t ON t.Topic_ID = l.Topic_ID AND t.Course_ID = l.Course_ID
             WHERE l.Course_ID = ? AND l.Date = ? ORDER BY t.Sort_Order`
        ).bind(r.Course_ID, r.Date).all()).results || [];
        const att = await env.DB.prepare("SELECT COUNT(*) AS n FROM Attendance WHERE Course_ID = ? AND Date = ?").bind(r.Course_ID, r.Date).first();
        days.push({
            courseId: r.Course_ID, date: r.Date, courseCode: r.CourseCode || '', courseTitle: r.CourseTitle || '',
            section: [r.Target_Course, [r.Target_Year, r.Target_Section].filter(Boolean).join('-')].filter(Boolean).join(' '),
            college: r.Report_College || '', time: r.TimePeriod || '', meetLink: r.Meet_Link || '', hasProof: !!r.Proof_File_ID,
            topics: topics.map(t => String(t.Contents || '').trim()).filter(Boolean),
            attendanceTaken: !!(att && att.n)
        });
    }
    const cs = (await env.DB.prepare(
        `SELECT c.Course_ID, c.CourseCode, c.CourseTitle, rc.College FROM Courses c LEFT JOIN Report_Course_College rc ON rc.Course_ID = c.Course_ID
         WHERE c.Lecturer_ID = ? AND COALESCE(c.Archived, 0) = 0 ORDER BY c.CourseCode LIMIT 60`
    ).bind(lecturerId).all()).results || [];
    return json(corsHeaders, { success: true, days, courses: cs.map(c => ({ courseId: c.Course_ID, code: c.CourseCode || '', title: c.CourseTitle || '', college: c.College || '' })) });
}
