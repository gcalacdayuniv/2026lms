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

    const classes = [];
    for (const c of courses) {
        const att = await env.DB.prepare("SELECT Status FROM Attendance WHERE Course_ID = ? AND Student_ID = ? AND Date = ?").bind(c.Course_ID, studentId, date).first();
        const nc = await env.DB.prepare("SELECT 1 AS x FROM Course_Sessions WHERE Course_ID = ? AND Date = ? AND Is_No_Class = 1").bind(c.Course_ID, date).first();
        const mode = await env.DB.prepare("SELECT 1 AS x FROM Class_Modes WHERE Course_ID = ? AND Date = ? AND Mode = 'online'").bind(c.Course_ID, date).first();
        const topic = await env.DB.prepare(
            `SELECT t.Contents FROM Plan_Day_Links l JOIN Plan_Topics t ON t.Topic_ID = l.Topic_ID
             WHERE l.Course_ID = ? AND l.Date = ? ORDER BY t.Sort_Order LIMIT 1`
        ).bind(c.Course_ID, date).first();
        const meets = String(c.ScheduleDay || '').toLowerCase().includes(wd);
        const entry = {
            courseId: c.Course_ID, code: c.CourseCode || '', title: c.CourseTitle || '', time: c.TimePeriod || '', room: c.Room || '',
            meetsToday: meets, noClass: !!nc, online: !!mode, attendance: att ? att.Status : null,
            topic: topic ? firstLine(topic.Contents).slice(0, TOPIC_MAX) : ''
        };
        if (entry.meetsToday || entry.noClass || entry.online || entry.attendance || entry.topic) classes.push(entry);
    }
    return json(corsHeaders, { success: true, date, weekday, classes });
}
