// worker/announcements.js
// Bulletin (phase 2 of docs/MESSAGING-DESIGN.md): one-way posts from a lecturer to one class or to all their classes.
//   GET  /api/bulletin                       student: posts for their classes (pinned first, expired hidden, `read` flag); lecturer: own posts with "seen by N of M" + own classes
//   POST /api/announcement-post              lecturer: {courseId|null, title, body, pinned, expiresOn 'YYYY-MM-DD', files}
//   POST /api/announcement-read {annIds}     student: mark posts they can see as read
//   POST /api/announcement-pin {annId, pinned}, POST /api/announcement-delete {annId}   author only
//   GET  /api/announcement-file?fileId       a file of a post the caller can see (base64)
// Students never write. A post for one class shows only to students enrolled in that class; "all my classes" (Course_ID null) shows to students of the
// author's non-archived classes. Deleting a class removes its posts (Course_ID column, swept by delete-course).
import { json } from './http.js';
import { callGas } from './gas.js';
import { ensureBulletin, ensureCourseRoom } from './schema.js';
import { checkFiles, storeFiles } from './messages.js';

const ROUTES = new Set(['/api/bulletin', '/api/announcement-post', '/api/announcement-read', '/api/announcement-pin', '/api/announcement-delete', '/api/announcement-file']);
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const isLecturer = (u) => u.role === 'lecturer';

// posts a student may see (optionally only these ids)
const studentPostsSql = (ids) => `SELECT a.* FROM Announcements a WHERE a.Deleted_At IS NULL AND (a.Expires_At IS NULL OR a.Expires_At > ?)
    ${ids ? `AND a.Ann_ID IN (${ids.map(() => '?').join(',')})` : ''}
    AND ((a.Course_ID IS NOT NULL AND a.Course_ID IN (SELECT e.Course_ID FROM Enrollments e JOIN Courses c ON c.Course_ID = e.Course_ID WHERE e.Student_ID = ? AND COALESCE(c.Archived, 0) = 0))
      OR (a.Course_ID IS NULL AND a.Author_ID IN (SELECT c.Lecturer_ID FROM Enrollments e JOIN Courses c ON c.Course_ID = e.Course_ID WHERE e.Student_ID = ? AND COALESCE(c.Archived, 0) = 0)))`;
const studentPosts = async (env, userId, ids) => (await env.DB.prepare(studentPostsSql(ids)).bind(new Date().toISOString(), ...(ids || []), userId, userId).all()).results || [];

export const bulletinUnread = async (env, user) => {
    if (isLecturer(user)) return 0;
    await ensureBulletin(env); await ensureCourseRoom(env);
    const posts = await studentPosts(env, user.id);
    if (!posts.length) return 0;
    const read = (await env.DB.prepare(`SELECT Ann_ID FROM Ann_Reads WHERE User_ID = ? AND Ann_ID IN (${posts.map(() => '?').join(',')})`).bind(user.id, ...posts.map(p => p.Ann_ID)).all()).results || [];
    return posts.length - read.length;
};

