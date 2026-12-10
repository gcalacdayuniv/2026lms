// worker/student-today.js
// The student's "Today" card: for each class the student is in, what is on today (GMT+8 / the visitor's zone).
//   GET /api/student-today?studentId  -> { date, weekday, classes: [{ courseId, code, title, time, room, meetsToday, noClass, online, attendance, topic }],
//   earlier: { grades: [as in alerts.grades], submitted: [{ requirementId, courseId, code, courseTitle, section, title, group, submittedAt }] }  (Seen earlier list; not in the badge)
//                                         alerts: { absences: [{ courseId, code, courseTitle, section, absent }], grades: [{ id, courseId, code, courseTitle, section, term, category, title, score, max, date }], requirements: [{ requirementId, courseId, code, courseTitle, section, title, category, deadline, overdue, group }] } }
// Only the student's own classes. The topic is the first line of today's linked plan topic (short); the rest of the plan stays lecturer-only.
import { json } from './http.js';
import { getRequestDate, sectionLabel, termPeriodOver } from './shared.js';
import { ensureCoursePlan, ensureClassModes } from './schema.js';
import { effectiveForStudent } from './scores.js';
import { studentOpenRequirements, studentSubmittedRequirements } from './requirements.js';

const TOPIC_MAX = 140;
const ABSENCE_ALERT = 3;      // this many absences in one class puts a warning in the student's bell
const GRADE_DAYS = 14;        // scores of activities dated in the last 14 days count as "new grades"
const GRADE_MAX = 10;
const EARLIER_DAYS = 60;       // "Seen earlier": older scores, up to this many days back
const EARLIER_MAX = 15;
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
        `SELECT c.Course_ID, c.CourseCode, c.CourseTitle, c.Target_Course, c.Target_Year, c.Target_Section, c.ScheduleDay, c.TimePeriod, c.Room, c.Final_End
         FROM Enrollments e JOIN Courses c ON c.Course_ID = e.Course_ID
         WHERE e.Student_ID = ? AND COALESCE(c.Archived, 0) = 0 ORDER BY c.CourseCode`
    ).bind(studentId).all()).results || [];

    // One query per kind of data for all the student's classes (not one per class). D1 allows ~100 binds, so cap the class list.
    const ids = courses.slice(0, 80).map(c => c.Course_ID);
    const marks = ids.map(() => '?').join(',');
    const byCourse = (rows) => new Map((rows || []).map(r => [r.Course_ID, r]));
    let att = new Map(), nc = new Map(), mode = new Map(), topic = new Map();
    let absRows = [], gradeRows = [], earlierRows = [];
    const since = new Date(new Date(`${date}T12:00:00Z`).getTime() - GRADE_DAYS * 86400000).toISOString().slice(0, 10);
    if (ids.length) {
        const before = new Date(new Date(`${date}T12:00:00Z`).getTime() - EARLIER_DAYS * 86400000).toISOString().slice(0, 10);
        const [a1, a2, a3, a4, a5, a6, a7] = await Promise.all([
            env.DB.prepare(`SELECT Course_ID, Status FROM Attendance WHERE Student_ID = ? AND Date = ? AND Course_ID IN (${marks})`).bind(studentId, date, ...ids).all(),
            env.DB.prepare(`SELECT Course_ID FROM Course_Sessions WHERE Date = ? AND Is_No_Class = 1 AND Course_ID IN (${marks})`).bind(date, ...ids).all(),
            env.DB.prepare(`SELECT Course_ID FROM Class_Modes WHERE Date = ? AND Mode = 'online' AND Course_ID IN (${marks})`).bind(date, ...ids).all(),
            // First topic of the day per class (lowest Sort_Order wins below).
            env.DB.prepare(`SELECT l.Course_ID, t.Contents, t.Sort_Order FROM Plan_Day_Links l JOIN Plan_Topics t ON t.Topic_ID = l.Topic_ID
                            WHERE l.Date = ? AND l.Course_ID IN (${marks}) ORDER BY t.Sort_Order`).bind(date, ...ids).all(),
            // The student's own absences per class (warning at ABSENCE_ALERT) and recent scores (same capped score the summary shows).
            env.DB.prepare(`SELECT Course_ID, COUNT(*) AS n FROM Attendance WHERE Student_ID = ? AND Status = 'Absent' AND Course_ID IN (${marks}) GROUP BY Course_ID`).bind(studentId, ...ids).all(),
            env.DB.prepare(`SELECT a.Assessment_ID, a.Course_ID, a.Term, a.Category, a.Title, a.Max_Score, a.Date, CASE WHEN s.Score > a.Max_Score THEN a.Max_Score ELSE s.Score END AS Score
                            FROM Assessments a JOIN Assessment_Scores s ON s.Assessment_ID = a.Assessment_ID AND s.Student_ID = ?
                            WHERE a.Course_ID IN (${marks}) AND a.Date >= ? AND s.Score IS NOT NULL ORDER BY a.Date DESC LIMIT ${GRADE_MAX}`).bind(studentId, ...ids, since).all(),
            // Scores older than the "recent" window, for the Seen earlier list.
            env.DB.prepare(`SELECT a.Assessment_ID, a.Course_ID, a.Term, a.Category, a.Title, a.Max_Score, a.Date, CASE WHEN s.Score > a.Max_Score THEN a.Max_Score ELSE s.Score END AS Score
                            FROM Assessments a JOIN Assessment_Scores s ON s.Assessment_ID = a.Assessment_ID AND s.Student_ID = ?
                            WHERE a.Course_ID IN (${marks}) AND a.Date >= ? AND a.Date < ? AND s.Score IS NOT NULL ORDER BY a.Date DESC LIMIT ${EARLIER_MAX}`).bind(studentId, ...ids, before, since).all()
        ]);
        absRows = a5.results || []; gradeRows = a6.results || []; earlierRows = a7.results || [];
        att = byCourse(a1.results); nc = byCourse(a2.results); mode = byCourse(a3.results);
        for (const r of (a4.results || [])) if (!topic.has(r.Course_ID)) topic.set(r.Course_ID, r);
    }

    // Same score as the summaries: bonus points and extra points carried over from another assessment.
    if (ids.length) {
        const eff = await effectiveForStudent(env, ids, studentId);
        for (const r of [...gradeRows, ...earlierRows]) { const k = `${r.Assessment_ID}|${studentId}`; if (eff.has(k)) r.Score = eff.get(k); }
        // A score that exists only because extra points were carried in from another assessment (no row of its own): list it too.
        const have = new Set([...gradeRows, ...earlierRows].map(r => r.Assessment_ID));
        const extra = [...eff.keys()].filter(k => k.endsWith(`|${studentId}`)).map(k => k.slice(0, k.length - studentId.length - 1)).filter(id => !have.has(id));
        if (extra.length) {
            const early = new Date(new Date(`${date}T12:00:00Z`).getTime() - EARLIER_DAYS * 86400000).toISOString().slice(0, 10);
            const q = await env.DB.prepare(`SELECT Assessment_ID, Course_ID, Term, Category, Title, Max_Score, Date FROM Assessments WHERE Assessment_ID IN (${extra.map(() => '?').join(',')}) AND Date >= ?`).bind(...extra.slice(0, 200), early).all();
            for (const r of (q.results || [])) {
                const row = { ...r, Score: eff.get(`${r.Assessment_ID}|${studentId}`) };
                if (r.Date >= since) gradeRows.push(row); else earlierRows.push(row);
            }
            const byDate = (a, b) => String(b.Date).localeCompare(String(a.Date));
            gradeRows.sort(byDate); earlierRows.sort(byDate);
            gradeRows = gradeRows.slice(0, GRADE_MAX); earlierRows = earlierRows.slice(0, EARLIER_MAX);
        }
    }

    const classes = [];
    for (const c of courses.slice(0, 80)) {
        const id = c.Course_ID;
        const meets = String(c.ScheduleDay || '').toLowerCase().includes(wd);
        const entry = {
            courseId: id, code: c.CourseCode || '', title: c.CourseTitle || '', section: sectionLabel(c), time: c.TimePeriod || '', room: c.Room || '',
            meetsToday: meets, noClass: nc.has(id), online: mode.has(id), attendance: att.has(id) ? att.get(id).Status : null,
            topic: topic.has(id) ? firstLine(topic.get(id).Contents).slice(0, TOPIC_MAX) : ''
        };
        if (termPeriodOver(c, date)) continue;   // the term period is over: no more "classes today"
        if (entry.meetsToday || entry.noClass || entry.online || entry.attendance || entry.topic) classes.push(entry);
    }
    const codeOf = new Map(courses.map(c => [c.Course_ID, c.CourseCode || '']));
    const titleOf = new Map(courses.map(c => [c.Course_ID, c.CourseTitle || '']));
    const sectionOf = new Map(courses.map(c => [c.Course_ID, sectionLabel(c)]));
    const alerts = {
        absences: absRows.filter(r => r.n >= ABSENCE_ALERT).map(r => ({ courseId: r.Course_ID, code: codeOf.get(r.Course_ID) || '', courseTitle: titleOf.get(r.Course_ID) || '', section: sectionOf.get(r.Course_ID) || '', absent: r.n })),
        grades: gradeRows.map(r => ({ id: r.Assessment_ID, courseId: r.Course_ID, code: codeOf.get(r.Course_ID) || '', courseTitle: titleOf.get(r.Course_ID) || '', section: sectionOf.get(r.Course_ID) || '', term: r.Term || '', category: r.Category || '', title: r.Title || '', score: r.Score, max: r.Max_Score, date: r.Date }))
    };
    // Requirements the student's group (or the student) has not submitted yet, each with its class.
    try { alerts.requirements = (await studentOpenRequirements(env, studentId, ids)).map(r => ({ ...r, code: codeOf.get(r.courseId) || '', courseTitle: titleOf.get(r.courseId) || '', section: sectionOf.get(r.courseId) || '' })); } catch (e) { alerts.requirements = []; }
    // Seen earlier: older scores and requirements already submitted (never counted in the bell badge).
    const gradeOf = (r) => ({ id: r.Assessment_ID, courseId: r.Course_ID, code: codeOf.get(r.Course_ID) || '', courseTitle: titleOf.get(r.Course_ID) || '', section: sectionOf.get(r.Course_ID) || '', term: r.Term || '', category: r.Category || '', title: r.Title || '', score: r.Score, max: r.Max_Score, date: r.Date });
    const earlier = { grades: earlierRows.map(gradeOf), submitted: [] };
    try { earlier.submitted = (await studentSubmittedRequirements(env, studentId, ids)).map(r => ({ ...r, code: codeOf.get(r.courseId) || '', courseTitle: titleOf.get(r.courseId) || '', section: sectionOf.get(r.courseId) || '' })); } catch (e) { earlier.submitted = []; }
    return json(corsHeaders, { success: true, date, weekday, classes, alerts, earlier });
}
