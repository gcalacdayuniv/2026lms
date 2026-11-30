// worker/student-today.js
// The student's "Today" card: for each class the student is in, what is on today (GMT+8 / the visitor's zone).
//   GET /api/student-today?studentId  -> { date, weekday, classes: [{ courseId, code, title, time, room, meetsToday, noClass, online, attendance, topic }] }
// Only the student's own classes. The topic is the first line of today's linked plan topic (short); the rest of the plan stays lecturer-only.
import { json } from './http.js';
import { getRequestDate } from './shared.js';
import { ensureCoursePlan, ensureClassModes } from './schema.js';

const TOPIC_MAX = 140;
const firstLine = (t) => String(t || '').split(/\r?\n/).map(x => x.trim()).find(Boolean) || '';

export async function handleStudentToday(request, env, path, url, corsHeaders) {
    if (request.method !== 'GET' || path !== '/api/student-today') return null;
    const studentId = url.searchParams.get('studentId');
    if (!studentId) return json(corsHeaders, { error: 'Missing studentId' }, 400);
    await ensureCoursePlan(env);
    await ensureClassModes(env);

    const date = getRequestDate(request);
    const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    const wd = weekday.slice(0, 3).toLowerCase();

    const courses = (await env.DB.prepare(
        `SELECT c.Course_ID, c.CourseCode, c.CourseTitle, c.ScheduleDay, c.TimePeriod, c.Room
         FROM Enrollments e JOIN Courses c ON c.Course_ID = e.Course_ID
         WHERE e.Student_ID = ? AND COALESCE(c.Archived, 0) = 0 ORDER BY c.CourseCode`
    ).bind(studentId).all()).results || [];

    // One query per kind of data for all the student's classes (not one per class). D1 allows ~100 binds, so cap the class list.
    const ids = courses.slice(0, 80).map(c => c.Course_ID);
    const marks = ids.map(() => '?').join(',');
    const byCourse = (rows) => new Map((rows || []).map(r => [r.Course_ID, r]));
    let att = new Map(), nc = new Map(), mode = new Map(), topic = new Map();
    if (ids.length) {
        const [a1, a2, a3, a4] = await Promise.all([
            env.DB.prepare(`SELECT Course_ID, Status FROM Attendance WHERE Student_ID = ? AND Date = ? AND Course_ID IN (${marks})`).bind(studentId, date, ...ids).all(),
            env.DB.prepare(`SELECT Course_ID FROM Course_Sessions WHERE Date = ? AND Is_No_Class = 1 AND Course_ID IN (${marks})`).bind(date, ...ids).all(),
            env.DB.prepare(`SELECT Course_ID FROM Class_Modes WHERE Date = ? AND Mode = 'online' AND Course_ID IN (${marks})`).bind(date, ...ids).all(),
            // First topic of the day per class (lowest Sort_Order wins below).
            env.DB.prepare(`SELECT l.Course_ID, t.Contents, t.Sort_Order FROM Plan_Day_Links l JOIN Plan_Topics t ON t.Topic_ID = l.Topic_ID
                            WHERE l.Date = ? AND l.Course_ID IN (${marks}) ORDER BY t.Sort_Order`).bind(date, ...ids).all()
        ]);
        att = byCourse(a1.results); nc = byCourse(a2.results); mode = byCourse(a3.results);
        for (const r of (a4.results || [])) if (!topic.has(r.Course_ID)) topic.set(r.Course_ID, r);
    }

    const classes = [];
    for (const c of courses.slice(0, 80)) {
        const id = c.Course_ID;
        const meets = String(c.ScheduleDay || '').toLowerCase().includes(wd);
        const entry = {
            courseId: id, code: c.CourseCode || '', title: c.CourseTitle || '', time: c.TimePeriod || '', room: c.Room || '',
            meetsToday: meets, noClass: nc.has(id), online: mode.has(id), attendance: att.has(id) ? att.get(id).Status : null,
            topic: topic.has(id) ? firstLine(topic.get(id).Contents).slice(0, TOPIC_MAX) : ''
        };
        if (entry.meetsToday || entry.noClass || entry.online || entry.attendance || entry.topic) classes.push(entry);
    }
    return json(corsHeaders, { success: true, date, weekday, classes });
}