export async function handleAnnouncements(request, env, path, url, corsHeaders, user) {
    if (!ROUTES.has(path) || !user) return null;
    await ensureBulletin(env); await ensureCourseRoom(env);
    const me = user.id, now = new Date().toISOString();
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    const lecturerOnly = () => (isLecturer(user) ? null : json(corsHeaders, { error: 'Only a lecturer can do this.' }, 403));
    const filesOf = async (ids) => ids.length ? ((await env.DB.prepare(`SELECT File_ID, Ann_ID, Name, Mime, Size FROM Ann_Files WHERE Ann_ID IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results || []) : [];
    const fileShape = (f) => ({ fileId: f.File_ID, name: f.Name, mimeType: f.Mime, size: f.Size });

    if (request.method === 'GET' && path === '/api/bulletin') {
        if (isLecturer(user)) {
            const posts = (await env.DB.prepare("SELECT a.*, c.CourseCode FROM Announcements a LEFT JOIN Courses c ON c.Course_ID = a.Course_ID WHERE a.Author_ID = ? AND a.Deleted_At IS NULL ORDER BY a.Pinned DESC, a.Created_At DESC LIMIT 60").bind(me).all()).results || [];
            const files = await filesOf(posts.map(p => p.Ann_ID));
            const out = [];
            for (const p of posts) {
                const aud = p.Course_ID
                    ? "SELECT DISTINCT e.Student_ID FROM Enrollments e WHERE e.Course_ID = ?"
                    : "SELECT DISTINCT e.Student_ID FROM Enrollments e JOIN Courses c ON c.Course_ID = e.Course_ID WHERE c.Lecturer_ID = ? AND COALESCE(c.Archived, 0) = 0";
                const arg = p.Course_ID || me;
                const total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM (${aud})`).bind(arg).first()).n;
                const seen = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM Ann_Reads r WHERE r.Ann_ID = ? AND r.User_ID IN (${aud})`).bind(p.Ann_ID, arg).first()).n;
                out.push({ id: p.Ann_ID, courseId: p.Course_ID || '', title: p.Title, body: p.Body || '', classTag: p.CourseCode || '', allClasses: !p.Course_ID, pinned: !!p.Pinned, createdAt: p.Created_At, expiresAt: p.Expires_At || '', expired: !!p.Expires_At && p.Expires_At <= now, seen, total, files: files.filter(f => f.Ann_ID === p.Ann_ID).map(fileShape) });
            }
            const classes = (await env.DB.prepare("SELECT Course_ID, CourseCode FROM Courses WHERE Lecturer_ID = ? AND COALESCE(Archived, 0) = 0 ORDER BY CourseCode").bind(me).all()).results || [];
            return json(corsHeaders, { success: true, role: 'lecturer', posts: out, classes: classes.map(c => ({ id: c.Course_ID, code: c.CourseCode })) });
        }
        const posts = await studentPosts(env, me);
        posts.sort((a, b) => (b.Pinned - a.Pinned) || String(b.Created_At).localeCompare(String(a.Created_At)));
        const top = posts.slice(0, 60), ids = top.map(p => p.Ann_ID);
        const read = new Set(ids.length ? ((await env.DB.prepare(`SELECT Ann_ID FROM Ann_Reads WHERE User_ID = ? AND Ann_ID IN (${ids.map(() => '?').join(',')})`).bind(me, ...ids).all()).results || []).map(r => r.Ann_ID) : []);
        const files = await filesOf(ids);
        const authors = new Map();
        for (const p of top) if (!authors.has(p.Author_ID)) authors.set(p.Author_ID, (await env.DB.prepare("SELECT Name FROM Users WHERE User_ID = ?").bind(p.Author_ID).first() || {}).Name || '');
        const codes = new Map((await env.DB.prepare("SELECT Course_ID, CourseCode FROM Courses").all()).results.map(c => [c.Course_ID, c.CourseCode]));
        // which of MY classes each post belongs to (a post for all of a lecturer's classes belongs to each of my classes with that lecturer)
        const mine = (await env.DB.prepare("SELECT c.Course_ID, c.CourseCode, c.Lecturer_ID FROM Enrollments e JOIN Courses c ON c.Course_ID = e.Course_ID WHERE e.Student_ID = ? AND COALESCE(c.Archived, 0) = 0").bind(me).all()).results || [];
        const appliesTo = (p) => (p.Course_ID ? mine.filter(c => c.Course_ID === p.Course_ID) : mine.filter(c => c.Lecturer_ID === p.Author_ID)).map(c => ({ id: c.Course_ID, code: c.CourseCode }));
        return json(corsHeaders, { success: true, role: 'student', posts: top.map(p => ({ id: p.Ann_ID, title: p.Title, body: p.Body || '', appliesTo: appliesTo(p), author: authors.get(p.Author_ID), classTag: p.Course_ID ? (codes.get(p.Course_ID) || '') : '', pinned: !!p.Pinned, createdAt: p.Created_At, expiresAt: p.Expires_At || '', read: read.has(p.Ann_ID), files: files.filter(f => f.Ann_ID === p.Ann_ID).map(fileShape) })) });
    }

    if (request.method === 'POST' && path === '/api/announcement-post') {
        const no = lecturerOnly(); if (no) return no;
        const title = clean(body.title, 120), text = clean(body.body, 4000);
        if (!title) return json(corsHeaders, { error: 'Give the announcement a title.' }, 400);
        const courseId = body.courseId ? String(body.courseId) : null;
        if (courseId) {
            const own = await env.DB.prepare("SELECT 1 AS x FROM Courses WHERE Course_ID = ? AND Lecturer_ID = ? AND COALESCE(Archived, 0) = 0").bind(courseId, me).first();
            if (!own) return json(corsHeaders, { error: 'Choose one of your classes.' }, 403);
        }
        let expires = null;
        if (body.expiresOn) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.expiresOn))) return json(corsHeaders, { error: 'Use a date like 2026-03-31 for "Hide after".' }, 400);
            expires = `${body.expiresOn}T15:59:59.999Z`;   // end of that day in GMT+8
            if (expires <= now) return json(corsHeaders, { error: '"Hide after" must be today or later.' }, 400);
        }
        const files = Array.isArray(body.files) ? body.files : [];
        const bad = checkFiles(files); if (bad) return json(corsHeaders, { error: bad }, 400);
        if (files.length && !env.GAS_WEBHOOK_URL) return json(corsHeaders, { error: 'Files cannot be attached right now (Drive is not set up).' }, 503);
        const annId = crypto.randomUUID();
        const stored = await storeFiles(env, files, ['Bulletin', annId]);
        await env.DB.batch([
            env.DB.prepare("INSERT INTO Announcements (Ann_ID, Author_ID, Course_ID, Title, Body, Pinned, Created_At, Expires_At) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(annId, me, courseId, title, text || null, body.pinned ? 1 : 0, now, expires),
            ...stored.map(f => env.DB.prepare("INSERT INTO Ann_Files (File_ID, Ann_ID, Drive_File_ID, Name, Mime, Size) VALUES (?, ?, ?, ?, ?, ?)").bind(f.fileId, annId, f.drive, f.name, f.mime, f.size))
        ]);
        return json(corsHeaders, { success: true, id: annId }, 201);
    }

    if (request.method === 'POST' && path === '/api/announcement-read') {
        if (isLecturer(user)) return json(corsHeaders, { success: true });
        const ids = (Array.isArray(body.annIds) ? body.annIds : []).map(String).slice(0, 100);
        if (!ids.length) return json(corsHeaders, { success: true });
        const visible = await studentPosts(env, me, ids);
        if (visible.length) await env.DB.batch(visible.map(p => env.DB.prepare("INSERT OR IGNORE INTO Ann_Reads (Ann_ID, User_ID, Read_At) VALUES (?, ?, ?)").bind(p.Ann_ID, me, now)));
        return json(corsHeaders, { success: true, marked: visible.length });
    }

    if (request.method === 'POST' && (path === '/api/announcement-pin' || path === '/api/announcement-delete')) {
        const no = lecturerOnly(); if (no) return no;
        const post = await env.DB.prepare("SELECT Ann_ID FROM Announcements WHERE Ann_ID = ? AND Author_ID = ? AND Deleted_At IS NULL").bind(String(body.annId || ''), me).first();
        if (!post) return json(corsHeaders, { error: 'You can only change your own announcements.' }, 403);
        if (path === '/api/announcement-pin') await env.DB.prepare("UPDATE Announcements SET Pinned = ? WHERE Ann_ID = ?").bind(body.pinned ? 1 : 0, post.Ann_ID).run();
        else await env.DB.prepare("UPDATE Announcements SET Deleted_At = ? WHERE Ann_ID = ?").bind(now, post.Ann_ID).run();
        return json(corsHeaders, { success: true });
    }

    if (request.method === 'GET' && path === '/api/announcement-file') {
        const f = await env.DB.prepare("SELECT f.*, a.Author_ID FROM Ann_Files f JOIN Announcements a ON a.Ann_ID = f.Ann_ID WHERE f.File_ID = ? AND a.Deleted_At IS NULL").bind(clean(url.searchParams.get('fileId'), 64)).first();
        const allowed = f && (isLecturer(user) ? f.Author_ID === me : (await studentPosts(env, me, [f.Ann_ID])).length > 0);
        if (!allowed) return json(corsHeaders, { error: 'File not found.' }, 404);
        const gas = await callGas(env, JSON.stringify({ action: 'read', fileId: f.Drive_File_ID, anyType: true }));
        if (!gas.base64) throw new Error('Google Drive did not return the file.');
        return json(corsHeaders, { success: true, name: f.Name, mimeType: f.Mime, base64: gas.base64 });
    }
    return null;
}
