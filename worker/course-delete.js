// worker/course-delete.js
// POST /api/delete-course { courseId, password }: the lecturer of a class removes it for good, with everything that belongs to it
// (roster, attendance, scores, uploads, exams given to it, groups, notes, practical grades, course plan, syllabus, online class days
// and their screenshots, report assignments). Meant for test classes. The lecturer's own password confirms it (5 wrong tries lock it for an hour).
// Google Drive files (screenshots, syllabus, uploads, exam photos) are moved to the Drive bin when the Apps Script allows it; a failure
// there does not stop the delete. The lecturer's exams (question bank) are NOT part of a class and stay.
import { json } from './http.js';
import { callGas } from './gas.js';
import { verifyPassword } from './password.js';
import { loginLockedFor, loginFailed, loginCleared, tooManyTries } from './shared.js';

const IN = (table, col, sub) => `DELETE FROM ${table} WHERE ${col} IN (${sub})`;
const DRIVE_ID = /[-\w]{25,}/;

// Statements for the tables that hang below the class through another id; the rest is swept by the Course_ID column.
const CHILDREN = [
    IN('Assessment_Scores', 'Assessment_ID', 'SELECT Assessment_ID FROM Assessments WHERE Course_ID = ?'),
    IN('Assessment_Bonus', 'Assessment_ID', 'SELECT Assessment_ID FROM Assessments WHERE Course_ID = ?'),
    IN('Scan_Sheets', 'Session_ID', 'SELECT Session_ID FROM Scan_Sessions WHERE Course_ID = ?'),
    IN('Exam_Photos', 'Class_Exam_ID', 'SELECT Class_Exam_ID FROM Class_Exams WHERE Course_ID = ?'),
    IN('Exam_Assignments', 'Class_Exam_ID', 'SELECT Class_Exam_ID FROM Class_Exams WHERE Course_ID = ?'),
    IN('Group_Members', 'Set_ID', 'SELECT Set_ID FROM Group_Sets WHERE Course_ID = ?')
];

const quiet = async (stmt) => { try { await stmt.run(); } catch (e) { if (!/no such table|no such column/i.test(String(e && e.message))) throw e; } };
const rows = async (stmt) => { try { return (await stmt.all()).results || []; } catch (e) { if (/no such table|no such column/i.test(String(e && e.message))) return []; throw e; } };

export async function handleCourseDelete(request, env, path, url, corsHeaders, user) {
    if (path !== '/api/delete-course' || request.method !== 'POST') return null;
    const body = await request.json().catch(() => ({}));
    const courseId = String(body.courseId || '');
    const me = user && user.id;
    const course = await env.DB.prepare("SELECT Course_ID, Lecturer_ID, CourseCode FROM Courses WHERE Course_ID = ?").bind(courseId).first();
    if (!course) return json(corsHeaders, { error: 'Class not found.' }, 404);
    if (course.Lecturer_ID !== me) return json(corsHeaders, { error: 'This class belongs to another lecturer.' }, 403);

    // password of the signed-in lecturer
    const keys = [{ key: `delcourse:${me}`, max: 5 }];
    const wait = await loginLockedFor(env, keys);
    if (wait) return tooManyTries(corsHeaders, wait, 'wrong passwords');
    const u = await env.DB.prepare("SELECT Password FROM Users WHERE User_ID = ?").bind(me).first();
    if (!body.password || !u || !(await verifyPassword(String(body.password), u.Password, env)).ok) {
        await loginFailed(env, keys);
        return json(corsHeaders, { error: 'Incorrect password.' }, 400);
    }
    await loginCleared(env, keys);

    // Drive files to put in the bin (best effort)
    const ids = new Set();
    for (const r of await rows(env.DB.prepare("SELECT Proof_File_ID AS f FROM Class_Modes WHERE Course_ID = ?").bind(courseId))) if (r.f) ids.add(r.f);
    for (const r of await rows(env.DB.prepare("SELECT File_ID AS f FROM Course_Syllabus WHERE Course_ID = ?").bind(courseId))) if (r.f) ids.add(r.f);
    for (const r of await rows(env.DB.prepare("SELECT File_ID AS f FROM Exam_Photos WHERE Class_Exam_ID IN (SELECT Class_Exam_ID FROM Class_Exams WHERE Course_ID = ?)").bind(courseId))) if (r.f) ids.add(r.f);
    for (const r of await rows(env.DB.prepare("SELECT File_URL AS f FROM Submissions WHERE Course_ID = ?").bind(courseId))) { const m = String(r.f || '').match(DRIVE_ID); if (m && /drive\.google|googleusercontent|\/d\//.test(String(r.f))) ids.add(m[0]); }
    let driveNote = '';
    if (ids.size) {
        try { await callGas(env, JSON.stringify({ action: 'trash', fileIds: [...ids] })); }
        catch (e) { driveNote = 'The class was deleted, but its files could not be moved to the Drive bin (the Apps Script may need the latest version).'; }
    }

    // the tables below the class, then every other table that has a Course_ID column, then the class itself
    for (const sql of CHILDREN) await quiet(env.DB.prepare(sql).bind(courseId));
    const tables = await rows(env.DB.prepare("SELECT m.name AS name FROM sqlite_master m, pragma_table_info(m.name) p WHERE m.type = 'table' AND p.name = 'Course_ID' AND m.name NOT IN ('Courses', 'Users')"));
    for (const t of tables) if (/^[A-Za-z_]+$/.test(t.name)) await quiet(env.DB.prepare(`DELETE FROM ${t.name} WHERE Course_ID = ?`).bind(courseId));
    await env.DB.prepare("DELETE FROM Courses WHERE Course_ID = ?").bind(courseId).run();
    return json(corsHeaders, { success: true, driveNote, files: ids.size });
}
