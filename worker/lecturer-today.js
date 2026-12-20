// worker/lecturer-today.js
// The lecturer's bell: what is on today across the lecturer's own classes, and what is waiting for them.
//   GET /api/lecturer-today?lecturerId -> { date, weekday, classes: [{ courseId, code, title, time, room, noClass, online, attendanceTaken, students }],
//                                          waiting: [{ courseId, code, title, section, ungraded }],
//                                          notSubmitted: [{ requirementId, courseId, code, courseTitle, section, title, deadline, overdue, missing, late, total, who }] }
// Only classes the lecturer owns (RULES: lecturer + mine: lecturerId). Password reset requests keep their own route.
import { json } from './http.js';
import { getRequestDate, sectionLabel, termPeriodOver } from './shared.js';
import { ensureClassModes, ensureRequirements } from './schema.js';
import { lecturerNotSubmitted } from './requirements.js';
import { pendingRequestsFor } from './avatar.js';
import { isAdminRole } from './roles.js';

const MAX_COURSES = 80;
const WAIT_DAYS = 60;        // uploads older than this are not "waiting" any more

export async function handleLecturerToday(request, env, path, url, corsHeaders) {
    if (request.method !== 'GET' || path !== '/api/lecturer-today') return null;
    const lecturerId = url.searchParams.get('lecturerId');
    if (!lecturerId) return json(corsHeaders, { error: 'Missing lecturerId' }, 400);
    await ensureClassModes(env);

    const date = getRequestDate(request);
    const weekday = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    const wd = weekday.slice(0, 3).toLowerCase();

    const courses = ((await env.DB.prepare(
        `SELECT Course_ID, CourseCode, CourseTitle, Target_Course, Target_Year, Target_Section, ScheduleDay, TimePeriod, Room, Final_End FROM Courses
         WHERE Lecturer_ID = ? AND COALESCE(Archived, 0) = 0 ORDER BY CourseCode LIMIT ${MAX_COURSES}`
    ).bind(lecturerId).all()).results) || [];
    const ids = courses.map(c => c.Course_ID);
    if (!ids.length) return json(corsHeaders, { success: true, date, weekday, classes: [], waiting: [], notSubmitted: [] });
    const marks = ids.map(() => '?').join(',');
    const since = new Date(new Date(`${date}T12:00:00Z`).getTime() - WAIT_DAYS * 86400000).toISOString().slice(0, 10);

    const [att, nc, mode, enr] = await Promise.all([
        env.DB.prepare(`SELECT Course_ID, COUNT(*) AS n FROM Attendance WHERE Date = ? AND Course_ID IN (${marks}) GROUP BY Course_ID`).bind(date, ...ids).all(),
        env.DB.prepare(`SELECT Course_ID FROM Course_Sessions WHERE Date = ? AND Is_No_Class = 1 AND Course_ID IN (${marks})`).bind(date, ...ids).all(),
        env.DB.prepare(`SELECT Course_ID FROM Class_Modes WHERE Date = ? AND Mode = 'online' AND Course_ID IN (${marks})`).bind(date, ...ids).all(),
        env.DB.prepare(`SELECT Course_ID, COUNT(*) AS n FROM Enrollments WHERE Course_ID IN (${marks}) GROUP BY Course_ID`).bind(...ids).all()
    ]);
    // Uploads nobody has graded yet (same rule as the history cards: all three grade fields empty). A table without those columns just shows none.
    let ung = [];
    try {
        await ensureRequirements(env);   // adds Submissions.No_Grade
        ung = (await env.DB.prepare(
            `SELECT Course_ID, COUNT(*) AS n FROM Submissions
             WHERE Course_ID IN (${marks}) AND Grade_Narrative IS NULL AND Grade_Individual IS NULL AND Grade_Report IS NULL AND COALESCE(No_Grade, 0) = 0 AND substr(COALESCE(Timestamp, ''), 1, 10) >= ?
             GROUP BY Course_ID`
        ).bind(...ids, since).all()).results || [];
    } catch (e) { ung = []; }

    const count = (rows) => new Map((rows.results || rows).map(r => [r.Course_ID, r.n]));
    const taken = count(att), students = count(enr), ungraded = count(ung);
    const noClass = new Set((nc.results || []).map(r => r.Course_ID)), online = new Set((mode.results || []).map(r => r.Course_ID));

    const classes = [];
    for (const c of courses) {
        const id = c.Course_ID;
        const meets = String(c.ScheduleDay || '').toLowerCase().includes(wd);
        const entry = {
            courseId: id, code: c.CourseCode || '', title: c.CourseTitle || '', section: sectionLabel(c), time: c.TimePeriod || '', room: c.Room || '',
            noClass: noClass.has(id), online: online.has(id) && !noClass.has(id), attendanceTaken: (taken.get(id) || 0) > 0, students: students.get(id) || 0
        };
        if (termPeriodOver(c, date)) continue;   // the term period is over: no more "classes today"
        if (meets || entry.noClass || entry.online) classes.push(entry);
    }
    const waiting = courses.filter(c => (ungraded.get(c.Course_ID) || 0) > 0)
        .map(c => ({ courseId: c.Course_ID, code: c.CourseCode || '', title: c.CourseTitle || '', section: sectionLabel(c), ungraded: ungraded.get(c.Course_ID) }));
    // Requirements with groups / students that have not submitted yet, each with the class it is for.
    const info = new Map(courses.map(c => [c.Course_ID, c]));
    let notSubmitted = [];
    try { notSubmitted = (await lecturerNotSubmitted(env, ids)).map(n => ({ ...n, code: (info.get(n.courseId) || {}).CourseCode || '', courseTitle: (info.get(n.courseId) || {}).CourseTitle || '', section: sectionLabel(info.get(n.courseId)) })); } catch (e) { notSubmitted = []; }
    // New profile photos of this lecturer's students waiting for an answer (the review screen is js/profile-photo.js).
    let photoRequests = 0;
    try {
        const me = await env.DB.prepare('SELECT role FROM Users WHERE User_ID = ?').bind(lecturerId).first();
        photoRequests = (await pendingRequestsFor(env, lecturerId, isAdminRole(me && me.role))).length;
    } catch (e) { photoRequests = 0; }
    return json(corsHeaders, { success: true, date, weekday, classes, waiting, notSubmitted, photoRequests });
}
