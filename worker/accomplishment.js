// worker/accomplishment.js
// Accomplishment report for online classes (teaching-related functions). Lecturer only.
//   GET  /api/report-profile?lecturerId            -> { profile: { facultyName, college, department, position, chairName, chairTitle, deanName, deanTitle }, suggestedName }
//   POST /api/report-profile { lecturerId, ...profile }   saves it once, so it is not typed again
//   GET  /api/accomplishment-data?lecturerId&from&to  -> { days: [...online days of the lecturer's classes in the period...], courses: [{ code, title }] }
// The proof picture of a day is read with the existing /api/class-mode-proof (owner-checked by courseId).
import { json } from './http.js';
import { ensureClassModes, ensureCoursePlan, ensureReportProfile } from './schema.js';

const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
const clean = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const MAX_DAYS = 62;
const MAX_ROWS = 120;
const FIELDS = [['facultyName', 'Faculty_Name', 120], ['college', 'College', 120], ['department', 'Department', 120], ['position', 'Position', 80],
    ['chairName', 'Chair_Name', 120], ['chairTitle', 'Chair_Title', 160], ['deanName', 'Dean_Name', 120], ['deanTitle', 'Dean_Title', 160]];

// Names are stored "Last, Given"; the report shows "GIVEN LAST".
export const reportName = (stored) => {
    const s = String(stored || '').trim();
    const i = s.indexOf(',');
    return (i < 0 ? s : `${s.slice(i + 1).trim()} ${s.slice(0, i).trim()}`).replace(/\s+/g, ' ').toUpperCase();
};

export async function handleAccomplishment(request, env, path, url, corsHeaders) {
    if (path !== '/api/report-profile' && path !== '/api/accomplishment-data') return null;

    if (path === '/api/report-profile') {
        await ensureReportProfile(env);
        if (request.method === 'GET') {
            const lecturerId = url.searchParams.get('lecturerId');
            if (!lecturerId) return json(corsHeaders, { error: 'Missing lecturerId' }, 400);
            const row = await env.DB.prepare("SELECT * FROM Report_Profile WHERE User_ID = ?").bind(lecturerId).first();
            const user = await env.DB.prepare("SELECT Name FROM Users WHERE User_ID = ?").bind(lecturerId).first();
            const profile = {};
            FIELDS.forEach(([k, col]) => { profile[k] = (row && row[col]) || ''; });
            return json(corsHeaders, { success: true, profile, suggestedName: reportName(user && user.Name) });
        }
        if (request.method === 'POST') {
            const body = await request.json();
            if (!body.lecturerId) return json(corsHeaders, { error: 'Missing lecturerId' }, 400);
            const v = FIELDS.map(([k, , max]) => clean(body[k], max));
            await env.DB.prepare(`INSERT INTO Report_Profile (User_ID, ${FIELDS.map(f => f[1]).join(', ')}, Updated_At) VALUES (?, ${FIELDS.map(() => '?').join(', ')}, ?)
                ON CONFLICT(User_ID) DO UPDATE SET ${FIELDS.map(f => `${f[1]} = excluded.${f[1]}`).join(', ')}, Updated_At = excluded.Updated_At`)
                .bind(body.lecturerId, ...v, new Date().toISOString()).run();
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
    await Promise.all([ensureClassModes(env), ensureCoursePlan(env)]);

    const rows = (await env.DB.prepare(
        `SELECT m.Course_ID, m.Date, m.Proof_File_ID, m.Meet_Link, c.CourseCode, c.CourseTitle, c.Target_Course, c.Target_Year, c.Target_Section, c.TimePeriod
         FROM Class_Modes m JOIN Courses c ON c.Course_ID = m.Course_ID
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
            time: r.TimePeriod || '', meetLink: r.Meet_Link || '', hasProof: !!r.Proof_File_ID,
            topics: topics.map(t => String(t.Contents || '').trim()).filter(Boolean),
            attendanceTaken: !!(att && att.n)
        });
    }
    const cs = (await env.DB.prepare(
        "SELECT DISTINCT CourseCode, CourseTitle FROM Courses WHERE Lecturer_ID = ? AND COALESCE(Archived, 0) = 0 ORDER BY CourseCode LIMIT 30"
    ).bind(lecturerId).all()).results || [];
    return json(corsHeaders, { success: true, days, courses: cs.map(c => ({ code: c.CourseCode || '', title: c.CourseTitle || '' })) });
}
